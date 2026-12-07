import { useState } from 'react';
import { useBank } from '@/app/bank-shell';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Panel } from '@/features/dashboard/panel';
import { db, deleteTest } from '@/lib/db';
import { cn } from '@/lib/utils';

// Soft delete (deleted + new updatedAt) so the reset reaches the backup and other devices too.
const softDelete = async (table: 'cards' | 'decks' | 'reviews' | 'pages' | 'plans' | 'marks', bankId: string) => {
  const t = db.table(table);
  const rows = await t.where('bankId').equals(bankId).toArray();
  await t.bulkPut(rows.map(r => ({ ...r, deleted: true, updatedAt: Date.now() })));
};

const OPTIONS = {
  'Test Data': {
    what: 'all your tests, answers and performance data for this QBank. Your notes are kept.',
    run: async (bankId: string) => {
      for (const t of await db.tests.where('bankId').equals(bankId).toArray()) await deleteTest(t);
    },
  },
  Flashcards: {
    what: 'all your decks, flashcards and flashcard statistics for this QBank.',
    run: async (bankId: string) => {
      for (const t of ['cards', 'decks', 'reviews'] as const) await softDelete(t, bankId);
    },
  },
  'My Notebook': {
    what: 'every page of My Notebook for this QBank.',
    run: (bankId: string) => softDelete('pages', bankId),
  },
  'Medical Library': {
    what: 'your highlights, annotations and figure captures in the Medical Library for this QBank. Your notebook pages and flashcards are kept, and so is the book file on this device.',
    run: (bankId: string) => softDelete('marks', bankId),
  },
  'Study Planner': {
    what: 'your study plan for this QBank. Your tests are kept.',
    run: (bankId: string) => softDelete('plans', bankId),
  },
};
type Option = keyof typeof OPTIONS;

export function ResetPage() {
  const bank = useBank();
  const [tab, setTab] = useState<Option>('Test Data');
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<Option>();

  return (
    <div className="mx-auto max-w-3xl text-[#3c4a57]">
      <Panel>
        <div className="mb-5 flex gap-6 border-b text-sm">
          {(Object.keys(OPTIONS) as Option[]).map(o => (
            <button
              key={o}
              type="button"
              onClick={() => {
                setTab(o);
                setDone(undefined);
              }}
              className={cn('-mb-px border-b-2 border-transparent pb-2', tab === o && 'border-primary text-primary')}
            >
              {o}
            </button>
          ))}
        </div>
        <p className="text-sm">
          Resetting {tab} permanently deletes {OPTIONS[tab].what} This can't be undone.
        </p>
        <div className="mt-5 flex items-center gap-4">
          <Button variant="destructive" onClick={() => setConfirming(true)}>
            Reset {tab}
          </Button>
          {done === tab && <span className="text-sm text-correct">{tab} reset.</span>}
        </div>
      </Panel>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset {tab}?</AlertDialogTitle>
            <AlertDialogDescription>This permanently deletes {OPTIONS[tab].what} It can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => OPTIONS[tab].run(bank.id).then(() => setDone(tab))}>
              Reset
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
