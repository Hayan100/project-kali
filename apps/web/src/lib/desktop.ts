// Runs only inside the desktop app (Tauri).
import { getCurrent, onOpenUrl } from '@tauri-apps/plugin-deep-link';
import { APP_SCHEME } from './brand';
import { finishGoogleSignIn, supabase } from './supabase';

/** Google sign-in finishes in the browser, which opens <scheme>://auth?id_token=… (or ?code=…) back into the app. */
function finishSignIn(urls: string[] | null) {
  for (const link of urls ?? []) {
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      continue;
    }
    if (url.protocol !== `${APP_SCHEME}:` || url.hostname !== 'auth') continue;
    const token = url.searchParams.get('id_token');
    const code = url.searchParams.get('code');
    if (token) finishGoogleSignIn(token).catch(e => alert(`Sign-in failed: ${e instanceof Error ? e.message : e}`));
    else if (code)
      supabase?.auth
        .exchangeCodeForSession(code)
        .then(({ error }) => {
          if (error) alert(`Sign-in failed: ${error.message}`);
        })
        .catch(() => alert('Sign-in failed. Please try again.'));
    else if (url.searchParams.has('error')) alert('Google sign-in was cancelled or could not be completed.');
  }
}
getCurrent().then(finishSignIn);
onOpenUrl(finishSignIn);
