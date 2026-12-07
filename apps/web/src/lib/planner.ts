import type { Plan, TestRecord } from './db';

type Shape = Pick<Plan, 'start' | 'end' | 'hours' | 'off' | 'catchUp'>;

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

/** Study hours on each day of the plan from `from` on; 0 on days off and catch-up days. */
export const hoursFrom = (plan: Shape, from: string) =>
  days(from > plan.start ? from : plan.start, plan.end).map(d => ({
    date: d.date,
    hours: plan.off.includes(d.date) || isCatchUp(plan, d.date) ? 0 : (plan.hours[d.dow] ?? 0),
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
    for (const it of t.items) if (!firstUsed.has(it.qid)) firstUsed.set(it.qid, dayOf(t.createdAt));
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
