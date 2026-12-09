import { type LibraryBook, LibraryCatalog, sha256Hex } from '@app/core';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { api, remote } from './api';
import { type Book, db, type TocNode } from './db';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export { pdfjs };
export type Pdf = pdfjs.PDFDocumentProxy;

// The student's own PDF stays on their device (IndexedDB). Only their highlights and clips back up.

/**
 * Opens a PDF blob; `destroy()` on the returned task closes it and frees its worker. pdf.js asks for byte ranges as it
 * needs them, read straight from the blob, so a big book shows its first pages without loading the whole file.
 */
export function openPdf(blob: Blob) {
  const range = new pdfjs.PDFDataRangeTransport(blob.size, null);
  range.requestDataRange = (begin: number, end: number) => {
    blob
      .slice(begin, end)
      .arrayBuffer()
      .then(buf => range.onDataRange(begin, new Uint8Array(buf)));
  };
  return pdfjs.getDocument({ range, disableAutoFetch: true, rangeChunkSize: 1 << 20 });
}

// The last book opened stays open, so leaving the reader for the topic list and coming back is instant.
let cached: { id: string; task: ReturnType<typeof openPdf> } | undefined;
export function openBookPdf(id: string, blob: Blob): Promise<Pdf> {
  if (cached?.id !== id) {
    void cached?.task.destroy();
    cached = { id, task: openPdf(blob) };
    cached.task.promise.catch(() => {
      if (cached?.id === id) cached = undefined; // let the next open try again
    });
  }
  return cached.task.promise;
}

