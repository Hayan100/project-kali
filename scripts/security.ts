// Usage: pnpm security find <file or "pasted text">   whose account copied this text (reads its hidden marks)
//        pnpm security flags                          accounts the suspicion score flagged, newest first
//        pnpm security ban <user-id> [--undo]          suspend an account (or lift it); the user id is shown by flags/find
// Needs API_URL and ADMIN_TOKEN (same value as the Worker's secret) in the root .env.local.
import { existsSync, readFileSync } from 'node:fs';
import { decodeMarks } from '../packages/core/src/mark.ts';

const [command, arg] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const undo = process.argv.includes('--undo');
const { API_URL, ADMIN_TOKEN } = process.env;
if (!API_URL || !ADMIN_TOKEN) throw new Error('Needs API_URL and ADMIN_TOKEN in .env.local');

const call = async (path: string, body?: unknown) => {
  const r = await fetch(`${API_URL}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
};

if (command === 'find' && arg) {
  const text = existsSync(arg) ? readFileSync(arg, 'utf8') : arg;
  const found = decodeMarks(text);
  if (!found.length) console.log('No marks in this text (it may have been retyped, or copied as an image).');
  for (const mark of found) {
    const owner = (await call(`/admin/marks/${mark}`)) as { user: string; email: string } | null;
    console.log(mark, owner ? `${owner.email}  (user ${owner.user})` : 'not a known account');
  }
} else if (command === 'flags') {
  const flags = (await call('/admin/flags')) as {
    user: string;
    email: string;
    score: number;
    reasons: string[];
    at: number;
    banned?: boolean;
  }[];
  if (!flags.length) console.log('No flagged accounts.');
  for (const f of flags)
    console.log(
      `${new Date(f.at).toISOString().slice(0, 16)}  ${f.email || '?'}  user ${f.user}  score ${f.score}${f.banned ? '  BANNED' : ''}\n    ${f.reasons.join('; ')}`,
    );
} else if (command === 'ban' && arg) {
  await call('/admin/ban', { user: arg, banned: !undo });
  console.log(`${undo ? 'Lifted the suspension of' : 'Suspended'} user ${arg}.`);
} else {
  throw new Error('Usage: security find <file|text> | flags | ban <user-id> [--undo]');
}
