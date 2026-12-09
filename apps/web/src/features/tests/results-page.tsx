import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Bookmark, Check, ChevronRight, ChevronUp, CircleMinus, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useBank } from '@/app/bank-shell';
import { PageSkeleton } from '@/components/skeleton';
import { COLORS, Donut, StatList } from '@/components/stats';
import { BarControls, type Bars, Breakdown, DEFAULT_BARS } from '@/features/performance/breakdown';
import { changes, type Row } from '@/features/performance/performance';
import { score } from '@/features/player/test-model';
import type { QuestionMeta as Question } from '@/lib/content';
import { useIndex } from '@/lib/content';
import { db, type TestItem, type TestRecord } from '@/lib/db';
import { useAnswerStats } from '@/lib/stats';
import { cn, groupBy } from '@/lib/utils';
import { modeLabels } from './pools';

const FILTERS = {
  All: () => true,
  Correct: (i: TestItem) => i.correct === true,
  Incorrect: (i: TestItem) => i.correct === false,
  Omitted: (i: TestItem) => i.correct === null,
  Marked: (i: TestItem) => i.marked,
};
const blue = 'text-primary hover:underline';
const secs = (ms: number | null) => (ms === null ? '-' : `${Math.round(ms / 1000)} sec`);

export function ResultsPage() {
  const bank = useBank();
  const { testId = '' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const questions = useIndex(bank.id);
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).toArray(), [bank.id]);
  const test = tests?.find(t => t.id === testId);

  if (!questions || !tests) return <PageSkeleton stats={false} />;
  if (!test) return <Navigate to={`/bank/${bank.id}/tests`} replace />;
  if (test.status !== 'completed') return <Navigate to={`/bank/${bank.id}/test/${test.id}`} replace />;

  const analysis = params.get('tab') === 'analysis';
  const byId = new Map(questions.map(q => [q.id, q]));
  // Opens the test in review mode at question n.
  const review = async (n = 0) => {
    await db.tests.update(test.id, { position: n });
    navigate(`/bank/${bank.id}/test/${test.id}`);
  };

  return (
    <div className="mx-auto max-w-6xl rounded-xl border border-[#e7eaec] bg-white p-5 text-sm text-[#3c4a57]">
      <div className="mb-5 flex flex-wrap items-center gap-6">
        {bank.testMode === 'forms' ? (
          <Link to="../performance" className={cn(blue, 'flex items-center gap-1 text-base')}>
            <ArrowLeft className="size-4" /> NBME Performance
          </Link>
        ) : (
          <Link to={`/bank/${bank.id}/tests`} className={cn(blue, 'flex items-center gap-1 text-base')}>
            <ArrowLeft className="size-4" /> Previous Tests
          </Link>
        )}
        <span className="text-lg font-light">Test Name: {test.name ?? '-'}</span>
        <button
          type="button"
          onClick={() => review()}
          className="ml-auto rounded bg-primary px-5 py-2 text-base text-white hover:bg-primary/90"
        >
          Review Test
        </button>
      </div>

      <div className="mb-6 flex items-end gap-2 border-b border-[#e7eaec]">
        {['Test Results', 'Test Analysis'].map((label, i) => (
          <button
            key={label}
            type="button"
            aria-pressed={analysis === (i === 1)}
            onClick={() => setParams(i ? { tab: 'analysis' } : {}, { replace: true })}
            className={cn(
              'px-6 py-2.5 text-lg',
              analysis === (i === 1) ? 'border-b-2 border-primary' : 'text-[#8d99a6] hover:text-[#3c4a57]',
            )}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto pb-3 text-xs text-[#8d99a6]">Test Id: {test.id.slice(0, 8)}</span>
      </div>

      {analysis ? <Analysis test={test} byId={byId} /> : <Results test={test} tests={tests} byId={byId} onOpen={review} />}
    </div>
  );
}

function Results({
  test,
  tests,
  byId,
  onOpen,
}: {
  test: TestRecord;
  tests: TestRecord[];
  byId: Map<string, Question>;
  onOpen(n: number): void;
}) {
  const [filter, setFilter] = useState<keyof typeof FILTERS>('All');
  const s = score(test);
  const statsOf = useAnswerStats(test.bankId, tests);
  const rows = test.items.map((it, n) => ({ it, n })).filter(({ it }) => FILTERS[filter](it));
  // Others' average score on this test's questions.
  const known = test.items.map(i => statsOf(i.qid)).filter(p => p.total);
  const avg = known.length ? Math.round(known.reduce((a, p) => a + p.correct, 0) / known.length) : null;

  return (
    <>
      <div className="mb-6 grid gap-8 md:grid-cols-[1fr_2fr]">
        <div>
          <h3 className="mb-4 text-base">Your Score</h3>
          <ScoreBar percent={s.percent} avg={avg} />
        </div>
        <div>
          <h3 className="mb-2 text-base">Test Settings</h3>
          <Setting label="Mode">{modeLabels(test).map(Chip)}</Setting>
          <Setting label="Question Pool">{Chip(test.pool ?? '-')}</Setting>
        </div>
      </div>

      <div className="mb-3 flex items-center justify-end gap-2">
        <label htmlFor="show">Show:</label>
        <select
          id="show"
          value={filter}
          onChange={e => setFilter(e.target.value as keyof typeof FILTERS)}
          className="border-b border-[#e5e6e7] py-1 outline-none"
        >
          {Object.keys(FILTERS).map(f => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-[#f3f3f4] text-left text-xs uppercase">
            <tr>
              {['', 'ID', 'Subjects', 'Systems', 'Topics', '% Correct Others', 'Time Spent', 'Average Time Spent', ''].map(
                (h, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed header
                  <th key={i} className="px-3 py-3 font-semibold">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ it, n }) => {
              const q = byId.get(it.qid);
              const others = statsOf(it.qid);
              return (
                <tr
                  key={it.qid}
                  onClick={() => onOpen(n)}
                  className="cursor-pointer border-b border-[#f1f1f1] hover:bg-[#e8f3fd]"
                >
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-1">
                      {it.correct === true ? (
                        <Check className="size-4 text-correct" aria-label="Correct" />
                      ) : it.correct === false ? (
                        <X className="size-4 text-incorrect" aria-label="Incorrect" />
                      ) : (
                        <CircleMinus className="size-4 text-omitted" aria-label="Omitted" />
                      )}
                      {it.marked && <Bookmark className="size-3.5 fill-[#f0ad4e] text-[#f0ad4e]" aria-label="Marked" />}
                    </span>
                  </td>
                  <td className={cn('px-3', blue)}>
                    {n + 1} - {it.qid}
                  </td>
                  <td className="px-3">{q?.subject ?? '-'}</td>
                  <td className="px-3">{q?.system ?? '-'}</td>
                  <td className="px-3">{q?.topic ?? '-'}</td>
                  <td className="px-3">{others.total ? `${others.correct}%` : '-'}</td>
                  <td className="px-3">{secs(it.timeMs)}</td>
                  <td className="px-3">{secs(others.timeMs)}</td>
                  <td className="px-3">
                    <ChevronRight className="size-4 text-[#8d99a6]" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Rows for one test: each question once, as answered in this test. */
function testRows(items: TestItem[], key: (i: TestItem) => string): Row[] {
  return Object.entries(groupBy(items, key)).map(([name, list = []]) => {
    const correct = list.filter(i => i.correct === true).length;
    const incorrect = list.filter(i => i.correct === false).length;
    return {
      name,
      total: list.length,
      used: list.length,
      correct,
      incorrect,
      omitted: list.length - correct - incorrect,
      score: Math.round((correct / list.length) * 100),
      peers: null,
    };
  });
}

function Analysis({ test, byId }: { test: TestRecord; byId: Map<string, Question> }) {
  const [bars, setBars] = useState<Bars>(DEFAULT_BARS);
  const s = score(test);
  const ch = changes(test.items);
  const of = (k: 'subject' | 'system') => (i: TestItem) => byId.get(i.qid)?.[k] ?? 'Unknown';

  return (
    <>
      <div className="mb-10 flex flex-wrap items-center gap-x-14 gap-y-6">
        <Donut
          parts={[
            { label: 'Correct', value: s.correct, color: COLORS.correct },
            { label: 'Incorrect', value: s.incorrect, color: COLORS.incorrect },
            { label: 'Omitted', value: s.omitted, color: COLORS.omitted },
          ]}
        />
        <StatList
          title="Your Score"
          rows={[
            ['Total Correct', s.correct],
            ['Total Incorrect', s.incorrect],
            ['Total Omitted', s.omitted],
          ]}
        />
        <StatList
          title="Answer Changes"
          rows={[
            ['Correct to Incorrect', ch.CI],
            ['Incorrect to Correct', ch.IC],
            ['Incorrect to Incorrect', ch.II],
          ]}
        />
      </div>
      <div className="mb-4 flex justify-end">
        <BarControls value={bars} onChange={setBars} usage={false} />
      </div>
      <Section title="Subjects">
        <Breakdown
          rows={testRows(test.items, of('subject'))}
          bars={bars}
          expand={name =>
            testRows(
              test.items.filter(i => of('subject')(i) === name),
              of('system'),
            )
          }
        />
      </Section>
      <Section title="Systems">
        <Breakdown
          rows={testRows(test.items, of('system'))}
          bars={bars}
          expand={name =>
            testRows(
              test.items.filter(i => of('system')(i) === name),
              of('subject'),
            )
          }
        />
      </Section>
    </>
  );
}

/** Collapsible section with a chevron, as on UWorld's Test Analysis. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="mb-8">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="mb-3 flex w-full items-center justify-between border-b border-[#e7eaec] pb-2 text-base"
      >
        {title}
        <ChevronUp className={cn('size-4 text-[#8d99a6] transition-transform', !open && 'rotate-180')} />
      </button>
      {open && children}
    </section>
  );
}

/** Score bar with your % above it and others' average marked below, as on UWorld's Test Results. */
function ScoreBar({ percent, avg }: { percent: number; avg: number | null }) {
  return (
    <div className="w-56 pb-8">
      <div className="relative mb-1 h-5" style={{ marginLeft: `${percent}%` }}>
        <span className="absolute -translate-x-1/2 text-sm font-semibold text-correct">{percent}%</span>
      </div>
      <div className="relative h-5 rounded-full bg-[#e9ecef]">
        <div className="h-full rounded-full bg-correct" style={{ width: `${Math.max(percent, 4)}%` }} />
        {avg !== null && (
          <div className="absolute top-0 h-full" style={{ left: `${avg}%` }}>
            <span className="absolute h-full w-px bg-[#bdbdbd]" />
            <span className="absolute top-7 -translate-x-1/2 rounded bg-[#f3f3f4] px-2 py-0.5 text-xs whitespace-nowrap text-[#8d99a6]">
              Avg: {avg}%
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

const Setting = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center justify-between border-b border-[#e7eaec] py-3">
    <span className="text-[#8d99a6]">{label}</span>
    <span className="flex gap-1.5">{children}</span>
  </div>
);

const Chip = (text: string) => (
  <span key={text} className="rounded-full bg-[#f3f3f4] px-3 py-0.5 text-xs text-[#8d99a6]">
    {text}
  </span>
);
