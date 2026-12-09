import {
  type AdminReceipt,
  defaultSupportSettings,
  type SupportSettings,
  SupportSettingsSchema,
  type SupportStatus,
} from '@app/core';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getJson, send, useAdmin } from '@/features/admin/admin-api';
import { AdminSupportCases } from './admin-cases';
import { pkr } from './format';
import { useProofImage } from './proof-image';

const panel = 'space-y-4 rounded-2xl border bg-card p-5 sm:p-6';
const field = 'mt-1.5 block w-full rounded-lg border bg-background px-3 py-2 text-sm';
const statuses: SupportStatus[] = ['pending', 'confirmed', 'rejected'];

export function AdminSupportPage() {
  const [settings, setSettings] = useState<SupportSettings>(defaultSupportSettings);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<SupportStatus>('pending');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<AdminReceipt>();
  const {
    data: queue,
    error: queueError,
    reload: reloadQueue,
  } = useAdmin<AdminReceipt[]>(`/admin/support/receipts?status=${status}`);

  useEffect(() => {
    let active = true;
    getJson<SupportSettings>('/admin/support/settings').then(
      next => {
        if (active) {
          setSettings(next);
          setLoaded(true);
        }
      },
      reason => active && setError(reason.message),
    );
    return () => {
      active = false;
    };
  }, []);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setMessage('');
    const parsed = SupportSettingsSchema.safeParse(settings);
    if (!parsed.success) {
      setError('Check the account title and Pakistani IBAN before saving.');
      return;
    }
    setBusy(true);
    try {
      const response = await send('/admin/support/settings', 'PUT', parsed.data);
      if (!response.ok) throw new Error('Could not save transfer details.');
      setSettings(parsed.data);
      setMessage('Transfer settings saved.');
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const review = async (receipt: AdminReceipt, decision: 'confirmed' | 'rejected') => {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const response = await send(`/admin/support/receipts/${receipt.id}`, 'PUT', { status: decision });
      if (!response.ok) throw new Error('Could not save the review.');
      setSelected(undefined);
      reloadQueue();
      setMessage(decision === 'confirmed' ? 'Transfer verified.' : 'Receipt marked as unverified.');
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Education support</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage manual transfer instructions, reconcile receipts and publish impact updates.
        </p>
      </div>
      <section className={panel}>
        <h2 className="text-lg font-semibold">Transfer instructions</h2>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="text-sm font-medium">
              Bank
              <input
                disabled={!loaded}
                className={field}
                maxLength={50}
                value={settings.bank}
                onChange={event => setSettings({ ...settings, bank: event.target.value })}
              />
            </label>
            <label className="text-sm font-medium">
              Account holder
              <input
                disabled={!loaded}
                className={field}
                maxLength={80}
                value={settings.accountTitle}
                onChange={event => setSettings({ ...settings, accountTitle: event.target.value })}
              />
            </label>
            <label className="text-sm font-medium">
              IBAN
              <input
                disabled={!loaded}
                className={field}
                maxLength={40}
                value={settings.accountNumber}
                onChange={event => setSettings({ ...settings, accountNumber: event.target.value })}
              />
            </label>
          </div>
          <label className="block max-w-xs text-sm font-medium">
            Reference rate · PKR per USD
            <input
              type="number"
              step="0.01"
              min="1"
              max="10000"
              disabled={!loaded}
              className={field}
              value={settings.usdRate || ''}
              onChange={event => setSettings({ ...settings, usdRate: Number(event.target.value) })}
            />
          </label>
          <label className="block text-sm font-medium">
            Impact update
            <textarea
              disabled={!loaded}
              rows={3}
              maxLength={600}
              className={field}
              value={settings.impactUpdate}
              onChange={event => setSettings({ ...settings, impactUpdate: event.target.value })}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              disabled={!loaded}
              checked={settings.enabled}
              onChange={event => setSettings({ ...settings, enabled: event.target.checked })}
            />
            Show these transfer details to signed-in students
          </label>
          <Button type="submit" disabled={!loaded || busy}>
            Save support settings
          </Button>
        </form>
      </section>
      {message && (
        <p role="status" className="text-sm text-success">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold">Receipt review</h2>
            <Button size="sm" variant="ghost" onClick={reloadQueue}>
              Refresh receipts
            </Button>
          </div>
          <label className="flex items-center gap-2 text-sm">
            Status
            <select
              className="rounded-lg border bg-background p-2"
              value={status}
              onChange={event => setStatus(event.target.value as SupportStatus)}
            >
              {statuses.map(value => (
                <option key={value} value={value}>
                  {value === 'pending' ? 'Under review' : value === 'confirmed' ? 'Verified' : 'Could not verify'}
                </option>
              ))}
            </select>
          </label>
        </div>
        {queueError ? (
          <p role="alert" className="text-sm text-destructive">
            {queueError}
          </p>
        ) : !queue ? (
          <p role="status" className="text-sm text-muted-foreground">
            Loading receipts…
          </p>
        ) : queue.length ? (
          <ul className="divide-y">
            {queue.map(receipt => (
              <li key={receipt.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-semibold">
                    {pkr(receipt.amount)} · {receipt.reference}
                  </p>
                  <p className="text-muted-foreground">
                    {new Date(receipt.createdAt).toLocaleDateString()} · {receipt.publicName ?? 'Anonymous on the Wall'}
                  </p>
                </div>
                {receipt.status === 'pending' && (
                  <Button variant="outline" onClick={() => setSelected(receipt)}>
                    Review receipt
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">There are no receipts in this view.</p>
        )}
      </section>
      <AdminSupportCases />
      {selected && (
        <ReviewDialog
          key={selected.id}
          receipt={selected}
          busy={busy}
          error={error}
          onClose={() => setSelected(undefined)}
          onReview={review}
        />
      )}
    </div>
  );
}

function ReviewDialog({
  receipt,
  busy,
  error,
  onClose,
  onReview,
}: {
  receipt: AdminReceipt;
  busy: boolean;
  error: string;
  onClose(): void;
  onReview(receipt: AdminReceipt, status: 'confirmed' | 'rejected'): void;
}) {
  const { url, loadError } = useProofImage(`/admin/support/receipts/${receipt.id}/proof`);

  return (
    <Dialog open onOpenChange={open => !open && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Verify transfer</DialogTitle>
          <DialogDescription>
            Match the amount and reference against the bank statement before approving. The uploaded image is removed after a
            decision.
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm font-medium">
          {pkr(receipt.amount)} · {receipt.reference}
        </p>
        {url ? (
          <img
            src={url}
            alt="Submitted transfer receipt"
            className="mx-auto max-h-[50dvh] max-w-full rounded-lg border object-contain"
          />
        ) : (
          <p role={loadError ? 'alert' : 'status'} className="text-sm text-muted-foreground">
            {loadError || 'Loading receipt image…'}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy || (!url && !loadError)} onClick={() => onReview(receipt, 'rejected')}>
            Could not verify
          </Button>
          <Button disabled={busy || !url} onClick={() => onReview(receipt, 'confirmed')}>
            Verify transfer
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
