// Usage: pnpm publish-bank <bank-id> <questions.json> [out-dir]
// Builds an encrypted release into <out>/<bank-id>/ (see packages/core/src/release.ts). Images are read from
// content/images/<bank-id>/. Needs CONTENT_MASTER_KEY (base64, 32 bytes) in the root .env.local; the API must use the same.
// The admin portal's Publish button does the same thing online; this script is for local development.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { questionKey } from '../packages/core/src/crypto.ts';
import { Question } from '../packages/core/src/question.ts';
import { buildRelease } from '../packages/core/src/release.ts';

const [bankId, file, out = 'apps/web/public/releases'] = process.argv.slice(2);
if (!bankId || !file) throw new Error('Usage: publish-bank <bank-id> <questions.json> [out-dir]');
const master = process.env.CONTENT_MASTER_KEY;
if (!master) throw new Error('CONTENT_MASTER_KEY is not set (see .env.example)');

const parsed = Question.array().safeParse(JSON.parse(readFileSync(file, 'utf8')));
if (!parsed.success) throw new Error(parsed.error.message);

const dir = join(out, bankId);
const manifestPath = join(dir, 'manifest.json');
const release = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')).release + 1 : 1;
const { manifest, files } = await buildRelease(
  bankId,
  release,
  parsed.data,
  q => questionKey(master, bankId, q.id, q.version),
  async name => new Uint8Array(readFileSync(join('content/images', bankId, name))),
);
for (const f of files) {
  mkdirSync(dirname(join(dir, f.path)), { recursive: true });
  writeFileSync(join(dir, f.path), f.bytes);
}
writeFileSync(manifestPath, JSON.stringify(manifest));
console.log(
  `${bankId} release ${release}: ${manifest.questions.length} questions, ${manifest.chunks.length} chunks, ${manifest.images.length} images -> ${dir}`,
);
