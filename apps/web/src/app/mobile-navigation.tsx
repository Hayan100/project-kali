import type { LucideIcon } from 'lucide-react';
import { type ReactNode, useSyncExternalStore } from 'react';
import { Link, NavLink } from 'react-router';
import { cn } from '@/lib/utils';

const narrow = window.matchMedia('(max-width: 767px)');
const phone = /Android|iPhone|iPod/i.test(navigator.userAgent);
const subscribe = (notify: () => void) => {
  narrow.addEventListener('change', notify);
  return () => narrow.removeEventListener('change', notify);
};

export const useCompactLayout = () => useSyncExternalStore(subscribe, () => phone || narrow.matches);

export function MobileHeader({ title, children, home = true }: { title?: string; children?: ReactNode; home?: boolean }) {
  const logo = <img src="/logo.webp" alt="Aorta Med" width={1047} height={454} className="h-8 w-auto shrink-0" />;
  return (
    <header className="mobile-app-header shrink-0 border-b bg-white px-3">
      <div className="flex min-h-14 min-w-0 items-center gap-2">
        {home ? (
          <Link to="/" aria-label="Aorta Med home" className="flex min-h-11 shrink-0 items-center">
            {logo}
          </Link>
        ) : (
          logo
        )}
        {title && <h1 className="min-w-0 flex-1 break-words text-sm font-semibold">{title}</h1>}
        <div className="ml-auto flex min-w-0 items-center gap-1">{children}</div>
      </div>
    </header>
  );
}

export function MobileNav({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav aria-label={label} className="mobile-app-nav flex min-w-0 shrink-0 items-stretch border-t bg-white text-foreground">
      {children}
    </nav>
  );
}

const item =
  'flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-center text-[11px] font-semibold';

export function MobileNavLink({ label, icon: Icon, to }: { label: string; icon: LucideIcon; to: string }) {
  return (
    <NavLink
      to={to}
      end
      className={({ isActive }) => cn(item, isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground')}
    >
      <Icon className="size-5" aria-hidden="true" />
      {label}
    </NavLink>
  );
}

export function MobileNavButton({
  label,
  icon: Icon,
  onClick,
  disabled,
  expanded,
}: {
  label: string;
  icon: LucideIcon;
  onClick(): void;
  disabled?: boolean;
  expanded?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn(item, 'text-muted-foreground disabled:opacity-40')}
      disabled={disabled}
      onClick={onClick}
      aria-expanded={expanded}
    >
      <Icon className="size-5" aria-hidden="true" />
      {label}
    </button>
  );
}
