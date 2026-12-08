import { describe, expect, it } from 'vitest';
import type { QuestionMeta } from '@/lib/content';
import type { TestRecord } from '@/lib/db';
import { examWeight, recommendations } from './recommend';

const q = (id: string, subject: string, system: string) => ({ id, version: 1, subject, system, topic: '' }) as QuestionMeta;
const test = (results: [string, boolean][]) =>
  ({
    createdAt: 1,
    status: 'completed',
    items: results.map(([qid, correct]) => ({ qid, submitted: true, correct })),
  }) as unknown as TestRecord;

describe('recommendations', () => {
  it('ranks low scores in heavily weighted systems first and leaves thin rows unranked', () => {
    const qs = [
      ...Array.from({ length: 6 }, (_, i) => q(`c${i}`, 'Pathology', 'Cardiovascular')),
      ...Array.from({ length: 6 }, (_, i) => q(`b${i}`, 'Biostatistics', 'Biostatistics & Epidemiology')),
      q('r0', 'Physiology', 'Renal'),
    ];
    const t = test([
      ...qs.slice(0, 6).map((x, i): [string, boolean] => [x.id, i < 3]), // cardio 50%
      ...qs.slice(6, 12).map((x, i): [string, boolean] => [x.id, i < 3]), // biostat 50%
      ['r0', false],
    ]);
    const rows = recommendations('step1', [t], qs);
    expect(rows.map(r => [r.system, r.rank])).toEqual([
      ['Cardiovascular', 1],
      ['Biostatistics & Epidemiology', 2],
      ['Renal', null],
    ]);
  });

  it('maps systems to the content outline', () => {
    expect(examWeight('step1', 'Cardiovascular')?.label).toBe('7-11%');
    expect(examWeight('step2ck', 'Pregnancy, Childbirth & Puerperium')?.label).toBe('4-6%');
    expect(examWeight('step3', 'Cardiovascular')).toBeUndefined();
  });
});
