// Usage: pnpm grant <bank-id> <email...> [--days N]   give accounts access to a restricted bank
//        pnpm grant <bank-id> <email...> --revoke      take it away (their downloaded copy locks at the next check-in)
//        pnpm grant <bank-id> --list                   show who has access
// Needs API_URL and ADMIN_TOKEN (same value as the Worker's secret) in the root .env.local.
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const days = flag('--days') ? Number(args[args.indexOf('--days') + 1]) : undefined;
const [bankId, ...rest] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--days');
const emails = rest;
const { API_URL, ADMIN_TOKEN } = process.env;
if (!bankId || !API_URL || !ADMIN_TOKEN)
  throw new Error('Usage: grant <bank-id> <email...> [--days N | --revoke | --list] (needs API_URL, ADMIN_TOKEN)');

const call = (path: string, body?: unknown) =>
  fetch(`${API_URL}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  }).then(async r => {
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
    return r.status === 204 ? null : r.json();
  });

if (flag('--list')) {
  const grants = (await call(`/admin/grants/${bankId}`)) as Record<string, number | null>;
  for (const [email, until] of Object.entries(grants))
    console.log(email, until ? `until ${new Date(until).toISOString()}` : 'no expiry');
} else {
  if (!emails.length) throw new Error('Give at least one email.');
  await call(flag('--revoke') ? '/admin/revoke' : '/admin/grants', { bankId, emails, days });
  console.log(`${flag('--revoke') ? 'Revoked' : 'Granted'} ${bankId} for ${emails.length} account(s).`);
}
