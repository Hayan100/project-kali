import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { DEVICE_NOTICE } from '@/lib/account';
import { APP_NAME } from '@/lib/brand';
import {
  desktop,
  googleClientId,
  renderGoogleButton,
  sendReset,
  setPassword,
  signIn,
  signInWithGoogle,
  signUp,
} from '@/lib/supabase';

type Mode = 'signin' | 'signup' | 'reset';
const MIN_PASSWORD = 8;
const link = 'font-semibold text-primary hover:underline';
const TEXT: Record<Mode, { title: string; sub: string; cta: string }> = {
  signin: { title: 'Welcome back', sub: "Don't have an account?", cta: 'Sign in' },
  signup: { title: 'Create your account', sub: 'Already have an account?', cta: 'Create account' },
  reset: { title: 'Reset your password', sub: 'Remembered it?', cta: 'Send reset link' },
};

const POINTS = [
  ['Exam-style tests', 'Tutor or timed blocks with full explanations.'],
  ['Know your weak spots', 'Performance by subject, system and topic.'],
  ['A plan that adapts', 'Daily targets and NBME exams scheduled for you.'],
];

export function Shell({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh grid-cols-1 bg-white lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* Brand panel: wide screens only. */}
      <section className="relative hidden overflow-hidden bg-[#141519] p-12 text-white lg:flex lg:flex-col">
        <div aria-hidden className="absolute -top-32 -left-24 size-[34rem] rounded-full bg-primary/25 blur-[120px]" />
        <div aria-hidden className="absolute -right-40 -bottom-40 size-[30rem] rounded-full bg-[#7a5af5]/15 blur-[120px]" />
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.07)_1px,transparent_1px)] bg-[length:24px_24px] [mask-image:linear-gradient(to_bottom,black,transparent)]"
        />
        <img src="/logo-dark.webp" alt={APP_NAME} width={1047} height={454} className="relative h-14 w-auto self-start" />
        <div className="relative my-auto max-w-md">
          <p className="text-sm font-semibold tracking-[0.2em] text-[#ff8a93] uppercase">Free USMLE preparation</p>
          <h2 className="mt-4 text-4xl leading-tight font-bold tracking-tight">
            Study with focus.
            <br />
            Walk in ready.
          </h2>
          <ul className="mt-10 space-y-6">
            {POINTS.map(([head, text]) => (
              <li key={head} className="flex gap-4">
                <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-white/10 ring-1 ring-white/15">
                  <span className="size-2 rounded-full bg-[#ff5a63]" />
                </span>
                <span>
                  <span className="block font-semibold">{head}</span>
                  <span className="text-sm text-white/60">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/40">Step 1 · Step 2 CK · Step 3</p>
      </section>

      <section className="relative grid min-w-0 place-items-center overflow-hidden bg-[radial-gradient(ellipse_at_top,#fdeef0,transparent_60%)] px-4 py-10 lg:bg-none">
        <div className="relative w-full max-w-md">
          <img src="/logo.webp" alt={APP_NAME} width={1047} height={454} className="mx-auto mb-8 h-16 w-auto lg:hidden" />
          <div className="rounded-3xl border border-black/5 bg-white p-7 shadow-[0_24px_60px_-24px_rgba(20,21,25,0.25)] sm:p-10 lg:border-0 lg:shadow-none">
            <h1 className="text-3xl font-bold tracking-tight text-[#141519]">{title}</h1>
            {sub && <p className="mt-2 text-sm text-muted-foreground">{sub}</p>}
            <div className="mt-8 space-y-5">{children}</div>
          </div>
          <p className="mt-6 text-center text-xs text-muted-foreground">
            Your progress syncs across your devices ·{' '}
            <a href="/privacy.html" className="hover:underline">
              Privacy
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}

const GoogleMark = () => (
  <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
    <path
      fill="#FFC107"
      d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
    />
    <path
      fill="#FF3D00"
      d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
    />
    <path
      fill="#4CAF50"
      d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
    />
    <path
      fill="#1976D2"
      d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
    />
  </svg>
);

function Field({
  label,
  icon: Icon,
  aside,
  ...input
}: { label: string; icon: typeof Mail; aside?: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  const secret = input.type === 'password';
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between text-sm font-semibold">
        {label}
        {aside}
      </span>
      <span className="flex h-12 items-center gap-2.5 rounded-xl border bg-[#f8f9fb] px-3.5 transition-colors focus-within:bg-white focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <input
          {...input}
          type={secret && show ? 'text' : input.type}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
        {secret && (
          <button
            type="button"
            aria-label={show ? 'Hide password' : 'Show password'}
            onClick={() => setShow(!show)}
            className="text-muted-foreground hover:text-foreground"
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        )}
      </span>
    </label>
  );
}

const Alert = ({ text }: { text: string }) =>
  text ? (
    <p role="alert" className="text-sm text-destructive">
      {text}
    </p>
  ) : null;

const Submit = ({ busy, children }: { busy: boolean; children: ReactNode }) => (
  <Button
    type="submit"
    className="h-12 w-full rounded-xl bg-gradient-to-b from-[#ef525a] to-[#d8343d] text-base font-semibold shadow-lg shadow-primary/25 hover:brightness-105"
    disabled={busy}
  >
    {children}
  </Button>
);

function GoogleButton() {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    renderGoogleButton(el, setError).catch(() => setFallback(true));
    // Google draws nothing for an origin it doesn't know (e.g. the pages.dev address): use the redirect button then.
    const check = setTimeout(() => !el.querySelector('iframe') && setFallback(true), 3000);
    return () => clearTimeout(check);
  }, []);
  if (!googleClientId || desktop || fallback)
    return (
      <>
        <Button
          className="h-12 w-full gap-3 rounded-xl text-base font-semibold"
          variant="outline"
          onClick={() => signInWithGoogle().catch(e => setError(String(e.message ?? e)))}
        >
          <GoogleMark /> Continue with Google
        </Button>
        <Alert text={error} />
      </>
    );
  return (
    <>
      <div ref={ref} className="flex min-h-11 justify-center" />
      <Alert text={error} />
    </>
  );
}

