// Builds an encrypted bank release: chunks of encrypted questions, encrypted images and a manifest (index, no content).
// Shared by `pnpm publish-bank` (Node) and the admin portal's Publish button (browser). File names are content hashes,
// so a new release only adds (and students only download) the files that changed.
import { encryptBytes, encryptJson, sha256Hex, toB64 } from './crypto.ts';
import { contentOf, type Question, type QuestionImage } from './question.ts';
import { sanitizeQuestion } from './sanitize.ts';

type Bytes = Uint8Array<ArrayBuffer>;
export const CHUNK = 50; // questions per chunk
export const MAX_PRACTICE_PACK_BYTES = 8 * 1024 * 1024;
export type ReleaseFile = { path: string; bytes: Bytes };
export type PracticePack = { file: string; size: number; members: string[] };

export type ReleasedImage = QuestionImage & { assetKey?: string };

async function sharedMediaKey(key: Bytes, file: string) {
  const signer = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const data = new TextEncoder().encode(`shared-media/v1/${file}`);
  return new Uint8Array(await crypto.subtle.sign('HMAC', signer, data));
}

const hashName = async (bytes: Bytes, ext: string) => `${(await sha256Hex(bytes)).slice(0, 32)}.${ext}`;

export async function buildRelease(
  bankId: string,
  release: number,
  all: Question[],
  keyOf: (q: Question) => Promise<Bytes>,
  imageOf: (file: string) => Promise<Bytes>,
  writeFile?: (file: ReleaseFile) => Promise<void>,
) {
  // shortcut: sorted by id, so adding a question shifts later chunks; group by subject if banks grow past a few thousand.
  const questions = all
    .filter(q => q.status === 'ready')
    .map(sanitizeQuestion)
    .sort((a, b) => a.id.localeCompare(b.id));
  const files: ReleaseFile[] = [];
  const write = async (file: ReleaseFile) => {
    if (writeFile) await writeFile(file);
    else files.push(file);
  };
  const practicePacks: PracticePack[] = [];
  let members: ReleaseFile[] = [];
  let packedBytes = 0;
  const flushPack = async () => {
    // Skip batches that would save very few reads. Packs duplicate these already encrypted files.
    if (members.length >= 8) {
      const bytes = new Uint8Array(packedBytes);
      let offset = 0;
      for (const member of members) {
        bytes.set(member.bytes, offset);
        offset += member.bytes.length;
      }
      const file = await hashName(bytes, 'bin');
      await write({ path: `packs/${file}`, bytes });
      practicePacks.push({ file, size: bytes.length, members: members.map(member => member.path) });
    }
    members = [];
    packedBytes = 0;
  };
  const writePracticeFile = async (file: ReleaseFile) => {
    await write(file);
    if (/\.(mp3|mp4)$/i.test(file.path) || file.bytes.length > MAX_PRACTICE_PACK_BYTES) return;
    if (packedBytes + file.bytes.length > MAX_PRACTICE_PACK_BYTES) await flushPack();
    members.push(file);
    packedBytes += file.bytes.length;
  };

  const uses = new Map<string, number>();
  for (const q of questions) {
    for (const img of q.images ?? []) uses.set(img.file, (uses.get(img.file) ?? 0) + 1);
  }
  const shared = new Map<string, Pick<ReleasedImage, 'file' | 'assetKey'>>();
  const chunks: { file: string; size: number }[] = [];
  const images: { file: string; size: number }[] = [];
  for (let i = 0; i < questions.length; i += CHUNK) {
    const part: Record<string, string> = {};
    for (const q of questions.slice(i, i + CHUNK)) {
      const key = await keyOf(q);
      // Shared media gets one derived asset key. It is available only inside questions that reference the asset.
      const qImages: ReleasedImage[] = [];
      for (const img of q.images ?? []) {
        let ref = shared.get(img.file);
        if (!ref) {
          const reused = (uses.get(img.file) ?? 0) > 1;
          const assetKey = reused ? await sharedMediaKey(key, img.file) : key;
          const sealed = await encryptBytes(assetKey, await imageOf(img.file));
          const file = await hashName(sealed, img.file.split('.').pop() as string);
          await writePracticeFile({ path: `images/${file}`, bytes: sealed });
          images.push({ file, size: sealed.length });
          ref = reused ? { file, assetKey: toB64(assetKey) } : { file };
          if (reused) shared.set(img.file, ref);
        }
        qImages.push({ ...img, ...ref });
      }
      const sealed = await encryptJson(key, { ...contentOf(q), ...(qImages.length && { images: qImages }) });
      part[q.id] = btoa(Array.from(sealed, b => String.fromCharCode(b)).join(''));
    }
    const bytes = new TextEncoder().encode(JSON.stringify(part)) as Bytes;
    const file = await hashName(bytes, 'json');
    await writePracticeFile({ path: `chunks/${file}`, bytes });
    chunks.push({ file, size: bytes.length });
  }
  await flushPack();
  const manifest = {
    bankId,
    release,
    ...(shared.size > 0 && { sharedMedia: true }),
    createdAt: new Date().toISOString(),
    size: [...chunks, ...images].reduce((n, f) => n + f.size, 0), // bytes, for the launcher's Download button
    chunks,
    images,
    ...(practicePacks.length && { practicePacks }),
    questions: questions.map((q, i) => ({
      id: q.id,
      version: q.version,
      subject: q.subject,
      subjects: q.subjects,
      system: q.system,
      topic: q.topic,
      form_position: q.form_position,
      chunk: Math.floor(i / CHUNK),
    })),
  };
  return { manifest, files };
}
