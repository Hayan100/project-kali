import { createClient, type Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { APP_NAME, APP_SCHEME, SITE_URL } from './brand';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// shortcut: without Supabase settings the app runs signed-in as a local developer; set both env vars before deploying.
// The desktop app gets Google's answer through the app's own link scheme, so it uses the code (PKCE) flow, not the URL hash.
export const desktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
export const supabase =
  url && key ? createClient(url, key, desktop ? { auth: { flowType: 'pkce', detectSessionInUrl: false } } : undefined) : null;
// Email links can't open the desktop app's own pages, so they go to the website.
const site = desktop ? SITE_URL : globalThis.location?.origin;

/** undefined = still loading, null = signed out. */
export function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  const [recovery, setRecovery] = useState(false); // opened from a password-reset email: ask for a new password first
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'USER_UPDATED' || event === 'SIGNED_OUT') setRecovery(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, recovery, email: supabase ? session?.user.email : 'local developer' };
}

export const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

/** Fallback without VITE_GOOGLE_CLIENT_ID: Supabase's redirect, where Google names Supabase's address. */
export async function signInWithGoogle() {
  if (!desktop) return supabase?.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } });
  // Desktop: sign in in the user's browser, which hands the code back through <scheme>://auth (see lib/desktop.ts).
  // Enable the branded return page after adding its exact URL to the Supabase redirect allowlist.
  const redirectTo = import.meta.env.VITE_DESKTOP_AUTH_HANDOFF === '1' ? `${SITE_URL}/desktop-auth` : `${APP_SCHEME}://auth`;
  const { data, error } = await auth().signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;
  const { openUrl } = await import('@tauri-apps/plugin-opener');
  try {
    await openUrl(data.url);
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
  const nonce = crypto.randomUUID(); // Google gets its hash; Supabase checks the token against the raw value
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
  id.initialize({
    client_id: googleClientId,
    nonce: [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join(''),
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
export const signUp = (email: string, password: string) => auth().signUp({ email, password, options: { emailRedirectTo: site } });
export const sendReset = (email: string) => auth().resetPasswordForEmail(email, { redirectTo: site });
export const setPassword = (password: string) => auth().updateUser({ password });
export const signOut = () => supabase?.auth.signOut({ scope: 'local' });
