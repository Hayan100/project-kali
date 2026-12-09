import type { QuestionMeta as Question } from '@/lib/content';
import type { TestRecord } from '@/lib/db';
import { groupBy } from '../../lib/utils';

// Study Recommendations, as in UWorld: one row per subject (system) the student has answered, ranked by how much
// there is to gain. Priority = exam weight x share of questions missed, using the QBank score and, when the student
// has taken NBME forms, their NBME score in the same system.

type Exam = 'step1' | 'step2ck' | 'step3' | 'mrcpch' | 'other';
type Weight = { label: string; min: number; max: number };

// USMLE content outline system weights. Each entry: words that identify the system, then its range in percent.
const WEIGHTS: Partial<Record<Exam, [RegExp, number, number][]>> = {
  step1: [
    [/develop|embryo/i, 1, 3],
    [/blood|hemat|lymph|immun|allerg|oncol/i, 9, 13],
    [/behav|psych|nerv|neuro|special sense|ophth|\bent\b|ear|eye/i, 10, 14],
    [/musc|skin|derm|rheum|ortho|connective/i, 8, 12],
    [/cardi|vascul|angio/i, 7, 11],
    [/resp|pulm|lung|renal|kidney|urin|nephro/i, 11, 15],
    [/gastro|\bgi\b|hepat|liver|digest|nutri/i, 6, 10],
    [/reprod|endocr|breast|gyn|obstet|pregnan|metab/i, 12, 16],
    [/multi|infect|toxic|poison|environ|miscell/i, 8, 12],
    [/biostat|epidem|population/i, 4, 6],
    [/social|ethic|legal|communic|profession|patient safety/i, 6, 9],
  ],
  step2ck: [
    [/general principle/i, 1, 3],
    [/immun|allerg/i, 3, 5],
    [/blood|hemat|lymph|oncol/i, 4, 6],
    [/behav|psych/i, 6, 8],
    [/nerv|neuro|special sense|ophth|\bent\b|ear|eye/i, 6, 8],
    [/musc|skin|derm|rheum|ortho|connective/i, 6, 10],
    [/cardi|vascul|angio/i, 7, 9],
    [/resp|pulm|lung|critical care/i, 7, 9],
    [/gastro|\bgi\b|hepat|liver|digest|nutri/i, 7, 9],
    [/renal|kidney|urin|nephro|male reprod/i, 4, 6],
    [/pregnan|obstet|childbirth/i, 4, 6],
    [/female|breast|gyn/i, 4, 6],
    [/endocr|metab/i, 4, 6],
    [/multi|infect|toxic|poison|environ|miscell/i, 4, 6],
    [/biostat|epidem|population/i, 3, 5],
    [/social|ethic|legal|profession|patient safety/i, 10, 15],
  ],
};

/** The content-outline weight of a system (falling back to its subject), or undefined when the exam has none. */
export function examWeight(exam: Exam, system: string, subject = ''): Weight | undefined {
  const table = WEIGHTS[exam];
  const hit = table?.find(([re]) => re.test(system)) ?? table?.find(([re]) => re.test(subject));
  return hit && { label: `${hit[1]}-${hit[2]}%`, min: hit[1], max: hit[2] };
}

export type Recommendation = {
  subject: string;
  system: string;
  answered: number;
  score: number; // percent correct, latest attempt per question
  nbme: number | null; // percent correct in this system on completed NBME forms
  weight?: Weight;
  rank: number | null; // 1 = study first; null until enough questions are answered
};

/** Rows need this many answered questions before they are ranked (fewer is too noisy, as UWorld's "not ranked"). */
export const MIN_ANSWERED = 5;

const pct = (n: number, d: number) => Math.round((n / d) * 100);

/** Latest graded result per question: true correct, false incorrect or omitted. */
function latestResults(tests: TestRecord[]) {
  const latest = new Map<string, boolean>();
  for (const t of [...tests].sort((a, b) => a.createdAt - b.createdAt))
    for (const it of t.items) if (it.submitted) latest.set(it.qid, it.correct === true);
  return latest;
}

/** Percent correct per system (lower-cased) on completed NBME forms. */
export function nbmeBySystem(tests: TestRecord[], questions: Question[]) {
  const latest = latestResults(tests.filter(t => t.status === 'completed'));
  const out = new Map<string, number>();
  for (const [system, qs = []] of Object.entries(groupBy(questions, q => q.system.toLowerCase()))) {
    const graded = qs.filter(q => latest.has(q.id));
    if (graded.length) out.set(system, pct(graded.filter(q => latest.get(q.id)).length, graded.length));
  }
  return out;
}

export function recommendations(
  exam: Exam,
  tests: TestRecord[],
  questions: Question[],
  nbme = new Map<string, number>(),
): Recommendation[] {
  const latest = latestResults(tests);
  const groups = new Map<string, { subject: string; system: string; right: number; answered: number }>();
  for (const q of questions) {
    if (!latest.has(q.id)) continue;
    const key = `${q.subject}\u0000${q.system}`;
    const g = groups.get(key) ?? { subject: q.subject, system: q.system, right: 0, answered: 0 };
    g.answered++;
    if (latest.get(q.id)) g.right++;
    groups.set(key, g);
  }
  const rows = [...groups.values()].map(g => {
    const score = pct(g.right, g.answered);
    const basis = nbme.get(g.system.toLowerCase()) ?? null;
    const weight = examWeight(exam, g.system, g.subject);
    const missed = 100 - (basis === null ? score : (score + basis) / 2);
    const priority = g.answered >= MIN_ANSWERED ? (weight ? (weight.min + weight.max) / 2 : 5) * missed : null;
    return {
      row: { subject: g.subject, system: g.system, answered: g.answered, score, nbme: basis, weight, rank: null },
      priority,
    };
  });
  rows
    .filter(r => r.priority !== null)
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
    .forEach((r, i) => {
      (r.row as Recommendation).rank = i + 1;
    });
  return rows
    .map(r => r.row as Recommendation)
    .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.score - b.score || a.subject.localeCompare(b.subject));
}
