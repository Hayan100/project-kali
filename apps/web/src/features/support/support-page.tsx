import {
  defaultSupportSettings,
  type StudentSupport,
  SUPPORT_PROOF_BYTES,
  SupportReceiptSchema,
  type SupportStatus,
} from '@app/core';
import { ArrowRight, BookOpen, HeartHandshake, Landmark, Trophy } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceFrame } from '@/features/launcher/workspace-frame';
import { api, remote } from '@/lib/api';
import { APP_NAME } from '@/lib/brand';
import { SupportCases } from './cases';
import { pkr } from './format';

const supportTabs = [
  { id: 'donate', label: 'Donate', icon: HeartHandshake },
  { id: 'honour', label: 'Wall of Honour', icon: Trophy },
  { id: 'cases', label: 'Student Support Cases', icon: BookOpen },
] as const;

const card = 'rounded-2xl border bg-card p-5 shadow-sm sm:p-7';
const field = 'mt-1.5 block w-full rounded-lg border bg-background px-3 py-2.5 text-sm';
const preview = import.meta.env.DEV && !remote;
const empty: StudentSupport = {
  transfer: preview ? { bank: 'SadaPay', accountTitle: 'Preview account', accountNumber: 'Demo only' } : null,
  impactUpdate: '',
  usdRate: defaultSupportSettings.usdRate,
  total: 0,
  supporters: 0,
  spent: 0,
  spending: [],
  named: [],
  anonymous: false,
  receipts: [],
};
const currencies = ['PKR', 'USD'] as const;
type Currency = (typeof currencies)[number];
const stateLabel: Record<SupportStatus, string> = {
  pending: 'Under review',
  confirmed: 'Verified',
  rejected: 'Could not verify',
};

async function loadSupport(signal?: AbortSignal) {
  const res = await api('/support', { signal, cache: 'no-store' });
  if (!res.ok) throw new Error('Support details are temporarily unavailable.');
  return (await res.json()) as StudentSupport;
}

