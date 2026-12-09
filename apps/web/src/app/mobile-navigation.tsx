import { type LucideIcon, Menu } from 'lucide-react';
import { type ReactNode, useSyncExternalStore } from 'react';
import { Link, NavLink } from 'react-router';
import { APP_NAME } from '@/lib/brand';

// Phones only: the installed desktop app never switches, and a browser only when it is phone-narrow.
const narrow = window.matchMedia('(max-width: 639px)');
const phone = /Android|iPhone|iPod/i.test(navigator.userAgent);
const desktopApp = '__TAURI_INTERNALS__' in window && !phone;
const subscribe = (notify: () => void) => {
  narrow.addEventListener('change', notify);
  return () => narrow.removeEventListener('change', notify);
};

export const useCompactLayout = () => useSyncExternalStore(subscribe, () => phone || (!desktopApp && narrow.matches));

/** The phone top bar, as in UWorld's app: a coloured bar with the menu button, the page title and a few icons. */
export function MobileHeader({ title, children, start }: { title?: string; children?: ReactNode; start?: ReactNode }) {
  return (
    <header className="mobile-app-header shrink-0 bg-primary text-primary-foreground print:hidden">
      <div className="flex min-h-14 min-w-0 items-center gap-1">
        {start ?? (
          <Link to="/" aria-label={`${APP_NAME} home`} className="flex min-h-11 shrink-0 items-center px-1">
            <img src="/logo-dark.webp" alt={APP_NAME} width={1047} height={454} className="h-8 w-auto" />
          </Link>
        )}
        {title && <h1 className="min-w-0 flex-1 truncate pl-2 text-xl font-normal">{title}</h1>}
        <div className="ml-auto flex min-w-0 items-center">{children}</div>
      </div>
    </header>
  );
}

export function MenuButton({ open, onOpen }: { open: boolean; onOpen(): void }) {
  return (
    <button
      type="button"
      aria-label="Open menu"
      aria-expanded={open}
      onClick={onOpen}
      className="grid size-11 shrink-0 place-items-center rounded-full text-primary-foreground active:bg-black/10"
    >
      <Menu className="size-6" />
    </button>
  );
}

/** The bank's floating shortcut bar on phones: a frosted pill, the open page's icon in a soft red capsule. */
export function FloatingNav({
  label,
  items,
}: {
  label: string;
  items: { label: string; to: string; icon: LucideIcon; end?: boolean }[];
}) {
  return (
    <nav
      aria-label={label}
      className="floating-nav fixed inset-x-4 z-40 mx-auto max-w-md rounded-[26px] border border-black/[0.06] bg-white/85 px-1 py-1.5 shadow-[0_12px_32px_-12px_rgba(27,28,32,0.4)] backdrop-blur-xl print:hidden"
    >
      <ul className="flex">
        {items.map(({ label, to, icon: Icon, end }) => (
          <li key={label} className="min-w-0 flex-1">
            <NavLink
              to={to}
              end={end}
              className="group flex min-h-14 flex-col items-center justify-center gap-1 text-[10.5px] font-medium text-[#6b7480] aria-[current=page]:font-semibold aria-[current=page]:text-primary"
            >
              <span className="grid h-8 w-14 place-items-center rounded-full transition-colors group-aria-[current=page]:bg-primary/12">
                <Icon className="size-[22px] stroke-[1.8]" />
              </span>
              <span className="max-w-full truncate px-0.5">{label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
