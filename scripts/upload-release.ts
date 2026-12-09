// Usage: [RELEASES_DIR=releases/production] pnpm upload-release <bank-id> [--local]
// Uploads a published release (apps/web/public/releases/<bank-id>) to the R2 content bucket with Wrangler.
// Chunks and images are uploaded first and only if missing (names are content hashes); the manifest goes last,
// so students never see a manifest that points at files not uploaded yet. --local writes to Wrangler's local R2.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PracticePack } from '../packages/core/src/release.ts';

const BUCKET =
  process.env.CONTENT_BUCKET ??
  readFileSync('apps/api/wrangler.jsonc', 'utf8').match(/"CONTENT_FILES", "bucket_name": "([^"]+)"/)?.[1];
if (!BUCKET) throw new Error('Set CONTENT_BUCKET or the CONTENT_FILES bucket in apps/api/wrangler.jsonc');
const [bankId] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const where = process.argv.includes('--local') ? '--local' : '--remote';
if (!bankId) throw new Error('Usage: upload-release <bank-id> [--local]');
const dir = join(process.env.RELEASES_DIR ?? 'apps/web/public/releases', bankId); // releases/production for the live key

const wrangler = (...args: string[]) =>
  execFileSync('pnpm', ['--filter', 'api', 'exec', 'wrangler', 'r2', 'object', ...args, where], { stdio: 'pipe' }).toString();
const exists = (key: string) => {
  try {
    wrangler('get', `${BUCKET}/${key}`, '--pipe');
    return true;
  } catch {
    return false;
  }
};
const put = (key: string, file: string, type: string, cache: string) =>
  wrangler('put', `${BUCKET}/${key}`, '--file', join(process.cwd(), file), '--content-type', type, '--cache-control', cache);

let uploaded = 0;
for (const sub of ['chunks', 'images'])
  for (const name of readdirSync(join(dir, sub))) {
    const key = `${bankId}/${sub}/${name}`;
    if (exists(key)) continue;
    put(
      key,
      join(dir, sub, name),
      sub === 'chunks' ? 'application/json' : 'application/octet-stream',
      'public, max-age=31536000, immutable',
    );
    uploaded++;
  }
const manifestFile = join(dir, 'manifest.json');
const manifest: { practicePacks?: PracticePack[] } = JSON.parse(readFileSync(manifestFile, 'utf8'));
for (const { file } of manifest.practicePacks ?? []) {
  if (!/^[0-9a-f]{32}\.bin$/.test(file)) throw new Error('Invalid practice pack name.');
  const key = `${bankId}/packs/${file}`;
  if (exists(key)) continue;
  put(key, join(dir, 'packs', file), 'application/octet-stream', 'public, max-age=31536000, immutable');
  uploaded++;
}
put(`${bankId}/manifest.json`, manifestFile, 'application/json', 'no-cache');
console.log(`Uploaded ${uploaded} new files and the manifest for ${bankId} (${where.slice(2)}).`);
