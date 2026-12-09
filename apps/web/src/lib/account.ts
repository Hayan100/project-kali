import type { AppVersionRule, Bank } from '@app/core';
import { create } from 'zustand';
import { profileOf } from '@/features/setup/profile';
import { api, remote, SESSION_REPLACED } from './api';
import { APP_NAME } from './brand';
import { clearUnlockedQuestions, directDownloads, forgetBank, setBanks } from './content';
import { osOf } from './os';
import { signOut, supabase } from './supabase';

// Check the active device on start, when the app regains focus, and while it is open.

export type Announcement = { text: string; tone: 'info' | 'warning'; at: number };
export type Device = { id: string; label: string; lastSeen: number };
export type BankAccess = { state: 'open' | 'granted' | 'locked'; expiresAt?: number | null; reason?: 'exam' };
type Status = 'loading' | 'ok' | 'elsewhere' | 'banned' | 'error';
let generation = 0;

interface AccountState {
  status: Status;
  message?: string;
  devices: Device[];
  access: Record<string, BankAccess>;
  needsHuman: boolean;
  mark?: string; // this account's copy mark (see core/mark.ts)
  admin?: boolean; // may open the admin portal
  announcement?: Announcement | null; // the admin's message to every student
  unread?: number; // admin replies in Messages the student hasn't opened
  appVersion?: AppVersionRule | null; // the admin's minimum app version
  nudge?: number; // when the admin last asked this student to update
  checkin(opts?: { turnstile?: string; heartbeat?: boolean; quiet?: boolean }): Promise<boolean>; // quiet: a failure doesn't show the error screen
}

const label = () => {
  const ua = navigator.userAgent;
  const browser = ua.match(/Edg|Firefox|Chrome|Safari/)?.[0].replace('Edg', 'Edge') ?? 'Browser';
  const os = osOf(ua);
  return '__TAURI_INTERNALS__' in window ? `${APP_NAME} app on ${os}` : `${browser} on ${os}`;
};

export const useAccount = create<AccountState>((set, get) => ({
  status: remote ? 'loading' : 'ok',
  devices: [],
  access: {},
  needsHuman: false,

  async checkin({ turnstile, heartbeat = false, quiet = false } = {}) {
    const attempt = generation;
    try {
      const res = await api('/checkin', {
        method: 'POST',
        body: JSON.stringify({
          label: label(),
          turnstile,
          sharedMedia: true,
          contentCdn: directDownloads,
          heartbeat,
          profile: heartbeat ? undefined : profileOf((await supabase?.auth.getSession())?.data.session),
          version: import.meta.env.VITE_APP_VERSION ?? '',
        }),
      });
      const data = (await res.json()) as {
        heartbeat?: true;
        status: Exclude<Status, 'loading' | 'error'>;
        devices: Device[];
        access: Record<string, BankAccess>;
        needsHuman: boolean;
        mark?: string;
        admin?: boolean;
        banks: Bank[];
        announcement: Announcement | null;
        unread?: number;
        appVersion?: AppVersionRule | null;
        nudge?: number;
      };
      if (attempt !== generation) return false;
      if (data.status === 'elsewhere') {
        await expireDevice();
        return false;
      }
      if (data.heartbeat) {
        if (data.status === 'banned') {
          resetAccount();
          set({ status: 'banned' });
        } else {
          set({ needsHuman: data.needsHuman });
        }
        return true;
      }
      for (const [bankId, a] of Object.entries(data.access)) if (a.state === 'locked') forgetBank(bankId);
      const { banks, ...rest } = data;
      setBanks(banks ?? []);
      set({ ...rest, message: undefined });
      return true;
    } catch (e) {
      // A failed periodic check keeps the current state; only the first one blocks the app.
      if (!quiet && attempt === generation && get().status === 'loading') set({ status: 'error', message: (e as Error).message });
      return false;
    }
  },
}));

function resetAccount() {
  generation++;
  clearUnlockedQuestions();
  setBanks([]);
  useAccount.setState({ status: 'loading', devices: [], access: {}, needsHuman: false, mark: undefined, admin: false });
}

async function expireDevice(expectedToken?: string) {
  if (expectedToken) {
    const current = (await supabase?.auth.getSession())?.data.session?.access_token;
    if (current !== expectedToken) return;
  }
  resetAccount();
  useAccount.setState({ status: 'elsewhere' });
  await signOut();
}

/** Starts checks for the current sign-in and drops private data when its gate unmounts. */
export function startCheckins() {
  if (!remote) return () => {};
  const { checkin } = useAccount.getState();
  const pulse = 5 * 60_000;
  const refresh = 15 * 60_000;
  let next = 0;
  let fullAt = 0;
  let failures = 0;
  let running = false;
  let tried = 0;
  const check = async (initial = false) => {
    const now = Date.now();
    // On the "Can't reach the server" screen, keep trying every 20 s instead of waiting minutes.
    const stuck = useAccount.getState().status === 'error' && now - tried >= 20_000;
    if (running || (!initial && !stuck && (!navigator.onLine || document.visibilityState !== 'visible' || now < next))) return;
    running = true;
    tried = now;
    const heartbeat = useAccount.getState().status === 'ok' && now - fullAt < refresh;
    let ok = await checkin({ heartbeat, quiet: initial });
    // Weak or slow internet: a few quiet retries before the error screen (2 s, 4 s, 8 s).
    for (let wait = 2000; initial && !ok && useAccount.getState().status === 'loading' && wait <= 8000; wait *= 2) {
      await new Promise(r => setTimeout(r, wait));
      ok = await checkin({ quiet: wait < 8000 });
    }
    if (ok && !heartbeat) fullAt = now;
    failures = ok ? 0 : failures + 1;
    next = Date.now() + pulse * 2 ** Math.min(failures, 2) + Math.random() * 15_000;
    running = false;
  };
  const onShow = () => void check();
  const onOnline = () => {
    if (failures) next = 0;
    onShow();
  };
  const onReplaced = (event: Event) => void expireDevice((event as CustomEvent<string | undefined>).detail);
  void check(true);
  const timer = setInterval(onShow, 30_000);
  window.addEventListener('focus', onShow);
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onShow);
  window.addEventListener(SESSION_REPLACED, onReplaced);
  return () => {
    clearInterval(timer);
    window.removeEventListener('focus', onShow);
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onShow);
    window.removeEventListener(SESSION_REPLACED, onReplaced);
    resetAccount();
  };
}
