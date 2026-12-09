import { DurableObject } from 'cloudflare:workers';
import { type AppVersionRule, Bank, contentOf, type Question } from '@app/core';
import seedBanks from '../../../content/banks.json';

/** A bank as the admin portal keeps it: the student-facing fields plus its draft state and current release. */
export type AdminBank = Bank & { hidden: boolean; release?: number; count?: number; publishedAt?: number; sharedMedia?: boolean };
export type Report = {
  key: string;
  bankId: string;
  qid: string;
  version: number;
  reason: string;
  text: string;
  user: string;
  email: string;
  at: number;
  status: 'open' | 'done';
  replies?: Reply[];
};
export type StudentFeedback = {
  key: string;
  category: 'bug' | 'feature' | 'complaint';
  subject: string;
  message: string;
  user: string;
  email: string;
  at: number;
  status: 'open' | 'done';
  replies?: Reply[];
};
/** One message in the conversation under a report or feedback (Admin ↔ the student who sent it). */
export type Reply = { from: 'admin' | 'student'; text: string; at: number };
/** What a student sees in Messages: their own report or feedback and the replies, never other students' details. */
export type Thread = { key: string; title: string; text: string; at: number; status: 'open' | 'done'; replies: Reply[] };
/** A student's own reports and feedback (newest last) and how many admin replies they haven't read. */
type Inbox = { keys: string[]; unread: number };
/** One group of identical crashes (same message and first stack line), counted instead of stored again. */
export type Crash = {
  key: string;
  message: string;
  stack: string;
  where: string;
  version: string;
  platform: string;
  count: number;
  users: string[]; // up to 20 emails, to contact or check affected students
  first: number;
  last: number;
  status: 'open' | 'fixed';
};
export type Announcement = { text: string; tone: 'info' | 'warning'; at: number };
export type LogEntry = { at: number; who: string; action: string; target: string; detail?: string };

const inboxKey = (user: string) => `inbox:${user}`;
const MAX_INBOX = 100;
const MAX_REPLIES = 50;
const withKey = (inbox: Inbox | undefined, key: string): Inbox => {
  const keys = (inbox?.keys ?? []).filter(k => k !== key);
  return { keys: [...keys, key].slice(-MAX_INBOX), unread: inbox?.unread ?? 0 };
};
const threadOf = (item: Report | StudentFeedback): Thread => ({
  key: item.key,
  title: 'qid' in item ? `Question report: ${item.qid}` : item.subject,
  text: 'qid' in item ? item.text : item.message,
  at: item.at,
  status: item.status,
  replies: item.replies ?? [],
});
const stamp = () => `${Date.now().toString(36).padStart(9, '0')}-${crypto.randomUUID().slice(0, 6)}`;
const qKey = (bankId: string, id: string) => `q:${bankId}:${id}`;
const sameContent = (a: Question, b: Question) => JSON.stringify({ ...a, version: 0 }) === JSON.stringify({ ...b, version: 0 });

/**
 * One for the whole app: the admin copy of every bank and question, old question versions, student question reports
 * and the admin audit log. Keys: `bank:<id>`, `q:<bank>:<id>`, `v:<bank>:<id>:<version>`, `rep:<stamp>`, `log:<stamp>`.
 * Students never read this directly; they get encrypted releases built by the admin portal's Publish button.
 */
export class Content extends DurableObject {
  constructor(ctx: DurableObjectState, env: never) {
    super(ctx, env);
    // The banks that were in content/banks.json before the admin portal start out published, so nothing disappears.
    ctx.blockConcurrencyWhile(async () => {
      if (await ctx.storage.get('seeded')) return;
      for (const b of Bank.array().parse(seedBanks)) await ctx.storage.put(`bank:${b.id}`, { ...b, hidden: false, release: 1 });
      await ctx.storage.put('seeded', true);
    });
  }

  async banks() {
    return [...(await this.ctx.storage.list<AdminBank>({ prefix: 'bank:' })).values()];
  }

  async bank(bankId: string) {
    return this.ctx.storage.get<AdminBank>(`bank:${bankId}`);
  }

  /** `unread`: admin replies the student hasn't opened yet, sent with check-in so the app needs no extra request. */
  async studentCatalog(user?: string) {
    const [banks, announcement, inbox, appVersion] = await Promise.all([
      this.banks(),
      this.announcement(),
      user ? this.ctx.storage.get<Inbox>(inboxKey(user)) : undefined,
      this.appVersion(),
    ]);
    return { banks, announcement, unread: inbox?.unread ?? 0, appVersion };
  }

  /** The minimum app version the admin set; older apps are warned, then blocked from `blockAt`. */
  async appVersion() {
    return (await this.ctx.storage.get<AppVersionRule>('appVersion')) ?? null;
  }

  async setAppVersion(rule: AppVersionRule | null, who: string) {
    if (rule) await this.ctx.storage.put('appVersion', rule);
    else await this.ctx.storage.delete('appVersion');
    await this.log(
      who,
      rule ? 'minimum version set' : 'minimum version cleared',
      rule ? `${rule.min} from ${new Date(rule.blockAt).toISOString()}` : '',
    );
  }

