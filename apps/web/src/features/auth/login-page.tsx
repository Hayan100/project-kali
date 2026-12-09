import { ChevronDown, Eye, EyeOff, KeyRound, Lock, Mail } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { AppLogo } from '@/components/app-logo';
import { ThemeSelect } from '@/components/theme-select';
import { Button } from '@/components/ui/button';
import { type CodeKind, resendCode, sendReset, setPassword, signIn, signInWithGoogle, signUp, verifyCode } from '@/lib/supabase';

type Mode = 'signin' | 'signup' | 'reset';
const MIN_PASSWORD = 8;
const link = 'font-semibold text-primary hover:underline';
const TEXT: Record<Mode, { title: string; sub: string; google: string; cta: string; switch: string; to: string }> = {
  signin: {
    title: 'Welcome back',
    sub: 'Sign in to continue to your QBanks.',
    google: 'Continue with Google',
    cta: 'Sign in',
    switch: 'New here?',
    to: 'Create a free account',
  },
  signup: {
    title: 'Create your free account',
    sub: 'Start studying in under a minute.',
    google: 'Sign up with Google',
    cta: 'Create account',
    switch: 'Already have an account?',
    to: 'Sign in',
  },
  reset: {
    title: 'Reset your password',
    sub: "Enter your email and we'll send you a 6-digit code.",
    google: '',
    cta: 'Send code',
    switch: 'Remembered it?',
    to: 'Back to sign in',
  },
};

// Light art panel beside the sign-in form, with a few rotating lines built on the aorta idea.
const INK = '#0d1b3e';
const RED = '#e5484d';
const line = { fill: 'none', stroke: INK, strokeWidth: 4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const Frame = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 360 300" className="h-auto w-full max-w-[380px]" aria-hidden="true">
    <circle cx="180" cy="160" r="128" fill="#fff" opacity="0.75" />
    {children}
  </svg>
);

/** Heart with the aortic arch and a heartbeat. */
const HeartArt = () => (
  <Frame>
    <path d="M150 108 C150 40 250 30 262 96 L262 230" fill="none" stroke={RED} strokeWidth="14" strokeLinecap="round" />
    <path d="M182 62 L176 26 M206 54 L206 18 M230 58 L240 24" stroke={RED} strokeWidth="8" strokeLinecap="round" />
    <path
      d="M180 262 C120 222 78 186 78 140 C78 108 102 88 128 88 C150 88 168 100 180 120 C192 100 210 88 232 88 C258 88 282 108 282 140 C282 186 240 222 180 262 Z"
      {...line}
      fill="#ffe8ea"
    />
    <path d="M40 176 H120 L134 150 L150 206 L166 132 L180 176 H320" {...line} />
    <circle cx="306" cy="70" r="6" fill={RED} opacity="0.5" />
    <circle cx="54" cy="236" r="9" fill={RED} opacity="0.25" />
  </Frame>
);

/** Steps climbing to a flag: progress, one block at a time. */
const ClimbArt = () => (
  <Frame>
    <path d="M60 250 H120 V210 H170 V170 H220 V130 H270 V90" {...line} />
    <path d="M60 250 H300" {...line} stroke="#c4cad4" />
    <path d="M270 90 V40" {...line} />
    <path d="M270 42 L310 54 L270 66 Z" fill={RED} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
    {[
      [92, 236],
      [146, 196],
      [196, 156],
      [246, 116],
    ].map(([x, y], i) => (
      <g key={x} transform={`translate(${x} ${y})`}>
        <circle r="13" fill={i < 3 ? '#5cb85c' : '#fff'} stroke={INK} strokeWidth="3" />
        {i < 3 && <path d="M-5 0 L-1 4 L6 -4" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />}
      </g>
    ))}
    <circle cx="80" cy="90" r="22" fill="#ffe8ea" />
    <path d="M70 90 h20 M80 80 v20" stroke={RED} strokeWidth="4" strokeLinecap="round" />
  </Frame>
);

/** An open book with a lightbulb: learning from every explanation. */
const BookArt = () => (
  <Frame>
    <path d="M180 120 C150 100 110 100 72 110 V236 C110 226 150 226 180 246 Z" {...line} fill="#fff" />
    <path d="M180 120 C210 100 250 100 288 110 V236 C250 226 210 226 180 246 Z" {...line} fill="#ffe8ea" />
    <path
      d="M96 140 H156 M96 162 H150 M96 184 H156 M204 140 H264 M204 162 H258"
      stroke="#c4cad4"
      strokeWidth="4"
      strokeLinecap="round"
    />
    <path
      d="M180 30 C156 30 140 48 140 70 C140 86 150 96 158 104 H202 C210 96 220 86 220 70 C220 48 204 30 180 30 Z"
      {...line}
      fill="#fff7d6"
    />
    <path d="M164 112 H196" {...line} />
    <path d="M180 4 V14 M126 26 L134 34 M234 26 L226 34" stroke={RED} strokeWidth="4" strokeLinecap="round" />
  </Frame>
);

