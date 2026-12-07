import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type Props = ComponentProps<'button'> & { icon: LucideIcon; label: string; text?: 'below' | 'beside' | 'none'; active?: boolean };

// One toolbar button for both looks. Disabled ones are tools that arrive in later phases.
// Extra props pass through so it can be a dialog trigger.
export function BarButton({ icon: Icon, label, text = 'none', active, className, disabled, ...props }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      title={disabled ? `${label} (coming soon)` : label}
      disabled={disabled}
      {...props}
      className={cn(
        'flex items-center justify-center gap-1.5 rounded px-2 py-1 text-white hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent',
        text === 'below' && 'flex-col gap-0.5 text-[11px]',
        className,
      )}
    >
      <Icon className={cn(text === 'below' ? 'size-6' : 'size-7', 'stroke-[1.5] text-(--bar-icon)', active && 'fill-current')} />
      {text !== 'none' && <span className={cn(text === 'beside' && 'text-lg')}>{label}</span>}
    </button>
  );
}
