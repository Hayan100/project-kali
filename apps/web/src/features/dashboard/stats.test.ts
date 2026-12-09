import type { Question } from '@app/core';
import { describe, expect, it } from 'vitest';
import { createTest, finishTest } from '../player/test-model';
import { bankStats } from './stats';

const q = (id: string, subject: string): Question => ({
  id,
  version: 1,
  status: 'ready',
  subject,
  system: 'Y',
  stem_html: 's',
  choices: { A: 'a', B: 'b' },
  correct: 'A',
  explanation_html: 'e',
  objective: 'o',
});

describe('bankStats', () => {
  it('counts each question once by its latest attempt', () => {
    const qs = [q('1', 'Path'), q('2', 'Path'), q('3', 'Pharm')];
    const map = new Map(qs.map(x => [x.id, x]));
    const first = createTest({ bankId: 'b', mode: 'timed', timed: true, questions: qs.slice(0, 2) });
    first.items[0].selected = 'B'; // wrong
    const done = { ...finishTest(first, map), createdAt: 1 };
    const second = createTest({ bankId: 'b', mode: 'timed', timed: true, questions: qs.slice(0, 1) });
    second.items[0].selected = 'A'; // now right
    const redo = { ...finishTest(second, map), createdAt: 2 };

    const s = bankStats([redo, done], qs);
    expect(s.used).toBe(2);
    expect(s.usage).toBe(67);
    expect(s.score).toBe(50); // q1 correct (latest), q2 omitted
    expect(s.completed).toBe(2);
  });

  it('does not count questions still unseen in an unfinished test as used', () => {
    const qs = [q('1', 'Path'), q('2', 'Path'), q('3', 'Pharm')];
    const open = createTest({ bankId: 'b', mode: 'tutor', timed: false, questions: qs });
    open.items[1].marked = true;
    expect(bankStats([open], qs).used).toBe(1);
  });
});
