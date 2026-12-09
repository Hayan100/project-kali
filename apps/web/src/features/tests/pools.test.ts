import type { Question } from '@app/core';
import { describe, expect, it } from 'vitest';
import { createTest, finishTest } from '../player/test-model';
import { countBy, inPools, nextName, parseIds, pick, questionPools } from './pools';

const q = (id: string, subject = 'Pathology', system = 'Renal') =>
  ({ id, version: 1, subject, system, correct: 'A', choices: { A: 'x', B: 'y' } }) as unknown as Question;

describe('pools', () => {
  const qs = [q('1'), q('2'), q('3', 'Physiology'), q('4')];
  const t = createTest({ bankId: 'b', mode: 'tutor', timed: false, questions: qs.slice(0, 3) });
  t.items[0].selected = 'A';
  t.items[1].selected = 'B';
  t.items[2].marked = true; // omitted + marked
  const done = finishTest(t, new Map(qs.map(x => [x.id, x])));

  it('puts each question in its pools by latest attempt', () => {
    const poolsOf = questionPools([done]);
    expect([...poolsOf('1')]).toEqual(['correct']);
    expect([...poolsOf('2')]).toEqual(['incorrect']);
    expect([...poolsOf('3')].sort()).toEqual(['marked', 'omitted']);
    expect([...poolsOf('4')]).toEqual(['unused']);
    expect(qs.filter(inPools(poolsOf, ['unused', 'incorrect'])).map(x => x.id)).toEqual(['2', '4']);
  });

  it('preserves question pools until a later attempt is submitted', () => {
    const suspended = {
      ...createTest({ bankId: 'b', mode: 'tutor', timed: false, questions: qs }),
      status: 'suspended' as const,
      createdAt: done.createdAt + 1,
    };
    suspended.items[3].marked = true;
    const poolsOf = questionPools([done, suspended]);
    expect([...poolsOf('1')]).toEqual(['correct']);
    expect([...poolsOf('2')]).toEqual(['incorrect']);
    expect([...poolsOf('4')].sort()).toEqual(['marked', 'unused']);
  });

  it('counts a question under every source subject and its topic', () => {
    const renal = { ...q('5'), subjects: ['Pathology', 'Anatomy'], topic: 'Filtration' };
    expect(countBy([renal, q('6')], 'subject')).toEqual({ Pathology: 2, Anatomy: 1 });
    expect(countBy([renal, q('6')], 'topic')).toEqual({ Filtration: 1 });
  });

  it('counts, picks, parses ids and names tests', () => {
    expect(countBy(qs, 'subject')).toEqual({ Pathology: 3, Physiology: 1 });
    expect(pick(qs, 2)).toHaveLength(2);
    expect(new Set(pick(qs, 10).map(x => x.id)).size).toBe(4);
    const r = parseIds('2, 9\n1 2', qs);
    expect(r.found.map(x => x.id)).toEqual(['2', '1']);
    expect(r.missing).toEqual(['9']);
    expect(nextName([])).toBe('1');
    expect(nextName([{ ...done, name: '4' }, done])).toBe('5');
  });
});
