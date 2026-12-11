import { BankFeature, EXAMS } from '@app/core';
import {
  Activity,
  ArrowLeft,
  BellRing,
  Bug,
  Flag as FlagIcon,
  Gauge,
  HeartHandshake,
  History,
  Images,
  LayoutDashboard,
  Library,
  MessageSquare,
  Plus,
  Radio,
  Search,
  ShieldAlert,
  Smartphone,
  Users,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { NavbarActions } from '@/app/navbar-actions';
import { UserMenu } from '@/app/user-menu';
import { Conversation, type Reply } from '@/components/conversation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAccount } from '@/lib/account';
import { remote } from '@/lib/api';
import { APP_NAME } from '@/lib/brand';
import { cn } from '@/lib/utils';
import { type AdminBank, getJson, type Report, send, useAdmin } from './admin-api';
import { DayChart, lastDays } from './admin-insights';
import type { Student } from './admin-more';

// The admin portal: only accounts in the API's ADMIN_EMAILS see it, and the API checks every call again.

const GROUPS = [
  [
    'Insights',
    [
      ['/admin', 'Overview', LayoutDashboard],
      ['/admin/online', 'Online now', Radio],
      ['/admin/activity', 'Activity', Activity],
      ['/admin/students', 'Students', Users],
      ['/admin/usage', 'Usage & storage', Gauge],
    ],
  ],
  [
    'Content',
    [
      ['/admin/banks', 'QBanks', Library],
      ['/admin/media', 'Media', Images],
    ],
  ],
  [
    'Inbox',
    [
      ['/admin/reports', 'Question reports', FlagIcon],
      ['/admin/feedback', 'Student feedback', MessageSquare],
      ['/admin/support', 'Education support', HeartHandshake],
    ],
  ],
  [
    'App & safety',
    [
      ['/admin/versions', 'App versions', Smartphone],
      ['/admin/users', 'Security', ShieldAlert],
      ['/admin/crashes', 'Crashes', Bug],
      ['/admin/log', 'Admin log', History],
    ],
  ],
] as const;

/** Header search: finds students by name, email, college or phone. */
function StudentSearch() {
  const navigate = useNavigate();
  const go = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get('q') ?? '').trim();
    navigate(`/admin/students${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  };
  return (
    <form onSubmit={go} className="relative mr-auto w-full max-w-sm">
      <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8a93a0]" />
      <input
        name="q"
        className="h-9 w-full rounded-lg border border-[#e3e6ea] bg-[#f8f9fb] pr-3 pl-9 text-sm outline-none focus:border-primary focus:bg-white"
        placeholder="Find a student"
        aria-label="Find a student"
      />
    </form>
  );
}

export const input = 'h-9 w-full rounded-md border bg-white px-3 text-sm';
export const th = 'border-b px-3 py-2 text-left font-medium text-muted-foreground';
export const td = 'border-b px-3 py-2 align-top';
export const when = (t: number) => new Date(t).toLocaleString();

export function AdminLayout() {
  const admin = useAccount(s => s.admin);
  if (!remote || !admin)
    return <p className="p-10 text-center text-muted-foreground">The admin portal is only for admin accounts.</p>;
  return (
    <div className="flex min-h-dvh flex-col bg-background lg:flex-row">
      <aside className="flex shrink-0 flex-col bg-[#1b1c20] lg:sticky lg:top-0 lg:h-dvh lg:w-[240px]">
        <div className="flex items-center justify-between gap-3 bg-[#26272c] px-4 py-4 lg:flex-col lg:py-6">
          <img src="/logo-dark.webp" alt={APP_NAME} width={1047} height={454} className="h-9 w-auto lg:h-auto lg:w-36" />
          <span className="text-xs font-semibold tracking-[0.2em] text-white/70 uppercase">Admin portal</span>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 py-2 lg:flex-col lg:gap-0 lg:overflow-y-auto lg:px-0">
          {GROUPS.map(([group, tabs]) => (
            <div key={group} className="contents lg:block lg:pb-2">
              <div className="hidden px-5 pt-3 pb-1 text-[11px] font-semibold tracking-[0.15em] text-white/35 uppercase lg:block">
                {group}
              </div>
              {tabs.map(([to, label, Icon]) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/admin'}
                  className={({ isActive }) =>
                    cn(
                      'flex shrink-0 items-center gap-3 rounded-md px-3 py-2 text-sm whitespace-nowrap lg:rounded-none lg:border-l-4 lg:px-5 lg:py-2.5',
                      isActive
                        ? 'bg-[#26272c] text-white lg:border-primary'
                        : 'text-[#a7b1c2] hover:text-white lg:border-transparent',
                    )
                  }
                >
                  <Icon className="size-4" /> {label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <Link
          to="/"
          className="mt-auto hidden items-center gap-2 border-t border-white/10 px-5 py-4 text-sm text-[#a7b1c2] hover:text-white lg:flex"
        >
          <ArrowLeft className="size-4" /> Back to My QBanks
        </Link>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-end gap-3 border-b bg-white/95 px-4 backdrop-blur sm:px-6">
          <StudentSearch />
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground lg:hidden">
            My QBanks
          </Link>
          <NavbarActions mode="switch" />
          <UserMenu />
        </header>
        <main className="mx-auto max-w-6xl p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

const blank: AdminBank = {
  id: '',
  name: '',
  exam: 'step1',
  description: '',
  features: [],
  access: 'open',
  lockedCard: 'show',
  hidden: true,
};

export function BanksPage() {
  const { data, error, reload } = useAdmin<AdminBank[]>('/admin/banks');
  const [edit, setEdit] = useState<{ bank: AdminBank; isNew: boolean }>();
  const [grants, setGrants] = useState<string>();
  return (
    <div className="space-y-4">
      <div className="flex items-center">
        <h1 className="font-semibold text-2xl">Banks</h1>
        <Button className="ml-auto" onClick={() => setEdit({ bank: blank, isNew: true })}>
          <Plus /> New bank
        </Button>
      </div>
      {error && <p className="text-destructive">{error}</p>}
      <table className="w-full rounded-lg border bg-white text-sm">
        <thead>
          <tr>
            {['Bank', 'Exam', 'Who can open it', 'Students see it', 'Live release', ''].map(h => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data?.map(b => (
            <tr key={b.id}>
              <td className={td}>
                <Link to={`/admin/bank/${b.id}`} className="font-medium text-primary hover:underline">
                  {b.name}
                </Link>
                <div className="text-muted-foreground text-xs">{b.id}</div>
              </td>
              <td className={td}>{EXAMS[b.exam]}</td>
              <td className={td}>
                {b.access === 'open' ? (
                  'Every student'
                ) : (
                  <button type="button" className="text-primary hover:underline" onClick={() => setGrants(b.id)}>
                    Only granted accounts
                  </button>
                )}
              </td>
              <td className={td}>{b.hidden ? 'No (hidden)' : b.release ? 'Yes' : 'After first publish'}</td>
              <td className={td}>
                {b.release ? `#${b.release}${b.count ? `, ${b.count} questions` : ''}` : 'Never published'}
                {b.publishedAt && <div className="text-muted-foreground text-xs">{when(b.publishedAt)}</div>}
              </td>
              <td className={`${td} text-right`}>
                <Button size="sm" variant="outline" onClick={() => setEdit({ bank: b, isNew: false })}>
                  Edit
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {edit && (
        <BankDialog
          {...edit}
          taken={data?.map(b => b.id) ?? []}
          onClose={() => setEdit(undefined)}
          onSaved={() => {
            setEdit(undefined);
            reload();
          }}
        />
      )}
      {grants && <GrantsDialog bankId={grants} onClose={() => setGrants(undefined)} />}
    </div>
  );
}

