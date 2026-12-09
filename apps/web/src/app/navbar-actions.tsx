import { HeartHandshake, Moon, Sun } from 'lucide-react';
import { Link } from 'react-router';
import { useAppTheme } from '@/lib/app-theme';
import { cn } from '@/lib/utils';

export function NavbarActions({
  mode = 'button',
  onDarkMode,
  dark: darkOverride,
}: {
  mode?: 'button' | 'switch' | 'player';
  onDarkMode?(dark: boolean): void;
  dark?: boolean;
}) {
  const { dark: appDark, setTheme } = useAppTheme();
  const dark = darkOverride ?? appDark;
  const switchTheme = () => {
    setTheme(dark ? 'light' : 'dark');
    onDarkMode?.(!dark);
  };
  const toggleLabel = dark ? 'Switch to light mode' : 'Switch to dark mode';
  const actionClass = cn(
    'inline-flex size-9 shrink-0 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50',
    mode === 'player'
      ? 'text-white hover:bg-white/15'
      : 'text-foreground hover:bg-muted [.mobile-app-header_&]:text-inherit [.mobile-app-header_&]:hover:bg-black/10',
  );
  return (
    <div className="flex shrink-0 items-center gap-1">
      {mode === 'switch' ? (
        <button
          type="button"
          role="switch"
          aria-label="Dark mode"
          aria-checked={dark}
          title={toggleLabel}
          className={cn(actionClass, 'w-auto px-1')}
          onClick={switchTheme}
        >
          <span className="flex items-center gap-1 rounded-full border border-current/20 bg-background px-1 py-0.5 text-foreground">
            <Sun className={cn('size-5 rounded-full p-0.5', !dark && 'bg-accent text-accent-foreground')} aria-hidden="true" />
            <Moon className={cn('size-5 rounded-full p-0.5', dark && 'bg-accent text-accent-foreground')} aria-hidden="true" />
          </span>
        </button>
      ) : (
        <button type="button" aria-label={toggleLabel} title={toggleLabel} className={actionClass} onClick={switchTheme}>
          {dark ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
        </button>
      )}
      {mode !== 'player' && (
        <Link
          to="/support-education"
          className={cn(actionClass, 'gap-1.5 sm:w-auto sm:px-3')}
          aria-label="Donate"
          title="Donate"
        >
          <HeartHandshake className="size-4 shrink-0" aria-hidden="true" />
          <span className="hidden text-sm font-semibold sm:inline">Donate</span>
        </Link>
      )}
    </div>
  );
}