/** A stethoscope around a heart: the patient you will one day treat. */
const StethoscopeArt = () => (
  <Frame>
    <path d="M118 40 V110 C118 150 150 170 180 170 C210 170 242 150 242 110 V40" {...line} />
    <path d="M118 40 H104 M242 40 H256" {...line} />
    <path d="M180 170 V206 C180 236 210 250 240 238" {...line} />
    <circle cx="258" cy="226" r="24" {...line} fill="#fff" />
    <circle cx="258" cy="226" r="10" fill={RED} />
    <path
      d="M120 262 C98 246 82 232 82 214 C82 202 91 194 102 194 C110 194 116 198 120 205 C124 198 130 194 138 194 C149 194 158 202 158 214 C158 232 142 246 120 262 Z"
      fill={RED}
      opacity="0.85"
    />
    <circle cx="300" cy="90" r="7" fill={RED} opacity="0.4" />
  </Frame>
);

// Each slide: its own picture and a line to study by. Built on the aorta idea: steady, tireless, carrying life on.
const SLIDES = [
  {
    art: HeartArt,
    title: 'Be the aorta of your own preparation',
    text: 'It never skips a beat and never takes a day off. Show up every day, and what you learn will reach every corner of the exam.',
  },
  {
    art: ClimbArt,
    title: 'Climb one block at a time',
    text: 'No one conquers Step 1 in a weekend. It is won in the quiet hours nobody sees, one block after another.',
  },
  {
    art: BookArt,
    title: 'Your mistakes are your best teachers',
    text: 'Every wrong answer you truly understand today is a right answer waiting for you on exam day.',
  },
  {
    art: StethoscopeArt,
    title: 'Study like a patient is waiting',
    text: 'One day someone will trust you with their life. Everything you learn tonight is for them.',
  },
];

function ArtPanel() {
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSlide(n => (n + 1) % SLIDES.length), 6000);
    return () => clearInterval(id);
  }, []);
  const s = SLIDES[slide];
  const Art = s.art;
  return (
    <section className="relative m-6 hidden overflow-hidden rounded-[32px] bg-[#fdf3f3] lg:flex lg:flex-col lg:items-center lg:justify-center lg:px-12">
      {/* the panel's curved edge, as if the form side bulges into it */}
      <div aria-hidden className="absolute top-[-10%] right-[-34%] h-[120%] w-[48%] rounded-[50%] bg-white" />
      <div className="relative flex w-full max-w-md -translate-x-[8%] flex-col items-center text-center">
        <div key={slide} className="flex w-full justify-center animate-in fade-in zoom-in-95 duration-500">
          <Art />
        </div>
        <div className="mt-8 flex gap-2" role="tablist" aria-label="Messages">
          {SLIDES.map((x, i) => (
            <button
              key={x.title}
              type="button"
              role="tab"
              aria-selected={i === slide}
              aria-label={x.title}
              onClick={() => setSlide(i)}
              className={`h-2 rounded-full transition-all ${i === slide ? 'w-10 bg-[#e5484d]' : 'w-2 bg-[#e5b8bc]'}`}
            />
          ))}
        </div>
        <h2 className="mt-8 text-2xl leading-snug font-semibold text-[#0d1b3e]">{s.title}</h2>
        <p className="mt-3 text-[17px] leading-relaxed text-[#6b7280]">{s.text}</p>
      </div>
    </section>
  );
}

export function Shell({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh grid-cols-1 bg-white lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <ArtPanel />
      <section className="relative grid min-w-0 place-items-center px-5 py-10 lg:px-12">
        <div className="w-full max-w-[440px]">
          <AppLogo className="mx-auto mb-10 h-20 w-auto sm:h-24" />
          <h1 className="text-[34px] leading-tight font-medium text-[#0d1b3e]">{title}</h1>
          {sub && <p className="mt-2 text-[17px] text-[#6b7280]">{sub}</p>}
          <div className="mt-8 space-y-5">{children}</div>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Your progress syncs across devices ·{' '}
              <a href="/privacy.html" className="hover:underline">
                Privacy
              </a>
            </p>
            <ThemeSelect />
          </div>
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
    className="h-12 w-full rounded-full bg-gradient-to-b from-[#ef525a] to-[#d8343d] text-base font-semibold shadow-lg shadow-primary/25 hover:brightness-105"
    disabled={busy}
  >
    {children}
  </Button>
);

// Google's own sign-in is the main way in: one tap, no password. The app opens it in the system browser, because
// Google refuses sign-in inside embedded app windows.
function GoogleButton({ label }: { label: string }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-2">
      <Button
        variant="outline"
        className="h-14 w-full gap-3 rounded-full border-[#dadce0] bg-white text-base font-semibold text-[#1f1f1f] shadow-[0_6px_20px_-10px_rgba(20,21,25,0.35)] hover:bg-[#f8f9fa]"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError('');
          signInWithGoogle()
            .catch(e => setError(String(e.message ?? e)))
            .finally(() => setTimeout(() => setBusy(false), 4000));
        }}
      >
        <GoogleMark />
        {busy ? 'Opening Google…' : label}
      </Button>
      <Alert text={error} />
    </div>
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

