import { DurableObject } from 'cloudflare:workers';
import {
  Bank,
  BookSlug,
  Exam,
  forExam,
  LibraryCatalog,
  Question,
  Sha256,
  SUPPORT_PROOF_BYTES,
  SupportReceiptSchema,
  SupportSettingsSchema,
  SupportSpendingSchema,
  versionStatus,
} from '@app/core';
import { questionKey, toB64 } from '@app/core/crypto';
import { MAX_PRACTICE_PACK_BYTES } from '@app/core/release';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { type AdminBank, Content } from './content';
import { authenticatedAt, chooseDeviceSession, type DeviceSession } from './device-session';
import { proofMime, Support } from './support';
import { FLAG_AT, FLAGGED_BATCH, SLOW_AT, suspicion } from './suspicion';

interface Env {
  CONTENT_MASTER_KEY: string;
  SUPABASE_URL: string;
  ALLOWED_ORIGIN: string; // comma-separated
  LEGACY_UPDATE_VERSION?: string;
  LEGACY_UPDATE_AT?: string;
  CF_ACCOUNT_ID?: string;
  CF_ANALYTICS_TOKEN?: string; // read-only Account Analytics token, for Admin → Usage
  DAILY_KEY_LIMIT: string;
  REQUIRE_CONTENT_CDN?: string;
  ADMIN_TOKEN?: string; // secret for /admin from scripts (pnpm grant, pnpm security); unset = scripts can't use /admin
  ADMIN_EMAILS?: string; // comma-separated accounts that may open the admin portal
  TURNSTILE_SECRET?: string; // secret; unset = no bot check (local development)
  DEV_NO_AUTH?: string; // local only (.dev.vars): skips sign-in checks
  BACKUPS: R2Bucket;
  MEMBER: DurableObjectNamespace<Member>;
  ACCESS: DurableObjectNamespace<Access>;
  STATS: DurableObjectNamespace<Stats>;
  USAGE: DurableObjectNamespace<Usage>;
  MARKS: DurableObjectNamespace<Marks>;
  CONTENT: DurableObjectNamespace<Content>;
  SUPPORT: DurableObjectNamespace<Support>;
  CONTENT_FILES: R2Bucket; // published, encrypted releases served at /content
  LIMITER?: RateLimit;
}

const BankId = z.string().regex(/^[a-z0-9-]{1,40}$/);
const Qid = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const DeviceId = z.uuid();
const Choice = z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']);
const KEY_TTL_MS = 2 * 60 * 60 * 1000;
const HUMAN_FOR_MS = 12 * 60 * 60 * 1000; // one Turnstile pass covers half a day
const MAX_BACKUP_BYTES = 5_000_000;
// R2 free tier: 1M writes and 10M reads a month, 10 GB stored. Backups stop at 90% of each so R2 never bills.
// userBytes: one account's backups across all banks (largest real account on 9 Dec 2026: 0.55 MB), so one account
// can't fill the shared cap with backups of made-up banks.
const R2_CAPS = { read: 9_000_000, write: 900_000, bytes: 9_000_000_000, userBytes: 20_000_000 };
const Mark = z.string().regex(/^[0-9a-f]{8}$/);
const UserId = z.string().min(1).max(64);

/** The account's copy mark: 8 hex digits of an HMAC of its id. Copied question text carries it (see core/mark.ts). */
async function markOf(secret: string, user: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`mark:${user}`)));
  return [...sig.slice(0, 4)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const marks = (env: Env) => env.MARKS.get(env.MARKS.idFromName('all'));
const content = (env: Env) => env.CONTENT.get(env.CONTENT.idFromName('all'));
/** Banks students see: published and not hidden. */
const liveBanks = (banks: AdminBank[], supportsSharedMedia: boolean): Bank[] =>
  banks
    .filter(b => b.release && !b.hidden && (supportsSharedMedia || !b.sharedMedia))
    .sort((a, b) => (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER))
    .map(({ hidden: _h, count: _c, publishedAt: _p, release: _r, sharedMedia: _s, ...b }) => b);
const isAdminEmail = (env: Env, email: string) =>
  (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email);

const app = new Hono<{
  Bindings: Env;
  Variables: { user: string; email: string; who: string; sessionId: string; authenticatedAt: number; exam?: string };
}>();

app.use('*', (c, next) =>
  cors({
    origin: c.env.ALLOWED_ORIGIN.split(','),
    maxAge: 7200,
    exposeHeaders: ['ETag'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Device', 'If-Match', 'apikey', 'X-Client-Info', 'X-Supabase-Api-Version'],
  })(c, next),
);

// Per-IP flood guard (Workers Rate Limiting, free): 60 requests per 10 s, counted per Cloudflare location.
const flood = async (c: { env: Env; req: { header(n: string): string | undefined } }) => {
  const ip = c.req.header('CF-Connecting-IP');
  if (ip && c.env.LIMITER && !(await c.env.LIMITER.limit({ key: ip })).success)
    throw new HTTPException(429, { message: 'Too many requests. Wait a few seconds and try again.' });
};
const updateMessage = 'Update the app to keep studying. Download the latest version from the app’s website.';

app.use('*', async (c, next) => {
  if (new URL(c.req.url).hostname.endsWith('.workers.dev')) {
    const version = c.env.LEGACY_UPDATE_VERSION;
    const at = Number(c.env.LEGACY_UPDATE_AT);
    c.header('Cache-Control', 'no-store');
    if (!version || !Number.isFinite(at) || at <= 0 || c.req.method !== 'POST' || c.req.path !== '/checkin')
      return c.json({ error: updateMessage }, 426);

    await flood(c);
    const user = await signedIn(c.env, c.req.header('Authorization'), {});
    if (!user) throw new HTTPException(401, { message: 'Please sign in again.' });

    // 0.3.3 only mounts its update banner after a successful check-in. No study access or device writes.
    return c.json({
      status: 'ok',
      devices: [],
      access: {},
      banks: [],
      needsHuman: false,
      announcement: {
        text: `Version ${version} is available. Update Aorta Med now to continue studying. Your progress and downloads stay on this device.`,
        tone: 'warning',
        at,
      },
    });
  }
  if (c.req.method === 'GET' && c.req.path.startsWith('/content/')) {
    if (c.req.path === '/content/app-version') return next(); // the update gate reads it before sign-in
    if (c.env.REQUIRE_CONTENT_CDN === '1') return c.json({ error: updateMessage }, 426);
    return next(); // the legacy/local file route rate-limits its own cache misses
  }
  await flood(c);
  return next();
});

// Sign-in relay: some networks block the Supabase address, so the app falls back to calling Supabase Auth through
// here (see web lib/supabase.ts). Only /auth/v1 is passed on, and only the headers Supabase Auth reads.
const RELAY_HEADERS = ['apikey', 'authorization', 'content-type', 'x-client-info', 'x-supabase-api-version'];
app.all('/auth/v1/*', async c => {
  const url = new URL(c.req.url);
  const headers = new Headers();
  for (const h of RELAY_HEADERS) {
    const v = c.req.header(h);
    if (v) headers.set(h, v);
  }
  const ip = c.req.header('CF-Connecting-IP');
  if (ip) headers.set('X-Forwarded-For', ip);
  const hasBody = !['GET', 'HEAD'].includes(c.req.method);
  const res = await fetch(`${c.env.SUPABASE_URL}${url.pathname}${url.search}`, {
    method: c.req.method,
    headers,
    body: hasBody ? await c.req.arrayBuffer() : undefined,
    redirect: 'manual',
  });
  const type = res.headers.get('Content-Type');
  const location = res.headers.get('Location');
  return new Response(res.body, {
    status: res.status,
    headers: { 'Cache-Control': 'no-store', ...(type && { 'Content-Type': type }), ...(location && { Location: location }) },
  });
});

// Protected routes require a Supabase sign-in token; the user id is the token's subject.
// /admin also accepts the ADMIN_TOKEN secret (scripts), or the sign-in of an account listed in ADMIN_EMAILS (admin portal).
let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
async function signedIn(env: Env, header: string | undefined, dev: { user?: string; email?: string; device?: string }) {
  if (env.DEV_NO_AUTH === '1')
    return {
      user: dev.user ?? 'local-dev',
      email: dev.email ?? 'dev@example.com',
      sessionId: `local-dev-${dev.device ?? ''}`, // one sign-in per test browser, so a new one takes over
      authenticatedAt: Date.now(),
    };
  const token = header?.replace(/^Bearer /, '');
  if (!token || !env.SUPABASE_URL) return null;
  jwks ??= createRemoteJWKSet(new URL(`${env.SUPABASE_URL}/auth/v1/.well-known/jwks.json`));
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: `${env.SUPABASE_URL}/auth/v1`, audience: 'authenticated' });
    return {
      user: z.string().parse(payload.sub),
      email: z.string().parse(payload.email).toLowerCase(),
      sessionId: z.uuid().parse(payload.session_id),
      authenticatedAt: authenticatedAt(payload.amr),
      // The exam picked at setup (Supabase user_metadata); it decides which banks and books the student can use.
      exam: Exam.safeParse((payload.user_metadata as { exam?: unknown } | undefined)?.exam).data,
    };
  } catch {
    return null;
  }
}
const isAdminToken = (env: Env, header: string | undefined) => {
  const given = new TextEncoder().encode(header?.replace(/^Bearer /, '') ?? '');
  const expected = new TextEncoder().encode(env.ADMIN_TOKEN ?? '');
  return !!env.ADMIN_TOKEN && given.length === expected.length && crypto.subtle.timingSafeEqual(given, expected);
};

