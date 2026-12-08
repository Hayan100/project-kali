import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/** Premium searchable dropdown. With `custom`, the typed text can be picked when nothing in the list fits. */
export function Combobox({
  label,
  value,
  options,
  onChange,
  placeholder = 'Select…',
  custom,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange(value: string): void;
  placeholder?: string;
  custom?: string; // label for the "use what I typed" row, e.g. "Use"
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter(o => o.toLowerCase().includes(q)) : options;
  }, [options, query]);
  const typed = query.trim();
  const rows = custom && typed && !options.some(o => o.toLowerCase() === typed.toLowerCase()) ? [...matches, typed] : matches;

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (v: string) => {
    onChange(v);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={box} className="relative">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-[#2d3540]">
        {label}
      </label>
      <button
        id={id}
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(o => !o);
          setActive(0);
        }}
        className={cn(
          'flex h-12 w-full items-center justify-between gap-2 rounded-xl border bg-[#f8f9fb] px-4 text-left text-base transition',
          open ? 'border-primary bg-white ring-4 ring-primary/10' : 'border-[#e3e6ea] hover:border-[#c9ced5]',
        )}
      >
        <span className={cn('truncate', !value && 'text-[#8a93a0]')}>{value || placeholder}</span>
        <ChevronDown className={cn('size-4 shrink-0 text-[#8a93a0] transition', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="absolute z-50 mt-2 w-full overflow-hidden rounded-xl border border-[#e3e6ea] bg-white shadow-[0_18px_40px_-12px_rgba(20,21,25,0.25)]">
          <div className="flex items-center gap-2 border-b border-[#eef0f2] px-3">
            <Search className="size-4 text-[#8a93a0]" />
            <input
              // biome-ignore lint/a11y/noAutofocus: the list was just opened to search it
              autoFocus
              value={query}
              onChange={e => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') setActive(a => Math.min(a + 1, rows.length - 1));
                else if (e.key === 'ArrowUp') setActive(a => Math.max(a - 1, 0));
                else if (e.key === 'Enter' && rows[active]) choose(rows[active]);
                else if (e.key === 'Escape') setOpen(false);
                else return;
                e.preventDefault();
              }}
              placeholder="Type to search"
              aria-label={`Search ${label}`}
              className="h-11 w-full bg-transparent text-base outline-none"
            />
          </div>
          <div ref={list} className="max-h-64 overflow-y-auto p-1.5">
            {rows.map((o, i) => (
              <button
                key={o}
                type="button"
                tabIndex={-1}
                aria-pressed={o === value}
                onPointerMove={() => setActive(i)}
                onClick={() => choose(o)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm',
                  i === active && 'bg-[#fbe8eb] text-[#9a2232]',
                )}
              >
                <span>{i === matches.length && custom ? `${custom} “${o}”` : o}</span>
                {o === value && <Check className="size-4 shrink-0 text-primary" />}
              </button>
            ))}
            {!rows.length && <p className="px-3 py-6 text-center text-sm text-muted-foreground">No matches</p>}
          </div>
        </div>
      )}
    </div>
  );
}
