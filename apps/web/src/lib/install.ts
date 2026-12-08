import { useSyncExternalStore } from 'react';

// Chrome and Edge fire this once the page can be installed; keep it for the Install button.
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
let prompt: InstallEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  prompt = e as InstallEvent;
  emit();
});
addEventListener('appinstalled', () => {
  installed = true;
  prompt = null;
  emit();
});

let snap = { canPrompt: false, installed: false };
const read = () => {
  if (snap.canPrompt !== !!prompt || snap.installed !== installed) snap = { canPrompt: !!prompt, installed };
  return snap;
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useInstall = () => useSyncExternalStore(subscribe, read);

/** Shows the browser's own install dialog. Returns false when the browser offers none. */
export async function install() {
  if (!prompt) return false;
  await prompt.prompt();
  await prompt.userChoice;
  prompt = null;
  emit();
  return true;
}
