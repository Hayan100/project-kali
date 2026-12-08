import type { Bank } from '@app/core';
import { create } from 'zustand';
import { profileOf } from '@/features/setup/profile';
import { api, remote, SESSION_REPLACED } from './api';
import { APP_NAME } from './brand';
import { clearUnlockedQuestions, forgetBank, setBanks } from './content';
import { signOut, supabase } from './supabase';

// Check the active device on start, when the app regains focus, and while it is open.

export type Announcement = { text: string; tone: 'info' | 'warning'; at: number };
export type Device = { id: string; label: string; lastSeen: number };
export type BankAccess = { state: 'open' | 'granted' | 'locked'; expiresAt?: number | null };
type Status = 'loading' | 'ok' | 'elsewhere' | 'banned' | 'error';
export const DEVICE_NOTICE = 'device-notice';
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
  checkin(opts?: { turnstile?: string }): Promise<boolean>;
}

const label = () => {
  const ua = navigator.userAgent;
  const browser = ua.match(/Edg|Firefox|Chrome|Safari/)?.[0].replace('Edg', 'Edge') ?? 'Browser';
  const os = ua.match(/Windows|Android|iPhone|iPad|Mac|Linux/)?.[0] ?? 'device';
  return '__TAURI_INTERNALS__' in window ? `${APP_NAME} app on ${os}` : `${browser} on ${os}`;
};

export const useAccount = create<AccountState>((set, get) => ({
  status: remote ? 'loading' : 'ok',
  devices: [],
  access: {},
  needsHuman: false,

  async checkin({ turnstile } = {}) {
    const attempt = generation;
    try {
      const res = await api('/checkin', {
        method: 'POST',
        body: JSON.stringify({
          label: label(),
          turnstile,
          sharedMedia: true,
          profile: profileOf((await supabase?.auth.getSession())?.data.session),
          version: import.meta.env.VITE_APP_VERSION ?? '',
        }),
      });
      const data = (await res.json()) as {
        status: Exclude<Status, 'loading' | 'error'>;
        devices: Device[];
        access: Record<string, BankAccess>;
        needsHuman: boolean;
        mark?: string;
        admin?: boolean;
        banks: Bank[];
        announcement: Announcement | null;
      };
      if (attempt !== generation) return false;
      if (data.status === 'elsewhere') {
        await expireDevice();
        return false;
      }
      for (const [bankId, a] of Object.entries(data.access)) if (a.state === 'locked') forgetBank(bankId);
      const { banks, ...rest } = data;
      setBanks(banks ?? []);
      set({ ...rest, message: undefined });
      return true;
    } catch (e) {
      // A failed periodic check keeps the current state; only the first one blocks the app.
      if (attempt === generation && get().status === 'loading') set({ status: 'error', message: (e as Error).message });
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
  sessionStorage.setItem(DEVICE_NOTICE, `Sign in again to use ${APP_NAME} on this device.`);
  await signOut();
}

/** Starts checks for the current sign-in and drops private data when its gate unmounts. */
export function startCheckins() {
  if (!remote) return () => {};
  const { checkin } = useAccount.getState();
  const onShow = () => {
    if (document.visibilityState === 'visible') void checkin();
  };
  const onReplaced = (event: Event) => void expireDevice((event as CustomEvent<string | undefined>).detail);
  void checkin();
  const timer = setInterval(onShow, 25_000);
  window.addEventListener('focus', onShow);
  document.addEventListener('visibilitychange', onShow);
  window.addEventListener(SESSION_REPLACED, onReplaced);
  return () => {
    clearInterval(timer);
    window.removeEventListener('focus', onShow);
    document.removeEventListener('visibilitychange', onShow);
    window.removeEventListener(SESSION_REPLACED, onReplaced);
    resetAccount();
  };
}
