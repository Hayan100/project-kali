// CI only: writes the private build config (app name, identifiers, live addresses) from repository secrets,
// so the public source carries none of it. WEB_ENV = apps/web/.env.production, TAURI_BRAND = tauri.brand.json.
// Locally, keep those two files next to the code instead (both are git-ignored).
import { readFileSync, writeFileSync } from 'node:fs';

const { WEB_ENV, TAURI_BRAND } = process.env;
if (!WEB_ENV || !TAURI_BRAND) throw new Error('Set the WEB_ENV and TAURI_BRAND repository secrets.');
writeFileSync('apps/web/.env.production', WEB_ENV);
// Public repo, public logs: hide every private value from the build output.
for (const line of WEB_ENV.split('\n')) {
  const value = line.split('=').slice(1).join('=').trim();
  if (value.length > 3) console.log(`::add-mask::${value}`);
}

const isObject = v => v && typeof v === 'object' && !Array.isArray(v);
const merge = (base, over) => {
  for (const [k, v] of Object.entries(over)) base[k] = isObject(v) && isObject(base[k]) ? merge(base[k], v) : v;
  return base;
};
const conf = 'apps/desktop/src-tauri/tauri.conf.json';
const merged = merge(JSON.parse(readFileSync(conf, 'utf8')), JSON.parse(TAURI_BRAND));
// Content Security Policy for the desktop and Android apps: the page may only talk to our own live addresses, so a
// slip in question or announcement HTML can't load outside script or send the sign-in token elsewhere.
const env = Object.fromEntries(WEB_ENV.split('\n').map(l => [l.split('=')[0].trim(), l.split('=').slice(1).join('=').trim()]));
const origins = ['VITE_API_URL', 'VITE_CONTENT_URL', 'VITE_LEGACY_CONTENT_URL', 'VITE_SUPABASE_URL', 'VITE_SITE_URL']
  .map(k => env[k] && new URL(env[k]).origin)
  .filter(Boolean);
const turnstile = 'https://challenges.cloudflare.com';
merged.app.security.csp = {
  'default-src': "'self'",
  'script-src': `'self' 'wasm-unsafe-eval' ${turnstile}`,
  'style-src': "'self' 'unsafe-inline'",
  'img-src': "'self' blob: data:",
  'media-src': "'self' blob:",
  'font-src': "'self' data:",
  'worker-src': "'self' blob:",
  'frame-src': turnstile,
  'connect-src': ["'self'", 'ipc:', 'http://ipc.localhost', ...origins].join(' '),
  'object-src': "'none'",
  'base-uri': "'none'",
  'form-action': "'none'",
};
// The admin edition (workflow input "edition: admin"): carries the admin portal, installs next to the student app
// under its own name, and never updates itself from the student releases.
if (process.env.ADMIN_EDITION === '1') {
  const scheme = WEB_ENV.match(/^VITE_APP_SCHEME=(.+)$/m)?.[1].trim();
  if (!scheme) throw new Error('VITE_APP_SCHEME missing from WEB_ENV');
  // Its own sign-in link, so Google sign-in returns to this app and not the student app.
  const adminEnv = WEB_ENV.replace(/^VITE_APP_SCHEME=.*$/m, `VITE_APP_SCHEME=${scheme}-admin`).trimEnd();
  writeFileSync('apps/web/.env.production', `${adminEnv}\nVITE_ADMIN=1\n`);
  merged.plugins['deep-link'].desktop.schemes = [`${scheme}-admin`];
  merged.productName = `${merged.productName} Admin`;
  merged.identifier = `${merged.identifier}.admin`;
  if (merged.mainBinaryName) merged.mainBinaryName = `${merged.mainBinaryName}-admin`;
  for (const w of merged.app.windows) w.title = `${w.title} Admin`;
  merged.bundle.createUpdaterArtifacts = false;
}
writeFileSync(conf, JSON.stringify(merged, null, 2));
for (const value of [merged.productName, merged.mainBinaryName, merged.identifier]) console.log(`::add-mask::${value}`);

// Let the app open the live site's downloads (update prompts) and its Google sign-in page, wherever the site is hosted.
const site = WEB_ENV.match(/^VITE_SITE_URL=(.+)$/m)?.[1].trim();
if (site) {
  const capFile = 'apps/desktop/src-tauri/capabilities/default.json';
  const cap = JSON.parse(readFileSync(capFile, 'utf8'));
  cap.permissions
    .find(p => p.identifier === 'opener:allow-open-url')
    .allow.push({ url: `${site}/downloads/*` }, { url: `${site}/#downloads` }, { url: `${site}/desktop-auth#*` });
  writeFileSync(capFile, JSON.stringify(cap, null, 2));
}
