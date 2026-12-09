import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './lib/install';
import './lib/crash';

const desktop = '__TAURI_INTERNALS__' in window;
// The Android app gets a little extra room under its status bar (see index.css).
if (desktop && /Android/i.test(navigator.userAgent)) document.documentElement.classList.add('android-app');
if (desktop) import('./lib/desktop');
else if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');

// The full app runs only inside the native app (desktop or Android). A browser tab shows the download site;
// email links (confirm, password reset) open a small page that finishes them and points to the app.
const authLink = /access_token|[?&]code=|error_description|type=recovery/.test(location.href);
const dev = import.meta.env.DEV && !location.search.includes('landing');

const root = createRoot(document.getElementById('root') as HTMLElement);
// index.html already showed an "update your device" message on engines too old for the app.
if ('__oldBrowser' in window) {
} else if (desktop || dev) {
  document.documentElement.classList.add('native-app');
  const [{ RouterProvider }, { router }, { initAppTheme }] = await Promise.all([
    import('react-router/dom'),
    import('./app/router'),
    import('./lib/app-theme'),
  ]);
  initAppTheme();
  root.render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
} else if (authLink) {
  const { BrowserAuthPage } = await import('./features/auth/browser-auth');
  root.render(
    <StrictMode>
      <BrowserAuthPage />
    </StrictMode>,
  );
} else {
  const { LandingPage } = await import('./features/landing/landing-page');
  root.render(
    <StrictMode>
      <LandingPage />
    </StrictMode>,
  );
}
