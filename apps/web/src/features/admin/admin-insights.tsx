import { type AppVersionRule, olderThan } from '@app/core';
import { BellRing, Cloud, Database, HardDrive, Server } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { send, useAdmin } from './admin-api';
import type { Student } from './admin-more';

// Admin → Activity, Usage & storage and App versions.

const DAY = 86_400_000;
export const card = 'rounded-[10px] border border-[#e7eaec] bg-white p-5';
const EXAM_NAMES: Record<string, string> = { step1: 'Step 1', step2ck: 'Step 2 CK', step3: 'Step 3' };
const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);
export const lastDays = (n: number) => Array.from({ length: n }, (_, i) => dayKey(Date.now() - (n - 1 - i) * DAY));

/** One column per day; hover a column for its date and value. */
export function DayChart({ values, days = 30, label }: { values: Record<string, number>; days?: number; label: string }) {
  const keys = lastDays(days);
  const max = Math.max(1, ...keys.map(k => values[k] ?? 0));
  const total = keys.reduce((n, k) => n + (values[k] ?? 0), 0);
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-sm">
        <span className="font-semibold text-[#596375]">{label}</span>
        <span className="text-xs text-[#8a93a0]">
          {total.toLocaleString()} in {days} days · today {(values[keys.at(-1) as string] ?? 0).toLocaleString()}
        </span>
      </div>
      <div className="flex h-28 items-end gap-[2px]" role="img" aria-label={`${label}, last ${days} days`}>
        {keys.map(k => (
          <div
            key={k}
            title={`${k}: ${(values[k] ?? 0).toLocaleString()}`}
            className="min-w-0 flex-1 rounded-t-sm bg-primary/80 hover:bg-primary"
            style={{ height: `${Math.max(2, ((values[k] ?? 0) / max) * 100)}%`, opacity: values[k] ? 1 : 0.25 }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-[#8a93a0]">
        <span>{keys[0]}</span>
        <span>{keys.at(-1)}</span>
      </div>
    </div>
  );
}

function Split({ title, rows }: { title: string; rows: [string, number][] }) {
  const all = rows.reduce((n, r) => n + r[1], 0) || 1;
  return (
    <div className={card}>
      <h2 className="mb-3 font-semibold text-[#596375]">{title}</h2>
      <ul className="space-y-2">
        {rows.slice(0, 8).map(([k, n]) => (
          <li key={k} className="text-sm">
            <div className="flex justify-between gap-3">
              <span className="truncate text-[#3c4450]">{k}</span>
              <span className="tabular-nums text-[#596375]">
                {n} · {Math.round((n / all) * 100)}%
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-[#f1f2f4]">
              <div className="h-full rounded-full bg-primary" style={{ width: `${(n / all) * 100}%` }} />
            </div>
          </li>
        ))}
        {!rows.length && <li className="text-sm text-muted-foreground">No data yet.</li>}
      </ul>
    </div>
  );
}

const countBy = (list: string[]) => {
  const m = new Map<string, number>();
  for (const k of list) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
};
const system = (platform: string) => platform.split(' ').at(-1) || 'Unknown';

type Activity = { days: Record<string, { active: number; joined: number }>; answers: Record<string, number> };

export function ActivityPage() {
  const activity = useAdmin<Activity>('/admin/activity');
  const students = useAdmin<Student[]>('/admin/students');
  const [range, setRange] = useState(30);
  const [since, setSince] = useState(7);
  const list = students.data ?? [];
  const now = Date.now();
  const recent = list.filter(s => now - s.lastSeen < since * DAY);
  const pick = (f: 'active' | 'joined') =>
    Object.fromEntries(Object.entries(activity.data?.days ?? {}).map(([d, v]) => [d, v[f]]));
  // Students counted on 3+ of the last 7 days.
  const week = new Set(lastDays(7));
  const regular = list.filter(s => (s.days ?? []).filter(d => week.has(d)).length >= 3).length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-light text-[#3c4450]">Activity</h1>
          <p className="text-sm text-[#7a8494]">How the app is used. Days are counted in UTC.</p>
        </div>
        <select
          className="h-10 rounded-lg border border-[#e3e6ea] bg-white px-3 text-sm"
          value={range}
          onChange={e => setRange(Number(e.target.value))}
          aria-label="Chart range"
        >
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
          <option value={60}>Last 60 days</option>
        </select>
      </div>
      {(activity.error || students.error) && <p className="text-sm text-destructive">{activity.error ?? students.error}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Open the app on 3+ of 7 days" value={regular} />
        <Tile label="Active in 24 hours" value={list.filter(s => now - s.lastSeen < DAY).length} />
        <Tile label="Active in 30 days" value={list.filter(s => now - s.lastSeen < 30 * DAY).length} />
        <Tile label="Not seen for 30+ days" value={list.filter(s => now - s.lastSeen >= 30 * DAY).length} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className={card}>
          <DayChart label="Students active" values={pick('active')} days={range} />
        </div>
        <div className={card}>
          <DayChart label="New sign-ups" values={pick('joined')} days={range} />
        </div>
        <div className={card}>
          <DayChart label="Questions answered" values={activity.data?.answers ?? {}} days={range} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-light text-[#3c4450]">Who is using it</h2>
        <select
          className="h-10 rounded-lg border border-[#e3e6ea] bg-white px-3 text-sm"
          value={since}
          onChange={e => setSince(Number(e.target.value))}
          aria-label="Students seen in"
        >
          <option value={1}>Seen in 24 hours ({list.filter(s => now - s.lastSeen < DAY).length})</option>
          <option value={7}>Seen in 7 days</option>
          <option value={30}>Seen in 30 days</option>
          <option value={100000}>Everyone</option>
        </select>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Split title="System" rows={countBy(recent.map(s => system(s.platform)))} />
        <Split title="App version" rows={countBy(recent.map(s => (s.version ? `v${s.version}` : 'Unknown')))} />
        <Split title="Preparing for" rows={countBy(recent.map(s => EXAM_NAMES[s.profile?.exam ?? ''] ?? 'Not set'))} />
        <Split title="College" rows={countBy(recent.map(s => s.profile?.college.split(',')[0] || 'Not set'))} />
        <Split title="Country" rows={countBy(recent.map(s => s.profile?.country || 'Not set'))} />
        <Split title="Class year" rows={countBy(recent.map(s => s.profile?.class_year || 'Not set'))} />
      </div>
    </div>
  );
}

const Tile = ({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) => (
  <div className={card}>
    <div className="text-sm font-semibold text-[#596375]">{label}</div>
    <div className="mt-1 text-3xl font-light text-[#1f2530]">{value}</div>
    {hint && <div className="mt-0.5 text-xs text-[#8a93a0]">{hint}</div>}
  </div>
);

type Usage = {
  configured: boolean;
  error?: string;
  limits: { workers: number; durableObjects: number; r2Bytes: number; r2ClassA: number; r2ClassB: number };
  workers?: number;
  errors?: number;
  byWorker?: Record<string, number>;
  durableObjects?: number;
  buckets?: Record<string, { objects: number; bytes: number }>;
  r2ClassA?: number;
  r2ClassB?: number;
};
const gb = (b: number) => `${(b / 1e9).toFixed(2)} GB`;

function Meter({
  icon,
  label,
  used,
  limit,
  show = (n: number) => n.toLocaleString(),
  note,
}: {
  icon: ReactNode;
  label: string;
  used: number;
  limit: number;
  show?: (n: number) => string;
  note: string;
}) {
  const pct = Math.min(100, (used / limit) * 100);
  const tone = pct >= 90 ? 'bg-destructive' : pct >= 70 ? 'bg-amber-500' : 'bg-[#1f8a4c]';
  return (
    <div className={card}>
      <div className="flex items-center gap-2 text-sm font-semibold text-[#596375]">
        {icon} {label}
      </div>
      <div className="mt-2 flex items-baseline justify-between">
        <span className="text-2xl font-light text-[#1f2530]">{show(used)}</span>
        <span className="text-xs text-[#8a93a0]">of {show(limit)} free</span>
      </div>
      <div className="mt-2 h-2 rounded-full bg-[#f1f2f4]">
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${Math.max(1, pct)}%` }} />
      </div>
      <div className={cn('mt-1 text-xs', pct >= 70 ? 'font-semibold text-destructive' : 'text-[#8a93a0]')}>
        {pct >= 90 ? 'Almost at the free limit. ' : pct >= 70 ? 'Getting close to the free limit. ' : ''}
        {Math.round(pct)}% · {note}
      </div>
    </div>
  );
}

export function UsagePage() {
  const { data, error, reload } = useAdmin<Usage>('/admin/usage');
  const total = Object.values(data?.buckets ?? {}).reduce((n, b) => n + b.bytes, 0);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-light text-[#3c4450]">Usage & storage</h1>
          <p className="text-sm text-[#7a8494]">
            Cloudflare's own numbers, a few minutes behind. Green is safe, red is close to the free limit.
          </p>
        </div>
        <Button variant="outline" onClick={reload}>
          Refresh
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {data && !data.configured && (
        <p className={cn(card, 'text-sm')}>
          Not connected yet: the server needs the read-only Cloudflare analytics key (the CF_ANALYTICS_TOKEN secret).
        </p>
      )}
      {data?.error && <p className={cn(card, 'text-sm text-destructive')}>Cloudflare said: {data.error}</p>}
      {data?.workers !== undefined && (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Meter
              icon={<Server className="size-4" />}
              label="Server requests today"
              used={data.workers}
              limit={data.limits.workers}
              note={`resets at midnight UTC · ${data.errors ?? 0} errors`}
            />
            <Meter
              icon={<Database className="size-4" />}
              label="Database requests today"
              used={data.durableObjects ?? 0}
              limit={data.limits.durableObjects}
              note="Durable Objects, resets at midnight UTC"
            />
            <Meter
              icon={<HardDrive className="size-4" />}
              label="R2 storage"
              used={total}
              limit={data.limits.r2Bytes}
              show={gb}
              note="all buckets together"
            />
            <Meter
              icon={<Cloud className="size-4" />}
              label="R2 uploads and lists this month"
              used={data.r2ClassA ?? 0}
              limit={data.limits.r2ClassA}
              note="class A operations"
            />
            <Meter
              icon={<Cloud className="size-4" />}
              label="R2 reads this month"
              used={data.r2ClassB ?? 0}
              limit={data.limits.r2ClassB}
              note="class B operations; downloads cached at the edge don't count"
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className={card}>
              <h2 className="mb-3 font-semibold text-[#596375]">Buckets</h2>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-[#eef0f2]">
                  {Object.entries(data.buckets ?? {}).map(([name, b]) => (
                    <tr key={name}>
                      <td className="py-2">{name}</td>
                      <td className="py-2 text-right tabular-nums">{b.objects.toLocaleString()} files</td>
                      <td className="py-2 text-right tabular-nums">{gb(b.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={card}>
              <h2 className="mb-3 font-semibold text-[#596375]">Requests today by worker</h2>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-[#eef0f2]">
                  {Object.entries(data.byWorker ?? {})
                    .sort((a, b) => b[1] - a[1])
                    .map(([name, n]) => (
                      <tr key={name}>
                        <td className="py-2">{name}</td>
                        <td className="py-2 text-right tabular-nums">{n.toLocaleString()}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function VersionsPage() {
  const students = useAdmin<Student[]>('/admin/students');
  const rule = useAdmin<AppVersionRule | null>('/admin/app-version');
  const [min, setMin] = useState('');
  const [date, setDate] = useState('');
  const [status, setStatus] = useState<string>();
  const [nudged, setNudged] = useState<Set<string>>(new Set());
  useEffect(() => {
    setMin(rule.data?.min ?? '');
    setDate(rule.data ? dayKey(rule.data.blockAt) : dayKey(Date.now() + 7 * DAY));
  }, [rule.data]);
  const recent = (students.data ?? []).filter(s => Date.now() - s.lastSeen < 60 * DAY && s.version);
  const newest = recent.reduce((v, s) => (olderThan(v, s.version) ? s.version : v), '0.0.0');
  const target = rule.data?.min || newest;
  const old = useMemo(() => recent.filter(s => olderThan(s.version, target)), [recent, target]);
  const save = async (value: AppVersionRule | null) => {
    await send('/admin/app-version', 'PUT', value);
    setStatus(value ? `Saved. Older apps are warned now and stop working on ${date}.` : 'Removed. Every version works again.');
    rule.reload();
  };
  const nudge = async (user: string) => {
    await send('/admin/nudge', 'POST', { user });
    setNudged(s => new Set(s).add(user));
  };
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-light text-[#3c4450]">App versions</h1>
        <p className="text-sm text-[#7a8494]">Newest version in use: v{newest}. Students seen in the last 60 days.</p>
      </div>
      <div className={cn(card, 'space-y-3')}>
        <h2 className="font-semibold text-[#596375]">Required version</h2>
        <p className="text-sm text-[#596375]">
          Apps older than this show an update bar that can't be closed, with the date. From that date they can't be used, not even
          to sign in, until they update. Only set a version that is already published for every system.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="h-10 w-32 rounded-lg border border-[#e3e6ea] px-3 text-sm"
            placeholder="0.4.0"
            value={min}
            onChange={e => setMin(e.target.value.trim())}
            aria-label="Minimum version"
          />
          <label className="flex items-center gap-2 text-sm">
            stops working on
            <input
              type="date"
              className="h-10 rounded-lg border border-[#e3e6ea] px-3 text-sm"
              value={date}
              onChange={e => setDate(e.target.value)}
            />
          </label>
          <Button
            disabled={!/^\d+\.\d+\.\d+$/.test(min) || !date}
            onClick={() => void save({ min, blockAt: Date.parse(`${date}T00:00:00Z`) })}
          >
            Save
          </Button>
          {rule.data && (
            <Button variant="outline" onClick={() => void save(null)}>
              Remove
            </Button>
          )}
        </div>
        {rule.data && (
          <p className="text-sm">
            Now: v{rule.data.min} required, old apps stop on <b>{new Date(rule.data.blockAt).toLocaleDateString()}</b>.
          </p>
        )}
        {status && <p className="text-sm text-[#2d6149]">{status}</p>}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Split title="Versions in use" rows={countBy(recent.map(s => `v${s.version}`))} />
        <div className={card}>
          <h2 className="font-semibold text-[#596375]">On an older version than v{target}</h2>
          <p className="mt-1 text-3xl font-light">{old.length}</p>
          <p className="text-xs text-[#8a93a0]">"Nudge" shows them an update bar at their next check-in.</p>
        </div>
      </div>
      <div className="overflow-x-auto rounded-[10px] border border-[#e7eaec] bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-[#f8f9fb] text-left text-xs tracking-wide text-[#7a8494] uppercase">
            <tr>
              {['Student', 'Version', 'System', 'Last seen', ''].map(h => (
                <th key={h} className="px-4 py-3 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef0f2]">
            {old.slice(0, 300).map(s => (
              <tr key={s.user}>
                <td className="px-4 py-3">
                  <div className="font-semibold">{s.profile?.display_name || '—'}</div>
                  <div className="text-xs text-[#7a8494]">{s.email}</div>
                </td>
                <td className="px-4 py-3">v{s.version}</td>
                <td className="px-4 py-3">{system(s.platform)}</td>
                <td className="px-4 py-3 whitespace-nowrap">{new Date(s.lastSeen).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-right">
                  <Button size="sm" variant="outline" disabled={nudged.has(s.user)} onClick={() => void nudge(s.user)}>
                    <BellRing /> {nudged.has(s.user) || (s.nudge ?? 0) > s.lastSeen ? 'Nudged' : 'Nudge'}
                  </Button>
                </td>
              </tr>
            ))}
            {students.data && !old.length && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-muted-foreground">
                  Everyone is up to date.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
