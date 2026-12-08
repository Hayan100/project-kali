import { describe, expect, it } from 'vitest';
import type { TocNode } from './db';

const node = (id: string, page: number, end: number, children: TocNode[] = []): TocNode => ({
  id,
  title: id,
  page,
  end,
  children,
});

describe('book contents', async () => {
  const { flatten, nodeAt } = await import('./book');
  const toc = [node('a', 1, 10, [node('a1', 2, 4), node('a2', 5, 10)]), node('b', 11, 20)];

  it('finds the deepest section for a page', () => {
    expect(nodeAt(toc, 3)?.id).toBe('a1');
    expect(nodeAt(toc, 1)?.id).toBe('a');
    expect(nodeAt(toc, 12)?.id).toBe('b');
  });

  it('flattens in reading order with paths', () => {
    expect(flatten(toc).map(x => x.node.id)).toEqual(['a', 'a1', 'a2', 'b']);
    expect(flatten(toc)[1]?.path).toEqual(['a']);
  });
});

describe('catalog', async () => {
  const { fromCatalog } = await import('./book');
  const cat = {
    book: { pdf: { sha256: 'abc' } },
    groups: [
      {
        id: 'g',
        title: 'Group',
        chapters: [
          {
            id: 'g/c',
            title: 'Chapter',
            start: { pdfPage: 3, top: 700 },
            endPdfPage: 9,
            topics: [
              { id: 'g/c/t1', title: 'T1', start: { pdfPage: 3 } },
              { id: 'g/c/t2', title: 'T2', start: { pdfPage: 6 } },
            ],
          },
        ],
      },
    ],
  };

  it('keeps ids, nests topics and ends each topic before the next', () => {
    const [g] = fromCatalog(cat, { id: 'abc', pages: 10 });
    expect(g?.page).toBe(3);
    const c = g?.children[0];
    expect([c?.id, c?.page, c?.end, c?.top]).toEqual(['g/c', 3, 9, 700]);
    expect(c?.children.map(t => [t.id, t.page, t.end])).toEqual([
      ['g/c/t1', 3, 5],
      ['g/c/t2', 6, 9],
    ]);
  });

  it('refuses a catalog for another file or with pages out of range', () => {
    expect(() => fromCatalog(cat, { id: 'other', pages: 10 })).toThrow();
    expect(() => fromCatalog(cat, { id: 'abc', pages: 5 })).toThrow();
  });
});

describe('reading position', async () => {
  const { contentOf, contentPages, flatten, topicAt } = await import('./book');
  const n = (id: string, title: string, page: number, end: number, children: TocNode[] = [], top?: number): TocNode => ({
    id,
    title,
    page,
    end,
    top,
    children,
  });
  const toc = [
    n('front', 'Front Matter', 1, 4),
    n('gp', 'General Principles', 5, 20, [
      n('gp/ov', 'General Principles Overview', 5, 5),
      n('gp/bio', 'Biochemistry', 6, 12, [n('t1', 'Chromatin', 6, 6, [], 700), n('t2', 'DNA', 6, 7, [], 300)]),
      n('gp/imm', 'Immunology', 13, 20),
    ]),
    n('ref', 'Reference', 21, 30),
  ];

  it('keeps the study subjects only, and their pages', () => {
    const subjects = contentOf(toc);
    expect(subjects.map(s => s.node.title)).toEqual(['Biochemistry', 'Immunology']);
    expect(contentPages(subjects)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  });

  it('follows the scroll position down a page', () => {
    const flat = flatten(contentOf(toc).map(s => s.node));
    expect(topicAt(flat, 6, 750)?.id).toBe('gp/bio'); // above the first topic heading
    expect(topicAt(flat, 6, 500)?.id).toBe('t1');
    expect(topicAt(flat, 6, 200)?.id).toBe('t2');
    expect(topicAt(flat, 9, 400)?.id).toBe('t2');
    expect(topicAt(flat, 14, 400)?.id).toBe('gp/imm');
  });
});
