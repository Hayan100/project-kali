import { APP_SCHEME } from './lib/brand';

const params = new URL(location.href).searchParams;
const code = params.get('code');
const failed = params.has('error') || params.has('error_code');
history.replaceState(null, '', location.pathname);
const message = document.getElementById('message') as HTMLElement;
const openApp = document.getElementById('open-app') as HTMLAnchorElement;

if (failed || !code || code.length > 256) {
  message.textContent = 'Return to the desktop app and start Google sign-in again.';
} else {
  const handoff = new URL(`${APP_SCHEME}://auth`);
  handoff.searchParams.set('code', code);
  openApp.href = handoff.href;
  openApp.hidden = false;
}