app.use('*', async (c, next) => {
  if (c.req.method === 'OPTIONS' || c.req.path.startsWith('/content/') || c.req.path === '/crash') return next();
  const auth = c.req.header('Authorization');
  const admin = c.req.path.startsWith('/admin/');
  if (admin && isAdminToken(c.env, auth)) {
    c.set('who', 'script');
    return next();
  }
  // X-Dev-User / X-Dev-Email: seed several fake students locally
  const me = await signedIn(c.env, auth, {
    user: c.req.header('X-Dev-User'),
    email: c.req.header('X-Dev-Email'),
    device: c.req.header('X-Device'),
  });
  if (!me) throw new HTTPException(401, { message: admin ? 'Bad admin token.' : 'Please sign in again.' });
  if (admin && !isAdminEmail(c.env, me.email)) throw new HTTPException(403, { message: 'Admins only.' });
  c.set('user', me.user);
  c.set('email', me.email);
  c.set('who', me.email);
  c.set('sessionId', me.sessionId);
  c.set('authenticatedAt', me.authenticatedAt);
  if ('exam' in me) c.set('exam', me.exam);
  // One device at a time for students; admin accounts may stay signed in on several devices.
  if (
    c.req.path !== '/checkin' &&
    c.env.DEV_NO_AUTH !== '1' &&
    !isAdminEmail(c.env, me.email) &&
    !(await member(c).allows(device(c), me.sessionId))
  )
    return c.json({ error: 'Sign in again to use the app on this device.', code: 'SESSION_REPLACED' }, 409);
  return next();
});

const support = (env: Env) => env.SUPPORT.get(env.SUPPORT.idFromName('education'));
const privateSupport = { 'Cache-Control': 'private, no-store' };
const supportProofLimit = bodyLimit({
  maxSize: SUPPORT_PROOF_BYTES + 16_384,
  onError: () => {
    throw new HTTPException(413, { message: 'Proof image is too large.' });
  },
});

app.get('/support', async c => c.json(await support(c.env).studentPage(c.get('user')), 200, privateSupport));
app.post('/support/receipts', supportProofLimit, async c => {
  const form = await c.req.formData().catch(() => null);
  const receipt = SupportReceiptSchema.safeParse({
    amount: form?.get('amount'),
    reference: form?.get('reference'),
    publicName: form?.get('publicName') ?? undefined,
  });
  const image = form?.get('proof');
  if (!receipt.success || !(image instanceof File) || !image.size || image.size > SUPPORT_PROOF_BYTES)
    throw new HTTPException(400, { message: 'Enter an amount and reference, then attach a receipt under 750 KB.' });
  const bytes = await image.arrayBuffer();
  const mime = proofMime(bytes);
  if (!mime) throw new HTTPException(400, { message: 'Upload a PNG, JPEG or WebP receipt image.' });
  const result = await support(c.env).submit(c.get('user'), receipt.data, mime, bytes);
  if (result === 'closed') throw new HTTPException(403, { message: 'Manual contributions are currently paused.' });
  if (result === 'duplicate') throw new HTTPException(409, { message: 'That transfer reference is already in use.' });
  if (result === 'busy')
    throw new HTTPException(429, {
      message: 'You already have 3 receipts waiting for review. Please wait until they are checked.',
    });
  if (result === 'full')
    throw new HTTPException(503, { message: 'The review queue is full. Your transfer can be submitted later.' });
  return c.json({ received: true }, 200, privateSupport);
});

app.get('/support/spending/:id/proof', async c => {
  const id = z.uuid().safeParse(c.req.param('id'));
  const image = id.success && (await support(c.env).spendingProof(id.data));
  if (!image) return c.body(null, 404, privateSupport);
  return c.body(image.proof, 200, { ...privateSupport, 'Content-Type': image.mime, 'X-Content-Type-Options': 'nosniff' });
});

app.get('/admin/support/spending', async c => c.json(await support(c.env).spending(), 200, privateSupport));
app.post('/admin/support/spending', supportProofLimit, async c => {
  const form = await c.req.formData().catch(() => null);
  const result = SupportSpendingSchema.safeParse({
    title: form?.get('title'),
    summary: form?.get('summary'),
    category: form?.get('category'),
    amount: form?.get('amount'),
    spentOn: form?.get('spentOn'),
  });
  const image = form?.get('proof');
  if (
    !result.success ||
    form?.get('redacted') !== 'on' ||
    !(image instanceof File) ||
    !image.size ||
    image.size > SUPPORT_PROOF_BYTES
  )
    throw new HTTPException(400, { message: 'Enter the case details, attach proof under 750 KB, and confirm it is redacted.' });
  const bytes = await image.arrayBuffer();
  const mime = proofMime(bytes);
  if (!mime) throw new HTTPException(400, { message: 'Upload PNG, JPEG or WebP proof.' });
  const published = await support(c.env).publishSpending(result.data, mime, bytes);
  if (published === 'balance')
    throw new HTTPException(409, { message: 'The amount exceeds verified contributions available for published cases.' });
  if (published === 'full') throw new HTTPException(503, { message: 'Spending proof storage is full.' });
  return c.body(null, 204);
});
app.delete('/admin/support/spending/:id', async c => {
  const id = z.uuid().safeParse(c.req.param('id'));
  if (!id.success || !(await support(c.env).unpublishSpending(id.data))) return c.body(null, 404);
  return c.body(null, 204);
});

app.get('/admin/support/settings', async c => c.json(await support(c.env).settings(), 200, privateSupport));
app.put('/admin/support/settings', async c => {
  const settings = SupportSettingsSchema.safeParse(await c.req.json().catch(() => null));
  if (!settings.success) throw new HTTPException(400, { message: 'Check the transfer details before saving.' });
  await support(c.env).saveSettings(settings.data);
  return c.body(null, 204);
});

app.get('/admin/support/receipts', async c => {
  const status = z.enum(['pending', 'confirmed', 'rejected']).safeParse(c.req.query('status') ?? 'pending');
  if (!status.success) throw new HTTPException(400);
  return c.json(await support(c.env).reviewQueue(status.data), 200, privateSupport);
});
app.get('/admin/support/receipts/:id/proof', async c => {
  const id = z.uuid().safeParse(c.req.param('id'));
  const image = id.success && (await support(c.env).proof(id.data));
  if (!image) return c.body(null, 404, privateSupport);
  return c.body(image.proof, 200, { ...privateSupport, 'Content-Type': image.mime, 'X-Content-Type-Options': 'nosniff' });
});
app.put('/admin/support/receipts/:id', async c => {
  const id = z.uuid().safeParse(c.req.param('id'));
  if (!id.success) throw new HTTPException(404);
  const { status } = await body(c.req.raw, z.object({ status: z.enum(['confirmed', 'rejected']) }));
  if (!(await support(c.env).review(id.data, status)))
    throw new HTTPException(409, { message: 'This receipt was already reviewed.' });
  return c.body(null, 204);
});

const body = async <T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> => {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HTTPException(400, { message: 'bad request' });
  return parsed.data;
};
const member = (c: { env: Env; get(k: 'user'): string }) => c.env.MEMBER.get(c.env.MEMBER.idFromName(c.get('user')));
/** The account's exam as first recorded, not as the token now says (students can edit their own metadata). */
const examOf = (c: { env: Env; get(k: 'user'): string; get(k: 'exam'): string | undefined }) => member(c).examOf(c.get('exam'));
const device = (c: { req: { header(n: string): string | undefined } }) => {
  const id = DeviceId.safeParse(c.req.header('X-Device'));
  if (!id.success) throw new HTTPException(400, { message: 'Missing device id.' });
  return id.data;
};

/** Which banks this account can open: open banks of its exam, plus restricted ones with a live grant. Admins: every bank. */
type BankAccess = { state: 'open' | 'granted' | 'locked'; expiresAt?: number | null; reason?: 'exam' };

async function bankAccess(env: Env, email: string, exam: string | undefined, bank: Bank): Promise<BankAccess> {
  if (!isAdminEmail(env, email) && !forExam(bank, exam)) return { state: 'locked', reason: 'exam' };
  if (bank.access === 'open') return { state: 'open' };
  const grant = await accessOf(env, bank.id).check(email);
  return grant ? { state: 'granted', expiresAt: grant.expiresAt } : { state: 'locked' };
}

async function isHuman(secret: string, token: string, ip: string | undefined) {
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  return ((await res.json()) as { success?: boolean }).success === true;
}

/** Returns bank access for the active sign-in. A new sign-in can replace it. */
const Profile = z.object({
  display_name: z.string().max(80),
  whatsapp: z.string().max(20),
  student_origin: z.enum(['pk', 'intl']),
  country: z.string().max(80),
  college: z.string().max(160),
  class_year: z.string().max(40).optional(),
  exam: Exam.exclude(['other']),
});

