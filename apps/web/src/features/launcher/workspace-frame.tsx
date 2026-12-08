import { BookOpen, Menu, UserRound } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link, NavLink } from 'react-router';
import { MobileHeader, MobileNav, MobileNavButton, MobileNavLink, useCompactLayout } from '@/app/mobile-navigation';
import { UserMenu } from '@/app/user-menu';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';

const links = [
  ['/', 'My QBanks'],
  ['/profile', 'Profile'],
  ['/support-education', 'Support education'],
  ['/feedback', 'Feedback'],
] as const;

export function WorkspaceFrame({ children }: { children: ReactNode }) {
  const compact = useCompactLayout();
  const [menu, setMenu] = useState(false);
  if (compact) {
    return (
      <div className="flex h-dvh min-w-0 flex-col bg-[#f8f6f7] text-[#242437]">
        <MobileHeader>
          <UserMenu compact />
        </MobileHeader>
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-clip px-4 py-5">{children}</main>
        <MobileNav label="Workspace">
          <MobileNavLink label="My QBanks" icon={BookOpen} to="/" />
          <MobileNavLink label="Profile" icon={UserRound} to="/profile" />
          <MobileNavButton label="Menu" icon={Menu} expanded={menu} onClick={() => setMenu(true)} />
        </MobileNav>
        <Sheet open={menu} onOpenChange={setMenu}>
          <SheetContent side="bottom" className="mobile-app-sheet max-h-[84dvh] gap-2 overflow-y-auto rounded-t-2xl p-4">
            <SheetTitle>Workspace menu</SheetTitle>
            <SheetDescription className="sr-only">More Aorta Med pages</SheetDescription>
            {links.map(([to, label]) => (
              <Link
                key={to}
                to={to}
                onClick={() => setMenu(false)}
                className="flex min-h-11 items-center rounded-md px-2 hover:bg-muted"
              >
                {label}
              </Link>
            ))}
          </SheetContent>
        </Sheet>
      </div>
    );
  }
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
