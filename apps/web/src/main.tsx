import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './lib/install';

const desktop = '__TAURI_INTERNALS__' in window;
// The Android app gets a little extra room under its status bar (see index.css).
if (desktop && /Android/i.test(navigator.userAgent)) document.documentElement.classList.add('android-app');
if (desktop) import('./lib/desktop');
else if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');

// The full app runs only as the installed app; a browser tab shows the landing page.
// Sign-in links (email confirm, password reset, Google) still open the app so they can finish.
// Installed windows report standalone, minimal-ui or window-controls-overlay depending on the browser and how the app
// was installed; the manifest's start_url also adds ?source=app, remembered for the window's later pages.
if (new URLSearchParams(location.search).get('source') === 'app') sessionStorage.setItem('app', '1');
const APP_MODES = ['standalone', 'minimal-ui', 'window-controls-overlay'].map(m => matchMedia(`(display-mode: ${m})`));
const installed = desktop || APP_MODES.some(m => m.matches) || sessionStorage.getItem('app') === '1';
// Installing from the address bar moves this very tab into the app window: switch to the app when that happens.
if (!installed) for (const m of APP_MODES) m.addEventListener('change', e => e.matches && location.replace('/?source=app'));
const authLink = /access_token|[?&]code=|error_description/.test(location.href);
const dev = import.meta.env.DEV && !location.search.includes('landing');

const root = createRoot(document.getElementById('root') as HTMLElement);
if (installed || authLink || dev) {
  document.documentElement.classList.add('aorta-app');
  const [{ RouterProvider }, { router }] = await Promise.all([import('react-router/dom'), import('./app/router')]);
  root.render(
    <StrictMode>
      <RouterProvider router={router} />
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
