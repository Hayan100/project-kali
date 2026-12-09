import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import app from '../desktop/package.json' with { type: 'json' };
import { isReleaseApi, usesContentCdn } from './content-origin';

// Branding and on-device storage names live only in the private env file. A build without them would ship a
// nameless app that opens a fresh, empty database, so refuse it.
const BRAND = [
  'VITE_APP_NAME',
  'VITE_SITE_URL',
  'VITE_APP_SCHEME',
  'VITE_DB_NAME',
  'VITE_BANK_FILE_PREFIX',
  'VITE_DOWNLOAD_PREFIX',
];

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const env = loadEnv(mode, process.cwd());
    const missing = BRAND.filter(k => !env[k]);
    if (missing.length) throw new Error(`Missing ${missing.join(', ')} in apps/web/.env.production`);
    if (!isReleaseApi(env.VITE_API_URL))
      throw new Error('Set VITE_API_URL to the custom HTTPS API origin before building a release.');
    if (!usesContentCdn(env.VITE_API_URL, env.VITE_CONTENT_URL))
      throw new Error('Set VITE_API_URL and a separate HTTPS R2 origin in VITE_CONTENT_URL in the release environment.');
  }
  return {
    plugins: [react(), tailwindcss()],
    define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(app.version) },
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    build: { rollupOptions: { input: { main: 'index.html', 'desktop-auth': 'desktop-auth.html' } } },
    // Dev sample banks are read from the repo's content/ folder (see src/lib/content.ts).
    server: { fs: { allow: ['../..'] } },
  };
});
