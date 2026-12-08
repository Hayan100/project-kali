import { Bank, decryptBytes, decryptJson, fromB64, Question } from '@app/core';
import type { ReleasedImage } from '@app/core/release';
import { useEffect, useState } from 'react';
import bankList from '../../../../content/banks.json';
import { api, remote } from './api';
import { readLargeBankFile } from './bank-files';

// The only place the app reads question content from.
// Remote (VITE_API_URL set): an encrypted release from the CDN, unlocked with per-question keys from the API.
// Development: plain JSON and images from the repo's content/ folder.

// Remote: the server's list of published banks, filled in by every check-in (see account.ts) before any page needs it.
export const banks: Bank[] = import.meta.env.DEV && !remote ? Bank.array().parse(bankList) : [];
export const setBanks = (list: Bank[]) => banks.splice(0, banks.length, ...list);

/** What Create Test, the dashboard and results need. Not secret: no stem, choices or answer. */
export type QuestionMeta = Pick<Question, 'id' | 'version' | 'subject' | 'subjects' | 'system' | 'topic' | 'form_position'>;
type FileRef = { file: string; size: number };
export type PracticePack = FileRef & { members: string[] };
export type Manifest = {
  release: number;
  size: number;
  chunks: FileRef[];
  images: FileRef[];
  practicePacks?: PracticePack[];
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
  return (bankId: string, refresh = false) => {
    if (refresh) cache.delete(bankId);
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
  const disk = await readLargeBankFile(bankId, path);
  const hit = disk ? undefined : await caches.match(new URL(url, location.href).href, { cacheName: `bank-${bankId}` });
  const res = disk ? new Response(disk) : (hit ?? (await fetch(url, { cache: 'force-cache' })));
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status}).`);
  return res;
}

export async function loadIndex(bankId: string, refresh = false): Promise<QuestionMeta[]> {
  return remote ? (await manifest(bankId, refresh)).questions : devQuestions(bankId, refresh);
}

// Decrypted questions (and their images, as blob: URLs) live in memory only and are dropped after 2 hours.
type UnlockedQuestion = {
  q: Question;
  until: number;
  key: Uint8Array<ArrayBuffer>;
  assetKeys: Map<string, Uint8Array<ArrayBuffer>>;
  mediaUrls: Set<string>;
};
const unlocked = new Map<string, UnlockedQuestion>();
let unlockGeneration = 0;
const mediaAccess = new WeakMap<Question, { bankId: string; cacheId: string }>();

function forgetQuestion(cacheId: string) {
  const access = unlocked.get(cacheId);
  if (!access) return;
  for (const img of access.q.images ?? []) if (!img.mediaType) URL.revokeObjectURL(img.file);
  for (const url of access.mediaUrls) URL.revokeObjectURL(url);
  unlocked.delete(cacheId);
}

/** Forgets every decrypted question of a bank, e.g. when access is revoked. */
export function forgetBank(bankId: string) {
  for (const k of unlocked.keys()) if (k.startsWith(`${bankId}/`)) forgetQuestion(k);
}

export function clearUnlockedQuestions() {
  unlockGeneration++;
  for (const key of unlocked.keys()) forgetQuestion(key);
}

// Release files keep their provenance. Displayed figure credits name the original content provider.
export const studentFigureCredit = (credit: string) => credit.replace(/\s+via\s+MedQ\s*(?:Forma|Bank)\s*$/i, '');

export const MIME: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
};

async function decryptAsset(bankId: string, file: string, key: Uint8Array<ArrayBuffer>) {
  const response = await contentFile(bankId, `images/${file}`);
  const bytes = await decryptBytes(key, new Uint8Array(await response.arrayBuffer()));
  return new Blob([bytes], { type: MIME[file.split('.').pop() ?? ''] ?? 'application/octet-stream' });
}

/** Audio and video download with the bank. Decrypt one exhibit into memory when the student opens it. */
export async function openQuestionMedia(question: Question, file: string) {
  if (!question.images?.some(img => img.mediaType && img.file === file)) throw new Error('Unknown media file.');
  if (!remote) return { url: file, close: () => {} };
  const scope = mediaAccess.get(question);
  const access = scope && unlocked.get(scope.cacheId);
  const allowed = () =>
    scope && access && access.q === question && unlocked.get(scope.cacheId) === access && access.until >= Date.now();
  if (!scope || !access || !allowed()) throw new Error('Reopen the test to unlock this exhibit.');
  const blob = await decryptAsset(scope.bankId, file, access.assetKeys.get(file) ?? access.key);
  if (!allowed()) throw new Error('Reopen the test to unlock this exhibit.');
  const url = URL.createObjectURL(blob);
  access.mediaUrls.add(url);
  return {
    url,
    close: () => {
      access.mediaUrls.delete(url);
      URL.revokeObjectURL(url);
    },
  };
}

/** Full questions for a test. Remote: fetches the chunks, images and keys it needs, then decrypts. */
export async function loadQuestions(bankId: string, ids: string[]): Promise<Question[]> {
  if (!remote) return (await devQuestions(bankId)).filter(q => ids.includes(q.id));
  const generation = unlockGeneration;
  const assertSession = () => {
    if (generation !== unlockGeneration) throw new Error('Sign in again to unlock this question.');
  };
  const m = await manifest(bankId);
  const wanted = m.questions.filter(q => ids.includes(q.id));
  const missing = wanted.filter(q => (unlocked.get(`${bankId}/${q.id}`)?.until ?? 0) < Date.now());

  const queue = [...missing];
  while (queue.length) {
    const asked = queue.splice(0, 60);
    // The key request and the (local) chunk reads run at the same time; then every question decrypts in parallel.
    const chunksRead = Promise.all(
      [...new Set(asked.map(q => q.chunk))].map(
        async c =>
          [c, (await (await contentFile(bankId, `chunks/${m.chunks[c].file}`)).json()) as Record<string, string>] as const,
      ),
    );
    chunksRead.catch(() => {}); // a failed key request below must not leave this rejection unhandled
    const res = await api('/keys', {
      method: 'POST',
      body: JSON.stringify({ bankId, questions: asked.map(q => ({ id: q.id, version: q.version })) }),
    });
    const { keys, expiresAt } = (await res.json()) as { keys: Record<string, string>; expiresAt: number };
    // A slowed-down account gets a few keys per request: ask again for the rest.
    const part = asked.filter(q => keys[q.id]);
    if (!part.length) throw new Error('Could not unlock these questions. Try again.');
    queue.unshift(...asked.filter(q => !keys[q.id]));
    const byChunk = new Map(await chunksRead);
    await Promise.all(
      part.map(async meta => {
        const key = fromB64(keys[meta.id]);
        const data = await decryptJson<Omit<Question, keyof QuestionMeta | 'status' | 'images'> & { images?: ReleasedImage[] }>(
          key,
          fromB64(byChunk.get(meta.chunk)?.[meta.id] ?? ''),
        );
        const assetKeys = new Map<string, Uint8Array<ArrayBuffer>>();
        const { images: releasedImages, ...questionData } = data;
        const images = await Promise.all(
          (releasedImages ?? []).map(async ({ assetKey, ...img }) => {
            img.credit = studentFigureCredit(img.credit);
            const mediaKey = assetKey ? fromB64(assetKey) : key;
            if (img.mediaType) {
              if (assetKey) assetKeys.set(img.file, mediaKey);
              return img;
            }
            return { ...img, file: URL.createObjectURL(await decryptAsset(bankId, img.file, mediaKey)) };
          }),
        );
        if (generation !== unlockGeneration) {
          for (const img of images) if (!img.mediaType) URL.revokeObjectURL(img.file);
          assertSession();
        }
        const { chunk: _, ...rest } = meta;
        const q: Question = { ...questionData, ...rest, status: 'ready', ...(images.length && { images }) };
        const cacheId = `${bankId}/${meta.id}`;
        forgetQuestion(cacheId);
        unlocked.set(cacheId, {
          q,
          until: expiresAt,
          key,
          assetKeys,
          mediaUrls: new Set(),
        });
        mediaAccess.set(q, { bankId, cacheId });
      }),
    );
  }
  assertSession();
  return wanted.flatMap(q => unlocked.get(`${bankId}/${q.id}`)?.q ?? []);
}

export function useQuestionIndex(bankId: string) {
  const [result, setResult] = useState<{ bankId: string; questions?: QuestionMeta[]; error?: true }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    loadIndex(bankId, attempt > 0).then(
      questions => {
        if (current) setResult({ bankId, questions });
      },
      () => {
        if (current) setResult({ bankId, error: true });
      },
    );
    return () => {
      current = false;
    };
  }, [bankId, attempt]);
  return {
    questions: result?.bankId === bankId ? result.questions : undefined,
    error: result?.bankId === bankId && !!result.error,
    retry: () => {
      setResult(undefined);
      setAttempt(value => value + 1);
    },
  };
}

export const useIndex = (bankId: string) => useQuestionIndex(bankId).questions;
