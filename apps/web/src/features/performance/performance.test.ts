import type { Question } from '@usmle/core';
import { describe, expect, it } from 'vitest';
import { createTest, finishTest } from '../player/test-model';
import { performance } from './performance';

const q = (id: string, subject: string): Question => ({
  id,
  version: 1,
  status: 'ready',
  subject,
  system: 'Y',
  stem_html: 's',
  choices: { A: 'a', B: 'b', C: 'c' },
  correct: 'A',
  explanation_html: 'e',
  objective: 'o',
});

describe('performance', () => {
  it('scores by latest attempt, counts answer changes and averages peers', () => {
    const qs = [q('1', 'Path'), q('2', 'Path'), q('3', 'Pharm'), q('4', 'Pharm')];
    const map = new Map(qs.map(x => [x.id, x]));
    const t = createTest({ bankId: 'b', mode: 'timed', timed: true, questions: qs.slice(0, 3) });
    t.items[0] = { ...t.items[0], first: 'A', selected: 'B', timeMs: 30_000 }; // correct -> incorrect
    t.items[1] = { ...t.items[1], first: 'B', selected: 'A', timeMs: 60_000 }; // incorrect -> correct
    t.items[2] = { ...t.items[2], first: 'B', selected: 'C', timeMs: 90_000 }; // incorrect -> incorrect
    const done = finishTest(t, map);

    const p = performance([done], qs, id => (id === '1' ? 50 : id === '2' ? 70 : null));
    expect(p.changes).toEqual({ CI: 1, IC: 1, II: 1 });
    expect(p.overall).toMatchObject({ total: 4, used: 3, correct: 1, incorrect: 2, omitted: 0, score: 33, peers: 60 });
    expect(p.avgTimeMs).toBe(60_000);
    expect(p.report('subject').find(r => r.name === 'Pharm')).toMatchObject({ total: 2, used: 1, score: 0, peers: null });
    expect(p.byTest).toHaveLength(1);
    expect(p.tests).toEqual({ created: 1, completed: 1, suspended: 0 });
  });
});
