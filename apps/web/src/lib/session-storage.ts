import { fromB64, toB64 } from '@app/core';

// Where Supabase keeps the sign-in on the device.
// - Google's own tokens are never kept: the app doesn't use them.
// - Computer app: the sign-in is encrypted (AES-GCM) with a key held in the system keychain (src-tauri `session_key`),
//   so copying the app's files doesn't copy a working sign-in. Phones, browsers and computers without a keychain
//   store it as before; phones keep each app's files private already.

const SEALED = 'sealed:';
const inApp = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const onPhone = () => /Android|iPhone|iPad/i.test(navigator.userAgent);

let keyPromise: Promise<CryptoKey | null> | undefined;
const sessionKey = () =>
  (keyPromise ??= (async () => {
    if (!inApp() || onPhone()) return null;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const fresh = toB64(crypto.getRandomValues(new Uint8Array(32)));
      const raw = fromB64(await invoke<string>('session_key', { fresh }));
      return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    } catch (e) {
      console.warn('No system keychain: the sign-in is saved without encryption.', e);
      return null;
    }
  })());

function withoutProviderTokens(value: string) {
  try {
    const s = JSON.parse(value);
    if (s && typeof s === 'object' && ('provider_token' in s || 'provider_refresh_token' in s)) {
      delete s.provider_token;
      delete s.provider_refresh_token;
      return JSON.stringify(s);
    }
  } catch {} // code verifiers and other plain values
  return value;
}

export const sessionStorageAdapter = {
  async getItem(k: string) {
    const v = localStorage.getItem(k);
    if (v === null) return null;
    const key = await sessionKey();
    if (!v.startsWith(SEALED)) {
      if (key) await sessionStorageAdapter.setItem(k, v); // seals a sign-in saved by an older version
      return v;
    }
    if (!key) return null; // sealed on this computer but the keychain is gone: sign in again
    try {
      const data = fromB64(v.slice(SEALED.length));
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12));
      return new TextDecoder().decode(plain);
    } catch {
      return null;
    }
  },
  removeItem: (k: string) => localStorage.removeItem(k),
  async setItem(k: string, value: string) {
    const v = withoutProviderTokens(value);
    const key = await sessionKey();
    if (!key) return localStorage.setItem(k, v);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(v)));
    const out = new Uint8Array(iv.length + sealed.length);
    out.set(iv);
    out.set(sealed, iv.length);
    localStorage.setItem(k, SEALED + toB64(out));
  },
};
