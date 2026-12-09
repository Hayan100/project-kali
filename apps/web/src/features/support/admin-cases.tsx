import { SUPPORT_PROOF_BYTES, type SupportSpending, spendingCategories } from '@app/core';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useAdmin } from '@/features/admin/admin-api';
import { api } from '@/lib/api';
import { CaseProofDialog, formatCaseDate } from './cases';
import { pkr } from './format';

const field = 'mt-1.5 block w-full rounded-lg border bg-background px-3 py-2 text-sm';
export function AdminSupportCases() {
  const { data, error: problem, reload } = useAdmin<SupportSpending[]>('/admin/support/spending');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<SupportSpending>();
  const [removing, setRemoving] = useState('');

  const publish = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const amount = String(fields.get('amount') ?? '').trim();
    const proof = fields.get('proof');
    setError('');
    setMessage('');
    if (
      !/^\d{1,7}(?:\.\d{1,2})?$/.test(amount) ||
      Number(amount) <= 0 ||
      !(proof instanceof File) ||
      !proof.size ||
      proof.size > SUPPORT_PROOF_BYTES
    ) {
      setError('Enter a PKR amount and add a redacted proof image up to 750 KB.');
      return;
    }
    fields.set('amount', String(Math.round(Number(amount) * 100)));
    setBusy(true);
    try {
      const response = await api('/admin/support/spending', { method: 'POST', body: fields });
      if (!response.ok) throw new Error('Could not publish this case.');
      form.reset();
      setMessage('Student support case published.');
      reload();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const unpublish = async (id: string) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await api(`/admin/support/spending/${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Could not unpublish this case.');
      setRemoving('');
      setMessage('Case and proof removed from the student page.');
      reload();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">Student support cases</h2>
      <p className="text-sm text-muted-foreground">
        Publish the amount covered by contributions after you’ve helped a student. Explain what they needed and how the support
        was used.
      </p>
      <form onSubmit={publish} className="space-y-4">
        <label className="block text-sm font-medium">
          Case title
          <input
            name="title"
            className={field}
            required
            minLength={3}
            maxLength={120}
            placeholder="Exam registration fee for a student"
          />
        </label>
        <label className="block text-sm font-medium">
          Case story
          <textarea
            name="summary"
            className={field}
            required
            rows={3}
            minLength={15}
            maxLength={600}
            placeholder="Describe the need and what the support paid for. Leave out identifying details."
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-medium">
            Category
            <select name="category" className={field}>
              {Object.entries(spendingCategories).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Amount in PKR
            <input name="amount" inputMode="decimal" required className={field} />
          </label>
          <label className="text-sm font-medium">
            Date paid
            <input name="spentOn" type="date" required className={field} />
          </label>
        </div>
        <label className="block text-sm font-medium">
          Redacted proof
          <input
            name="proof"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            required
            className={field}
            aria-describedby="case-redaction"
          />
        </label>
        <p id="case-redaction" className="text-sm text-muted-foreground">
          Cover names, phone numbers, student IDs, signatures, account details and any information that could identify the
          student.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input className="mt-1" name="redacted" type="checkbox" required />
          This story and proof are redacted and ready to show to signed-in students.
        </label>
        <Button type="submit" disabled={busy}>
          Publish student support case
        </Button>
      </form>
      {(error || problem) && (
        <p role="alert" className="text-sm text-destructive">
          {error || problem}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-success">
          {message}
        </p>
      )}
      <ul className="divide-y">
        {data?.map(entry => (
          <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div>
              <p className="font-medium">{entry.title}</p>
              <p className="text-muted-foreground">
                {pkr(entry.amount)} · {formatCaseDate(entry.spentOn)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setViewing(entry)}>
                View proof
              </Button>
              {removing === entry.id ? (
                <>
                  <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => void unpublish(entry.id)}>
                    Remove case and proof
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setRemoving('')}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button type="button" size="sm" variant="ghost" onClick={() => setRemoving(entry.id)}>
                  Unpublish
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {viewing && <CaseProofDialog key={viewing.id} entry={viewing} onClose={() => setViewing(undefined)} />}
    </section>
  );
}
