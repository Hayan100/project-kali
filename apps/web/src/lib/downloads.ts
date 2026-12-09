import { sha256Hex } from '@app/core';
import { MAX_PRACTICE_PACK_BYTES } from '@app/core/release';
import { useSyncExternalStore } from 'react';
import { largeBankFiles, readBrowserBankFile, removeBrowserBankFiles, removeLargeBankFiles } from './bank-files';
import { cachedContentFile, contentFileUrl, type Manifest, manifest } from './content';

// Downloads keep verified encrypted files on disk so an interrupted transfer can resume.
// The files stay unreadable without keys from the API, so revoking access locks a downloaded copy too.

const KEY = 'downloads'; // localStorage: bankId -> downloaded release number
type State = Record<string, number>;
let state: State = JSON.parse(localStorage.getItem(KEY) ?? '{}');
const PARTIAL_KEY = 'partial-bank-downloads';
let partials: State = JSON.parse(localStorage.getItem(PARTIAL_KEY) ?? '{}');
const MEDIA_KEY = 'bank-media-downloads';
const MEDIA_PARTIAL_KEY = 'partial-bank-media-downloads';
let media: State = JSON.parse(localStorage.getItem(MEDIA_KEY) ?? '{}');
let mediaPartials: State = JSON.parse(localStorage.getItem(MEDIA_PARTIAL_KEY) ?? '{}');
export type DownloadKind = 'practice' | 'media';
type DownloadProgress = { bytes: number; total: number; kind: DownloadKind; retrying?: boolean };
const progress = new Map<string, DownloadProgress>();
const controllers = new Map<string, AbortController>();
const listeners = new Set<() => void>();
let snapshot = { state, partials, media, mediaPartials, progress: new Map(progress) };
const emit = () => {
  snapshot = { state, partials, media, mediaPartials, progress: new Map(progress) };
  for (const l of listeners) l();
};
const save = (next: State) => {
  state = next;
  localStorage.setItem(KEY, JSON.stringify(state));
  emit();
};

const saveMedia = (next: State) => {
  media = next;
  localStorage.setItem(MEDIA_KEY, JSON.stringify(media));
  emit();
};

const rememberPartial = (bankId: string, kind: DownloadKind, release?: number) => {
  const current = kind === 'practice' ? partials : mediaPartials;
  if (current[bankId] === release) return;
  const { [bankId]: _, ...others } = current;
  const next = release === undefined ? others : { ...others, [bankId]: release };
  if (kind === 'practice') partials = next;
  else mediaPartials = next;
  localStorage.setItem(kind === 'practice' ? PARTIAL_KEY : MEDIA_PARTIAL_KEY, JSON.stringify(next));
};

const isMedia = (file: string) => /\.(mp4|mp3)$/i.test(file);

export const splitsMedia = (bankId: string, m: Manifest) =>
  bankId === 'uworld-step-1' && m.images.some(({ file }) => isMedia(file));

export const bankMediaSize = (m: Manifest) => m.images.reduce((size, file) => size + (isMedia(file.file) ? file.size : 0), 0);

// Downloads the student started and did not pause. They restart by themselves when the app comes back to the
// foreground or the connection returns (Android may stop the app's network while it is in the background).
const WANTED = 'wanted-downloads';
const wanted = new Map<string, DownloadKind>(Object.entries(JSON.parse(localStorage.getItem(WANTED) ?? '{}')));
const saveWanted = () => localStorage.setItem(WANTED, JSON.stringify(Object.fromEntries(wanted)));
const resumeWanted = () => {
  if (!navigator.onLine) return;
  for (const [bankId, kind] of wanted) if (!progress.has(bankId)) downloadBank(bankId, kind).catch(() => {});
};
if (typeof window !== 'undefined') {
  window.addEventListener('online', resumeWanted);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && resumeWanted());
  setTimeout(resumeWanted, 3000); // after a restart, once sign-in has loaded
}

export function pauseBankDownload(bankId: string) {
  wanted.delete(bankId);
  saveWanted();
  controllers.get(bankId)?.abort();
}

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

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}
const REQUEST_INTERVAL_MS = 220; // four transfers share a paced request budget
let nextRequest = 0;

