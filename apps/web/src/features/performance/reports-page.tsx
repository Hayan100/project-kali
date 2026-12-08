import { Search } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useCompactLayout } from '@/app/mobile-navigation';
import { PageSkeleton } from '@/components/skeleton';
import { StudyRecommendations } from '@/features/dashboard/study-recommendations';
import { rank } from '@/lib/stats';
import { cn } from '@/lib/utils';
import { BarControls, type Bars, Breakdown, DEFAULT_BARS } from './breakdown';
import type { Group } from './performance';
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
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get('tab') === 'recommend' ? 'recommend' : 'subject');
  const [query, setQuery] = useState('');
  const [bars, setBars] = useState<Bars>(DEFAULT_BARS);
  const compact = useCompactLayout();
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

  if (tab === 'recommend')
    return (
      <Sheet title={tabs}>
        <p className="mb-5 text-[#8d99a6]">
          Ordered by priority: the areas where a low score meets a large share of the exam come first. NBME Basis uses your
          completed NBME exams.
        </p>
        <StudyRecommendations questions={data.questions} tests={data.tests} />
      </Sheet>
    );

  const rows = p.report(tab).filter(r => r.name.toLowerCase().includes(query.toLowerCase()));
  const scores = new Map(rows.map(r => [r.name, r.score]));
  const h = HIST[tab];
  const other = OTHER[tab];

  return (
    <Sheet title={tabs}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        {!compact && <BarControls value={bars} onChange={setBars} />}
        <label className="flex w-full items-center border-b border-[#ccc] sm:w-64 print:hidden">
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
