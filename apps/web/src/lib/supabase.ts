import { createClient, type Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { APP_NAME, APP_SCHEME, SITE_URL } from './brand';
import { ADMIN_EDITION } from './edition';
import { sessionStorageAdapter } from './session-storage';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// shortcut: without Supabase settings the app runs signed-in as a local developer; set both env vars before deploying.
// The desktop app gets Google's answer through the app's own link scheme, so it uses the code (PKCE) flow, not the URL hash.
export const desktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const relayBase = import.meta.env.VITE_API_URL as string | undefined;
const RELAY_KEY = 'auth-relay-until';
// Some networks block the Supabase address. Then sign-in goes through our API (/auth/v1 relay) for a day before
// trying the direct address again. Direct stays the default so Supabase's per-IP limits see each student's own IP.
async function authFetch(input: RequestInfo | URL, init?: RequestInit) {
  if (!relayBase || input instanceof Request) return fetch(input, init);
  const relayed = () => fetch(String(input).replace(url, relayBase), init);
  if (Number(localStorage.getItem(RELAY_KEY)) > Date.now()) return relayed();
  try {
    return await fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(10_000) });
  } catch (error) {
    if (init?.signal?.aborted) throw error; // cancelled by the caller, not a blocked network
    localStorage.setItem(RELAY_KEY, String(Date.now() + 86_400_000));
    return relayed();
  }
}
export const supabase =
  url && key
    ? createClient(url, key, {
        global: { fetch: authFetch },
        auth: {
          storage: sessionStorageAdapter,
          ...(desktop && { flowType: 'pkce' as const, detectSessionInUrl: false }),
        },
      })
    : null;

const RESETTING = 'password-reset';

/** undefined = still loading, null = signed out. */
export function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  const [recovery, setRecovery] = useState(false); // opened from a password-reset email: ask for a new password first
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && sessionStorage.getItem(RESETTING))) setRecovery(true);
      if (event === 'USER_UPDATED' || event === 'SIGNED_OUT') {
        sessionStorage.removeItem(RESETTING);
        setRecovery(false);
      }
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, recovery, email: supabase ? session?.user.email : 'local developer' };
}

export const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

const NONCE_KEY = 'google-nonce';
/** Google gets the SHA-256 of the nonce; Supabase checks the token against the raw value. */
async function hashNonce(nonce: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
type AndroidGoogle = { signIn(clientId: string, nonce: string): void };
const androidGoogle = () => (window as { AndroidGoogle?: AndroidGoogle }).AndroidGoogle;

/** Android app: Android's own Google account picker, inside the app (MainActivity.kt answers via __googleSignIn). */
function nativeGoogle(clientId: string, nonce: string) {
  return new Promise<string>((resolve, reject) => {
    const w = window as { __googleSignIn?: (token: string | null, error: string | null) => void };
    w.__googleSignIn = (token, error) => {
      w.__googleSignIn = undefined;
      if (token) resolve(token);
      else reject(new Error(error || 'Google sign-in was cancelled.'));
    };
    androidGoogle()?.signIn(clientId, nonce);
  });
}

/** Finishes Google sign-in with the ID token the browser page handed back (see desktop-auth.ts and lib/desktop.ts). */
export async function finishGoogleSignIn(token: string) {
  const nonce = localStorage.getItem(NONCE_KEY);
  localStorage.removeItem(NONCE_KEY);
  if (!nonce) throw new Error('Start Google sign-in again from the app.');
  const { error } = await auth().signInWithIdToken({ provider: 'google', token, nonce });
  if (error) throw error;
}

export async function signInWithGoogle() {
  if (!desktop) return supabase?.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } });
  if (googleClientId && androidGoogle()) {
    const nonce = crypto.randomUUID();
    const token = await nativeGoogle(googleClientId, await hashNonce(nonce));
    const { error } = await auth().signInWithIdToken({ provider: 'google', token, nonce });
    if (error) throw error;
    return;
  }
  // Computer: Google refuses sign-in inside app windows, so the browser opens our own page with Google's button. It
  // hands the ID token back through <scheme>://auth (lib/desktop.ts). Without that page: Supabase's redirect.
  let url: string;
  if (googleClientId && import.meta.env.VITE_DESKTOP_AUTH_HANDOFF === '1') {
    const nonce = crypto.randomUUID();
    localStorage.setItem(NONCE_KEY, nonce);
    // The admin edition has its own link (<scheme>-admin://auth), so the token can't land in the student app.
    url = `${SITE_URL}/desktop-auth#nonce=${await hashNonce(nonce)}${ADMIN_EDITION ? '&app=admin' : ''}`;
  } else {
    const { data, error } = await auth().signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${APP_SCHEME}://auth`, skipBrowserRedirect: true },
    });
    if (error) throw error;
    url = data.url;
  }
  const { openUrl } = await import('@tauri-apps/plugin-opener');
  try {
    await openUrl(url);
  } catch (cause) {
    throw new Error(`${APP_NAME} could not open Google sign-in in your browser.`, { cause });
  }
}

