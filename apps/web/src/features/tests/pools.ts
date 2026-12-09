import type { QuestionMeta as Question } from '@/lib/content';
import type { TestRecord } from '@/lib/db';

// Pure Create Test logic: which pool each question is in, counts, and picking a block.

export const POOLS = ['unused', 'incorrect', 'marked', 'omitted', 'correct'] as const;
export type Pool = (typeof POOLS)[number];

/** Pools each seen question belongs to, from its latest attempt. Questions never seen are 'unused'. */
export function questionPools(tests: TestRecord[]) {
  const unused = new Set<Pool>(['unused']);
  const seen = new Map<string, Set<Pool>>();
  for (const t of [...tests].sort((a, b) => a.createdAt - b.createdAt))
    for (const it of t.items) {
      if (!it.submitted) {
        if (it.marked) seen.set(it.qid, new Set([...(seen.get(it.qid) ?? unused), 'marked']));
        continue;
      }
      const pools = new Set<Pool>([it.correct === true ? 'correct' : it.correct === false ? 'incorrect' : 'omitted']);
      if (it.marked) pools.add('marked');
      seen.set(it.qid, pools);
    }
  return (qid: string): ReadonlySet<Pool> => seen.get(qid) ?? unused;
}

export const inPools = (poolsOf: (qid: string) => ReadonlySet<Pool>, chosen: Pool[]) => (q: Question) => {
  const pools = poolsOf(q.id);
  return chosen.some(p => pools.has(p));
};

export const subjectsOf = (q: Question) => q.subjects ?? [q.subject];

/** Each question contributes once to every classification it belongs to. */
export const countBy = (qs: Question[], key: 'subject' | 'system' | 'topic') =>
  qs.reduce<Record<string, number>>((acc, q) => {
    const values = key === 'subject' ? subjectsOf(q) : [q[key]];
    for (const value of new Set(values)) if (value) acc[value] = (acc[value] ?? 0) + 1;
    return acc;
  }, {});

/** n questions in random order (Fisher-Yates on a copy). */
export function pick<T>(list: T[], n: number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

/** Splits pasted IDs ("1, 2 3\n4") and keeps the ones in the bank, in the order given, without repeats. */
export function parseIds(text: string, questions: Question[]) {
  const byId = new Map(questions.map(q => [q.id, q]));
  const ids = [...new Set(text.split(/[\s,;]+/).filter(Boolean))];
  return { found: ids.flatMap(id => byId.get(id) ?? []), missing: ids.filter(id => !byId.has(id)) };
}

/** Next test name: UWorld numbers tests 1, 2, 3... */
export const nextName = (tests: TestRecord[]) => String(Math.max(0, ...tests.map(t => Number(t.name) || 0)) + 1);

export const modeLabels = (t: TestRecord) => [
  t.mode === 'tutor' ? 'Tutored' : 'Untutored',
  t.timeLimitMs === null ? 'Untimed' : 'Timed',
];

/** "Pathology" when a test covers one value, "Multiple" when it covers more. */
export const oneOrMultiple = (values: string[]) => {
  const set = new Set(values);
  return set.size === 1 ? values[0] : set.size ? 'Multiple' : '-';
};
