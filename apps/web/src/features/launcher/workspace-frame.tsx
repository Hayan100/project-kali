import { HeartHandshake, LibraryBig, List, LogOut, type LucideIcon, MessageSquareText, Shield, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { FloatingNav, MobileHeader, useCompactLayout } from '@/app/mobile-navigation';
import { UserMenu } from '@/app/user-menu';
import { BookIcon, PlusIcon } from '@/components/nav-icons';
import { profileOf } from '@/features/setup/profile';
import { useAccount } from '@/lib/account';
import { APP_NAME } from '@/lib/brand';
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
  if (compact) {
    return (
      <div className="flex h-dvh min-w-0 flex-col bg-[#f6f7f9] text-[#242437]">
        <MobileHeader>
          <UserMenu compact />
        </MobileHeader>
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-clip px-4 pt-5 pb-32">{children}</main>
        <FloatingNav
          label="Workspace"
          items={[
            { label: 'My QBanks', to: '/', icon: BookIcon, end: true },
            { label: 'Profile', to: '/profile', icon: UserRound },
            { label: 'Library', to: '/get', icon: PlusIcon, main: true },
            { label: 'Support', to: '/support-education', icon: HeartHandshake },
            { label: 'Feedback', to: '/feedback', icon: MessageSquareText },
          ]}
        />
      </div>
    );
  }
  return <AccountLayout>{children}</AccountLayout>;
}

function AccountLayout({ children }: { children: ReactNode }) {
  const { session, email } = useSession();
  const admin = useAccount(s => s.admin);
  const name = profileOf(session)?.display_name || session?.user.user_metadata?.full_name || email || '';
  const first = String(name).split(/[\s@]/)[0];
  return (
    <div className="min-h-dvh bg-white text-[#1f2530]">
      <header className="flex h-20 items-center justify-between px-6 lg:px-8">
        <Link to="/" aria-label={`${APP_NAME} home`}>
          <img src="/logo.webp" alt={APP_NAME} width={1047} height={454} className="h-11 w-auto" />
        </Link>
        <UserMenu />
      </header>
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(220px,300px)_1fr] gap-10 px-6 pt-14 pb-20 lg:gap-16 lg:px-8">
        <aside>
          {first && <p className="px-5 text-lg text-[#2d3540]">Welcome, {first}</p>}
          <nav aria-label="Account" className="mt-4 space-y-1">
            {links.map(([to, label, Icon]) => (
              <NavLink
                key={to}
                to={to}
                end
                className={({ isActive }) =>
                  `${item} ${isActive ? 'bg-[#e1edfc] text-[#1d5fbf]' : 'text-[#2d3540] hover:bg-[#f3f6fa]'}`
                }
              >
                <Icon className="size-5" aria-hidden="true" /> {label}
              </NavLink>
            ))}
            {admin && (
              <Link to="/admin" className={`${item} text-[#2d3540] hover:bg-[#f3f6fa]`}>
                <Shield className="size-5" aria-hidden="true" /> Admin portal
              </Link>
            )}
            {supabase && (
              <button
                type="button"
                onClick={() => void flushAll().finally(signOut)}
                className={`${item} w-full text-left text-[#2d3540] hover:bg-[#f3f6fa]`}
              >
                <LogOut className="size-5" aria-hidden="true" /> Log out
              </button>
            )}
          </nav>
        </aside>
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
