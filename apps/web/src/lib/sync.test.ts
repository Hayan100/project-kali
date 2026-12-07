import { describe, expect, it } from 'vitest';
import type { TestRecord } from './db';
import { mergeBackup, newer } from './sync';

const t = (id: string, updatedAt: number) => ({ id, updatedAt }) as TestRecord;

describe('mergeBackup', () => {
  it('keeps the newer copy, honours deletions on both sides', () => {
    const m = mergeBackup([t('a', 5), t('b', 5), t('c', 1)], ['x'], {
      tests: [t('a', 9), t('b', 2), t('n', 1), t('x', 9)],
      deleted: ['c'],
    });
    expect(m.put.map(x => x.id)).toEqual(['a', 'n']); // newer a, new n; older b kept local; x deleted here
    expect(m.remove).toEqual(['c']);
    expect(m.tombstones).toEqual(['c']);
  });
});

describe('newer', () => {
  it('takes incoming items only when they are newer or new', () => {
    const n = (id: string, updatedAt: number) => ({ id, updatedAt });
    expect(newer([n('a', 5), n('b', 5)], [n('a', 9), n('b', 1), n('c', 1)]).map(x => x.id)).toEqual(['a', 'c']);
    expect(newer([n('a', 5)])).toEqual([]);
  });
});
