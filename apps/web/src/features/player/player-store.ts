import type { Letter, Question } from '@app/core';
import { create } from 'zustand';
import { api, remote } from '@/lib/api';
import { loadQuestions } from '@/lib/content';
import { db, type Highlight, type TestItem, type TestRecord } from '@/lib/db';
import { wordsOf } from '@/lib/search';
import { advanceClock, finishTest, submitItem } from './test-model';

const SAVE_EVERY_MS = 5000;
// Issue question keys in study-sized groups, even when the saved test spans the whole bank.
const LOAD_GROUP = 40;

interface PlayerState {
  test?: TestRecord;
  questions: Map<string, Question>;
  busy: boolean;
  actionError?: string;
  open(testId: string): Promise<'ok' | 'missing'>;
  loadCurrent(testId: string, qid: string): Promise<void>;
  save(): Promise<unknown>;
  goTo(index: number): void;
  select(letter: Letter): void;
  submit(): void;
  toggleMark(): void;
  toggleStrike(letter: Letter): void;
  setHighlights(qid: string, where: Highlight['where'], list: Highlight[]): void;
  tick(ms: number): void;
  suspend(): Promise<unknown>;
  end(): Promise<unknown>;
}

// One player at a time, so one store. Every change is written to IndexedDB; the clock only every few seconds.
export const usePlayer = create<PlayerState>((set, get) => {
  let unsavedMs = 0;
  let openRequest = 0;
  const loading = new Map<number, Promise<Question[]>>();

  const commit = (test: TestRecord, persist = true) => {
    set({ test });
    if (persist) db.tests.put(test);
  };
  // Changes the current item, unless the test is over.
  const patchCurrent = (fn: (item: TestItem) => TestItem) => {
    const { test } = get();
    if (test?.status !== 'active' || get().busy) return;
    commit({ ...test, items: test.items.map((it, i) => (i === test.position ? fn(it) : it)) });
  };
  const currentQuestion = () => {
    const { test, questions } = get();
    return test && questions.get(test.items[test.position].qid);
  };

  return {
    questions: new Map(),
    busy: false,

    async open(testId) {
      const request = ++openRequest;
      unsavedMs = 0;
      loading.clear();
      set({ test: undefined, questions: new Map(), busy: false, actionError: undefined });
      const test = await db.tests.get(testId);
      if (!test?.items.length || request !== openRequest) return 'missing';
      const resumed = test.status === 'suspended' ? { ...test, status: 'active' as const } : test;
      if (resumed !== test) await db.tests.put(resumed);
      if (request !== openRequest) return 'missing';
      set({ test: resumed });
      return 'ok';
    },

    async loadCurrent(testId, qid) {
      const { test, questions } = get();
      if (!test || test.id !== testId || test.items[test.position].qid !== qid) return;
      if (questions.has(qid)) {
        const known = questions.get(qid) as Question;
        await db.words.put({ id: `${test.bankId}/${qid}`, bankId: test.bankId, words: wordsOf(known) });
        return;
      }
      const request = openRequest;
      const start = Math.floor(test.position / LOAD_GROUP) * LOAD_GROUP;
      let group = loading.get(start);
      let first: Promise<Question[]> | undefined;
      if (!group) {
        const ids = test.items
          .slice(start, start + LOAD_GROUP)
          .filter(item => !questions.has(item.qid))
          .map(item => item.qid);
        // The current question is unlocked on its own so it shows at once; the rest of its group follows behind it.
        const own = loadQuestions(test.bankId, [qid]);
        first = own;
        const others = ids.filter(id => id !== qid);
        group = own
          .then(async mine => [...mine, ...(others.length ? await loadQuestions(test.bankId, others) : [])])
          .finally(() => {
            if (request === openRequest) loading.delete(start);
          });
        loading.set(start, group);
        group.then(
          all => {
            if (request !== openRequest) return;
            const current = new Map(get().questions);
            for (const question of all) current.set(question.id, question);
            set({ questions: current });
          },
          () => {}, // a question still missing is asked for again when the student opens it
        );
      }
      let batch: Question[];
      try {
        batch = await (first ?? group);
      } catch (error) {
        // A smaller request can fit the remaining daily allowance near the end of a session.
        if (
          !(error instanceof Error && 'status' in error && error.status === 429 && /Daily question limit/i.test(error.message))
        ) {
          throw error;
        }
        if (request !== openRequest) return;
        batch = await loadQuestions(test.bankId, [qid]);
      }
      if (request !== openRequest) return;
      if (!batch.some(question => question.id === qid)) throw new Error('This question is no longer available in the bank.');
      const current = new Map(get().questions);
      for (const question of batch) current.set(question.id, question);
      set({ questions: current });
      const question = current.get(qid);
      if (question) {
        await db.words.put({ id: `${test.bankId}/${qid}`, bankId: test.bankId, words: wordsOf(question) });
      }
    },

    save: async () => {
      const { test } = get();
      unsavedMs = 0;
      if (test && !get().busy) await db.tests.put(test);
    },

    goTo: index => {
      const { test } = get();
      if (test && !get().busy && index >= 0 && index < test.items.length) commit({ ...test, position: index });
    },

    select: letter =>
      patchCurrent(it =>
        it.submitted || it.struck.includes(letter) ? it : { ...it, selected: letter, first: it.first ?? letter },
      ),

    submit: () => {
      const q = currentQuestion();
      if (q && get().test?.mode === 'tutor') patchCurrent(it => (it.selected ? submitItem(it, q.correct) : it));
    },

    toggleMark: () => patchCurrent(it => ({ ...it, marked: !it.marked })),

    toggleStrike: letter =>
      patchCurrent(it => ({
        ...it,
        struck: it.struck.includes(letter) ? it.struck.filter(l => l !== letter) : [...it.struck, letter],
        selected: it.selected === letter && !it.submitted ? null : it.selected,
      })),

    // Highlights stay editable in review, so this skips the "test is over" guard.
    setHighlights: (qid, where, list) => {
      const { test } = get();
      if (!test || get().busy) return;
      const items = test.items.map(it =>
        it.qid === qid ? { ...it, highlights: [...it.highlights.filter(h => h.where !== where), ...list] } : it,
      );
      commit({ ...test, items });
    },

    tick: ms => {
      const { test, busy, actionError } = get();
      if (test?.status !== 'active' || busy || !currentQuestion()) return;
      const next = advanceClock(test, ms);
      if (next !== test) {
        unsavedMs += next.elapsedMs - test.elapsedMs;
        commit(next, unsavedMs >= SAVE_EVERY_MS);
        if (unsavedMs >= SAVE_EVERY_MS) unsavedMs = 0;
      }
      if (!actionError && next.timeLimitMs !== null && next.elapsedMs >= next.timeLimitMs)
        void get()
          .end()
          .catch(() => {});
    },

    suspend: async () => {
      const { test, busy } = get();
      if (test?.status !== 'active' || busy) return;
      set({ busy: true, actionError: undefined });
      try {
        const suspended = { ...test, status: 'suspended' as const };
        await db.tests.put(suspended);
        set({ test: suspended });
      } catch (error) {
        set({ actionError: 'Could not save the suspended test. Try again.' });
        throw error;
      } finally {
        set({ busy: false });
      }
    },

    end: async () => {
      const { test, questions, busy } = get();
      if (test?.status !== 'active' || busy) return;
      set({ busy: true, actionError: undefined });
      try {
        const pending = test.items.filter(i => i.selected && !i.submitted && !questions.has(i.qid)).map(i => i.qid);
        const grading = new Map(questions);
        for (const question of pending.length ? await loadQuestions(test.bankId, pending) : []) {
          grading.set(question.id, question);
        }
        if (pending.some(id => !grading.has(id))) throw new Error('Could not load all answered questions.');
        const done = { ...finishTest(test, grading), position: 0 };
        await db.tests.put(done);
        set({ test: done });
        void sendAnswers(done, grading);
      } catch (error) {
        set({ actionError: error instanceof Error ? error.message : 'Could not finish the test. Try again.' });
        throw error;
      } finally {
        set({ busy: false });
      }
    },
  };
});

/** Adds a finished test's answers to everyone's anonymous counts. */
async function sendAnswers(test: TestRecord, questions: Map<string, Question>) {
  if (!remote) return;
  const answers = test.items.flatMap(i => {
    const q = questions.get(i.qid);
    return i.selected && i.correct !== null
      ? [{ id: i.qid, choice: i.selected, correct: i.correct, t: Math.round(i.timeMs), s: q?.subject, y: q?.system }]
      : [];
  });
  // shortcut: a failed send is dropped (a few lost counts); queue in IndexedDB if stats ever need to be exact.
  for (let i = 0; i < answers.length; i += 60)
    await api('/answers', {
      method: 'POST',
      body: JSON.stringify({ bankId: test.bankId, answers: answers.slice(i, i + 60) }),
    }).catch(() => {});
}
