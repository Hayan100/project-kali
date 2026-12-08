import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronUp, Printer } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useBank } from '@/app/bank-shell';
import { useCompactLayout } from '@/app/mobile-navigation';
import { PageSkeleton } from '@/components/skeleton';
import { COLORS, Donut, Dot, Pill, StatList } from '@/components/stats';
import { APP_NAME } from '@/lib/brand';
import { useIndex } from '@/lib/content';
import { db } from '@/lib/db';
import { percents, rank, usePeers } from '@/lib/stats';
import { cn, printPage } from '@/lib/utils';
import { ordinal } from './breakdown';
import { NbmePerformancePage } from './nbme-performance';
import { performance } from './performance';

/** Everything the three Performance pages read. */
export function usePerformance() {
  const bank = useBank();
  const questions = useIndex(bank.id);
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).toArray(), [bank.id]);
  const peers = usePeers(bank.id, tests);
  if (!questions || !tests) return null;
  const p = performance(tests, questions, qid => {
    const s = percents(peers?.q[qid]);
    return s.total ? s.correct : null;
  });
  return { p, hist: peers?.h ?? {}, peers, questions, tests };
}

/** White page card with a title row and Print, as on UWorld's performance pages. Phones get a plain full-width page. */
export function Sheet({ title, children }: { title?: ReactNode; children: ReactNode }) {
  const bank = useBank();
  if (useCompactLayout())
    return (
      <div className="-m-3 min-h-[calc(100%+1.5rem)] bg-white px-4 py-4 text-sm text-[#212529]">
        <div className="mb-4 hidden items-end justify-between border-b-2 border-[#1b1c20] pb-2 print:flex">
          <img src="/logo.webp" alt={APP_NAME} className="h-8 w-auto" />
          <div className="text-right text-xs">
            <div className="font-semibold uppercase">{bank.name}</div>
            <div>Printed {new Date().toLocaleDateString(undefined, { dateStyle: 'medium' })}</div>
          </div>
        </div>
        <div className="-mx-4 -mt-4 mb-4 flex items-end border-b pr-3 print:hidden">
          <div className="min-w-0 flex-1 overflow-x-auto px-2 pt-2 text-[15px]">{title}</div>
          <button type="button" onClick={printPage} className="flex min-h-11 shrink-0 items-center gap-1.5 text-primary">
            <Printer className="size-5" /> Print
          </button>
        </div>
        {children}
      </div>
    );
  return (
    <div className="mx-auto max-w-6xl rounded border border-[#e7eaec] bg-white px-10 py-8 text-sm text-[#212529] print:max-w-none print:border-0 print:p-0">
      <div className="mb-6 hidden items-end justify-between border-b-2 border-[#1b1c20] pb-3 print:flex">
        <img src="/logo.webp" alt={APP_NAME} className="h-10 w-auto" />
        <div className="text-right text-xs leading-5">
          <div className="font-semibold uppercase">{bank.name}</div>
          <div>Printed {new Date().toLocaleDateString(undefined, { dateStyle: 'medium' })}</div>
        </div>
      </div>
      <div className="mb-8 flex items-center justify-between border-b border-[#e7eaec] pb-2">
        <div className="text-base">{title}</div>
        <button type="button" onClick={printPage} className="flex items-center gap-1.5 text-primary hover:underline print:hidden">
          <Printer className="size-5" /> Print
        </button>
      </div>
      {children}
    </div>
  );
}

