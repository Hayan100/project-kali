import { useLiveQuery } from 'dexie-react-hooks';
import { ChartNoAxesColumn, FilePlus2, ListChecks } from 'lucide-react';
import { Link } from 'react-router';
import { useBank } from '@/app/bank-shell';
import { PageSkeleton } from '@/components/skeleton';
import { PlannerWidget } from '@/features/planner/planner-page';
import { useIndex } from '@/lib/content';
import { db } from '@/lib/db';
import { Panel } from './panel';
import { bankStats } from './stats';
import { StudyRecommendations } from './study-recommendations';

export function DashboardPage() {
  const bank = useBank();
  const questions = useIndex(bank.id);
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).toArray(), [bank.id]);

  if (!questions || !tests) return <PageSkeleton />;
  const s = bankStats(tests, questions);
  const base = `/bank/${bank.id}`;

  return (
    <div className="mx-auto max-w-6xl space-y-5 text-[#3c4a57]">
      <div className="grid grid-cols-3 gap-2 md:gap-5">
        <Stat
          to={`${base}/performance`}
          action="View performance"
          label="Question Score"
          value={`${s.score}%`}
          note="Correct"
          icon={ChartNoAxesColumn}
        />
        <Stat
          to={`${base}/create`}
          action="Create a test"
          label="QBank Usage"
          value={`${s.usage}%`}
          note={`${s.used} / ${questions.length} Used`}
          icon={FilePlus2}
        />
        <Stat
          to={`${base}/tests`}
          action="View past test results"
          label="Test Count"
          value={`${s.testPct}%`}
          note={`${s.completed} / ${s.tests} Completed`}
          icon={ListChecks}
        />
      </div>

      <Panel title="Study Recommendations">
        <StudyRecommendations questions={questions} tests={tests} limit={5} />
      </Panel>

      <PlannerWidget bankId={bank.id} />
    </div>
  );
}

function Stat({
  to,
  action,
  label,
  value,
  note,
  icon: Icon,
}: {
  to: string;
  action: string;
  label: string;
  value: string;
  note: string;
  icon: typeof ListChecks;
}) {
  // Only the icon is a button, as in UWorld.
  return (
    <div className="flex min-w-0 flex-col-reverse items-start gap-2 rounded-2xl border border-[#e7eaec] bg-white p-3 md:flex-row md:items-center md:justify-between md:rounded-[10px] md:p-5">
      <div className="min-w-0">
        <div className="text-[13px] text-[#596375] md:text-sm md:font-semibold">{label}</div>
        <div>
          <span className="text-lg font-bold md:text-xl">{value}</span>{' '}
          <span className="block text-xs text-[#8d99a6] md:inline md:text-sm md:text-inherit">{note}</span>
        </div>
      </div>
      <Link
        to={to}
        aria-label={action}
        title={action}
        className="grid size-11 place-items-center rounded-lg bg-accent text-primary transition hover:bg-primary hover:text-white focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <Icon className="size-5" />
      </Link>
    </div>
  );
}
