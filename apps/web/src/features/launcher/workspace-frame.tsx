import { HeartHandshake, MessageSquareText, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { FloatingNav, MobileHeader, useCompactLayout } from '@/app/mobile-navigation';
import { UserMenu } from '@/app/user-menu';
import { BookIcon, PlusIcon } from '@/components/nav-icons';
import { APP_NAME } from '@/lib/brand';

const links = [
  ['/', 'My QBanks'],
  ['/get', 'QBank Library'],
  ['/profile', 'Profile'],
  ['/support-education', 'Support education'],
  ['/feedback', 'Feedback'],
] as const;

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
  return (
    <div className="min-h-dvh bg-[#f6f7f9] text-[#242437]">
      <header className="border-b border-[#e9e0e5] bg-white">
        <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-x-4 px-4 py-2.5 sm:px-8">
          <Link to="/" aria-label={`${APP_NAME} home`}>
            <img src="/logo.webp" alt={APP_NAME} width={1047} height={454} className="h-10 w-auto" />
          </Link>
          <div className="sm:order-last">
            <UserMenu />
          </div>
          <nav aria-label="Workspace" className="flex w-full flex-wrap items-center gap-1 pt-2 sm:w-auto sm:pt-0">
            {links.map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                end
                className={({ isActive }) =>
                  `rounded-lg px-2.5 py-1.5 text-sm font-semibold sm:px-3 ${isActive ? 'bg-[#fbe8eb] text-[#9a2232]' : 'text-[#515368] hover:bg-[#f5f1f5]'}`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-9">{children}</main>
    </div>
  );
}
