import { useSyncExternalStore } from 'react';
import { api, remote } from './api';
import { changed, db, SYNCED, type TestRecord } from './db';

// Progress backup: every test of a bank, kept on the server per (user, bank) so it follows the student to a new device.
// Local always wins for its own newer edits: each test keeps the copy with the later updatedAt.

type Item = { id: string; updatedAt: number };
// shortcut: notes, cards, decks, pages and the review log ride in the same file as the tests (5 MB cap); split it if heavy users near that.
type Backup = { tests: TestRecord[]; deleted: string[] } & Partial<Record<(typeof SYNCED)[number], Item[]>>;
const items = (bankId: string) => SYNCED.map(name => db.table<Item>(name).where('bankId').equals(bankId).toArray());
const etags = new Map<string, string | undefined>(); // last known server version per bank
const busy = new Map<string, Promise<void>>();
// Banks whose server backup was read this session. Until then a new device must not offer to start over (e.g. a new
// study plan), or the fresh copy would win the merge and replace the student's saved one.
const pulled = new Set<string>();
const pulledEvent = new EventTarget();
const markPulled = (bankId: string) => {
  pulled.add(bankId);
  pulledEvent.dispatchEvent(new Event('change'));
};
export const useBackupReady = (bankId: string) =>
  useSyncExternalStore(
    l => {
      pulledEvent.addEventListener('change', l);
      return () => pulledEvent.removeEventListener('change', l);
    },
    () => !remote || pulled.has(bankId),
  );
const pending = new Map<string, number>(); // last local change not yet sent
let revision = 0;

/** Pure merge, exported for tests: what to write locally from a backup. */
export function mergeBackup(local: TestRecord[], localDeleted: string[], backup: Backup) {
  const mine = new Map(local.map(t => [t.id, t]));
  const gone = new Set(localDeleted);
  return {
    remove: backup.deleted.filter(id => mine.has(id)),
    tombstones: backup.deleted.filter(id => !gone.has(id)),
    put: backup.tests.filter(
      t => !gone.has(t.id) && !backup.deleted.includes(t.id) && (t.updatedAt ?? 0) > (mine.get(t.id)?.updatedAt ?? -1),
    ),
  };
}

/** Incoming notes or cards that are newer than the local copy. Deletions are edits too, so they win the same way. */
export const newer = <T extends { id: string; updatedAt: number }>(local: T[], incoming: T[] = []) => {
  const mine = new Map(local.map(x => [x.id, x.updatedAt]));
  return incoming.filter(x => x.updatedAt > (mine.get(x.id) ?? -1));
};

/** Upload only edits that the backup does not already have. Optional tables may be absent in older backups. */
export function hasBackupChanges(local: Backup, remote: Backup | null) {
  if (!remote) return !!(local.tests.length || local.deleted.length || SYNCED.some(name => local[name]?.length));
  const deleted = new Set(remote.deleted);
  const times = new Map(remote.tests.map(test => [test.id, test.updatedAt ?? 0]));
  return (
    local.deleted.some(id => !deleted.has(id)) ||
    local.tests.some(test => !deleted.has(test.id) && (test.updatedAt ?? 0) > (times.get(test.id) ?? -1)) ||
    SYNCED.some(name => newer(remote[name] ?? [], local[name]).length > 0)
  );
}

async function pull(bankId: string): Promise<Backup | null> {
  const res = await api(`/backup/${bankId}`);
  if (res.status === 404) {
    etags.set(bankId, undefined);
    markPulled(bankId);
    return null;
  }
  if (!res.ok) throw new Error(`Backup read failed (${res.status})`);
  const backup = (await res.json()) as Backup;
  const [local, deleted, ...mine] = await Promise.all([
    db.tests.where('bankId').equals(bankId).toArray(),
    db.deleted.where('bankId').equals(bankId).primaryKeys(),
    ...items(bankId),
  ]);
  const m = mergeBackup(local, deleted, backup);
  await db.transaction('rw', ['tests', 'deleted', ...SYNCED], async tx => {
    (tx as { fromBackup?: boolean }).fromBackup = true;
    await db.tests.bulkDelete(m.remove);
    await db.deleted.bulkPut(m.tombstones.map(id => ({ id, bankId })));
    await db.tests.bulkPut(m.put);
    for (const [i, name] of SYNCED.entries()) await db.table(name).bulkPut(newer(mine[i] as Item[], backup[name]));
  });
  etags.set(bankId, res.headers.get('ETag') ?? undefined);
  markPulled(bankId);
  return backup;
}

async function push(bankId: string, saved: Backup | null) {
  const backup: Backup = {
    tests: await db.tests.where('bankId').equals(bankId).toArray(),
    deleted: (await db.deleted.where('bankId').equals(bankId).primaryKeys()) as string[],
  };
  const all = await Promise.all(items(bankId));
  for (const [i, name] of SYNCED.entries()) backup[name] = all[i];
  if (!hasBackupChanges(backup, saved)) return true;
  const etag = etags.get(bankId);
  const res = await api(`/backup/${bankId}`, {
    method: 'PUT',
    body: JSON.stringify(backup),
    headers: etag ? { 'If-Match': etag } : {},
  });
  if (res.status === 412) return false; // another device saved first
  etags.set(bankId, res.headers.get('ETag') ?? undefined);
  return true;
}

/** Pull, merge, push; retried when another device saved in between. One run per bank at a time. */
export function syncBank(bankId: string) {
  if (!remote) return Promise.resolve();
  const running = busy.get(bankId);
  if (running) return running;
  const run = (async () => {
    for (let i = 0; i < 3; i++) {
      const edit = pending.get(bankId);
      const saved = await pull(bankId);
      if (await push(bankId, saved)) {
        if (edit === pending.get(bankId)) pending.delete(bankId);
        return;
      }
    }
  })()
    .catch(e => {
      console.warn('Backup sync failed; will retry on the next change.', e);
      markPulled(bankId); // offline: let the student work; their local copy still merges later
    })
    .finally(() => busy.delete(bankId));
  busy.set(bankId, run);
  return run;
}

/** Syncs a bank now, then at most every 5 minutes after changes (R2 writes are the costly part), and when the tab is hidden. Returns a stop function. */
export function startSync(bankId: string) {
  if (!remote) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    syncBank(bankId);
  };
  const onChange = (e: Event) => {
    if ((e as CustomEvent).detail !== bankId) return;
    pending.set(bankId, ++revision);
    timer ??= setTimeout(flush, 5 * 60_000);
  };
  const onHide = () => document.visibilityState === 'hidden' && timer && flush();
  changed.addEventListener('change', onChange);
  document.addEventListener('visibilitychange', onHide);
  syncBank(bankId);
  return () => {
    changed.removeEventListener('change', onChange);
    document.removeEventListener('visibilitychange', onHide);
    if (timer) flush();
  };
}

/** Sends every bank's unsaved changes now; used before sign-out so nothing made on this device is lost. */
export const flushAll = () => Promise.all([...pending.keys()].map(syncBank));
