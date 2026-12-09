import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, FilePlus2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { nbmeBank, useBank } from '@/app/bank-shell';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { createTest } from '@/features/player/test-model';
import { remote } from '@/lib/api';
import { type QuestionMeta, useQuestionIndex } from '@/lib/content';
import { db, type TestRecord } from '@/lib/db';
import { useDownloads } from '@/lib/downloads';
import { cn } from '@/lib/utils';
import { inPools, nextName, POOLS, type Pool, pick, questionPools } from '../tests/pools';
import { MIN_ANSWERED, nbmeBySystem, type Recommendation, recommendations } from './recommend';

const label = (r: Recommendation) => `${r.subject} (${r.system})`;

/** UWorld's Study Recommendations table. `limit` rows on the dashboard; all of them under Reports. */
type Props = { questions: QuestionMeta[]; tests: TestRecord[]; limit?: number };

export function StudyRecommendations(props: Props) {
  const bank = useBank();
  const nbme = nbmeBank(bank);
  const { state } = useDownloads();
  // NBME Basis needs the NBME forms on this device; without them the column shows "-".
  const ready = nbme && nbme.id !== bank.id && (!remote || state[nbme.id] !== undefined);
  return ready ? <WithNbme bankId={nbme.id} {...props} /> : <Table {...props} />;
}

function WithNbme({ bankId, ...props }: Props & { bankId: string }) {
  const { questions } = useQuestionIndex(bankId);
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bankId).toArray(), [bankId]);
  return <Table {...props} basis={questions && tests ? nbmeBySystem(tests, questions) : undefined} />;
}

function Table({ questions, tests, limit, basis }: Props & { basis?: Map<string, number> }) {
  const bank = useBank();
  const [open, setOpen] = useState<Recommendation>();
  const all = recommendations(bank.exam, tests, questions, basis);
  const rows = limit ? all.slice(0, limit) : all;

  if (!rows.length)
    return (
      <p className="py-6 text-center text-sm text-[#8d99a6]">
        Answer a few questions and the areas to study first show up here.{' '}
        <Link to={`/bank/${bank.id}/create`} className="text-primary hover:underline">
          Create a test
        </Link>
      </p>
    );

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm md:min-w-[560px]">
          <thead className="text-left text-[#3c4a57]">
            <tr className="border-b">
              <th className="py-3 pr-3 font-semibold">Systems</th>
              <th className="px-2 py-3 font-semibold md:px-3">
                <span className="hidden md:inline">Your </span>Score
              </th>
              <th
                className="hidden px-3 py-3 font-semibold md:table-cell"
                title="Your score in this system on completed NBME exams"
              >
                NBME Basis
              </th>
              <th
                className="hidden px-3 py-3 font-semibold md:table-cell"
                title="Share of the real exam, from the USMLE content outline"
              >
                Exam Weightage
              </th>
              <th
                className="px-3 py-3 font-semibold"
                title={`Study the lowest rank first. Ranked after ${MIN_ANSWERED} answered questions.`}
              >
                <span className="md:hidden">Rank</span>
                <span className="hidden md:inline">Priority Rank</span>
              </th>
              <th className="py-3 pl-3 text-right font-semibold">
                <span className="sr-only md:not-sr-only">Create Test</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={label(r)} className="border-b border-[#f1f1f1] last:border-0">
                <td className="py-3 pr-3 md:max-w-[18rem] md:truncate" title={label(r)}>
                  {label(r)}
                </td>
                <td className="px-3 py-3 font-semibold">{r.score}%</td>
                <td className="hidden px-3 py-3 md:table-cell">{r.nbme === null ? '-' : `${r.nbme}%`}</td>
                <td className="hidden px-3 py-3 md:table-cell">{r.weight?.label ?? '-'}</td>
                <td className="px-3 py-3">{r.rank ?? '-'}</td>
                <td className="py-3 pl-3 text-right">
                  <button
                    type="button"
                    onClick={() => setOpen(r)}
                    aria-label={`Create a test on ${label(r)}`}
                    title="Create a test"
                    className="rounded p-1 text-primary hover:bg-accent"
                  >
                    <FilePlus2 className="size-[18px]" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {limit && (
        <Link
          to={`/bank/${bank.id}/performance/reports?tab=recommend`}
          className="mt-4 flex items-center justify-end text-sm text-primary hover:underline"
        >
          Click here to view the complete breakdown <ChevronRight className="size-4" />
        </Link>
      )}
      {open && <QuickTest row={open} questions={questions} tests={tests} onClose={() => setOpen(undefined)} key={label(open)} />}
    </>
  );
}