type Vp = { convertToViewportPoint(x: number, y: number): number[] };
/** PDF rect [x1, y1, x2, y2] to viewport pixels, normalized so x1 < x2 and y1 < y2. */
export const toViewRect = (vp: Vp, r: number[]) => {
  const [a, b] = vp.convertToViewportPoint(r[0] ?? 0, r[1] ?? 0) as [number, number];
  const [c, d] = vp.convertToViewportPoint(r[2] ?? 0, r[3] ?? 0) as [number, number];
  return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'section';

type Outline = Awaited<ReturnType<Pdf['getOutline']>>;

/** Table of contents from the PDF's own bookmarks: each node's page, in-page position and last page. */
export async function buildToc(pdf: Pdf): Promise<TocNode[]> {
  let outline: Outline = (await pdf.getOutline()) ?? [];
  // A single wrapping bookmark (the book's title) is skipped so its sections become the groups.
  if (outline.length === 1 && outline[0]?.items.length) outline = outline[0].items;

  const where = async (dest: unknown) => {
    const d = (typeof dest === 'string' ? await pdf.getDestination(dest) : dest) as unknown[] | null;
    if (!d) return null;
    const ref = d[0];
    const page = (typeof ref === 'number' ? ref : await pdf.getPageIndex(ref as never)) + 1;
    const kind = (d[1] as { name?: string } | undefined)?.name;
    const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
    if (kind === 'XYZ') return { page, left: num(d[2]), top: num(d[3]) };
    if (kind === 'FitH' || kind === 'FitBH') return { page, top: num(d[2]) };
    return { page };
  };

  const walk = async (items: Outline, parent: string, last: number): Promise<TocNode[]> => {
    const nodes: TocNode[] = [];
    for (const item of items) {
      const at = await where(item.dest);
      if (!at) continue;
      nodes.push({ id: `${parent}${slug(item.title)}-${at.page}`, title: item.title.trim(), ...at, end: last, children: [] });
      const node = nodes.at(-1) as TocNode;
      node.children = await walk(item.items, `${node.id}/`, last);
    }
    // A node ends where the next one starts (or on the same page, when they share it).
    for (const [i, n] of nodes.entries()) {
      const next = nodes[i + 1];
      if (next) n.end = Math.max(n.page, next.page - 1);
      for (const c of n.children) c.end = Math.min(c.end, n.end);
    }
    return nodes;
  };
  return walk(outline, '', pdf.numPages);
}

/** Stores the student's PDF on this device with its contents table and page labels. */
export async function importBook(file: File, onStep?: (s: string) => void): Promise<Book> {
  onStep?.('Checking the file…');
  const id = await sha256Hex(new Uint8Array(await file.arrayBuffer()));
  const existing = await db.books.get(id);
  if (existing) return existing;
  const task = openPdf(file);
  try {
    const pdf = await task.promise;
    onStep?.('Reading the bookmarks…');
    const labels = (await pdf.getPageLabels()) ?? Array.from({ length: pdf.numPages }, (_, i) => String(i + 1));
    const book: Book = {
      id,
      name: file.name,
      size: file.size,
      blob: file,
      pages: pdf.numPages,
      labels,
      toc: await buildToc(pdf),
    };
    await db.books.put(book);
    return book;
  } finally {
    await task.destroy();
  }
}

export async function listLibraryBooks(signal?: AbortSignal) {
  if (!remote) return [];
  const response = await api('/library/books', { cache: 'no-store', signal });
  if (response.status === 404) return [];
  return LibraryCatalog.parse(await response.json());
}

export const libraryBookTitle = (book: LibraryBook) => [book.title, book.edition].filter(Boolean).join(' ');

const libraryBookPath = (book: LibraryBook) => `/library/books/${book.id}/${book.sha256}`;

async function fetchBookTopics(book: LibraryBook) {
  const response = await api(`${libraryBookPath(book)}/catalog.json`, { cache: 'no-store' });
  if (!response.ok) throw new Error('This book’s topic catalog is unavailable.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (book.catalogRevision && (await sha256Hex(bytes)) !== book.catalogRevision)
    throw new Error('This book’s topic catalog failed verification.');
  const catalog: unknown = JSON.parse(new TextDecoder().decode(bytes));
  const toc = fromCatalog(catalog, { id: book.sourceSha256, pages: book.pages });
  if (!toc.length) throw new Error('This book’s topic catalog is empty.');
  return { toc, excludedPages: excludedPages(catalog, book.pages), catalogVersion: book.catalogRevision ?? book.sha256 };
}

export async function refreshBookTopics(book: LibraryBook, local: Book): Promise<Book> {
  if (local.catalogVersion === (book.catalogRevision ?? book.sha256)) return local;
  const topics = await fetchBookTopics(book);
  return db.transaction('rw', db.books, async () => {
    const current = await db.books.get(local.id);
    if (!current) return local;
    const updated = { ...current, ...topics };
    await db.books.put(updated);
    return updated;
  });
}

export async function downloadLibraryBook(book: LibraryBook, onProgress: (bytes: number) => void) {
  const existing = await db.books.get(book.sourceSha256);
  if (existing) {
    await refreshBookTopics(book, existing);
    return;
  }
  const topics = await fetchBookTopics(book);
  const prefix = libraryBookPath(book);
  const parts: BlobPart[] = [];
  let received = 0;
  const files = book.parts?.map((size, index) => ({ name: `part-${index}.pdf`, size })) ?? [
    { name: 'book.pdf', size: book.size },
  ];
  for (const { name, size } of files) {
    const response = await api(`${prefix}/${name}`, { cache: 'no-store' });
    if (!response.ok || !response.body) throw new Error('This book is unavailable.');
    const reader = response.body.getReader();
    let receivedPart = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        receivedPart += value.byteLength;
        if (receivedPart > size) throw new Error('The download is larger than expected.');
        received += value.byteLength;
        parts.push(value);
        onProgress(received);
      }
      if (receivedPart !== size) throw new Error('The download ended early. Try downloading the book again.');
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    } finally {
      reader.releaseLock();
    }
  }
  const blob = new Blob(parts, { type: 'application/pdf' });
  if (received !== book.size || (await sha256Hex(new Uint8Array(await blob.arrayBuffer()))) !== book.sha256)
    throw new Error('The downloaded book failed verification. Try downloading it again.');
  const task = openPdf(blob);
  try {
    const pdf = await task.promise;
    if (pdf.numPages !== book.pages) throw new Error('The downloaded book has an unexpected page count.');
    const labels = (await pdf.getPageLabels()) ?? Array.from({ length: pdf.numPages }, (_, i) => String(i + 1));
    await db.books.add({
      id: book.sourceSha256,
      name: libraryBookTitle(book),
      size: blob.size,
      blob,
      pages: book.pages,
      labels,
      ...topics,
    });
  } finally {
    await task.destroy();
  }
}

/** Every node in reading order, with its path of titles. */
export function flatten(toc: TocNode[], path: string[] = []): { node: TocNode; path: string[] }[] {
  return toc.flatMap(node => [{ node, path }, ...flatten(node.children, [...path, node.title])]);
}

/** The deepest node that starts on or before `page`. */
export function nodeAt(toc: TocNode[], page: number): TocNode | undefined {
  const n = toc.filter(x => x.page <= page && page <= x.end).at(-1);
  return n && (nodeAt(n.children, page) ?? n);
}

type CatTopic = {
  id: string;
  title: string;
  start: { pdfPage: number; left?: number; top?: number };
  endPdfPage?: number;
  topics?: CatTopic[];
};
type Catalog = {
  book?: { pdf?: { sha256?: string; excludedPdfPages?: unknown } };
  groups?: { id: string; title: string; chapters?: CatTopic[] }[];
};

