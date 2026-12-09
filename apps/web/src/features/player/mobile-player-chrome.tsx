import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Calculator,
  ChevronDown,
  CirclePause,
  CircleStop,
  FlaskConical,
  type LucideIcon,
  MessageSquare,
  NotebookText,
  Settings,
  StickyNote,
  Zap,
} from 'lucide-react';
import type { ComponentProps } from 'react';
import { NavbarActions } from '@/app/navbar-actions';
import { cn } from '@/lib/utils';
import { EndBlockDialog } from './player-dialogs';
import { usePlayer } from './player-store';
import { useSettings } from './settings-store';
import { clockMs, formatClock } from './test-model';
import type { ChromeProps } from './uworld-chrome';

// The phone player, laid out like UWorld's app: icon-only bars in the player colour above and below the question.
type IconProps = ComponentProps<'button'> & { icon: LucideIcon; label: string; active?: boolean };

function Icon({ icon: Glyph, label, active, className, ...props }: IconProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={cn(
        'grid size-11 shrink-0 place-items-center rounded text-(--bar-icon) active:bg-white/10 disabled:opacity-35',
        className,
      )}
    >
      <Glyph className={cn('size-6 stroke-[1.6]', active && 'fill-current')} />
    </button>
  );
}

export function MobilePlayerHeader({
  test,
  features,
  onNavigator,
  onSettings,
  onLabs,
  onFlashcard,
  onNotebook,
  dark,
  onDarkMode,
}: ChromeProps) {
  const showTimer = useSettings(s => s.showTimer);
  const marked = test.items[test.position]?.marked;
  return (
    <header className="flex min-h-14 shrink-0 flex-wrap items-center bg-(--bar) px-1 text-white">
      <div className="flex flex-1 items-center">
        <Icon
          icon={Bookmark}
          label="Mark question"
          aria-pressed={marked}
          active={marked}
          onClick={() => usePlayer.getState().toggleMark()}
        />
        {features.includes('flashcards') && (
          <Icon icon={Zap} label="Flashcards" onMouseDown={e => e.preventDefault()} onClick={onFlashcard} />
        )}
        {features.includes('notebook') && (
          <Icon icon={NotebookText} label="My Notebook" onMouseDown={e => e.preventDefault()} onClick={onNotebook} />
        )}
      </div>
      <button
        type="button"
        onClick={onNavigator}
        aria-label="Open question list"
        className="flex min-h-11 shrink-0 items-center gap-1 px-2 text-base tabular-nums"
      >
        {test.position + 1}/{test.items.length} <ChevronDown className="size-4 text-(--bar-icon)" />
      </button>
      <div className="flex flex-1 items-center justify-end">
        <NavbarActions mode="player" dark={dark} onDarkMode={onDarkMode} />
        <Icon icon={Settings} label="Settings" onClick={onSettings} />
        {features.includes('labValues') && <Icon icon={FlaskConical} label="Lab values" onClick={onLabs} />}
        {showTimer && test.status !== 'completed' && (
          <span role="timer" aria-label="Test timer" className="flex flex-col items-end px-1 leading-none tabular-nums">
            <span className="text-[15px]">{formatClock(clockMs(test))}</span>
            <span className="mt-0.5 text-[10px] text-white/70">{clockMs(test) >= 3_600_000 ? 'hh:mm:ss' : 'mm:ss'}</span>
          </span>
        )}
      </div>
    </header>
  );
}

export function MobilePlayerNavigation({ test, busy, onNotes, onCalculator, onFeedback, onSuspend, onEnd, onExit }: ChromeProps) {
  const { goTo } = usePlayer.getState();
  const done = test.status === 'completed';
  return (
    <nav aria-label="Test navigation" className="flex h-14 shrink-0 items-center justify-between bg-(--bar) px-1">
      {done ? (
        <Icon icon={CircleStop} label="Exit review" onClick={onExit} />
      ) : (
        <EndBlockDialog test={test} onEnd={onEnd}>
          <Icon icon={CircleStop} label="End test" disabled={busy} />
        </EndBlockDialog>
      )}
      {!done && <Icon icon={CirclePause} label="Suspend test" onClick={onSuspend} disabled={busy} />}
      <Icon icon={MessageSquare} label="Feedback" onClick={onFeedback} disabled={!onFeedback} />
      <Icon icon={StickyNote} label="Notes" onClick={onNotes} />
      <Icon icon={Calculator} label="Calculator" onClick={onCalculator} />
      <Icon icon={ArrowLeft} label="Previous" disabled={test.position === 0 || busy} onClick={() => goTo(test.position - 1)} />
      <Icon
        icon={ArrowRight}
        label="Next"
        disabled={test.position === test.items.length - 1 || busy}
        onClick={() => goTo(test.position + 1)}
      />
    </nav>
  );
}
