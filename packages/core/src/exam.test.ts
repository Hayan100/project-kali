import { expect, test } from 'vitest';
import { forExam } from './question.ts';

test('a bank or book is for its exam, its extra exams, and everyone when it says nothing', () => {
  expect(forExam({ exam: 'step1' }, 'step1')).toBe(true);
  expect(forExam({ exam: 'step1' }, 'step2ck')).toBe(false);
  expect(forExam({ exam: 'step1', exams: ['step2ck', 'step3'] }, 'step3')).toBe(true);
  expect(forExam({ exam: 'other' }, 'mrcpch')).toBe(true);
  expect(forExam({ exam: 'mrcpch' }, undefined)).toBe(false);
  expect(forExam({ exams: ['mrcpch'] }, undefined)).toBe(false);
  expect(forExam({}, undefined)).toBe(true);
  expect(forExam({}, 'step1')).toBe(true); // a book with no exams
  expect(forExam({ exams: ['mrcpch'] }, 'step1')).toBe(false);
});
