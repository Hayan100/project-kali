import { useLiveQuery } from 'dexie-react-hooks';
import { ChartNoAxesColumn, ChevronRight, FilePlus2, ListChecks } from 'lucide-react';
import { Link } from 'react-router';
import { useBank } from '@/app/bank-shell';
import { PageSkeleton } from '@/components/skeleton';
import { PlannerWidget } from '@/features/planner/planner-page';
import { useIndex } from '@/lib/content';
import { db } from '@/lib/db';
import { Panel } from './panel';
import { bankStats } from './stats';

export function DashboardPage() {
  const bank = useBank();
  const questions = useIndex(bank.id);
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).toArray(), [bank.id]);

  if (!questions || !tests) return <PageSkeleton />;
  const s = bankStats(tests, questions);
  const base = `/bank/${bank.id}`;

  return (
    <div className="mx-auto max-w-6xl space-y-5 text-[#3c4a57]">
      <div className="grid gap-5 md:grid-cols-3">
        <Stat to={`${base}/performance`} label="Question Score" value={`${s.score}%`} note="Correct" icon={ChartNoAxesColumn} />
        <Stat
          to={`${base}/create`}
          label="QBank Usage"
          value={`${s.usage}%`}
          note={`${s.used} / ${questions.length} Used`}
          icon={FilePlus2}
        />
        <Stat
          to={`${base}/tests`}
          label="Test Count"
          value={`${s.testPct}%`}
          note={`${s.completed} / ${s.tests} Completed`}
          icon={ListChecks}
        />
      </div>

      <PlannerWidget bankId={bank.id} />

      <Panel
        title="Performance by Subject"
        action={
          <Link to={`${base}/performance`} className="flex items-center text-sm text-[#1e88e5] hover:underline">
            View performance <ChevronRight className="size-4" />
          </Link>
        }
      >
        <table className="w-full text-sm">
          <thead className="text-left">
            <tr className="border-b">
              <th className="py-3 font-semibold">Subjects</th>
              <th className="py-3 font-semibold">Your Score</th>
              <th className="py-3 text-right font-semibold">Used</th>
            </tr>
          </thead>
          <tbody>
            {s.bySubject.map(r => (
              <tr key={r.subject} className="border-b border-[#f1f1f1] last:border-0">
                <td className="py-3">{r.subject}</td>
                <td className="py-3">
                  <span className="flex items-center gap-3">
                    <span className="h-1 w-20 rounded bg-[#e9ecef]">
                      <span className="block h-1 rounded bg-primary" style={{ width: `${r.score ?? 0}%` }} />
                    </span>
                    {r.score === null ? '-' : `${r.score}%`}
                  </span>
                </td>
                <td className="py-3 text-right text-[#8d99a6]">
                  {r.used} / {r.total}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}

function Stat({
  to,
  label,
  value,
  note,
  icon: Icon,
}: {
  to: string;
  label: string;
  value: string;
  note: string;
  icon: typeof ListChecks;
}) {
  return (
    <Link
      to={to}
      className="block rounded-[10px] border border-[#e7eaec] bg-white p-5 transition-shadow hover:border-[#cfd6dd] hover:shadow-md"
    >
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold text-[#596375]">{label}</div>
          <div>
            <span className="text-xl font-bold">{value}</span> <span className="text-sm">{note}</span>
          </div>
        </div>
        <span className="grid size-11 place-items-center rounded-lg bg-accent text-primary">
          <Icon className="size-5" />
        </span>
      </div>
    </Link>
  );
}
