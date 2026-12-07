import type { Question } from '@usmle/core';
import { describe, expect, it } from 'vitest';
import { createTest, submitItem } from '../features/player/test-model';
import { countAnswers, percents, rank } from './stats';

const q = { id: '1', version: 1 } as Question;

describe('answer stats', () => {
  it('counts graded choices and the % correct', () => {
    const [a, b, c] = [1, 2, 3].map(() => createTest({ bankId: 'b', mode: 'tutor', timed: false, questions: [q] }));
    a.items[0] = submitItem({ ...a.items[0], selected: 'B' }, 'B');
    b.items[0] = submitItem({ ...b.items[0], selected: 'A' }, 'B');
    c.items[0].selected = 'A'; // not submitted: not counted
    const s = percents(countAnswers([a, b, c])['1']);
    expect([s.total, s.correct, s.choice('A'), s.choice('B'), s.choice('C')]).toEqual([2, 50, 50, 50, 0]);
    expect(percents(undefined).total).toBe(0);
  });

  it('ranks a score among students, ties counting half', () => {
    const h = Array(101).fill(0);
    h[40] = 1;
    h[60] = 2;
    h[80] = 1;
    expect(rank(h, 60)).toEqual({ percentile: 50, median: 60, students: 4 });
    expect(rank(h, 90)?.percentile).toBe(100);
    expect(rank(Array(101).fill(0), 50)).toBeNull();
  });
});
