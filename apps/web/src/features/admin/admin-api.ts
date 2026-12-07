import { type Bank, fromB64, type Question } from '@usmle/core';
import { buildRelease } from '@usmle/core/release';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { CONTENT_URL, type Manifest } from '@/lib/content';

// The admin portal's calls to the API (/admin/*). Every call needs an account listed in the API's ADMIN_EMAILS.

export type AdminBank = Bank & { hidden: boolean; release?: number; count?: number; publishedAt?: number };
export type Report = {
  key: string;
  bankId: string;
  qid: string;
  version: number;
  reason: string;
  text: string;
  email: string;
  at: number;
  status: 'open' | 'done';
};

export const getJson = async <T>(path: string): Promise<T> => (await api(path)).json();
export const send = (path: string, method: string, value: unknown) => api(path, { method, body: JSON.stringify(value) });

/** Loads a GET route and reloads it on demand. */
export function useAdmin<T>(path: string | null) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const load = useCallback(() => {
    if (!path) return;
    getJson<T>(path)
      .then(d => {
        setData(d);
        setError(undefined);
      })
      .catch(e => setError((e as Error).message));
  }, [path]);
  useEffect(load, [load]);
  return { data, error, reload: load };
}

/** Image files may only use letters, digits, dots, dashes and underscores. */
export const imageName = (name: string) => name.replace(/[^\w.-]+/g, '-');

export async function uploadImage(bankId: string, file: File, name = imageName(file.name)) {
  await api(`/admin/images/${bankId}/${encodeURIComponent(name)}`, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': 'application/octet-stream' },
  });
  return name;
}

export async function missingImages(bankId: string, files: string[]) {
  if (!files.length) return [];
  return (await (await send(`/admin/images/${bankId}/missing`, 'POST', { files: [...new Set(files)] })).json()) as string[];
}

/** Saves questions (all or nothing). Throws with the server's list of problems when any question is invalid. */
export async function saveQuestions(bankId: string, questions: unknown[]) {
  const res = await send(`/admin/banks/${bankId}/questions`, 'PUT', questions);
  return (await res.json()) as { created: number; updated: number };
}

export async function liveManifest(bankId: string): Promise<Manifest | null> {
  const res = await fetch(`${CONTENT_URL}/${bankId}/manifest.json`, { cache: 'no-store' }).catch(() => null);
  return res?.ok ? res.json() : null;
}

/**
 * Publish: builds the encrypted release in this browser with per-question keys from the API (the master key never
 * leaves the server), uploads only files the CDN doesn't have yet, then the manifest, which makes it live.
 */
export async function publish(bankId: string, current: number | undefined, progress: (text: string) => void) {
  progress('Loading questions…');
  const all = await getJson<Question[]>(`/admin/banks/${bankId}/questions`);
  const ready = all.filter(q => q.status === 'ready');
  if (!ready.length) throw new Error('There are no Ready questions to publish.');
  const missing = await missingImages(
    bankId,
    ready.flatMap(q => (q.images ?? []).map(i => i.file)),
  );
  if (missing.length) throw new Error(`Upload these images first: ${missing.join(', ')}`);

  progress('Getting keys…');
  const keys: Record<string, string> = {};
  for (let i = 0; i < ready.length; i += 500) {
    const part = ready.slice(i, i + 500).map(q => ({ id: q.id, version: q.version }));
    Object.assign(keys, await (await send('/admin/keys', 'POST', { bankId, questions: part })).json());
  }
  const release = Math.max((await liveManifest(bankId))?.release ?? 0, current ?? 0) + 1;

  progress('Encrypting…');
  const { manifest, files } = await buildRelease(
    bankId,
    release,
    ready,
    async q => fromB64(keys[`${q.id}@${q.version}`]) as Uint8Array<ArrayBuffer>,
    async file => {
      const res = await api(`/admin/images/${bankId}/${encodeURIComponent(file)}`);
      if (!res.ok) throw new Error(`Image ${file} is missing.`);
      return new Uint8Array(await res.arrayBuffer());
    },
  );
  const unique = [...new Map(files.map(f => [f.path, f])).values()];
  const todo = new Set(
    (await (await send(`/admin/release/${bankId}/missing`, 'POST', { files: unique.map(f => f.path) })).json()) as string[],
  );
  const upload = unique.filter(f => todo.has(f.path));
  let done = 0;
  // Six uploads at a time.
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let f = upload.shift(); f; f = upload.shift()) {
        await api(`/admin/release/${bankId}/${f.path}`, {
          method: 'PUT',
          body: f.bytes,
          headers: { 'Content-Type': 'application/octet-stream' },
        });
        progress(`Uploading ${++done} of ${todo.size} files…`);
      }
    }),
  );
  await api(`/admin/release/${bankId}/manifest`, { method: 'PUT', body: JSON.stringify(manifest) });
  return { release, count: manifest.questions.length, uploaded: todo.size };
}
