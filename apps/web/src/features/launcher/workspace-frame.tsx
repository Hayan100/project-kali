import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { UserMenu } from '@/app/user-menu';

const links = [
  ['/', 'My QBanks'],
  ['/profile', 'Profile'],
  ['/support-education', 'Support education'],
  ['/feedback', 'Feedback'],
] as const;

export function WorkspaceFrame({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#f8f6f7] text-[#242437]">
      <header className="border-b border-[#e9e0e5] bg-white">
        <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-x-4 px-4 py-2.5 sm:px-8">
          <Link to="/" aria-label="Aorta Med home">
            <img src="/logo.webp" alt="Aorta Med" width={1047} height={454} className="h-10 w-auto" />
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
