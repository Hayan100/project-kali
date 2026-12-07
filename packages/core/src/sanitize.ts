import sanitizeHtml from 'sanitize-html';
import type { Question } from './question.ts';

// Only structure survives: no styles, fonts, links, scripts or embedded images (images go through `images`).
const BLOCK = {
  allowedTags: [
    'p',
    'br',
    'b',
    'strong',
    'i',
    'em',
    'u',
    'sub',
    'sup',
    'ul',
    'ol',
    'li',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'h3',
    'h4',
    'hr',
  ],
  allowedAttributes: { td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'] },
  allowedSchemes: [],
};
const INLINE = { ...BLOCK, allowedTags: ['b', 'strong', 'i', 'em', 'u', 'sub', 'sup', 'br'] };

export const cleanBlock = (html: string) => sanitizeHtml(html, BLOCK).trim();
export const cleanInline = (html: string) => sanitizeHtml(html, INLINE).trim();

/** Returns a copy with every HTML field sanitized. */
export function sanitizeQuestion(q: Question): Question {
  const map = (o: Partial<Record<string, string>> = {}) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, cleanInline(v ?? '')]));
  return {
    ...q,
    stem_html: cleanBlock(q.stem_html),
    explanation_html: cleanBlock(q.explanation_html),
    objective: cleanInline(q.objective),
    choices: map(q.choices),
    choice_explanations: q.choice_explanations && map(q.choice_explanations),
  };
}