type GoogleId = {
  initialize(o: { client_id: string; nonce: string; callback(r: { credential: string }): void }): void;
  renderButton(el: HTMLElement, o: object): void;
};
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}
let gsi: Promise<GoogleId> | undefined;
const loadGsi = () =>
  (gsi ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => (window.google ? resolve(window.google.accounts.id) : reject(new Error('Google sign-in missing')));
    s.onerror = () => reject(new Error('Could not load Google sign-in'));
    document.head.append(s);
  }));

/** Google's own button: its sign-in screen then names this site, not Supabase. The token goes straight to Supabase. */
export async function renderGoogleButton(el: HTMLElement, onError: (message: string) => void) {
  if (!googleClientId) return;
  const id = await loadGsi();
  const nonce = crypto.randomUUID();
  id.initialize({
    client_id: googleClientId,
    nonce: await hashNonce(nonce),
    callback: async ({ credential }) => {
      const { error } = await auth().signInWithIdToken({ provider: 'google', token: credential, nonce });
      if (error) onError(error.message);
    },
  });
  id.renderButton(el, { theme: 'outline', size: 'large', text: 'continue_with', width: el.clientWidth });
}

function auth() {
  if (!supabase) throw new Error('Sign-in is not configured');
  return supabase.auth;
}
// Supabase refuses password sign-in until the address is verified ("Confirm email" is on).
export const signIn = (email: string, password: string) => auth().signInWithPassword({ email, password });
// Sign-up and password reset send a 6-digit code that is typed into the app (the Supabase email templates show
// {{ .Token }}), so no email link has to open a browser or the Supabase address.
export const signUp = (email: string, password: string) => auth().signUp({ email, password });
export const sendReset = (email: string) => auth().resetPasswordForEmail(email);
export type CodeKind = 'signup' | 'recovery';
export const resendCode = (kind: CodeKind, email: string) =>
  kind === 'signup' ? auth().resend({ type: 'signup', email }) : sendReset(email);
export async function verifyCode(kind: CodeKind, email: string, token: string) {
  // Set before verifying: Supabase announces the sign-in before verifyOtp returns. Asks for the new password first.
  if (kind === 'recovery') sessionStorage.setItem(RESETTING, '1');
  const result = await auth().verifyOtp({ email, token, type: kind });
  if (!result.error) return result;
  sessionStorage.removeItem(RESETTING);
  const wrong = /expired|invalid/i.test(result.error.message);
  return {
    error: wrong ? { message: 'That code is wrong or has expired. Use the latest email, or send a new code.' } : result.error,
  };
}
export const setPassword = (password: string) => auth().updateUser({ password });
export const signOut = () => supabase?.auth.signOut({ scope: 'local' });
