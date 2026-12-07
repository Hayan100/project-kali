import type { Question } from '@usmle/core';
import { describe, expect, it } from 'vitest';
import { matches, wordsOf } from './search';

describe('search', () => {
  it('indexes unique words without markup and matches word prefixes', () => {
    const q = {
      stem_html: '<p>A woman with <b>lupus</b> &amp; lupus nephritis</p>',
      explanation_html: 'Odds ratio',
      objective: 'x',
      choices: { A: 'Yes', B: 'No' },
    } as unknown as Question;
    const w = wordsOf(q);
    expect(w).toBe('a woman with lupus nephritis odds ratio x yes no');
    expect(matches('lup nephr', w)).toBe(true);
    expect(matches('upus', w)).toBe(false);
    expect(matches('lupus kidney', w)).toBe(false);
  });
});
