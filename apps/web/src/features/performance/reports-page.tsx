import { FilePlus2, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useBank } from '@/app/bank-shell';
import { PageSkeleton } from '@/components/skeleton';
import { rank } from '@/lib/stats';
import { cn } from '@/lib/utils';
import { BarControls, type Bars, Breakdown, DEFAULT_BARS } from './breakdown';
import type { Group, Row } from './performance';
import { Sheet, usePerformance } from './performance-page';

type Tab = Group | 'recommend';
const TABS: [Tab, string][] = [
  ['subject', 'Subjects'],
  ['system', 'Systems'],
  ['topic', 'Topics'],
  ['recommend', 'Study Recommendations'],
];
const HIST: Partial<Record<Group, string>> = { subject: 'sub', system: 'sys' }; // topics have no ranks: too many to keep histograms for
const OTHER: Partial<Record<Group, Group>> = { subject: 'system', system: 'subject' }; // what a row opens into

export function ReportsPage() {
  const data = usePerformance();
  const [tab, setTab] = useState<Tab>('subject');
  const [query, setQuery] = useState('');
  const [bars, setBars] = useState<Bars>(DEFAULT_BARS);
  if (!data) return <PageSkeleton stats={false} />;
  const { p, hist } = data;

  const tabs = (
    <div className="flex">
      {TABS.map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={tab === key}
          onClick={() => setTab(key)}
          className={cn('-mb-[9px] px-3 py-2', tab === key ? 'border-b-2 border-primary' : 'text-[#4a4a4a] hover:text-[#212529]')}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (tab === 'recommend') return <Sheet title={tabs}>{<Recommendations rows={p.report('system')} />}</Sheet>;

  const rows = p.report(tab).filter(r => r.name.toLowerCase().includes(query.toLowerCase()));
  const scores = new Map(rows.map(r => [r.name, r.score]));
  const h = HIST[tab];
  const other = OTHER[tab];

  return (
    <Sheet title={tabs}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <BarControls value={bars} onChange={setBars} />
        <label className="flex w-64 items-center border-b border-[#ccc] print:hidden">
          <input
            type="search"
            placeholder="Search"
            aria-label="Search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="min-w-0 flex-1 bg-transparent py-1 outline-none"
          />
          <Search className="size-4 text-[#8d99a6]" />
        </label>
      </div>
      <Breakdown
        key={tab}
        rows={rows}
        bars={bars}
        usage
        expand={other && (name => p.report(other, [tab, name]))}
        prank={h ? name => rank(hist[`${h}:${name}`], scores.get(name) ?? null)?.percentile ?? null : undefined}
      />
    </Sheet>
  );
}

/** Systems to study first: the lowest scores among systems answered, then systems not yet started. */
function Recommendations({ rows }: { rows: Row[] }) {
  const bank = useBank();
  const ordered = [...rows].sort((a, b) => (a.score ?? 101) - (b.score ?? 101) || a.name.localeCompare(b.name));
  return (
    <>
      <p className="mb-5 text-[#8d99a6]">
        Study recommendations are ordered by your performance so far: start from the top of the list to work on the areas where
        you have the most to gain.
      </p>
      <table className="w-full text-sm">
        <thead className="bg-[#f3f3f4] text-left text-xs uppercase">
          <tr>
            <th className="px-3 py-3 font-semibold">Systems</th>
            <th className="px-3 py-3 font-semibold">Your Score</th>
            <th className="px-3 py-3 font-semibold">Usage</th>
            <th className="px-3 py-3 font-semibold">Priority Rank</th>
            <th className="px-3 py-3" />
          </tr>
        </thead>
        <tbody>
          {ordered.map((r, i) => (
            <tr key={r.name} className="border-b border-[#f1f1f1]">
              <td className="px-3 py-3">{r.name}</td>
              <td className="px-3">
                <span className="flex items-center gap-3">
                  <span className="h-[3px] w-14 rounded bg-[#e9ecef]">
                    <span className="block h-full rounded bg-used" style={{ width: `${r.score ?? 0}%` }} />
                  </span>
                  {r.score === null ? '-' : `${r.score}%`}
                </span>
              </td>
              <td className="px-3">
                {r.used}/{r.total}
              </td>
              <td className="px-3">{i + 1}</td>
              <td className="px-3 text-right">
                <Link
                  to={`/bank/${bank.id}/create`}
                  aria-label={`Create a test on ${r.name}`}
                  title="Create a test"
                  className="text-used"
                >
                  <FilePlus2 className="inline size-4" />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
