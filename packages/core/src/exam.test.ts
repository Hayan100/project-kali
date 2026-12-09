import { expect, test } from 'vitest';
import { forExam, formsBankFor } from './question.ts';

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

test('a QBank shows the NBME forms of its own exam, even when another exam shares its forms', () => {
  const step2Forms = { id: 'nbme-step2', exam: 'step2ck', exams: ['step1'], testMode: 'forms' };
  const step1Forms = { id: 'nbme-step1', exam: 'step1', exams: ['step2ck'], testMode: 'forms' };
  const uw1 = { id: 'uworld-step-1', exam: 'step1' };
  const uw2 = { id: 'uworld-step-2-ck', exam: 'step2ck' };
  const all = [step2Forms, step1Forms, uw1, uw2];
  expect(formsBankFor(uw1, all)?.id).toBe('nbme-step1');
  expect(formsBankFor(uw2, all)?.id).toBe('nbme-step2');
  expect(formsBankFor({ id: 'x', exam: 'step3' }, all)).toBeUndefined();
  expect(formsBankFor({ id: 'x', exam: 'step1' }, [step2Forms, uw1])?.id).toBe('nbme-step2'); // only when none of its own
});
