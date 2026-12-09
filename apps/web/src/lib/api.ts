import { supabase } from './supabase';

// The API Worker (apps/api). Without VITE_API_URL the app runs on plain local content with no server (development).
export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '');
const base = API_URL;
export const remote = !!base;
export const SESSION_REPLACED = 'app:session-replaced';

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
  const headers = new Headers({ 'X-Device': deviceId() });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json');
  for (const [key, value] of new Headers(init.headers)) headers.set(key, value);
  const res = await fetch(`${base}${path}`, { ...init, headers });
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
