import { Pencil } from 'lucide-react';
import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { Combobox } from '@/components/combobox';
import { Conversation, type Reply } from '@/components/conversation';
import { ThemeSelect } from '@/components/theme-select';
import { Button } from '@/components/ui/button';
import { INTERNATIONAL_COLLEGES, PAKISTAN_COLLEGES } from '@/features/setup/colleges';
import { CLASS_YEARS, type Exam, type Profile, STUDY_EXAMS, saveProfile } from '@/features/setup/profile';
import { COUNTRIES, sorted } from '@/features/setup/setup-page';
import { useAccount } from '@/lib/account';
import { api } from '@/lib/api';
import { APP_NAME, SITE_URL } from '@/lib/brand';
import { desktop, setPassword, supabase, useSession } from '@/lib/supabase';
import { WorkspaceFrame } from './workspace-frame';

const field = 'mt-1.5 block w-full rounded-lg border border-input bg-white px-3 py-2.5 text-base';
const panel = 'rounded-[10px] border border-[#e7eaec] bg-white p-5 sm:p-6';

type Status = { text: string; error?: boolean } | null;
function Message({ status }: { status: Status }) {
  return (
    status && (
      <p
        role={status.error ? 'alert' : 'status'}
        className={status.error ? 'text-sm text-destructive' : 'text-sm text-[#2d6149]'}
      >
        {status.text}
      </p>
    )
  );
}

