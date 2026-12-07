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

/** Downloads (or updates to) the latest release: only files not already cached, then drops files no longer used. */
export async function downloadBank(bankId: string) {
  const m = await manifest(bankId);
  const cache = await caches.open(`bank-${bankId}`);
  const files = [...m.chunks.map(c => `chunks/${c.file}`), ...m.images.map(i => `images/${i.file}`)];
  const urls = files.map(f => new URL(`${CONTENT_URL}/${bankId}/${f}`, location.href).href);
  const have = new Set((await cache.keys()).map(r => r.url));
  const todo = urls.filter(u => !have.has(u));
  progress.set(bankId, 0);
  emit();
  try {
    for (const [i, url] of todo.entries()) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Download failed (${res.status}).`);
      await cache.put(url, res);
      progress.set(bankId, (i + 1) / todo.length);
      emit();
    }
    const keep = new Set(urls);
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
