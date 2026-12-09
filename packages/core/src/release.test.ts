import { describe, expect, it } from 'vitest';
import { decryptBytes, decryptJson, fromB64, questionKey, sha256Hex, toB64 } from './crypto.ts';
import { contentOf, type Question } from './question.ts';
import { buildRelease, type ReleasedImage } from './release.ts';

const master = toB64(new Uint8Array(32).fill(7));
const q = (id: string, status: Question['status'] = 'ready'): Question => ({
  id,
  version: 1,
  status,
  subject: 'Physiology',
  system: 'Renal',
  stem_html: `<p>Stem ${id}<script>x</script></p>`,
  choices: { A: 'One', B: 'Two' },
  correct: 'B',
  explanation_html: '<p>Because.</p>',
  objective: 'Learn.',
});

describe('buildRelease', () => {
  it('encrypts ready questions only, sanitized, and indexes them', async () => {
    const key = (x: Question) => questionKey(master, 'b', x.id, x.version);
    const { manifest, files } = await buildRelease(
      'b',
      3,
      [q('q2'), q('q1'), q('q3', 'pending')],
      key,
      async () => new Uint8Array(),
    );
    expect(manifest.release).toBe(3);
    expect(manifest.questions.map(m => m.id)).toEqual(['q1', 'q2']);
    const chunk = JSON.parse(new TextDecoder().decode(files[0].bytes));
    const data = await decryptJson<{ stem_html: string }>(await key(q('q1')), fromB64(chunk.q1));
    expect(data.stem_html).toBe('<p>Stem q1</p>');
    expect(files[0].path).toBe(`chunks/${manifest.chunks[0].file}`);
  });
  it('keeps classifications and form order in the index without changing the encrypted question data', async () => {
    const original = q('q1');
    const revised = { ...original, subjects: ['Physiology', 'Anatomy'], topic: 'Filtration', form_position: 3 };
    expect(contentOf(revised)).toEqual(contentOf(original));
    const key = (x: Question) => questionKey(master, 'b', x.id, x.version);
    const { manifest } = await buildRelease('b', 4, [revised], key, async () => new Uint8Array());
    expect(manifest.questions[0]).toMatchObject({
      version: original.version,
      subjects: revised.subjects,
      topic: 'Filtration',
      form_position: 3,
    });
  });

  it('packs encrypted practice files in manifest order and keeps audio separate', async () => {
    const key = (x: Question) => questionKey(master, 'b', x.id, x.version);
    const image = { label: 'Original', credit: 'Own work', where: 'question' } as const;
    const questions = Array.from({ length: 8 }, (_, i) => ({
      ...q(`q${i}`),
      images: [{ ...image, file: `original-${i}.png` }],
    }));
    const audio = { ...q('audio'), images: [{ ...image, file: 'audio.mp3', mediaType: 'audio' as const }] };
    const { manifest, files } = await buildRelease('b', 1, [...questions, audio], key, async () => new Uint8Array([1, 4, 9]));
    expect(manifest.practicePacks).toHaveLength(1);
    const pack = manifest.practicePacks?.[0];
    if (!pack) throw new Error('Practice pack is missing');
    const bytes = files.find(f => f.path === `packs/${pack.file}`)?.bytes;
    if (!bytes) throw new Error('Practice pack bytes are missing');
    expect(pack.members).toHaveLength(9);
    expect(pack.members.some(path => path.endsWith('.mp3'))).toBe(false);
    expect(pack.file).toBe(`${(await sha256Hex(bytes)).slice(0, 32)}.bin`);
    let offset = 0;
    for (const path of pack.members) {
      const member = files.find(f => f.path === path)?.bytes;
      if (!member) throw new Error('Practice pack member is missing');
      expect(bytes.slice(offset, offset + member.length)).toEqual(member);
      offset += member.length;
    }
    expect(offset).toBe(pack.size);
  });

  it('shares encrypted copies while preserving each question’s figure placement', async () => {
    const key = (x: Question) => questionKey(master, 'b', x.id, x.version);
    const image = { file: 'shared.png', label: 'Original', credit: 'Own work', where: 'question' } as const;
    const first = { ...q('q1'), images: [{ ...image, inlineId: 'stem-1' }] };
    const second = { ...q('q2'), images: [{ ...image, where: 'explanation' as const, inlineId: 'answer-1' }] };
    const unrelated = { ...q('q3'), images: [{ ...image, file: 'unique.png' }] };
    const data = new Uint8Array([1, 4, 9]);
    const { manifest, files } = await buildRelease('b', 1, [first, second, unrelated], key, async () => data);
    expect(manifest.sharedMedia).toBe(true);
    expect(manifest.images).toHaveLength(2);
    const chunk = JSON.parse(new TextDecoder().decode(files.find(f => f.path.startsWith('chunks/'))?.bytes));
    const load = async (x: Question) =>
      (await decryptJson<{ images: ReleasedImage[] }>(await key(x), fromB64(chunk[x.id]))).images[0];
    const [a, b, c] = await Promise.all([load(first), load(second), load(unrelated)]);
    expect(a.inlineId).toBe('stem-1');
    expect(b.inlineId).toBe('answer-1');
    expect(b.where).toBe('explanation');
    expect(a.file).toBe(b.file);
    expect(a.assetKey).toBeTruthy();
    expect(a.assetKey).toBe(b.assetKey);
    expect(c.assetKey).toBeUndefined();
    const sealed = files.find(f => f.path === `images/${a.file}`)?.bytes;
    if (!sealed || !a.assetKey) throw new Error('Shared asset is missing');
    await expect(decryptBytes(fromB64(a.assetKey), sealed)).resolves.toEqual(data);
    await expect(decryptBytes(await key(unrelated), sealed)).rejects.toThrow();
  });
});
