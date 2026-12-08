import type { LucideIcon } from 'lucide-react';
import { type ReactNode, useSyncExternalStore } from 'react';
import { Link, NavLink } from 'react-router';
import { APP_NAME } from '@/lib/brand';
import { cn } from '@/lib/utils';

const narrow = window.matchMedia('(max-width: 767px)');
const phone = /Android|iPhone|iPod/i.test(navigator.userAgent);
const subscribe = (notify: () => void) => {
  narrow.addEventListener('change', notify);
  return () => narrow.removeEventListener('change', notify);
};

export const useCompactLayout = () => useSyncExternalStore(subscribe, () => phone || narrow.matches);

export function MobileHeader({
  title,
  children,
  home = true,
  start,
}: {
  title?: string;
  children?: ReactNode;
  home?: boolean;
  start?: ReactNode; // replaces the logo, e.g. a menu button
}) {
  const logo = start ?? <img src="/logo.webp" alt={APP_NAME} width={1047} height={454} className="h-8 w-auto shrink-0" />;
  return (
    <header className="mobile-app-header shrink-0 border-b bg-white px-3">
      <div className="flex min-h-16 min-w-0 items-center gap-2 py-1.5">
        {home && !start ? (
          <Link to="/" aria-label={`${APP_NAME} home`} className="flex min-h-11 shrink-0 items-center">
            {logo}
          </Link>
        ) : (
          logo
        )}
        {title && <h1 className="min-w-0 flex-1 truncate text-lg font-semibold text-[#2b3440]">{title}</h1>}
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

/** The bank's floating bottom bar: four pages and a raised Create Test button in the middle. */
export function FloatingNav({
  label,
  items,
}: {
  label: string;
  items: { label: string; to: string; icon: (p: { className?: string }) => ReactNode; main?: boolean; end?: boolean }[];
}) {
  return (
    <nav
      aria-label={label}
      className="floating-nav fixed inset-x-3 z-40 mx-auto max-w-md rounded-[28px] border border-black/5 bg-white/90 px-1.5 shadow-[0_12px_40px_-12px_rgba(27,28,32,0.45)] backdrop-blur-xl"
    >
      <ul className="grid items-end" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map(({ label, to, icon: Icon, main, end }) => (
          <li key={label} className="flex min-w-0 justify-center">
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex min-h-16 w-full min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[10.5px] font-semibold text-[#8a93a0] transition-colors',
                  isActive && 'text-primary',
                )
              }
            >
              {main ? (
                <span className="-mt-7 grid size-14 place-items-center rounded-full bg-gradient-to-br from-[#ff5a63] to-[#d22f3a] text-white shadow-lg shadow-primary/40 ring-4 ring-white">
                  <Icon className="size-7" />
                </span>
              ) : (
                <Icon className="size-6" />
              )}
              <span className="truncate">{label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
