import { describe, expect, it } from 'vitest';
import { press, START } from './calc';

const run = (keys: string) => keys.split(' ').reduce(press, START).display;

describe('calculator', () => {
  it('does arithmetic left to right and hides float noise', () => {
    expect(run('1 2 + 3 =')).toBe('15');
    expect(run('2 + 3 × 4 =')).toBe('20');
    expect(run('0 . 1 + 0 . 2 =')).toBe('0.3');
    expect(run('9 √')).toBe('3');
    expect(run('5 + + 2 =')).toBe('7'); // a repeated operator doesn't apply twice
    expect(run('8 ÷ 0 =')).toBe('Error');
  });

  it('keeps memory and edits the entry', () => {
    expect(run('4 M+ C 6 M+ MR')).toBe('10');
    expect(run('1 2 3 ←')).toBe('12');
    expect(run('2 0 0 + 1 0 %')).toBe('20');
  });
});
