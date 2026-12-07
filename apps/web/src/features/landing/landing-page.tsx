import { Check, Download } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { install, useInstall } from '@/lib/install';

type Platform = 'windows' | 'mac' | 'linux' | 'android' | 'ios';
const ua = navigator.userAgent;
const platform: Platform = /iPhone|iPad/.test(ua)
  ? 'ios'
  : /Android/.test(ua)
    ? 'android'
    : /Mac OS X/.test(ua)
      ? 'mac'
      : /Windows/.test(ua)
        ? 'windows'
        : 'linux';

const DESKTOP = {
  windows: { label: 'Windows', file: 'AortaMed-Setup.exe' },
  mac: { label: 'Mac', file: 'AortaMed.dmg' },
  linux: { label: 'Linux (.deb)', file: 'AortaMed.deb' },
} as const;

const SIGN_IN = 'Sign in with Google or your email and start studying.';
const STEPS: Record<Platform, string[]> = {
  windows: [
    'Click Download for Windows, then open AortaMed-Setup.exe.',
    'If Windows says "Windows protected your PC", click More info → Run anyway. Aorta Med is free and not yet signed by Microsoft.',
    'Aorta Med installs and opens. Next time, open it from the Start menu.',
    SIGN_IN,
  ],
  mac: [
    'Click Download for Mac, then open AortaMed.dmg.',
    'Drag Aorta Med into the Applications folder.',
    'Open Aorta Med. If macOS says it cannot check the app, open System Settings → Privacy & Security and click Open Anyway.',
    SIGN_IN,
  ],
  linux: [
    'Click Download for Linux (.deb) for Ubuntu, Debian or Mint. On Fedora, download the .rpm below.',
    'Double-click the file to install it, or run: sudo apt install ./AortaMed.deb',
    'Open Aorta Med from your app launcher.',
    SIGN_IN,
  ],
  android: [
    'Open aortamed.pk in Google Chrome.',
    'Tap Install app above, or open the menu ⋮ and choose Add to Home screen → Install.',
    'Open Aorta Med from your Home screen.',
    SIGN_IN,
  ],
  ios: [
    'Open aortamed.pk in Safari.',
    'Tap the Share button, then Add to Home Screen.',
    'Open Aorta Med from your Home Screen.',
    SIGN_IN,
  ],
};

export function LandingPage() {
  const { canPrompt, installed } = useInstall();
  const [noPrompt, setNoPrompt] = useState(false);
  const desktop = platform === 'windows' || platform === 'mac' || platform === 'linux';

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center px-6 py-16 text-center">
        <img src="/logo.webp" alt="Aorta Med" width={1047} height={454} className="h-20 w-auto" />
        <h1 className="mt-8 font-bold text-3xl">Download Aorta Med</h1>
        <p className="mt-2 text-muted-foreground">Free USMLE question bank for Windows, Mac and Linux.</p>

        <div className="mt-8">
          {desktop ? (
            <Button size="lg" className="h-14 gap-2 px-8 text-lg" asChild>
              <a href={`/downloads/${DESKTOP[platform].file}`} download>
                <Download className="size-6" /> Download for {DESKTOP[platform].label}
              </a>
            </Button>
          ) : installed ? (
            <p className="flex items-center gap-2 font-semibold">
              <Check className="size-5 text-success" /> Installed. Open Aorta Med from your Home screen.
            </p>
          ) : (
            platform === 'android' && (
              <Button size="lg" className="h-14 gap-2 px-8 text-lg" onClick={async () => setNoPrompt(!(await install()))}>
                <Download className="size-6" /> Install app
              </Button>
            )
          )}
          {noPrompt && !canPrompt && (
            <p role="alert" className="mt-3 text-sm">
              Chrome didn't open the install window. Use step 2 below.
            </p>
          )}
          <p className="mt-4 text-muted-foreground text-sm">
            Other systems:{' '}
            {[...Object.values(DESKTOP), { label: 'Linux (.rpm)', file: 'AortaMed.rpm' }]
              .filter(d => !desktop || d !== DESKTOP[platform])
              .map((d, i) => (
                <span key={d.file}>
                  {i > 0 && ' · '}
                  <a href={`/downloads/${d.file}`} download className="underline hover:text-foreground">
                    {d.label}
                  </a>
                </span>
              ))}
          </p>
        </div>

        <ol className="mt-12 w-full space-y-3 text-left">
          {STEPS[platform].map((s, i) => (
            <li key={s} className="flex gap-4 rounded-lg border bg-card p-4">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-sm text-white">
                {i + 1}
              </span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </main>
      <footer className="py-6 text-center text-muted-foreground text-sm">
        <a href="/privacy.html" className="hover:underline">
          Privacy
        </a>
      </footer>
    </div>
  );
}
