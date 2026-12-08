import { HeartHandshake } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, donationCheckout } from '@/lib/api';
import { APP_NAME, SITE_URL } from '@/lib/brand';
import { desktop, sendReset, setPassword, supabase, useSession } from '@/lib/supabase';
import { WorkspaceFrame } from './workspace-frame';

const field = 'mt-1.5 block w-full rounded-lg border border-input bg-white px-3 py-2.5 text-base';
const panel = 'rounded-xl border border-[#e9e0e5] bg-white p-5 sm:p-6';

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
  const metadata = session?.user.user_metadata;
  const savedName = typeof metadata?.display_name === 'string' ? metadata.display_name : '';
  const savedStage = typeof metadata?.education_stage === 'string' ? metadata.education_stage : '';
  const [name, setName] = useState(savedName);
  const [stage, setStage] = useState(savedStage);
  const [nextEmail, setNextEmail] = useState('');
  const [password, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [status, setStatus] = useState<Status>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    setName(savedName);
    setStage(savedStage);
  }, [savedName, savedStage]);

  const submit = (work: () => Promise<string>) => async (event: FormEvent) => {
    event.preventDefault();
    setStatus(null);
    setPending(true);
    try {
      setStatus({ text: await work() });
    } catch (error) {
      setStatus({ error: true, text: error instanceof Error ? error.message : 'Could not save your changes.' });
    } finally {
      setPending(false);
    }
  };

  return (
    <WorkspaceFrame>
      <div className="mx-auto max-w-3xl space-y-5">
        <h1 className="text-3xl font-bold tracking-tight">Profile</h1>
        <form
          className={`${panel} space-y-4`}
          onSubmit={submit(async () => {
            if (!supabase) throw new Error('Sign in to edit your profile.');
            const { error } = await supabase.auth.updateUser({ data: { display_name: name.trim(), education_stage: stage } });
            if (error) throw error;
            return 'Profile saved.';
          })}
        >
          <h2 className="text-lg font-semibold">Personal information</h2>
          <label className="block text-sm font-semibold">
            Display name
            <input className={field} value={name} maxLength={80} autoComplete="name" onChange={e => setName(e.target.value)} />
          </label>
          <label className="block text-sm font-semibold">
            Education stage
            <select className={field} value={stage} onChange={e => setStage(e.target.value)}>
              <option value="">Choose an education stage</option>
              <option value="medical student">Medical student</option>
              <option value="medical graduate">Medical graduate</option>
              <option value="resident">Resident</option>
              <option value="other">Other</option>
            </select>
          </label>
          <Button disabled={pending || !supabase}>Save profile</Button>
        </form>
        <form
          className={`${panel} space-y-4`}
          onSubmit={submit(async () => {
            if (!supabase) throw new Error('Sign in to change your email.');
            const { error } = await supabase.auth.updateUser(
              { email: nextEmail.trim() },
              {
                emailRedirectTo: desktop ? SITE_URL : location.origin,
              },
            );
            if (error) throw error;
            setNextEmail('');
            return 'Check your email for confirmation instructions.';
          })}
        >
          <h2 className="text-lg font-semibold">Email address</h2>
          <p className="break-all text-sm text-muted-foreground">{email}</p>
          <label className="block text-sm font-semibold">
            New email address
            <input
              className={field}
              type="email"
              required
              value={nextEmail}
              autoComplete="email"
              onChange={e => setNextEmail(e.target.value)}
            />
          </label>
          <Button disabled={pending || !supabase} variant="outline">
            Change email
          </Button>
        </form>
        <form
          className={`${panel} space-y-4`}
          onSubmit={submit(async () => {
            if (password !== confirmation) throw new Error('The passwords must match.');
            const { error } = await setPassword(password);
            if (error) throw error;
            setNewPassword('');
            setConfirmation('');
            return 'Password updated.';
          })}
        >
          <h2 className="text-lg font-semibold">Password</h2>
          <label className="block text-sm font-semibold">
            New password
            <input
              className={field}
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={e => setNewPassword(e.target.value)}
            />
          </label>
          <label className="block text-sm font-semibold">
            Confirm new password
            <input
              className={field}
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={confirmation}
              onChange={e => setConfirmation(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending || !supabase}>Change password</Button>
            {email && supabase && (
              <Button
                variant="outline"
                type="button"
                disabled={pending}
                onClick={async () => {
                  setPending(true);
                  try {
                    const { error } = await sendReset(email);
                    if (error) throw error;
                    setStatus({ text: 'Check your email for a password reset link.' });
                  } catch (error) {
                    setStatus({ error: true, text: error instanceof Error ? error.message : 'Could not send the reset link.' });
                  } finally {
                    setPending(false);
                  }
                }}
              >
                Send reset link
              </Button>
            )}
          </div>
        </form>
        <Message status={status} />
      </div>
    </WorkspaceFrame>
  );
}

export function FeedbackPage() {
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
      setStatus({ text: `Your feedback was sent to the ${APP_NAME} team.` });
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
        <p className="text-muted-foreground">Report a problem, request a feature, or submit a complaint.</p>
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

export function SupportEducationPage() {
  const checkout = donationCheckout;
  const [checkoutHost, setCheckoutHost] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [loading, setLoading] = useState(!!donationCheckout);

  useEffect(() => {
    if (!donationCheckout) return;
    const request = new AbortController();
    void (async () => {
      try {
        const response = await api('/support/donations', { cache: 'no-store', signal: request.signal });
        if (!response.ok) throw new Error('Checkout unavailable');
        const { checkoutHost } = (await response.json()) as { checkoutHost: string | null };
        if (!request.signal.aborted) setCheckoutHost(checkoutHost);
      } catch {
        if (!request.signal.aborted) setStatus({ text: 'Could not check donation availability.', error: true });
      } finally {
        if (!request.signal.aborted) setLoading(false);
      }
    })();
    return () => request.abort();
  }, []);

  const openCheckout = async (url: string) => {
    setStatus(null);
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
    } catch {
      setStatus({ text: 'Could not open the donation page in your browser. Try again.', error: true });
    }
  };

  return (
    <WorkspaceFrame>
      <section className={`${panel} mx-auto max-w-3xl space-y-4`}>
        <HeartHandshake className="size-10 text-[#a42539]" aria-hidden="true" />
        <h1 className="text-3xl font-bold tracking-tight">Support a student’s education</h1>
        <p className="max-w-xl leading-relaxed text-muted-foreground">
          {APP_NAME} is free to use. Optional donations are intended to help students who face financial barriers access
          educational resources.
        </p>
        {checkoutHost && checkout ? (
          <div className="space-y-2">
            <Button asChild>
              <a
                href={checkout}
                target="_blank"
                rel="noreferrer noopener"
                onClick={event => {
                  if (!desktop) return;
                  event.preventDefault();
                  void openCheckout(checkout);
                }}
              >
                Donate to support education
              </a>
            </Button>
            <p className="text-sm text-muted-foreground">Checkout opens in your browser at {checkoutHost}.</p>
          </div>
        ) : loading ? (
          <p role="status" className="text-sm text-muted-foreground">
            Checking donation availability…
          </p>
        ) : !status ? (
          <p className="border-t pt-4 text-sm text-muted-foreground">Donations will open when the payment page is ready.</p>
        ) : null}
        <Message status={status} />
      </section>
    </WorkspaceFrame>
  );
}
