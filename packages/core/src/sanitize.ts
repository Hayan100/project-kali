import sanitizeHtml from 'sanitize-html';
import type { Question } from './question.ts';

// Images use placeholders until the player has obtained their files from the bank.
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
    'img',
    'span',
  ],
  // span[data-exhibit]: the explanation phrase that opens one of the question's exhibits (index in `images`)
  allowedAttributes: {
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan'],
    img: ['data-fig', 'width', 'height'],
    span: ['data-exhibit'],
  },
  allowedSchemes: [],
  exclusiveFilter: (frame: { tag: string; attribs: Record<string, string> }) =>
    frame.tag === 'img' && !/^[a-z0-9-]{1,64}$/.test(frame.attribs['data-fig'] ?? ''),
};
const INLINE = { ...BLOCK, allowedTags: ['b', 'strong', 'i', 'em', 'u', 'sub', 'sup', 'br'] };

export const cleanBlock = (html: string) => sanitizeHtml(html, BLOCK).trim();
export const cleanInline = (html: string) => sanitizeHtml(html, INLINE).trim();

/** Returns a copy with every HTML field sanitized. */
export function sanitizeQuestion(q: Question): Question {
  const map = (o: Partial<Record<string, string>>, clean: (html: string) => string) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clean(v ?? '')]));
  return {
    ...q,
    stem_html: cleanBlock(q.stem_html),
    explanation_html: cleanBlock(q.explanation_html),
    ...(q.hint_html !== undefined && { hint_html: cleanBlock(q.hint_html) }),
    objective: cleanInline(q.objective),
    choices: map(q.choices, cleanBlock),
    choice_explanations: q.choice_explanations && map(q.choice_explanations, cleanInline),
  };
}
