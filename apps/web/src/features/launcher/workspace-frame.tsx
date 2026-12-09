import { HeartHandshake, LibraryBig, List, LogOut, type LucideIcon, MessageSquareText, Shield, UserRound } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { MenuButton, MobileHeader, useCompactLayout } from '@/app/mobile-navigation';
import { NavbarActions } from '@/app/navbar-actions';
import { UserMenu } from '@/app/user-menu';
import { AppLogo } from '@/components/app-logo';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { UnreadDot } from '@/components/unread-dot';
import { profileOf } from '@/features/setup/profile';
import { useAccount } from '@/lib/account';
import { APP_NAME } from '@/lib/brand';
import { ADMIN_EDITION } from '@/lib/edition';
import { signOut, supabase, useSession } from '@/lib/supabase';
import { flushAll } from '@/lib/sync';

// The account-page layout: "Welcome" and a side menu on the left, the page on the right, no footer.
const links: [string, string, LucideIcon][] = [
  ['/', 'My QBanks', List],
  ['/get', 'QBank Library', LibraryBig],
  ['/profile', 'Profile', UserRound],
  ['/support-education', 'Support education', HeartHandshake],
  ['/feedback', 'Feedback', MessageSquareText],
];
const item = 'flex items-center gap-3 rounded-xl px-5 py-3.5 text-[15px] tracking-[0.01em] transition-colors';

export function WorkspaceFrame({ children }: { children: ReactNode }) {
  const compact = useCompactLayout();
  const { pathname } = useLocation();
  const [menuAt, setMenuAt] = useState<string>(); // closes itself when a link changes the page
  if (compact) {
    return (
      <div className="flex h-dvh min-w-0 flex-col bg-background text-[#242437]">
        <MobileHeader
          title={links.find(([to]) => to === pathname)?.[1]}
          start={<MenuButton open={menuAt === pathname} onOpen={() => setMenuAt(pathname)} />}
        >
          <NavbarActions mode="switch" />
          <UserMenu compact />
        </MobileHeader>
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-clip px-4 pt-5 pb-10">{children}</main>
        <Sheet open={menuAt === pathname} onOpenChange={open => setMenuAt(open ? pathname : undefined)}>
          <SheetContent
            side="left"
            className="dark-drawer w-[300px] max-w-[85vw] gap-0 overflow-y-auto border-none bg-[#1b1c20] p-0 text-white"
          >
            <div className="flex justify-center bg-[#26272c] px-5 pt-10 pb-6">
              <img src="/logo-dark.webp" alt={APP_NAME} width={1047} height={454} className="h-12 w-auto" />
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <SheetDescription className="sr-only">Account menu</SheetDescription>
            </div>
            <AccountNav className="p-3" />
          </SheetContent>
        </Sheet>
      </div>
    );
  }
  return <AccountLayout>{children}</AccountLayout>;
}

function AccountNav({ className }: { className?: string }) {
  const admin = useAccount(s => s.admin);
  const unread = useAccount(s => s.unread ?? 0);
  return (
    <nav aria-label="Account" className={`space-y-1 ${className ?? ''}`}>
      {links.map(([to, label, Icon]) => (
        <NavLink
          key={to}
          to={to}
          end
          className={({ isActive }) => `${item} ${isActive ? 'bg-accent text-primary' : 'text-[#2d3540] hover:bg-white'}`}
        >
          <Icon className="size-5" aria-hidden="true" /> {label}
          {to === '/feedback' && unread > 0 && <UnreadDot count={unread} />}
        </NavLink>
      ))}
      {ADMIN_EDITION && admin && (
        <Link to="/admin" className={`${item} text-[#2d3540] hover:bg-white`}>
          <Shield className="size-5" aria-hidden="true" /> Admin portal
        </Link>
      )}
      {supabase && (
        <button
          type="button"
          onClick={() => void flushAll().finally(signOut)}
          className={`${item} w-full text-left text-[#2d3540] hover:bg-white`}
        >
          <LogOut className="size-5" aria-hidden="true" /> Log out
        </button>
      )}
    </nav>
  );
}

function AccountLayout({ children }: { children: ReactNode }) {
  const { session, email } = useSession();
  const name = profileOf(session)?.display_name || session?.user.user_metadata?.full_name || email || '';
  const first = String(name).split(/[\s@]/)[0];
  return (
    <div className="min-h-dvh bg-background text-[#1f2530]">
      <header className="flex h-20 items-center justify-between bg-white px-6 lg:px-8">
        <Link to="/" aria-label={`${APP_NAME} home`}>
          <AppLogo className="h-11 w-auto" />
        </Link>
        <div className="flex min-w-0 items-center justify-end gap-2">
          <NavbarActions mode="switch" />
          <UserMenu />
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(220px,300px)_1fr] gap-10 px-6 pt-14 pb-20 lg:gap-16 lg:px-8">
        <aside>
          {first && <p className="px-5 text-lg text-[#2d3540]">Welcome, {first}</p>}
          <AccountNav className="mt-4" />
        </aside>
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
