import { Bookmark } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { TestRecord } from '@/lib/db';
import { cn } from '@/lib/utils';
import { usePlayer } from './player-store';

export function EndBlockDialog({ test, onEnd, children }: { test: TestRecord; onEnd(): void; children: ReactNode }) {
  const unanswered = test.items.filter(i => !i.selected).length;
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Exit test?</AlertDialogTitle>
          <AlertDialogDescription>
            {unanswered ? `You have ${unanswered} unanswered question${unanswered > 1 ? 's' : ''}. ` : ''}Ending the test opens
            the results. Unanswered questions count as omitted.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep testing</AlertDialogCancel>
          <AlertDialogAction onClick={onEnd}>End test</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// UWorld look: the "1/10" button opens this list of questions.
export function NavigatorDialog({
  test,
  open,
  onOpenChange,
}: {
  test: TestRecord;
  open: boolean;
  onOpenChange(v: boolean): void;
}) {
  const goTo = usePlayer(s => s.goTo);
  const done = test.status === 'completed';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 font-[Arial,sans-serif] sm:max-w-2xl">
        <DialogHeader className="border-b bg-[#f2f3f5] px-4 py-3">
          <DialogTitle className="font-normal">Navigator</DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto text-sm">
          <table className="w-full">
            <thead className="sticky top-0 bg-white text-left">
              <tr>
                <th className="px-4 py-2 font-normal">Question</th>
                <th className="px-4 py-2 font-normal">Status</th>
                {done && <th className="px-4 py-2 font-normal">Result</th>}
              </tr>
            </thead>
            <tbody>
              {test.items.map((it, i) => (
                <tr
                  key={it.qid}
                  onClick={() => {
                    goTo(i);
                    onOpenChange(false);
                  }}
                  className={cn('cursor-pointer hover:bg-[#e8f3fd]', i === test.position && 'bg-[#e8f3fd]')}
                >
                  <td className="px-4 py-2.5">
                    {i + 1} - #{it.qid} {it.marked && <Bookmark className="inline size-3.5 fill-primary text-primary" />}
                  </td>
                  <td className={cn('px-4 py-2.5', it.selected ? 'text-muted-foreground' : 'text-destructive')}>
                    {it.selected ? 'Complete' : 'Incomplete'}
                  </td>
                  {done && (
                    <td className={cn('px-4 py-2.5', it.correct ? 'text-success' : 'text-destructive')}>
                      {it.correct === null ? 'Omitted' : it.correct ? 'Correct' : 'Incorrect'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
