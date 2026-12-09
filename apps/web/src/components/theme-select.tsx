import { type AppTheme, appThemes, useAppTheme } from '@/lib/app-theme';

export function ThemeSelect({ className }: { className?: string }) {
  const { theme, setTheme } = useAppTheme();
  return (
    <select
      aria-label="App appearance"
      className={className ?? 'rounded-md border bg-card px-3 py-2 text-sm'}
      value={theme}
      onChange={event => setTheme(event.target.value as AppTheme)}
    >
      {appThemes.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
}