/** A section that folds, as on UWorld's phone pages. */
export function Fold({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <details open className="group border-b border-[#e7eaec] last:border-0">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between border-b border-[#e7eaec] text-lg text-[#212529] [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronUp className="size-5 text-[#8d99a6] transition-transform group-not-open:rotate-180" />
      </summary>
      <div className="py-2 pl-4">{children}</div>
    </details>
  );
}

/** The phone pages' Statistics | Usage style switch. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly NoInfer<T>[];
  onChange(v: T): void;
}) {
  return (
    <div role="tablist" className="mx-auto flex w-fit rounded-full bg-[#eef0f3] p-1">
      {options.map(o => (
        <button
          key={o}
          type="button"
          role="tab"
          aria-selected={o === value}
          onClick={() => onChange(o)}
          className={cn(
            'min-h-9 rounded-full px-4 text-[15px] text-[#5d6672]',
            o === value && 'bg-white text-[#212529] shadow-sm',
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

const Rows = ({ rows }: { rows: [ReactNode, ReactNode][] }) =>
  rows.map(([label, value], i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: fixed rows
    <div key={i} className="flex min-h-10 items-center justify-between gap-3 pr-1 text-[15px] text-[#4a4a4a]">
      {label}
      <Pill>{value}</Pill>
    </div>
  ));

const secs = (ms: number | null) => (ms === null ? '-' : Math.round(ms / 1000));

export function PerformancePage() {
  return useBank().testMode === 'forms' ? <NbmePerformancePage /> : <QBankPerformance />;
}

function QBankPerformance() {
  const data = usePerformance();
  const compact = useCompactLayout();
  const [tab, setTab] = useState<'Statistics' | 'Usage'>('Statistics');
  if (!data) return <PageSkeleton />;
  const { p, hist, peers } = data;
  const o = p.overall;
  const mine = rank(hist.all, o.score);
  const median = mine && rank(hist.all, mine.median);
  // Others' average time over every timed answer in the bank.
  const all = Object.values(peers?.q ?? {});
  const nt = all.reduce((s, c) => s + (c.nt ?? 0), 0);
  const othersMs = nt ? all.reduce((s, c) => s + (c.t ?? 0), 0) / nt : null;

  const score: [ReactNode, ReactNode][] = [
    ['Total Correct', o.correct],
    ['Total Incorrect', o.incorrect],
    ['Total Omitted', o.omitted],
  ];
  const changes: [ReactNode, ReactNode][] = [
    ['Correct to Incorrect', p.changes.CI],
    ['Incorrect to Correct', p.changes.IC],
    ['Incorrect to Incorrect', p.changes.II],
  ];
  const usage: [ReactNode, ReactNode][] = [
    ['Used Questions', o.used],
    ['Unused Questions', o.total - o.used],
    ['Total Questions', o.total],
  ];
  const count: [ReactNode, ReactNode][] = [
    ['Tests Created', p.tests.created],
    ['Tests Completed', p.tests.completed],
    ['Suspended Tests', p.tests.suspended],
  ];
  const percentile: [ReactNode, ReactNode][] = [
    [
      <span key="y" className="flex items-center gap-3">
        <Dot color={COLORS.correct} /> Your Score ({ordinal(mine?.percentile ?? null)} rank)
      </span>,
      o.score === null ? '-' : `${o.score}%`,
    ],
    [
      <span key="m" className="flex items-center gap-3">
        <Dot color={COLORS.used} /> Median Score ({ordinal(median?.percentile ?? null)} rank)
      </span>,
      mine ? `${mine.median}%` : '-',
    ],
    ['Your Average Time Spent (sec)', secs(p.avgTimeMs)],
    ["Other's Average Time Spent (sec)", secs(othersMs)],
  ];
  const scoreDonut = (
    <Donut
      parts={[
        { label: 'Correct', value: o.correct, color: COLORS.correct },
        { label: 'Incorrect', value: o.incorrect, color: COLORS.incorrect },
        { label: 'Omitted', value: o.omitted, color: COLORS.omitted },
      ]}
    />
  );
  const usageDonut = (
    <Donut
      parts={[
        { label: 'Used', value: o.used, color: COLORS.used },
        { label: 'Unused', value: o.total - o.used, color: '#757575' },
      ]}
    />
  );

  if (compact)
    return (
      <Sheet>
        <Segmented<typeof tab> value={tab} options={['Statistics', 'Usage']} onChange={setTab} />
        <div className="my-5 flex justify-center">{tab === 'Statistics' ? scoreDonut : usageDonut}</div>
        {tab === 'Statistics' ? (
          <>
            <Fold title="Your Score">
              <Rows rows={score} />
            </Fold>
            <Fold title="Answer Changes">
              <Rows rows={changes} />
            </Fold>
            <Fold title="Percentile Rank">
              <BellCurve you={mine?.percentile ?? null} median={median?.percentile ?? null} />
              <Rows rows={percentile} />
            </Fold>
          </>
        ) : (
          <>
            <Fold title="QBank Usage">
              <Rows rows={usage} />
            </Fold>
            <Fold title="Test Count">
              <Rows rows={count} />
            </Fold>
          </>
        )}
      </Sheet>
    );

  return (
    <Sheet title="Statistics">
      <div className="space-y-14">
        <div className="flex flex-wrap items-center gap-x-14 gap-y-8">
          {scoreDonut}
          <StatList title="Your Score" rows={score} />
          <StatList title="Answer Changes" rows={changes} />
        </div>

        <div className="flex flex-wrap items-center gap-x-14 gap-y-8">
          {usageDonut}
          <StatList title="QBank Usage" rows={usage} />
          <StatList title="Test Count" rows={count} />
        </div>

        <div className="flex flex-wrap items-end gap-x-14 gap-y-8">
          <div className="min-w-80 flex-[2]">
            <BellCurve you={mine?.percentile ?? null} median={median?.percentile ?? null} />
          </div>
          <StatList title="Percentile Rank" rows={percentile} />
        </div>
      </div>
    </Sheet>
  );
}

/** Inverse of the normal CDF (Winitzki's approximation), for placing a percentile on the bell curve. */
function probit(p: number) {
  const x = 2 * Math.min(Math.max(p, 0.01), 0.99) - 1;
  const a = 0.147;
  const l = Math.log(1 - x * x);
  const t = 2 / (Math.PI * a) + l / 2;
  return Math.SQRT2 * Math.sign(x) * Math.sqrt(Math.sqrt(t * t - l / a) - t);
}

/** UWorld-style bell curve: the median's percentile as a line at the peak, yours as a dot on the curve. */
function BellCurve({ you, median }: { you: number | null; median: number | null }) {
  const W = 600;
  const H = 200;
  const base = H - 20;
  const sd = W / 7;
  const x = (z: number) => W / 2 + z * sd;
  const y = (z: number) => base - (base - 30) * Math.exp(-(z * z) / 2);
  const curve = Array.from({ length: 121 }, (_, i) => -3 + i / 20)
    .map((z, i) => `${i ? 'L' : 'M'}${x(z).toFixed(1)},${y(z).toFixed(1)}`)
    .join(' ');
  const zy = you === null ? null : probit(you / 100);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full"
      role="img"
      aria-label={`Percentile rank: you ${ordinal(you)}, median ${ordinal(median)}`}
    >
      <path d={curve} fill="none" stroke="#bdbdbd" strokeWidth={2} />
      {median !== null && (
        <>
          <line x1={x(0)} x2={x(0)} y1={y(0)} y2={base} stroke={COLORS.used} strokeWidth={1.5} />
          <text x={x(0)} y={y(0) - 8} textAnchor="middle" className="fill-[#4a4a4a] text-[13px]">
            {ordinal(median)}
          </text>
        </>
      )}
      {zy !== null && (
        <>
          <text x={x(zy)} y={y(zy) - 12} textAnchor="middle" className="fill-[#4a4a4a] text-[13px]">
            {ordinal(you)}
          </text>
          <circle cx={x(zy)} cy={y(zy)} r={6} fill={COLORS.correct} stroke="#fff" strokeWidth={2} />
        </>
      )}
      {median === null && (
        <text x={W / 2} y={base - 60} textAnchor="middle" className="fill-[#8d99a6] text-[14px]">
          Ranks appear once enough students have answered.
        </text>
      )}
    </svg>
  );
}