export function SupportEducationPage() {
  const [tab, setTab] = useState('donate');
  const donateTab = useRef<HTMLButtonElement>(null);
  const casesTab = useRef<HTMLButtonElement>(null);
  const openTab = (value: 'donate' | 'cases') => {
    setTab(value);
    (value === 'donate' ? donateTab : casesTab).current?.focus();
  };
  const [data, setData] = useState<StudentSupport>(empty);
  const [loading, setLoading] = useState(remote);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [named, setNamed] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const [currency, setCurrency] = useState<Currency>('PKR');
  const [planned, setPlanned] = useState<Record<Currency, string>>({ PKR: '', USD: '' });
  const [paid, setPaid] = useState<string>();
  const amount = planned[currency].trim();
  const estimate =
    /^\d{1,7}(?:\.\d{1,2})?$/.test(amount) && Number(amount) > 0
      ? Math.round(Number(amount) * (currency === 'USD' ? data.usdRate : 1) * 100)
      : undefined;

  useEffect(() => {
    if (!remote) return;
    const controller = new AbortController();
    loadSupport(controller.signal)
      .then(setData, err => {
        if (!controller.signal.aborted) setLoadError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !data.transfer) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError('');
    setFeedback('');
    const amount = String(fields.get('amount') ?? '').trim();
    const proof = fields.get('proof');
    const result = SupportReceiptSchema.safeParse({
      amount: /^\d{1,7}(?:\.\d{1,2})?$/.test(amount) ? Math.round(Number(amount) * 100) : 0,
      reference: fields.get('reference'),
      publicName: named ? fields.get('publicName') : undefined,
    });
    if (!result.success || (named && !result.data.publicName)) {
      setError('Enter the amount, the transfer reference, and a display name if you chose to be named.');
      return;
    }
    if (
      !(proof instanceof File) ||
      !proof.size ||
      proof.size > SUPPORT_PROOF_BYTES ||
      !/^image\/(png|jpeg|webp)$/.test(proof.type)
    ) {
      setError('Choose a PNG, JPG or WebP receipt under 750 KB. Crop the image if needed.');
      return;
    }
    fields.set('amount', String(result.data.amount));
    if (!named) fields.delete('publicName');
    setBusy(true);
    try {
      if (preview) {
        setData(previous => ({
          ...previous,
          receipts: [
            { id: crypto.randomUUID(), amount: result.data.amount, createdAt: Date.now(), status: 'pending' },
            ...previous.receipts,
          ],
        }));
      } else {
        const response = await api('/support/receipts', { method: 'POST', body: fields });
        if (!response.ok) throw new Error('The receipt could not be submitted. Try again.');
        void loadSupport().then(setData, () => {});
      }
      form.reset();
      setPaid(undefined);
      setNamed(false);
      setFeedback(
        preview
          ? 'Preview receipt added for this page only.'
          : 'Receipt received. We’ll verify the transfer before adding it to the Wall of Honour.',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not submit the receipt. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceFrame>
      <div className="mx-auto max-w-4xl space-y-5">
        <section className="rounded-2xl border border-primary/25 bg-card p-6 sm:p-9">
          <div className="mb-4 grid size-11 place-items-center rounded-xl bg-accent text-primary">
            <HeartHandshake className="size-6" aria-hidden="true" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Support education in Pakistan</h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-muted-foreground">
            {APP_NAME} is free for everyone. If you like the app and want to support us, you can donate below.
          </p>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-muted-foreground">
            Many students in Pakistan want to continue their education and build a career, but they can’t afford the costs.
            Donations made through {APP_NAME} will help pay for their fees, books, and other things they need to study.
          </p>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
            We’ll share each verified case after we’ve helped the student, with details of what was paid for and proof that
            protects their privacy.{' '}
            <button
              type="button"
              onClick={() => openTab('cases')}
              className="font-semibold text-primary underline underline-offset-2"
            >
              View student support cases and proof
            </button>
          </p>
          {data.transfer && (
            <Button type="button" className="mt-5" onClick={() => openTab('donate')}>
              Donate <ArrowRight aria-hidden="true" />
            </Button>
          )}
          {preview && (
            <p className="mt-4 text-sm font-medium text-primary">
              Local preview. The transfer details are examples and receipts stay on this page.
            </p>
          )}
        </section>

        {loading && (
          <p role="status" className="text-sm text-muted-foreground">
            Loading support details…
          </p>
        )}
        {loadError && (
          <p role="alert" className="text-sm text-destructive">
            {loadError}
          </p>
        )}
        <Tabs.Root value={tab} onValueChange={setTab} className="space-y-4">
          <Tabs.List aria-label="Support education" className="grid grid-cols-3 gap-1 rounded-xl border bg-card p-1.5">
            {supportTabs.map(({ id, label, icon: Icon }) => (
              <Tabs.Trigger
                key={id}
                ref={id === 'donate' ? donateTab : id === 'cases' ? casesTab : undefined}
                value={id}
                className="flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-lg px-1.5 py-2.5 text-center text-xs font-semibold text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring data-[state=active]:bg-accent data-[state=active]:text-accent-foreground sm:flex-row sm:px-3 sm:text-sm"
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Tabs.Content value="donate" forceMount hidden={tab !== 'donate'} className="space-y-5">
            {!data.transfer && !loading && !loadError && (
              <p className={card}>Manual contributions will open when the transfer details are ready.</p>
            )}

            {data.transfer && (
              <section id="choose-contribution" className={card}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl font-semibold">Choose how much to give</h2>
                  <fieldset
                    aria-label="Contribution currency"
                    className="m-0 min-w-0 border-0 flex gap-1 rounded-lg bg-muted p-1"
                  >
                    {currencies.map(unit => (
                      <Button
                        key={unit}
                        type="button"
                        size="sm"
                        variant={unit === currency ? 'default' : 'ghost'}
                        aria-pressed={unit === currency}
                        onClick={() => setCurrency(unit)}
                      >
                        {unit}
                      </Button>
                    ))}
                  </fieldset>
                </div>
                <div className="mt-4">
                  <label className="block max-w-xs text-sm font-medium">
                    Contribution amount in {currency}
                    <input
                      inputMode="decimal"
                      className={field}
                      placeholder="Enter amount"
                      value={planned[currency]}
                      onChange={event => setPlanned({ ...planned, [currency]: event.target.value })}
                    />
                  </label>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
                    {currency === 'USD'
                      ? 'For students abroad. Use a SadaPay-supported remittance service and check the PKR amount that will arrive before sending.'
                      : 'Sending from outside Pakistan? Choose USD to estimate your contribution.'}
                  </p>
                  {currency === 'USD' && estimate !== undefined && (
                    <p role="status" className="mt-2 text-sm font-medium">
                      About {pkr(estimate)} at the reference rate of {pkr(Math.round(data.usdRate * 100))} per USD. Your
                      provider’s rate may differ.
                    </p>
                  )}
                </div>
              </section>
            )}

            {data.transfer && (
              <div className="grid items-start gap-5 xl:grid-cols-[1fr_1.15fr]">
                <section id="support-transfer" className={card}>
                  <h2 className="flex items-center gap-2 text-xl font-semibold">
                    <Landmark className="size-5 text-primary" aria-hidden="true" /> Make a bank transfer
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    In your own banking app, select the bank below and confirm the account holder before sending.
                  </p>
                  <dl className="mt-4 space-y-3 rounded-xl bg-muted p-4 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Bank</dt>
                      <dd className="font-medium">{data.transfer.bank}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Account holder</dt>
                      <dd className="font-medium">{data.transfer.accountTitle}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">IBAN</dt>
                      <dd className="break-all font-mono font-medium select-all">{data.transfer.accountNumber}</dd>
                    </div>
                  </dl>
                  <Button
                    className="mt-3"
                    variant="outline"
                    onClick={async () => {
                      if (!data.transfer) return;
                      try {
                        await navigator.clipboard.writeText(data.transfer.accountNumber);
                        setCopyStatus('IBAN copied.');
                      } catch {
                        setCopyStatus('Select the IBAN above to copy it manually.');
                      }
                    }}
                  >
                    Copy IBAN
                  </Button>
                  {copyStatus && (
                    <p role="status" className="mt-2 text-sm text-muted-foreground">
                      {copyStatus}
                    </p>
                  )}
                  <p className="mt-4 text-sm text-muted-foreground">
                    After you send the transfer, submit its reference and the amount deposited in PKR.
                  </p>
                </section>

                <section className={card}>
                  <h2 className="text-xl font-semibold">Submit your receipt</h2>
                  <form onSubmit={submit} className="mt-4 space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="block text-sm font-medium">
                        Amount in PKR
                        <input
                          name="amount"
                          inputMode="decimal"
                          required
                          className={field}
                          value={paid ?? (estimate === undefined ? '' : String(estimate / 100))}
                          onChange={event => setPaid(event.target.value)}
                        />
                      </label>
                      <label className="block text-sm font-medium">
                        Transfer reference
                        <input name="reference" required minLength={4} maxLength={60} className={field} />
                      </label>
                    </div>
                    <label className="block text-sm font-medium">
                      Receipt image
                      <input
                        name="proof"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        required
                        className={field}
                        aria-describedby="proof-details"
                      />
                    </label>
                    <p id="proof-details" className="text-sm text-muted-foreground">
                      PNG, JPG or WebP, up to 750 KB. Crop out balances, account numbers and other transactions. Only the review
                      team sees your receipt, and the image is removed after review.
                    </p>
                    <fieldset className="space-y-2 rounded-lg border p-3 text-sm">
                      <legend className="px-1 font-medium">Wall of Honour credit</legend>
                      <label className="flex items-center gap-2">
                        <input type="radio" name="recognition" checked={!named} onChange={() => setNamed(false)} /> Stay anonymous
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="radio" name="recognition" checked={named} onChange={() => setNamed(true)} /> Show my chosen
                        name
                      </label>
                      {named && (
                        <label className="block pt-1 font-medium">
                          Name to display
                          <input name="publicName" maxLength={60} required className={field} />
                        </label>
                      )}
                    </fieldset>
                    <Button type="submit" disabled={busy}>
                      {busy ? 'Submitting…' : 'Submit receipt'}
                    </Button>
                    {error && (
                      <p role="alert" className="text-sm text-destructive">
                        {error}
                      </p>
                    )}
                    {feedback && (
                      <p role="status" className="text-sm text-success">
                        {feedback}
                      </p>
                    )}
                  </form>
                </section>
              </div>
            )}

            {data.receipts.length > 0 && (
              <section className={card}>
                <h2 className="text-xl font-semibold">Your contributions</h2>
                <ul className="mt-3 divide-y">
                  {data.receipts.map(item => (
                    <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2.5 text-sm">
                      <span className="font-medium">{pkr(item.amount)}</span>
                      <time className="text-muted-foreground" dateTime={new Date(item.createdAt).toISOString()}>
                        {new Date(item.createdAt).toLocaleDateString()}
                      </time>
                      <span className={item.status === 'confirmed' ? 'text-success' : 'text-muted-foreground'}>
                        {stateLabel[item.status]}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </Tabs.Content>
          <Tabs.Content value="honour">
            <section className={card}>
              <div className="rounded-xl border border-primary/20 bg-accent p-5 sm:p-7">
                <Trophy className="mb-3 size-8 text-primary" aria-hidden="true" />
                <h2 className="text-2xl font-semibold tracking-tight">Wall of Honour</h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed">
                  Thank you to everyone who has helped a student in Pakistan continue their education. We’re grateful to those who
                  chose to share their names and to those who gave anonymously.
                </p>
              </div>
              {data.supporters > 0 ? (
                <>
                  <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
                    <div>
                      <span className="block text-2xl font-semibold">{pkr(data.total)}</span>
                      <span className="text-sm text-muted-foreground">Verified contributions</span>
                    </div>
                    <div>
                      <span className="block text-2xl font-semibold">{data.supporters}</span>
                      <span className="text-sm text-muted-foreground">Supporters</span>
                    </div>
                  </div>
                  <h3 className="mt-6 font-semibold">Our supporters</h3>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {data.named.map(person => (
                      <li key={person.name} className="rounded-lg border bg-background px-4 py-3 text-sm font-medium break-words">
                        {person.name}
                      </li>
                    ))}
                    {data.anonymous && (
                      <li className="rounded-lg border bg-background px-4 py-3 text-sm font-medium break-words">
                        Anonymous supporters
                      </li>
                    )}
                  </ul>
                </>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">
                  Supporters will be recognised here once their donations are verified.
                </p>
              )}
              {data.impactUpdate && (
                <div className="mt-5 border-t pt-4">
                  <h3 className="font-semibold">Latest impact update</h3>
                  <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{data.impactUpdate}</p>
                </div>
              )}
            </section>
          </Tabs.Content>
          <Tabs.Content value="cases">
            <SupportCases cases={data.spending} spent={data.spent} />
          </Tabs.Content>
        </Tabs.Root>
      </div>
    </WorkspaceFrame>
  );
}
