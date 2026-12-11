import type { LibraryBook } from '@app/core';
import {
  AlertTriangle,
  BookOpen,
  Bug,
  Copy,
  Download,
  Images,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { APP_NAME } from '@/lib/brand';
import { banks, manifest } from '@/lib/content';
import { cn } from '@/lib/utils';
import { getJson, type Report, send, useAdmin } from './admin-api';
import { UserDialog, when } from './admin-page';

// The admin portal's home, student directory, crash reports and media overview.

export type Student = {
  user: string;
  email: string;
  mark: string;
  platform: string;
  version: string;
  joined: number;
  lastSeen: number;
  days?: string[]; // days the app was opened (UTC)
  nudge?: number;
  profile?: {
    display_name: string;
    whatsapp: string;
    student_origin: 'pk' | 'intl';
    country: string;
    college: string;
    class_year?: string;
    exam: string;
  };
};
type Crash = {
  key: string;
  message: string;
  stack: string;
  where: string;
  version: string;
  platform: string;
  count: number;
  users: string[];
  first: number;
  last: number;
  status: 'open' | 'fixed';
};
type Announcement = { text: string; tone: 'info' | 'warning'; at: number } | null;

const EXAM_NAMES: Record<string, string> = { step1: 'Step 1', step2ck: 'Step 2 CK', step3: 'Step 3' };
const DAY = 86_400_000;
const card = 'rounded-[10px] border border-[#e7eaec] bg-white p-5';
const field =
  'h-10 rounded-lg border border-[#e3e6ea] bg-white px-3 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/10';

function Stat({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: string; icon?: ReactNode }) {
  return (
    <div className={card}>
      <div className="flex items-center justify-between text-sm font-semibold text-[#596375]">
        {label} <span className="text-[#b9c0ca]">{icon}</span>
      </div>
      <div className="mt-1 text-3xl font-light text-[#1f2530]">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-[#8a93a0]">{hint}</div>}
    </div>
  );
}

function Bars({ rows }: { rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map(r => r[1]));
  return (
    <ul className="space-y-2">
      {rows.map(([label, n]) => (
        <li key={label} className="text-sm">
          <div className="flex justify-between gap-3">
            <span className="truncate text-[#3c4450]">{label}</span>
            <span className="tabular-nums text-[#596375]">{n}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-[#f1f2f4]">
            <div className="h-full rounded-full bg-primary" style={{ width: `${(n / max) * 100}%` }} />
          </div>
        </li>
      ))}
      {!rows.length && <li className="text-sm text-muted-foreground">No data yet.</li>}
    </ul>
  );
}

const countBy = (list: string[]) => {
  const counts = new Map<string, number>();
  for (const k of list) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
};

export function OverviewPage() {
  const students = useAdmin<Student[]>('/admin/students');
  const reports = useAdmin<Report[]>('/admin/reports');
  const feedback = useAdmin<{ status: string }[]>('/admin/feedback');
  const crashes = useAdmin<Crash[]>('/admin/crashes');
  const now = Date.now();
  const list = students.data ?? [];
  const withProfile = list.flatMap(s => (s.profile ? [s.profile] : []));
  return (
    <div className="space-y-6">
      <h1 className="text-[28px] font-light text-[#3c4450]">Overview</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Students" value={students.data ? list.length : '…'} icon={<Users className="size-4" />} />
        <Stat label="New this week" value={list.filter(s => now - s.joined < 7 * DAY).length} />
        <Stat label="Active today" value={list.filter(s => now - s.lastSeen < DAY).length} />
        <Stat label="Active this week" value={list.filter(s => now - s.lastSeen < 7 * DAY).length} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className={card}>
          <h2 className="mb-3 font-semibold text-[#596375]">Preparing for</h2>
          <Bars rows={countBy(withProfile.map(p => EXAM_NAMES[p.exam] ?? p.exam))} />
        </div>
        <div className={card}>
          <h2 className="mb-3 font-semibold text-[#596375]">Students from</h2>
          <Bars rows={countBy(withProfile.map(p => p.country || 'Unknown')).slice(0, 8)} />
        </div>
        <div className={card}>
          <h2 className="mb-3 font-semibold text-[#596375]">Top colleges</h2>
          <Bars rows={countBy(withProfile.map(p => p.college.split(',')[0])).slice(0, 8)} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Todo
          to="/admin/reports"
          icon={<AlertTriangle className="size-5" />}
          label="Open question reports"
          n={reports.data?.filter(r => r.status === 'open').length}
        />
        <Todo
          to="/admin/feedback"
          icon={<MessageSquare className="size-5" />}
          label="Open feedback"
          n={feedback.data?.filter(f => f.status === 'open').length}
        />
        <Todo
          to="/admin/crashes"
          icon={<Bug className="size-5" />}
          label="Open crashes"
          n={crashes.data?.filter(c => c.status === 'open').length}
        />
      </div>
      <AnnouncementEditor />
    </div>
  );
}

const Todo = ({ to, icon, label, n }: { to: string; icon: ReactNode; label: string; n?: number }) => (
  <Link to={to} className={cn(card, 'flex items-center gap-4 hover:border-[#c9ced5]')}>
    <span
      className={cn(
        'grid size-11 place-items-center rounded-xl',
        n ? 'bg-[#fdf2f4] text-primary' : 'bg-[#f1f2f4] text-[#8a93a0]',
      )}
    >
      {icon}
    </span>
    <span className="flex-1 text-sm font-semibold text-[#3c4450]">{label}</span>
    <span className="text-2xl font-light">{n ?? '…'}</span>
  </Link>
);

function AnnouncementEditor() {
  const { data, reload } = useAdmin<Announcement>('/admin/announcement');
  const [text, setText] = useState('');
  const [tone, setTone] = useState<'info' | 'warning'>('info');
  const [status, setStatus] = useState<string>();
  useEffect(() => {
    setText(data?.text ?? '');
    setTone(data?.tone ?? 'info');
  }, [data]);
  const save = async (value: string) => {
    await send('/admin/announcement', 'PUT', { text: value, tone });
    setStatus(value ? 'Announcement published. Students see it at their next check-in.' : 'Announcement removed.');
    reload();
  };
  return (
    <div className={cn(card, 'space-y-3')}>
      <h2 className="flex items-center gap-2 font-semibold text-[#596375]">
        <Megaphone className="size-4" /> Announcement to every student
      </h2>
      <textarea
        className="min-h-20 w-full rounded-lg border border-[#e3e6ea] p-3 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/10"
        maxLength={300}
        placeholder="e.g. New NBME forms are available in the QBank Library."
        value={text}
        onChange={e => setText(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <select className={field} value={tone} onChange={e => setTone(e.target.value as 'info' | 'warning')} aria-label="Tone">
          <option value="info">Information (blue)</option>
          <option value="warning">Important (amber)</option>
        </select>
        <Button onClick={() => void save(text.trim())} disabled={!text.trim()}>
          Publish
        </Button>
        {data && (
          <Button variant="outline" onClick={() => void save('')}>
            Remove
          </Button>
        )}
        {status && <span className="text-sm text-[#2d6149]">{status}</span>}
      </div>
    </div>
  );
}

export function StudentsPage() {
  const { data, error } = useAdmin<Student[]>('/admin/students');
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  useEffect(() => setQ(params.get('q') ?? ''), [params]);
  const [exam, setExam] = useState('');
  const [origin, setOrigin] = useState('');
  const [open, setOpen] = useState<Student>();
  const [shown, setShown] = useState(100);
  const rows = useMemo(() => {
    const text = q.trim().toLowerCase();
    return (data ?? []).filter(
      s =>
        (!exam || s.profile?.exam === exam) &&
        (!origin || s.profile?.student_origin === origin) &&
        (!text ||
          [s.email, s.profile?.display_name, s.profile?.college, s.profile?.whatsapp, s.profile?.country]
            .join(' ')
            .toLowerCase()
            .includes(text)),
    );
  }, [data, q, exam, origin]);
  const month = new Date(Date.now() - 29 * DAY).toISOString().slice(0, 10);
  const csv = () => {
    const head = [
      'Name',
      'Email',
      'WhatsApp',
      'Origin',
      'Country',
      'College',
      'Class year',
      'Exam',
      'Joined',
      'Last seen',
      'App version',
      'Device',
    ];
    const lines = rows.map(s =>
      [
        s.profile?.display_name,
        s.email,
        s.profile?.whatsapp,
        s.profile?.student_origin,
        s.profile?.country,
        s.profile?.college,
        s.profile?.class_year,
        EXAM_NAMES[s.profile?.exam ?? ''],
        new Date(s.joined).toISOString(),
        new Date(s.lastSeen).toISOString(),
        s.version,
        s.platform,
      ]
        .map(v => `"${String(v ?? '').replaceAll('"', '""')}"`)
        .join(','),
    );
    const url = URL.createObjectURL(new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), {
      href: url,
      download: `students-${new Date().toISOString().slice(0, 10)}.csv`,
    });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-light text-[#3c4450]">Students</h1>
          <p className="text-sm text-[#7a8494]">{data ? `${rows.length} of ${data.length} students` : 'Loading…'}</p>
        </div>
        <Button variant="outline" onClick={csv} disabled={!rows.length}>
          <Download /> Export CSV
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8a93a0]" />
          <input
            className={cn(field, 'w-full pl-9')}
            placeholder="Search name, email, college, phone"
            value={q}
            onChange={e => setQ(e.target.value)}
          />
        </div>
        <select className={field} value={exam} onChange={e => setExam(e.target.value)} aria-label="Exam">
          <option value="">All exams</option>
          {Object.entries(EXAM_NAMES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select className={field} value={origin} onChange={e => setOrigin(e.target.value)} aria-label="Origin">
          <option value="">Pakistani and international</option>
          <option value="pk">Pakistani</option>
          <option value="intl">International</option>
        </select>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="overflow-x-auto rounded-[10px] border border-[#e7eaec] bg-white">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-[#f8f9fb] text-left text-xs tracking-wide text-[#7a8494] uppercase">
            <tr>
              {['Student', 'WhatsApp', 'College', 'Exam', 'Joined', 'Last seen', 'Days (30)', 'App'].map(h => (
                <th key={h} className="px-4 py-3 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef0f2]">
            {rows.slice(0, shown).map(s => (
              <tr key={s.user} className="cursor-pointer hover:bg-[#fafbfc]" onClick={() => setOpen(s)}>
                <td className="px-4 py-3">
                  <div className="font-semibold text-[#1f2530]">{s.profile?.display_name || '—'}</div>
                  <div className="text-xs text-[#7a8494]">{s.email}</div>
                </td>
                <td className="px-4 py-3">
                  {s.profile?.whatsapp ? (
                    <a
                      className="text-[#1f8a4c] hover:underline"
                      href={`https://wa.me/${s.profile.whatsapp.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={e => e.stopPropagation()}
                    >
                      {s.profile.whatsapp}
                    </a>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="max-w-64 px-4 py-3">
                  <div className="truncate">{s.profile?.college || '—'}</div>
                  <div className="text-xs text-[#7a8494]">
                    {[s.profile?.country, s.profile?.class_year].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className="px-4 py-3">{EXAM_NAMES[s.profile?.exam ?? ''] ?? '—'}</td>
                <td className="px-4 py-3 whitespace-nowrap">{new Date(s.joined).toLocaleDateString()}</td>
                <td className="px-4 py-3 whitespace-nowrap">{new Date(s.lastSeen).toLocaleDateString()}</td>
                <td className="px-4 py-3 tabular-nums">{(s.days ?? []).filter(d => d >= month).length || '—'}</td>
                <td className="px-4 py-3 text-xs text-[#7a8494]">
                  {s.version && `v${s.version} · `}
                  {s.platform}
                </td>
              </tr>
            ))}
            {data && !rows.length && (
              <tr>
                <td colSpan={8} className="p-8 text-center text-muted-foreground">
                  No students match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {rows.length > shown && (
        <Button variant="outline" onClick={() => setShown(n => n + 200)}>
          Show more
        </Button>
      )}
      {open && <UserDialog user={open.user} email={open.email} student={open} onClose={() => setOpen(undefined)} />}
    </div>
  );
}

type Online = Pick<Student, 'user' | 'email' | 'platform' | 'version' | 'profile'> & { at: number; start: number };
type OnlineNow = { students: Online[]; since: number; window: number; peak: { count: number; at: number } | null };

const minutes = (ms: number) => {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
};
const deviceOf = (platform: string) => platform.split(' ').at(-1) || 'Unknown';

/** Admin → Online now: students whose app checked in during the last ~20 minutes, refreshed every 30 seconds. */
export function OnlinePage() {
  const { data, error, reload } = useAdmin<OnlineNow>('/admin/online');
  const directory = useAdmin<Student[]>('/admin/students');
  const [q, setQ] = useState('');
  const [exam, setExam] = useState('');
  const [open, setOpen] = useState<Student>();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') reload();
      setNow(Date.now());
    }, 30_000);
    return () => clearInterval(timer);
  }, [reload]);
  const all = data?.students ?? [];
  const rows = useMemo(() => {
    const text = q.trim().toLowerCase();
    return all.filter(
      s =>
        (!exam || s.profile?.exam === exam) &&
        (!text ||
          [s.email, s.profile?.display_name, s.profile?.college, s.profile?.country, s.platform]
            .join(' ')
            .toLowerCase()
            .includes(text)),
    );
  }, [all, q, exam]);
  // The server keeps this list in memory; right after it restarts the list is still filling up.
  const filling = data && now - data.since < data.window;
  const show = (o: Online) => {
    const known = directory.data?.find(s => s.user === o.user);
    setOpen(known ?? { ...o, mark: '', joined: o.start, lastSeen: o.at });
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-3 text-[28px] font-light text-[#3c4450]">
            <span className="relative flex size-3">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#1f8a4c] opacity-60" />
              <span className="relative inline-flex size-3 rounded-full bg-[#1f8a4c]" />
            </span>
            Online now
          </h1>
          <p className="text-sm text-[#7a8494]">
            Students with the app open in the last {Math.round((data?.window ?? 1_200_000) / 60_000)} minutes. Updates every 30
            seconds.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => {
            reload();
            setNow(Date.now());
          }}
        >
          <RefreshCw /> Refresh
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {filling && (
        <p className="rounded-lg border border-[#f3d9a4] bg-[#fff8e8] px-4 py-3 text-sm text-[#7a5a12]">
          The server started counting at {new Date(data.since).toLocaleTimeString()}, so this list is still filling up. Everyone
          with the app open will show by {new Date(data.since + data.window).toLocaleTimeString()}.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Online now" value={data ? all.length : '…'} icon={<Users className="size-4" />} />
        <Stat
          label="Most at once today"
          value={data?.peak?.count ?? '—'}
          hint={data?.peak ? `at ${new Date(data.peak.at).toLocaleTimeString()} (since the server started counting)` : undefined}
        />
        <div className={cn(card, 'lg:col-span-2')}>
          <div className="mb-2 text-sm font-semibold text-[#596375]">By exam and device</div>
          <div className="flex flex-wrap gap-2 text-sm">
            {[
              ...countBy(all.map(s => EXAM_NAMES[s.profile?.exam ?? ''] ?? 'Exam not set')),
              ...countBy(all.map(s => deviceOf(s.platform))),
            ].map(([k, n]) => (
              <span key={k} className="rounded-full bg-[#f1f2f4] px-3 py-1 text-[#3c4450]">
                {k} <b className="tabular-nums">{n}</b>
              </span>
            ))}
            {!all.length && <span className="text-muted-foreground">Nobody right now.</span>}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8a93a0]" />
          <input
            className={cn(field, 'w-full pl-9')}
            placeholder="Search name, email, college, device"
            value={q}
            onChange={e => setQ(e.target.value)}
          />
        </div>
        <select className={field} value={exam} onChange={e => setExam(e.target.value)} aria-label="Exam">
          <option value="">All exams</option>
          {Object.entries(EXAM_NAMES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto rounded-[10px] border border-[#e7eaec] bg-white">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-[#f8f9fb] text-left text-xs tracking-wide text-[#7a8494] uppercase">
            <tr>
              {['Student', 'College', 'Exam', 'Device', 'Using for', 'Last check-in'].map(h => (
                <th key={h} className="px-4 py-3 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef0f2]">
            {rows.map(s => (
              <tr key={s.user} className="cursor-pointer hover:bg-[#fafbfc]" onClick={() => show(s)}>
                <td className="px-4 py-3">
                  <div className="font-semibold text-[#1f2530]">{s.profile?.display_name || '—'}</div>
                  <div className="text-xs text-[#7a8494]">{s.email}</div>
                </td>
                <td className="max-w-64 px-4 py-3">
                  <div className="truncate">{s.profile?.college || '—'}</div>
                  <div className="text-xs text-[#7a8494]">
                    {[s.profile?.country, s.profile?.class_year].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className="px-4 py-3">{EXAM_NAMES[s.profile?.exam ?? ''] ?? '—'}</td>
                <td className="px-4 py-3 text-xs text-[#7a8494]">
                  {s.version && `v${s.version} · `}
                  {s.platform}
                </td>
                <td className="px-4 py-3 whitespace-nowrap tabular-nums">{minutes(now - s.start)}</td>
                <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                  {now - s.at < 60_000 ? 'just now' : `${minutes(now - s.at)} ago`}
                </td>
              </tr>
            ))}
            {data && !rows.length && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-muted-foreground">
                  {all.length ? 'No one online matches.' : 'No students online right now.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-[#8a93a0]">
        Apps check in every 15 minutes while open, so someone who just closed the app stays listed for up to 20 minutes. Click a
        student for their devices, today’s questions and account actions.
      </p>
      {open && <UserDialog user={open.user} email={open.email} student={open} onClose={() => setOpen(undefined)} />}
    </div>
  );
}

export function CrashesPage() {
  const { data, reload } = useAdmin<Crash[]>('/admin/crashes');
  const [all, setAll] = useState(false);
  const [copied, setCopied] = useState<string>();
  const rows = (data ?? []).filter(c => all || c.status === 'open');
  const set = async (key: string, status: 'fixed' | 'open' | 'delete') => {
    await send('/admin/crashes/status', 'POST', { key, status });
    reload();
  };
  const copy = (c: Crash) => {
    void navigator.clipboard.writeText(
      `${APP_NAME} crash (${c.count}×, app ${c.version || '?'}, page ${c.where}, last ${new Date(c.last).toISOString()})\n${c.platform}\n\n${c.message}\n${c.stack}`,
    );
    setCopied(c.key);
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-light text-[#3c4450]">Crashes</h1>
          <p className="text-sm text-[#7a8494]">
            Errors the app caught on students’ devices, grouped by kind. Copy one for Claude or Codex, or run{' '}
            <code className="rounded bg-[#f1f2f4] px-1">pnpm crashes</code>.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Show fixed
        </label>
      </div>
      {rows.map(c => (
        <details key={c.key} className={cn(card, 'group')}>
          <summary className="flex cursor-pointer list-none flex-wrap items-start gap-3">
            <Bug className={cn('mt-0.5 size-5 shrink-0', c.status === 'open' ? 'text-primary' : 'text-[#8a93a0]')} />
            <div className="min-w-0 flex-1">
              <div className="font-semibold break-words text-[#1f2530]">{c.message}</div>
              <div className="text-xs text-[#7a8494]">
                {c.count}× · {c.users.length} {c.users.length === 1 ? 'student' : 'students'} · last {when(c.last)} · page{' '}
                {c.where || '?'} · app {c.version || '?'}
              </div>
            </div>
            <span
              className={cn(
                'rounded-full px-2.5 py-1 text-xs font-semibold',
                c.status === 'open' ? 'bg-[#fdf2f4] text-primary' : 'bg-[#e8f6ee] text-[#1f8a4c]',
              )}
            >
              {c.status === 'open' ? 'Open' : 'Fixed'}
            </span>
          </summary>
          <pre className="mt-4 max-h-72 overflow-auto rounded-lg bg-[#1b1c20] p-3 text-xs text-[#e6e8eb]">
            {c.stack || 'No stack trace.'}
          </pre>
          <p className="mt-2 text-xs text-[#7a8494]">{c.platform}</p>
          {c.users.length > 0 && <p className="mt-1 text-xs text-[#7a8494]">Affected: {c.users.join(', ')}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => copy(c)}>
              <Copy /> {copied === c.key ? 'Copied' : 'Copy for AI'}
            </Button>
            {c.status === 'open' ? (
              <Button size="sm" onClick={() => void set(c.key, 'fixed')}>
                Mark fixed
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => void set(c.key, 'open')}>
                Reopen
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => void set(c.key, 'delete')}>
              Delete
            </Button>
          </div>
        </details>
      ))}
      {data && !rows.length && <div className={cn(card, 'text-center text-muted-foreground')}>No crashes. 🎉</div>}
    </div>
  );
}

const mb = (n: number) => `${(n / 1_000_000).toFixed(1)} MB`;

export function MediaPage() {
  const [books, setBooks] = useState<LibraryBook[]>();
  const [stats, setStats] = useState<Record<string, { images: number; bytes: number; questions: number; release: number }>>({});
  useEffect(() => {
    getJson<LibraryBook[]>('/library/books').then(setBooks, () => setBooks([]));
    for (const b of banks)
      manifest(b.id).then(
        m =>
          setStats(s => ({
            ...s,
            [b.id]: { images: m.images.length, bytes: m.size, questions: m.questions.length, release: m.release },
          })),
        () => {},
      );
  }, []);
  return (
    <div className="space-y-6">
      <h1 className="text-[28px] font-light text-[#3c4450]">Media</h1>
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-[#596375]">
          <Images className="size-4" /> QBank media
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {banks.map(b => (
            <Link key={b.id} to={`/admin/bank/${b.id}`} className={cn(card, 'hover:border-[#c9ced5]')}>
              <div className="font-semibold text-[#1f2530]">{b.name}</div>
              <div className="mt-1 text-sm text-[#7a8494]">
                {stats[b.id]
                  ? `${stats[b.id].questions} questions · ${stats[b.id].images} images · ${mb(stats[b.id].bytes)} · release ${stats[b.id].release}`
                  : 'Not published yet'}
              </div>
              <div className="mt-3 text-sm font-semibold text-primary">Manage questions and images →</div>
            </Link>
          ))}
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-[#596375]">
          <BookOpen className="size-4" /> Medical Library books
        </h2>
        <div className="overflow-x-auto rounded-[10px] border border-[#e7eaec] bg-white">
          <table className="w-full text-sm">
            <thead className="bg-[#f8f9fb] text-left text-xs tracking-wide text-[#7a8494] uppercase">
              <tr>
                {['Book', 'Edition', 'Pages', 'Size'].map(h => (
                  <th key={h} className="px-4 py-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef0f2]">
              {books?.map(b => (
                <tr key={b.id}>
                  <td className="px-4 py-3 font-semibold text-[#1f2530]">{b.title}</td>
                  <td className="px-4 py-3">{b.edition ?? '—'}</td>
                  <td className="px-4 py-3">{b.pages}</td>
                  <td className="px-4 py-3">{mb(b.size)}</td>
                </tr>
              ))}
              {books && !books.length && (
                <tr>
                  <td colSpan={4} className="p-6 text-center text-muted-foreground">
                    No books published.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
