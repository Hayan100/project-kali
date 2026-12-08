import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, ClipboardCheck } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { useBank } from '@/app/bank-shell';
import { PageSkeleton } from '@/components/skeleton';
import { score } from '@/features/player/test-model';
import { useIndex } from '@/lib/content';
import { db } from '@/lib/db';

const minutes = (ms: number) => `${Math.round(ms / 60000)} min`;
const tone = (p: number) => (p >= 70 ? 'text-[#1f8a4c]' : p >= 55 ? 'text-[#b26a00]' : 'text-[#c8202f]');

/** NBME exams are exams: a few overall numbers, then every exam taken with its score, each opening its own result. */
export function NbmePerformancePage() {
  const bank = useBank();
  const { pathname } = useLocation();
  const questions = useIndex(bank.id);
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).toArray(), [bank.id]);
  if (!questions || !tests) return <PageSkeleton />;

  const forms = new Set(questions.map(q => q.subject)).size;
  const done = tests
    .filter(t => t.status === 'completed')
    .map(t => ({ t, s: score(t), at: t.updatedAt ?? t.createdAt }))
    .sort((a, b) => b.at - a.at);
  const percents = done.map(d => d.s.percent);
  const avg = percents.length ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length) : null;
  const best = percents.length ? Math.max(...percents) : null;
  const latest = done[0]?.s.percent ?? null;
  const trend = done.length > 1 ? done[0].s.percent - done[1].s.percent : null;

  return (
    <div className="mx-auto max-w-6xl space-y-5 text-[#3c4a57]">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Exams taken" value={`${new Set(done.map(d => d.t.pool)).size} / ${forms}`} />
        <Tile label="Average score" value={avg === null ? '-' : `${avg}%`} />
        <Tile label="Best score" value={best === null ? '-' : `${best}%`} />
        <Tile
          label="Latest score"
          value={latest === null ? '-' : `${latest}%`}
          note={trend === null ? undefined : `${trend >= 0 ? '+' : ''}${trend}% from the one before`}
        />
      </div>

      <section className="rounded-[10px] border border-[#e7eaec] bg-white">
        <h2 className="border-b border-[#e7eaec] px-5 py-4 font-semibold">Your NBME exams</h2>
        {done.length ? (
          <ul>
            {done.map(({ t, s, at }) => (
              <li key={t.id} className="border-b border-[#f1f1f1] last:border-0">
                <Link
                  to={`../tests/${t.id}`}
                  className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4 transition hover:bg-[#f8f9fb]"
                >
                  <div className="min-w-40 flex-1">
                    <div className="font-semibold text-[#1f2530]">{t.name ?? t.pool}</div>
                    <div className="text-xs text-[#8d99a6]">
                      {new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} ·{' '}
                      {t.mode === 'tutor' ? 'Tutor mode' : 'Exam mode'} · {minutes(t.elapsedMs)}
                    </div>
                  </div>
                  <div className="w-full max-w-56 sm:w-56">
                    <div className="flex h-2 overflow-hidden rounded bg-[#eef0f3]" aria-hidden="true">
                      <span className="bg-[#2fb36b]" style={{ width: `${(s.correct / t.items.length) * 100}%` }} />
                      <span className="bg-[#e2404f]" style={{ width: `${(s.incorrect / t.items.length) * 100}%` }} />
                    </div>
                    <div className="mt-1 text-xs text-[#8d99a6]">
                      {s.correct} correct · {s.incorrect} incorrect · {s.omitted} omitted
                    </div>
                  </div>
                  <span className={`w-14 text-right text-2xl font-bold ${tone(s.percent)}`}>{s.percent}%</span>
                  <ChevronRight className="size-5 text-[#b6bec8]" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="px-5 py-12 text-center">
            <ClipboardCheck className="mx-auto size-8 text-[#b6bec8]" />
            <p className="mt-3 text-sm text-[#8d99a6]">Finish an NBME exam and its result shows up here.</p>
            <Link
              to={pathname.includes('/nbme/') ? '..' : '../create'}
              className="mt-3 inline-block text-sm text-primary hover:underline"
            >
              Go to NBME exams
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-[10px] border border-[#e7eaec] bg-white p-4">
      <div className="text-sm font-semibold text-[#596375]">{label}</div>
      <div className="text-2xl font-bold text-[#1f2530]">{value}</div>
      {note && <div className="text-xs text-[#8d99a6]">{note}</div>}
    </div>
  );
}
