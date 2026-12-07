import { MonitorSmartphone } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { Outlet } from 'react-router';
import { Button } from '@/components/ui/button';
import { startCheckins, useAccount } from '@/lib/account';

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

/** Behind sign-in, when there is a server: one active device, a device limit and the bot check. */
export function AccountGate() {
  const { status, message, devices, needsHuman, checkin, removeDevice } = useAccount();
  useEffect(startCheckins, []);

  if (status === 'loading') return null;
  if (status === 'error')
    return (
      <Screen title="Can't reach the server">
        <p>{message}</p>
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
      <Screen title="Your account is open on another device">
        <p>One device can study at a time. Continuing here signs the other device out of its session.</p>
        <Button onClick={() => checkin({ claim: true })}>Use this device</Button>
      </Screen>
    );
  if (status === 'device-limit')
    return (
      <Screen title="Too many devices">
        <p>
          Your account can be used on {devices.length} devices. Remove one to use this one. Devices unused for 30 days are removed
          automatically.
        </p>
        <ul className="divide-y rounded border text-left">
          {devices.map(d => (
            <li key={d.id} className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span>
                {d.label}
                <span className="block text-xs text-muted-foreground">Last used {new Date(d.lastSeen).toLocaleString()}</span>
              </span>
              <Button variant="outline" size="sm" onClick={() => removeDevice(d.id).then(() => checkin({ claim: true }))}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      </Screen>
    );
  return (
    <>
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
