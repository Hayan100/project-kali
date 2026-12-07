import { sha256Hex } from '@usmle/core';
import { useSyncExternalStore } from 'react';
import { largeBankFiles, readBrowserBankFile, removeBrowserBankFiles, removeLargeBankFiles } from './bank-files';
import { CONTENT_URL, manifest } from './content';

// Downloads keep verified encrypted files on disk so an interrupted transfer can resume.
// The files stay unreadable without keys from the API, so revoking access locks a downloaded copy too.

const KEY = 'downloads'; // localStorage: bankId -> downloaded release number
type State = Record<string, number>;
let state: State = JSON.parse(localStorage.getItem(KEY) ?? '{}');
const PARTIAL_KEY = 'partial-bank-downloads';
let partials: State = JSON.parse(localStorage.getItem(PARTIAL_KEY) ?? '{}');
type DownloadProgress = { bytes: number; total: number; retrying?: boolean };
const progress = new Map<string, DownloadProgress>();
const listeners = new Set<() => void>();
let snapshot = { state, partials, progress: new Map(progress) };
const emit = () => {
  snapshot = { state, partials, progress: new Map(progress) };
  for (const l of listeners) l();
};
const save = (next: State) => {
  state = next;
  localStorage.setItem(KEY, JSON.stringify(state));
  emit();
};

const rememberPartial = (bankId: string, release?: number) => {
  if (partials[bankId] === release) return;
  const { [bankId]: _, ...others } = partials;
  partials = release === undefined ? others : { ...others, [bankId]: release };
  localStorage.setItem(PARTIAL_KEY, JSON.stringify(partials));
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

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const REQUEST_INTERVAL_MS = 220; // four transfers share a paced request budget
let nextRequest = 0;

async function pacedFetch(url: string) {
  const now = Date.now();
  const sendAt = Math.max(nextRequest, now);
  nextRequest = sendAt + REQUEST_INTERVAL_MS;
  if (sendAt > now) await pause(sendAt - now);
  return fetch(url, { cache: 'no-store', signal: AbortSignal.timeout?.(180_000) });
}

async function fetchFile(
  url: string,
  size: number,
  file: string,
  onBytes: (bytes: number) => void,
  retrying: (value: boolean) => void,
) {
  for (let attempt = 0; ; attempt++) {
    let interval = 1000 * (attempt + 1);
    let failure = 'The download connection was interrupted.';
    try {
      const response = await pacedFetch(url);
      if (response.ok) {
        retrying(false);
        if (!(await matchesFile(response, size, file, onBytes))) {
          void response.body?.cancel().catch(() => {});
          throw new Error('A downloaded file failed verification. Try again to resume.');
        }
        return response;
      }
      await response.body?.cancel();
      failure = `Download failed (${response.status}).`;
      if (response.status !== 429 && response.status < 500) throw new Error(failure);
      if (response.status === 429) {
        interval = 10_500;
        nextRequest = Math.max(nextRequest, Date.now() + interval);
      }
    } catch (error) {
      if (
        !(error instanceof TypeError) &&
        !(error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name))
      )
        throw error;
    }
    if (attempt === 5) throw new Error(`${failure} Use Resume download to try again.`);
    onBytes(0);
    retrying(true);
    await pause(interval);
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
    const cacheName = `bank-${bankId}`;
    const disk = await largeBankFiles(bankId, m.size);
    const cache = disk
      ? await caches
          .has(cacheName)
          .then(has => (has ? caches.open(cacheName) : undefined))
          .catch(() => undefined)
      : await caches.open(cacheName);
    const files = [
      ...m.chunks.map(file => ({ ...file, kind: 'chunks' })),
      ...m.images.map(file => ({ ...file, kind: 'images' })),
    ];
    const keep = new Set<string>();
    const received = new Map<string, number>();
    const retries = new Set<string>();
    let verified = 0;
    let pending = 0;
    let failure: { error: unknown } | undefined;
    const report = (force = false) => {
      const bytes = verified + pending;
      const retrying = retries.size > 0;
      const previous = progress.get(bankId);
      if (!force && previous && previous.retrying === retrying && Math.abs(bytes - previous.bytes) < 100_000) return;
      progress.set(bankId, { bytes, total: m.size, retrying });
      emit();
    };

    async function processFile({ file, size, kind }: (typeof files)[number]) {
      const url = new URL(`${CONTENT_URL}/${bankId}/${kind}/${file}`, location.href).href;
      const path = `${kind}/${file}`;
      if (!disk) keep.add(url);
      const cached = disk ? await disk.get(path) : await cache?.match(url);
      if (!cached || !(await matchesFile(cached, size, file))) {
        let response: Response | undefined;
        if (disk) {
          const legacy = await readBrowserBankFile(bankId, path).catch(() => undefined);
          const prior = legacy ? new Response(legacy) : await cache?.match(url).catch(() => undefined);
          if (prior && (await matchesFile(prior, size, file))) response = prior;
        }
        response ??= await fetchFile(
          url,
          size,
          file,
          bytes => {
            pending += bytes - (received.get(path) ?? 0);
            received.set(path, bytes);
            report();
          },
          retrying => {
            if (retrying) retries.add(path);
            else retries.delete(path);
            report();
          },
        );
        if (disk) await disk.put(path, response);
        else if (cache) await cache.put(url, response);
      }
      pending -= received.get(path) ?? 0;
      received.delete(path);
      retries.delete(path);
      verified += size;
      rememberPartial(bankId, m.release);
      report(true);
    }

    let index = 0;
    const transfer = async () => {
      while (!failure && index < files.length) {
        try {
          await processFile(files[index++] as (typeof files)[number]);
        } catch (error) {
          failure = { error };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(files.length, 4) }, transfer));
    if (failure) throw failure.error;

    await disk?.prune(files.map(({ kind, file }) => `${kind}/${file}`));
    if (disk) {
      if (cache) await caches.delete(cacheName).catch(() => {});
      if ('__TAURI_INTERNALS__' in window) await removeBrowserBankFiles(bankId).catch(() => {});
    } else if (cache) {
      for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
    }
    rememberPartial(bankId);
    save({ ...state, [bankId]: m.release });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError')
      throw new Error('The browser ran out of storage space. Your saved files are still available to resume.');
    throw error;
  } finally {
    progress.delete(bankId);
    emit();
  }
}

export async function removeDownload(bankId: string) {
  await caches.delete(`bank-${bankId}`);
  await removeLargeBankFiles(bankId);
  rememberPartial(bankId);
  const { [bankId]: _, ...rest } = state;
  save(rest);
}
