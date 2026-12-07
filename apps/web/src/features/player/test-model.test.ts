import type { Question } from '@usmle/core';
import { describe, expect, it } from 'vitest';
import { advanceClock, clockMs, createTest, finishTest, formatClock, MS_PER_QUESTION, score, submitItem } from './test-model';

const q = (id: string): Question => ({
  id,
  version: 1,
  status: 'ready',
  subject: 'S',
  system: 'Y',
  stem_html: 'stem',
  choices: { A: 'a', B: 'b' },
  correct: 'B',
  explanation_html: 'e',
  objective: 'o',
});

describe('test model', () => {
  it('creates a timed test with one item per question', () => {
    const t = createTest({ bankId: 'b', mode: 'timed', timed: true, questions: [q('1'), q('2')] });
    expect(t.items.map(i => i.qid)).toEqual(['1', '2']);
    expect(t.timeLimitMs).toBe(2 * MS_PER_QUESTION);
    expect(clockMs({ ...t, elapsedMs: 1000 })).toBe(2 * MS_PER_QUESTION - 1000);
  });

  it('grades submitted answers once', () => {
    const item = createTest({ bankId: 'b', mode: 'tutor', timed: false, questions: [q('1')] }).items[0];
    const right = submitItem({ ...item, selected: 'B' }, 'B');
    expect(right.correct).toBe(true);
    expect(submitItem({ ...right, selected: 'A' }, 'B').correct).toBe(true); // locked
    expect(submitItem(item, 'B').correct).toBeNull(); // omitted
  });

  it('finishes and scores a test', () => {
    const t = createTest({ bankId: 'b', mode: 'timed', timed: true, questions: [q('1'), q('2'), q('3')] });
    t.items[0].selected = 'B';
    t.items[1].selected = 'A';
    const done = finishTest(t, new Map(['1', '2', '3'].map(id => [id, q(id)])));
    expect(done.status).toBe('completed');
    expect(score(done)).toEqual({ correct: 1, incorrect: 1, omitted: 1, percent: 33 });
  });

  it('pauses both timers on an explanation and resumes on the next question', () => {
    const base = createTest({ bankId: 'b', mode: 'tutor', timed: true, questions: [q('1'), q('2')] });
    const answering = advanceClock(base, 3500);
    const submitted = { ...answering, items: [submitItem({ ...answering.items[0], selected: 'B' }, 'B'), answering.items[1]] };
    expect(advanceClock(submitted, 8000)).toBe(submitted);
    const resumed = advanceClock({ ...submitted, position: 1 }, 2200);
    expect(resumed.elapsedMs).toBe(5700);
    expect(resumed.items.map(i => i.timeMs)).toEqual([3500, 2200]);
    const paused = { ...resumed, status: 'suspended' as const };
    expect(advanceClock(paused, 2000)).toBe(paused);
  });

  it('can end a large test with unloaded unanswered questions', () => {
    const base = createTest({
      bankId: 'b',
      mode: 'timed',
      timed: false,
      questions: Array.from({ length: 125 }, (_, i) => q(String(i))),
    });
    base.items[0].selected = 'B';
    const done = finishTest(base, new Map([['0', q('0')]]));
    expect(done.items.every(i => i.submitted)).toBe(true);
    expect(score(done)).toMatchObject({ correct: 1, incorrect: 0, omitted: 124 });
  });

  it('formats the clock', () => {
    expect(formatClock(65_000)).toBe('01:05');
    expect(formatClock(3_725_000)).toBe('1:02:05');
  });
});