async function pacedFetch(url: string, signal: AbortSignal) {
  const now = Date.now();
  const sendAt = Math.max(nextRequest, now);
  nextRequest = sendAt + REQUEST_INTERVAL_MS;
  if (sendAt > now) await pause(sendAt - now, signal);
  signal.throwIfAborted();
  const requestSignal = AbortSignal.any?.([signal, AbortSignal.timeout?.(180_000) ?? signal]) ?? signal;
  return fetch(url, { signal: requestSignal });
}

async function fetchFile(
  url: string,
  size: number,
  file: string,
  onBytes: (bytes: number) => void,
  retrying: (value: boolean) => void,
  signal: AbortSignal,
) {
  for (let attempt = 0; ; attempt++) {
    let interval = 1000 * (attempt + 1);
    let failure = 'The download connection was interrupted.';
    try {
      const response = await pacedFetch(url, signal);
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
      signal.throwIfAborted();
      if (
        !(error instanceof TypeError) &&
        !(error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name))
      )
        throw error;
    }
    if (attempt === 5) throw new Error(`${failure} Use Resume download to try again.`);
    onBytes(0);
    retrying(true);
    await pause(interval, signal);
  }
}

type BankFile = { file: string; size: number; kind: 'chunks' | 'images' };
const pathOf = ({ file, kind }: BankFile) => `${kind}/${file}`;

function downloadJobs(files: BankFile[], m: Manifest, kind: DownloadKind) {
  const unpacked = new Map(files.map(file => [pathOf(file), file]));
  const jobs: { path: string; file: string; size: number; members: BankFile[] }[] = [];
  if (kind === 'practice') {
    for (const pack of m.practicePacks ?? []) {
      const members = pack.members.flatMap(path => unpacked.get(path) ?? []);
      if (
        !/^[0-9a-f]{32}\.bin$/.test(pack.file) ||
        pack.size > MAX_PRACTICE_PACK_BYTES ||
        !members.length ||
        members.length !== pack.members.length ||
        new Set(pack.members).size !== members.length ||
        members.reduce((size, member) => size + member.size, 0) !== pack.size
      )
        continue;
      jobs.push({ path: `packs/${pack.file}`, file: pack.file, size: pack.size, members });
      for (const path of pack.members) unpacked.delete(path);
    }
  }
  for (const file of unpacked.values()) jobs.push({ ...file, path: pathOf(file), members: [file] });
  return jobs;
}

