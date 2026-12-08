import { getVersion } from '@tauri-apps/api/app';
import { openUrl } from '@tauri-apps/plugin-opener';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { RefreshCw, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SITE_URL } from '@/lib/brand';
import { desktop } from '@/lib/supabase';
import { flushAll } from '@/lib/sync';

const SITE = SITE_URL;
const android = /Android/i.test(navigator.userAgent);
// The .deb and .rpm installs can't update themselves, so Linux gets a link to the downloads instead.
const linux = !android && /Linux/i.test(navigator.userAgent);
const newer = (a: string, b: string) => {
  const [x, y] = [a, b].map(v => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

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

/** "Update available" bar in the desktop and Android apps. Progress is sent to the server before updating. */
export function UpdateBanner() {
  const [found, setFound] = useState<Found>();
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!desktop) return;
    findUpdate().then(setFound, () => {}); // offline or no update server: try again next launch
  }, []);
  if (!found || hidden) return null;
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
          <p className="font-semibold text-[#1f2530]">Update available · version {found.version}</p>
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
            <button
              type="button"
              onClick={() => setHidden(true)}
              className="rounded-xl px-3 py-2 text-sm font-semibold text-[#596375]"
            >
              Later
            </button>
          </div>
        </div>
        <button type="button" aria-label="Close" onClick={() => setHidden(true)} className="text-[#8a93a0]">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