/** Create Test for one subject (system): mode, question pool, topics and how many. */
function QuickTest({
  row,
  questions,
  tests,
  onClose,
}: {
  row: Recommendation;
  questions: QuestionMeta[];
  tests: TestRecord[];
  onClose: () => void;
}) {
  const bank = useBank();
  const navigate = useNavigate();
  const [tutor, setTutor] = useState(true);
  const [timed, setTimed] = useState(false);
  const [pools, setPools] = useState<Pool[]>(['unused', 'incorrect']);
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const poolsOf = questionPools(tests);
  const area = questions.filter(q => q.subject === row.subject && q.system === row.system);
  const counts = Object.fromEntries(POOLS.map(p => [p, area.filter(q => poolsOf(q.id).has(p)).length]));
  const inPool = area.filter(inPools(poolsOf, pools));
  const topics = [...new Set(inPool.map(q => q.topic).filter(Boolean))].sort() as string[];
  const chosen = topic ? inPool.filter(q => q.topic === topic) : inPool;
  const limit = chosen.length;
  const n = Number(count);
  const valid = Number.isSafeInteger(n) && n > 0 && n <= limit;

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const test = {
        ...createTest({ bankId: bank.id, mode: tutor ? 'tutor' : 'timed', timed, questions: pick(chosen, n) }),
        name: nextName(tests),
        pool: pools.map(p => p[0].toUpperCase() + p.slice(1)).join(', '),
      };
      await db.tests.add(test);
      navigate(`/bank/${bank.id}/test/${test.id}`);
    } catch {
      setError('Could not save the test on this device. Try again.');
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg text-[#3c4a57]">
        <div>
          <DialogTitle className="text-lg">Create Test</DialogTitle>
          <DialogDescription className="text-xs">{label(row)}</DialogDescription>
        </div>
        <form onSubmit={create} noValidate className="space-y-5 text-sm">
          <fieldset>
            <legend className="mb-2 font-semibold">Test Mode</legend>
            <div className="flex gap-6">
              <Toggle label="Tutor" checked={tutor} onChange={setTutor} />
              <Toggle label="Timed" checked={timed} onChange={setTimed} />
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 font-semibold">Question Pool</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {POOLS.map(p => (
                <label key={p} className="flex cursor-pointer items-center gap-2 capitalize">
                  <input
                    type="checkbox"
                    checked={pools.includes(p)}
                    onChange={e => setPools(e.target.checked ? [...pools, p] : pools.filter(x => x !== p))}
                    className="size-4 accent-primary"
                  />
                  {p}
                  <span className="rounded-full border px-1.5 text-xs text-primary">{counts[p]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {topics.length > 1 && (
            <label className="block">
              <span className="mb-2 block font-semibold">Categories</span>
              <select
                value={topic}
                onChange={e => setTopic(e.target.value)}
                className="w-full rounded border border-[#e5e6e7] bg-white p-2"
              >
                <option value="">All available categories</option>
                {topics.map(t => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          )}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="flex items-center gap-3">
              <span className="font-semibold">No. of Questions</span>
              <input
                inputMode="numeric"
                value={count}
                onChange={e => setCount(e.target.value.replace(/\D/g, ''))}
                aria-invalid={count !== '' && !valid}
                className={cn('w-16 rounded border p-2 text-center', count !== '' && !valid && 'border-destructive')}
              />
              <span className="text-xs text-[#8d99a6]">
                Max <span className="rounded-full border px-1.5 text-primary">{limit}</span>
              </span>
            </label>
            <button
              type="submit"
              disabled={!valid || busy}
              className="rounded bg-primary px-5 py-2 font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Creating…' : 'Create Test'}
            </button>
          </div>
          {error && <p className="text-destructive">{error}</p>}
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = `quick-${label}`;
  return (
    <span className="flex items-center gap-2">
      <Switch id={id} checked={checked} onCheckedChange={onChange} className="data-[state=checked]:bg-primary" />
      <label htmlFor={id} className="cursor-pointer">
        {label}
      </label>
    </span>
  );
}