/** Verify encrypted files before marking a practice or media download complete. */
export async function downloadBank(bankId: string, kind: DownloadKind = 'practice') {
  if (progress.has(bankId)) return;
  wanted.set(bankId, kind);
  saveWanted();
  const controller = new AbortController();
  controllers.set(bankId, controller);
  const { signal } = controller;
  progress.set(bankId, { bytes: 0, total: 0, kind });
  emit();
  try {
    const m = await manifest(bankId);
    const split = splitsMedia(bankId, m);
    if (kind === 'media' && (!split || state[bankId] !== m.release)) {
      wanted.delete(bankId);
      saveWanted();
      return;
    }
    const allFiles: BankFile[] = [
      ...m.chunks.map(file => ({ ...file, kind: 'chunks' as const })),
      ...m.images.map(file => ({ ...file, kind: 'images' as const })),
    ];
    const files = split ? allFiles.filter(file => isMedia(file.file) === (kind === 'media')) : allFiles;
    let total = 0; // set once saved files are checked; until then the card says "Preparing download…"
    const cacheName = `bank-${bankId}`;
    const disk = await largeBankFiles(bankId, m.size);
    const cache = disk
      ? await caches
          .has(cacheName)
          .then(has => (has ? caches.open(cacheName) : undefined))
          .catch(() => undefined)
      : await caches.open(cacheName);
    const urlOf = (path: string) => contentFileUrl(bankId, path);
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
      progress.set(bankId, { bytes, total, kind, retrying });
      emit();
    };
    const advance = (size: number) => {
      verified += size;
      rememberPartial(bankId, kind, m.release);
      report();
    };
    const put = async (path: string, response: Response) => {
      if (disk) await disk.put(path, response);
      else if (cache) await cache.put(urlOf(path), response);
    };
    async function alreadySaved(file: BankFile) {
      const path = pathOf(file);
      const cached = disk ? await disk.get(path) : await cache?.match(urlOf(path));
      if (cached && (await matchesFile(cached, file.size, file.file))) return true;
      const legacy = '__TAURI_INTERNALS__' in window ? await readBrowserBankFile(bankId, path).catch(() => undefined) : undefined;
      const prior = legacy
        ? new Response(legacy)
        : cache && (await cachedContentFile(bankId, path, cache).catch(() => undefined));
      if (!prior || !(await matchesFile(prior, file.size, file.file))) return false;
      await put(path, prior);
      return true;
    }
    const jobs = downloadJobs(files, m, kind);
    // Check what an earlier, paused download already saved, so progress counts only the megabytes still to fetch.
    const saved = new Set<string>();
    let queue = 0;
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        while (queue < files.length) {
          const file = files[queue++] as BankFile;
          signal.throwIfAborted();
          if (await alreadySaved(file)) saved.add(pathOf(file));
        }
      }),
    );
    total = files.reduce((size, file) => size + (saved.has(pathOf(file)) ? 0 : file.size), 0);
    report(true);
    async function processJob({ path, file, size, members }: (typeof jobs)[number]) {
      const missing = new Set<string>();
      let missingSize = 0;
      for (const member of members) {
        if (saved.has(pathOf(member))) continue;
        missing.add(pathOf(member));
        missingSize += member.size;
      }
      if (!missing.size) return;
      const response = await fetchFile(
        urlOf(path),
        size,
        file,
        count => {
          const bytes = Math.floor((count * missingSize) / size);
          pending += bytes - (received.get(path) ?? 0);
          received.set(path, bytes);
          report();
        },
        retrying => {
          if (retrying) retries.add(path);
          else retries.delete(path);
          report();
        },
        signal,
      );
      retries.delete(path);
      if (!path.startsWith('packs/')) {
        await put(path, response);
        pending -= received.get(path) ?? 0;
        received.delete(path);
        advance(missingSize);
        return;
      }
      const pack = await response.blob();
      let offset = 0;
      for (const member of members) {
        signal.throwIfAborted();
        const part = pack.slice(offset, offset + member.size);
        offset += member.size;
        if (!missing.has(pathOf(member))) continue;
        const memberResponse = new Response(part);
        if (!(await matchesFile(memberResponse, member.size, member.file)))
          throw new Error('A file in the practice pack failed verification. Try again to resume.');
        await put(pathOf(member), memberResponse);
        pending -= member.size;
        advance(member.size);
      }
      received.delete(path);
    }

    let index = 0;
    const transfer = async () => {
      while (!failure && !signal.aborted && index < jobs.length) {
        try {
          await processJob(jobs[index++] as (typeof jobs)[number]);
        } catch (error) {
          failure = { error };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(jobs.length, 4) }, transfer));
    signal.throwIfAborted();
    if (failure) throw failure.error;

    const keep = allFiles.map(pathOf);
    await disk?.prune(keep);
    // During a split download, the previous cache may still contain media to reuse in a later transfer.
    if (disk && !split) {
      if (cache) await caches.delete(cacheName).catch(() => {});
      if ('__TAURI_INTERNALS__' in window) await removeBrowserBankFiles(bankId).catch(() => {});
    } else if (!disk && cache) {
      const keepUrls = new Set(keep.map(urlOf));
      for (const req of await cache.keys()) if (!keepUrls.has(req.url)) await cache.delete(req);
    }
    rememberPartial(bankId, kind);
    wanted.delete(bankId);
    saveWanted();
    if (kind === 'media') {
      saveMedia({ ...media, [bankId]: m.release });
    } else {
      if (split && media[bankId] === undefined) saveMedia({ ...media, [bankId]: state[bankId] ?? 0 });
      save({ ...state, [bankId]: m.release });
    }
  } catch (error) {
    if (signal.aborted) return;
    if (error instanceof DOMException && error.name === 'QuotaExceededError')
      throw new Error('The browser ran out of storage space. Your saved files are still available to resume.');
    throw error;
  } finally {
    controllers.delete(bankId);
    progress.delete(bankId);
    emit();
  }
}

export async function removeDownload(bankId: string) {
  wanted.delete(bankId);
  saveWanted();
  await caches.delete(`bank-${bankId}`);
  await removeLargeBankFiles(bankId);
  rememberPartial(bankId, 'practice');
  rememberPartial(bankId, 'media');
  const { [bankId]: _, ...rest } = state;
  const { [bankId]: _media, ...remainingMedia } = media;
  saveMedia(remainingMedia);
  save(rest);
}
