// Builds an encrypted bank release: chunks of encrypted questions, encrypted images and a manifest (index, no content).
// Shared by `pnpm publish-bank` (Node) and the admin portal's Publish button (browser). File names are content hashes,
// so a new release only adds (and students only download) the files that changed.
import { encryptBytes, encryptJson, sha256Hex } from './crypto.ts';
import { contentOf, type Question } from './question.ts';
import { sanitizeQuestion } from './sanitize.ts';

type Bytes = Uint8Array<ArrayBuffer>;
export const CHUNK = 50; // questions per chunk
export type ReleaseFile = { path: string; bytes: Bytes };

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
  const chunks: { file: string; size: number }[] = [];
  const images: { file: string; size: number }[] = [];
  for (let i = 0; i < questions.length; i += CHUNK) {
    const part: Record<string, string> = {};
    for (const q of questions.slice(i, i + CHUNK)) {
      const key = await keyOf(q);
      // Each image is encrypted with its question's key; its new name appears only inside the encrypted question.
      const qImages = [];
      for (const img of q.images ?? []) {
        const sealed = await encryptBytes(key, await imageOf(img.file));
        const file = await hashName(sealed, img.file.split('.').pop() as string);
        await write({ path: `images/${file}`, bytes: sealed });
        images.push({ file, size: sealed.length });
        qImages.push({ ...img, file });
      }
      const sealed = await encryptJson(key, { ...contentOf(q), ...(qImages.length && { images: qImages }) });
      part[q.id] = btoa(Array.from(sealed, b => String.fromCharCode(b)).join(''));
    }
    const bytes = new TextEncoder().encode(JSON.stringify(part)) as Bytes;
    const file = await hashName(bytes, 'json');
    await write({ path: `chunks/${file}`, bytes });
    chunks.push({ file, size: bytes.length });
  }
  const manifest = {
    bankId,
    release,
    createdAt: new Date().toISOString(),
    size: [...chunks, ...images].reduce((n, f) => n + f.size, 0), // bytes, for the launcher's Download button
    chunks,
    images,
    questions: questions.map((q, i) => ({
      id: q.id,
      version: q.version,
      subject: q.subject,
      system: q.system,
      topic: q.topic,
      form_position: q.form_position,
      chunk: Math.floor(i / CHUNK),
    })),
  };
  return { manifest, files };
}
