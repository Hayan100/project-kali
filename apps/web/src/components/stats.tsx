import { type ReactNode, useState } from 'react';
import { cn } from '@/lib/utils';

// Shared pieces of the Performance and Test Analysis pages, drawn like UWorld's.

export type Part = { label: string; value: number; color: string };

const R = 87; // outer radius, in a 200 x 200 box
const r = 76; // inner radius: a thin ring
const at = (radius: number, turn: number) => {
  const a = turn * 2 * Math.PI;
  return `${(radius * Math.sin(a)).toFixed(3)},${(-radius * Math.cos(a)).toFixed(3)}`;
};
const arc = (from: number, to: number) => {
  const big = to - from > 0.5 ? 1 : 0;
  return `M${at(R, from)} A${R},${R} 0 ${big} 1 ${at(R, to)} L${at(r, to)} A${r},${r} 0 ${big} 0 ${at(r, from)} Z`;
};

/**
 * Ring chart. The `main` part is solid and the rest faint; hovering a part makes it solid and puts its share in the middle.
 * Each part's name and count are also listed beside the chart, so colour is never the only label.
 */
export function Donut({ parts, main = 0 }: { parts: Part[]; main?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = parts.reduce((s, p) => s + p.value, 0);
  const shown = hover ?? main;
  const pct = total ? Math.round((parts[shown].value / total) * 100) : 0;
  let start = 0;
  return (
    <div className="relative size-44 shrink-0">
      <svg
        viewBox="-100 -100 200 200"
        className="size-full"
        role="img"
        aria-label={parts.map(p => `${p.label} ${p.value}`).join(', ')}
      >
        <circle r={(R + r) / 2} fill="none" stroke="#f3f3f3" strokeWidth={R - r} />
        {total > 0 &&
          parts.map((p, i) => {
            const from = start;
            start += p.value / total;
            if (!p.value) return null;
            return (
              // biome-ignore lint/a11y/noStaticElementInteractions: hover only highlights; the same numbers are listed beside the chart
              <path
                key={p.label}
                d={arc(from, Math.min(start, from + 0.99999))}
                fill={p.color}
                fillOpacity={i === shown ? 1 : 0.2}
                stroke="#fff"
                strokeWidth={1}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              />
            );
          })}
      </svg>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center text-[#212529]">
        <div>
          <div className="text-[27px] leading-tight">{pct}%</div>
          <div className="text-[15px]">{parts[shown].label}</div>
        </div>
      </div>
    </div>
  );
}

/** Gray count pill. */
export const Pill = ({ children }: { children: ReactNode }) => (
  <span className="rounded-[11px] bg-[#e8e8e8] px-[7px] py-px text-xs text-[#4a4a4a]">{children}</span>
);

/** A titled list of label + pill rows. */
export function StatList({ title, rows }: { title: string; rows: [ReactNode, ReactNode][] }) {
  return (
    <div className="min-w-0 flex-1">
      <h3 className="mb-2 text-base text-[#212529]">{title}</h3>
      {rows.map(([label, value], i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed rows
        <div key={i} className="flex items-center justify-between gap-3 border-b border-[#e7eaec] py-2.5 text-sm">
          <span className="text-[#4a4a4a]">{label}</span>
          <Pill>{value}</Pill>
        </div>
      ))}
    </div>
  );
}

/** A coloured dot for legends. */
export const Dot = ({ color, className }: { color: string; className?: string }) => (
  <span className={cn('inline-block size-3 shrink-0 rounded-full', className)} style={{ background: color }} />
);

export const COLORS = {
  correct: 'var(--correct)',
  incorrect: 'var(--incorrect)',
  omitted: 'var(--omitted)',
  used: 'var(--used)',
};
