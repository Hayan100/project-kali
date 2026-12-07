import type { Question } from '@usmle/core';

// Keyword search over questions the student has seen. Stores only each question's set of unique words (not its text),
// so the bank's content isn't kept readable on the device.

const split = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

export function wordsOf(q: Question) {
  const html = [
    q.stem_html,
    q.explanation_html,
    q.objective,
    ...Object.values(q.choices),
    ...Object.values(q.choice_explanations ?? {}),
  ]
    .join(' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[a-z]+;/g, ' ');
  return [...new Set(split(html))].join(' ');
}

/** True when every word of the query starts some word of the haystack. */
export function matches(query: string, haystack: string) {
  const words = split(haystack);
  return split(query).every(t => words.some(w => w.startsWith(t)));
}
