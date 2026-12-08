import type { Bank, BankFeature } from '@usmle/core';
import {
  ArrowLeftRight,
  BarChart3,
  type BookOpen,
  CalendarDays,
  ChartLine,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FlaskConical,
  History,
  House,
  LayoutDashboard,
  Library,
  Menu,
  MessageSquare,
  NotebookText,
  PieChart,
  Search,
  StickyNote,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useMatches, useOutletContext, useParams } from 'react-router';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useAccount } from '@/lib/account';
import { banks } from '@/lib/content';
import { startSync } from '@/lib/sync';
import { cn } from '@/lib/utils';
import { MobileHeader, MobileNav, MobileNavButton, MobileNavLink, useCompactLayout } from './mobile-navigation';
import { UserMenu } from './user-menu';

type NavItem = {
  label: string;
  icon: typeof BookOpen;
  feature?: BankFeature;
} & ({ to: string; children?: never } | { to?: never; children: NavItem[] });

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
  { label: 'Flashcards', icon: Zap, to: 'flashcards', feature: 'flashcards' },
  { label: 'My Notebook', icon: NotebookText, to: 'notebook', feature: 'notebook' },
  { label: 'Lab Values', icon: FlaskConical, to: 'lab-values', feature: 'labValues' },
  { label: 'Help & Feedback', icon: MessageSquare, to: '/feedback' },
];

const itemClass = 'flex w-full items-center min-h-11 gap-3 px-5 py-2.5 text-[13px] text-[#b4b7bf] hover:text-white';

/** Layout for everything inside one bank. Pages read the bank with useBank() and set their title with route `handle.title`. */
export function BankShell() {
  const { bankId } = useParams();
  const bank = banks.find(b => b.id === bankId);
  const { pathname } = useLocation();
  const compact = useCompactLayout();
  const [desktopSidebar, setDesktopSidebar] = useState(true);
  const [mobileMenuAt, setMobileMenuAt] = useState<string>();
  const mobileSidebar = mobileMenuAt === pathname;
  const title = (useMatches().at(-1)?.handle as { title?: string } | undefined)?.title;
  useEffect(() => (bankId ? startSync(bankId) : undefined), [bankId]);
  const locked = useAccount(s => s.access[bankId ?? '']?.state === 'locked');
  if (!bank || locked) return <Navigate to="/" replace />;

  const visible = (items: NavItem[]) => items.filter(n => !n.feature || bank.features.includes(n.feature));

  const base = `/bank/${bank.id}`;
  const navigation = (
    <nav aria-label="Bank navigation" className="py-2">
      {visible(NAV).map(item =>
        item.children ? (
          <Group key={item.label} item={item} items={visible(item.children)} />
        ) : (
          <Item key={item.label} item={item} />
        ),
      )}
    </nav>
  );

  return (
    <div className="flex h-dvh min-w-0">
      {!compact && desktopSidebar && (
        <aside id="bank-navigation" className="flex w-[225px] shrink-0 flex-col overflow-y-auto bg-[#1b1c20]">
          <div className="flex flex-col items-center gap-1 bg-[#26272c] px-4 py-6 text-white">
            <img src="/logo-dark.webp" alt="Aorta Med" width={1047} height={454} className="mb-2 w-full" />
            <span className="text-xs font-semibold uppercase">{bank.name}</span>
          </div>
          {navigation}
          <Link to="/" className={cn(itemClass, 'mt-auto border-t border-white/10 py-4')}>
            <ArrowLeftRight className="size-4" /> Switch QBank
          </Link>
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col bg-[#f3f3f4]">
        {compact ? (
          <MobileHeader title={title}>
            <UserMenu compact />
          </MobileHeader>
        ) : (
          <header className="flex min-h-[60px] shrink-0 items-center gap-4 bg-white px-4">
            <button
              type="button"
              aria-label="Toggle bank navigation"
              aria-controls="bank-navigation"
              aria-expanded={desktopSidebar}
              onClick={() => setDesktopSidebar(open => !open)}
              className="grid h-8 w-10 shrink-0 place-items-center rounded bg-primary text-white"
            >
              <Menu className="size-4" />
            </button>
            <h1 className="min-w-0 text-lg font-light text-[#3c4a57] sm:text-[28px]">{title}</h1>
            <Link to="/" className="ml-auto flex items-center gap-1 text-sm text-[#8d99a6] hover:text-[#3c4a57]">
              <House className="size-4 shrink-0" /> <span className="sr-only sm:not-sr-only">Home</span>
            </Link>
            <UserMenu />
          </header>
        )}
        <main className={cn('min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-clip', compact ? 'p-3' : 'p-6 lg:px-12')}>
          <Outlet context={bank} />
        </main>
        {compact && (
          <>
            <MobileNav label="Bank shortcuts">
              <MobileNavLink label="QBanks" icon={House} to="/" />
              <MobileNavLink label="Dashboard" icon={LayoutDashboard} to={base} />
              <MobileNavLink label="Tests" icon={ClipboardList} to={`${base}/create`} />
              <MobileNavLink label="Library" icon={Library} to={`${base}/library`} />
              <MobileNavButton label="Menu" icon={Menu} expanded={mobileSidebar} onClick={() => setMobileMenuAt(pathname)} />
            </MobileNav>
            <Sheet open={mobileSidebar} onOpenChange={open => setMobileMenuAt(open ? pathname : undefined)}>
              <SheetContent
                side="bottom"
                className="mobile-app-sheet max-h-[84dvh] gap-1 overflow-y-auto rounded-t-2xl bg-[#1b1c20] px-2 pt-4 text-white"
              >
                <SheetTitle className="px-3 text-white">Bank menu</SheetTitle>
                <SheetDescription className="px-3 text-[#b4b7bf]">{bank.name}</SheetDescription>
                {navigation}
              </SheetContent>
            </Sheet>
          </>
        )}
      </div>
    </div>
  );
}

function Item({ item, depth = 0 }: { item: NavItem & { to: string }; depth?: number }) {
  const Icon = item.icon;
  const pad = ['', 'pl-10', 'pl-14'][depth];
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
  const active = leaves.some(c => c.to && pathname.endsWith(`/${c.to}`));
  const [expanded, setExpanded] = useState<{ at: string; open: boolean }>();
  const open = expanded?.at === pathname ? expanded.open : active;
  const Icon = item.icon;
  return (
    <div className={cn(open && !depth && 'border-l-4 border-primary bg-[#26272c]')}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setExpanded({ at: pathname, open: !open })}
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
