import { ArrowDown, ArrowUp, ChevronDown, Minus, Plus } from 'lucide-react';
import { Fragment, useState } from 'react';
import { useCompactLayout } from '@/app/mobile-navigation';
import { COLORS } from '@/components/stats';
import { cn } from '@/lib/utils';
import type { Row } from './performance';

export type Kind = 'correct' | 'incorrect' | 'omitted';
export type Bars = { show: 'none' | 'score' | 'usage'; kinds: Kind[] };
export const DEFAULT_BARS: Bars = { show: 'score', kinds: ['correct'] };
const KINDS: Kind[] = ['correct', 'incorrect', 'omitted'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "Show:" menus above a breakdown: bar type (Score/Usage/None) and, for score bars, which answers they show. */
export function BarControls({ value, onChange, usage = true }: { value: Bars; onChange(b: Bars): void; usage?: boolean }) {
  const [open, setOpen] = useState(false);
  const label =
    value.kinds.length === 3
      ? 'All'
      : value.kinds.length === 1
        ? `${cap(value.kinds[0])} Only`
        : value.kinds.map(cap).join(', ') || 'None';
  return (
    <div className="flex items-end gap-4 text-sm">
      <label className="flex items-center gap-2">
        <span className="text-[#8d99a6]">Show:</span>
        <select
          value={value.show}
          onChange={e => onChange({ ...value, show: e.target.value as Bars['show'] })}
          className="w-36 border-b border-[#ccc] bg-transparent py-1 outline-none"
        >
          <option value="none">None</option>
          <option value="score">Score</option>
          {usage && <option value="usage">Usage</option>}
        </select>
      </label>
      {value.show === 'score' && (
        <div className="relative">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(o => !o)}
            className="flex w-40 items-center justify-between border-b border-[#ccc] py-1"
          >
            {label} <ChevronDown className="size-4 text-[#8d99a6]" />
          </button>
          {open && (
            <div className="absolute z-20 mt-1 w-40 rounded border bg-white py-1 shadow-lg">
              {KINDS.map(k => (
                <label key={k} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-[#f3f3f4]">
                  <input
                    type="checkbox"
                    checked={value.kinds.includes(k)}
                    onChange={() =>
                      onChange({
                        ...value,
                        kinds: value.kinds.includes(k)
                          ? value.kinds.filter(x => x !== k)
                          : KINDS.filter(x => x === k || value.kinds.includes(x)),
                      })
                    }
                  />
                  {cap(k)}
                </label>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Bar under a row's name: answered split by kind (score), or used out of total (usage). */
function Bar({ row, bars }: { row: Row; bars: Bars }) {
  if (bars.show === 'none') return null;
  const base = bars.show === 'usage' ? row.total : row.correct + row.incorrect + row.omitted;
  const parts: [string, number][] = bars.show === 'usage' ? [[COLORS.used, row.used]] : bars.kinds.map(k => [COLORS[k], row[k]]);
  return (
    <div className="mt-1.5 flex h-[5px] w-full max-w-48 gap-px overflow-hidden rounded-full bg-[#e9ecef]">
      {base > 0 &&
        parts.map(([color, n]) => n > 0 && <span key={color} style={{ width: `${(n / base) * 100}%`, background: color }} />)}
    </div>
  );
}

const share = (n: number, row: Row) => {
  const base = row.correct + row.incorrect + row.omitted;
  return `${n} (${base ? Math.round((n / base) * 100) : 0}%)`;
};

type Col = { key: keyof Row | 'prank'; label: string };

/**
 * Subject/system/topic table, as on UWorld's Reports and Test Analysis: + opens a row's drill-down (`expand`), headers sort.
 * `usage` shows "used/total" (bank reports) instead of "Total Q" (one test). `prank` gives a row's percentile rank.
 */
export function Breakdown({
  rows,
  bars,
  expand,
  usage = false,
  prank,
}: {
  rows: Row[];
  bars: Bars;
  expand?: (name: string) => Row[];
  usage?: boolean;
  prank?: (name: string) => number | null;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const compact = useCompactLayout(); // phones show Name, Usage and Correct only, as UWorld's app does
  const [sort, setSort] = useState<{ key: Col['key']; desc: boolean }>({ key: 'name', desc: false });
  const all: Col[] = [
    { key: 'name', label: 'Name' },
    usage ? { key: 'used', label: 'Usage' } : { key: 'total', label: 'Total Q' },
    { key: 'correct', label: 'Correct Q' },
    { key: 'incorrect', label: 'Incorrect Q' },
    { key: 'omitted', label: 'Omitted Q' },
    ...(prank ? [{ key: 'prank' as const, label: 'P-Rank' }] : []),
  ];
  const cols = compact ? all.slice(0, 3) : all;
  const value = (r: Row, k: Col['key']) => (k === 'prank' ? (prank?.(r.name) ?? -1) : (r[k] ?? -1));
  const sorted = [...rows].sort((a, b) => {
    const x = value(a, sort.key);
    const y = value(b, sort.key);
    const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number);
    return sort.desc ? -c : c;
  });
  const toggle = (name: string) =>
    setOpen(o => {
      const next = new Set(o);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  const allOpen = rows.length > 0 && rows.every(r => open.has(r.name));

  const cells = (r: Row, child: boolean) => (
    <>
      <td className={cn('py-3 pr-3', child && 'pl-6 text-[#4a4a4a]')}>
        {r.name}
        {!child && <Bar row={r} bars={bars} />}
      </td>
      <td className="px-3">{usage ? `${r.used}/${r.total}` : r.total}</td>
      <td className="px-3">{share(r.correct, r)}</td>
      {!compact && <td className="px-3">{share(r.incorrect, r)}</td>}
      {!compact && <td className="px-3">{share(r.omitted, r)}</td>}
      {prank && !compact && <td className="px-3">{ordinal(prank(r.name))}</td>}
    </>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-[#212529]">
        <thead className="bg-[#f3f3f4] text-left text-xs uppercase">
          <tr>
            <th className="w-10 px-3 py-3">
              {expand && (
                <button
                  type="button"
                  aria-label={allOpen ? 'Collapse all' : 'Expand all'}
                  onClick={() => setOpen(allOpen ? new Set() : new Set(rows.map(r => r.name)))}
                >
                  {allOpen ? <Minus className="size-4" /> : <Plus className="size-4" />}
                </button>
              )}
            </th>
            {cols.map(c => (
              <th
                key={c.key}
                className="px-3 py-3 font-semibold"
                aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined}
              >
                <button
                  type="button"
                  className="flex items-center gap-1 uppercase"
                  onClick={() => setSort(s => ({ key: c.key, desc: s.key === c.key ? !s.desc : c.key !== 'name' }))}
                >
                  {c.label}
                  {sort.key === c.key && (sort.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map(r => (
            <Fragment key={r.name}>
              <tr className="border-b border-[#f1f1f1]">
                <td className="px-3">
                  {expand && (
                    <button
                      type="button"
                      aria-expanded={open.has(r.name)}
                      aria-label={`Show details for ${r.name}`}
                      onClick={() => toggle(r.name)}
                    >
                      {open.has(r.name) ? <Minus className="size-4" /> : <Plus className="size-4" />}
                    </button>
                  )}
                </td>
                {cells(r, false)}
              </tr>
              {expand &&
                open.has(r.name) &&
                expand(r.name)
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map(c => (
                    <tr key={c.name} className="border-b border-[#f1f1f1] bg-[#fafafa]">
                      <td />
                      {cells(c, true)}
                    </tr>
                  ))}
            </Fragment>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={cols.length + 1} className="px-3 py-6 text-center text-[#8d99a6]">
                Nothing matches.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** 84 -> "84th", null -> "-". */
export function ordinal(n: number | null) {
  if (n === null) return '-';
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
}