app.post('/checkin', async c => {
  const {
    label: sent,
    turnstile,
    sharedMedia,
    contentCdn,
    heartbeat,
    profile,
    version,
  } = await body(
    c.req.raw,
    z.object({
      label: z.string().max(80).default(''),
      turnstile: z.string().max(4096).optional(),
      sharedMedia: z.boolean().default(false),
      contentCdn: z.boolean().default(false),
      heartbeat: z.boolean().default(false),
      profile: Profile.optional().catch(undefined),
      version: z.string().max(20).default(''),
    }),
  );
  // Apps before 0.3.5 called every Android phone "Linux" (Android's user agent says "Linux; Android").
  const label = /Android/.test(c.req.header('User-Agent') ?? '') ? sent.replace(/\bLinux$/, 'Android') : sent;
  // Older apps mount their updater only after check-in. Give them an upgrade notice without a catalog or DO calls.
  if (c.env.REQUIRE_CONTENT_CDN === '1' && !contentCdn) {
    return c.json({
      status: 'ok',
      devices: [],
      banks: [],
      access: {},
      needsHuman: false,
      announcement: { text: updateMessage, tone: 'warning', at: 0 },
    });
  }
  const m = member(c);
  const incoming = { deviceId: device(c), sessionId: c.get('sessionId'), authenticatedAt: c.get('authenticatedAt') };
  const multi = isAdminEmail(c.env, c.get('email'));
  if (heartbeat && !turnstile) {
    const status = await m.heartbeat(incoming, multi);
    return c.json({
      heartbeat: true,
      status: status.state,
      needsHuman: status.state === 'ok' && !!c.env.TURNSTILE_SECRET && !status.human,
    });
  }
  let session = await m.checkin(incoming, label, multi);
  if (session.status !== 'ok') return c.json({ ...session, banks: [], access: {}, needsHuman: false });
  if (
    turnstile &&
    c.env.TURNSTILE_SECRET &&
    (await isHuman(c.env.TURNSTILE_SECRET, turnstile, c.req.header('CF-Connecting-IP')))
  ) {
    const human = await m.markHuman(incoming, Date.now() + HUMAN_FOR_MS, multi);
    session = { ...session, human };
  }
  const [{ banks: catalog, announcement, unread, appVersion }, exam, mark] = await Promise.all([
    content(c.env).studentCatalog(c.get('user')),
    examOf(c),
    markOf(c.env.CONTENT_MASTER_KEY, c.get('user')),
  ]);
  // Apps below the admin's minimum version stop at check-in once its block date passes (older apps show the message).
  if (versionStatus(version, appVersion) === 'blocked') throw new HTTPException(426, { message: updateMessage });
  const banks = liveBanks(catalog, sharedMedia);
  if (await m.rememberMark(mark)) await marks(c.env).save(mark, c.get('user'), c.get('email'));
  const nudge = await marks(c.env).seen({ user: c.get('user'), email: c.get('email'), mark, profile, version, platform: label });
  return c.json({
    announcement,
    unread,
    appVersion,
    nudge,
    ...session,
    mark,
    needsHuman: !!c.env.TURNSTILE_SECRET && !session.human,
    banks,
    admin: isAdminEmail(c.env, c.get('email')),
    access: Object.fromEntries(
      await Promise.all(banks.map(async bank => [bank.id, await bankAccess(c.env, c.get('email'), exam, bank)])),
    ),
  });
});

/** Per-question keys, up to one block at a time, within the user's daily limit of distinct questions. */
app.post('/keys', async c => {
  const { bankId, questions } = await body(
    c.req.raw,
    z.object({ bankId: BankId, questions: z.array(z.object({ id: Qid, version: z.number().int().positive() })).max(60) }),
  );
  const bank = await content(c.env).bank(bankId);
  const access = bank?.release && !bank.hidden ? await bankAccess(c.env, c.get('email'), await examOf(c), bank) : undefined;
  if (!access || access.state === 'locked')
    throw new HTTPException(403, {
      message: access?.reason === 'exam' ? 'This QBank is for another exam.' : 'You no longer have access to this bank.',
    });
  const result = await member(c).take(
    device(c),
    c.get('sessionId'),
    questions.map(q => `${bankId}/${q.id}`),
    Number(c.env.DAILY_KEY_LIMIT),
    !!c.env.TURNSTILE_SECRET,
  );
  if (result === 'elsewhere')
    return c.json({ error: 'Sign in again to use the app on this device.', code: 'SESSION_REPLACED' }, 409);
  if (result === 'human') throw new HTTPException(428, { message: 'Please reload the page to finish the security check.' });
  if (result === 'banned') throw new HTTPException(403, { message: 'This account is suspended. Contact support.' });
  const { left, score, reasons, flagNow } = result;
  if (flagNow) await marks(c.env).flag(c.get('user'), c.get('email'), score, reasons);
  // Suspicious use is slowed down: up to 8 s per request. Waiting costs no CPU time on Workers.
  if (score >= SLOW_AT) await scheduler.wait(Math.min(score * 80, 8000));
  if (left < 0)
    throw new HTTPException(429, {
      message:
        score >= FLAG_AT
          ? 'Daily question limit reached. Unusual activity lowered it for today.'
          : 'Daily question limit reached. It resets at midnight UTC.',
    });
  const keys: Record<string, string> = {};
  // Flagged: a few keys per slow request. The app asks again for the rest, so a real student only waits.
  for (const q of score >= FLAG_AT ? questions.slice(0, FLAGGED_BATCH) : questions)
    keys[q.id] = toB64(await questionKey(c.env.CONTENT_MASTER_KEY, bankId, q.id, q.version));
  return c.json({ keys, expiresAt: Date.now() + KEY_TTL_MS, left });
});

/** Admin: grant, revoke or list access to a restricted bank by email. Used by `pnpm grant`. */
const GrantBody = z.object({
  bankId: BankId,
  emails: z
    .array(z.email().transform(e => e.toLowerCase()))
    .min(1)
    .max(500),
  days: z.number().int().positive().optional(),
});
const accessOf = (env: Env, bankId: string) => env.ACCESS.get(env.ACCESS.idFromName(bankId));

app.post('/admin/grants', async c => {
  const { bankId, emails, days } = await body(c.req.raw, GrantBody);
  await accessOf(c.env, bankId).grant(emails, days ? Date.now() + days * 86_400_000 : null);
  await content(c.env).log(
    c.get('who'),
    'grant access',
    bankId,
    `${emails.join(', ').slice(0, 300)}${days ? ` for ${days} days` : ''}`,
  );
  return c.body(null, 204);
});
app.post('/admin/revoke', async c => {
  const { bankId, emails } = await body(c.req.raw, GrantBody);
  await accessOf(c.env, bankId).revoke(emails);
  await content(c.env).log(c.get('who'), 'remove access', bankId, emails.join(', ').slice(0, 300));
  return c.body(null, 204);
});
app.get('/admin/grants/:bankId', async c => c.json(await accessOf(c.env, BankId.parse(c.req.param('bankId'))).list()));

/** Admin: who a copy mark belongs to, accounts flagged by the suspicion score, and suspending an account. */
app.get('/admin/marks/:mark', async c => {
  const owner = await marks(c.env).find(Mark.parse(c.req.param('mark')));
  return owner ? c.json(owner) : c.json({ error: 'unknown mark' }, 404);
});
app.get('/admin/flags', async c => c.json(await marks(c.env).flags()));
app.post('/admin/ban', async c => {
  const { user, banned } = await body(c.req.raw, z.object({ user: UserId, banned: z.boolean() }));
  await c.env.MEMBER.get(c.env.MEMBER.idFromName(user)).setBanned(banned);
  await marks(c.env).noteBan(user, banned);
  await content(c.env).log(c.get('who'), banned ? 'suspend account' : 'reinstate account', user);
  return c.body(null, 204);
});

/** Admin portal: banks, questions, images, publishing, student reports, users and the audit log. */
const FileName = z.string().regex(/^[\w.-]+\.(jpe?g|png|webp|gif|svg|mp3|mp4)$/i);
const HashFile = z.string().regex(/^[0-9a-f]{32}\.(json|jpe?g|png|webp|gif|svg|mp3|mp4)$/i);
const MAX_IMAGE_BYTES = 5_000_000;
const MAX_VIDEO_BYTES = 75_000_000;
const videoFile = (file: string) => /\.mp4$/i.test(file);
const AdminBankBody = Bank.extend({ hidden: z.boolean().default(true) });
const imageKey = (bankId: string, file: string) => `admin/images/${BankId.parse(bankId)}/${FileName.parse(file)}`;

