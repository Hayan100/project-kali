import type { Letter } from '@app/core';
import Dexie, { type EntityTable, type Table } from 'dexie';
import { DB_NAME } from './brand';

// Everything a student does is stored on the device first. Phase 3 adds a backup to the server.

export type HighlightColor = 'yellow' | 'green' | 'cyan' | 'pink' | 'orange';

export interface Highlight {
  id: string;
  where: 'stem' | 'explanation';
  color: HighlightColor;
  // web-highlighter's saved position, restored with highlighter.fromStore().
  startMeta: { parentTagName: string; parentIndex: number; textOffset: number };
  endMeta: { parentTagName: string; parentIndex: number; textOffset: number };
  text: string;
}

export interface TestItem {
  qid: string;
  version: number;
  selected: Letter | null;
  submitted: boolean;
  correct: boolean | null; // null until graded
  marked: boolean;
  struck: Letter[];
  timeMs: number;
  highlights: Highlight[];
  first?: Letter; // first choice picked, for answer-change counts
  changed?: 'CI' | 'IC' | 'II'; // set at grading when the final answer differs from the first: correct→incorrect, incorrect→correct, incorrect→incorrect
}

export interface TestRecord {
  id: string;
  bankId: string;
  name?: string; // "1", "2"... renamable
  pool?: string; // how it was built, e.g. "Unused, Incorrect" or "Custom"
  mode: 'tutor' | 'timed';
  status: 'active' | 'suspended' | 'completed';
  createdAt: number;
  finishedAt?: number;
  updatedAt?: number; // set on every local write; the newer copy wins when merging a backup
  position: number;
  elapsedMs: number;
  timeLimitMs: number | null; // null = untimed (counts up)
  items: TestItem[];
}

/** One note per question. Deleting empties `text`, so the change still syncs. */
export interface Note {
  id: string; // `${bankId}/${qid}`
  bankId: string;
  qid: string;
  text: string;
  updatedAt: number;
}

/** A deck of the student's flashcards. Deleting sets `deleted` (and deletes its cards), so the change still syncs. */
export interface Deck {
  id: string;
  bankId: string;
  name: string;
  updatedAt: number;
  deleted?: boolean;
}

/** A flashcard. Front and back are sanitized HTML. Deleting sets `deleted`, so the change still syncs. */
export interface Card {
  id: string;
  bankId: string;
  deck: string; // Deck id
  front: string;
  back: string;
  tags: string[];
  qid?: string; // the question it was made from
  due: number; // ms; 0 = new, never studied
  step?: number; // index into the learning steps while learning; undefined once it graduates to reviews
  interval: number; // days
  ease: number;
  reps: number;
  updatedAt: number;
  deleted?: boolean;
}

/** One flashcard answer, for the Statistics view. Never changes, so `updatedAt` is when it happened. */
export interface Review {
  id: string;
  bankId: string;
  ms: number; // time spent on the card
  updatedAt: number;
  deleted?: boolean; // set by Reset Options
}

