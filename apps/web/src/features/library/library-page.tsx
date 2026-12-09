import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crop,
  Eraser,
  Highlighter,
  List,
  Maximize2,
  MessageSquarePlus,
  MousePointer2,
  NotebookText,
  PenLine,
  Play,
  Redo2,
  Search,
  Trash2,
  Undo2,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useBank } from '@/app/bank-shell';
import { useCompactLayout } from '@/app/mobile-navigation';
import { Exhibit } from '@/components/exhibit';
import { PageSkeleton } from '@/components/skeleton';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CardDialog } from '@/features/flashcards/card-dialogs';
import { ClipDialog } from '@/features/notebook/clip-dialog';
import { contentOf, contentPages, flatten, loadCatalog, openBookPdf, type Pdf, type Subject, topicAt } from '@/lib/book';
import { type Book, db, type HighlightColor, type Mark, type TocNode } from '@/lib/db';
import { cn, groupBy } from '@/lib/utils';
import { LibraryShelf } from './library-shelf';
import { MARK_COLORS, PdfPage, type Pen, type Rect, renderCrop } from './pdf-page';

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[c]};`);
const bookTitle = (b: Book) => b.name.replace(/\.[a-z0-9]+$/i, '');
const GAP = 16; // px between pages

const PEN_COLORS = ['#1f2937', '#e5484d', '#2563eb', '#16a34a', '#9333ea'];
const MARKER_COLORS = ['#facc15', '#4ade80', '#f472b6', '#60a5fa', '#fb923c'];
const SIZES = { pen: [1, 2, 3.5], highlighter: [2, 3, 4.5] };

export function LibraryPage() {
  const stored = useLiveQuery(() => db.books.toArray());
  const progress = useLiveQuery(() => db.bookProgress.toArray());
  const books = useMemo(() => {
    if (!stored || !progress) return undefined;
    const at = new Map(progress.map(p => [p.id, p]));
    return stored.map(b => ({ ...b, at: at.get(b.id)?.at, read: at.get(b.id)?.read }));
  }, [stored, progress]);
  const [params, setParams] = useSearchParams();
  const bookId = params.get('book');
  const reading = ['topic', 'page', 'q', 'mark'].some(key => params.has(key));
  const book = bookId ? books?.find(book => book.id === bookId) : reading ? books?.[0] : undefined;
  const toc = book?.toc;
  const subjects = useMemo(() => (toc ? contentOf(toc) : []), [toc]);
  if (!books) return <PageSkeleton stats={false} />;
  if (!book) return <LibraryShelf books={books} onOpen={selected => setParams({ book: selected.id })} />;
  if (reading) return <Reader key={book.id} book={book} subjects={subjects} />;
  return (
    <div className="space-y-4">
      <Button variant="outline" onClick={() => setParams({})}>
        <ChevronLeft /> All books
      </Button>
      <Home key={book.id} book={book} subjects={subjects} />
    </div>
  );
}

/** A topic counts as reached once its first page was scrolled through. */
const readSet = (book: Book) => new Set(book.read ?? []);
const topicsOf = (s: Subject) => flatten(s.node.children);

/** Library home, like UWorld's: pick a subject, see progress, resume, and browse sections and topics. */
function Home({ book, subjects }: { book: Book; subjects: Subject[] }) {
  const [, setParams] = useSearchParams();
  const read = readSet(book);
  const lastSubject = subjects.find(s => book.at && book.at.page >= s.node.page && book.at.page <= s.node.end);
  const [subjectId, setSubjectId] = useState(lastSubject?.node.id ?? subjects[0]?.node.id);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const subject = subjects.find(s => s.node.id === subjectId) ?? subjects[0];
  const all = subjects.flatMap(topicsOf);
  const done = all.filter(t => read.has(t.node.page)).length;
  const last = book.at?.topic ? flatten(book.toc).find(x => x.node.id === book.at?.topic) : undefined;
  const term = q.trim().toLowerCase();
  const hits = term
    ? subjects.flatMap(s => topicsOf(s).filter(t => t.node.title.toLowerCase().includes(term))).slice(0, 100)
    : [];
  const openTopic = (n: TocNode) => setParams({ book: book.id, topic: n.id });
  const label = (p: number) => book.labels[p - 1] ?? String(p);

  if (!subject) {
    return (
      <div className="space-y-3 rounded-md border bg-white p-5">
        <h2 className="font-semibold">{bookTitle(book)}</h2>
        <p className="text-sm">This PDF has no study bookmarks.</p>
        <div className="flex items-center gap-4">
          <Button onClick={() => setParams({ book: book.id, page: String(book.at?.page ?? 1) })}>Read book</Button>
          <CatalogInput book={book} />
        </div>
      </div>
    );
  }
  const allOpen = subject.node.children.every(c => open[c.id] !== false);

  return (
    <div className="mx-auto max-w-5xl space-y-5 text-[#3c4a57]">
      <section className="grid items-center gap-5 rounded-md bg-white p-5 shadow-sm md:grid-cols-[1fr_1fr_1.3fr_auto]">
        <label className="min-w-0 text-sm">
          <span className="block text-xs text-[#8d99a6]">Currently Viewing</span>
          <select
            value={subject.node.id}
            onChange={e => setSubjectId(e.target.value)}
            className="mt-1 w-full min-w-0 max-w-full truncate border-b border-[#e5e6e7] bg-transparent py-1 text-lg font-semibold outline-none"
          >
            {[...new Set(subjects.map(s => s.group))].map(g => (
              <optgroup key={g} label={g}>
                {subjects
                  .filter(s => s.group === g)
                  .map(s => (
                    <option key={s.node.id} value={s.node.id}>
                      {s.node.title}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="text-sm">
          <span className="block text-xs text-[#8d99a6]">Book Progress</span>
          <div className="mt-2 h-1.5 rounded bg-[#e9ecef]">
            <div className="h-1.5 rounded bg-correct" style={{ width: `${all.length ? (done / all.length) * 100 : 0}%` }} />
          </div>
          <span className="mt-1 block text-xs">
            {done} / {all.length} topics · {all.length ? Math.round((done / all.length) * 100) : 0}%
          </span>
        </div>
        <div className="text-sm">
          <span className="block text-xs text-[#8d99a6]">You Left Off With</span>
          <span className="line-clamp-2">{last ? `${last.path.at(-1) ?? ''} · ${last.node.title}` : 'Not started yet'}</span>
        </div>
        <Button onClick={() => openTopic(last?.node ?? subject.node)}>
          <Play /> {last ? 'Resume' : 'Start'}
        </Button>
      </section>

      <section className="rounded-md bg-white shadow-sm">
        <div className="flex items-center gap-3 border-b px-5 py-3">
          <Search className="size-4 text-[#8d99a6]" />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e =>
              e.key === 'Enter' && term && setParams({ book: book.id, q: q.trim(), page: String(subject.node.page) })
            }
            placeholder="Search topics · press Enter to search the whole book"
            className="min-w-0 flex-1 py-1 text-sm outline-none"
          />
          {!term && (
            <button
              type="button"
              className="text-sm text-primary"
              onClick={() => setOpen(Object.fromEntries(subject.node.children.map(c => [c.id, !allOpen])))}
            >
              {allOpen ? 'Collapse All' : 'Expand All'}
            </button>
          )}
        </div>

        {term ? (
          <ul className="divide-y">
            {hits.map(({ node, path }) => (
              <li key={node.id}>
                <button
                  type="button"
                  onClick={() => openTopic(node)}
                  className="block w-full px-5 py-2.5 text-left text-sm hover:bg-[#f8f9fa]"
                >
                  {node.title}
                  <span className="block text-xs text-[#8d99a6]">
                    {path.slice(-2).join(' › ')} · p. {label(node.page)}
                  </span>
                </button>
              </li>
            ))}
            {!hits.length && (
              <li className="px-5 py-4 text-sm text-[#8d99a6]">No topics match. Press Enter to search the text.</li>
            )}
          </ul>
        ) : (
          <div className="p-3">
            <button
              type="button"
              onClick={() => openTopic(subject.node)}
              className="mb-2 flex w-full min-w-0 flex-wrap items-center gap-2 rounded px-3 py-2 text-left text-lg hover:bg-[#f8f9fa]"
            >
              {subject.node.title}
              <span className="ml-auto text-xs text-[#8d99a6]">
                pp. {label(subject.node.page)}–{label(subject.node.end)}
              </span>
            </button>
            {subject.node.children.map(section => {
              const expanded = open[section.id] !== false;
              const topics = flatten(section.children);
              const doneHere = topics.filter(t => read.has(t.node.page)).length;
              return (
                <div key={section.id} className="mb-1">
                  <div className="flex items-center rounded hover:bg-[#f8f9fa]">
                    <button
                      type="button"
                      aria-label={expanded ? 'Collapse' : 'Expand'}
                      onClick={() => setOpen({ ...open, [section.id]: !expanded })}
                      className="p-2"
                    >
                      <ChevronDown className={cn('size-4 transition-transform', !expanded && '-rotate-90')} />
                    </button>
                    <button type="button" onClick={() => openTopic(section)} className="flex-1 py-2 text-left font-semibold">
                      {section.title}
                    </button>
                    <span className="px-3 text-xs text-[#8d99a6]">
                      {doneHere}/{topics.length} · p. {label(section.page)}
                    </span>
                  </div>
                  {expanded && (
                    <ul className="ml-9 border-l border-[#eef0f2]">
                      {section.children.map(t => (
                        <li key={t.id}>
                          <button
                            type="button"
                            onClick={() => openTopic(t)}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-[#f8f9fa]"
                          >
                            <Check className={cn('size-3.5', read.has(t.page) ? 'text-correct' : 'text-transparent')} />
                            {t.title}
                            <span className="ml-auto text-xs text-[#8d99a6]">{label(t.page)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="flex gap-4 text-xs text-[#8d99a6]">
        <CatalogInput book={book} />
        <span className="ml-auto">The book file stays on this device.</span>
      </div>
    </div>
  );
}

function CatalogInput({ book }: { book: Book }) {
  const [error, setError] = useState('');
  return (
    <div>
      <label className="cursor-pointer text-sm text-primary">
        Load catalog file
        <input
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={async e => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (!file) return;
            setError('');
            try {
              await loadCatalog(file, book);
            } catch (error) {
              setError(error instanceof Error ? error.message : 'Could not open the catalog.');
            }
          }}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-incorrect">
          {error}
        </p>
      )}
    </div>
  );
}

type Sel = { rects: Rect[]; quote: string; at: DOMRect; page: number };
type Figure = { page: number; rect: Rect; src: string };
type Mode = 'read' | 'pen' | 'highlighter' | 'eraser' | 'capture';

function fitPageScale(container: HTMLElement | null, pageWidth: number) {
  const css = container && getComputedStyle(container);
  const padding = css ? Number.parseFloat(css.paddingLeft) + Number.parseFloat(css.paddingRight) : 16;
  const width = (container?.clientWidth ?? window.innerWidth) - padding - 2;
  return Math.min(2.2, Math.max(0.25, width / pageWidth));
}

/** The ebook: the study chapters scroll as one book; the topic shown follows the scroll. */
function Reader({ book, subjects }: { book: Book; subjects: Subject[] }) {
  const bank = useBank();
  const compact = useCompactLayout();
  const [params, setParams] = useSearchParams();
  const [pdf, setPdf] = useState<Pdf>();
  const [size, setSize] = useState<{ w: number; h: number }>(); // page size at scale 1, in px
  const [scale, setScale] = useState(1);
  const [mode, setMode] = useState<Mode>('read');
  const [ink, setInk] = useState({
    pen: { color: PEN_COLORS[0] as string, width: 2 },
    highlighter: { color: MARKER_COLORS[0] as string, width: 3 },
  });
  const [sel, setSel] = useState<Sel | null>(null);
  const [figure, setFigure] = useState<Figure>();
  const [editing, setEditing] = useState<Mark>();
  const [clip, setClip] = useState<{ html: string; source: string }>();
  const [card, setCard] = useState<{ front?: string; back?: string }>();
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [hits, setHits] = useState<number[]>();
  const [hit, setHit] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [jump, setJump] = useState<{ node: TocNode; offset: number }>();
  const [viewH, setViewH] = useState(800);
  const [redo, setRedo] = useState<Mark[]>([]);
  const scroller = useRef<HTMLDivElement>(null);

  const pages = useMemo(() => {
    const all = subjects.length ? contentPages(subjects) : Array.from({ length: book.pages }, (_, i) => i + 1);
    const excluded = new Set(book.excludedPages);
    return all.filter(page => !excluded.has(page));
  }, [book.excludedPages, book.pages, subjects]);
  const flat = useMemo(() => flatten(subjects.map(s => s.node)), [subjects]);
  const indexOf = useMemo(() => new Map(pages.map((p, i) => [p, i])), [pages]);
  const label = (p: number) => book.labels[p - 1] ?? String(p);
  const H = size ? size.h * scale + GAP : 1;

  // Track headings near the top so stepping between nearby topics does not skip them.
  const line = scrollTop + 28;
  const at = Math.min(pages.length - 1, Math.max(0, Math.floor(line / H)));
  const page = jump?.node.page ?? pages[at] ?? pages[0] ?? 1;
  // shortcut: assumes every page has the first study page's size (true for First Aid); measure per page if a book differs.
  const yPdf = size ? size.h - (line - at * H) / scale : 0;
  const topic = jump?.node ?? topicAt(flat, page, yPdf);
  const topicId = topic?.id;
  const subject = subjects.find(s => page >= s.node.page && page <= s.node.end);

  const marks = useLiveQuery(
    () =>
      db.marks
        .where('book')
        .equals(book.id)
        .filter(m => m.bankId === bank.id && !m.deleted)
        .toArray(),
    [book.id, bank.id],
  );
  const byPage = useMemo(() => groupBy(marks ?? [], m => m.page), [marks]);

  // Open the book once per book id (the record is rewritten as the student reads, which hands back a new Blob).
  const blob = useRef(book.blob);
  blob.current = book.blob;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reopen only when the book itself changes
  useEffect(() => {
    let live = true;
    openBookPdf(book.id, blob.current)
      .then(async d => {
        const vp = (await d.getPage(pages[0] ?? 1)).getViewport({ scale: 1 });
        if (!live) return;
        setSize({ w: vp.width, h: vp.height });
        setScale(fitPageScale(scroller.current, vp.width));
        setPdf(d);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [book.id]);

  // Scroll to a page and a position on it (PDF y), e.g. a topic's heading.
  const goTo = (p: number, top?: number) => {
    const i = indexOf.get(p) ?? pages.findIndex(x => x >= p);
    if (i < 0 || !size || !scroller.current) return;
    const y = top === undefined ? 0 : (size.h - top) * scale - 12;
    setJump(undefined);
    scroller.current.scrollTo({ top: i * H + Math.max(0, y) });
    setScrollTop(scroller.current.scrollTop);
    return scroller.current.scrollTop;
  };
  const goTopic = (n: TocNode) => {
    const offset = goTo(n.page, n.top);
    if (offset !== undefined) setJump({ node: n, offset });
    setDrawer(false);
  };

  const texts = useRef(new Map<number, string>());
  const runSearch = async (q: string) => {
    const term = q.trim().toLowerCase();
    if (!term || !pdf) return;
    const found: number[] = [];
    setHits([]);
    setHit(0);
    for (const p of pages) {
      let t = texts.current.get(p);
      if (t === undefined) {
        const c = await (await pdf.getPage(p)).getTextContent();
        t = c.items
          .map(i => ('str' in i ? i.str : ''))
          .join(' ')
          .toLowerCase();
        texts.current.set(p, t);
      }
      if (t.includes(term)) {
        if (!found.length) goTo(p);
        found.push(p);
        if (found.length % 5 === 0) setHits([...found]);
      }
    }
    setHits(found);
  };
  const stepHit = (d: number) => {
    if (!hits?.length) return;
    const n = (hit + d + hits.length) % hits.length;
    setHit(n);
    goTo(hits[n] as number);
  };

  // First open: the topic, mark or page in the link, else where the student left off.
  const opened = useRef(false);
  const [placed, setPlaced] = useState(false); // pages are drawn only once the first jump is done, not the book's start first
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, when the book is open and its page size known
  useEffect(() => {
    if (!size || !pdf || opened.current) return;
    opened.current = true;
    const t = params.get('topic') ? flat.find(x => x.node.id === params.get('topic'))?.node : undefined;
    const mark = params.get('mark') ? marks?.find(m => m.id === params.get('mark')) : undefined;
    requestAnimationFrame(() => {
      if (t) goTopic(t);
      else if (mark) goTo(mark.page, (mark.rects[0]?.[3] ?? 0) + 20);
      else goTo(Number(params.get('page')) || book.at?.page || pages[0] || 1);
      setPlaced(true);
      if (params.get('q')) runSearch(params.get('q') as string);
    });
  }, [size, pdf]);

  // Keep the reading position when zooming.
  const prevH = useRef(H);
  useEffect(() => {
    const el = scroller.current;
    if (el && prevH.current !== H) el.scrollTop = (el.scrollTop / prevH.current) * H;
    prevH.current = H;
  }, [H]);

  // Remember the place and the pages read; keep the link in the address bar current.
  useEffect(() => {
    if (!size || !opened.current) return;
    const id = setTimeout(() => {
      if (!opened.current) return;
      void db.transaction('rw', db.bookProgress, async () => {
        const p = (await db.bookProgress.get(book.id)) ?? { id: book.id };
        await db.bookProgress.put({
          ...p,
          at: { page, topic: topicId },
          read: p.read?.includes(page) ? p.read : [...(p.read ?? []), page],
        });
      });
      const location = new URLSearchParams({ book: book.id, ...(topicId ? { topic: topicId } : { page: String(page) }) });
      if (location.toString() !== params.toString()) setParams(location, { replace: true });
    }, 800);
    return () => clearTimeout(id);
  }, [page, topicId, size, book.id, params, setParams]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const source = (p: number) => {
    const t = topicAt(flat, p, Number.NEGATIVE_INFINITY);
    return `<a href="/bank/${bank.id}/library?book=${book.id}&amp;page=${p}">${esc(bookTitle(book))}, p. ${esc(label(p))}</a>${t ? ` · ${esc(t.title)}` : ''}`;
  };
  const save = async (m: Omit<Mark, 'id' | 'bankId' | 'book' | 'updatedAt'>) => {
    const topicId = topicAt(flat, m.page, Number.NEGATIVE_INFINITY)?.id;
    const mark = { ...m, id: crypto.randomUUID(), bankId: bank.id, book: book.id, topic: topicId, updatedAt: Date.now() };
    await db.marks.put(mark);
    return mark;
  };
  const highlight = (color: HighlightColor = 'yellow') =>
    sel ? save({ kind: 'highlight', page: sel.page, rects: sel.rects, quote: sel.quote, color }) : undefined;

  // Undo and redo for handwriting (and Ctrl/⌘+Z, Ctrl/⌘+Shift+Z).
  const myInk = (marks ?? []).filter(m => m.kind === 'ink').sort((a, b) => a.updatedAt - b.updatedAt);
  const undo = () => {
    const last = myInk.at(-1);
    if (!last) return;
    db.marks.put({ ...last, deleted: true, updatedAt: Date.now() });
    setRedo(r => [...r, last]);
  };
  const redoLast = () => {
    const m = redo.at(-1);
    if (!m) return;
    db.marks.put({ ...m, deleted: false, updatedAt: Date.now() });
    setRedo(r => r.slice(0, -1));
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      if (e.shiftKey) redoLast();
      else undo();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const pen: Pen | null =
    mode === 'pen' || mode === 'highlighter'
      ? { tool: mode, ...ink[mode] }
      : mode === 'eraser'
        ? { tool: 'eraser', color: '', width: 0 }
        : null;
  // Only the pages in and near the view are drawn; the rest are empty space of the right height.
  const from = Math.max(0, Math.floor(scrollTop / H) - 1);
  const to = size ? Math.ceil((scrollTop + viewH) / H) + 1 : -1;
  // The page in view comes first, so it is drawn first; the neighbours drawn ahead of scrolling come after it.
  const near = placed
    ? pages
        .slice(from, to + 1)
        .map((p, k) => ({ p, i: from + k }))
        .sort((a, b) => Math.abs(a.i - at) - Math.abs(b.i - at))
    : [];
  const idx = topic ? flat.findIndex(x => x.node.id === topic.id) : -1;
  const strokeTool = mode === 'pen' || mode === 'highlighter' ? mode : null;

  return (
    <div
      className={cn(
        'flex min-w-0 flex-col bg-[#e9ecef] text-[#3c4a57]',
        compact ? '-m-3 h-[calc(100%+1.5rem)]' : '-m-6 h-[calc(100vh-4rem)]',
      )}
    >
      {/* Top bar: back, where you are (opens the contents), topic arrows, notebook and flashcards. */}
      <header className="flex items-center gap-1 bg-[#2f4050] px-2 py-1.5 text-white">
        <IconBtn
          label="Back to book topics"
          onClick={() => {
            opened.current = false;
            setParams({ book: book.id });
          }}
        >
          <ChevronLeft />
        </IconBtn>
        <button
          type="button"
          onClick={() => setDrawer(d => !d)}
          className="min-w-0 flex-1 rounded px-2 py-0.5 text-left hover:bg-white/10"
          title="Contents"
        >
          <span className="block truncate text-[11px] text-white/70">
            {[subject?.group, subject?.node.title].filter(Boolean).join(' › ')}
          </span>
          <span className="flex items-center gap-1 truncate text-sm font-semibold">
            <span className="min-w-0 truncate">{topic?.title ?? subject?.node.title ?? bookTitle(book)}</span>
            <ChevronDown className="size-3.5 shrink-0" />
          </span>
        </button>
        <span className="hidden px-1 text-xs text-white/70 sm:inline">p. {label(page)}</span>
        <IconBtn label="Previous topic" disabled={idx <= 0} onClick={() => goTopic(flat[idx - 1]?.node as TocNode)}>
          <ChevronLeft />
        </IconBtn>
        <IconBtn
          label="Next topic"
          disabled={idx < 0 || idx >= flat.length - 1}
          onClick={() => goTopic(flat[idx + 1]?.node as TocNode)}
        >
          <ChevronRight />
        </IconBtn>
        {!compact && <span className="mx-1 h-6 w-px bg-white/20" />}
        <IconBtn label="Contents" active={drawer} onClick={() => setDrawer(d => !d)}>
          <List />
        </IconBtn>
        {!compact && (
          <>
            <IconBtn label="My Notebook" to="../notebook">
              <NotebookText />
            </IconBtn>
            <IconBtn label="Flashcards" to="../flashcards">
              <Zap />
            </IconBtn>
          </>
        )}
      </header>

      {/* Second bar: search, the study tools palette, zoom. */}
      <div className="flex flex-wrap items-center gap-2 border-b bg-white px-3 py-1.5 text-sm shadow-sm">
        <div className={cn('flex min-w-0 flex-1 items-center gap-2 rounded-full bg-[#f1f3f5] px-3', compact && 'basis-full')}>
          <Search className="size-4 text-[#8d99a6]" />
          <input
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setHits(undefined);
            }}
            onKeyDown={e => {
              if (e.key !== 'Enter') return;
              if (hits) stepHit(e.shiftKey ? -1 : 1);
              else runSearch(search);
            }}
            placeholder="Search the book"
            className="min-w-0 flex-1 bg-transparent py-1.5 outline-none"
          />
          {hits && (
            <span className="flex items-center gap-1 text-xs whitespace-nowrap text-[#8d99a6]">
              {hits.length ? `${hit + 1} / ${hits.length}` : 'No matches'}
              <button type="button" aria-label="Previous match" onClick={() => stepHit(-1)}>
                <ChevronLeft className="size-4" />
              </button>
              <button type="button" aria-label="Next match" onClick={() => stepHit(1)}>
                <ChevronRight className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearch('');
                  setHits(undefined);
                }}
              >
                <X className="size-3.5" />
              </button>
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 rounded-full bg-[#f1f3f5] p-0.5" role="toolbar" aria-label="Study tools">
          <Tool label="Select text" active={mode === 'read'} onClick={() => setMode('read')}>
            <MousePointer2 />
          </Tool>
          <Tool label="Pen (stylus, Apple Pencil or mouse)" active={mode === 'pen'} onClick={() => setMode('pen')}>
            <PenLine />
          </Tool>
          <Tool label="Highlighter" active={mode === 'highlighter'} onClick={() => setMode('highlighter')}>
            <Highlighter />
          </Tool>
          <Tool label="Eraser" active={mode === 'eraser'} onClick={() => setMode('eraser')}>
            <Eraser />
          </Tool>
          <Tool label="Capture a figure" active={mode === 'capture'} onClick={() => setMode('capture')}>
            <Crop />
          </Tool>
          <span className="mx-0.5 h-5 w-px bg-[#d9dde1]" />
          <Tool label="Undo (Ctrl+Z)" disabled={!myInk.length} onClick={undo}>
            <Undo2 />
          </Tool>
          <Tool label="Redo (Ctrl+Shift+Z)" disabled={!redo.length} onClick={redoLast}>
            <Redo2 />
          </Tool>
        </div>

        <div className="flex items-center gap-0.5 rounded-full bg-[#f1f3f5] p-0.5">
          <Tool label="Zoom out" onClick={() => setScale(s => Math.max(0.25, Math.round((s - 0.1) * 10) / 10))}>
            <ZoomOut />
          </Tool>
          <button
            type="button"
            title="Fit page width"
            onClick={() => size && setScale(fitPageScale(scroller.current, size.w))}
            className="w-12 text-center text-xs"
          >
            {Math.round(scale * 100)}%
          </button>
          <Tool label="Zoom in" onClick={() => setScale(s => Math.min(3, Math.round((s + 0.1) * 10) / 10))}>
            <ZoomIn />
          </Tool>
        </div>
      </div>

      {strokeTool && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-b bg-white/90 px-3 py-1.5 text-xs backdrop-blur">
          {(strokeTool === 'pen' ? PEN_COLORS : MARKER_COLORS).map(c => (
            <button
              key={c}
              type="button"
              aria-label={`Color ${c}`}
              aria-pressed={ink[strokeTool].color === c}
              onClick={() => setInk({ ...ink, [strokeTool]: { ...ink[strokeTool], color: c } })}
              className={cn(
                'size-6 rounded-full transition-transform hover:scale-110',
                ink[strokeTool].color === c && 'ring-2 ring-[#3c4a57] ring-offset-2',
              )}
              style={{ background: c }}
            />
          ))}
          <span className="mx-2 h-5 w-px bg-[#d9dde1]" />
          {SIZES[strokeTool].map(w => (
            <button
              key={w}
              type="button"
              aria-label={`Size ${w}`}
              aria-pressed={ink[strokeTool].width === w}
              onClick={() => setInk({ ...ink, [strokeTool]: { ...ink[strokeTool], width: w } })}
              className={cn('grid size-8 place-items-center rounded-full', ink[strokeTool].width === w && 'bg-[#f1f3f5]')}
            >
              <span
                className="rounded-full"
                style={{
                  width: strokeTool === 'pen' ? w * 3 + 2 : 18,
                  height: strokeTool === 'pen' ? w * 3 + 2 : w * 3,
                  background: ink[strokeTool].color,
                  opacity: strokeTool === 'pen' ? 1 : 0.5,
                }}
              />
            </button>
          ))}
          <span className="ml-3 text-[#8d99a6]">
            With a stylus, your palm and fingers are ignored. Your ink is saved with the page.
          </span>
        </div>
      )}

      <div className="relative min-h-0 flex-1">
        {drawer && (
          <ContentsDrawer
            book={book}
            subjects={subjects}
            current={topic?.id}
            label={label}
            onOpen={goTopic}
            onClose={() => setDrawer(false)}
          />
        )}
        <div
          ref={scroller}
          onScroll={e => {
            const t = e.currentTarget.scrollTop;
            requestAnimationFrame(() => {
              setScrollTop(t);
              setJump(current => (current && Math.abs(current.offset - t) <= 12 ? current : undefined));
            });
            if (sel) setSel(null);
          }}
          className={cn('h-full overflow-auto overscroll-contain', compact ? 'p-2' : 'px-6 py-4')}
        >
          {!pdf || !size ? (
            <p className="p-6 text-sm text-[#8d99a6]">Opening the book…</p>
          ) : (
            <div className="relative mx-auto" style={{ height: pages.length * H, width: size.w * scale }}>
              {near.map(({ p, i }) => (
                <div key={p} className="absolute left-0" style={{ top: i * H, width: size.w * scale, height: size.h * scale }}>
                  <PdfPage
                    pdf={pdf}
                    page={p}
                    scale={scale}
                    marks={byPage[p] ?? []}
                    find={hits ? search : undefined}
                    capture={mode === 'capture'}
                    focus={params.get('mark') ?? undefined}
                    pen={pen}
                    onSelect={s => setSel(s && mode === 'read' ? { ...s, page: p } : null)}
                    onJump={j => goTo(j.page, j.top)}
                    onMark={setEditing}
                    onInk={(k, box) => {
                      save({ kind: 'ink', page: p, rects: [box], ink: k });
                      setRedo([]);
                    }}
                    onErase={id => db.marks.update(id, { deleted: true, updatedAt: Date.now() })}
                    onCapture={async rect => {
                      setMode('read');
                      setFigure({ page: p, rect, src: await renderCrop(pdf, p, rect) });
                    }}
                  />
                  <span className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 text-[10px] text-[#8d99a6]">{label(p)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {sel && (
        <div
          className="fixed z-50 flex items-center gap-1 rounded-full border bg-white px-2 py-1 shadow-lg"
          style={{
            left: Math.min(window.innerWidth - 340, sel.at.left),
            top: Math.min(window.innerHeight - 60, sel.at.bottom + 8),
          }}
        >
          {(Object.keys(MARK_COLORS) as HighlightColor[]).map(c => (
            <button
              key={c}
              type="button"
              aria-label={`Highlight ${c}`}
              className="size-5 rounded-full border transition-transform hover:scale-110"
              style={{ background: MARK_COLORS[c] }}
              onClick={async () => {
                await highlight(c);
                window.getSelection()?.removeAllRanges();
                setSel(null);
              }}
            />
          ))}
          <span className="mx-1 h-5 w-px bg-[#e5e6e7]" />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Add annotation"
            title="Add annotation"
            onClick={async () => setEditing(await highlight())}
          >
            <MessageSquarePlus />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Add to My Notebook"
            title="Add to My Notebook"
            onClick={async () => {
              await highlight();
              setClip({ html: esc(sel.quote), source: source(sel.page) });
            }}
          >
            <NotebookText />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Add to flashcard"
            title="Add to flashcard"
            onClick={async () => {
              await highlight();
              setCard({ front: `<p>${esc(sel.quote)}</p><p><em>${source(sel.page)}</em></p>` });
            }}
          >
            <Zap />
          </Button>
        </div>
      )}

      <MarkDialog mark={editing} onClose={() => setEditing(undefined)} />
      <FigureDialog
        figure={figure}
        onClose={() => setFigure(undefined)}
        onUse={async (use, f) => {
          await save({ kind: 'figure', page: f.page, rects: [f.rect] });
          const img = `<img src="${f.src}" alt="Figure from page ${esc(label(f.page))}">`;
          if (use === 'notebook') setClip({ html: img, source: source(f.page) });
          else setCard(use === 'front' ? { front: `<p>${img}</p><p><em>${source(f.page)}</em></p>` } : { back: `<p>${img}</p>` });
          setFigure(undefined);
        }}
      />
      <ClipDialog
        bankId={bank.id}
        html={clip?.html ?? ''}
        source={clip?.source}
        open={!!clip}
        onOpenChange={o => !o && setClip(undefined)}
      />
      <CardDialog bankId={bank.id} open={!!card} onOpenChange={o => !o && setCard(undefined)} start={card} />
    </div>
  );
}

function IconBtn({
  label,
  children,
  onClick,
  disabled,
  active,
  to,
}: {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  to?: string;
}) {
  const cls = cn(
    'grid size-9 place-items-center rounded hover:bg-white/10 disabled:opacity-30 [&_svg]:size-5',
    active && 'bg-white/15',
  );
  return to ? (
    <Link to={to} aria-label={label} title={label} className={cls}>
      {children}
    </Link>
  ) : (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={cls}>
      {children}
    </button>
  );
}

function Tool({
  label,
  children,
  onClick,
  active,
  disabled,
}: {
  label: string;
  children: ReactNode;
  onClick(): void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'grid size-8 place-items-center rounded-full text-[#5b6875] transition-colors hover:bg-white disabled:opacity-30 [&_svg]:size-4',
        active && 'bg-white text-primary shadow-sm',
      )}
    >
      {children}
    </button>
  );
}

/** Contents drawer: pick any subject, see its sections and topics; the topic being read is marked and kept in view. */
function ContentsDrawer({
  book,
  subjects,
  current,
  label,
  onOpen,
  onClose,
}: {
  book: Book;
  subjects: Subject[];
  current?: string;
  label(p: number): string;
  onOpen(n: TocNode): void;
  onClose(): void;
}) {
  const here = subjects.find(s => current && (current === s.node.id || current.startsWith(`${s.node.id}/`)));
  const [subjectId, setSubjectId] = useState(here?.node.id ?? subjects[0]?.node.id);
  const subject = subjects.find(s => s.node.id === subjectId);
  const read = readSet(book);
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'center' });
  }, []);
  const row = (n: TocNode) => cn('w-full rounded text-left hover:bg-[#f1f3f5]', current === n.id && 'bg-[#fdecec] text-primary');

  return (
    <aside className="absolute inset-y-0 left-0 z-20 flex w-80 max-w-full flex-col border-r bg-white text-sm shadow-xl">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <select
          aria-label="Subject"
          value={subjectId}
          onChange={e => setSubjectId(e.target.value)}
          className="min-w-0 flex-1 bg-transparent py-1 font-semibold outline-none"
        >
          {[...new Set(subjects.map(s => s.group))].map(group => (
            <optgroup key={group} label={group}>
              {subjects
                .filter(s => s.group === group)
                .map(s => (
                  <option key={s.node.id} value={s.node.id}>
                    {s.node.title}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <button type="button" aria-label="Close contents" onClick={onClose}>
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {subject?.node.children.map(section => (
          <div key={section.id} className="mb-2">
            <button
              type="button"
              onClick={() => onOpen(section)}
              ref={current === section.id ? active : undefined}
              className={cn(row(section), 'block px-2 py-1.5 font-semibold')}
            >
              {section.title}
            </button>
            {flatten(section.children).map(({ node, path }) => (
              <button
                key={node.id}
                type="button"
                ref={current === node.id ? active : undefined}
                onClick={() => onOpen(node)}
                className={cn(row(node), 'flex items-center gap-2 py-1 pr-2')}
                style={{ paddingLeft: 8 + Math.max(0, path.length - 2) * 14 }}
              >
                <Check className={cn('size-3 shrink-0', read.has(node.page) ? 'text-correct' : 'text-transparent')} />
                <span className="min-w-0 flex-1 break-words">{node.title}</span>
                <span className="text-xs text-[#8d99a6]">{label(node.page)}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </aside>
  );
}

/** Edit a highlight: its color and annotation, or delete it. */
function MarkDialog({ mark, onClose }: { mark?: Mark; onClose(): void }) {
  const [note, setNote] = useState('');
  const [color, setColor] = useState<HighlightColor>('yellow');
  useEffect(() => {
    setNote(mark?.note ?? '');
    setColor(mark?.color ?? 'yellow');
  }, [mark]);
  if (!mark) return null;
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="font-sans sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-normal">Annotation</DialogTitle>
        </DialogHeader>
        {mark.quote && (
          <blockquote className="max-h-28 overflow-y-auto border-l-4 border-primary bg-[#fafafa] p-2 text-sm">
            {mark.quote}
          </blockquote>
        )}
        <div className="flex gap-2">
          {(Object.keys(MARK_COLORS) as HighlightColor[]).map(c => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={cn('size-6 rounded-full border', color === c && 'ring-2 ring-primary ring-offset-1')}
              style={{ background: MARK_COLORS[c] }}
            />
          ))}
        </div>
        <textarea
          aria-label="Note"
          value={note}
          onChange={e => setNote(e.target.value)}
          maxLength={2000}
          rows={4}
          placeholder="Add a note to this passage"
          className="w-full rounded border p-2 text-sm"
        />
        <DialogFooter>
          <Button
            variant="ghost"
            className="mr-auto text-incorrect"
            onClick={() => {
              db.marks.put({ ...mark, deleted: true, updatedAt: Date.now() });
              onClose();
            }}
          >
            <Trash2 /> Delete
          </Button>
          <Button
            onClick={() => {
              db.marks.put({ ...mark, note: note.trim() || undefined, color, updatedAt: Date.now() });
              onClose();
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A captured figure: zoomable preview, then save it to My Notebook or a flashcard side. */
function FigureDialog({
  figure,
  onClose,
  onUse,
}: {
  figure?: Figure;
  onClose(): void;
  onUse(use: 'notebook' | 'front' | 'back', f: Figure): void;
}) {
  const [zoom, setZoom] = useState(1);
  const [large, setLarge] = useState(false);
  if (!figure) return null;
  if (large) return <Exhibit item={{ title: 'Captured figure', src: figure.src }} onClose={() => setLarge(false)} />;
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="font-sans sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-normal">Captured Figure</DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-auto rounded border bg-[#fafafa]">
          <img src={figure.src} alt="Captured region" style={{ width: `${zoom * 100}%` }} className="max-w-none" />
        </div>
        <label className="flex items-center gap-2 text-sm">
          Zoom
          <input
            type="range"
            min={0.5}
            max={3}
            step={0.1}
            value={zoom}
            onChange={e => setZoom(Number(e.target.value))}
            className="flex-1 accent-primary"
          />
        </label>
        <DialogFooter>
          <Button variant="outline" className="sm:mr-auto" onClick={() => setLarge(true)}>
            <Maximize2 /> Open large
          </Button>
          <Button variant="outline" onClick={() => onUse('notebook', figure)}>
            <NotebookText /> Add to My Notebook
          </Button>
          <Button variant="outline" onClick={() => onUse('front', figure)}>
            <Zap /> Flashcard front
          </Button>
          <Button variant="outline" onClick={() => onUse('back', figure)}>
            <Zap /> Flashcard back
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
