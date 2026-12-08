import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const MAX_PACK_BYTES = 8 * 1024 * 1024;
const digest = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 32);

const [manifestPath, outputPath, sourcePath = manifestPath && dirname(manifestPath)] = process.argv.slice(2);
if (!manifestPath || !outputPath || resolve(manifestPath) === resolve(outputPath, 'manifest.json')) {
  throw new Error('Usage: node scripts/build-practice-packs.mjs <manifest.json> <separate output dir> [source dir]');
}

const source = JSON.parse(await readFile(manifestPath, 'utf8'));
const files = [
  ...source.chunks.map(ref => ({ ...ref, kind: 'chunks' })),
  ...source.images.filter(ref => !/\.(mp4|mp3)$/i.test(ref.file)).map(ref => ({ ...ref, kind: 'images' })),
];
files.sort((a, b) => b.size - a.size || a.file.localeCompare(b.file));
const groups = [];
const seen = new Set();
for (const { file, size, kind } of files) {
  const path = `${kind}/${file}`;
  if (!/^[a-f0-9]{32}\.[a-z0-9]+$/.test(file) || !Number.isSafeInteger(size) || size <= 0 || seen.has(path)) {
    throw new Error(`Invalid release file: ${path}`);
  }
  seen.add(path);
  if (size > MAX_PACK_BYTES) continue;
  let group = groups.find(pack => pack.size + size <= MAX_PACK_BYTES);
  if (!group) {
    group = { size: 0, members: [] };
    groups.push(group);
  }
  group.size += size;
  group.members.push({ path, size, hash: file.split('.')[0] });
}

const packsPath = join(outputPath, 'packs');
await mkdir(packsPath, { recursive: true });
const practicePacks = [];
for (const group of groups) {
  const bytes = Buffer.alloc(group.size);
  let offset = 0;
  for (const member of group.members) {
    const ciphertext = await readFile(join(sourcePath, member.path));
    if (ciphertext.length !== member.size || digest(ciphertext) !== member.hash) {
      throw new Error(`Release file failed verification: ${member.path}`);
    }
    ciphertext.copy(bytes, offset);
    offset += member.size;
  }
  const file = `${digest(bytes)}.bin`;
  await writeFile(join(packsPath, file), bytes);
  practicePacks.push({ file, size: group.size, members: group.members.map(member => member.path) });
}
await writeFile(join(outputPath, 'manifest.json'), `${JSON.stringify({ ...source, practicePacks })}\n`);
console.log(
  `Built ${practicePacks.length} packs for ${practicePacks.reduce((n, p) => n + p.members.length, 0)} encrypted files.`,
);
