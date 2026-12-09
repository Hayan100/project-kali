import { z } from 'zod';
import { Exam } from './question.ts';

export const BookSlug = z.string().regex(/^[a-z0-9-]{1,80}$/);
export const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);
export const LibraryBook = z
  .object({
    id: BookSlug,
    title: z.string().trim().min(1).max(160),
    edition: z.string().trim().min(1).max(40).optional(),
    pages: z.number().int().min(1).max(20_000),
    size: z.number().int().min(1).max(500_000_000),
    sha256: Sha256,
    sourceSha256: Sha256,
    catalogRevision: Sha256.optional(),
    exams: z.array(Exam).optional(), // who sees it; none: every student
    parts: z
      .array(
        z
          .number()
          .int()
          .min(1)
          .max(32 * 1024 * 1024),
      )
      .nonempty()
      .max(32)
      .optional(),
  })
  .refine(book => !book.parts || book.parts.reduce((total, size) => total + size, 0) === book.size, {
    message: 'Library book part sizes do not match the total',
    path: ['parts'],
  });

export const LibraryCatalog = LibraryBook.array().max(500);
export type LibraryBook = z.infer<typeof LibraryBook>;
