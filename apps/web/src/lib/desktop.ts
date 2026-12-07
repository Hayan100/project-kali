// Runs only inside the desktop app (Tauri).
import { getCurrent, onOpenUrl } from '@tauri-apps/plugin-deep-link';
import { relaunch } from '@tauri-apps/plugin-process';
import { check } from '@tauri-apps/plugin-updater';
import { supabase } from './supabase';

/** Google sign-in finishes in the browser, which opens aortamed://auth?code=… back into the app. */
function finishSignIn(urls: string[] | null) {
  for (const link of urls ?? []) {
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      continue;
    }
    if (url.protocol !== 'aortamed:' || url.hostname !== 'auth') continue;
    const code = url.searchParams.get('code');
    if (code)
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

// Windows and Mac update themselves; Linux packages (.deb/.rpm) can't, so check() finds nothing there.
if (!/Android|iPhone|iPad/i.test(navigator.userAgent))
  check()
    .then(async update => {
      if (!update) return;
      await update.downloadAndInstall();
      if (confirm(`Aorta Med ${update.version} is installed. Restart now?`)) await relaunch();
    })
    .catch(() => {}); // offline or no update server: try again next launch
