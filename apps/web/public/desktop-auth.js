const params = new URL(location.href).searchParams;
const code = params.get('code');
const failed = params.has('error') || params.has('error_code');
history.replaceState(null, '', location.pathname);
const message = document.getElementById('message');
const openApp = document.getElementById('open-app');

if (failed || !code || code.length > 256) {
  message.textContent = 'Return to the desktop app and start Google sign-in again.';
} else {
  const handoff = new URL('aortamed://auth');
  handoff.searchParams.set('code', code);
  openApp.href = handoff.href;
  openApp.hidden = false;
}
