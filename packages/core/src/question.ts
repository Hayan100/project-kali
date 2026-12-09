import { z } from 'zod';

// Question format: one JSON file per question, or an array. Original content only.
export const Letter = z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L']);
export type Letter = z.infer<typeof Letter>;

const text = z.string().trim().min(1);

export const QuestionImage = z.object({
  file: z.string().regex(/^[\w.-]+\.(jpe?g|png|webp|gif|svg|mp3|mp4)$/i, 'plain media file name'),
  label: text,
  where: z.enum(['question', 'explanation', 'hint']),
  mediaType: z.enum(['audio', 'video']).optional(),
  credit: text, // "Own work" or the licence and author
  inlineId: z
    .string()
    .regex(/^[a-z0-9-]{1,64}$/)
    .optional(),
});

export type QuestionImage = z.infer<typeof QuestionImage>;

export const Question = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, '1-64 letters, digits, _ or -'),
    version: z.number().int().positive(),
    status: z.enum(['ready', 'pending', 'archived']),
    subject: text,
    subjects: z.array(text).min(1).optional(),
    system: text,
    topic: z.string().optional(),
    form_position: z.number().int().positive().optional(),
    stem_html: text,
    choices: z.partialRecord(Letter, z.string()),
    correct: Letter,
    explanation_html: text,
    hint_html: text.optional(),
    choice_explanations: z.partialRecord(Letter, text).optional(),
    objective: z.string().trim().default(''),
    source_stats: z
      .object({
        correct: z.number().min(0).max(100).optional(),
        choices: z.partialRecord(Letter, z.number().min(0).max(100)).optional(),
      })
      .optional(),
    images: z.array(QuestionImage).optional(),
  })
  .superRefine((q, ctx) => {
    const keys = Object.keys(q.choices);
    // Choices must be A, B, C... in order, with no gaps.
    if (keys.length < 2 || keys.join('') !== Letter.options.slice(0, keys.length).join(''))
      ctx.addIssue({ code: 'custom', path: ['choices'], message: 'need 2-12 choices keyed A, B, C... in order' });
    if (!keys.includes(q.correct))
      ctx.addIssue({ code: 'custom', path: ['correct'], message: 'must be one of the choice letters' });
    for (const k of Object.keys(q.choice_explanations ?? {}))
      if (!keys.includes(k)) ctx.addIssue({ code: 'custom', path: ['choice_explanations', k], message: 'unknown choice letter' });
    const inlineIds = (q.images ?? []).flatMap(image => (image.inlineId ? [image.inlineId] : []));
    if (new Set(inlineIds).size !== inlineIds.length)
      ctx.addIssue({ code: 'custom', path: ['images'], message: 'duplicate inline image ID' });
    for (const image of q.images ?? []) {
      const mediaType = /\.mp3$/i.test(image.file) ? 'audio' : /\.mp4$/i.test(image.file) ? 'video' : undefined;
      if (image.mediaType !== mediaType || (mediaType && image.inlineId))
        ctx.addIssue({ code: 'custom', path: ['images'], message: 'media type does not match the file or inline placement' });
    }
  });
export type Question = z.infer<typeof Question>;

// Optional features a bank can switch on. Core pages (dashboard, tests, performance, search, notes) are always on.
export const BankFeature = z.enum(['flashcards', 'notebook', 'planner', 'labValues']);
export type BankFeature = z.infer<typeof BankFeature>;

export const EXAMS = {
  step1: 'USMLE Step 1',
  step2ck: 'USMLE Step 2 CK',
  step3: 'USMLE Step 3',
  mrcpch: 'MRCPCH (Pastest)',
  other: 'Other',
} as const;
export const Exam = z.enum(Object.keys(EXAMS) as [keyof typeof EXAMS]);

/** Whether a student preparing for `exam` may use a bank or book. No exam yet, an "Other" bank or a book with no exams: open to all. */
export function forExam(item: { exam?: string; exams?: readonly string[] }, exam: string | undefined) {
  if (item.exam === 'other' || (!item.exam && !item.exams?.length)) return true;
  return !!exam && (item.exam === exam || !!item.exams?.includes(exam));
}

/**
 * The fixed-forms bank (NBME forms, MRCPCH past papers) shown under "NBME Exams" inside `bank`. One made for the same
 * exam always wins, so a Step 1 QBank never shows Step 2 forms just because they are shared with Step 1 students.
 */
export function formsBankFor<B extends { id: string; exam: string; exams?: readonly string[]; testMode?: string }>(
  bank: B,
  banks: readonly B[],
) {
  const forms = banks.filter(b => b.testMode === 'forms' && b.id !== bank.id);
  return forms.find(b => b.exam === bank.exam) ?? forms.find(b => !!b.exams?.includes(bank.exam));
}

export const Bank = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  name: text,
  exam: Exam,
  exams: z.array(Exam).optional(), // students of these exams may use it too
  description: z.string().default(''),
  features: z.array(BankFeature).default([]),
  // open: every signed-in student. restricted: only accounts the admin granted (see `pnpm grant`).
  access: z.enum(['open', 'restricted']).default('open'),
  lockedCard: z.enum(['show', 'hide']).default('show'), // how the launcher shows a restricted bank to others
  sortOrder: z.number().int().nonnegative().optional(),
  testMode: z.literal('forms').optional(),
});
export type Bank = z.infer<typeof Bank>;

/** The part stored as content (everything except the indexed columns). */
export const contentOf = ({
  id: _i,
  version: _v,
  status: _s,
  subject: _su,
  subjects: _sus,
  system: _sy,
  topic: _t,
  form_position: _p,
  ...data
}: Question) => data;
