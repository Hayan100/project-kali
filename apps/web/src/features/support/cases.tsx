import { type SupportSpending, spendingCategories } from '@app/core';
import { BookOpen, FileImage } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { pkr } from './format';
import { useProofImage } from './proof-image';

export function SupportCases({ cases, spent }: { cases: SupportSpending[]; spent: number }) {
  const [selected, setSelected] = useState<SupportSpending>();
  return (
    <section id="student-support-cases" className="scroll-mt-6 rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <BookOpen className="size-5 text-primary" aria-hidden="true" /> Student support cases
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            See how contributions helped students afford education in Pakistan.
          </p>
        </div>
        {cases.length > 0 && (
          <div className="rounded-lg bg-muted px-3 py-2">
            <span className="block text-lg font-semibold tabular-nums">{pkr(spent)}</span>
            <span className="text-xs text-muted-foreground">Documented student support</span>
          </div>
        )}
      </div>
      {cases.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Completed student support cases and their proof will appear here.</p>
      ) : (
        <ul className="mt-2 divide-y">
          {cases.map(entry => (
            <li key={entry.id} className="space-y-2 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">{entry.title}</h3>
                <span className="font-semibold tabular-nums">{pkr(entry.amount)}</span>
              </div>
              <p className="text-sm text-muted-foreground">
                {spendingCategories[entry.category]} · <time dateTime={entry.spentOn}>{formatCaseDate(entry.spentOn)}</time>
              </p>
              <p className="text-sm leading-relaxed whitespace-pre-line">{entry.summary}</p>
              <Button variant="outline" size="sm" onClick={() => setSelected(entry)}>
                <FileImage aria-hidden="true" /> View redacted proof
              </Button>
            </li>
          ))}
        </ul>
      )}
      {selected && <CaseProofDialog key={selected.id} entry={selected} onClose={() => setSelected(undefined)} />}
    </section>
  );
}

export const formatCaseDate = (day: string) =>
  new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(day));

export function CaseProofDialog({ entry, onClose }: { entry: SupportSpending; onClose(): void }) {
  const { url, loadError } = useProofImage(`/support/spending/${entry.id}/proof`);
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{entry.title}</DialogTitle>
          <DialogDescription>Redacted proof of {pkr(entry.amount)} in student support.</DialogDescription>
        </DialogHeader>
        {url ? (
          <img
            src={url}
            alt="Redacted proof of student support"
            className="mx-auto max-h-[65dvh] max-w-full rounded-md border object-contain"
          />
        ) : (
          <p role={loadError ? 'alert' : 'status'} className="text-sm text-muted-foreground">
            {loadError || 'Loading proof…'}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
