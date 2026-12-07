import { sha256Hex } from '@usmle/core';
import { useSyncExternalStore } from 'react';
import { largeBankFiles, removeLargeBankFiles } from './bank-files';
import { CONTENT_URL, manifest } from './content';

// A bank "download" keeps its encrypted release in Cache Storage, so tests open fast and updates fetch only what changed.
// The files stay unreadable without keys from the API, so revoking access locks a downloaded copy too.

const KEY = 'downloads'; // localStorage: bankId -> downloaded release number
type State = Record<string, number>;
let state: State = JSON.parse(localStorage.getItem(KEY) ?? '{}');
type DownloadProgress = { bytes: number; total: number };
const progress = new Map<string, DownloadProgress>();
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

async function matchesFile(response: Response, size: number, file: string, onBytes?: (bytes: number) => void) {
  if (!response.ok) return false;
  const copy = response.clone();
  let source = copy;
  if (copy.body && onBytes) {
    let received = 0;
    source = new Response(
      copy.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            received += chunk.byteLength;
            if (received > size) throw new Error('A downloaded file is larger than expected. Try again to resume.');
            onBytes(received);
            controller.enqueue(chunk);
          },
        }),
      ),
    );
  }
  const bytes = new Uint8Array(await source.arrayBuffer());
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
  progress.set(bankId, { bytes: 0, total: 0 });
  emit();
  try {
    const m = await manifest(bankId);
    progress.set(bankId, { bytes: 0, total: m.size });
    emit();
    const cache = await caches.open(`bank-${bankId}`);
    const disk = await largeBankFiles(bankId, m.size);
    const files = [
      ...m.chunks.map(file => ({ ...file, kind: 'chunks' })),
      ...m.images.map(file => ({ ...file, kind: 'images' })),
    ];
    const keep = new Set<string>();
    let verified = 0;
    const reportBytes = (bytes: number) => {
      if (progress.get(bankId)?.bytes === bytes) return;
      progress.set(bankId, { bytes, total: m.size });
      emit();
    };
    for (const { file, size, kind } of files) {
      const url = new URL(`${CONTENT_URL}/${bankId}/${kind}/${file}`, location.href).href;
      if (!disk) keep.add(url);
      const path = `${kind}/${file}`;
      const cached = disk ? await disk.get(path) : await cache.match(url);
      if (!cached || !(await matchesFile(cached, size, file))) {
        const oldCache = disk ? await cache.match(url) : undefined;
        let response: Response;
        if (oldCache && (await matchesFile(oldCache, size, file))) {
          response = oldCache;
        } else {
          response = await fetchFile(url);
          let lastReport = verified;
          const reportTransfer = (received: number) => {
            const total = verified + received;
            if (total - lastReport < 100_000 && received !== size) return;
            lastReport = total;
            reportBytes(total);
          };
          if (!(await matchesFile(response, size, file, reportTransfer)))
            throw new Error('A downloaded file failed verification. Try again to resume.');
        }
        if (disk) await disk.put(path, response);
        else await cache.put(url, response);
      }
      verified += size;
      reportBytes(verified);
    }
    await disk?.prune(files.map(({ kind, file }) => `${kind}/${file}`));
    for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
    save({ ...state, [bankId]: m.release });
  } finally {
    progress.delete(bankId);
    emit();
  }
}

export async function removeDownload(bankId: string) {
  await caches.delete(`bank-${bankId}`);
  await removeLargeBankFiles(bankId);
  const { [bankId]: _, ...rest } = state;
  save(rest);
}
