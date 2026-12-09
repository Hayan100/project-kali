import type { BankFeature } from '@app/core';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Calculator,
  ChevronDown,
  CirclePause,
  CircleStop,
  Columns2,
  FlaskConical,
  Library,
  Maximize,
  MessageSquare,
  NotebookText,
  Settings,
  StickyNote,
  Zap,
} from 'lucide-react';
import { NavbarActions } from '@/app/navbar-actions';
import type { TestRecord } from '@/lib/db';
import { BarButton } from './bar-button';
import { EndBlockDialog } from './player-dialogs';
import { usePlayer } from './player-store';
import { useSettings } from './settings-store';
import { clockMs, formatClock } from './test-model';

export interface ChromeProps {
  test: TestRecord;
  features: BankFeature[];
  onSettings(): void;
  onFeedback?(): void; // unset when there's no server to send reports to
  onNavigator(): void;
  onNotes(): void;
  onFlashcard(): void;
  onNotebook(): void;
  onLabs(): void;
  onCalculator(): void;
  busy: boolean;
  onSuspend(): void;
  onEnd(): void;
  onExit(): void;
  dark: boolean;
  onDarkMode(dark: boolean): void;
}

export const toggleFullscreen = () =>
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();

export function UWorldTopBar({
  test,
  features,
  onSettings,
  onNavigator,
  onNotes,
  onFlashcard,
  onNotebook,
  onLabs,
  onCalculator,
  dark,
  onDarkMode,
}: ChromeProps) {
  const { toggleMark } = usePlayer.getState();
  const { showTimer, split, set } = useSettings();
  const item = test.items[test.position];
  return (
    <header className="flex h-[52px] shrink-0 items-center bg-(--bar) px-2">
      <div className="flex flex-1 items-center gap-1">
        <BarButton icon={Bookmark} label="Mark Question" onClick={toggleMark} active={item.marked} />
        <BarButton
          icon={Zap}
          label="Flashcards"
          onClick={onFlashcard}
          onMouseDown={e => e.preventDefault()}
          hidden={!features.includes('flashcards')}
        />
        <BarButton
          icon={NotebookText}
          label="My Notebook"
          onClick={onNotebook}
          onMouseDown={e => e.preventDefault()}
          hidden={!features.includes('notebook')}
        />
        <BarButton icon={StickyNote} label="Notes" onClick={onNotes} />
        <BarButton icon={FlaskConical} label="Lab Values" onClick={onLabs} hidden={!features.includes('labValues')} />
        <BarButton icon={Calculator} label="Calculator" onClick={onCalculator} />
        <BarButton icon={Library} label="Medical Library" disabled />
      </div>
      <button
        type="button"
        onClick={onNavigator}
        className="flex items-center gap-1 px-3 text-lg text-white"
        aria-label="Open navigator"
      >
        {test.position + 1}/{test.items.length} <ChevronDown className="size-5 text-(--bar-icon)" />
      </button>
      <div className="flex flex-1 items-center justify-end gap-1">
        <BarButton icon={Maximize} label="Full Screen" onClick={toggleFullscreen} />
        <NavbarActions mode="player" dark={dark} onDarkMode={onDarkMode} />
        <BarButton icon={Settings} label="Settings" onClick={onSettings} />
        <BarButton icon={Columns2} label="Split Screen Explanations" onClick={() => set({ split: !split })} />
        {showTimer && test.status !== 'completed' && (
          <span className="w-20 text-right text-xl text-white tabular-nums">{formatClock(clockMs(test))}</span>
        )}
      </div>
    </header>
  );
}

export function UWorldBottomBar({ test, busy, onSuspend, onEnd, onExit, onFeedback }: ChromeProps) {
  const { goTo } = usePlayer.getState();
  const done = test.status === 'completed';
  return (
    <footer className="flex h-[52px] shrink-0 items-center bg-(--bar) px-3">
      <div className="flex flex-1 gap-2">
        {done ? (
          <BarButton icon={CircleStop} label="Exit" text="beside" onClick={onExit} />
        ) : (
          <>
            <EndBlockDialog test={test} onEnd={onEnd}>
              <BarButton icon={CircleStop} label="Exit" text="beside" disabled={busy} />
            </EndBlockDialog>
            <BarButton icon={CirclePause} label="Suspend" text="beside" onClick={onSuspend} disabled={busy} />
          </>
        )}
      </div>
      <BarButton icon={MessageSquare} label="Feedback" text="beside" onClick={onFeedback} disabled={!onFeedback} />
      <div className="flex flex-1 justify-end gap-2">
        <BarButton
          icon={ArrowLeft}
          label="Previous"
          text="beside"
          onClick={() => goTo(test.position - 1)}
          disabled={test.position === 0}
        />
        <BarButton
          icon={ArrowRight}
          label="Next"
          text="beside"
          className="flex-row-reverse"
          onClick={() => goTo(test.position + 1)}
          disabled={test.position === test.items.length - 1}
        />
      </div>
    </footer>
  );
}