app.get('/admin/me', c => c.json({ who: c.get('who') }));
app.get('/admin/banks', async c => c.json(await content(c.env).banks()));
app.put('/admin/banks/:bankId', async c => {
  const bank = await body(c.req.raw, AdminBankBody);
  if (bank.id !== c.req.param('bankId')) throw new HTTPException(400, { message: 'Bank id mismatch.' });
  await content(c.env).saveBank(bank as AdminBank, c.get('who'));
  return c.body(null, 204);
});
app.get('/admin/banks/:bankId/questions', async c => c.json(await content(c.env).questions(BankId.parse(c.req.param('bankId')))));
/** Add, edit or import questions. All or nothing: any invalid question rejects the whole batch with every problem. */
app.put('/admin/banks/:bankId/questions', async c => {
  const bankId = BankId.parse(c.req.param('bankId'));
  const raw = await c.req.json().catch(() => null);
  if (!Array.isArray(raw) || !raw.length || raw.length > 5000)
    throw new HTTPException(400, { message: 'Send 1 to 5,000 questions.' });
  const problems: string[] = [];
  const ok: Question[] = [];
  raw.forEach((q, i) => {
    const r = Question.safeParse(q);
    if (r.success) ok.push(r.data);
    else
      for (const issue of r.error.issues)
        problems.push(`${(q as { id?: string })?.id ?? `#${i + 1}`}: ${issue.path.join('.')}: ${issue.message}`);
  });
  const ids = ok.map(q => q.id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) problems.push(`${id}: used twice`);
  if (problems.length) return c.json({ problems: problems.slice(0, 200) }, 422);
  return c.json(await content(c.env).saveQuestions(bankId, ok, c.get('who')));
});
app.post('/admin/banks/:bankId/status', async c => {
  const { ids, status } = await body(
    c.req.raw,
    z.object({ ids: z.array(Qid).min(1).max(5000), status: z.enum(['ready', 'pending', 'archived']) }),
  );
  await content(c.env).setStatus(BankId.parse(c.req.param('bankId')), ids, status, c.get('who'));
  return c.body(null, 204);
});
app.get('/admin/banks/:bankId/questions/:qid/history', async c =>
  c.json(await content(c.env).history(BankId.parse(c.req.param('bankId')), Qid.parse(c.req.param('qid')))),
);

// Original images stay in the private backups bucket; students only ever get encrypted copies from a release.
const mediaUploadLimit = bodyLimit({
  maxSize: MAX_VIDEO_BYTES + 28,
  onError: () => {
    throw new HTTPException(413, { message: 'Bank media file exceeds its upload limit.' });
  },
});

function videoBody(request: Request, maxBytes: number) {
  const length = Number(request.headers.get('Content-Length'));
  if (!request.body || !Number.isSafeInteger(length) || length < 1)
    throw new HTTPException(411, { message: 'Video uploads require a file with a known size.' });
  if (length > maxBytes) throw new HTTPException(413, { message: 'Video exceeds its upload limit.' });
  return request.body;
}

app.put('/admin/images/:bankId/:file', mediaUploadLimit, async c => {
  const file = FileName.parse(c.req.param('file'));
  const key = imageKey(c.req.param('bankId'), file);
  if (videoFile(file)) {
    await c.env.BACKUPS.put(key, videoBody(c.req.raw, MAX_VIDEO_BYTES));
    return c.body(null, 204);
  }
  if (Number(c.req.header('Content-Length')) > MAX_IMAGE_BYTES)
    throw new HTTPException(413, { message: 'Bank media file exceeds its upload limit.' });
  const bytes = await c.req.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES)
    throw new HTTPException(413, { message: 'Bank media file is empty or exceeds its upload limit.' });
  await c.env.BACKUPS.put(key, bytes);
  return c.body(null, 204);
});
app.get('/admin/images/:bankId/:file', async c => {
  const obj = await c.env.BACKUPS.get(imageKey(c.req.param('bankId'), c.req.param('file')));
  return obj ? c.body(obj.body, 200, { 'Content-Type': 'application/octet-stream' }) : c.body(null, 404);
});
app.post('/admin/images/:bankId/missing', async c => {
  const { files } = await body(c.req.raw, z.object({ files: z.array(FileName).max(5000) }));
  const found = await Promise.all(files.map(f => c.env.BACKUPS.head(imageKey(c.req.param('bankId'), f))));
  return c.json(files.filter((_, i) => !found[i]));
});

/** Question keys for building a release in the admin's browser. The master key itself never leaves the server. */
app.post('/admin/keys', async c => {
  const { bankId, questions } = await body(
    c.req.raw,
    z.object({ bankId: BankId, questions: z.array(z.object({ id: Qid, version: z.number().int().positive() })).max(500) }),
  );
  const keys: Record<string, string> = {};
  for (const q of questions)
    keys[`${q.id}@${q.version}`] = toB64(await questionKey(c.env.CONTENT_MASTER_KEY, bankId, q.id, q.version));
  return c.json(keys);
});
app.post('/admin/release/:bankId/missing', async c => {
  const bankId = BankId.parse(c.req.param('bankId'));
  const { files } = await body(
    c.req.raw,
    z.object({
      files: z.array(z.string().regex(/^(?:(chunks|images)\/[0-9a-f]{32}\.\w+|packs\/[0-9a-f]{32}\.bin)$/)).max(20000),
    }),
  );
  const found = await Promise.all(files.map(f => c.env.CONTENT_FILES.head(`${bankId}/${f}`)));
  return c.json(files.filter((_, i) => !found[i]));
});
app.put('/admin/release/:bankId/:kind/:file', mediaUploadLimit, async c => {
  const bankId = BankId.parse(c.req.param('bankId'));
  const kind = z.enum(['chunks', 'images', 'packs']).parse(c.req.param('kind'));
  const file =
    kind === 'packs'
      ? z
          .string()
          .regex(/^[0-9a-f]{32}\.bin$/)
          .parse(c.req.param('file'))
      : HashFile.parse(c.req.param('file'));
  if (kind === 'packs' && Number(c.req.header('Content-Length')) > MAX_PRACTICE_PACK_BYTES)
    throw new HTTPException(413, { message: 'Practice pack exceeds its upload limit.' });
  const payload = kind === 'images' && videoFile(file) ? videoBody(c.req.raw, MAX_VIDEO_BYTES + 28) : await c.req.arrayBuffer();
  if (kind === 'packs' && payload instanceof ArrayBuffer && (!payload.byteLength || payload.byteLength > MAX_PRACTICE_PACK_BYTES))
    throw new HTTPException(413, { message: 'Practice pack is empty or exceeds its upload limit.' });
  await c.env.CONTENT_FILES.put(`${bankId}/${kind}/${file}`, payload, {
    httpMetadata: {
      contentType: kind === 'chunks' ? 'application/json' : 'application/octet-stream',
      cacheControl: 'public, max-age=31536000, immutable',
    },
  });
  return c.body(null, 204);
});
/** The manifest goes last, so students never see one that points at files not uploaded yet. */
app.put('/admin/release/:bankId/manifest', async c => {
  const bankId = BankId.parse(c.req.param('bankId'));
  const text = await c.req.text();
  const m = z
    .object({
      bankId: z.literal(bankId),
      release: z.number().int().positive(),
      questions: z.array(z.unknown()),
      sharedMedia: z.boolean().optional(),
    })
    .parse(JSON.parse(text));
  await c.env.CONTENT_FILES.put(`${bankId}/manifest.json`, text, { httpMetadata: { contentType: 'application/json' } });
  if (!(await content(c.env).setRelease(bankId, m.release, m.questions.length, c.get('who'), m.sharedMedia)))
    throw new HTTPException(404);
  return c.body(null, 204);
});

app.get('/admin/reports', async c => c.json(await content(c.env).reports()));
app.post('/admin/reports/status', async c => {
  const { key, status } = await body(
    c.req.raw,
    z.object({ key: z.string().startsWith('rep:').max(40), status: z.enum(['open', 'done']) }),
  );
  await content(c.env).setReport(key, status, c.get('who'));
  return c.body(null, 204);
});
app.get('/admin/feedback', async c => c.json(await content(c.env).listFeedback()));
app.post('/admin/feedback/status', async c => {
  const { key, status } = await body(
    c.req.raw,
    z.object({ key: z.string().regex(/^feedback:[a-z0-9-]{1,40}$/), status: z.enum(['open', 'done']) }),
  );
  if (!(await content(c.env).resolveFeedback(key, status, c.get('who')))) throw new HTTPException(404);
  return c.body(null, 204);
});
const ThreadKey = z.string().regex(/^(feedback|rep):[a-z0-9-]{1,40}$/);
const ReplyText = z.string().trim().min(1).max(3000);
/** Admin answers a student's report or feedback; the student sees it in Messages. */
app.post('/admin/feedback/reply', async c => {
  const { key, text } = await body(c.req.raw, z.object({ key: ThreadKey, text: ReplyText }));
  const result = await content(c.env).reply(key, text, { admin: c.get('who') });
  if (result === 'missing') throw new HTTPException(404);
  if (result === 'busy') throw new HTTPException(429, { message: 'This conversation is full. Mark it done.' });
  await content(c.env).log(c.get('who'), 'reply', key);
  return c.body(null, 204);
});
app.get('/admin/log', async c => c.json(await content(c.env).logs()));
app.get('/admin/users', async c =>
  c.json(
    await marks(c.env).search(
      z
        .string()
        .max(100)
        .parse(c.req.query('q') ?? ''),
    ),
  ),
);
app.get('/admin/users/:user', async c => {
  const user = UserId.parse(c.req.param('user'));
  const summary = await c.env.MEMBER.get(c.env.MEMBER.idFromName(user)).summary(Number(c.env.DAILY_KEY_LIMIT));
  return c.json({ ...summary, flag: await marks(c.env).flagOf(user) });
});

