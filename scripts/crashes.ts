// Prints the app's crash reports (newest first) for a developer or an AI to fix: `pnpm crashes`, `pnpm crashes --all`,
// `pnpm crashes fixed <key>`. Needs API_URL and ADMIN_TOKEN (same value as the Worker's secret) in the root .env.local.
const { API_URL, ADMIN_TOKEN } = process.env;
if (!API_URL || !ADMIN_TOKEN) throw new Error('Needs API_URL and ADMIN_TOKEN in .env.local');
const call = (path: string, init: RequestInit = {}) =>
  fetch(`${API_URL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, 'Content-Type': 'application/json' },
  });

const [cmd, key] = process.argv.slice(2);
if (cmd === 'fixed' || cmd === 'delete') {
  const res = await call('/admin/crashes/status', { method: 'POST', body: JSON.stringify({ key, status: cmd }) });
  console.log(res.ok ? `Marked ${key} ${cmd}.` : `Failed: ${res.status}`);
} else {
  type Crash = {
    key: string;
    status: string;
    count: number;
    last: number;
    message: string;
    where: string;
    version: string;
    platform: string;
    stack: string;
    users: string[];
  };
  const crashes = (await (await call('/admin/crashes')).json()) as Crash[];
  const shown = cmd === '--all' ? crashes : crashes.filter(c => c.status === 'open');
  if (!shown.length) console.log('No open crashes.');
  for (const c of shown)
    console.log(
      `\n## ${c.message}\nkey ${c.key} · ${c.status} · ${c.count}× · last ${new Date(c.last).toISOString()} · app ${c.version || '?'} · page ${c.where}\n${c.platform}\naffected: ${c.users.length}\n${c.stack}`,
    );
}
