import { Bank, decryptBytes, decryptJson, fromB64, Question } from '@usmle/core';
import { useEffect, useState } from 'react';
import bankList from '../../../../content/banks.json';
import { api, remote } from './api';

// The only place the app reads question content from.
// Remote (VITE_API_URL set): an encrypted release from the CDN, unlocked with per-question keys from the API.
// Development: plain JSON and images from the repo's content/ folder.

// Remote: the server's list of published banks, filled in by every check-in (see account.ts) before any page needs it.
export const banks: Bank[] = import.meta.env.DEV && !remote ? Bank.array().parse(bankList) : [];
export const setBanks = (list: Bank[]) => banks.splice(0, banks.length, ...list);

/** What Create Test, the dashboard and results need. Not secret: no stem, choices or answer. */
export type QuestionMeta = Pick<Question, 'id' | 'version' | 'subject' | 'system' | 'topic'>;
type FileRef = { file: string; size: number };
export type Manifest = {
  release: number;
  size: number;
  chunks: FileRef[];
  images: FileRef[];
  questions: (QuestionMeta & { chunk: number })[];
};

export const CONTENT_URL = (import.meta.env.VITE_CONTENT_URL as string | undefined) ?? '/releases';
const devFiles = import.meta.env.DEV
  ? import.meta.glob<{ default: unknown }>(['../../../../content/*.json', '!**/banks.json'])
  : {};
const devImages = import.meta.env.DEV
  ? import.meta.glob<string>('../../../../content/images/**/*', { query: '?url', import: 'default', eager: true })
  : {};

const once = <T>(fn: (bankId: string) => Promise<T>) => {
  const cache = new Map<string, Promise<T>>();
  return (bankId: string) => {
    if (!cache.has(bankId))
      cache.set(
        bankId,
        fn(bankId).catch(e => {
          cache.delete(bankId); // let the next call retry
          throw e;
        }),
      );
    return cache.get(bankId) as Promise<T>;
  };
};

const devQuestions = once(async bankId => {
  const load = Object.entries(devFiles).find(([path]) => path.endsWith(`/${bankId}.json`))?.[1];
  if (!load) throw new Error(`Unknown bank: ${bankId}`);
  return Question.array()
    .parse((await load()).default)
    .filter(q => q.status === 'ready')
    .map(q => ({
      ...q,
      images: q.images?.map(img => ({ ...img, file: devImages[`../../../../content/images/${bankId}/${img.file}`] ?? img.file })),
    }));
});

export const manifest = once(async (bankId): Promise<Manifest> => {
  const res = await fetch(`${CONTENT_URL}/${bankId}/manifest.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Bank ${bankId} is not published yet.`);
  return res.json();
});

/** A release file: from the bank's download (Cache Storage) when there is one, else the network. */
export async function contentFile(bankId: string, path: string) {
  const url = `${CONTENT_URL}/${bankId}/${path}`;
  const hit = await caches.match(new URL(url, location.href).href, { cacheName: `bank-${bankId}` });
  const res = hit ?? (await fetch(url, { cache: 'force-cache' })); // names are content hashes: safe to cache forever
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status}).`);
  return res;
}

export async function loadIndex(bankId: string): Promise<QuestionMeta[]> {
  return remote ? (await manifest(bankId)).questions : devQuestions(bankId);
}

// Decrypted questions (and their images, as blob: URLs) live in memory only and are dropped after 2 hours.
const unlocked = new Map<string, { q: Question; until: number }>();

/** Forgets every decrypted question of a bank, e.g. when access is revoked. */
export function forgetBank(bankId: string) {
  for (const [k, v] of unlocked)
    if (k.startsWith(`${bankId}/`)) {
      for (const img of v.q.images ?? []) URL.revokeObjectURL(img.file);
      unlocked.delete(k);
    }
}

export const MIME: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

/** Full questions for a test. Remote: fetches the chunks, images and keys it needs, then decrypts. */
export async function loadQuestions(bankId: string, ids: string[]): Promise<Question[]> {
  if (!remote) return (await devQuestions(bankId)).filter(q => ids.includes(q.id));
  const m = await manifest(bankId);
  const wanted = m.questions.filter(q => ids.includes(q.id));
  const missing = wanted.filter(q => (unlocked.get(`${bankId}/${q.id}`)?.until ?? 0) < Date.now());

  for (let i = 0; i < missing.length; i += 60) {
    const part = missing.slice(i, i + 60);
    const res = await api('/keys', {
      method: 'POST',
      body: JSON.stringify({ bankId, questions: part.map(q => ({ id: q.id, version: q.version })) }),
    });
    const { keys, expiresAt } = (await res.json()) as { keys: Record<string, string>; expiresAt: number };
    const byChunk = new Map(
      await Promise.all(
        [...new Set(part.map(q => q.chunk))].map(
          async c =>
            [c, (await (await contentFile(bankId, `chunks/${m.chunks[c].file}`)).json()) as Record<string, string>] as const,
        ),
      ),
    );
    for (const meta of part) {
      const key = fromB64(keys[meta.id]);
      const data = await decryptJson<Omit<Question, keyof QuestionMeta | 'status'>>(
        key,
        fromB64(byChunk.get(meta.chunk)?.[meta.id] ?? ''),
      );
      const images = await Promise.all(
        (data.images ?? []).map(async img => {
          const sealed = new Uint8Array(await (await contentFile(bankId, `images/${img.file}`)).arrayBuffer());
          const type = MIME[img.file.split('.').pop() ?? ''] ?? 'application/octet-stream';
          return { ...img, file: URL.createObjectURL(new Blob([await decryptBytes(key, sealed)], { type })) };
        }),
      );
      const { chunk: _, ...rest } = meta;
      unlocked.set(`${bankId}/${meta.id}`, {
        q: { ...rest, status: 'ready', ...data, ...(images.length && { images }) } as Question,
        until: expiresAt,
      });
    }
  }
  return wanted.flatMap(q => unlocked.get(`${bankId}/${q.id}`)?.q ?? []);
}

export function useIndex(bankId: string) {
  const [questions, setQuestions] = useState<QuestionMeta[]>();
  useEffect(() => {
    setQuestions(undefined);
    loadIndex(bankId).then(setQuestions);
  }, [bankId]);
  return questions;
}