/** Runs a Supabase call and turns its error into a message. */
function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(call: () => Promise<{ error: { message: string } | null }>) {
    setBusy(true);
    setError('');
    const { error } = await call();
    setBusy(false);
    if (error) setError(error.message);
    return !error;
  }
  return { busy, error, run };
}

export function LoginPage() {
  const [deviceNotice] = useState(() => sessionStorage.getItem(DEVICE_NOTICE));
  useEffect(() => {
    sessionStorage.removeItem(DEVICE_NOTICE);
  }, []);
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPw] = useState('');
  const [sent, setSent] = useState('');
  const { busy, error, run } = useSubmit();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (mode === 'signin') await run(() => signIn(email, password));
    else if (mode === 'signup' && (await run(() => signUp(email, password))))
      setSent(`We sent a link to ${email}. Open it to verify your email, then sign in.`);
    else if (mode === 'reset' && (await run(() => sendReset(email))))
      setSent(`If ${email} has an account, we sent a link to reset the password.`);
  }

  const go = (m: Mode) => () => {
    setMode(m);
    setSent('');
  };

  if (sent)
    return (
      <Shell title="Check your email">
        <p className="text-sm">{sent}</p>
        <Button variant="outline" className="h-12 w-full rounded-lg" onClick={go('signin')}>
          Back to sign in
        </Button>
      </Shell>
    );

  const t = TEXT[mode];
  return (
    <Shell
      title={t.title}
      sub={
        <>
          {deviceNotice && (
            <p role="status" className="rounded-md border bg-muted p-3 text-sm">
              {deviceNotice}
            </p>
          )}
          {t.sub}{' '}
          <button type="button" className={link} onClick={go(mode === 'signin' ? 'signup' : 'signin')}>
            {mode === 'signin' ? 'Create one' : 'Sign in'}
          </button>
        </>
      }
    >
      {mode !== 'reset' && (
        <>
          <GoogleButton />
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}
      <form onSubmit={submit} className="space-y-5">
        <Field
          label="Email address"
          icon={Mail}
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={e => setEmail(e.target.value)}
        />
        {mode !== 'reset' && (
          <Field
            label="Password"
            icon={Lock}
            type="password"
            required
            minLength={MIN_PASSWORD}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            placeholder={mode === 'signup' ? `At least ${MIN_PASSWORD} characters` : '••••••••'}
            value={password}
            onChange={e => setPw(e.target.value)}
            aside={
              mode === 'signin' && (
                <button type="button" className={`text-sm ${link}`} onClick={go('reset')}>
                  Forgot password?
                </button>
              )
            }
          />
        )}
        <Alert text={error} />
        <Submit busy={busy}>{t.cta}</Submit>
      </form>
    </Shell>
  );
}

/** Shown after opening a password-reset link. */
export function NewPasswordPage() {
  const [password, setPw] = useState('');
  const { busy, error, run } = useSubmit();
  return (
    <Shell title="Set a new password">
      <form
        onSubmit={e => {
          e.preventDefault();
          run(() => setPassword(password));
        }}
        className="space-y-5"
      >
        <Field
          label="New password"
          icon={Lock}
          type="password"
          required
          minLength={MIN_PASSWORD}
          autoComplete="new-password"
          placeholder={`At least ${MIN_PASSWORD} characters`}
          value={password}
          onChange={e => setPw(e.target.value)}
        />
        <Alert text={error} />
        <Submit busy={busy}>Set new password</Submit>
      </form>
    </Shell>
  );
}
