import { create } from 'zustand';

export const appThemes = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
] as const;
export type AppTheme = (typeof appThemes)[number][0];

const KEY = 'app-appearance';
const system = () => window.matchMedia('(prefers-color-scheme: dark)');
const prefersDark = (theme: AppTheme) => theme === 'dark' || (theme === 'system' && system().matches);

function apply(theme: AppTheme) {
  const dark = prefersDark(theme);
  document.documentElement.dataset.appTheme = dark ? 'dark' : 'light';
  return dark;
}

export const useAppTheme = create<{
  theme: AppTheme;
  dark: boolean;
  setTheme(theme: AppTheme): void;
}>(set => ({
  theme: 'system',
  dark: false,
  setTheme(theme) {
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      // The selection still works for this session when storage is unavailable.
    }
    set({ theme, dark: apply(theme) });
  },
}));

export function initAppTheme() {
  let theme: AppTheme = 'system';
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') theme = saved;
  } catch {
    // Follow the system theme without storage.
  }
  useAppTheme.setState({ theme, dark: apply(theme) });
  system().addEventListener('change', () => {
    const current = useAppTheme.getState().theme;
    if (current === 'system') useAppTheme.setState({ dark: apply(current) });
  });
}