app.post('/feedback', async c => {
  const entry = await body(
    c.req.raw,
    z.object({
      category: z.enum(['bug', 'feature', 'complaint']),
      subject: z.string().trim().min(3).max(120),
      message: z.string().trim().min(10).max(3000),
    }),
  );
  if (!(await content(c.env).addFeedback({ ...entry, user: c.get('user'), email: c.get('email') })))
    throw new HTTPException(429, { message: 'You have sent several requests. Please try again later.' });
  return c.body(null, 201);
});

/** The student's own reports and feedback with the admin's replies. Paths sit under /feedback for the edge allowlist. */
app.get('/feedback/inbox', async c =>
  c.json(await content(c.env).inbox(c.get('user')), 200, { 'Cache-Control': 'private, no-store' }),
);
app.post('/feedback/reply', async c => {
  const { key, text } = await body(c.req.raw, z.object({ key: ThreadKey, text: ReplyText }));
  const result = await content(c.env).reply(key, text, { user: c.get('user') });
  if (result === 'missing') throw new HTTPException(404, { message: 'This conversation no longer exists.' });
  if (result === 'busy') throw new HTTPException(429, { message: 'You have sent many messages. Please try again later.' });
  return c.body(null, 204);
});

/** Crash reports from the app, signed in or not. Grouped and counted by the Content object; read in Admin → Crashes. */
app.get('/content/app-version', async c =>
  c.json(await content(c.env).appVersion(), 200, { 'Cache-Control': 'public, max-age=300' }),
);

app.post('/crash', async c => {
  const crash = await body(
    c.req.raw,
    z.object({
      message: z.string().trim().min(1).max(500),
      stack: z.string().max(4000).default(''),
      where: z.string().max(200).default(''),
      version: z.string().max(20).default(''),
      platform: z.string().max(200).default(''),
    }),
  );
  const me = await signedIn(c.env, c.req.header('Authorization'), {});
  await content(c.env).crash(crash, me?.email);
  return c.body(null, 204);
});
app.get('/admin/students', async c => c.json(await marks(c.env).students()));
app.get('/admin/online', async c => c.json(await marks(c.env).online()));
app.get('/admin/app-version', async c => c.json(await content(c.env).appVersion()));
app.put('/admin/app-version', async c => {
  const rule = await body(
    c.req.raw,
    z.object({ min: z.string().regex(/^\d+\.\d+\.\d+$/), blockAt: z.number().int().positive() }).nullable(),
  );
  await content(c.env).setAppVersion(rule, c.get('who'));
  return c.body(null, 204);
});
/** Shows the student an "update the app" prompt at their next check-in. */
app.post('/admin/nudge', async c => {
  const { user } = await body(c.req.raw, z.object({ user: UserId }));
  await marks(c.env).nudge(user);
  await content(c.env).log(c.get('who'), 'nudge to update', user);
  return c.body(null, 204);
});
/** Daily activity for the last 60 days: active students and sign-ups (Marks), answers (each bank's Stats). */
app.get('/admin/activity', async c => {
  const banks = await content(c.env).banks();
  const [days, ...perBank] = await Promise.all([
    marks(c.env).days(60),
    ...banks.map(b => c.env.STATS.get(c.env.STATS.idFromName(b.id)).daily(60)),
  ]);
  const answers: Record<string, number> = {};
  for (const counts of perBank) for (const [day, n] of Object.entries(counts)) answers[day] = (answers[day] ?? 0) + n;
  return c.json({ days, answers });
});
app.get('/admin/usage', async c => c.json(await cloudflareUsage(c.env)));
app.post('/admin/devices/reset', async c => {
  const { user } = await body(c.req.raw, z.object({ user: UserId }));
  await c.env.MEMBER.get(c.env.MEMBER.idFromName(user)).resetDevices();
  await content(c.env).log(c.get('who'), 'reset devices', user);
  return c.body(null, 204);
});
app.get('/admin/announcement', async c => c.json(await content(c.env).announcement()));
app.put('/admin/announcement', async c => {
  const a = await body(c.req.raw, z.object({ text: z.string().trim().max(300), tone: z.enum(['info', 'warning']) }));
  await content(c.env).setAnnouncement(a.text ? a : null, c.get('who'));
  return c.body(null, 204);
});
app.get('/admin/crashes', async c => c.json(await content(c.env).crashes()));
app.post('/admin/crashes/status', async c => {
  const { key, status } = await body(
    c.req.raw,
    z.object({ key: z.string().max(60), status: z.enum(['open', 'fixed', 'delete']) }),
  );
  await content(c.env).setCrash(key, status, c.get('who'));
  return c.body(null, 204);
});

/** A student reports a problem with a question (the player's Feedback button). */
app.post('/reports', async c => {
  const r = await body(
    c.req.raw,
    z.object({
      bankId: BankId,
      qid: Qid,
      version: z.number().int().positive(),
      reason: z.enum(['error', 'unclear', 'image', 'other']),
      text: z.string().trim().max(2000),
    }),
  );
  if (!(await content(c.env).report({ ...r, user: c.get('user'), email: c.get('email') })))
    throw new HTTPException(429, { message: 'You have sent many reports this hour. Please try again later.' });
  return c.body(null, 204);
});

/** Published, encrypted releases. Public: without keys they are unreadable. Chunk and image names are content hashes. */
/** Published books and their topic catalogs are in the private R2 bucket. */
async function libraryCatalog(bucket: R2Bucket) {
  const entry = await bucket.get('library/catalog.json');
  return entry ? LibraryCatalog.parse(await entry.json()) : [];
}

const booksFor = async (c: { env: Env; get(k: 'email' | 'user'): string; get(k: 'exam'): string | undefined }) => {
  const admin = isAdminEmail(c.env, c.get('email'));
  const exam = admin ? undefined : await examOf(c);
  return (await libraryCatalog(c.env.CONTENT_FILES)).filter(b => admin || forExam(b, exam));
};
app.get('/library/books', async c => c.json(await booksFor(c), 200, { 'Cache-Control': 'private, no-store' }));

app.get('/library/books/:id/:version/:file', async c => {
  const id = BookSlug.safeParse(c.req.param('id'));
  const version = Sha256.safeParse(c.req.param('version'));
  const file = c.req.param('file');
  if (!id.success || !version.success) return c.body(null, 404);
  const books = await booksFor(c);
  const book = books.find(book => book.id === id.data && book.sha256 === version.data);
  if (!book) return c.body(null, 404);
  const part = /^part-(0|[1-9][0-9]?)\.pdf$/.exec(file);
  const partSize = part ? book.parts?.[Number(part[1])] : undefined;
  if (file !== 'catalog.json' && !(file === 'book.pdf' && !book.parts) && !partSize) return c.body(null, 404);
  const obj = await c.env.CONTENT_FILES.get(`library/books/${book.id}/${book.sha256}/${file}`);
  if (!obj) return c.body(null, 404);
  return c.body(obj.body, 200, {
    'Cache-Control': 'private, no-store',
    'Content-Type': file === 'catalog.json' ? 'application/json' : 'application/pdf',
    'Content-Length': String(obj.size),
    'X-Content-Type-Options': 'nosniff',
  });
});

app.get('/content/:bankId/:path{.+}', async c => {
  const bankId = BankId.parse(c.req.param('bankId'));
  const path = c.req.param('path');
  if (path !== 'manifest.json' && !/^(?:(?:chunks|images)\/[0-9a-f]{32}\.\w+|packs\/[0-9a-f]{32}\.bin)$/.test(path))
    return c.body(null, 404);
  const cacheKey = new Request(new URL(c.req.url).toString());
  const hit = await caches.default.match(cacheKey);
  if (hit) return new Response(hit.body, hit);
  await flood(c);
  const obj = await c.env.CONTENT_FILES.get(`${bankId}/${path}`);
  if (!obj) return c.body(null, 404);
  const res = new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType ?? 'application/octet-stream',
      'Cache-Control': path === 'manifest.json' ? 'public, max-age=60' : 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
    },
  });
  c.executionCtx.waitUntil(caches.default.put(cacheKey, res.clone()));
  return res;
});

