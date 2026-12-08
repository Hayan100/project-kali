// Hidden per-account mark for copied question text. A mark is 8 hex digits (32 bits) that the API derives from the
// account id. It is written as invisible zero-width characters, so a pasted or posted copy still carries it.

const DIGITS = ['​', '‌', '‍', '⁠']; // base-4 digits, all zero-width
const EDGE = '﻿'; // marks the start and end of an encoded mark
export const MARK_RE = /^[0-9a-f]{8}$/;

/** The mark as 18 invisible characters: edge, 16 base-4 digits, edge. */
export function encodeMark(mark: string) {
  if (!MARK_RE.test(mark)) throw new Error('bad mark');
  const n = Number.parseInt(mark, 16);
  let out = '';
  for (let i = 15; i >= 0; i--) out += DIGITS[(n >>> (i * 2)) & 3];
  return EDGE + out + EDGE;
}

/** Every mark found in a piece of text (a leaked copy may hold several). */
export function decodeMarks(text: string) {
  const found = new Set<string>();
  const re = new RegExp(`${EDGE}([${DIGITS.join('')}]{16})${EDGE}`, 'g');
  for (const [, body] of text.matchAll(re)) {
    let n = 0;
    for (const ch of body) n = n * 4 + DIGITS.indexOf(ch);
    found.add(n.toString(16).padStart(8, '0'));
  }
  return [...found];
}

/** Puts the mark after the first word and again at the end, so a partial copy usually keeps one. */
export function markText(text: string, mark: string) {
  const code = encodeMark(mark);
  const space = text.indexOf(' ');
  return (space > 0 ? text.slice(0, space) + code + text.slice(space) : text) + code;
}

/** Removes any marks, e.g. before indexing text for search. */
export const stripMarks = (text: string) => text.replace(new RegExp(`[${EDGE}${DIGITS.join('')}]`, 'g'), '');
