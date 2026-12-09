import { useState } from 'react';
import { PageSkeleton } from '@/components/skeleton';
import { COLORS } from '@/components/stats';
import { cn } from '@/lib/utils';
import { byDate } from './performance';
import { Sheet, usePerformance } from './performance-page';

const CUMULATIVE = '#67b7dc';
const OTHERS = '#a8a8a8';
const RANGES: [string, number][] = [
  ['All time', 0],
  ['Last 7 days', 7],
  ['Last 30 days', 30],
  ['Last 90 days', 90],
  ['Last 365 days', 365],
];
const day = 86_400_000;
const short = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: '2-digit', year: 'numeric' });

type Series = { label: string; color: string; kind: 'dots' | 'line'; values: (number | null)[] };

export function GraphsPage() {
  const data = usePerformance();
  const [tab, setTab] = useState<'date' | 'test'>('date');
  const [days, setDays] = useState(0);
  if (!data) return <PageSkeleton stats={false} />;
  const from = days ? Date.now() - days * day : 0;
  const tests = data.p.byTest.filter(t => t.at >= from);
  const dates = byDate(data.p.byTest, from);

  const tabs = (
    <div className="flex">
      {(
        [
          ['date', 'Performance by Date'],
          ['test', 'Performance by Test'],
        ] as const
      ).map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={tab === key}
          onClick={() => setTab(key)}
          className={cn(
            '-mb-[9px] px-3 py-2',
            tab === key ? 'border-b-2 border-used text-used' : 'text-[#4a4a4a] hover:text-[#212529]',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <Sheet title={tabs}>
      <div className="mb-4 flex justify-end">
        <select
          value={days}
          onChange={e => setDays(Number(e.target.value))}
          aria-label="Date range"
          className="bg-transparent py-1 outline-none"
        >
          {RANGES.map(([label, n]) => (
            <option key={n} value={n}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {tab === 'date' ? (
        <LineChart
          keys={dates.map(d => String(d.at))}
          xLabel="Date"
          labels={dates.map(d => short(d.at))}
          tips={dates.map(d => `${short(d.at)} · ${d.count} questions`)}
          series={[
            { label: 'Your Score', color: COLORS.correct, kind: 'dots', values: dates.map(d => d.score) },
            { label: 'Your Cumulative Score', color: CUMULATIVE, kind: 'line', values: dates.map(d => d.cumulative) },
          ]}
        />
      ) : (
        <LineChart
          keys={tests.map(t => t.id)}
          xLabel="Test Names"
          labels={tests.map(t => t.name)}
          tips={tests.map(t => `Test ${t.name} · ${short(t.at)} · ${t.count} questions`)}
          series={[
            { label: 'Your Score', color: COLORS.correct, kind: 'dots', values: tests.map(t => t.score) },
            { label: "Other's Average Score", color: OTHERS, kind: 'line', values: tests.map(t => t.peers) },
            { label: 'Your Cumulative Score', color: CUMULATIVE, kind: 'line', values: tests.map(t => t.cumulative) },
          ]}
        />
      )}
    </Sheet>
  );
}

/** Score (0-100) chart with one x slot per point; hovering a slot shows a crosshair and every series' value. */
function LineChart({
  keys,
  labels,
  tips,
  series,
  xLabel,
}: {
  keys: string[];
  labels: string[];
  tips: string[];
  series: Series[];
  xLabel: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 900;
  const H = 300;
  const left = 56;
  const right = 16;
  const top = 12;
  const bottom = 48;
  const n = labels.length;
  const x = (i: number) => left + (n === 1 ? (W - left - right) / 2 : (i * (W - left - right)) / Math.max(n - 1, 1));
  const y = (v: number) => top + ((100 - v) / 100) * (H - top - bottom);
  const every = Math.ceil(n / 8); // at most ~8 x labels

  if (!n) return <p className="py-16 text-center text-[#8d99a6]">Finish a test to see your scores here.</p>;
  return (
    <div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label={`${series.map(s => s.label).join(', ')} by ${xLabel.toLowerCase()}`}
        >
          {[0, 20, 40, 60, 80, 100].map(v => (
            <g key={v}>
              <line x1={left} x2={W - right} y1={y(v)} y2={y(v)} stroke="var(--chart-grid)" />
              <text x={left - 10} y={y(v) + 4} textAnchor="end" className="fill-[#4a4a4a] text-[12px]">
                {v}
              </text>
            </g>
          ))}
          <text
            transform={`translate(14 ${(top + H - bottom) / 2}) rotate(-90)`}
            textAnchor="middle"
            className="fill-[#4a4a4a] text-[12px]"
          >
            Score
          </text>
          {labels.map(
            (l, i) =>
              i % every === 0 && (
                <text key={keys[i]} x={x(i)} y={H - bottom + 20} textAnchor="middle" className="fill-[#4a4a4a] text-[12px]">
                  {l}
                </text>
              ),
          )}
          <text x={(left + W - right) / 2} y={H - 6} textAnchor="middle" className="fill-[#4a4a4a] text-[12px]">
            {xLabel}
          </text>
          {hover !== null && (
            <line x1={x(hover)} x2={x(hover)} y1={top} y2={H - bottom} stroke="var(--chart-guide)" strokeDasharray="3 3" />
          )}
          {series.map(s =>
            s.kind === 'line' ? (
              <path
                key={s.label}
                d={s.values
                  .map((v, i) => (v === null ? '' : `${i && s.values[i - 1] !== null ? 'L' : 'M'}${x(i)},${y(v)}`))
                  .join(' ')}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
              />
            ) : (
              s.values.map(
                (v, i) =>
                  v !== null && (
                    <circle
                      key={`${s.label}-${keys[i]}`}
                      cx={x(i)}
                      cy={y(v)}
                      r={hover === i ? 7 : 5}
                      fill={s.color}
                      stroke="var(--card)"
                      strokeWidth={2}
                    />
                  ),
              )
            ),
          )}
        </svg>
        {/* One invisible button per x slot: hover or keyboard focus shows that slot's values. */}
        {keys.map((k, i) => (
          <button
            key={k}
            type="button"
            aria-label={`${tips[i]}: ${series.map(s => `${s.label} ${s.values[i] ?? '-'}%`).join(', ')}`}
            className="absolute -translate-x-1/2 outline-none focus-visible:bg-black/5"
            style={{
              left: `${(x(i) / W) * 100}%`,
              top: `${(top / H) * 100}%`,
              height: `${((H - top - bottom) / H) * 100}%`,
              width: `${(n === 1 ? 80 / W : (W - left - right) / Math.max(n - 1, 1) / W) * 100}%`,
            }}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
          />
        ))}
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-md bg-[#1b1c20] px-3 py-2 text-xs whitespace-nowrap text-white shadow-lg"
            style={{ left: `${(x(hover) / W) * 100}%` }}
          >
            <div className="mb-1 font-semibold">{tips[hover]}</div>
            {series.map(s => (
              <div key={s.label} className="flex items-center gap-2">
                <span className="inline-block size-2 rounded-full" style={{ background: s.color }} />
                {s.label}: {s.values[hover] === null ? '-' : `${s.values[hover]}%`}
              </div>
            ))}
          </div>
        )}
      </div>
      <ul className="mt-2 flex justify-end gap-6 text-xs text-[#4a4a4a]">
        {series.map(s => (
          <li key={s.label} className="flex items-center gap-2">
            {s.kind === 'dots' ? (
              <span className="inline-block size-2.5 rounded-full" style={{ background: s.color }} />
            ) : (
              <span className="inline-block h-0.5 w-5" style={{ background: s.color }} />
            )}
            {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