  async saveBank(bank: AdminBank, who: string) {
    const old = await this.ctx.storage.get<AdminBank>(`bank:${bank.id}`);
    await this.ctx.storage.put(`bank:${bank.id}`, {
      ...bank,
      release: old?.release,
      count: old?.count,
      publishedAt: old?.publishedAt,
      sharedMedia: old?.sharedMedia,
    });
    await this.log(who, old ? 'edit bank' : 'create bank', bank.id);
  }

  async setRelease(bankId: string, release: number, count: number, who: string, sharedMedia?: boolean) {
    const bank = await this.ctx.storage.get<AdminBank>(`bank:${bankId}`);
    if (!bank) return false;
    await this.ctx.storage.put(`bank:${bankId}`, { ...bank, release, count, sharedMedia, publishedAt: Date.now() });
    await this.log(who, 'publish', bankId, `release ${release}, ${count} questions`);
    return true;
  }

  async questions(bankId: string) {
    return [...(await this.ctx.storage.list<Question>({ prefix: `q:${bankId}:` })).values()];
  }

  /**
   * Saves validated questions. Classification edits only affect the release index, so they keep the encrypted
   * question version. Other edits retain the previous version for students' old attempts.
   */
  async saveQuestions(bankId: string, incoming: Question[], who: string) {
    let created = 0;
    let updated = 0;
    for (let i = 0; i < incoming.length; i += 64) {
      const part = incoming.slice(i, i + 64);
      const old = await this.ctx.storage.get<Question>(part.map(q => qKey(bankId, q.id)));
      const writes: Record<string, Question> = {};
      for (const q of part) {
        const prev = old.get(qKey(bankId, q.id));
        if (prev && sameContent(prev, q)) continue;
        if (prev && prev.status === q.status && JSON.stringify(contentOf(prev)) === JSON.stringify(contentOf(q))) {
          writes[qKey(bankId, q.id)] = { ...q, version: prev.version };
          updated++;
          continue;
        }
        if (prev) {
          writes[`v:${bankId}:${q.id}:${prev.version}`] = prev;
          updated++;
        } else created++;
        writes[qKey(bankId, q.id)] = { ...q, version: prev ? prev.version + 1 : q.version };
      }
      await this.ctx.storage.put(writes);
    }
    if (created + updated)
      await this.log(
        who,
        incoming.length > 1 ? 'import' : created ? 'add question' : 'edit question',
        bankId,
        `${created} new, ${updated} changed`,
      );
    return { created, updated };
  }

  /** Status changes don't change the question's content, so they keep its version. */
  async setStatus(bankId: string, ids: string[], status: Question['status'], who: string) {
    const old = await this.ctx.storage.get<Question>(ids.map(id => qKey(bankId, id)));
    await this.ctx.storage.put(Object.fromEntries([...old].map(([k, q]) => [k, { ...q, status }])));
    await this.log(who, `mark ${status}`, bankId, ids.join(', ').slice(0, 300));
  }

  async history(bankId: string, id: string) {
    return [...(await this.ctx.storage.list<Question>({ prefix: `v:${bankId}:${id}:` })).values()].sort(
      (a, b) => b.version - a.version,
    );
  }

  async addFeedback(entry: Omit<StudentFeedback, 'key' | 'at' | 'status'>) {
    const key = `feedback:${stamp()}`;
    const now = Date.now();
    const limitsKey = `feedback-limit:${entry.user}`;
    return this.ctx.storage.transaction(async tx => {
      const recent = ((await tx.get<number[]>(limitsKey)) ?? []).filter(at => now - at < 3600_000);
      if (recent.length >= 5) return false;
      const inbox = withKey(await tx.get<Inbox>(inboxKey(entry.user)), key);
      await tx.put({
        [key]: { ...entry, key, at: now, status: 'open' },
        [limitsKey]: [...recent, now],
        [inboxKey(entry.user)]: inbox,
      });
      return true;
    });
  }

  async listFeedback() {
    return [...(await this.ctx.storage.list<StudentFeedback>({ prefix: 'feedback:', reverse: true, limit: 500 })).values()];
  }

  async resolveFeedback(key: string, status: StudentFeedback['status'], who: string) {
    const entry = await this.ctx.storage.get<StudentFeedback>(key);
    if (!entry) return false;
    await this.ctx.storage.put(key, { ...entry, status });
    await this.log(who, `feedback ${status}`, key);
    return true;
  }

  /** False when the account already sent 20 reports this hour, so spam can't bury real reports. */
  async report(r: Omit<Report, 'key' | 'at' | 'status'>) {
    const key = `rep:${stamp()}`;
    const now = Date.now();
    const limitsKey = `report-limit:${r.user}`;
    return this.ctx.storage.transaction(async tx => {
      const recent = ((await tx.get<number[]>(limitsKey)) ?? []).filter(at => now - at < 3600_000);
      if (recent.length >= 20) return false;
      const inbox = withKey(await tx.get<Inbox>(inboxKey(r.user)), key);
      await tx.put({ [key]: { ...r, key, at: now, status: 'open' }, [limitsKey]: [...recent, now], [inboxKey(r.user)]: inbox });
      return true;
    });
  }

