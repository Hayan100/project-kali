import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Bank, Question } from './question.ts';

const dir = new URL('../../../content/', import.meta.url);
const banks = JSON.parse(readFileSync(new URL('banks.json', dir), 'utf8'));
const sample = JSON.parse(readFileSync(new URL('step1-sample.json', dir), 'utf8'));
const issues = (q: unknown) => Question.safeParse(q).error?.issues.map(i => i.path.join('.')) ?? [];

describe('content folder', () => {
  test('every bank and every question is valid', () => {
    for (const b of banks) {
      expect(Bank.safeParse(b).success).toBe(true);
      expect(readdirSync(dir)).toContain(`${b.id}.json`);
      for (const q of JSON.parse(readFileSync(new URL(`${b.id}.json`, dir), 'utf8'))) expect(issues(q), q.id).toEqual([]);
    }
  });
});

describe('Question', () => {
  test('rejects a correct letter that is not a choice, and gaps in letters', () => {
    expect(issues({ ...sample[0], correct: 'F', choices: { A: 'x', C: 'y' } })).toEqual(
      expect.arrayContaining(['choices', 'correct']),
    );
  });

  test('requires image credit and plain file names', () => {
    expect(
      issues({ ...sample[0], images: [{ file: '../etc/passwd', label: 'Exhibit 1', where: 'question', credit: '' }] }),
    ).toEqual(['images.0.file', 'images.0.credit']);
  });

  test('rejects bad ids and missing fields', () => {
    expect(issues({ ...sample[0], id: 'has space', stem_html: '' })).toEqual(['id', 'stem_html']);
  });
});