/** Progress backup per (user, bank). ETag + If-Match stop two devices from overwriting each other. */
const bareEtag = (etag: string) => etag.replace(/^W\//, '').replaceAll('"', '');
const backupKey = (user: string, bankId: string) => `backups/${user}/${BankId.parse(bankId)}.json`;

// shortcut: one global counter object handles ~1,000 backups a second; shard it by user if traffic gets there.
const r2Budget = async (env: Env, op: 'read' | 'write', file: string, size = 0) => {
  const result = await env.USAGE.get(env.USAGE.idFromName('r2')).take(op, file, size, R2_CAPS);
  if (result === 'user')
    throw new HTTPException(413, { message: 'This account’s backups are too large. Your progress is safe on this device.' });
  if (result !== 'ok')
    throw new HTTPException(503, { message: 'Backups are paused until next month. Your progress is safe on this device.' });
};

app.get('/backup/:bankId', async c => {
  await r2Budget(c.env, 'read', backupKey(c.get('user'), c.req.param('bankId')));
  const obj = await c.env.BACKUPS.get(backupKey(c.get('user'), c.req.param('bankId')));
  if (!obj) return c.body(null, 404);
  return c.body(obj.body, 200, { 'Content-Type': 'application/json', ETag: obj.httpEtag });
});

app.put('/backup/:bankId', async c => {
  const text = await c.req.text();
  const size = new TextEncoder().encode(text).length;
  if (size > MAX_BACKUP_BYTES) throw new HTTPException(413);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HTTPException(400, { message: 'bad request' });
  }
  if (!z.object({ tests: z.array(z.unknown()), deleted: z.array(z.string()) }).safeParse(parsed).success)
    throw new HTTPException(400);
  await r2Budget(c.env, 'write', backupKey(c.get('user'), c.req.param('bankId')), size);
  const ifMatch = c.req.header('If-Match');
  const obj = await c.env.BACKUPS.put(backupKey(c.get('user'), c.req.param('bankId')), text, {
    // No If-Match means "create only": a device that never synced must read the backup first.
    // Cloudflare weakens ETags on compressed responses (W/"…"); R2 compares the bare value.
    onlyIf: ifMatch ? { etagMatches: bareEtag(ifMatch) } : new Headers({ 'If-None-Match': '*' }),
  });
  if (!obj) return c.body(null, 412);
  return c.body(null, 204, { ETag: obj.httpEtag });
});

/** Anonymous answer counts, sent when a test ends. */
app.post('/answers', async c => {
  const { bankId, answers } = await body(
    c.req.raw,
    z.object({
      bankId: BankId,
      answers: z
        .array(
          z.object({
            id: Qid,
            choice: Choice,
            correct: z.boolean(),
            t: z.number().int().min(0).max(3_600_000).optional(), // ms spent
            s: z.string().min(1).max(80).optional(), // subject
            y: z.string().min(1).max(80).optional(), // system
          }),
        )
        .max(60),
    }),
  );
  // Answer times feed the suspicion score; suspended accounts no longer count toward everyone's stats.
  // shortcut: trusts the client's counts (capped at 60 per call); dedupe per user if stats get gamed.
  if (await member(c).noteAnswers(answers.flatMap(a => (a.t === undefined ? [] : [a.t])))) return c.body(null, 204);
  await c.env.STATS.get(c.env.STATS.idFromName(bankId)).add(c.get('user'), answers);
  return c.body(null, 204);
});

/** % answered correctly and per-choice counts for the whole bank, cached at the edge for 10 minutes. */
app.get('/stats/:bankId', async c => {
  const bankId = BankId.parse(c.req.param('bankId'));
  const cache = caches.default;
  const cacheKey = new Request(`https://stats.cache/v2/${bankId}`); // v2: { q, h } shape
  const hit = await cache.match(cacheKey);
  if (hit) return new Response(hit.body, hit);
  const res = Response.json(await c.env.STATS.get(c.env.STATS.idFromName(bankId)).snapshot(), {
    headers: { 'Cache-Control': 'public, max-age=600' },
  });
  c.executionCtx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
});

app.onError((err, c) =>
  err instanceof HTTPException ? c.json({ error: err.message || 'error' }, err.status) : c.json({ error: 'server error' }, 500),
);

export default app;
export { Content, Support };

type Device = { id: string; label: string; lastSeen: number };

/** One per user: registered devices, the active session, the Turnstile pass and today's unlocked questions. */
export class Member extends DurableObject {
  private get = <T>(key: string) => this.ctx.storage.get<T>(key);

  async allows(deviceId: string, sessionId: string) {
    const active = await this.get<DeviceSession>('activeSession');
    return active?.deviceId === deviceId && active?.sessionId === sessionId;
  }

  /** multi: an admin account, which may stay signed in on several devices at once. */
  async heartbeat(incoming: DeviceSession, multi = false) {
    const values = await this.ctx.storage.get(['banned', 'activeSession', 'humanUntil']);
    if (values.get('banned')) return { state: 'banned' as const, human: false };
    const active = values.get('activeSession') as DeviceSession | undefined;
    if (!multi && (active?.deviceId !== incoming.deviceId || active.sessionId !== incoming.sessionId))
      return { state: 'elsewhere' as const, human: false };
    return { state: 'ok' as const, human: Number(values.get('humanUntil')) > Date.now() };
  }

  async checkin(incoming: DeviceSession, label: string, multi = false) {
    const now = Date.now();
    return this.ctx.storage.transaction(async tx => {
      if (await tx.get<boolean>('banned')) return { status: 'banned' as const, devices: [], human: false };
      if (multi) {
        // Admins: never sign another device out. Keep each device in the list (newest first, at most 8).
        const old = ((await tx.get<Device[]>('devices')) ?? []).filter(d => d.id !== incoming.deviceId);
        const devices = [{ id: incoming.deviceId, label: label || 'Device', lastSeen: now }, ...old].slice(0, 8);
        await tx.put({ activeSession: incoming, devices });
        await tx.delete('active');
        const human = ((await tx.get<number>('humanUntil')) ?? 0) > now;
        return { status: 'ok' as const, devices, human };
      }
      const active = await tx.get<DeviceSession>('activeSession');
      const legacyDevice = await tx.get<string>('active');
      const decision = chooseDeviceSession(active, legacyDevice, incoming, now);
      if (decision === 'sign-in') return { status: 'elsewhere' as const, devices: [], human: false };
      const devices = [{ id: incoming.deviceId, label: label || 'Device', lastSeen: now }];
      if (decision === 'replace') {
        await tx.put({ activeSession: incoming, devices });
        if (active && active.deviceId !== incoming.deviceId) await tx.delete('humanUntil');
        await tx.delete('active');
      } else {
        await tx.put('devices', devices);
      }
      const human = ((await tx.get<number>('humanUntil')) ?? 0) > now;
      return { status: 'ok' as const, devices, human };
    });
  }

  async markHuman(incoming: DeviceSession, until: number, multi = false) {
    return this.ctx.storage.transaction(async tx => {
      const active = await tx.get<DeviceSession>('activeSession');
      if (!multi && (active?.deviceId !== incoming.deviceId || active.sessionId !== incoming.sessionId)) return false;
      await tx.put('humanUntil', until);
      return true;
    });
  }

  /** The exam this account is for. The first one seen sticks: studying for another exam needs another account. */
  async examOf(claimed: string | undefined) {
    const existing = await this.get<string>('exam');
    if (existing || !claimed) return existing;
    return this.ctx.storage.transaction(async tx => {
      const kept = await tx.get<string>('exam');
      if (kept) return kept;
      await tx.put('exam', claimed);
      return claimed;
    });
  }

  /** True the first time this account's mark is seen, so the caller records it once. */
  async rememberMark(mark: string) {
    if ((await this.get<string>('mark')) === mark) return false;
    await this.ctx.storage.put('mark', mark);
    return true;
  }

  /** For the admin portal: devices, suspension, today's questions and the current suspicion score. */
  async summary(limit: number) {
    const now = Date.now();
    const today = await this.get<{ day: string; ids: string[] }>('today');
    const distinct = today?.day === new Date(now).toISOString().slice(0, 10) ? today.ids.length : 0;
    const calls = ((await this.get<number[]>('calls')) ?? []).filter(t => now - t < 3_600_000);
    return {
      banned: !!(await this.get<boolean>('banned')),
      devices: (await this.get<Device[]>('devices')) ?? [],
      today: distinct,
      perDay: (await this.get<Record<string, number>>('perDay')) ?? {}, // answers sent per day
      ...suspicion({
        distinct,
        limit,
        calls,
        opened: (await this.get<number[]>('opened')) ?? [],
        times: (await this.get<number[]>('times')) ?? [],
        now,
      }),
    };
  }

  /** Signs the account out everywhere: the next check-in from any device becomes the active one. */
  async resetDevices() {
    await this.ctx.storage.delete(['activeSession', 'active', 'devices', 'humanUntil']);
  }

  async setBanned(banned: boolean) {
    await this.ctx.storage.put('banned', banned);
  }

  /** Keeps the last 200 answer times for the suspicion score. True when the account is suspended. */
  async noteAnswers(times: number[]) {
    if (await this.get<boolean>('banned')) return true;
    if (times.length) await this.ctx.storage.put('times', [...((await this.get<number[]>('times')) ?? []), ...times].slice(-200));
    const perDay = (await this.get<Record<string, number>>('perDay')) ?? {};
    perDay[today()] = (perDay[today()] ?? 0) + times.length;
    const keep = dayAgo(90);
    await this.ctx.storage.put('perDay', Object.fromEntries(Object.entries(perDay).filter(([d]) => d >= keep)));
    return false;
  }

