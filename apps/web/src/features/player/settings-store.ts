import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Appearance = 'uworld' | 'nbme';
export type PlayerTheme = 'white' | 'gray' | 'black' | 'sepia';

const DEFAULTS = {
  appearance: 'uworld' as Appearance,
  fontSize: 15,
  theme: 'white' as PlayerTheme,
  showTimer: true,
  split: true, // explanation beside the question instead of below it
  multicolor: true, // off = one click highlights in yellow
  elimination: true, // strike out choices
  hidePercent: false, // hide how often each choice is picked
};
type SettingsValues = typeof DEFAULTS;

export const FONT_MIN = 12;
export const FONT_MAX = 24;

export const useSettings = create<SettingsValues & { set(patch: Partial<SettingsValues>): void }>()(
  persist(set => ({ ...DEFAULTS, set: patch => set(patch) }), {
    name: 'player-settings',
    version: 1,
    migrate: () => DEFAULTS, // Phase 1 settings had other theme names; start fresh
  }),
);
