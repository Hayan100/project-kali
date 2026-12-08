import type { Plan, TestRecord } from './db';

type Shape = Pick<Plan, 'start' | 'end' | 'hours' | 'off' | 'catchUp' | 'tasks'>;

/** Minutes per question by default: about 1.5 to answer and 1.5 to read the explanation. */
export const MIN_PER_Q = 3;

/** Local calendar date as YYYY-MM-DD. */
export const dayOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const addDays = (date: string, n: number) => dayOf(new Date(`${date}T12:00`).getTime() + n * 864e5);

/** Every date from `from` to `to`, inclusive, with its weekday (0 = Sunday). */
export function days(from: string, to: string) {
  const out: { date: string; dow: number }[] = [];
  for (const d = new Date(`${from}T12:00`); dayOf(d.getTime()) <= to; d.setDate(d.getDate() + 1))
    out.push({ date: dayOf(d.getTime()), dow: d.getDay() });
  return out;
}

/** Every `catchUp`-th day counted from the plan's start is kept free to catch up. */
export const isCatchUp = (plan: Shape, date: string) =>
  !!plan.catchUp && date >= plan.start && days(plan.start, date).length % plan.catchUp === 0;

/** An exam day: the self-assessment is the day's work, so no new questions are planned on it. */
const examOn = (plan: Shape, date: string) => !!plan.tasks?.some(t => t.type === 'exam' && t.date === date);

/** Study hours on each day of the plan from `from` on; 0 on days off and catch-up days. */
export const hoursFrom = (plan: Shape, from: string) =>
  days(from > plan.start ? from : plan.start, plan.end).map(d => ({
    date: d.date,
    hours: plan.off.includes(d.date) || isCatchUp(plan, d.date) || examOn(plan, d.date) ? 0 : (plan.hours[d.dow] ?? 0),
  }));

/**
 * Spreads `left` questions over the plan's days from `today` on, in proportion to each day's hours.
 * Rounds on the running total, so the targets always add up to `left`. Missed work moves forward.
 */
export function targets(plan: Shape, left: number, today: string) {
  const ds = hoursFrom(plan, today);
  const total = ds.reduce((s, d) => s + d.hours, 0);
  const out = new Map<string, number>();
  let cum = 0;
  let given = 0;
  for (const d of ds) {
    cum += d.hours;
    const upTo = total ? Math.round((left * cum) / total) : 0;
    out.set(d.date, upTo - given);
    given = upTo;
  }
  return out;
}

/** New questions used per day (a question counts once, on the day it was first used) and how many were left before today. */
export function progress(tests: TestRecord[], total: number, today: string) {
  const firstUsed = new Map<string, string>();
  for (const t of [...tests].sort((a, b) => a.createdAt - b.createdAt))
    for (const it of t.items) {
      const key = `${t.bankId}/${it.qid}`; // a plan can cover several banks; ids repeat across them
      if (!firstUsed.has(key)) firstUsed.set(key, dayOf(t.createdAt));
    }
  const done = new Map<string, number>();
  for (const d of firstUsed.values()) done.set(d, (done.get(d) ?? 0) + 1);
  return { done, left: total - [...firstUsed.values()].filter(d => d < today).length };
}

/** The question target for each day of a flexible plan. Later days assume today's target gets done. */
export function plannedQuestions(plan: Plan, done: Map<string, number>, left: number, today: string) {
  if (plan.kind === 'custom') return new Map<string, number>();
  const todayTarget = targets(plan, left, today).get(today) ?? 0;
  const ahead = Math.max(0, left - Math.max(done.get(today) ?? 0, todayTarget));
  return targets(plan, ahead, addDays(today, 1)).set(today, todayTarget);
}

/**
 * Spreads NBME self-assessments over a plan: the first about a third of the way in (a baseline), the rest evenly
 * after it, the last a few days before the exam. Only study days are used. One date per form, in order; fewer if
 * the plan has fewer study days than forms.
 */
export function examDates(plan: Shape, count: number) {
  const study = hoursFrom({ ...plan, tasks: [] }, plan.start)
    .filter(d => d.hours > 0)
    .map(d => d.date);
  if (!count || !study.length) return [];
  const last = study.length - 1 - Math.min(3, Math.floor(study.length / 10));
  const first = count === 1 ? last : Math.floor(last / 3);
  const picks: number[] = [];
  for (let i = 0; i < count; i++) {
    let at = count === 1 ? last : Math.round(first + ((last - first) * i) / (count - 1));
    const prev = picks.at(-1);
    if (prev !== undefined && at <= prev) at = prev + 1;
    if (at < study.length) picks.push(at);
  }
  return picks.map(i => study[i] as string);
}
