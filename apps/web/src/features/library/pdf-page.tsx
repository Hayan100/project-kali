import 'pdfjs-dist/web/pdf_viewer.css';
import { MessageSquareText } from 'lucide-react';
import { getStroke } from 'perfect-freehand';
import { useEffect, useRef, useState } from 'react';
import { type Pdf, pdfjs, toViewRect } from '@/lib/book';
import type { Ink, Mark } from '@/lib/db';
import { cn } from '@/lib/utils';

type Viewport = ReturnType<Awaited<ReturnType<Pdf['getPage']>>['getViewport']>;
export type Rect = number[]; // [x1, y1, x2, y2], PDF user space
export type Jump = { page: number; top?: number };
export type Pen = { tool: 'pen' | 'highlighter' | 'eraser'; color: string; width: number };

export const MARK_COLORS = {
  yellow: '#fff27a',
  green: '#a8f0a0',
  cyan: '#9fe7f5',
  pink: '#ffb3d9',
  orange: '#ffc98a',
} as const;

const norm = (r: number[]) => [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])];

/** One PDF page: canvas, selectable text, the student's highlights, the book's own links and an optional crop tool. */
export function PdfPage({
  pdf,
  page,
  scale,
  marks,
  find,
  capture,
  focus,
  onSelect,
  onCapture,
  onJump,
  onMark,
  pen,
  onInk,
  onErase,
}: {
  pdf: Pdf;
  page: number;
  scale: number;
  marks: Mark[];
  find?: string;
  capture: boolean;
  focus?: string; // mark id to flash
  onSelect(sel: { rects: Rect[]; quote: string; at: DOMRect } | null): void;
  onCapture(rect: Rect): void;
  onJump(j: Jump): void;
  onMark(m: Mark): void;
  pen?: Pen | null;
  onInk(ink: Ink, box: Rect): void;
  onErase(id: string): void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState<Viewport>();
  const [links, setLinks] = useState<{ rect: number[]; dest?: unknown; url?: string }[]>([]);
  const [drag, setDrag] = useState<{ x: number; y: number; x2: number; y2: number }>();
  const [stroke, setStroke] = useState<number[]>(); // the stroke being drawn, viewport [x, y, pressure, ...]
  const sawPen = useRef(false); // once a stylus is used, finger and palm touches are ignored
  const stylus = useRef(false); // the current stroke comes from a stylus with real pressure

  useEffect(() => {
    let cancelled = false;
    let task: { cancel(): void } | undefined;
    (async () => {
      const p = await pdf.getPage(page);
      const viewport = p.getViewport({ scale });
      const c = canvas.current;
      const t = text.current;
      if (cancelled || !c || !t) return;
      const ratio = window.devicePixelRatio || 1;
      c.width = Math.floor(viewport.width * ratio);
      c.height = Math.floor(viewport.height * ratio);
      c.style.width = `${viewport.width}px`;
      c.style.height = `${viewport.height}px`;
      const render = p.render({ canvas: c, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
      task = render;
      render.promise.catch(() => {}); // cancelled while awaiting annotations below would otherwise go unhandled
      t.replaceChildren();
      t.style.setProperty('--scale-factor', String(scale));
      t.style.setProperty('--total-scale-factor', String(scale));
      const layer = new pdfjs.TextLayer({ textContentSource: p.streamTextContent(), container: t, viewport });
      setVp(viewport);
      const annots = await p.getAnnotations({ intent: 'display' });
      if (!cancelled)
        setLinks(
          annots
            .filter(a => a.subtype === 'Link' && (a.dest || a.url))
            .map(a => ({ rect: toViewRect(viewport, a.rect), dest: a.dest, url: a.url })),
        );
      await Promise.all([render.promise, layer.render()]).catch(() => {});
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, page, scale]);

  // Marks the search term in the text layer.
  useEffect(() => {
    const t = text.current;
    if (!t) return;
    const q = find?.trim().toLowerCase();
    for (const s of t.querySelectorAll('span')) s.classList.toggle('find-hit', !!q && !!s.textContent?.toLowerCase().includes(q));
  });

  const toPdf = (x: number, y: number) => vp?.convertToPdfPoint(x, y) ?? [0, 0];
  const box = () => text.current?.getBoundingClientRect();

  const selection = () => {
    const sel = window.getSelection();
    const b = box();
    if (!sel || sel.isCollapsed || !b || !text.current?.contains(sel.anchorNode)) return onSelect(null);
    const range = sel.getRangeAt(0);
    const rects = [...range.getClientRects()]
      .filter(r => r.width > 1 && r.height > 1)
      .map(r => norm([...toPdf(r.left - b.left, r.top - b.top), ...toPdf(r.right - b.left, r.bottom - b.top)]));
    const quote = sel.toString().replace(/\s+/g, ' ').trim();
    if (rects.length && quote) onSelect({ rects, quote, at: range.getBoundingClientRect() });
  };

  const follow = async (l: (typeof links)[number]) => {
    if (l.url) return window.open(l.url, '_blank', 'noopener,noreferrer');
    const d = (typeof l.dest === 'string' ? await pdf.getDestination(l.dest) : l.dest) as unknown[] | null;
    if (!d) return;
    const target = (typeof d[0] === 'number' ? d[0] : await pdf.getPageIndex(d[0] as never)) + 1;
    const kind = (d[1] as { name?: string })?.name;
    const top = kind === 'XYZ' ? d[3] : kind === 'FitH' || kind === 'FitBH' ? d[2] : undefined;
    onJump({ page: target, top: typeof top === 'number' ? top : undefined });
  };

  // Removes a stroke that passes within 8px of the eraser.
  const erase = (x: number, y: number) => {
    if (!vp) return;
    for (const m of marks) {
      const p = m.ink?.points ?? [];
      for (let i = 0; i < p.length; i += 3) {
        const [vx, vy] = vp.convertToViewportPoint(p[i] ?? 0, p[i + 1] ?? 0) as [number, number];
        if (Math.hypot(vx - x, vy - y) < 8) {
          onErase(m.id);
          break;
        }
      }
    }
  };

  const view = (r: Rect) => {
    const [x1, y1, x2, y2] = vp ? toViewRect(vp, r) : [0, 0, 0, 0];
    return { left: x1, top: y1, width: x2 - x1, height: y2 - y1 };
  };

  return (
    <div className="paper-surface relative mx-auto bg-white shadow" style={vp && { width: vp.width, height: vp.height }}>
      <canvas ref={canvas} className="block" />
      {vp &&
        marks
          .filter(m => m.kind !== 'ink')
          .map(m =>
            m.rects.map((r, i) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: a mark's rects never reorder
                key={`${m.id}-${i}`}
                className={cn(
                  'pointer-events-none absolute',
                  m.kind === 'figure' && 'border-2 border-dashed border-omitted',
                  focus === m.id && 'animate-pulse ring-2 ring-primary',
                )}
                style={{
                  ...view(r),
                  background: m.kind === 'highlight' ? MARK_COLORS[m.color ?? 'yellow'] : undefined,
                  mixBlendMode: 'multiply',
                }}
              />
            )),
          )}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: reads the text the student selected; selecting is done by the browser */}
      <div ref={text} className="textLayer" onMouseUp={selection} onKeyUp={selection} />
      {vp &&
        links.map((l, i) => {
          const s = view(l.rect);
          return (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: a page's links never reorder
              key={i}
              type="button"
              aria-label={l.url ? 'Open link' : 'Go to linked page'}
              onClick={() => follow(l)}
              className="absolute z-[3] hover:bg-[#689bf7]/15"
              style={s}
            />
          );
        })}
      {vp &&
        marks
          .filter(m => m.kind === 'highlight' && m.rects[0])
          .map(m => {
            const s = view(m.rects[0] as Rect);
            return (
              <button
                key={m.id}
                type="button"
                aria-label={m.note ? 'Open annotation' : 'Edit highlight'}
                onClick={() => onMark(m)}
                className="absolute z-[4] -translate-x-full rounded-full bg-white/80 p-0.5 text-primary"
                style={{ left: s.left, top: s.top - 2 }}
              >
                <MessageSquareText className={cn('size-3.5', !m.note && 'opacity-30')} />
              </button>
            );
          })}
      {vp && (
        <svg aria-hidden className="pointer-events-none absolute inset-0 z-[2]" width={vp.width} height={vp.height}>
          {marks
            .filter(m => m.kind === 'ink' && m.ink)
            .map(m => {
              const k = m.ink as Ink;
              const pts: number[] = [];
              for (let i = 0; i + 1 < k.points.length; i += 3)
                pts.push(
                  ...(vp.convertToViewportPoint(k.points[i] ?? 0, k.points[i + 1] ?? 0) as number[]),
                  k.points[i + 2] ?? 0.5,
                );
              return <InkPath key={m.id} points={pts} ink={k} scale={scale} />;
            })}
          {stroke && pen && pen.tool !== 'eraser' && (
            <InkPath
              points={stroke}
              ink={{ color: pen.color, width: pen.width, points: [], tool: pen.tool, stylus: stylus.current }}
              scale={scale}
            />
          )}
        </svg>
      )}
      {pen && vp && (
        // Handwriting: a stylus (Apple Pencil, S Pen…) or a mouse draws; after a stylus is seen, touches are ignored.
        <div
          role="presentation"
          className={cn('absolute inset-0 z-[6] touch-none', pen.tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair')}
          onPointerDown={e => {
            if (e.pointerType === 'pen') sawPen.current = true;
            else if (e.pointerType === 'touch' && sawPen.current) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const b = e.currentTarget.getBoundingClientRect();
            const x = e.clientX - b.left;
            const y = e.clientY - b.top;
            if (pen.tool === 'eraser') return erase(x, y);
            stylus.current = e.pointerType === 'pen';
            setStroke([x, y, e.pointerType === 'pen' ? e.pressure : 0.5]);
          }}
          onPointerMove={e => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const b = e.currentTarget.getBoundingClientRect();
            const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
            if (pen.tool === 'eraser') return erase(e.clientX - b.left, e.clientY - b.top);
            const add: number[] = [];
            for (const ev of events)
              add.push(ev.clientX - b.left, ev.clientY - b.top, ev.pointerType === 'pen' ? ev.pressure : 0.5);
            setStroke(s => (s ? [...s, ...add] : s));
          }}
          onPointerUp={() => {
            if (stroke && stroke.length >= 6) {
              const points: number[] = [];
              const xs: number[] = [];
              const ys: number[] = [];
              for (let i = 0; i < stroke.length; i += 3) {
                const [px, py] = toPdf(stroke[i] ?? 0, stroke[i + 1] ?? 0) as [number, number];
                points.push(round(px), round(py), round(stroke[i + 2] ?? 0.5));
                xs.push(px);
                ys.push(py);
              }
              onInk({ color: pen.color, width: pen.width, points }, [
                Math.min(...xs),
                Math.min(...ys),
                Math.max(...xs),
                Math.max(...ys),
              ]);
            }
            setStroke(undefined);
          }}
          onPointerCancel={() => setStroke(undefined)}
        />
      )}
      {capture && vp && (
        // Drag a box over a figure, table or diagram to capture it.
        <div
          role="presentation"
          className="absolute inset-0 z-[5] cursor-crosshair"
          onPointerDown={e => {
            const b = e.currentTarget.getBoundingClientRect();
            e.currentTarget.setPointerCapture(e.pointerId);
            const x = e.clientX - b.left;
            const y = e.clientY - b.top;
            setDrag({ x, y, x2: x, y2: y });
          }}
          onPointerMove={e => {
            if (!drag) return;
            const b = e.currentTarget.getBoundingClientRect();
            setDrag({ ...drag, x2: e.clientX - b.left, y2: e.clientY - b.top });
          }}
          onPointerUp={() => {
            if (drag && Math.abs(drag.x2 - drag.x) > 8 && Math.abs(drag.y2 - drag.y) > 8)
              onCapture(norm([...toPdf(drag.x, drag.y), ...toPdf(drag.x2, drag.y2)]));
            setDrag(undefined);
          }}
        >
          {drag && (
            <div
              className="absolute border-2 border-primary bg-primary/10"
              style={{
                left: Math.min(drag.x, drag.x2),
                top: Math.min(drag.y, drag.y2),
                width: Math.abs(drag.x2 - drag.x),
                height: Math.abs(drag.y2 - drag.y),
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** Renders a crop of a page to a JPEG data URL, for previews and for notebook pages and flashcards. */
export async function renderCrop(pdf: Pdf, page: number, rect: Rect, maxWidth = 900) {
  const p = await pdf.getPage(page);
  const base = p.getViewport({ scale: 1 });
  const [x1, y1, x2, y2] = toViewRect(base, rect);
  const scale = Math.min(4, maxWidth / Math.max(1, x2 - x1));
  const vp = p.getViewport({ scale });
  const full = document.createElement('canvas');
  full.width = Math.ceil(vp.width);
  full.height = Math.ceil(vp.height);
  await p.render({ canvas: full, viewport: vp }).promise;
  const out = document.createElement('canvas');
  out.width = Math.ceil((x2 - x1) * scale);
  out.height = Math.ceil((y2 - y1) * scale);
  out.getContext('2d')?.drawImage(full, x1 * scale, y1 * scale, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/jpeg', 0.8);
}

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * A stroke drawn the way notes apps do: a smoothed outline whose width follows pen pressure (or drawing speed without a stylus).
 * The highlighter is wide, even and see-through, and multiplies with the page so text stays readable.
 */
function InkPath({ points, ink, scale }: { points: number[]; ink: Ink; scale: number }) {
  const input: [number, number, number][] = [];
  for (let i = 0; i + 1 < points.length; i += 3) input.push([points[i] ?? 0, points[i + 1] ?? 0, points[i + 2] ?? 0.5]);
  const marker = ink.tool === 'highlighter';
  const outline = getStroke(input, {
    size: ink.width * scale * (marker ? 6 : 1.6),
    thinning: marker ? 0 : 0.55,
    smoothing: 0.6,
    streamline: 0.45,
    simulatePressure: !marker && !ink.stylus,
    last: true,
  });
  if (!outline.length) return null;
  let d = `M${outline[0]?.[0]?.toFixed(1)} ${outline[0]?.[1]?.toFixed(1)}Q`;
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i] as number[];
    const [x1, y1] = outline[(i + 1) % outline.length] as number[];
    d += `${x0?.toFixed(1)} ${y0?.toFixed(1)} ${(((x0 ?? 0) + (x1 ?? 0)) / 2).toFixed(1)} ${(((y0 ?? 0) + (y1 ?? 0)) / 2).toFixed(1)} `;
  }
  return (
    <path d={`${d}Z`} fill={ink.color} opacity={marker ? 0.38 : 1} style={marker ? { mixBlendMode: 'multiply' } : undefined} />
  );
}
