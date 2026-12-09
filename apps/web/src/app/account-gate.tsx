import { MonitorSmartphone } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { Outlet } from 'react-router';
import { AnnouncementBanner } from '@/components/announcement-banner';
import { Button } from '@/components/ui/button';
import { UpdateBanner } from '@/components/update-banner';
import { profileOf } from '@/features/setup/profile';
import { SetupPage } from '@/features/setup/setup-page';
import { startCheckins, useAccount } from '@/lib/account';
import { signOut, supabase, useSession } from '@/lib/supabase';

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

/** Behind sign-in, when there is a server: one active sign-in and the bot check. */
export function AccountGate() {
  const { status, message, needsHuman, checkin } = useAccount();
  const { session } = useSession();
  useEffect(startCheckins, []);

  if (status === 'loading') return null;
  if (status === 'error')
    return (
      <Screen title="Can't reach the server">
        <p>{message}</p>
        <p className="text-sm text-muted-foreground">
          Check your internet connection. The app keeps trying by itself and continues as soon as it connects.
        </p>
        <Button onClick={() => checkin()}>Try again</Button>
      </Screen>
    );
  if (status === 'banned')
    return (
      <Screen title="Account suspended">
        <p>This account was suspended after unusual activity. If you think this is a mistake, contact support.</p>
      </Screen>
    );
  if (status === 'elsewhere')
    return (
      <Screen title="Sign in to continue">
        <p>A newer sign-in has replaced this session.</p>
        <Button onClick={() => void signOut()}>Return to sign-in</Button>
      </Screen>
    );
  // First sign-in: "Let's set up your account" before anything else.
  if (supabase && session && !profileOf(session)) return <SetupPage />;
  return (
    <>
      <UpdateBanner />
      <div className="fixed inset-x-0 top-0 z-50">
        <AnnouncementBanner />
      </div>
      {needsHuman && SITE_KEY && <Turnstile siteKey={SITE_KEY} onToken={t => checkin({ turnstile: t })} />}
      <Outlet />
    </>
  );
}

const Screen = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="grid min-h-dvh place-items-center bg-muted p-6">
    <div className="w-full max-w-md space-y-4 rounded-xl border bg-card p-6 text-center">
      <MonitorSmartphone className="mx-auto size-10 text-muted-foreground" />
      <h1 className="text-xl font-semibold">{title}</h1>
      {children}
    </div>
  </div>
);

type TurnstileApi = { render(el: HTMLElement, opts: object): string; remove(id: string): void };
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}
let script: Promise<TurnstileApi> | undefined;
const loadTurnstile = () =>
  (script ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile missing')));
    s.onerror = reject;
    document.head.append(s);
  }));

/** Cloudflare's bot check. Invisible unless Cloudflare needs the student to click. */
function Turnstile({ siteKey, onToken }: { siteKey: string; onToken(token: string): void }) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(onToken);
  latest.current = onToken;
  useEffect(() => {
    let id: string | undefined;
    loadTurnstile().then(t => {
      if (box.current)
        id = t.render(box.current, {
          sitekey: siteKey,
          callback: (tok: string) => latest.current(tok),
          appearance: 'interaction-only',
        });
    });
    return () => {
      if (id) window.turnstile?.remove(id);
    };
  }, [siteKey]);
  return <div ref={box} className="fixed right-4 bottom-4 z-50" />;
}
