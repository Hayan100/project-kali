import type { Letter } from '@usmle/core';
import { useEffect, useState } from 'react';
import { api, remote } from './api';
import type { TestRecord } from './db';

/** Answer counts for one question: n answers, c correct, ch per choice, t total ms over nt timed answers. Same shape as the API's /stats. */
export type Counts = { n: number; c: number; ch: Partial<Record<Letter, number>>; t?: number; nt?: number };
/** The API's /stats: per-question counts, and per group (`all`, `sub:<subject>`, `sys:<system>`) how many students score each whole percent. */
export type Snapshot = { q: Record<string, Counts>; h: Record<string, number[]> };

/** Counts from this device's graded attempts (development, or until the server has data). */
export function countAnswers(tests: TestRecord[]) {
  const out: Record<string, Counts> = {};
  for (const t of tests)
    for (const it of t.items)
      if (it.submitted && it.selected) {
        out[it.qid] ??= { n: 0, c: 0, ch: {}, t: 0, nt: 0 };
        const s = out[it.qid];
        s.n++;
        if (it.correct) s.c++;
        s.ch[it.selected] = (s.ch[it.selected] ?? 0) + 1;
        s.t = (s.t ?? 0) + it.timeMs;
        s.nt = (s.nt ?? 0) + 1;
      }
  return out;
}

const pct = (x: number, n: number) => (n ? Math.round((x / n) * 100) : 0);
export const percents = (s: Counts | undefined) => ({
  total: s?.n ?? 0,
  correct: pct(s?.c ?? 0, s?.n ?? 0),
  choice: (l: Letter) => pct(s?.ch[l] ?? 0, s?.n ?? 0),
  timeMs: s?.nt ? (s.t ?? 0) / s.nt : null,
});

/** Where `score` (0-100) falls among students in a histogram: percentile rank (ties count half), the median, and how many students. */
export function rank(hist: number[] | undefined, score: number | null) {
  const students = hist?.reduce((a, b) => a + b, 0) ?? 0;
  if (!hist || !students) return null;
  let below = 0;
  let seen = 0;
  let median = 0;
  hist.forEach((n, s) => {
    if (seen < students / 2 && seen + n >= students / 2) median = s;
    seen += n;
    if (score !== null && s < Math.round(score)) below += n;
  });
  const percentile = score === null ? null : Math.round(((below + (hist[Math.round(score)] ?? 0) / 2) / students) * 100);
  return { percentile, median, students };
}

const fetched = new Map<string, { at: number; data: Promise<Snapshot> }>();

/** All students' counts for a bank (refreshed every 10 minutes), or this device's when there's no server. */
export function usePeers(bankId: string, tests: TestRecord[] | undefined): Snapshot | undefined {
  const [server, setServer] = useState<Snapshot>();
  useEffect(() => {
    if (!remote || !bankId) return;
    let entry = fetched.get(bankId);
    if (!entry || Date.now() - entry.at > 600_000) {
      entry = { at: Date.now(), data: api(`/stats/${bankId}`).then(r => r.json()) };
      fetched.set(bankId, entry);
    }
    entry.data.then(setServer, () => fetched.delete(bankId));
  }, [bankId]);
  return remote ? server : tests && { q: countAnswers(tests), h: {} };
}

/** Others' answers to one question, as percentages. */
export function useAnswerStats(bankId: string, tests: TestRecord[] | undefined) {
  const peers = usePeers(bankId, tests);
  return (qid: string) => percents(peers?.q[qid]);
}
