import type { Bank, BankFeature } from '@app/core';
import {
  ArrowLeftRight,
  BarChart3,
  type BookOpen,
  CalendarDays,
  ChartLine,
  ChartNoAxesColumn,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FilePlus2,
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
import { Link, Navigate, NavLink, Outlet, useLocation, useMatches, useNavigate, useOutletContext, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { UnreadDot } from '@/components/unread-dot';
import { useAccount } from '@/lib/account';
import { remote } from '@/lib/api';
import { APP_NAME } from '@/lib/brand';
import { banks } from '@/lib/content';
import { useDownloads } from '@/lib/downloads';
import { startSync } from '@/lib/sync';
import { cn } from '@/lib/utils';
import { FloatingNav, MenuButton, MobileHeader, useCompactLayout } from './mobile-navigation';
import { NavbarActions } from './navbar-actions';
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
  {
    label: 'NBME Exams',
    icon: FileCheck2,
    children: [
      { label: 'Exams', icon: FileCheck2, to: 'nbme' },
      { label: 'Performance', icon: BarChart3, to: 'nbme/performance' },
    ],
  },
  { label: 'Flashcards', icon: Zap, to: 'flashcards', feature: 'flashcards' },
  { label: 'My Notebook', icon: NotebookText, to: 'notebook', feature: 'notebook' },
  { label: 'Help & Messages', icon: MessageSquare, to: '/feedback' },
];

// Sized like UWorld's sidebar (measured 2026-12-08): 16px labels on 48px rows.
const itemClass = 'flex min-h-12 w-full items-center gap-3 px-5 py-2 text-left text-base text-[#a7b1c2] hover:text-white';
/** The fixed-forms bank for this bank's exam (NBME forms, or the MRCPCH past papers), shown under "NBME Exams". */
export const nbmeBank = (bank: Bank) =>
  banks.find(b => b.testMode === 'forms' && b.id !== bank.id && (b.exam === bank.exam || !!b.exams?.includes(bank.exam)));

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

  const nbme = bank.testMode !== 'forms' && nbmeBank(bank);
  const visible = (items: NavItem[]) =>
    items
      .filter(n => (!n.feature || bank.features.includes(n.feature)) && (n.label !== 'NBME Exams' || nbme))
      .map(n => (n.label === 'NBME Exams' && bank.exam === 'mrcpch' ? { ...n, label: 'Past Papers' } : n));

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
    <div className="flex h-dvh min-w-0 print:block print:h-auto">
      {!compact && desktopSidebar && (
        <aside id="bank-navigation" className="flex print:hidden w-[250px] shrink-0 flex-col overflow-y-auto bg-[#1b1c20]">
          <div className="flex flex-col items-center gap-1 bg-[#26272c] px-4 py-6 text-white">
            <img src="/logo-dark.webp" alt={APP_NAME} width={1047} height={454} className="mb-1 w-40" />
            <span className="text-center text-sm font-semibold tracking-wide text-white/90 uppercase">{bank.name}</span>
          </div>
          {navigation}
          <Link to="/" className={cn(itemClass, 'mt-auto border-t border-white/10 py-4')}>
            <ArrowLeftRight className="size-4" /> Switch QBank
          </Link>
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col bg-background">
        {compact ? (
          <MobileHeader title={title} start={<MenuButton open={mobileSidebar} onOpen={() => setMobileMenuAt(pathname)} />}>
            <NavbarActions />
            <UserMenu compact />
          </MobileHeader>
        ) : (
          <header className="flex min-h-16 shrink-0 print:hidden items-center gap-4 bg-white px-4">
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
            <h1 className="min-w-0 truncate text-[30px] font-light text-[#65656a]">{title}</h1>
            <Link to="/" className="ml-auto flex items-center gap-1 text-sm text-[#8d99a6] hover:text-[#3c4a57]">
              <House className="size-4 shrink-0" /> <span className="sr-only sm:not-sr-only">Home</span>
            </Link>
            <NavbarActions />
            <UserMenu />
          </header>
        )}
        <main
          className={cn(
            'min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-clip print:overflow-visible print:p-0',
            compact ? 'p-3 pb-28' : 'p-6 lg:px-12',
          )}
        >
          <Outlet context={bank} />
        </main>
        {compact && (
          <>
            <FloatingNav
              label="Bank shortcuts"
              items={[
                { label: 'Home', to: `/bank/${bank.id}`, icon: House, end: true },
                { label: 'Planner', to: `/bank/${bank.id}/planner`, icon: CalendarDays },
                { label: 'New Test', to: `/bank/${bank.id}/create`, icon: FilePlus2 },
                { label: 'Library', to: `/bank/${bank.id}/library`, icon: Library },
                { label: 'Stats', to: `/bank/${bank.id}/performance`, icon: ChartNoAxesColumn, end: true },
              ]}
            />
            <Sheet open={mobileSidebar} onOpenChange={open => setMobileMenuAt(open ? pathname : undefined)}>
              <SheetContent
                side="left"
                className="w-[300px] max-w-[85vw] gap-0 overflow-y-auto border-none bg-[#1b1c20] p-0 text-white"
              >
                <div className="flex flex-col items-center gap-1 bg-[#26272c] px-4 pt-10 pb-6">
                  <img src="/logo-dark.webp" alt={APP_NAME} width={1047} height={454} className="mb-1 w-40" />
                  <SheetTitle className="text-center text-sm font-semibold tracking-wide text-white/90 uppercase">
                    {bank.name}
                  </SheetTitle>
                  <SheetDescription className="sr-only">Bank menu</SheetDescription>
                </div>
                {navigation}
                <Link to="/" className={cn(itemClass, 'mt-auto border-t border-white/10 py-4')}>
                  <ArrowLeftRight className="size-4" /> Switch QBank
                </Link>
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
  const unread = useAccount(s => (item.to === '/feedback' ? (s.unread ?? 0) : 0));
  return (
    <NavLink
      to={item.to}
      end={item.to === '' || item.to === 'performance'}
      className={({ isActive }) => cn(itemClass, pad, isActive && 'bg-[#26272c] text-white')}
    >
      <Icon className="size-4" /> {item.label}
      {unread > 0 && <UnreadDot count={unread} />}
    </NavLink>
  );
}

function Group({ item, items, depth = 0 }: { item: NavItem; items: NavItem[]; depth?: number }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // Opens itself when one of its pages is showing. Opening it also shows its first page, as UWorld does.
  const leaves = items.flatMap(c => c.children ?? [c]);
  const active = leaves.some(c => c.to && pathname.endsWith(`/${c.to}`));
  const first = leaves.find(c => c.to)?.to;
  const [expanded, setExpanded] = useState<{ at: string; open: boolean }>();
  const open = expanded?.at === pathname ? expanded.open : active;
  const Icon = item.icon;
  return (
    <div className={cn(open && !depth && 'border-l-4 border-primary bg-[#26272c]')}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          if (!open && !active && first) navigate(first);
          setExpanded({ at: pathname, open: !open });
        }}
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

/** "NBME Exams" inside another bank: the NBME bank's pages, with that bank as their context. */
export function NbmeOutlet() {
  const nbme = nbmeBank(useBank());
  const { state } = useDownloads();
  const locked = useAccount(s => s.access[nbme?.id ?? '']?.state === 'locked');
  const ready = !!nbme && !locked && (!remote || state[nbme.id] !== undefined);
  useEffect(() => (ready && nbme ? startSync(nbme.id) : undefined), [ready, nbme]);
  if (!nbme) return <Navigate to=".." replace />;
  if (!ready)
    return (
      <div className="mx-auto mt-10 max-w-md rounded-2xl border border-[#e7eaec] bg-white p-8 text-center text-[#3c4a57]">
        <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-accent text-primary">
          <FileCheck2 className="size-8" />
        </span>
        <h2 className="mt-4 text-xl font-semibold">{locked ? 'NBME exams are locked' : 'Download the NBME exams first'}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {locked
            ? 'Your account does not have access to the NBME exams yet.'
            : `${nbme.name} is a separate download. Get it from My QBanks, then your exams and their performance show up here.`}
        </p>
        {!locked && (
          <Button asChild className="mt-5">
            <Link to="/">Go to My QBanks</Link>
          </Button>
        )}
      </div>
    );
  return <Outlet context={nbme} />;
}