  /**
   * Counts distinct questions per day and scores the account for scraping. Returns keys left (-1 over the limit) with
   * the score, or why the device may not unlock. A score at FLAG_AT halves today's limit and flags the account once a day.
   */
  async take(deviceId: string, sessionId: string, ids: string[], limit: number, needHuman: boolean) {
    if (await this.get<boolean>('banned')) return 'banned' as const;
    if (!(await this.allows(deviceId, sessionId))) return 'elsewhere' as const;
    if (needHuman && ((await this.get<number>('humanUntil')) ?? 0) < Date.now()) return 'human' as const;
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const saved = await this.get<{ day: string; ids: string[] }>('today');
    const seen = new Set(saved?.day === today ? saved.ids : []);
    const next = new Set([...seen, ...ids]);
    const calls = [...((await this.get<number[]>('calls')) ?? []).filter(t => now - t < 3_600_000), now].slice(-100);
    const opened = [
      ...((await this.get<number[]>('opened')) ?? []).filter(t => now - t < 3_600_000),
      ...Array<number>(next.size - seen.size).fill(now),
    ].slice(-1000);
    const { score, reasons } = suspicion({
      distinct: next.size,
      limit,
      calls,
      opened,
      times: (await this.get<number[]>('times')) ?? [],
      now,
    });
    const flagNow = score >= FLAG_AT && (await this.get<string>('flagged')) !== today;
    const cap = score >= FLAG_AT ? Math.floor(limit / 2) : limit;
    await this.ctx.storage.put({
      calls,
      opened,
      ...(flagNow && { flagged: today }),
      ...(next.size <= cap && next.size !== seen.size && { today: { day: today, ids: [...next] } }),
    });
    // A flagged account must pass the human check again (where Turnstile is on): headless scrapers stop here.
    if (flagNow) await this.ctx.storage.delete('humanUntil');
    return { left: next.size > cap ? -1 : cap - next.size, score, reasons, flagNow };
  }
}

/** One per restricted bank: email -> expiry (null = no expiry). */
export class Access extends DurableObject {
  async grant(emails: string[], expiresAt: number | null) {
    await this.ctx.storage.put(Object.fromEntries(emails.map(e => [e, expiresAt])));
  }
  async revoke(emails: string[]) {
    await this.ctx.storage.delete(emails);
  }
  async check(email: string) {
    const expiresAt = await this.ctx.storage.get<number | null>(email);
    if (expiresAt === undefined || (expiresAt !== null && expiresAt < Date.now())) return null;
    return { expiresAt };
  }
  async list() {
    return Object.fromEntries(await this.ctx.storage.list<number | null>());
  }
}

type Counts = { n: number; c: number; ch: Partial<Record<z.infer<typeof Choice>, number>>; t?: number; nt?: number };
type Answer = { id: string; choice: z.infer<typeof Choice>; correct: boolean; t?: number; s?: string; y?: string };
const MIN_ANSWERS = 5; // a student joins a score histogram after this many answers in it
const MAX_TIME_MS = 600_000; // one long pause shouldn't skew others' average time
const bucket = (u: { a: number; c: number }) => (u.a >= MIN_ANSWERS ? Math.round((u.c / u.a) * 100) : null);

/**
 * One per bank. Keys: `q:<qid>` running answer counts and time per question; `u:<group>:<user>` a student's answered and
 * correct per group (`all`, `sub:<subject>`, `sys:<system>`); `h:<group>` how many students score each whole percent
 * (101 slots), for percentile ranks without exposing anyone's numbers.
 */
export class Stats extends DurableObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // v1 stored question counts under bare ids; move them under `q:` once.
    ctx.blockConcurrencyWhile(async () => {
      if (await ctx.storage.get('v')) return;
      const old = [...(await ctx.storage.list<Counts>())];
      for (let i = 0; i < old.length; i += 128) {
        const part = old.slice(i, i + 128);
        await ctx.storage.put(Object.fromEntries(part.map(([k, v]) => [`q:${k}`, v])));
        await ctx.storage.delete(part.map(([k]) => k));
      }
      await ctx.storage.put('v', 2);
    });
  }

  async add(user: string, answers: Answer[]) {
    const dayKey = `d:${today()}`;
    await this.ctx.storage.put(dayKey, ((await this.ctx.storage.get<number>(dayKey)) ?? 0) + answers.length);
    const now = await this.getMany<unknown>([
      ...new Set(answers.flatMap(a => [`q:${a.id}`, ...groups(a).flatMap(g => [`u:${g}:${user}`, `h:${g}`])])),
    ]);
    for (const a of answers) {
      const key = `q:${a.id}`;
      const s = (now.get(key) as Counts | undefined) ?? { n: 0, c: 0, ch: {} };
      s.n++;
      if (a.correct) s.c++;
      s.ch[a.choice] = (s.ch[a.choice] ?? 0) + 1;
      if (a.t !== undefined) {
        s.t = (s.t ?? 0) + Math.min(a.t, MAX_TIME_MS);
        s.nt = (s.nt ?? 0) + 1;
      }
      now.set(key, s);
      for (const g of groups(a)) {
        const uk = `u:${g}:${user}`;
        const hk = `h:${g}`;
        const u = (now.get(uk) as { a: number; c: number } | undefined) ?? { a: 0, c: 0 };
        const h = (now.get(hk) as number[] | undefined) ?? Array(101).fill(0);
        const before = bucket(u);
        const after = bucket({ a: u.a + 1, c: u.c + (a.correct ? 1 : 0) });
        if (before !== null) h[before]--;
        if (after !== null) h[after]++;
        now.set(uk, { a: u.a + 1, c: u.c + (a.correct ? 1 : 0) });
        now.set(hk, h);
      }
    }
    const entries = [...now];
    for (let i = 0; i < entries.length; i += 128) await this.ctx.storage.put(Object.fromEntries(entries.slice(i, i + 128)));
  }

  /** Answers per day for the admin, the last `n` days. */
  async daily(n: number) {
    const from = dayAgo(n);
    const out: Record<string, number> = {};
    for (const [k, v] of await this.ctx.storage.list<number>({ prefix: 'd:', start: `d:${from}` })) out[k.slice(2)] = v;
    return out;
  }

  /** Public, anonymous: per-question counts and the score histograms. */
  async snapshot() {
    const strip = <T>(m: Map<string, T>) => Object.fromEntries([...m].map(([k, v]) => [k.slice(2), v]));
    return {
      q: strip(await this.ctx.storage.list<Counts>({ prefix: 'q:' })),
      h: strip(await this.ctx.storage.list<number[]>({ prefix: 'h:' })),
    };
  }

  /** storage.get takes at most 128 keys at a time. */
  private async getMany<T>(keys: string[]) {
    const out = new Map<string, T>();
    for (let i = 0; i < keys.length; i += 128)
      for (const [k, v] of await this.ctx.storage.get<T>(keys.slice(i, i + 128))) out.set(k, v);
    return out;
  }
}

const groups = (a: Answer) => ['all', ...(a.s ? [`sub:${a.s}`] : []), ...(a.y ? [`sys:${a.y}`] : [])];

/** One for the whole app: R2 operations this month and the size of every backup file, to stay inside the free tier. */
export class Usage extends DurableObject {
  /**
   * Counts one R2 operation; 'month' or 'user' (and nothing counted) when it would pass the app's or the account's cap.
   * A write records the file's new size. Files are `backups/<user>/<bank>.json`.
   */
  async take(op: 'read' | 'write', file: string, size: number, caps: typeof R2_CAPS) {
    const ops = `${new Date().toISOString().slice(0, 7)}:${op}`;
    const sizeKey = `size:${file}`;
    const userKey = `user:${file.split('/')[1]}`;
    const now = await this.ctx.storage.get<number>([ops, 'bytes', sizeKey, userKey]);
    const count = now.get(ops) ?? 0;
    const delta = op === 'write' ? size - (now.get(sizeKey) ?? 0) : 0;
    const bytes = (now.get('bytes') ?? 0) + delta;
    // Accounts from before this total existed start at 0, so a shrinking backup can't go negative.
    const userBytes = Math.max(0, (now.get(userKey) ?? 0) + delta);
    if (count >= caps[op] || bytes > caps.bytes) return 'month' as const;
    if (op === 'write' && delta > 0 && userBytes > caps.userBytes) return 'user' as const;
    // A write that then fails (412) still records its size; the next successful write corrects it.
    await this.ctx.storage.put(
      op === 'write' ? { [ops]: count + 1, bytes, [sizeKey]: size, [userKey]: userBytes } : { [ops]: count + 1 },
    );
    return 'ok' as const;
  }
}

type Flag = { user: string; email: string; score: number; reasons: string[]; at: number; banned?: boolean };