export function ProfilePage() {
  const { session, email } = useSession();
  const saved = session?.user.user_metadata as Partial<Profile> | undefined;
  const [name, setName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [origin, setOrigin] = useState<Profile['student_origin']>('pk');
  const [country, setCountry] = useState('');
  const [college, setCollege] = useState('');
  const [exam, setExam] = useState<Exam>('step1');
  const [classYear, setClassYear] = useState('');
  const [nextEmail, setNextEmail] = useState('');
  const [codeFor, setCodeFor] = useState(''); // the address whose emailed code we are waiting for
  const [emailCode, setEmailCode] = useState('');
  const [password, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [status, setStatus] = useState<{ section: string } & NonNullable<Status>>();
  const [pending, setPending] = useState(false);
  // Each card shows the saved details; Edit opens that card's form.
  const [editing, setEditing] = useState<'profile' | 'email' | 'password'>();
  const reset = () => {
    setName(saved?.display_name ?? '');
    setWhatsapp(saved?.whatsapp ?? '');
    setOrigin(saved?.student_origin ?? 'pk');
    setCountry(saved?.country ?? '');
    setCollege(saved?.college ?? '');
    setClassYear(saved?.class_year ?? '');
    if (saved?.exam && saved.exam in STUDY_EXAMS) setExam(saved.exam);
  };
  useEffect(reset, [
    saved?.display_name,
    saved?.whatsapp,
    saved?.student_origin,
    saved?.country,
    saved?.college,
    saved?.class_year,
    saved?.exam,
  ]);
  const edit = (section: typeof editing) => () => {
    setStatus(undefined);
    reset();
    setNextEmail('');
    setCodeFor('');
    setEmailCode('');
    setNewPassword('');
    setConfirmation('');
    setEditing(section);
  };
  const editButton = (section: NonNullable<typeof editing>) =>
    editing !== section && (
      <Button type="button" variant="outline" size="sm" onClick={edit(section)} disabled={!supabase}>
        <Pencil /> Edit
      </Button>
    );
  const cancel = (
    <Button type="button" variant="ghost" onClick={edit(undefined)} disabled={pending}>
      Cancel
    </Button>
  );
  const colleges = useMemo(() => sorted(origin === 'pk' ? PAKISTAN_COLLEGES : INTERNATIONAL_COLLEGES), [origin]);
  const phone = whatsapp.replace(/[\s-]/g, '');
  const profileReady = name.trim() && /^\+?\d{9,15}$/.test(phone) && college && (origin === 'pk' || country);

  const submit = (section: string, work: () => Promise<string>) => async (event: FormEvent) => {
    event.preventDefault();
    setStatus(undefined);
    setPending(true);
    try {
      setStatus({ section, text: await work() });
      setEditing(undefined);
    } catch (error) {
      setStatus({ section, error: true, text: error instanceof Error ? error.message : 'Could not save your changes.' });
    } finally {
      setPending(false);
    }
  };
  const note = (section: string) => status?.section === section && <Message status={status} />;
  const initials =
    (saved?.display_name || email || '?')
      .split(/[\s@]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(w => w[0].toUpperCase())
      .join('') || '?';

  return (
    <WorkspaceFrame>
      <div className="mx-auto max-w-4xl space-y-5 text-[#3c4a57]">
        <section className="flex flex-wrap items-center gap-5 rounded-[10px] border border-[#e7eaec] bg-white p-6">
          <span className="grid size-16 shrink-0 place-items-center rounded-full bg-primary text-xl font-semibold text-white">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-semibold text-[#1f2530]">{saved?.display_name || 'Your profile'}</h1>
            <p className="truncate text-sm text-[#8d99a6]">{email}</p>
            <div className="mt-2 flex flex-wrap gap-2 text-xs font-medium">
              {saved?.exam && saved.exam in STUDY_EXAMS && (
                <span className="rounded-full bg-[#fdf2f4] px-2.5 py-1 text-[#9a2232]">{STUDY_EXAMS[saved.exam]}</span>
              )}
              {saved?.college && <span className="rounded-full bg-[#f1f3f5] px-2.5 py-1">{saved.college}</span>}
              {saved?.country && <span className="rounded-full bg-[#f1f3f5] px-2.5 py-1">{saved.country}</span>}
            </div>
          </div>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border bg-card p-5 sm:p-6">
          <div>
            <h2 className="font-semibold">Appearance</h2>
            <p className="mt-1 text-sm text-muted-foreground">Choose how the app looks on this device.</p>
          </div>
          <ThemeSelect />
        </section>

        <form
          className={card}
          onSubmit={submit('profile', async () => {
            if (!profileReady) throw new Error('Fill in your name, a valid WhatsApp number, college and country.');
            await saveProfile({
              display_name: name.trim(),
              whatsapp: phone,
              student_origin: origin,
              country: origin === 'pk' ? 'Pakistan' : country,
              college,
              class_year: classYear || undefined,
              exam,
            });
            return 'Profile saved.';
          })}
        >
          <CardTitle action={editButton('profile')}>Personal information</CardTitle>
          {editing !== 'profile' ? (
            <>
              <dl className="grid gap-x-6 gap-y-5 p-6 sm:grid-cols-2">
                <Detail label="Full name" value={saved?.display_name} />
                <Detail label="WhatsApp number" value={saved?.whatsapp} />
                <Detail
                  label="Where you study"
                  value={saved?.student_origin && (saved.student_origin === 'pk' ? 'Pakistan' : 'Outside Pakistan')}
                />
                <Detail label="Country" value={saved?.country} />
                <Detail label="Medical college" value={saved?.college} />
                <Detail label="Class year" value={saved?.class_year} />
                <Detail label="Preparing for" value={saved?.exam && STUDY_EXAMS[saved.exam]} />
              </dl>
              {status?.section === 'profile' && <CardFooter>{note('profile')}</CardFooter>}
            </>
          ) : (
            <>
              <div className="grid gap-x-6 gap-y-4 p-6 sm:grid-cols-2">
                <Field label="Full name">
                  <input
                    className={field}
                    value={name}
                    maxLength={80}
                    autoComplete="name"
                    onChange={e => setName(e.target.value)}
                  />
                </Field>
                <Field label="WhatsApp number">
                  <input
                    className={field}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={whatsapp}
                    onChange={e => setWhatsapp(e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 20))}
                  />
                </Field>
                <Field label="Where you study">
                  <select
                    className={field}
                    value={origin}
                    onChange={e => {
                      setOrigin(e.target.value as Profile['student_origin']);
                      setCollege('');
                    }}
                  >
                    <option value="pk">Pakistan</option>
                    <option value="intl">Outside Pakistan</option>
                  </select>
                </Field>
                {origin === 'intl' ? (
                  <Combobox
                    label="Country"
                    value={country}
                    options={COUNTRIES}
                    onChange={setCountry}
                    placeholder="Choose your country"
                  />
                ) : (
                  <Field label="Country">
                    <input className={`${field} bg-[#f8f9fb]`} value="Pakistan" readOnly />
                  </Field>
                )}
                <Combobox
                  label="Medical college"
                  value={college}
                  options={colleges}
                  onChange={setCollege}
                  placeholder="Search your college"
                  custom="Use"
                />
                <Field label="Class year">
                  <select className={field} value={classYear} onChange={e => setClassYear(e.target.value)}>
                    <option value="">Not set</option>
                    {CLASS_YEARS.map(y => (
                      <option key={y}>{y}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Preparing for">
                  <input className={`${field} bg-[#f8f9fb]`} value={STUDY_EXAMS[exam]} readOnly aria-describedby="exam-note" />
                  <span id="exam-note" className="mt-1 block text-xs text-[#8d99a6]">
                    Each account is for one exam. To study for another, create a new account.
                  </span>
                </Field>
              </div>
              <CardFooter>
                {note('profile')}
                {cancel}
                <Button disabled={pending || !supabase}>Save changes</Button>
              </CardFooter>
            </>
          )}
        </form>

        <div className="grid gap-5 md:grid-cols-2">
          <form
            className={card}
            onSubmit={submit('email', async () => {
              if (!supabase) throw new Error('Sign in to change your email.');
              const next = nextEmail.trim();
              if (!codeFor) {
                const { error } = await supabase.auth.updateUser(
                  { email: next },
                  { emailRedirectTo: desktop ? SITE_URL : location.origin },
                );
                if (error) throw error;
                setCodeFor(next);
                return `We sent a 6-digit code to ${next}. Enter it below.`;
              }
              const { error } = await supabase.auth.verifyOtp({ email: codeFor, token: emailCode, type: 'email_change' });
              if (error)
                throw new Error(/expired|invalid/i.test(error.message) ? 'That code is wrong or has expired.' : error.message);
              setEmailCode('');
              const { data } = await supabase.auth.getUser();
              // Supabase's secure email change also sends a code to the old address; both must be entered.
              if (data.user?.email !== next && email && codeFor !== email) {
                setCodeFor(email);
                return `Code accepted. Now enter the code we sent to ${email}.`;
              }
              setCodeFor('');
              setNextEmail('');
              return 'Email changed.';
            })}
          >
            <CardTitle action={editButton('email')}>Email address</CardTitle>
            <div className="space-y-4 p-6">
              <dl>
                <Detail label="Current email" value={email} />
              </dl>
              {codeFor ? (
                <Field label={`Code sent to ${codeFor}`}>
                  <input
                    className={field}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6,10}"
                    maxLength={10}
                    required
                    value={emailCode}
                    onChange={e => setEmailCode(e.target.value.replace(/\D/g, ''))}
                  />
                </Field>
              ) : (
                editing === 'email' && (
                  <Field label="New email address">
                    <input
                      className={field}
                      type="email"
                      required
                      value={nextEmail}
                      autoComplete="email"
                      onChange={e => setNextEmail(e.target.value)}
                    />
                  </Field>
                )
              )}
            </div>
            {(editing === 'email' || codeFor || status?.section === 'email') && (
              <CardFooter>
                {note('email')}
                {(editing === 'email' || codeFor) && cancel}
                {(editing === 'email' || codeFor) && (
                  <Button disabled={pending || !supabase}>{codeFor ? 'Verify code' : 'Change email'}</Button>
                )}
              </CardFooter>
            )}
          </form>

          <form
            className={card}
            onSubmit={submit('password', async () => {
              if (password !== confirmation) throw new Error('The passwords must match.');
              const { error } = await setPassword(password);
              if (error) throw error;
              setNewPassword('');
              setConfirmation('');
              return 'Password updated.';
            })}
          >
            <CardTitle action={editButton('password')}>Password</CardTitle>
            <div className="space-y-4 p-6">
              {editing !== 'password' ? (
                <dl>
                  <Detail label="Password" value="••••••••" />
                </dl>
              ) : (
                <>
                  <Field label="New password">
                    <input
                      className={field}
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={password}
                      onChange={e => setNewPassword(e.target.value)}
                    />
                  </Field>
                  <Field label="Confirm new password">
                    <input
                      className={field}
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={confirmation}
                      onChange={e => setConfirmation(e.target.value)}
                    />
                  </Field>
                </>
              )}
            </div>
            <CardFooter>
              {note('password')}
              {editing === 'password' && cancel}
              {editing === 'password' && <Button disabled={pending || !supabase}>Change password</Button>}
            </CardFooter>
          </form>
        </div>
      </div>
    </WorkspaceFrame>
  );
}

// UWorld-style settings card: a title bar, the fields, and actions on a grey footer.
const card = 'overflow-hidden rounded-[10px] border border-[#e7eaec] bg-white';
const CardTitle = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className="flex min-h-14 items-center justify-between gap-3 border-b border-[#e7eaec] px-6 py-3">
    <h2 className="font-semibold text-[#3c4a57]">{children}</h2>
    {action}
  </div>
);
const Detail = ({ label, value }: { label: string; value?: string | null | false }) => (
  <div className="min-w-0">
    <dt className="text-xs font-semibold tracking-wide text-[#8d99a6] uppercase">{label}</dt>
    <dd className={`mt-1 break-words text-[15px] ${value ? 'text-[#1f2530]' : 'text-[#b3bac4] italic'}`}>
      {value || 'Not added'}
    </dd>
  </div>
);
const CardFooter = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#e7eaec] bg-[#fafbfc] px-6 py-3">{children}</div>
);
const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="block text-sm">
    <span className="font-semibold text-[#596375]">{label}</span>
    {children}
  </div>
);

type Thread = { key: string; title: string; text: string; at: number; status: 'open' | 'done'; replies: Reply[] };

/** The student's reports and feedback with the team's replies. Opening it clears the unread badge. */
function MyMessages() {
  const [threads, setThreads] = useState<Thread[]>();
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setThreads((await (await api('/feedback/inbox')).json()) as Thread[]);
      useAccount.setState({ unread: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your messages.');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!threads?.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="pt-2 text-xl font-semibold">Your messages</h2>
      {threads.map(t => (
        <article key={t.key} className={panel}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="break-words font-semibold">{t.title}</h3>
            <span className="text-xs text-muted-foreground">
              {new Date(t.at).toLocaleString()} · {t.status === 'open' ? 'Open' : 'Resolved'}
            </span>
          </div>
          {t.text && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-[#596375]">{t.text}</p>}
          <Conversation
            replies={t.replies}
            me="student"
            onSend={async text => {
              const res = await api('/feedback/reply', { method: 'POST', body: JSON.stringify({ key: t.key, text }) });
              if (res.status === 404) throw new Error('This conversation no longer exists.');
              await load();
            }}
          />
        </article>
      ))}
    </section>
  );
}

export function FeedbackPage() {
  const [sent, setSent] = useState(0);
  const [category, setCategory] = useState('bug');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<Status>(null);
  const [pending, setPending] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setStatus(null);
    try {
      await api('/feedback', { method: 'POST', body: JSON.stringify({ category, subject, message }) });
      setStatus({ text: `Your message was sent to the ${APP_NAME} team. Their replies appear above.` });
      setSent(n => n + 1);
      setSubject('');
      setMessage('');
    } catch (error) {
      setStatus({ error: true, text: error instanceof Error ? error.message : 'Could not send your feedback.' });
    } finally {
      setPending(false);
    }
  };
  return (
    <WorkspaceFrame>
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-3xl font-bold tracking-tight">Feedback</h1>
        <p className="text-muted-foreground">
          Report a problem, request a feature, or submit a complaint. The {APP_NAME} team replies here.
        </p>
        <MyMessages key={sent} />
        <h2 className="pt-4 text-xl font-semibold">New message</h2>
        <form className={`${panel} space-y-4`} onSubmit={submit}>
          <label className="block text-sm font-semibold">
            Type of feedback
            <select value={category} onChange={e => setCategory(e.target.value)} className={field}>
              <option value="bug">Report a bug</option>
              <option value="feature">Request a feature</option>
              <option value="complaint">Make a complaint</option>
            </select>
          </label>
          <label className="block text-sm font-semibold">
            Subject
            <input
              value={subject}
              onChange={e => setSubject(e.target.value)}
              required
              minLength={3}
              maxLength={120}
              className={field}
            />
          </label>
          <label className="block text-sm font-semibold">
            Details
            <textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              required
              minLength={10}
              maxLength={3000}
              rows={6}
              className={field}
            />
          </label>
          <Button disabled={pending}>{pending ? 'Sending…' : 'Send feedback'}</Button>
          <Message status={status} />
        </form>
      </div>
    </WorkspaceFrame>
  );
}
