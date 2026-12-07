import { describe, expect, it } from 'vitest';
import { decodeMarks, encodeMark, markText, stripMarks } from './mark.ts';

describe('copy marks', () => {
  it('round-trips through text and stays invisible', () => {
    for (const mark of ['00000000', 'ffffffff', '1a2b3c4d']) {
      const text = markText('A 45-year-old man comes to the office', mark);
      expect(decodeMarks(text)).toEqual([mark]);
      expect(stripMarks(text)).toBe('A 45-year-old man comes to the office');
      expect(encodeMark(mark)).toHaveLength(18);
    }
  });

  it('survives a partial copy and finds several marks', () => {
    const a = markText('first part of a stem', '0000abcd');
    const b = markText('another stem', 'deadbeef');
    expect(decodeMarks(a.slice(0, 30))).toEqual(['0000abcd']);
    expect(decodeMarks(`${a}\n${b}`).sort()).toEqual(['0000abcd', 'deadbeef']);
    expect(decodeMarks('no marks here')).toEqual([]);
  });

  it('rejects bad marks', () => {
    expect(() => encodeMark('xyz')).toThrow();
  });
});
