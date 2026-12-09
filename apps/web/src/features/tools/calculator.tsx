import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { type Calc, press, START } from './calc';

const KEYS = [
  ['MC', 'MR', 'M+', 'M−', '←'],
  ['7', '8', '9', '÷', 'C'],
  ['4', '5', '6', '×', '√'],
  ['1', '2', '3', '−', '%'],
  ['0', '.', '±', '+', '1/x'],
];
const KEYBOARD: Record<string, string> = { '/': '÷', '*': '×', '-': '−', Enter: '=', Backspace: '←', Escape: 'C' };

/** A floating calculator the student can drag around while reading the question. */
export function Calculator({ onClose }: { onClose(): void }) {
  const [calc, setCalc] = useState<Calc>(START);
  const [pos, setPos] = useState({ x: window.innerWidth - 300, y: 80 });
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    const move = (e: PointerEvent) => drag.current && setPos({ x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy });
    const up = () => {
      drag.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, []);

  const key = (k: string) => setCalc(c => press(c, k));

  return (
    <section
      aria-label="Calculator"
      className="fixed z-40 w-64 overflow-hidden rounded-lg border border-[#c9ccd1] bg-[#f4f5f7] font-sans shadow-xl"
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={e => {
        const k = KEYBOARD[e.key] ?? e.key;
        if (/^[0-9.]$/.test(k) || ['+', '−', '×', '÷', '=', '←', 'C', '%'].includes(k)) {
          e.preventDefault();
          key(k);
        }
      }}
    >
      <header
        onPointerDown={e => {
          drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
        }}
        className="flex cursor-move items-center bg-(--bar) px-3 py-1.5 text-sm text-white select-none"
      >
        Calculator
        <button type="button" aria-label="Close calculator" onClick={onClose} className="ml-auto">
          <X className="size-4" />
        </button>
      </header>
      <output className="m-2 block truncate rounded border border-[#c9ccd1] bg-white px-2 py-2 text-right text-xl tabular-nums">
        <span className="block h-4 text-xs text-[#8d99a6]">
          {calc.memory !== 0 && <span className="float-left">M</span>}
          {calc.op !== null && calc.acc !== null && `${String(Number.parseFloat(calc.acc.toPrecision(12)))} ${calc.op}`}
        </span>
        {calc.display}
      </output>
      <div className="grid grid-cols-5 gap-1 p-2 pt-0">
        {KEYS.flat().map(k => (
          <button
            key={k}
            type="button"
            onClick={() => key(k)}
            aria-pressed={calc.op === k && calc.fresh ? true : undefined}
            className={cn(
              'h-9 rounded border border-[#c9ccd1] bg-white text-sm hover:bg-[#e8eaed] active:bg-[#d5d8dc]',
              /^[0-9.]$/.test(k) && 'font-semibold',
              calc.op === k && calc.fresh && 'border-primary bg-primary/10 font-semibold text-primary hover:bg-primary/15',
            )}
          >
            {k}
          </button>
        ))}
        <button
          type="button"
          onClick={() => key('=')}
          className="col-span-5 h-9 rounded bg-primary text-sm text-white hover:opacity-90"
        >
          =
        </button>
      </div>
    </section>
  );
}
