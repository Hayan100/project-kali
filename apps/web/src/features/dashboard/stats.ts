import type { QuestionMeta as Question } from '@/lib/content';
import type { TestRecord } from '@/lib/db';

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

/** Dashboard numbers. Each question counts once, by its latest graded attempt. */
export function bankStats(tests: TestRecord[], questions: Question[]) {
  const used = new Set<string>();
  const latest = new Map<string, boolean | null>(); // qid -> correct (null = omitted)
  for (const t of [...tests].sort((a, b) => a.createdAt - b.createdAt)) {
    for (const it of t.items) {
      // Same rule as Create Test's "Unused" pool: a question in an unfinished test is used once answered or marked.
      if (it.submitted || it.marked) used.add(it.qid);
      if (it.submitted) latest.set(it.qid, it.correct);
    }
  }
  const correct = [...latest.values()].filter(Boolean).length;
  const completed = tests.filter(t => t.status === 'completed').length;

  return {
    score: pct(correct, latest.size),
    used: used.size,
    usage: pct(used.size, questions.length),
    completed,
    tests: tests.length,
    testPct: pct(completed, tests.length),
  };
}
