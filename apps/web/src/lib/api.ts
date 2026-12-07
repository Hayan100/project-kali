import { supabase } from './supabase';

// The API Worker (apps/api). Without VITE_API_URL the app runs on plain local content with no server (development).
const base = import.meta.env.VITE_API_URL as string | undefined;
export const remote = !!base;
export const donationCheckout = base ? `${base}/support/donate` : undefined;
export const SESSION_REPLACED = 'aortamed:session-replaced';

/** This browser's device id, for the device limit and single session. Random, so it says nothing about the device. */
function deviceId() {
  let id = localStorage.getItem('device-id');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('device-id', id);
  }
  return id;
}

export async function api(path: string, init: RequestInit = {}) {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Device': deviceId(),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...init.headers,
    },
  });
  if (!res.ok && res.status !== 404 && res.status !== 412) {
    const json = await res.json().catch(() => null);
    if (res.status === 409 && json?.code === 'SESSION_REPLACED') {
      window.dispatchEvent(new CustomEvent<string | undefined>(SESSION_REPLACED, { detail: token }));
    }
    const message = json?.error ?? json?.problems?.join('\n'); // problems: the admin import's list
    throw Object.assign(new Error(message || `Server error ${res.status}`), { status: res.status });
  }
  return res;
}
