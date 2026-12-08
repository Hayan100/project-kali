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
writeFileSync(conf, JSON.stringify(merged, null, 2));
for (const value of [merged.productName, merged.mainBinaryName, merged.identifier]) console.log(`::add-mask::${value}`);
