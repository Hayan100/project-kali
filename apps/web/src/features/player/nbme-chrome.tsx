import {
  Calculator,
  CircleArrowLeft,
  CircleArrowRight,
  CirclePause,
  CircleX,
  Columns2,
  Flag,
  FlaskConical,
  Library,
  MessageSquare,
  NotebookText,
  Settings,
  SquarePen,
  Zap,
} from 'lucide-react';
import { NavbarActions } from '@/app/navbar-actions';
import { cn } from '@/lib/utils';
import { BarButton } from './bar-button';
import { EndBlockDialog } from './player-dialogs';
import { usePlayer } from './player-store';
import { useSettings } from './settings-store';
import { clockMs } from './test-model';
import type { ChromeProps } from './uworld-chrome';

// NBME look: always-visible status column, item box, labelled tools.
const hms = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return [s / 3600, (s % 3600) / 60, s % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':');
};

export function NbmeTopBar({
  test,
  features,
  onSettings,
  onNotes,
  onLabs,
  onCalculator,
  dark,
  onDarkMode,
}: ChromeProps) {
  const { goTo } = usePlayer.getState();
  return (
    <header className="flex h-[60px] shrink-0 items-center bg-(--bar) px-2 text-white">
      <div className="flex-1">
        <div className="inline-block rounded border border-white/70 px-2 py-0.5 text-sm leading-tight font-semibold">
          <div>
            Item: {test.position + 1} of {test.items.length}
          </div>
          <div>Question Id: {test.items[test.position].qid}</div>
        </div>
      </div>
      <BarButton
        icon={CircleArrowLeft}
        label="Previous"
        text="below"
        onClick={() => goTo(test.position - 1)}
        disabled={test.position === 0}
      />
      <span className="px-3 text-sm">
        {test.position + 1} / {test.items.length}
      </span>
      <BarButton
        icon={CircleArrowRight}
        label="Next"
        text="below"
        onClick={() => goTo(test.position + 1)}
        disabled={test.position === test.items.length - 1}
      />
      <div className="flex flex-1 items-center justify-end">
        <NavbarActions mode="player" dark={dark} onDarkMode={onDarkMode} />
        <BarButton
          icon={FlaskConical}
          label="Lab Values"
          text="below"
          onClick={onLabs}
          hidden={!features.includes('labValues')}
        />
        <BarButton icon={SquarePen} label="Notes" text="below" onClick={onNotes} />
        <BarButton icon={Calculator} label="Calculator" text="below" onClick={onCalculator} />
        <BarButton icon={Settings} label="Settings" text="below" onClick={onSettings} />
      </div>
    </header>
  );
}

export function NbmeBottomBar({
  test,
  features,
  busy,
  onSuspend,
  onEnd,
  onExit,
  onFlashcard,
  onNotebook,
  onFeedback,
}: ChromeProps) {
  const { showTimer, split, set } = useSettings();
  const done = test.status === 'completed';
  return (
    <footer className="flex h-[60px] shrink-0 items-center gap-3 bg-(--bar) px-2 text-white">
      {showTimer && !done && (
        <span className="rounded border border-white/70 px-2 py-1 text-sm font-semibold tabular-nums">
          Block Time {test.timeLimitMs === null ? 'Elapsed' : 'Remaining'}: {hms(clockMs(test))}
        </span>
      )}
      <BarButton icon={Columns2} label="Split Screen Explanations" onClick={() => set({ split: !split })} />
      <div className="ml-auto flex">
        <BarButton icon={Library} label="Medical Library" text="below" disabled />
        <BarButton
          icon={NotebookText}
          label="My Notebook"
          text="below"
          onClick={onNotebook}
          onMouseDown={e => e.preventDefault()}
          hidden={!features.includes('notebook')}
        />
        <BarButton
          icon={Zap}
          label="Flashcards"
          text="below"
          onClick={onFlashcard}
          onMouseDown={e => e.preventDefault()}
          hidden={!features.includes('flashcards')}
        />
        <BarButton icon={MessageSquare} label="Feedback" text="below" onClick={onFeedback} disabled={!onFeedback} />
        {done ? (
          <BarButton icon={CircleX} label="Exit" text="below" onClick={onExit} />
        ) : (
          <>
            <BarButton icon={CirclePause} label="Suspend" text="below" onClick={onSuspend} disabled={busy} />
            <EndBlockDialog test={test} onEnd={onEnd}>
              <BarButton
                icon={CircleX}
                label="Exit"
                text="below"
                disabled={busy}
                className="[&_svg]:fill-[#d9342b] [&_svg]:text-white"
              />
            </EndBlockDialog>
          </>
        )}
      </div>
    </footer>
  );
}

export function NbmeStatusColumn({ test }: Pick<ChromeProps, 'test'>) {
  const goTo = usePlayer(s => s.goTo);
  return (
    <nav
      aria-label="Question status"
      className="w-[110px] shrink-0 overflow-y-auto border-r border-[#9aa] bg-white text-sm text-black"
    >
      <div className="sticky top-0 bg-white px-1 py-1 text-center text-[11px] font-bold whitespace-nowrap">Question Status</div>
      {test.items.map((it, i) => (
        <button
          key={it.qid}
          type="button"
          onClick={() => goTo(i)}
          className={cn(
            'grid w-full grid-cols-[14px_1fr_20px] items-center px-1 py-0.5 text-center',
            i % 2 ? 'bg-[#d3d3d3]' : 'bg-white',
            i === test.position && 'bg-(--bar) text-white',
          )}
        >
          <span>{!it.selected && '•'}</span>
          <span>{i + 1}</span>
          <span>{it.marked && <Flag className="size-3.5 fill-[#d9342b] text-[#d9342b]" />}</span>
        </button>
      ))}
    </nav>
  );
}
