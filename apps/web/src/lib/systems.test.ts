import { expect, test } from 'vitest';
import { tidySystems } from './systems';

test('splits the last bracket into the topic only in banks with very many systems', () => {
  const many = Array.from({ length: 61 }, (_, i) => ({ system: `S${i} (T${i})` }));
  const out = tidySystems([...many, { system: 'Pharmacology (General Principles) (HY use-cases)' }, { system: 'Plain' }]);
  expect(out[0]).toEqual({ system: 'S0', topic: 'T0' });
  expect(out.at(-2)).toEqual({ system: 'Pharmacology (General Principles)', topic: 'HY use-cases' });
  expect(out.at(-1)).toEqual({ system: 'Plain' });
  const few = [{ system: 'Miscellaneous (Multisystem)' }];
  expect(tidySystems(few)).toBe(few);
});
