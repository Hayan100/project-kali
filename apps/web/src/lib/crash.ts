import { supabase } from './supabase';

// Sends uncaught errors to the API (POST /crash), where they are grouped and read in Admin → Crashes
// or with `pnpm crashes`. At most 10 a session, each kind once.
const base = import.meta.env.VITE_API_URL as string | undefined;
const sent = new Set<string>();
const version = import.meta.env.VITE_APP_VERSION ?? '';
// Not crashes: pdf.js cancelling a page render while scrolling, network drops (Safari/Chrome/Firefox wording)
// and cross-origin "Script error." that carries no details.
const NOT_CRASHES =
  /RenderingCancelledException|TypeError: (Load failed|Failed to fetch|NetworkError when attempting to fetch resource)|Script error\./;

export function reportCrash(error: unknown, where = location.pathname) {
  if (!base || sent.size >= 10) return;
  const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error));
  const message = `${e.name}: ${e.message}`.slice(0, 500);
  if (sent.has(message) || NOT_CRASHES.test(message)) return;
  sent.add(message);
  void (async () => {
    const token = (await supabase?.auth.getSession())?.data.session?.access_token;
    await fetch(`${base}/crash`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify({
        message,
        stack: (e.stack ?? '').slice(0, 4000),
        where: where.replace(/[0-9a-f-]{36}/g, ':id').slice(0, 200), // drop test ids
        version,
        platform: navigator.userAgent.slice(0, 200),
      }),
    });
  })().catch(() => {});
}

window.addEventListener('error', e => reportCrash(e.error ?? e.message));
window.addEventListener('unhandledrejection', e => reportCrash(e.reason));