/**
 * Contents from a catalog file the student loads (groups → chapters → nested topics), kept on the device like the book.
 * Ids are the catalog's own, so saved links survive. Throws if it isn't for this exact PDF or a page is out of range.
 */
export function fromCatalog(json: unknown, book: Pick<Book, 'id' | 'pages'>): TocNode[] {
  const cat = json as Catalog;
  if (cat?.book?.pdf?.sha256 !== book.id) throw new Error('This catalog is for a different copy of the book.');
  const ok = (p: unknown): p is number => Number.isInteger(p) && (p as number) >= 1 && (p as number) <= book.pages;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const node = (t: CatTopic, last: number): TocNode => {
    if (typeof t?.id !== 'string' || typeof t.title !== 'string' || !ok(t.start?.pdfPage))
      throw new Error('The catalog has a bad entry.');
    const end = ok(t.endPdfPage) ? t.endPdfPage : last;
    return {
      id: t.id,
      title: t.title,
      page: t.start.pdfPage,
      end,
      left: num(t.start.left),
      top: num(t.start.top),
      children: list(t.topics ?? [], end),
    };
  };
  const list = (ts: CatTopic[], last: number) => {
    const nodes = ts.map(t => node(t, last));
    for (const [i, n] of nodes.entries()) {
      const next = nodes[i + 1];
      if (next && !ts[i]?.endPdfPage) n.end = Math.max(n.page, next.page - 1);
      for (const c of n.children) c.end = Math.min(c.end, n.end);
    }
    return nodes;
  };
  return (cat.groups ?? []).map(g => {
    const children = list(g.chapters ?? [], book.pages);
    const first = children[0];
    if (!first || typeof g.id !== 'string') throw new Error('The catalog has an empty group.');
    return { id: g.id, title: String(g.title), page: first.page, end: children.at(-1)?.end ?? first.end, children };
  });
}

/** Replaces a book's contents with a catalog file's. */
export async function loadCatalog(file: File, book: Book) {
  const catalog = JSON.parse(await file.text());
  const toc = fromCatalog(catalog, book);
  await db.books.put({ ...book, toc, excludedPages: excludedPages(catalog, book.pages), catalogVersion: undefined });
}

function excludedPages(json: unknown, pages: number): number[] {
  const excluded = (json as Catalog)?.book?.pdf?.excludedPdfPages;
  if (!Array.isArray(excluded)) return [];
  return [...new Set(excluded.filter((page): page is number => Number.isInteger(page) && page >= 1 && page <= pages))];
}

function studyTopics(nodes: TocNode[]): TocNode[] {
  return nodes
    .filter(node => !/^notes$/i.test(node.title.trim()))
    .map(node => ({ ...node, children: studyTopics(node.children) }));
}

// Parts of a review book that aren't study material: cover, authors, guides, indexes and so on.
const SKIP =
  /front matter|reference|exam prep|special situations|acknowledg|^index$|about the|back matter|abbreviation|top-rated|^contents$|dedication|preface|how to|contribut|faculty|checklist|laboratory values|everything you need/i;

export type Subject = { group: string; node: TocNode };

/** The study subjects in reading order (e.g. Biochemistry, Cardiovascular), skipping front and back matter and overviews. */
export function contentOf(toc: TocNode[]): Subject[] {
  const out: Subject[] = [];
  for (const g of toc) {
    if (SKIP.test(g.title) || SKIP.test(g.id)) continue;
    const kids = g.children.filter(c => !/overview/i.test(c.title) && !SKIP.test(c.title));
    if (kids.length) out.push(...studyTopics(kids).map(node => ({ group: g.title, node })));
    else out.push({ group: g.title, node: { ...g, children: studyTopics(g.children) } });
  }
  return out;
}

/** Every page of the study subjects, in order, once each. */
export const contentPages = (subjects: Subject[]) =>
  [...new Set(subjects.flatMap(s => Array.from({ length: s.node.end - s.node.page + 1 }, (_, i) => s.node.page + i)))].sort(
    (a, b) => a - b,
  );

/**
 * The topic being read at a point of the book: the last topic (in reading order) that starts at or above it.
 * `y` is in PDF user space (up is larger); a topic without a position starts at the top of its page.
 */
export function topicAt(flat: { node: TocNode }[], page: number, y: number) {
  let found: TocNode | undefined;
  for (const { node } of flat) {
    if (node.page < page || (node.page === page && (node.top ?? Number.POSITIVE_INFINITY) >= y)) found = node;
    else if (node.page > page) break;
  }
  return found;
}
