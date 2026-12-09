import type { QuestionMeta } from '@/lib/content';
import type { TestItem, TestRecord } from '@/lib/db';
import { groupBy } from '../../lib/utils';
import { score } from '../player/test-model';

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export type Group = 'subject' | 'system' | 'topic';
export type Row = {
  name: string;
  total: number;
  used: number;
  correct: number;
  incorrect: number;
  omitted: number;
  score: number | null;
  peers: number | null;
};

/** Answer changes among graded answers: correct→incorrect, incorrect→correct, incorrect→incorrect. */
export function changes(items: TestItem[]) {
  const out = { CI: 0, IC: 0, II: 0 };
  for (const it of items) if (it.submitted && it.changed) out[it.changed]++;
  return out;
}

/**
 * Performance numbers for one bank. Used = answered or marked (Create Test's "Unused" rule); correct/incorrect/omitted count each question once,
 * by its latest graded attempt (as on the dashboard); answer changes and time count every graded attempt.
 * `peers(qid)` is others' % correct on a question, or null.
 */
export function performance(tests: TestRecord[], questions: QuestionMeta[], peers: (qid: string) => number | null) {
  const used = new Set<string>();
  const latest = new Map<string, boolean | null>(); // qid -> correct (null = omitted)
  const graded: TestItem[] = [];
  const sorted = [...tests].sort((a, b) => a.createdAt - b.createdAt);
  for (const t of sorted)
    for (const it of t.items) {
      if (it.submitted || it.marked) used.add(it.qid);
      if (it.submitted) {
        latest.set(it.qid, it.correct);
        graded.push(it);
      }
    }

  const tally = (name: string, qs: QuestionMeta[]): Row => {
    const seen = qs.filter(q => latest.has(q.id));
    const correct = seen.filter(q => latest.get(q.id) === true).length;
    const incorrect = seen.filter(q => latest.get(q.id) === false).length;
    return {
      name,
      total: qs.length,
      used: qs.filter(q => used.has(q.id)).length,
      correct,
      incorrect,
      omitted: seen.length - correct - incorrect,
      score: pct(correct, seen.length),
      peers: mean(seen.map(q => peers(q.id)).filter(p => p !== null)),
    };
  };
  /** Rows per subject, system or topic; `within` limits them to one subject or system (a row's drill-down). */
  const report = (by: Group, within?: [Group, string]) =>
    Object.entries(groupBy(within ? questions.filter(q => q[within[0]] === within[1]) : questions, q => q[by] ?? 'Other')).map(
      ([name, qs = []]) => tally(name, qs),
    );

  const done = sorted
    .filter(t => t.status === 'completed')
    .sort((a, b) => (a.finishedAt ?? a.createdAt) - (b.finishedAt ?? b.createdAt));
  let right = 0;
  let asked = 0;
  const byTest = done.map(t => {
    const s = score(t);
    right += s.correct;
    asked += t.items.length;
    return {
      id: t.id,
      name: t.name ?? '-',
      at: t.finishedAt ?? t.createdAt,
      score: s.percent,
      count: t.items.length,
      peers: mean(t.items.map(i => peers(i.qid)).filter(p => p !== null)),
      cumulative: Math.round((right / asked) * 100),
    };
  });

  return {
    overall: tally('All', questions),
    changes: changes(graded),
    avgTimeMs: mean(graded.map(i => i.timeMs)),
    tests: {
      created: tests.length,
      completed: done.length,
      suspended: tests.filter(t => t.status === 'suspended').length,
    },
    report,
    byTest,
  };
}

/** Completed tests' score per day and the running score, oldest first, for days in [from, to]. */
export function byDate(points: ReturnType<typeof performance>['byTest'], from = 0, to = Number.POSITIVE_INFINITY) {
  const days = new Map<string, { at: number; right: number; asked: number }>();
  for (const p of points) {
    const day = new Date(p.at).toDateString();
    const d = days.get(day) ?? { at: new Date(day).getTime(), right: 0, asked: 0 };
    d.right += (p.score / 100) * p.count;
    d.asked += p.count;
    days.set(day, d);
  }
  let right = 0;
  let asked = 0;
  return [...days.values()]
    .map(d => {
      right += d.right;
      asked += d.asked;
      return {
        at: d.at,
        score: Math.round((d.right / d.asked) * 100),
        cumulative: Math.round((right / asked) * 100),
        count: d.asked,
      };
    })
    .filter(d => d.at >= from && d.at <= to);
}
