import type { Bank, BankFeature } from '@usmle/core';
import {
  ArrowLeftRight,
  BarChart3,
  type BookOpen,
  CalendarDays,
  ChartLine,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  ClipboardList,
  FlaskConical,
  History,
  House,
  LayoutDashboard,
  Library,
  Menu,
  NotebookText,
  PieChart,
  Search,
  StickyNote,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useMatches, useOutletContext, useParams } from 'react-router';
import { useAccount } from '@/lib/account';
import { banks } from '@/lib/content';
import { startSync } from '@/lib/sync';
import { cn } from '@/lib/utils';
import { UserMenu } from './user-menu';

interface NavItem {
  label: string;
  icon: typeof BookOpen;
  to?: string; // no `to` = arrives in a later phase (docs/PLAN.md)
  feature?: BankFeature; // shown only when the bank switches it on
  children?: NavItem[]; // foldable group
}

const NAV: NavItem[] = [
  { label: 'Dashboard', icon: LayoutDashboard, to: '' },
  { label: 'Study Planner', icon: CalendarDays, to: 'planner', feature: 'planner' },
  { label: 'Medical Library', icon: Library, to: 'library' },
  {
    label: 'QBank',
    icon: ClipboardList,
    children: [
      { label: 'Create Test', icon: ClipboardList, to: 'create' },
      { label: 'Previous Tests', icon: History, to: 'tests' },
      {
        label: 'Performance',
        icon: BarChart3,
        children: [
          { label: 'Overall', icon: ClipboardCheck, to: 'performance' },
          { label: 'Reports', icon: PieChart, to: 'performance/reports' },
          { label: 'Graphs', icon: ChartLine, to: 'performance/graphs' },
        ],
      },
      { label: 'Search', icon: Search, to: 'search' },
      { label: 'Notes', icon: StickyNote, to: 'notes' },
    ],
  },
  {
    label: 'Flashcards',
    icon: Zap,
    feature: 'flashcards',
    children: [{ label: 'My Decks', icon: Zap, to: 'flashcards' }],
  },
  { label: 'My Notebook', icon: NotebookText, to: 'notebook', feature: 'notebook' },
  { label: 'Lab Values', icon: FlaskConical, to: 'lab-values', feature: 'labValues' },
  { label: 'Help', icon: CircleHelp },
];

const itemClass = 'flex w-full items-center gap-3 px-5 py-2.5 text-[13px] text-[#b4b7bf] hover:text-white';

/** Layout for everything inside one bank. Pages read the bank with useBank() and set their title with route `handle.title`. */
export function BankShell() {
  const { bankId } = useParams();
  const bank = banks.find(b => b.id === bankId);
  const [sidebar, setSidebar] = useState(true);
  const title = (useMatches().at(-1)?.handle as { title?: string } | undefined)?.title;
  useEffect(() => (bankId ? startSync(bankId) : undefined), [bankId]);
  const locked = useAccount(s => s.access[bankId ?? '']?.state === 'locked');
  if (!bank || locked) return <Navigate to="/" replace />;

  const visible = (items: NavItem[]) => items.filter(n => !n.feature || bank.features.includes(n.feature));

  return (
    <div className="flex h-dvh">
      {sidebar && (
        <aside className="flex w-[225px] shrink-0 flex-col overflow-y-auto bg-[#1b1c20]">
          <div className="flex flex-col items-center gap-1 bg-[#26272c] px-4 py-6 text-white">
            <img src="/logo-dark.webp" alt="Aorta Med" width={1047} height={454} className="mb-2 w-full" />
            <span className="text-xs font-semibold uppercase">{bank.name}</span>
          </div>
          <nav className="py-4">
            {visible(NAV).map(item =>
              item.children ? (
                <Group key={item.label} item={item} items={visible(item.children)} />
              ) : (
                <Item key={item.label} item={item} />
              ),
            )}
          </nav>
          <Link to="/" className={cn(itemClass, 'mt-auto border-t border-white/10 py-4')}>
            <ArrowLeftRight className="size-4" /> Switch QBank
          </Link>
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col bg-[#f3f3f4]">
        <header className="flex h-[60px] shrink-0 items-center gap-4 bg-white px-4">
          <button
            type="button"
            aria-label={sidebar ? 'Hide menu' : 'Show menu'}
            onClick={() => setSidebar(v => !v)}
            className="grid h-8 w-10 place-items-center rounded bg-primary text-white"
          >
            <Menu className="size-4" />
          </button>
          <h1 className="text-[28px] font-light text-[#3c4a57]">{title}</h1>
          <Link to="/" className="ml-auto flex items-center gap-1 text-sm text-[#8d99a6] hover:text-[#3c4a57]">
            <House className="size-4" /> Home
          </Link>
          <UserMenu />
        </header>
        <main className="flex-1 overflow-y-auto p-6 sm:px-12">
          <Outlet context={bank} />
        </main>
      </div>
    </div>
  );
}

function Item({ item, depth = 0 }: { item: NavItem; depth?: number }) {
  const Icon = item.icon;
  const pad = ['', 'pl-10', 'pl-14'][depth];
  if (item.to === undefined)
    return (
      <span className={cn(itemClass, pad, 'cursor-default opacity-50 hover:text-[#b4b7bf]')} title="Coming in a later phase">
        <Icon className="size-4" /> {item.label}
      </span>
    );
  return (
    <NavLink
      to={item.to}
      end={item.to === '' || item.to === 'performance'}
      className={({ isActive }) => cn(itemClass, pad, isActive && 'bg-[#26272c] text-white')}
    >
      <Icon className="size-4" /> {item.label}
    </NavLink>
  );
}

function Group({ item, items, depth = 0 }: { item: NavItem; items: NavItem[]; depth?: number }) {
  const { pathname } = useLocation();
  // Opens itself when one of its pages is showing.
  const leaves = items.flatMap(c => c.children ?? [c]);
  const [open, setOpen] = useState(() => leaves.some(c => c.to && pathname.includes(`/${c.to}`)));
  const Icon = item.icon;
  return (
    <div className={cn(open && !depth && 'border-l-4 border-primary bg-[#26272c]')}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className={cn(itemClass, depth && 'pl-10', open && 'text-white')}
      >
        <Icon className="size-4" /> {item.label}
        {open ? <ChevronDown className="ml-auto size-4" /> : <ChevronRight className="ml-auto size-4" />}
      </button>
      {open &&
        items.map(c =>
          c.children ? (
            <Group key={c.label} item={c} items={c.children} depth={depth + 1} />
          ) : (
            <Item key={c.label} item={c} depth={depth + 1} />
          ),
        )}
    </div>
  );
}

export const useBank = () => useOutletContext<Bank>();