function BankDialog(p: { bank: AdminBank; isNew: boolean; taken: string[]; onClose(): void; onSaved(): void }) {
  const [b, setB] = useState(p.bank);
  const [error, setError] = useState<string>();
  const set = (change: Partial<AdminBank>) => setB({ ...b, ...change });
  const idError =
    p.isNew &&
    (!/^[a-z0-9-]{1,40}$/.test(b.id) ? 'Use lowercase letters, digits and -' : p.taken.includes(b.id) && 'Already used');
  const save = async () => {
    try {
      const { release: _r, count: _c, publishedAt: _p, ...body } = b;
      await send(`/admin/banks/${b.id}`, 'PUT', body);
      p.onSaved();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Dialog open onOpenChange={o => !o && p.onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{p.isNew ? 'New bank' : `Edit ${p.bank.name}`}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1">
            Name
            <input className={input} value={b.name} onChange={e => set({ name: e.target.value })} />
          </label>
          {p.isNew && (
            <label className="grid gap-1">
              Bank id (part of every link; can't change later)
              <input className={input} value={b.id} onChange={e => set({ id: e.target.value.trim() })} placeholder="step1-core" />
              {b.id && idError && <span className="text-destructive text-xs">{idError}</span>}
            </label>
          )}
          <label className="grid gap-1">
            Exam
            <select className={input} value={b.exam} onChange={e => set({ exam: e.target.value as AdminBank['exam'] })}>
              {Object.entries(EXAMS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="grid gap-1">
            <legend className="mb-1">Also for students of</legend>
            <div className="flex flex-wrap gap-4">
              {(Object.keys(EXAMS) as AdminBank['exam'][])
                .filter(k => k !== b.exam && k !== 'other')
                .map(k => (
                  <label key={k} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={!!b.exams?.includes(k)}
                      onChange={e =>
                        set({ exams: e.target.checked ? [...(b.exams ?? []), k] : (b.exams ?? []).filter(x => x !== k) })
                      }
                    />
                    {EXAMS[k]}
                  </label>
                ))}
            </div>
          </fieldset>
          <label className="grid gap-1">
            Description
            <input className={input} value={b.description} onChange={e => set({ description: e.target.value })} />
          </label>
          <fieldset className="grid gap-1">
            <legend className="mb-1">Extra pages</legend>
            <div className="flex flex-wrap gap-4">
              {BankFeature.options.map(f => (
                <label key={f} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={b.features.includes(f)}
                    onChange={e => set({ features: e.target.checked ? [...b.features, f] : b.features.filter(x => x !== f) })}
                  />
                  {{ flashcards: 'Flashcards', notebook: 'My Notebook', planner: 'Study Planner', labValues: 'Lab Values' }[f]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="grid gap-1">
            Who can open it
            <select className={input} value={b.access} onChange={e => set({ access: e.target.value as AdminBank['access'] })}>
              <option value="open">Every student</option>
              <option value="restricted">Only accounts I grant</option>
            </select>
          </label>
          {b.access === 'restricted' && (
            <label className="grid gap-1">
              Other students
              <select
                className={input}
                value={b.lockedCard}
                onChange={e => set({ lockedCard: e.target.value as AdminBank['lockedCard'] })}
              >
                <option value="show">See it locked</option>
                <option value="hide">Don't see it</option>
              </select>
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={b.hidden} onChange={e => set({ hidden: e.target.checked })} />
            Hide from students (draft)
          </label>
          {error && <p className="text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={p.onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!b.name.trim() || !!idError}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GrantsDialog({ bankId, onClose }: { bankId: string; onClose(): void }) {
  const { data, reload } = useAdmin<Record<string, number | null>>(`/admin/grants/${bankId}`);
  const [emails, setEmails] = useState('');
  const [days, setDays] = useState('');
  const [error, setError] = useState<string>();
  const run = async (path: string, list: string[]) => {
    try {
      await send(path, 'POST', { bankId, emails: list, ...(days && path.endsWith('grants') && { days: Number(days) }) });
      setEmails('');
      setError(undefined);
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const list = emails.split(/[\s,;]+/).filter(Boolean);
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Accounts that can open {bankId}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-2 text-sm">
          <textarea
            className={cn(input, 'h-20 py-2')}
            placeholder="Emails, separated by commas or new lines"
            value={emails}
            onChange={e => setEmails(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <input
              className={cn(input, 'w-28')}
              type="number"
              min={1}
              placeholder="Days"
              value={days}
              onChange={e => setDays(e.target.value)}
            />
            <span className="text-muted-foreground">Leave days empty for no end date.</span>
            <Button className="ml-auto" disabled={!list.length} onClick={() => run('/admin/grants', list)}>
              Grant
            </Button>
          </div>
          {error && <p className="text-destructive">{error}</p>}
          <ul className="max-h-64 divide-y overflow-y-auto rounded-md border">
            {Object.entries(data ?? {}).map(([email, until]) => (
              <li key={email} className="flex items-center gap-2 px-3 py-1.5">
                <span>{email}</span>
                <span className="text-muted-foreground text-xs">
                  {until ? `until ${new Date(until).toLocaleDateString()}` : 'no end date'}
                </span>
                <Button size="xs" variant="ghost" className="ml-auto" onClick={() => run('/admin/revoke', [email])}>
                  Remove
                </Button>
              </li>
            ))}
            {data && !Object.keys(data).length && <li className="px-3 py-2 text-muted-foreground">No accounts yet.</li>}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const REASONS: Record<string, string> = {
  error: 'Wrong answer or fact',
  unclear: 'Unclear',
  image: 'Image problem',
  other: 'Other',
};

export function ReportsPage() {
  const { data, error, reload } = useAdmin<Report[]>('/admin/reports');
  const [show, setShow] = useState<'open' | 'done'>('open');
  const list = data?.filter(r => r.status === show);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="font-semibold text-2xl">Question reports</h1>
        <select className={cn(input, 'ml-auto w-40')} value={show} onChange={e => setShow(e.target.value as 'open' | 'done')}>
          <option value="open">Open</option>
          <option value="done">Done</option>
        </select>
      </div>
      {error && <p className="text-destructive">{error}</p>}
      <table className="w-full rounded-lg border bg-white text-sm">
        <thead>
          <tr>
            {['Question', 'Problem', 'From', 'When', ''].map(h => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list?.map(r => (
            <tr key={r.key}>
              <td className={td}>
                <Link className="text-primary hover:underline" to={`/admin/bank/${r.bankId}/q/${encodeURIComponent(r.qid)}`}>
                  {r.qid}
                </Link>
                <div className="text-muted-foreground text-xs">
                  {r.bankId} · version {r.version}
                </div>
              </td>
              <td className={td}>
                <div className="font-medium">{REASONS[r.reason] ?? r.reason}</div>
                <div className="whitespace-pre-wrap">{r.text}</div>
                <Conversation
                  replies={r.replies ?? []}
                  me="admin"
                  onSend={async text => {
                    await send('/admin/feedback/reply', 'POST', { key: r.key, text });
                    reload();
                  }}
                />
              </td>
              <td className={td}>{r.email}</td>
              <td className={td}>{when(r.at)}</td>
              <td className={`${td} text-right`}>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await send('/admin/reports/status', 'POST', { key: r.key, status: r.status === 'open' ? 'done' : 'open' });
                    reload();
                  }}
                >
                  {r.status === 'open' ? 'Mark done' : 'Reopen'}
                </Button>
              </td>
            </tr>
          ))}
          {list && !list.length && (
            <tr>
              <td colSpan={5} className="p-6 text-center text-muted-foreground">
                No {show} reports.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

type Flag = { user: string; email: string; score: number; reasons: string[]; at: number; banned?: boolean };
type Summary = {
  banned: boolean;
  devices: { id: string; label: string; lastSeen: number }[];
  today: number;
  perDay?: Record<string, number>;
  score: number;
  reasons: string[];
  flag: Flag | null;
};

export function UsersPage() {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ user: string; email: string; mark: string }[]>();
  const flags = useAdmin<Flag[]>('/admin/flags');
  const [open, setOpen] = useState<{ user: string; email: string }>();
  return (
    <div className="space-y-6">
      <h1 className="font-semibold text-2xl">Users</h1>
      <form
        className="flex gap-2"
        onSubmit={async e => {
          e.preventDefault();
          setFound(await getJson(`/admin/users?q=${encodeURIComponent(q.trim())}`));
        }}
      >
        <input className={input} placeholder="Search by email" value={q} onChange={e => setQ(e.target.value)} />
        <Button type="submit">Search</Button>
      </form>
      {found && (
        <ul className="divide-y rounded-lg border bg-white text-sm">
          {found.map(u => (
            <li key={u.user}>
              <button type="button" className="w-full px-3 py-2 text-left hover:bg-muted" onClick={() => setOpen(u)}>
                {u.email} <span className="text-muted-foreground text-xs">· mark {u.mark}</span>
              </button>
            </li>
          ))}
          {!found.length && <li className="px-3 py-2 text-muted-foreground">No accounts found.</li>}
        </ul>
      )}
      <section className="space-y-2">
        <h2 className="font-medium text-lg">Flagged by the suspicion score</h2>
        <table className="w-full rounded-lg border bg-white text-sm">
          <thead>
            <tr>
              {['Account', 'Score', 'Why', 'When', 'Status'].map(h => (
                <th key={h} className={th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {flags.data?.map(f => (
              <tr key={f.user} className="cursor-pointer hover:bg-muted" onClick={() => setOpen(f)}>
                <td className={td}>{f.email || f.user}</td>
                <td className={td}>{f.score}</td>
                <td className={td}>{f.reasons.join('; ')}</td>
                <td className={td}>{when(f.at)}</td>
                <td className={td}>{f.banned ? 'Suspended' : 'Active'}</td>
              </tr>
            ))}
            {flags.data && !flags.data.length && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-muted-foreground">
                  No flagged accounts.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      {open && (
        <UserDialog
          {...open}
          onClose={() => {
            setOpen(undefined);
            flags.reload();
          }}
        />
      )}
    </div>
  );
}

export function UserDialog({
  user,
  email,
  student,
  onClose,
}: {
  user: string;
  email: string;
  student?: Student;
  onClose(): void;
}) {
  const { data, reload } = useAdmin<Summary>(`/admin/users/${encodeURIComponent(user)}`);
  const [confirm, setConfirm] = useState(false);
  const [nudged, setNudged] = useState(false);
  const toggle = async () => {
    await send('/admin/ban', 'POST', { user, banned: !data?.banned });
    setConfirm(false);
    reload();
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{email || user}</DialogTitle>
        </DialogHeader>
        {student?.profile && (
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-[#f8f9fb] p-3 text-sm">
            <span className="text-muted-foreground">Name</span>
            <span>{student.profile.display_name}</span>
            <span className="text-muted-foreground">WhatsApp</span>
            <a
              className="text-[#1f8a4c] hover:underline"
              href={`https://wa.me/${student.profile.whatsapp.replace(/\D/g, '')}`}
              target="_blank"
              rel="noreferrer"
            >
              {student.profile.whatsapp}
            </a>
            <span className="text-muted-foreground">College</span>
            <span>{student.profile.college}</span>
            <span className="text-muted-foreground">Country</span>
            <span>{student.profile.country}</span>
            <span className="text-muted-foreground">Class year</span>
            <span>{student.profile.class_year || '—'}</span>
            <span className="text-muted-foreground">Preparing for</span>
            <span>{student.profile.exam}</span>
            <span className="text-muted-foreground">Joined</span>
            <span>{when(student.joined)}</span>
          </div>
        )}
        {student && <StudentActivity student={student} perDay={data?.perDay ?? {}} />}
        {data && (
          <div className="grid gap-3 text-sm">
            <p>
              Status: <b>{data.banned ? 'Suspended' : 'Active'}</b> · Questions unlocked today: <b>{data.today}</b>
            </p>
            <p>
              Suspicion score now: <b>{data.score}</b> (slowed at 25, flagged at 50)
              {data.reasons.length > 0 && <span className="text-muted-foreground"> · {data.reasons.join('; ')}</span>}
            </p>
            <div>
              Devices:
              <ul className="mt-1 list-disc pl-5">
                {data.devices.map(d => (
                  <li key={d.id}>
                    {d.label} · last seen {when(d.lastSeen)}
                  </li>
                ))}
                {!data.devices.length && <li className="text-muted-foreground">None</li>}
              </ul>
            </div>
            <p className="text-muted-foreground text-xs">User id: {user}</p>
          </div>
        )}
        <DialogFooter className="flex-wrap gap-2">
          {!confirm && student?.version && (
            <Button
              variant="outline"
              disabled={nudged}
              onClick={async () => {
                await send('/admin/nudge', 'POST', { user });
                setNudged(true);
              }}
            >
              <BellRing /> {nudged ? 'Nudged' : 'Nudge to update'}
            </Button>
          )}
          {!confirm && (
            <Button
              variant="outline"
              className="mr-auto"
              disabled={!data?.devices.length}
              onClick={async () => {
                await send('/admin/devices/reset', 'POST', { user });
                reload();
              }}
            >
              Sign out all devices
            </Button>
          )}
          {confirm ? (
            <>
              <span className="mr-auto self-center text-sm">
                {data?.banned ? 'Let this account study again?' : 'Suspend this account? It loses access at once.'}
              </span>
              <Button variant="outline" onClick={() => setConfirm(false)}>
                Cancel
              </Button>
              <Button variant={data?.banned ? 'default' : 'destructive'} onClick={toggle}>
                Yes
              </Button>
            </>
          ) : (
            <Button variant={data?.banned ? 'default' : 'destructive'} disabled={!data} onClick={() => setConfirm(true)}>
              {data?.banned ? 'Reinstate account' : 'Suspend account'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LogPage() {
  const { data, error } = useAdmin<{ at: number; who: string; action: string; target: string; detail?: string }[]>('/admin/log');
  return (
    <div className="space-y-4">
      <h1 className="font-semibold text-2xl">Activity</h1>
      <p className="text-muted-foreground text-sm">Every change made in the admin portal or by admin scripts, newest first.</p>
      {error && <p className="text-destructive">{error}</p>}
      <table className="w-full rounded-lg border bg-white text-sm">
        <thead>
          <tr>
            {['When', 'Who', 'What', 'Where', 'Details'].map(h => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data?.map(l => (
            <tr key={`${l.at}${l.target}${l.action}`}>
              <td className={td}>{when(l.at)}</td>
              <td className={td}>{l.who}</td>
              <td className={td}>{l.action}</td>
              <td className={td}>{l.target}</td>
              <td className={td}>{l.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type StudentFeedback = {
  key: string;
  category: 'bug' | 'feature' | 'complaint';
  subject: string;
  message: string;
  email: string;
  at: number;
  status: 'open' | 'done';
  replies?: Reply[];
};

export function StudentFeedbackPage() {
  const { data, error, reload } = useAdmin<StudentFeedback[]>('/admin/feedback');
  const [updateError, setUpdateError] = useState('');
  const [pending, setPending] = useState('');
  const [includeResolved, setIncludeResolved] = useState(false);
  const entries = data?.filter(entry => includeResolved || entry.status === 'open');
  const save = async (entry: StudentFeedback) => {
    setPending(entry.key);
    setUpdateError('');
    try {
      await send('/admin/feedback/status', 'POST', { key: entry.key, status: entry.status === 'open' ? 'done' : 'open' });
      reload();
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : 'Could not update this feedback.');
    } finally {
      setPending('');
    }
  };
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Student feedback</h1>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={includeResolved} onChange={e => setIncludeResolved(e.target.checked)} /> Include
          resolved
        </label>
      </div>
      {(error || updateError) && (
        <p role="alert" className="text-destructive">
          {error || updateError}
        </p>
      )}
      {entries?.length === 0 && <p className="text-muted-foreground">No feedback to show.</p>}
      {entries?.map(entry => (
        <article key={entry.key} className="rounded-lg border bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="break-words font-semibold">{entry.subject}</h2>
              <p className="break-all text-sm text-muted-foreground">
                <span className="capitalize">{entry.category}</span> · {entry.email} · {when(entry.at)}
              </p>
            </div>
            <Button variant="outline" size="sm" disabled={!!pending} onClick={() => void save(entry)}>
              {entry.status === 'open' ? 'Mark resolved' : 'Reopen'}
            </Button>
          </div>
          <p className="mt-3 whitespace-pre-wrap break-words">{entry.message}</p>
          <Conversation
            replies={entry.replies ?? []}
            me="admin"
            onSend={async text => {
              await send('/admin/feedback/reply', 'POST', { key: entry.key, text });
              reload();
            }}
          />
        </article>
      ))}
    </section>
  );
}

/** When a student opened the app (the last 12 weeks) and how many questions they answered per day. */
function StudentActivity({ student, perDay }: { student: Student; perDay: Record<string, number> }) {
  const opened = new Set(student.days ?? []);
  const weeks = lastDays(84);
  const in30 = lastDays(30).filter(d => opened.has(d)).length;
  const answered30 = lastDays(30).reduce((n, d) => n + (perDay[d] ?? 0), 0);
  return (
    <div className="space-y-3 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <span>
          Last seen <b>{when(student.lastSeen)}</b>
        </span>
        <span>
          Opened the app on <b>{in30}</b> of the last 30 days
        </span>
        <span>
          <b>{answered30}</b> questions in 30 days
        </span>
        <span>
          App <b>{student.version ? `v${student.version}` : '—'}</b> · {student.platform || '—'}
        </span>
      </div>
      <div>
        <div className="mb-1 text-xs text-muted-foreground">Days the app was opened, last 12 weeks</div>
        <div className="grid grid-flow-col grid-rows-7 gap-[3px]" style={{ gridAutoColumns: '12px' }}>
          {weeks.map(d => (
            <div
              key={d}
              title={`${d}${opened.has(d) ? ' · opened' : ''}${perDay[d] ? ` · ${perDay[d]} questions` : ''}`}
              className={cn('size-3 rounded-[3px]', perDay[d] ? 'bg-primary' : opened.has(d) ? 'bg-primary/40' : 'bg-[#eef0f2]')}
            />
          ))}
        </div>
        <div className="mt-1 text-[11px] text-muted-foreground">Dark: answered questions · light: opened only</div>
      </div>
      <DayChart label="Questions answered" values={perDay} days={30} />
    </div>
  );
}
