import { Minus, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { ThemeSelect } from '@/components/theme-select';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { type Appearance, FONT_MAX, FONT_MIN, type PlayerTheme, useSettings } from './settings-store';

const THEMES: { id: PlayerTheme; swatch: string }[] = [
  { id: 'white', swatch: '#ffffff' },
  { id: 'gray', swatch: '#d9dadc' },
  { id: 'black', swatch: '#000000' },
  { id: 'sepia', swatch: '#f6e7cc' },
];

const LOOKS: { id: Appearance; label: string; tile: string }[] = [
  { id: 'nbme', label: 'NBME', tile: 'bg-[#33519c]' },
  { id: 'uworld', label: 'UWorld', tile: 'bg-primary' },
];

// Right-hand settings panel, shared by both looks.
export function SettingsPanel({
  open,
  onOpenChange,
  compact,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  compact?: boolean;
}) {
  const s = useSettings();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-80 max-w-full gap-0 overflow-y-auto bg-[#f2f3f5] p-0 font-sans sm:max-w-80">
        <SheetHeader className="bg-white py-4">
          <SheetTitle className="text-center">Settings</SheetTitle>
        </SheetHeader>

        <Section title="Appearance">
          <div className="grid grid-cols-2 gap-2 py-3">
            {LOOKS.map(l => (
              <button
                key={l.id}
                type="button"
                onClick={() => s.set({ appearance: l.id })}
                className="flex flex-col items-center gap-2 text-sm"
              >
                <span className={cn('size-12 rounded-md', l.tile)} />
                {l.label}
                <span className={cn('grid size-4 place-items-center rounded-full border-2 border-[#2f4050]')}>
                  {s.appearance === l.id && <span className="size-2 rounded-full bg-primary" />}
                </span>
              </button>
            ))}
          </div>
          <Row label="Font Size">
            <button
              type="button"
              aria-label="Smaller text"
              disabled={s.fontSize <= FONT_MIN}
              onClick={() => s.set({ fontSize: s.fontSize - 1 })}
            >
              <Minus className="size-4" />
            </button>
            <span className="text-base">Aa</span>
            <button
              type="button"
              aria-label="Larger text"
              disabled={s.fontSize >= FONT_MAX}
              onClick={() => s.set({ fontSize: s.fontSize + 1 })}
            >
              <Plus className="size-4" />
            </button>
          </Row>
          <Row label="App appearance">
            <ThemeSelect />
          </Row>
          <Row label="Question theme">
            {THEMES.map(t => (
              <button
                key={t.id}
                type="button"
                aria-label={t.id === 'white' ? 'Match app appearance' : `${t.id} theme`}
                title={t.id === 'white' ? 'Match app appearance' : t.id}
                aria-pressed={s.theme === t.id}
                onClick={() => s.set({ theme: t.id })}
                className={cn('size-6 rounded-full border', s.theme === t.id && 'ring-2 ring-primary ring-offset-1')}
                style={{ background: t.swatch }}
              />
            ))}
          </Row>
          <Toggle label="Show Timer" checked={s.showTimer} onChange={v => s.set({ showTimer: v })} />
          {!compact && <Toggle label="Split Screen Explanations" checked={s.split} onChange={v => s.set({ split: v })} />}
        </Section>

        <Section title="Features">
          <Toggle label="Multicolor Highlighting" checked={s.multicolor} onChange={v => s.set({ multicolor: v })} />
          <Toggle label="Answer Elimination" checked={s.elimination} onChange={v => s.set({ elimination: v })} />
          <Toggle label="Hide % Answered Correctly" checked={s.hidePercent} onChange={v => s.set({ hidePercent: v })} />
        </Section>
      </SheetContent>
    </Sheet>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="px-3 pt-4">
    <h3 className="mb-1 px-1 text-xs font-semibold text-muted-foreground">{title}</h3>
    <div className="divide-y rounded-md bg-white px-3 text-sm">{children}</div>
  </section>
);

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center justify-between py-2.5">
    {label}
    <span className="flex items-center gap-3">{children}</span>
  </div>
);

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
  const id = `setting-${label.replaceAll(' ', '-').toLowerCase()}`;
  return (
    <div className="flex items-center justify-between py-2.5">
      <label htmlFor={id}>{label}</label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
