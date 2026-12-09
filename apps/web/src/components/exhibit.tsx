import { Headphones, MoveDiagonal, MoveHorizontal, NotebookText, RotateCcw, X, Zap, ZoomIn, ZoomOut } from 'lucide-react';
import { type MouseEvent, type ReactNode, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

type Size = { width: number; height: number };
export type ExhibitItem = {
  title: string;
  credit?: string;
  src?: string;
  dimensions?: Size;
  media?: ReactNode;
  kind?: 'audio' | 'video';
};
/** Where a picture can be saved: called with HTML holding a copy of it. */
export type ExhibitClips = Partial<Record<'flashcard' | 'notebook', (html: string) => void>>;

const SCREEN_MARGIN = 24;
const CHROME_ALLOWANCE = 160;
const MIN_WINDOW_WIDTH = 176;

const MIN = 0.5;
const MAX = 6;
const clamp = (s: number) => Math.min(MAX, Math.max(MIN, s));
const escHtml = (text: string) => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

/** A lasting copy of a picture (question pictures are short-lived blob: URLs), sized to keep backups small. */
async function savedCopy(item: ExhibitItem) {
  const img = new Image();
  img.src = item.src ?? '';
  await img.decode();
  const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not copy this picture.');
  ctx.fillStyle = '#fff'; // transparent PNGs would turn black as JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const title = escHtml(item.title);
  return `<p><img src="${canvas.toDataURL('image/jpeg', 0.8)}" alt="${title}"></p><p><em>${title}</em></p>`;
}

/** The exhibit window: a figure, video or audio shown large, with zoom and drag-to-move for pictures. */
export function Exhibit({ item, onClose, clips }: { item: ExhibitItem | null; onClose(): void; clips?: ExhibitClips }) {
  return (
    <Dialog open={!!item} onOpenChange={open => !open && onClose()}>
      {item && <ExhibitWindow key={item.src ?? `${item.kind}:${item.title}`} item={item} onClose={onClose} clips={clips} />}
    </Dialog>
  );
}

function ExhibitWindow({ item, onClose, clips }: { item: ExhibitItem; onClose(): void; clips?: ExhibitClips }) {
  const [intrinsic, setIntrinsic] = useState(item.dimensions);
  const [resizedWidth, setResizedWidth] = useState<number>();
  const dialog = useRef<HTMLDivElement>(null);
  const resizing = useRef<{ x: number; y: number; startWidth: number } | null>(null);
  const audio = item.kind === 'audio';
  const picture = !!item.src;
  const ResizeIcon = audio ? MoveHorizontal : MoveDiagonal;
  const media = intrinsic ?? (picture ? { width: 440, height: 300 } : { width: 640, height: 360 });
  const aspectRatio = media.width / media.height;
  const naturalWidth = Math.min(Math.max(220, media.width), 820, 490 * aspectRatio);
  const preferredWidth = resizedWidth ?? (audio ? 360 : naturalWidth);
  const stageWidth = `min(${preferredWidth}px, max(1px, calc((100dvh - ${CHROME_ALLOWANCE}px) * ${aspectRatio})))`;
  const dialogWidth = audio ? preferredWidth : `max(${MIN_WINDOW_WIDTH}px, ${stageWidth})`;
  const stageStyle = { aspectRatio, width: `min(100%, ${stageWidth})` };

  const resizeBy = (startWidth: number, dx: number, dy: number) => {
    const verticalChange = audio ? 0 : dy * aspectRatio;
    const change = Math.abs(dx) >= Math.abs(verticalChange) ? dx : verticalChange;
    const viewportWidth = window.innerWidth - SCREEN_MARGIN;
    const maxWidth = audio ? viewportWidth : Math.min(viewportWidth, (window.innerHeight - CHROME_ALLOWANCE) * aspectRatio);
    const limit = Math.max(MIN_WINDOW_WIDTH, maxWidth);
    setResizedWidth(Math.min(limit, Math.max(MIN_WINDOW_WIDTH, startWidth + change)));
  };

  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const reset = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };
  const zoom = (by: number) => setScale(s => clamp(s * by));
  const [saveError, setSaveError] = useState<string>();
  const save = async (to: (html: string) => void) => {
    try {
      const html = await savedCopy(item);
      onClose();
      to(html);
    } catch {
      setSaveError('Could not copy this picture.');
    }
  };
  const tool = 'grid size-9 place-items-center rounded-md hover:bg-black/10 disabled:opacity-40';
  const textTool = 'inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm hover:bg-black/10';
  const { notebook, flashcard } = (picture && clips) || {};

  return (
    <DialogContent
      ref={dialog}
      showCloseButton={false}
      className="@container flex max-h-[calc(100dvh-1.5rem)] max-w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden p-0 transition-none sm:max-w-[calc(100vw-1.5rem)]"
      style={{ width: dialogWidth }}
      onKeyDown={e => {
        if (!picture) return;
        if (e.key === '+' || e.key === '=') zoom(1.25);
        else if (e.key === '-') zoom(0.8);
        else if (e.key === '0') reset();
      }}
    >
      <header className="flex shrink-0 items-center gap-1 border-b bg-muted px-3 py-1">
        <DialogTitle className="min-w-0 flex-1 truncate text-base font-medium">Exhibit Display</DialogTitle>
        <button type="button" className={tool} onClick={onClose} aria-label="Close exhibit">
          <X className="size-5" />
        </button>
      </header>
      <DialogDescription className="sr-only">{item.title}</DialogDescription>
      {picture ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: mouse drag to move; the toolbar and keys do the same
        <div
          className="paper-surface relative mx-auto min-h-0 touch-none overflow-hidden bg-white select-none"
          style={{ ...stageStyle, cursor: scale > 1 ? (drag.current ? 'grabbing' : 'grab') : 'default' }}
          onWheel={e => zoom(e.deltaY < 0 ? 1.1 : 0.9)}
          onDoubleClick={() => (scale > 1 ? reset() : setScale(2))}
          onPointerDown={e => {
            drag.current = { x: e.clientX - offset.x, y: e.clientY - offset.y };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={e => {
            const start = drag.current;
            if (start) setOffset({ x: e.clientX - start.x, y: e.clientY - start.y });
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
        >
          <img
            src={item.src}
            alt={item.title}
            draggable={false}
            className="absolute inset-0 size-full object-contain"
            style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }}
            onLoad={e => {
              const { naturalWidth: width, naturalHeight: height } = e.currentTarget;
              if (width && height) setIntrinsic({ width, height });
            }}
          />
        </div>
      ) : audio ? (
        <div className="min-h-0 space-y-3 overflow-auto px-4 py-3 [&_audio]:block [&_audio]:w-full">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Headphones className="size-5 shrink-0 text-primary" /> Use headphones for heart and lung sounds.
          </p>
          {item.media}
        </div>
      ) : (
        <div
          className="relative mx-auto grid min-h-0 place-items-center overflow-hidden bg-black [&_video]:absolute [&_video]:inset-0 [&_video]:size-full [&_video]:max-h-full [&_video]:object-contain"
          style={stageStyle}
          onLoadedMetadataCapture={e => {
            if (e.target instanceof HTMLVideoElement) {
              const { videoWidth: width, videoHeight: height } = e.target;
              if (width && height) setIntrinsic({ width, height });
            }
          }}
        >
          {item.media}
        </div>
      )}
      <footer className="relative flex shrink-0 flex-wrap items-center justify-center gap-1 border-t bg-muted py-1 pr-9 pl-3">
        <p className="mr-auto min-w-0 truncate text-sm text-muted-foreground">
          {item.title}
          {item.credit && <span className="opacity-70"> · {item.credit}</span>}
        </p>
        {saveError && (
          <span role="alert" className="text-sm text-destructive">
            {saveError}
          </span>
        )}
        {notebook && (
          <button type="button" className={textTool} onClick={() => save(notebook)} aria-label="My Notebook" title="My Notebook">
            <NotebookText className="size-4" />
            <span className="hidden @min-[320px]:inline">My Notebook</span>
          </button>
        )}
        {flashcard && (
          <button type="button" className={textTool} onClick={() => save(flashcard)} aria-label="Flashcard" title="Flashcard">
            <Zap className="size-4" />
            <span className="hidden @min-[320px]:inline">Flashcard</span>
          </button>
        )}
        {picture && (
          <>
            <button type="button" className={tool} onClick={() => zoom(1.25)} disabled={scale >= MAX} aria-label="Zoom in">
              <ZoomIn className="size-5" />
            </button>
            <button type="button" className={tool} onClick={() => zoom(0.8)} disabled={scale <= MIN} aria-label="Zoom out">
              <ZoomOut className="size-5" />
            </button>
            <button type="button" className={tool} onClick={reset} aria-label="Reset zoom">
              <RotateCcw className="size-5" />
            </button>
            <span className="hidden w-12 text-center text-sm tabular-nums @min-[245px]:inline">{Math.round(scale * 100)}%</span>
          </>
        )}
        <button
          type="button"
          aria-label="Resize exhibit"
          title="Drag or use arrow keys to resize. Press Home to reset."
          className={cn(
            'absolute right-0 bottom-0 grid size-9 touch-none place-items-center rounded-md text-muted-foreground hover:bg-black/10',
            audio ? 'cursor-ew-resize' : 'cursor-nwse-resize',
          )}
          onPointerDown={e => {
            if (e.button !== 0 || !dialog.current) return;
            resizing.current = { x: e.clientX, y: e.clientY, startWidth: dialog.current.offsetWidth };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={e => {
            const start = resizing.current;
            if (start) resizeBy(start.startWidth, 2 * (e.clientX - start.x), 2 * (e.clientY - start.y));
          }}
          onLostPointerCapture={() => {
            resizing.current = null;
          }}
          onDoubleClick={() => setResizedWidth(undefined)}
          onKeyDown={e => {
            if (!dialog.current) return;
            const dx = e.key === 'ArrowRight' ? 24 : e.key === 'ArrowLeft' ? -24 : 0;
            const dy = audio ? 0 : e.key === 'ArrowDown' ? 24 : e.key === 'ArrowUp' ? -24 : 0;
            if (!dx && !dy && e.key !== 'Home') return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Home') setResizedWidth(undefined);
            else resizeBy(dialog.current.offsetWidth, dx, dy);
          }}
        >
          <ResizeIcon className="size-4" />
        </button>
      </footer>
    </DialogContent>
  );
}

/** Opens any picture clicked inside the wrapped content (figures and pictures inside question text) as an exhibit. */
export function useImageExhibit(clips?: ExhibitClips) {
  const [item, setItem] = useState<ExhibitItem | null>(null);
  const onClick = (e: MouseEvent) => {
    const img = e.target instanceof HTMLImageElement ? e.target : null;
    if (!img?.src || img.closest('button, a')) return;
    const { naturalWidth: width, naturalHeight: height } = img;
    setItem({
      title: img.alt || 'Exhibit',
      credit: img.dataset.credit,
      src: img.src,
      dimensions: width && height ? { width, height } : undefined,
    });
  };
  return { onClick, open: setItem, exhibit: <Exhibit item={item} onClose={() => setItem(null)} clips={clips} /> };
}
