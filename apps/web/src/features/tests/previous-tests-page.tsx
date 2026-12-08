import { useLiveQuery } from 'dexie-react-hooks';
import { ChartNoAxesColumn, ChevronLeft, ChevronRight, CirclePlay, ListChecks, MoreVertical, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useBank } from '@/app/bank-shell';
import { useCompactLayout } from '@/app/mobile-navigation';
import { PageSkeleton } from '@/components/skeleton';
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { createTest, score } from '@/features/player/test-model';
import { useIndex } from '@/lib/content';
import { db, deleteTest, type TestRecord } from '@/lib/db';
import { cn } from '@/lib/utils';
import { modeLabels, nextName, oneOrMultiple } from './pools';

const PER_PAGE = 10;
const th = 'px-3 py-3 text-left text-xs font-semibold uppercase text-[#3c4a57]';
const icon = 'text-primary hover:text-primary/80';

export function PreviousTestsPage() {
  const bank = useBank();
  const navigate = useNavigate();
  const questions = useIndex(bank.id);
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).reverse().sortBy('createdAt'), [bank.id]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [renaming, setRenaming] = useState<TestRecord>();
  const [deleting, setDeleting] = useState<TestRecord>();
  const [picked, setPicked] = useState<TestRecord>();
  const compact = useCompactLayout();

  if (!questions || !tests) return <PageSkeleton stats={false} />;

  const byId = new Map(questions.map(q => [q.id, q]));
  const rows = tests.filter(t => (t.name ?? '').toLowerCase().includes(query.trim().toLowerCase()));
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const shown = rows.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
  const of = (t: TestRecord, key: 'subject' | 'system') => oneOrMultiple(t.items.flatMap(i => byId.get(i.qid)?.[key] ?? []));

  const retakeIncorrect = async (t: TestRecord) => {
    const wrong = t.items.filter(i => i.correct === false).flatMap(i => byId.get(i.qid) ?? []);
    const test = {
      ...createTest({ bankId: bank.id, mode: t.mode, timed: t.timeLimitMs !== null, questions: wrong }),
      name: nextName(tests),
      pool: 'Incorrect',
    };
    await db.tests.add(test);
    navigate(`/bank/${bank.id}/test/${test.id}`);
  };

  if (compact) {
    const go = (to: string) => {
      setPicked(undefined);
      navigate(to);
    };
    const option = 'flex min-h-12 w-full items-center px-2 text-left text-base text-[#212529] active:bg-[#f3f3f4]';
    return (
      <div className="-m-3 min-h-[calc(100%+1.5rem)] bg-white text-[#3c4a57]">
        <div className="flex min-h-14 items-center gap-3 border-b px-4">
          <span className="shrink-0 text-base">
            {rows.length} Total Test{rows.length === 1 ? '' : 's'}
          </span>
          <label className="ml-auto flex min-w-0 items-center gap-2">
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search tests by name"
              className="w-full min-w-0 py-1 text-right outline-none"
            />
            <Search className="size-5 shrink-0 text-[#5d6672]" />
          </label>
        </div>
        <ul>
          {rows.map(t => (
            <li key={t.id} className="border-b">
              <button type="button" onClick={() => setPicked(t)} className="flex w-full items-stretch text-left">
                <span className="grid w-24 shrink-0 place-items-center bg-[#f3f3f4] text-base">
                  {t.status === 'completed' ? `${score(t).percent}%` : '-'}
                </span>
                <span className="min-w-0 flex-1 px-3 py-3 text-[15px] leading-6 text-[#5d6672]">
                  <span className="block truncate">
                    {t.name ? `${t.name} - ` : ''}#{t.id.slice(0, 8)}
                  </span>
                  <span className="block">
                    {new Date(t.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                  <span className="block truncate">
                    {t.items.length} Qs - {modeLabels(t).join(' ')}
                    {t.pool ? `, ${t.pool}` : ''}
                  </span>
                </span>
                <ChevronRight className="mr-3 size-6 self-center text-primary" />
              </button>
            </li>
          ))}
          {!rows.length && (
            <li className="py-10 text-center text-[#8d99a6]">
              {tests.length ? 'No tests match your search.' : 'No tests yet. Create one from Create Test.'}
            </li>
          )}
        </ul>
        <Dialog open={!!picked} onOpenChange={o => !o && setPicked(undefined)}>
          <DialogContent className="max-w-[calc(100%-3rem)] gap-1 p-5">
            <DialogHeader className="text-left">
              <DialogTitle>Test {picked?.name}</DialogTitle>
              <p className="text-sm text-[#8d99a6]">Select an option for this test.</p>
            </DialogHeader>
            {picked && (
              <div className="mt-2">
                <button type="button" className={option} onClick={() => go(`/bank/${bank.id}/test/${picked.id}`)}>
                  {picked.status === 'completed' ? 'Start Review' : 'Resume Test'}
                </button>
                {picked.status === 'completed' && (
                  <>
                    <button type="button" className={option} onClick={() => go(`/bank/${bank.id}/tests/${picked.id}`)}>
                      Results
                    </button>
                    <button
                      type="button"
                      className={option}
                      onClick={() => go(`/bank/${bank.id}/tests/${picked.id}?tab=analysis`)}
                    >
                      Analysis
                    </button>
                  </>
                )}
                {picked.status === 'completed' && picked.items.some(i => i.correct === false) && (
                  <button
                    type="button"
                    className={option}
                    onClick={() => {
                      setPicked(undefined);
                      void retakeIncorrect(picked);
                    }}
                  >
                    Retake Incorrect
                  </button>
                )}
                <button
                  type="button"
                  className={option}
                  onClick={() => {
                    setRenaming(picked);
                    setPicked(undefined);
                  }}
                >
                  Edit Test Name
                </button>
                <button
                  type="button"
                  className={cn(option, 'text-destructive')}
                  onClick={() => {
                    setDeleting(picked);
                    setPicked(undefined);
                  }}
                >
                  Delete Test
                </button>
                <button
                  type="button"
                  className={cn(option, 'justify-center text-[#8d99a6]')}
                  onClick={() => setPicked(undefined)}
                >
                  Cancel
                </button>
              </div>
            )}
          </DialogContent>
        </Dialog>
        {renaming && <RenameDialog test={renaming} onClose={() => setRenaming(undefined)} />}
        <AlertDialog open={!!deleting} onOpenChange={o => !o && setDeleting(undefined)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete test {deleting?.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                Its answers, marks and highlights are removed from this device. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => deleting && deleteTest(deleting)}>
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl rounded-xl border border-[#e7eaec] bg-white p-5 text-sm text-[#3c4a57]">
      <div className="mb-4 flex justify-end">
        <label className="flex items-center border-b border-[#e5e6e7]">
          <input
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder="Search"
            aria-label="Search tests by name"
            className="w-48 py-1 outline-none"
          />
          <Search className="size-4 text-[#8d99a6]" />
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-[#f3f3f4]">
            <tr>
              {['Score', 'Name', 'Date Created', 'Mode', 'Q.Pool', 'Subjects', 'Systems', '# Qs', 'Actions'].map(h => (
                <th key={h} className={th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map(t => {
              const done = t.status === 'completed';
              const results = `/bank/${bank.id}/tests/${t.id}`;
              return (
                <tr key={t.id} className="border-b border-[#f1f1f1]">
                  <td className="px-3 py-3">
                    <span className="grid size-10 place-items-center rounded-full bg-[#e9ecef] text-xs">
                      {done ? `${score(t).percent}%` : '-'}
                    </span>
                  </td>
                  <td className="px-3">{t.name ?? '-'}</td>
                  <td className="px-3 whitespace-nowrap">
                    {new Date(t.createdAt).toLocaleDateString(undefined, { month: 'short', day: '2-digit', year: 'numeric' })}
                  </td>
                  <td className="px-3">{modeLabels(t).join(', ')}</td>
                  <td className="px-3">{t.pool ?? '-'}</td>
                  <td className="px-3">{of(t, 'subject')}</td>
                  <td className="px-3">{of(t, 'system')}</td>
                  <td className="px-3">{t.items.length}</td>
                  <td className="px-3">
                    <span className="flex items-center gap-3">
                      <Link to={`/bank/${bank.id}/test/${t.id}`} className={icon} title={done ? 'Review' : 'Resume'}>
                        <CirclePlay className="size-[18px]" />
                      </Link>
                      {done && (
                        <>
                          <Link to={results} className={icon} title="Results">
                            <ListChecks className="size-[18px]" />
                          </Link>
                          <Link to={`${results}?tab=analysis`} className={icon} title="Analysis">
                            <ChartNoAxesColumn className="size-[18px]" />
                          </Link>
                        </>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger className={icon} aria-label="More actions">
                          <MoreVertical className="size-[18px]" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setRenaming(t)}>Rename</DropdownMenuItem>
                          {done && t.items.some(i => i.correct === false) && (
                            <DropdownMenuItem onSelect={() => retakeIncorrect(t)}>Retake incorrect</DropdownMenuItem>
                          )}
                          <DropdownMenuItem onSelect={() => navigator.clipboard.writeText(t.id)}>Copy test ID</DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(t)}>
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </span>
                  </td>
                </tr>
              );
            })}
            {!shown.length && (
              <tr>
                <td colSpan={9} className="py-10 text-center text-[#8d99a6]">
                  {tests.length ? 'No tests match your search.' : 'No tests yet. Create one from Create Test.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center justify-end gap-4 text-xs text-[#8d99a6]">
        {rows.length ? `${page * PER_PAGE + 1} - ${page * PER_PAGE + shown.length} of ${rows.length}` : '0 of 0'}
        <button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}>
          <ChevronLeft className="size-4" />
        </button>
        <button type="button" aria-label="Next page" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
          <ChevronRight className="size-4" />
        </button>
      </div>

      {renaming && <RenameDialog test={renaming} onClose={() => setRenaming(undefined)} />}
      <AlertDialog open={!!deleting} onOpenChange={o => !o && setDeleting(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete test {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its answers, marks and highlights are removed from this device. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => deleting && deleteTest(deleting)}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RenameDialog({ test, onClose }: { test: TestRecord; onClose(): void }) {
  const [name, setName] = useState(test.name ?? '');
  const save = async () => {
    if (name.trim()) await db.tests.update(test.id, { name: name.trim().slice(0, 60) });
    onClose();
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename test</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={e => {
            e.preventDefault();
            save();
          }}
        >
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            maxLength={60}
            aria-label="Test name"
            className="w-full rounded border border-[#e5e6e7] px-3 py-2"
          />
          <DialogFooter className="mt-4">
            <button type="submit" className="rounded bg-primary px-4 py-2 text-white">
              Save
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
