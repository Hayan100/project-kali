// The app's public name, site and on-device storage names come from the private build env (.env.production),
// so this source carries no branding. vite.config.ts refuses a production build without them.
const env = import.meta.env;
export const APP_NAME: string = env.VITE_APP_NAME ?? 'App';
export const SITE_URL: string = env.VITE_SITE_URL ?? globalThis.location?.origin ?? '';
export const APP_SCHEME: string = env.VITE_APP_SCHEME ?? 'app';
export const DB_NAME: string = env.VITE_DB_NAME ?? 'app-dev';
export const BANK_FILE_PREFIX: string = env.VITE_BANK_FILE_PREFIX ?? 'app-bank-';
export const DOWNLOAD_PREFIX: string = env.VITE_DOWNLOAD_PREFIX ?? 'App';
