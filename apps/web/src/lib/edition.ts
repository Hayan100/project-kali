/**
 * The admin edition (VITE_ADMIN=1, and every dev server) carries the admin portal. Student builds leave it out
 * entirely; the API checks admin rights on every call either way.
 */
declare const __ADMIN__: boolean; // set in vite.config.ts
export const ADMIN_EDITION = __ADMIN__;
