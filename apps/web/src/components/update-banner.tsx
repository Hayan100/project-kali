import { type AppVersionRule, olderThan, versionStatus } from '@app/core';
import { getVersion } from '@tauri-apps/api/app';
import { openUrl } from '@tauri-apps/plugin-opener';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { RefreshCw, ShieldCheck, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useAccount } from '@/lib/account';
import { API_URL } from '@/lib/api';
import { SITE_URL } from '@/lib/brand';
import { ADMIN_EDITION } from '@/lib/edition';
import { desktop } from '@/lib/supabase';
import { flushAll } from '@/lib/sync';

const SITE = SITE_URL;
const android = /Android/i.test(navigator.userAgent);
// The .deb and .rpm installs can't update themselves, so Linux gets a link to the downloads instead.
const linux = !android && /Linux/i.test(navigator.userAgent);
const newer = (a: string, b: string) => olderThan(b, a);
// The admin edition never updates itself: the published updates are the student edition.
const updates = desktop && !ADMIN_EDITION;
const VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? '';

type Found = { version: string; install(): Promise<void> };

async function findUpdate(): Promise<Found | undefined> {
  if (android) {
    // Android can't update itself: the new APK is signed with the same key, so installing it keeps all data.
    const res = await fetch(`${SITE}/downloads/android-release.json`, { cache: 'no-store' });
    const release = res.ok ? await res.json() : undefined;
    if (!release?.version || !newer(release.version, await getVersion())) return;
    return { version: release.version, install: () => openUrl(`${SITE}/downloads/${release.file}`) };
  }
  if (linux) {
    const res = await fetch(`${SITE}/downloads/latest.json`, { cache: 'no-store' });
    const release = res.ok ? await res.json() : undefined;
    if (!release?.version || !newer(release.version, await getVersion())) return;
    return { version: release.version, install: () => openUrl(`${SITE}/#downloads`) };
  }
  const update: Update | null = await check();
  if (!update) return;
  return {
    version: update.version,
    install: async () => {
      await update.downloadAndInstall();
      await relaunch();
    },
  };
}

let fetched: Promise<AppVersionRule | null> | undefined;
/** The admin's minimum version: from the last check-in, else asked before sign-in (offline: no rule). */
function useVersionRule() {
  const fromCheckin = useAccount(s => s.appVersion);
  const [early, setEarly] = useState<AppVersionRule | null>();
  useEffect(() => {
    if (!updates || !API_URL) return;
    fetched ??= fetch(`${API_URL}/content/app-version`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null);
    fetched.then(setEarly);
  }, []);
  return updates ? (fromCheckin !== undefined ? fromCheckin : early) : null;
}

/** Stops apps below the admin's minimum version once its block date passes, even before sign-in. */
export function UpdateGate({ children }: { children: ReactNode }) {
  const rule = useVersionRule();
  const [busy, setBusy] = useState(false);
  if (versionStatus(VERSION, rule) !== 'blocked') return children;
  const update = async () => {
    setBusy(true);
    const found = await findUpdate().catch(() => undefined);
    await (found ? found.install() : openUrl(`${SITE}/#downloads`)).catch(() => openUrl(`${SITE}/#downloads`));
    setBusy(false);
  };
  return (
    <div className="grid min-h-dvh place-items-center bg-muted p-6">
      <div className="w-full max-w-md space-y-4 rounded-xl border bg-card p-6 text-center">
        <RefreshCw className="mx-auto size-10 text-primary" />
        <h1 className="text-xl font-semibold">Update required</h1>
        <p className="text-sm text-muted-foreground">
          This version ({VERSION}) no longer works. Update to version {rule?.min} or newer to keep studying.
        </p>
        <p className="flex items-center justify-center gap-1 text-sm text-[#596375]">
          <ShieldCheck className="size-4 text-[#1f8a4c]" /> Your progress and downloads are kept.
        </p>
        <button
          type="button"
          onClick={() => void update()}
          disabled={busy}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy ? 'Updating…' : 'Update now'}
        </button>
      </div>
    </div>
  );
}

/** "Update available" bar in the desktop and Android apps. Progress is sent to the server before updating. */
export function UpdateBanner() {
  const [found, setFound] = useState<Found>();
  const [busy, setBusy] = useState(false);
  const nudge = useAccount(s => s.nudge ?? 0);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string>();
  const rule = useVersionRule();
  // Before the block date the bar can't be closed; an admin nudge brings it back once.
  const deadline = versionStatus(VERSION, rule) === 'warn' ? rule?.blockAt : undefined;
  const nudged = nudge > Number(localStorage.getItem('nudge-seen') ?? 0);
  useEffect(() => {
    if (!updates) return;
    findUpdate().then(setFound, () => {}); // offline or no update server: try again next launch
  }, []);
  if (!found || (hidden && !deadline)) return null;
  const close = () => {
    localStorage.setItem('nudge-seen', String(nudge));
    setHidden(true);
  };
  const update = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await flushAll().catch(() => {}); // progress is also kept on the device; this just backs it up first
      await found.install();
    } catch {
      setError('Could not update. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-x-3 top-3 z-[60] mx-auto max-w-lg rounded-2xl border border-black/5 bg-white p-4 shadow-[0_20px_50px_-15px_rgba(20,21,25,0.45)]">
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#fdf2f4] text-primary">
          <RefreshCw className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[#1f2530]">
            {nudged ? 'Please update the app' : 'Update available'} · version {found.version}
          </p>
          {deadline && (
            <p className="mt-0.5 text-sm font-medium text-destructive">
              This version stops working on {new Date(deadline).toLocaleDateString()}.
            </p>
          )}
          <p className="mt-0.5 flex items-center gap-1 text-sm text-[#596375]">
            <ShieldCheck className="size-4 shrink-0 text-[#1f8a4c]" /> Your progress and downloads are kept.
          </p>
          {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => void update()}
              disabled={busy}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {busy ? 'Updating…' : android || linux ? 'Download update' : 'Update now'}
            </button>
            {!deadline && (
              <button type="button" onClick={close} className="rounded-xl px-3 py-2 text-sm font-semibold text-[#596375]">
                Later
              </button>
            )}
          </div>
        </div>
        {!deadline && (
          <button type="button" aria-label="Close" onClick={close} className="text-[#8a93a0]">
            <X className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}
