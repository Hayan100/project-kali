import type { Bank } from '@usmle/core';
import { create } from 'zustand';
import { api, remote } from './api';
import { forgetBank, setBanks } from './content';

// The signed-in account as the server sees it: this device's session, registered devices and bank access.
// Checked on start, every 5 minutes and when the tab comes back, so a revoked bank locks within minutes.

export type Device = { id: string; label: string; lastSeen: number };
export type BankAccess = { state: 'open' | 'granted' | 'locked'; expiresAt?: number | null };
type Status = 'loading' | 'ok' | 'elsewhere' | 'device-limit' | 'banned' | 'error';

interface AccountState {
  status: Status;
  message?: string;
  devices: Device[];
  access: Record<string, BankAccess>;
  needsHuman: boolean;
  mark?: string; // this account's copy mark (see core/mark.ts)
  admin?: boolean; // may open the admin portal
  checkin(opts?: { claim?: boolean; turnstile?: string }): Promise<boolean>;
  removeDevice(id: string): Promise<void>;
}

const label = () => {
  const ua = navigator.userAgent;
  const browser = ua.match(/Edg|Firefox|Chrome|Safari/)?.[0].replace('Edg', 'Edge') ?? 'Browser';
  const os = ua.match(/Windows|Android|iPhone|iPad|Mac|Linux/)?.[0] ?? 'device';
  return `${browser} on ${os}`;
};

export const useAccount = create<AccountState>((set, get) => ({
  status: remote ? 'loading' : 'ok',
  devices: [],
  access: {},
  needsHuman: false,

  async checkin({ claim = false, turnstile } = {}) {
    try {
      const res = await api('/checkin', {
        method: 'POST',
        body: JSON.stringify({ claim, label: label(), turnstile, sharedMedia: true }),
      });
      const data = (await res.json()) as {
        status: Exclude<Status, 'loading' | 'error'>;
        devices: Device[];
        access: Record<string, BankAccess>;
        needsHuman: boolean;
        mark?: string;
        admin?: boolean;
        banks: Bank[];
      };
      for (const [bankId, a] of Object.entries(data.access)) if (a.state === 'locked') forgetBank(bankId);
      const { banks, ...rest } = data;
      setBanks(banks ?? []);
      set({ ...rest, message: undefined });
      return true;
    } catch (e) {
      // A failed periodic check keeps the current state; only the first one blocks the app.
      if (get().status === 'loading') set({ status: 'error', message: (e as Error).message });
      return false;
    }
  },

  async removeDevice(id) {
    await api(`/devices/${id}`, { method: 'DELETE' });
    await get().checkin();
  },
}));

/** Starts the periodic check-in. Returns a stop function. */
export function startCheckins() {
  if (!remote) return () => {};
  const { checkin } = useAccount.getState();
  checkin();
  const timer = setInterval(() => checkin(), 5 * 60_000);
  const onShow = () => document.visibilityState === 'visible' && checkin();
  document.addEventListener('visibilitychange', onShow);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onShow);
  };
}
