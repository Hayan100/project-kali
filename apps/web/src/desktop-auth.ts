import { APP_SCHEME } from './lib/brand';

// The computer app opens this page in the student's browser for Google sign-in (Google refuses sign-in inside app
// windows). Google's own button runs here, then the signed Google ID token goes back to the app through
// <scheme>://auth. The app holds the raw nonce, so a token caught on the way is useless to anyone else.
const params = new URL(location.href).searchParams;
const hash = new URLSearchParams(location.hash.slice(1));
const nonce = hash.get('nonce');
// Only these two links: the student app and the admin edition (scripts/apply-brand.mjs).
const scheme = hash.get('app') === 'admin' ? `${APP_SCHEME}-admin` : APP_SCHEME;
const code = params.get('code'); // app 0.3.3 and older: Supabase's redirect brings a one-time code
const failed = params.has('error') || params.has('error_code');
history.replaceState(null, '', location.pathname);
const message = document.getElementById('message') as HTMLElement;
const openApp = document.getElementById('open-app') as HTMLAnchorElement;
const button = document.getElementById('google') as HTMLElement;
const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

function handOff(key: 'code' | 'id_token', value: string) {
  const link = new URL(`${scheme}://auth`);
  link.searchParams.set(key, value);
  openApp.href = link.href;
  openApp.hidden = false;
  button.hidden = true;
  message.textContent = 'Signed in. Returning you to the app. You can close this tab.';
  location.href = link.href;
}

type GoogleId = {
  initialize(o: { client_id: string; nonce: string; callback(r: { credential: string }): void }): void;
  renderButton(el: HTMLElement, o: object): void;
};

if (nonce && /^[0-9a-f]{64}$/.test(nonce) && clientId) {
  message.textContent = 'Continue with Google to sign in to the app.';
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.onload = () => {
    const id = (window as { google?: { accounts: { id: GoogleId } } }).google?.accounts.id;
    if (!id) {
      message.textContent = 'Google sign-in did not load. Reload this page.';
      return;
    }
    id.initialize({ client_id: clientId, nonce, callback: ({ credential }) => handOff('id_token', credential) });
    id.renderButton(button, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: 280 });
  };
  script.onerror = () => {
    message.textContent = 'Google sign-in could not load. Check your connection and reload.';
  };
  document.head.append(script);
} else if (!failed && code && code.length <= 256) handOff('code', code);
else message.textContent = 'Return to the app and start Google sign-in again.';