  async reports() {
    return [...(await this.ctx.storage.list<Report>({ prefix: 'rep:', reverse: true, limit: 500 })).values()];
  }

  async setReport(key: string, status: Report['status'], who: string) {
    const r = await this.ctx.storage.get<Report>(key);
    if (!r) return;
    await this.ctx.storage.put(key, { ...r, status });
    await this.log(who, `report ${status}`, `${r.bankId}/${r.qid}`);
  }

  /** The student's conversations, newest activity first. Opening them marks the admin's replies as read. */
  async inbox(user: string) {
    return this.ctx.storage.transaction(async tx => {
      const inbox = await tx.get<Inbox>(inboxKey(user));
      if (!inbox) return [];
      const items = await tx.get<Report | StudentFeedback>(inbox.keys);
      if (inbox.unread) await tx.put(inboxKey(user), { ...inbox, unread: 0 });
      const last = (t: Thread) => t.replies.at(-1)?.at ?? t.at;
      return [...items.values()].map(threadOf).sort((a, b) => last(b) - last(a));
    });
  }

  /**
   * Adds a message under a report or feedback. A student may only answer their own, at most 20 times an hour; their
   * answer reopens it. An admin answer counts as unread for the student. 'missing' when it doesn't exist (or isn't
   * theirs), 'busy' at the limits.
   */
  async reply(key: string, text: string, by: { admin: string } | { user: string }) {
    const now = Date.now();
    return this.ctx.storage.transaction(async tx => {
      const item = await tx.get<Report | StudentFeedback>(key);
      if (!item || ('user' in by && item.user !== by.user)) return 'missing' as const;
      const replies = item.replies ?? [];
      if (replies.length >= MAX_REPLIES) return 'busy' as const;
      const reply: Reply = { from: 'admin' in by ? 'admin' : 'student', text, at: now };
      const updates: Record<string, unknown> = {
        [key]: { ...item, replies: [...replies, reply], ...('user' in by && { status: 'open' }) },
      };
      if ('user' in by) {
        const limitsKey = `reply-limit:${by.user}`;
        const recent = ((await tx.get<number[]>(limitsKey)) ?? []).filter(at => now - at < 3600_000);
        if (recent.length >= 20) return 'busy' as const;
        updates[limitsKey] = [...recent, now];
      } else {
        const inbox = withKey(await tx.get<Inbox>(inboxKey(item.user)), key); // older items weren't in an inbox yet
        updates[inboxKey(item.user)] = { ...inbox, unread: inbox.unread + 1 };
      }
      await tx.put(updates);
      return 'ok' as const;
    });
  }

  async crash(c: Pick<Crash, 'message' | 'stack' | 'where' | 'version' | 'platform'>, email: string | undefined) {
    const id = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${c.message}\n${c.stack.split('\n')[1] ?? ''}`));
    const key = `crash:${[...new Uint8Array(id).slice(0, 10)].map(b => b.toString(16).padStart(2, '0')).join('')}`;
    const now = Date.now();
    const old = await this.ctx.storage.get<Crash>(key);
    if (!old && (await this.ctx.storage.list({ prefix: 'crash:', limit: 1000 })).size >= 1000) return; // a flood of new kinds
    const users = old?.users ?? [];
    if (email && !users.includes(email) && users.length < 20) users.push(email);
    await this.ctx.storage.put(key, {
      ...c,
      key,
      count: (old?.count ?? 0) + 1,
      users,
      first: old?.first ?? now,
      last: now,
      status: 'open', // a crash that comes back after a fix is open again
    } satisfies Crash);
  }

  async crashes() {
    return [...(await this.ctx.storage.list<Crash>({ prefix: 'crash:' })).values()].sort((a, b) => b.last - a.last);
  }

  async setCrash(key: string, status: Crash['status'] | 'delete', who: string) {
    const c = await this.ctx.storage.get<Crash>(key);
    if (!c) return;
    if (status === 'delete') await this.ctx.storage.delete(key);
    else await this.ctx.storage.put(key, { ...c, status });
    await this.log(who, `crash ${status}`, c.message.slice(0, 80));
  }

  async announcement() {
    return (await this.ctx.storage.get<Announcement>('announcement')) ?? null;
  }

  async setAnnouncement(a: Omit<Announcement, 'at'> | null, who: string) {
    if (a) await this.ctx.storage.put('announcement', { ...a, at: Date.now() } satisfies Announcement);
    else await this.ctx.storage.delete('announcement');
    await this.log(who, a ? 'announcement set' : 'announcement cleared', a?.text.slice(0, 80) ?? '');
  }

  async log(who: string, action: string, target: string, detail?: string) {
    await this.ctx.storage.put(`log:${stamp()}`, { at: Date.now(), who, action, target, detail } satisfies LogEntry);
  }

  async logs() {
    return [...(await this.ctx.storage.list<LogEntry>({ prefix: 'log:', reverse: true, limit: 300 })).values()];
  }
}