/** Email and password form for one mode. Sign-up asks for the password twice. */
function EmailForm({ mode, onCode, aside }: { mode: Mode; onCode(kind: CodeKind, email: string): void; aside?: ReactNode }) {
  const [email, setEmail] = useState('');
  const [password, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const { busy, error, run } = useSubmit();
  const [mismatch, setMismatch] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (mode === 'signup' && password !== confirm) return setMismatch(true);
    setMismatch(false);
    if (mode === 'signin') await run(() => signIn(email, password));
    else if (mode === 'signup' && (await run(() => signUp(email, password)))) onCode('signup', email);
    else if (mode === 'reset' && (await run(() => sendReset(email)))) onCode('recovery', email);
  }

  return (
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
          aside={aside}
        />
      )}
      {mode === 'signup' && (
        <Field
          label="Confirm password"
          icon={Lock}
          type="password"
          required
          minLength={MIN_PASSWORD}
          autoComplete="new-password"
          placeholder="Type it again"
          value={confirm}
          onChange={e => setConfirm(e.target.value)}
        />
      )}
      <Alert text={mismatch ? 'The passwords do not match.' : error} />
      <Submit busy={busy}>{TEXT[mode].cta}</Submit>
    </form>
  );
}

const Or = () => (
  <div className="flex items-center gap-3 text-xs text-muted-foreground">
    <span className="h-px flex-1 bg-border" />
    or
    <span className="h-px flex-1 bg-border" />
  </div>
);

/** Asks for the 6-digit code from the email. A correct code signs the student in (or opens "Set a new password"). */
function CodeStep({ kind, email, onBack }: { kind: CodeKind; email: string; onBack(): void }) {
  const [code, setCode] = useState('');
  const [resent, setResent] = useState(false);
  const { busy, error, run } = useSubmit();
  return (
    <Shell
      title="Check your email"
      sub={
        kind === 'signup'
          ? `We sent a 6-digit code to ${email}. Enter it to verify your email.`
          : `If ${email} has an account, we sent it a 6-digit code to reset the password.`
      }
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          run(() => verifyCode(kind, email, code));
        }}
        className="space-y-5"
      >
        <Field
          label="Code"
          icon={KeyRound}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6,10}"
          maxLength={10}
          required
          autoFocus
          placeholder="123456"
          value={code}
          onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
        />
        <Alert text={error} />
        <Submit busy={busy}>{kind === 'signup' ? 'Verify email' : 'Continue'}</Submit>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        No email? Check spam, or{' '}
        <button
          type="button"
          className={link}
          disabled={busy || resent}
          onClick={async () => setResent(await run(() => resendCode(kind, email)))}
        >
          {resent ? 'code sent again' : 'send a new code'}
        </button>
      </p>
      <Button variant="outline" className="h-12 w-full rounded-lg" onClick={onBack}>
        Back to sign in
      </Button>
    </Shell>
  );
}

export function LoginPage() {
  const [mode, setMode] = useState<Mode>('signin');
  const [code, setCode] = useState<{ kind: CodeKind; email: string } | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);

  const go = (m: Mode) => () => {
    setMode(m);
    setCode(null);
  };
  const forgot = (
    <button type="button" className={`text-sm ${link}`} onClick={go('reset')}>
      Forgot password?
    </button>
  );

  if (code) return <CodeStep {...code} onBack={go('signin')} />;

  const t = TEXT[mode];
  const showForm = mode === 'reset' || emailOpen;
  return (
    <Shell title={t.title} sub={t.sub}>
      {mode !== 'reset' && <GoogleButton label={t.google} />}
      {mode !== 'reset' && <Or />}
      {showForm ? (
        <EmailForm
          key={mode}
          mode={mode}
          onCode={(kind, email) => setCode({ kind, email })}
          aside={mode === 'signin' && forgot}
        />
      ) : (
        <button
          type="button"
          onClick={() => setEmailOpen(true)}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[#e3e6ea] text-sm font-semibold text-[#3d4654] transition-colors hover:bg-[#f6f7f9]"
        >
          <Mail className="size-4" /> {mode === 'signup' ? 'Sign up with email' : 'Continue with email'}
          <ChevronDown className="size-4 text-muted-foreground" />
        </button>
      )}
      <p className="border-t pt-5 text-center text-sm text-muted-foreground">
        {t.switch}{' '}
        <button type="button" className={link} onClick={go(mode === 'signin' ? 'signup' : 'signin')}>
          {t.to}
        </button>
      </p>
    </Shell>
  );
}

/** Shown after entering a password-reset code. */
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
