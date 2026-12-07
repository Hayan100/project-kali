import type { Question } from '@usmle/core';
import { NotebookText, Trash2, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import Highlighter from 'web-highlighter';
import type { Highlight, HighlightColor } from '@/lib/db';
import { safeHtml } from '@/lib/html';
import { cn } from '@/lib/utils';
import { useSettings } from './settings-store';

const COLORS: HighlightColor[] = ['yellow', 'green', 'cyan', 'pink', 'orange'];

export type Clips = Partial<Record<'flashcard' | 'notebook', (html: string) => void>>;
const CLIP_ICONS = { flashcard: Zap, notebook: NotebookText };

/** The selected part of the page as HTML, without images (theirs are short-lived blob URLs). */
export function selectionHtml() {
  const sel = getSelection();
  if (!sel?.rangeCount || sel.isCollapsed) return '';
  const div = document.createElement('div');
  div.append(sel.getRangeAt(0).cloneContents());
  for (const img of div.querySelectorAll('img')) img.remove();
  return div.innerHTML.trim();
}

interface Props {
  html: string;
  images?: Question['images'];
  where: Highlight['where'];
  saved: Highlight[];
  onChange(list: Highlight[]): void;
  onClip?: Clips; // adds "flashcard" / "notebook" to the menu of a new selection
  className?: string;
}

// HTML the student can highlight: select text, pick a colour; click a highlight to recolour or remove it.
// Mount with a key per question: saved highlights are applied once, on mount.
export function Highlightable({ html, images, where, saved, onChange, onClip, className }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const hl = useRef<Highlighter>(null);
  const list = useRef(saved.filter(h => h.where === where));
  const [menu, setMenu] = useState<{ x: number; y: number; id?: string } | null>(null);
  const content = useMemo(() => safeHtml(html, images), [html, images]);
  const multicolor = useSettings(s => s.multicolor);

  useEffect(() => {
    if (!root.current) return;
    const h = new Highlighter({ $root: root.current, wrapTag: 'mark', style: { className: 'hl' } });
    for (const s of list.current) {
      h.fromStore(s.startMeta, s.endMeta, s.text, s.id);
      h.addClass(`hl-${s.color}`, s.id);
    }
    hl.current = h;
    return () => h.dispose();
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('mousedown', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('mousedown', close);
    };
  }, [menu]);

  const save = (next: Highlight[]) => {
    list.current = next;
    onChange(next);
  };

  const onMouseUp = () => {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !root.current?.contains(sel.anchorNode)) return;
    if (!multicolor && !onClip) return addHighlight('yellow');
    const r = sel.getRangeAt(0).getBoundingClientRect();
    setMenu({ x: r.left + r.width / 2, y: r.top });
  };

  const onClick = (e: React.MouseEvent) => {
    const id = hl.current?.getIdByDom(e.target as HTMLElement);
    if (id) setMenu({ x: e.clientX, y: e.clientY - 8, id });
  };

  const pick = (color: HighlightColor) => {
    const h = hl.current;
    if (!h || !menu) return;
    if (menu.id) {
      const old = list.current.find(s => s.id === menu.id);
      if (old) h.removeClass(`hl-${old.color}`, old.id);
      h.addClass(`hl-${color}`, menu.id);
      save(list.current.map(s => (s.id === menu.id ? { ...s, color } : s)));
    } else addHighlight(color);
    setMenu(null);
  };

  function addHighlight(color: HighlightColor) {
    const sel = getSelection();
    if (!hl.current || !sel?.rangeCount) return;
    const src = hl.current.fromRange(sel.getRangeAt(0), { selection: 'clear' });
    if (!src) return;
    hl.current.addClass(`hl-${color}`, src.id);
    const { id, startMeta, endMeta, text } = src;
    save([...list.current, { id, where, color, startMeta, endMeta, text }]);
  }

  const remove = () => {
    if (!menu?.id) return;
    hl.current?.remove(menu.id);
    save(list.current.filter(s => s.id !== menu.id));
    setMenu(null);
  };

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: mouse-only extra; content stays readable without it */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: same as above */}
      <div
        ref={root}
        className={cn('prose-q', className)}
        onMouseUp={onMouseUp}
        onClick={onClick}
        // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by safeHtml
        dangerouslySetInnerHTML={content}
      />
      {menu && (
        <div
          role="toolbar"
          aria-label="Highlight"
          className="fixed z-50 flex -translate-x-1/2 -translate-y-full items-center gap-2 rounded-lg bg-[#1f1f1f] px-3 py-2 shadow-lg"
          style={{ left: menu.x, top: menu.y - 6 }}
          onMouseDown={e => {
            e.preventDefault(); // keep the text selection
            e.stopPropagation();
          }}
        >
          {(multicolor || menu.id ? COLORS : COLORS.slice(0, 1)).map(c => (
            <button
              key={c}
              type="button"
              aria-label={`Highlight ${c}`}
              className={`hl-${c} size-6 rounded-full`}
              onClick={() => pick(c)}
            />
          ))}
          {!menu.id &&
            Object.entries(onClip ?? {}).map(([kind, run]) => {
              const Icon = CLIP_ICONS[kind as keyof Clips];
              return (
                <button
                  key={kind}
                  type="button"
                  aria-label={`Add to ${kind}`}
                  title={`Add to ${kind}`}
                  className="grid size-6 place-items-center rounded text-white hover:bg-white/15"
                  onClick={() => {
                    run(selectionHtml());
                    setMenu(null);
                  }}
                >
                  <Icon className="size-4" />
                </button>
              );
            })}
          {menu.id && (
            <button
              type="button"
              aria-label="Remove highlight"
              className="grid size-6 place-items-center rounded text-white hover:bg-white/15"
              onClick={remove}
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      )}
    </>
  );
}
