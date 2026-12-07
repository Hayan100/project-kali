import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { DEVICE_NOTICE } from '@/lib/account';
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

function Shell({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[radial-gradient(ellipse_at_top_left,#fde8ea,transparent_55%),radial-gradient(#dbe2ea_1px,transparent_1px)] bg-white bg-[length:auto,22px_22px] px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 -right-40 size-[28rem] rounded-full border-[56px] border-primary/5"
      />
      <div className="relative w-full max-w-md">
        <img src="/logo.webp" alt="Aorta Med" width={1047} height={454} className="mx-auto mb-6 h-16 w-auto" />
        <div className="rounded-2xl border bg-card p-8 shadow-xl shadow-black/5 sm:p-10">
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          {sub && <p className="mt-2 text-sm text-muted-foreground">{sub}</p>}
          <div className="mt-7 space-y-5">{children}</div>
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Free question banks for Step 1, Step 2 CK and Step 3 ·{' '}
          <a href="/privacy.html" className="hover:underline">
            Privacy
          </a>
        </p>
      </div>
    </main>
  );
}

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
      <span className="flex h-12 items-center gap-2.5 rounded-lg border bg-background/40 px-3.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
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
  <Button type="submit" className="h-12 w-full rounded-lg text-base font-semibold" disabled={busy}>
    {children}
  </Button>
);

function GoogleButton() {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (ref.current) renderGoogleButton(ref.current, setError).catch(e => setError(String(e.message ?? e)));
  }, []);
  if (!googleClientId || desktop)
    return (
      <>
        <Button
          className="h-12 w-full rounded-lg text-base"
          variant="outline"
          onClick={() => signInWithGoogle().catch(e => setError(String(e.message ?? e)))}
        >
          Continue with Google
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
