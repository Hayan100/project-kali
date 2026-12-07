import { sha256Hex } from '@usmle/core';
import { useSyncExternalStore } from 'react';
import { CONTENT_URL, manifest } from './content';

// A bank "download" keeps its encrypted release in Cache Storage, so tests open fast and updates fetch only what changed.
// The files stay unreadable without keys from the API, so revoking access locks a downloaded copy too.

const KEY = 'downloads'; // localStorage: bankId -> downloaded release number
type State = Record<string, number>;
let state: State = JSON.parse(localStorage.getItem(KEY) ?? '{}');
const progress = new Map<string, number>(); // bankId -> 0..1 while downloading
const listeners = new Set<() => void>();
let snapshot = { state, progress: new Map(progress) };
const emit = () => {
  snapshot = { state, progress: new Map(progress) };
  for (const l of listeners) l();
};
const save = (next: State) => {
  state = next;
  localStorage.setItem(KEY, JSON.stringify(state));
  emit();
};

export const useDownloads = () =>
  useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );

async function matchesFile(response: Response, size: number, file: string) {
  if (!response.ok) return false;
  const bytes = new Uint8Array(await response.clone().arrayBuffer());
  return bytes.length === size && (await sha256Hex(bytes)).slice(0, 32) === file.split('.')[0];
}

async function fetchFile(url: string) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, { cache: 'no-store' });
    if (response.ok) return response;
    if (attempt === 3 || (response.status !== 429 && response.status < 500))
      throw new Error(`Download failed (${response.status}). Try again to resume.`);
    await response.body?.cancel();
    // The API's per-IP limiter uses a ten-second window.
    await new Promise(resolve => setTimeout(resolve, response.status === 429 ? 10_500 : 1_000 * (attempt + 1)));
  }
}

/** Verify the complete encrypted release before marking the bank downloaded. */
export async function downloadBank(bankId: string) {
  if (progress.has(bankId)) return;
  progress.set(bankId, 0);
  emit();
  try {
    const m = await manifest(bankId);
    const cache = await caches.open(`bank-${bankId}`);
    const files = [
      ...m.chunks.map(file => ({ ...file, kind: 'chunks' })),
      ...m.images.map(file => ({ ...file, kind: 'images' })),
    ];
    const keep = new Set<string>();
    for (const [i, { file, size, kind }] of files.entries()) {
      const url = new URL(`${CONTENT_URL}/${bankId}/${kind}/${file}`, location.href).href;
      keep.add(url);
      const cached = await cache.match(url);
      if (!cached || !(await matchesFile(cached, size, file))) {
        const response = await fetchFile(url);
        if (!(await matchesFile(response, size, file)))
          throw new Error('A downloaded file failed verification. Try again to resume.');
        await cache.put(url, response);
      }
      progress.set(bankId, (i + 1) / files.length);
      emit();
    }
    for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
    save({ ...state, [bankId]: m.release });
  } finally {
    progress.delete(bankId);
    emit();
  }
}

export async function removeDownload(bankId: string) {
  await caches.delete(`bank-${bankId}`);
  const { [bankId]: _, ...rest } = state;
  save(rest);
}
