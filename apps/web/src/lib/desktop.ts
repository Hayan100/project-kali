// Runs only inside the desktop app (Tauri).
import { getCurrent, onOpenUrl } from '@tauri-apps/plugin-deep-link';
import { relaunch } from '@tauri-apps/plugin-process';
import { check } from '@tauri-apps/plugin-updater';
import { supabase } from './supabase';

/** Google sign-in finishes in the browser, which opens aortamed://auth?code=… back into the app. */
function finishSignIn(urls: string[] | null) {
  for (const link of urls ?? []) {
    const code = new URL(link).searchParams.get('code');
    if (code) supabase?.auth.exchangeCodeForSession(code).catch(e => alert(`Sign-in failed: ${e.message ?? e}`));
  }
}
getCurrent().then(finishSignIn);
onOpenUrl(finishSignIn);

// Windows and Mac update themselves; Linux packages (.deb/.rpm) can't, so check() finds nothing there.
check()
  .then(async update => {
    if (!update) return;
    await update.downloadAndInstall();
    if (confirm(`Aorta Med ${update.version} is installed. Restart now?`)) await relaunch();
  })
  .catch(() => {}); // offline or no update server: try again next launch
