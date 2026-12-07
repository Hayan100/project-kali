import type { Letter, Question } from '@usmle/core';
import { create } from 'zustand';
import { api, remote } from '@/lib/api';
import { loadQuestions } from '@/lib/content';
import { db, type Highlight, type TestItem, type TestRecord } from '@/lib/db';
import { wordsOf } from '@/lib/search';
import { finishTest, submitItem } from './test-model';

const SAVE_EVERY_MS = 5000;

interface PlayerState {
  test?: TestRecord;
  questions: Map<string, Question>;
  open(testId: string): Promise<'ok' | 'missing'>;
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

  const commit = (test: TestRecord, persist = true) => {
    set({ test });
    if (persist) db.tests.put(test);
  };
  // Changes the current item, unless the test is over.
  const patchCurrent = (fn: (item: TestItem) => TestItem) => {
    const { test } = get();
    if (!test || test.status === 'completed') return;
    commit({ ...test, items: test.items.map((it, i) => (i === test.position ? fn(it) : it)) });
  };
  const currentQuestion = () => {
    const { test, questions } = get();
    return test && questions.get(test.items[test.position].qid);
  };

  return {
    questions: new Map(),

    async open(testId) {
      set({ test: undefined }); // so a save while loading can't write back an old copy
      const test = await db.tests.get(testId);
      if (!test) return 'missing';
      const questions = new Map(
        (
          await loadQuestions(
            test.bankId,
            test.items.map(i => i.qid),
          )
        ).map(q => [q.id, q]),
      );
      commit(test.status === 'suspended' ? { ...test, status: 'active' } : test);
      set({ questions });
      db.words.bulkPut(
        [...questions.values()].map(q => ({ id: `${test.bankId}/${q.id}`, bankId: test.bankId, words: wordsOf(q) })),
      );
      return 'ok';
    },

    save: async () => {
      const { test } = get();
      unsavedMs = 0;
      if (test) await db.tests.put(test);
    },

    goTo: index => {
      const { test } = get();
      if (test && index >= 0 && index < test.items.length) commit({ ...test, position: index });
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
      if (!test) return;
      const items = test.items.map(it =>
        it.qid === qid ? { ...it, highlights: [...it.highlights.filter(h => h.where !== where), ...list] } : it,
      );
      commit({ ...test, items });
    },

    tick: ms => {
      const { test } = get();
      if (test?.status !== 'active') return;
      const next = {
        ...test,
        elapsedMs: test.elapsedMs + ms,
        items: test.items.map((it, i) => (i === test.position ? { ...it, timeMs: it.timeMs + ms } : it)),
      };
      unsavedMs += ms;
      commit(next, unsavedMs >= SAVE_EVERY_MS);
      if (unsavedMs >= SAVE_EVERY_MS) unsavedMs = 0;
      if (next.timeLimitMs !== null && next.elapsedMs >= next.timeLimitMs) get().end();
    },

    suspend: async () => {
      const { test } = get();
      if (test?.status === 'active') commit({ ...test, status: 'suspended' }, false);
      await get().save();
    },

    end: async () => {
      const { test, questions } = get();
      if (!test || test.status === 'completed') return;
      const done = finishTest(test, questions);
      commit({ ...done, position: 0 }, false);
      await get().save();
      sendAnswers(done, questions);
    },
  };
});

/** Adds a finished test's answers to everyone's anonymous counts. */
function sendAnswers(test: TestRecord, questions: Map<string, Question>) {
  if (!remote) return;
  const answers = test.items.flatMap(i => {
    const q = questions.get(i.qid);
    return i.selected && i.correct !== null
      ? [{ id: i.qid, choice: i.selected, correct: i.correct, t: Math.round(i.timeMs), s: q?.subject, y: q?.system }]
      : [];
  });
  // shortcut: a failed send is dropped (a few lost counts); queue in IndexedDB if stats ever need to be exact.
  for (let i = 0; i < answers.length; i += 60)
    api('/answers', { method: 'POST', body: JSON.stringify({ bankId: test.bankId, answers: answers.slice(i, i + 60) }) }).catch(
      () => {},
    );
}
