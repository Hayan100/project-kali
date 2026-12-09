import { type Bank, fromB64, type Question } from '@app/core';
import { buildRelease, type ReleaseFile } from '@app/core/release';
import { useCallback, useEffect, useState } from 'react';
import type { Reply } from '@/components/conversation';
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
  replies?: Reply[];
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

async function mediaRequest(path: string, init: RequestInit) {
  for (let retry = 0; ; retry++) {
    try {
      return await api(path, init);
    } catch (error) {
      if (retry === 3 || (error as { status?: number }).status !== 429) throw error;
      await new Promise(resolve => setTimeout(resolve, 10_500));
    }
  }
}

async function missingFiles(path: string, files: string[]) {
  const unique = [...new Set(files)];
  const missing: string[] = [];
  for (let start = 0; start < unique.length; start += 32) {
    const reply = await mediaRequest(path, {
      method: 'POST',
      body: JSON.stringify({ files: unique.slice(start, start + 32) }),
    });
    missing.push(...((await reply.json()) as string[]));
  }
  return missing;
}

export async function uploadImage(bankId: string, file: File, name = imageName(file.name)) {
  await mediaRequest(`/admin/images/${bankId}/${encodeURIComponent(name)}`, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': 'application/octet-stream' },
  });
  return name;
}

export async function missingImages(bankId: string, files: string[]) {
  return missingFiles(`/admin/images/${bankId}/missing`, files);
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

  const pending = new Map<string, ReleaseFile>();
  let pendingBytes = 0;
  let done = 0;
  const flush = async () => {
    const missing = await missingFiles(`/admin/release/${bankId}/missing`, [...pending.keys()]);
    for (const path of missing) {
      const file = pending.get(path);
      if (!file) throw new Error('The release returned an unknown media path.');
      const result = await mediaRequest(`/admin/release/${bankId}/${path}`, {
        method: 'PUT',
        body: file.bytes,
        headers: { 'Content-Type': 'application/octet-stream' },
      });
      if (!result.ok) throw new Error(`Upload failed for ${path}.`);
      progress(`Uploaded ${++done} files…`);
    }
    pending.clear();
    pendingBytes = 0;
  };
  progress('Encrypting…');
  const { manifest } = await buildRelease(
    bankId,
    release,
    ready,
    async q => fromB64(keys[`${q.id}@${q.version}`]) as Uint8Array<ArrayBuffer>,
    async file => {
      const res = await mediaRequest(`/admin/images/${bankId}/${encodeURIComponent(file)}`, {});
      if (!res.ok) throw new Error(`Media file ${file} is missing.`);
      return new Uint8Array(await res.arrayBuffer());
    },
    async file => {
      if (pendingBytes + file.bytes.byteLength > 80_000_000 && pending.size) await flush();
      if (!pending.has(file.path)) {
        pending.set(file.path, file);
        pendingBytes += file.bytes.byteLength;
      }
      if (pending.size === 24) await flush();
    },
  );
  if (pending.size) await flush();
  const result = await mediaRequest(`/admin/release/${bankId}/manifest`, { method: 'PUT', body: JSON.stringify(manifest) });
  if (!result.ok) throw new Error('Could not publish the manifest.');
  return { release, count: manifest.questions.length, uploaded: done };
}