/** One for the whole app: copy mark -> account, and accounts the suspicion score flagged for review. */
export class Marks extends DurableObject {
  async save(mark: string, user: string, email: string) {
    await this.ctx.storage.put(`m:${mark}`, { user, email });
  }
  async find(mark: string) {
    return (await this.ctx.storage.get<{ user: string; email: string }>(`m:${mark}`)) ?? null;
  }
  async flag(user: string, email: string, score: number, reasons: string[]) {
    const old = await this.ctx.storage.get<Flag>(`f:${user}`);
    await this.ctx.storage.put(`f:${user}`, { user, email, score, reasons, at: Date.now(), banned: old?.banned });
  }
  async noteBan(user: string, banned: boolean) {
    const old = await this.ctx.storage.get<Flag>(`f:${user}`);
    await this.ctx.storage.put(`f:${user}`, { email: '', score: 0, reasons: [], at: Date.now(), ...old, user, banned });
  }
  async flagOf(user: string) {
    return (await this.ctx.storage.get<Flag>(`f:${user}`)) ?? null;
  }
  /** Accounts whose email contains the text. Scans every account. */
  // shortcut: a full scan, fine for tens of thousands of accounts; add an email index past that.
  async search(text: string) {
    const q = text.toLowerCase();
    const out: { user: string; email: string; mark: string }[] = [];
    for (const [k, v] of await this.ctx.storage.list<{ user: string; email: string }>({ prefix: 'm:' }))
      if (v.email.includes(q) && out.length < 50) out.push({ ...v, mark: k.slice(2) });
    return out;
  }
  async flags() {
    return [...(await this.ctx.storage.list<Flag>({ prefix: 'f:' })).values()].sort((a, b) => b.at - a.at);
  }
  // Admin → Online now: who did a full check-in recently (apps do one every ~15 minutes while open). Kept in memory
  // only, so it costs no storage writes or extra requests. It starts empty when this object restarts (a deploy, or a
  // quiet spell with no check-ins); `since` tells the admin page how long it has been counting.
  private live = new Map<string, Online>();
  private liveSince = Date.now();
  private peak = { day: '', count: 0, at: 0 };

  private noteOnline(student: Omit<Student, 'joined' | 'lastSeen' | 'days' | 'nudge'>, old: Student | undefined, now: number) {
    const prev = this.live.get(student.user);
    this.live.set(student.user, {
      user: student.user,
      email: student.email,
      platform: student.platform,
      version: student.version,
      profile: student.profile ?? prev?.profile ?? old?.profile,
      at: now,
      // Start of this stretch of use: carried over while check-ins keep coming, reset after a gap.
      start: prev && now - prev.at < ONLINE_FOR ? prev.start : now,
    });
    for (const [user, o] of this.live) if (now - o.at >= ONLINE_FOR) this.live.delete(user);
    const day = today();
    if (this.peak.day !== day || this.live.size > this.peak.count) this.peak = { day, count: this.live.size, at: now };
  }

  /** Students seen in the last ONLINE_FOR, most recent first. */
  async online() {
    const now = Date.now();
    const students = [...this.live.values()].filter(o => now - o.at < ONLINE_FOR).sort((a, b) => b.at - a.at);
    return { students, since: this.liveSince, window: ONLINE_FOR, peak: this.peak.day === today() ? this.peak : null };
  }

  /** The admin's student directory: one record per account, refreshed at most hourly from check-ins. */
  /** Returns when the admin last nudged this student to update (0 for never). */
  async seen(student: Omit<Student, 'joined' | 'lastSeen' | 'days' | 'nudge'>) {
    const key = `s:${student.user}`;
    const old = await this.ctx.storage.get<Student>(key);
    const now = Date.now();
    this.noteOnline(student, old, now);
    const day = today();
    const firstToday = old?.days?.at(-1) !== day;
    if (
      old &&
      !firstToday &&
      now - old.lastSeen < 3600_000 &&
      old.version === student.version &&
      JSON.stringify(old.profile) === JSON.stringify(student.profile)
    )
      return old.nudge ?? 0;
    const days = firstToday ? [...(old?.days ?? []), day].slice(-120) : (old?.days ?? [day]);
    await this.ctx.storage.put(key, {
      ...old,
      ...student,
      profile: student.profile ?? old?.profile,
      joined: old?.joined ?? now,
      lastSeen: now,
      days,
    });
    if (firstToday) {
      const counts = (await this.ctx.storage.get<DayCounts>(`d:${day}`)) ?? { active: 0, joined: 0 };
      await this.ctx.storage.put(`d:${day}`, { active: counts.active + 1, joined: counts.joined + (old ? 0 : 1) });
    }
    return old?.nudge ?? 0;
  }
  async nudge(user: string) {
    const old = await this.ctx.storage.get<Student>(`s:${user}`);
    if (old) await this.ctx.storage.put(`s:${user}`, { ...old, nudge: Date.now() });
  }
  /** Active students and sign-ups per day, the last `n` days. */
  async days(n: number) {
    const out: Record<string, DayCounts> = {};
    for (const [k, v] of await this.ctx.storage.list<DayCounts>({ prefix: 'd:', start: `d:${dayAgo(n)}` })) out[k.slice(2)] = v;
    return out;
  }
  // shortcut: returns every student at once, fine for tens of thousands; page it past that.
  async students() {
    return [...(await this.ctx.storage.list<Student>({ prefix: 's:' })).values()].sort((a, b) => b.lastSeen - a.lastSeen);
  }
}

export type Student = {
  user: string;
  email: string;
  mark: string;
  platform: string;
  version: string;
  profile?: z.infer<typeof Profile>;
  joined: number;
  lastSeen: number;
  days?: string[]; // days the app was opened (UTC), the last 120
  nudge?: number; // when the admin last asked this student to update
};
type DayCounts = { active: number; joined: number };
/** A full check-in comes every 15 minutes while the app is open, plus a little jitter and retry time. */
const ONLINE_FOR = 20 * 60_000;
type Online = Pick<Student, 'user' | 'email' | 'platform' | 'version' | 'profile'> & { at: number; start: number };
const today = () => new Date().toISOString().slice(0, 10);
const dayAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

// Free plan limits (Workers Free): requests per day, R2 storage and operations per month.
const FREE = { workers: 100_000, durableObjects: 100_000, r2Bytes: 10e9, r2ClassA: 1_000_000, r2ClassB: 10_000_000 };
const CLASS_B = new Set(['GetObject', 'HeadObject', 'HeadBucket', 'UsageSummary', 'GetBucketEncryption', 'GetBucketLocation']);

/** Today's requests and this month's R2 use from Cloudflare's analytics, with the free plan's limits. */
async function cloudflareUsage(env: Env) {
  if (!env.CF_ANALYTICS_TOKEN || !env.CF_ACCOUNT_ID) return { configured: false, limits: FREE };
  const day = today();
  const month = `${day.slice(0, 7)}-01`;
  const query = `query($a: string!, $day: Date!, $month: Date!, $since: Time!) { viewer { accounts(filter: {accountTag: $a}) {
    workers: workersInvocationsAdaptive(limit: 1000, filter: {date_geq: $day}) { sum { requests errors } dimensions { scriptName } }
    durable: durableObjectsInvocationsAdaptiveGroups(limit: 1000, filter: {date_geq: $day}) { sum { requests } }
    storage: r2StorageAdaptiveGroups(limit: 100, filter: {datetime_geq: $since}, orderBy: [datetime_DESC]) { max { objectCount payloadSize metadataSize } dimensions { bucketName datetime } }
    ops: r2OperationsAdaptiveGroups(limit: 1000, filter: {date_geq: $month}) { sum { requests } dimensions { actionType } }
  } } }`;
  const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query,
      variables: { a: env.CF_ACCOUNT_ID, day, month, since: new Date(Date.now() - 2 * 86_400_000).toISOString() },
    }),
  });
  const json = (await res.json().catch(() => null)) as {
    data?: {
      viewer: {
        accounts: Record<
          string,
          { sum?: Record<string, number>; max?: Record<string, number>; dimensions?: Record<string, string> }[]
        >[];
      };
    };
    errors?: { message: string }[];
  } | null;
  const a = json?.data?.viewer.accounts[0];
  if (!a) return { configured: true, error: json?.errors?.[0]?.message ?? `Cloudflare answered ${res.status}`, limits: FREE };
  const sum = (rows: { sum?: Record<string, number> }[], f: string) => rows.reduce((n, r) => n + (r.sum?.[f] ?? 0), 0);
  // The newest storage sample per bucket.
  const buckets = new Map<string, { objects: number; bytes: number }>();
  for (const r of a.storage ?? [])
    if (r.dimensions && !buckets.has(r.dimensions.bucketName))
      buckets.set(r.dimensions.bucketName, {
        objects: r.max?.objectCount ?? 0,
        bytes: (r.max?.payloadSize ?? 0) + (r.max?.metadataSize ?? 0),
      });
  const ops = a.ops ?? [];
  return {
    configured: true,
    limits: FREE,
    workers: sum(a.workers ?? [], 'requests'),
    errors: sum(a.workers ?? [], 'errors'),
    byWorker: Object.fromEntries((a.workers ?? []).map(r => [r.dimensions?.scriptName ?? '?', r.sum?.requests ?? 0])),
    durableObjects: sum(a.durable ?? [], 'requests'),
    buckets: Object.fromEntries(buckets),
    r2ClassA: sum(
      ops.filter(r => !CLASS_B.has(r.dimensions?.actionType ?? '')),
      'requests',
    ),
    r2ClassB: sum(
      ops.filter(r => CLASS_B.has(r.dimensions?.actionType ?? '')),
      'requests',
    ),
  };
}