/** A page of My Notebook. Pages nest under a parent page. Content is sanitized HTML. */
export interface Page {
  id: string;
  bankId: string;
  parent?: string;
  title: string;
  html: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

/** The student's Study Planner for a bank: one per bank, id = bankId. Deleting sets `deleted`, so the change still syncs. */
export interface Plan {
  id: string;
  bankId: string;
  start: string; // YYYY-MM-DD
  end: string;
  hours: number[]; // study hours per weekday, Sunday first
  off: string[]; // days off, YYYY-MM-DD
  kind?: 'flexible' | 'custom'; // flexible: daily question targets made for you; custom: a blank calendar you fill
  minPerQ?: number; // study pace, default 3
  cardsPerMin?: number; // default 2
  catchUp?: number; // every Nth day from the start is a catch-up day (no new work); 0 = none
  banks?: string[]; // QBanks the daily question targets cover; default: just this bank
  exams?: string[]; // NBME forms to schedule as exam days (form names)
  tasks?: Task[];
  updatedAt: number;
  deleted?: boolean;
}

export interface Task {
  id: string;
  date: string; // YYYY-MM-DD
  type: 'questions' | 'exam' | 'flashcards' | 'reading' | 'other';
  title: string;
  amount?: number; // questions, cards or minutes
  done?: boolean;
}

/** A node of a book's table of contents, read from the PDF's own bookmarks. Ids are stable paths (`group/chapter/topic-page`). */
export interface TocNode {
  id: string;
  title: string;
  page: number; // 1-based PDF page
  end: number; // last PDF page, inclusive
  left?: number; // PDF user space, points
  top?: number;
  children: TocNode[];
}

/** A book the student opened from their own device. Kept on this device only: never uploaded or backed up. */
export interface Book {
  id: string; // SHA-256 of the PDF
  name: string;
  size: number;
  blob: Blob;
  pages: number;
  labels: string[]; // printed page label per PDF page
  toc: TocNode[];
  excludedPages?: number[]; // physical PDF pages omitted from study navigation
  catalogVersion?: string;
  // Filled from `bookProgress` when the library reads books; never written to this table.
  at?: BookProgress['at'];
  read?: BookProgress['read'];
}

/** Where the student is in a book. Kept apart from the book so saving the place never rewrites the PDF. */
export interface BookProgress {
  id: string; // Book id
  at?: { page: number; topic?: string; y?: number }; // where the student left off
  read?: number[]; // pages the student has scrolled through, for progress
}

/**
 * A highlight (with an optional annotation), a figure crop or a handwritten stroke in a book.
 * Rects are [x1, y1, x2, y2] in unrotated PDF user space; a stroke's rect is its bounding box.
 */
export interface Mark {
  id: string;
  bankId: string;
  book: string; // Book id (SHA-256)
  topic?: string;
  page: number;
  kind: 'highlight' | 'figure' | 'ink';
  rects: number[][];
  ink?: Ink;
  quote?: string;
  color?: HighlightColor;
  note?: string;
  updatedAt: number;
  deleted?: boolean;
}

/** A pen stroke: color, width in points, and points as flat [x, y, pressure, ...] in PDF user space. */
export interface Ink {
  color: string;
  width: number;
  points: number[];
  tool?: 'pen' | 'highlighter'; // highlighter: wide, see-through, no pressure
  stylus?: boolean; // real pen pressure; otherwise pressure is simulated from speed
}

/** Unique lowercased words of a question the student has seen, for keyword search without unlocking it again. */
export interface Words {
  id: string; // `${bankId}/${qid}`
  bankId: string;
  words: string;
}

/** A deleted test's id, kept so a backup from another device doesn't bring it back. */
export interface Tombstone {
  id: string;
  bankId: string;
}

export const db = new Dexie(DB_NAME) as Dexie & {
  tests: EntityTable<TestRecord, 'id'>;
  deleted: EntityTable<Tombstone, 'id'>;
  notes: EntityTable<Note, 'id'>;
  cards: EntityTable<Card, 'id'>;
  decks: EntityTable<Deck, 'id'>;
  reviews: EntityTable<Review, 'id'>;
  pages: EntityTable<Page, 'id'>;
  plans: EntityTable<Plan, 'id'>;
  books: Table<Book, string>; // not EntityTable: its key-path typing recurses on the nested contents tree
  bookProgress: EntityTable<BookProgress, 'id'>;
  marks: EntityTable<Mark, 'id'>;
  words: EntityTable<Words, 'id'>;
};

db.version(1).stores({ tests: 'id, bankId, [bankId+status], createdAt' });
db.version(2).stores({ deleted: 'id, bankId' });
db.version(3).stores({ notes: 'id, bankId', cards: 'id, bankId', words: 'id, bankId' });
// Cards made before decks existed (development only) are dropped.
db.version(4)
  .stores({ decks: 'id, bankId', reviews: 'id, bankId', pages: 'id, bankId' })
  .upgrade(tx => tx.table('cards').clear());
db.version(5).stores({ plans: 'id, bankId' });
db.version(6).stores({ books: 'id', marks: 'id, bankId, book' });
// Reading position used to live on the book record, so every scroll rewrote the whole PDF. Move it out.
db.version(7)
  .stores({ bookProgress: 'id' })
  .upgrade(async tx => {
    const progress: BookProgress[] = [];
    await tx
      .table('books')
      .toCollection()
      .each((b: Book) => {
        if (b.at || b.read) progress.push({ id: b.id, at: b.at, read: b.read });
      });
    await tx.table('bookProgress').bulkPut(progress);
  });

/** Tables that back up per bank and merge item by item: the newer `updatedAt` wins. */
export const SYNCED = ['notes', 'cards', 'decks', 'reviews', 'pages', 'plans', 'marks'] as const;

// Stamps local writes and tells the backup which bank changed. Writes from a backup merge are tagged `fromBackup`.
type Tx = { fromBackup?: boolean };
export const changed = new EventTarget();
const touch = (bankId: string, tx: Tx) => {
  if (!tx.fromBackup) changed.dispatchEvent(new CustomEvent('change', { detail: bankId }));
  return !tx.fromBackup;
};
db.tests.hook('creating', (_key, obj, tx) => {
  if (touch(obj.bankId, tx as Tx)) obj.updatedAt = Date.now();
});
db.tests.hook('updating', (_mods, _key, obj, tx) => (touch(obj.bankId, tx as Tx) ? { updatedAt: Date.now() } : undefined));

// Notes and cards carry their own updatedAt (it decides which copy wins a merge); writes just tell the backup.
for (const name of SYNCED) {
  const table = db.table<{ bankId: string }>(name);
  table.hook('creating', (_key, obj, tx) => void touch(obj.bankId, tx as Tx));
  table.hook('updating', (_mods, _key, obj, tx) => void touch(obj.bankId, tx as Tx));
}

export const deleteTest = (t: TestRecord) =>
  db.transaction('rw', db.tests, db.deleted, async () => {
    await db.tests.delete(t.id);
    await db.deleted.put({ id: t.id, bankId: t.bankId });
    changed.dispatchEvent(new CustomEvent('change', { detail: t.bankId }));
  });
