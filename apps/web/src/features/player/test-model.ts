import type { Letter, Question } from '@usmle/core';
import type { TestItem, TestRecord } from '@/lib/db';

// Pure test logic: no React, no storage.

export const MS_PER_QUESTION = 90_000;

export function createTest(opts: {
  bankId: string;
  mode: TestRecord['mode'];
  timed: boolean;
  questions: Pick<Question, 'id' | 'version'>[];
}): TestRecord {
  return {
    id: crypto.randomUUID(),
    bankId: opts.bankId,
    mode: opts.mode,
    status: 'active',
    createdAt: Date.now(),
    position: 0,
    elapsedMs: 0,
    timeLimitMs: opts.timed ? opts.questions.length * MS_PER_QUESTION : null,
    items: opts.questions.map(q => ({
      qid: q.id,
      version: q.version,
      selected: null,
      submitted: false,
      correct: null,
      marked: false,
      struck: [],
      timeMs: 0,
      highlights: [],
    })),
  };
}

/** Locks an answer and grades it. Tutor mode calls this on Submit; ending a test calls it for every item. */
export function submitItem(item: TestItem, correct: Letter): TestItem {
  if (item.submitted) return item;
  const { first, selected } = item;
  const changed =
    first && selected && first !== selected ? (first === correct ? 'CI' : selected === correct ? 'IC' : 'II') : undefined;
  return { ...item, submitted: true, correct: selected === null ? null : selected === correct, ...(changed && { changed }) };
}

/** Only the time spent answering questions counts toward a test's clock. */
export function advanceClock(test: TestRecord, ms: number): TestRecord {
  if (test.status !== 'active' || test.items[test.position]?.submitted) return test;
  const spent = test.timeLimitMs === null ? ms : Math.max(0, Math.min(ms, test.timeLimitMs - test.elapsedMs));
  if (!spent) return test;
  return {
    ...test,
    elapsedMs: test.elapsedMs + spent,
    items: test.items.map((item, i) => (i === test.position ? { ...item, timeMs: item.timeMs + spent } : item)),
  };
}

/** Grades all answered questions and closes the test. */
export function finishTest(test: TestRecord, questions: Map<string, Question>): TestRecord {
  return {
    ...test,
    status: 'completed',
    finishedAt: Date.now(),
    items: test.items.map(i => {
      if (!i.selected) return { ...i, submitted: true };
      const q = questions.get(i.qid);
      return q ? submitItem(i, q.correct) : i;
    }),
  };
}

export function score(test: TestRecord) {
  const correct = test.items.filter(i => i.correct === true).length;
  const incorrect = test.items.filter(i => i.correct === false).length;
  const omitted = test.items.length - correct - incorrect;
  return { correct, incorrect, omitted, percent: Math.round((correct / test.items.length) * 100) };
}

/** Remaining ms for timed tests, elapsed ms for untimed ones. */
export const clockMs = (t: TestRecord) => (t.timeLimitMs === null ? t.elapsedMs : Math.max(0, t.timeLimitMs - t.elapsedMs));

export const formatClock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const hh = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`;
};
