import { ArrowLeft, ArrowRight, Bookmark, ListOrdered, Menu } from 'lucide-react';
import { useState } from 'react';
import { MobileHeader, MobileNav, MobileNavButton } from '@/app/mobile-navigation';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { EndBlockDialog } from './player-dialogs';
import { usePlayer } from './player-store';
import { useSettings } from './settings-store';
import { clockMs, formatClock } from './test-model';
import type { ChromeProps } from './uworld-chrome';

export function MobilePlayerHeader({ test }: Pick<ChromeProps, 'test'>) {
  const showTimer = useSettings(s => s.showTimer);
  const marked = test.items[test.position]?.marked;
  return (
    <MobileHeader title={`Question ${test.position + 1}/${test.items.length}`} home={false}>
      {showTimer && test.status !== 'completed' && (
        <span className="shrink-0 text-sm tabular-nums" role="timer" aria-label="Test timer">
          {formatClock(clockMs(test))}
        </span>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="size-11 shrink-0"
        aria-label="Mark question"
        aria-pressed={marked}
        onClick={() => usePlayer.getState().toggleMark()}
      >
        <Bookmark className={marked ? 'fill-primary text-primary' : undefined} />
      </Button>
    </MobileHeader>
  );
}

export function MobilePlayerNavigation({
  test,
  features,
  busy,
  onNavigator,
  onSettings,
  onNotes,
  onCalculator,
  onLabs,
  onFlashcard,
  onNotebook,
  onFeedback,
  onSuspend,
  onEnd,
  onExit,
}: ChromeProps) {
  const [menu, setMenu] = useState(false);
  const done = test.status === 'completed';
  const tools = [
    { label: 'Settings', action: onSettings },
    { label: 'Notes', action: onNotes },
    { label: 'Calculator', action: onCalculator },
    ...(features.includes('labValues') ? [{ label: 'Lab values', action: onLabs }] : []),
    ...(features.includes('flashcards') ? [{ label: 'Flashcards', action: onFlashcard }] : []),
    ...(features.includes('notebook') ? [{ label: 'My Notebook', action: onNotebook }] : []),
    ...(onFeedback ? [{ label: 'Feedback', action: onFeedback }] : []),
  ];
  return (
    <>
      <MobileNav label="Test navigation">
        <MobileNavButton
          label="Previous"
          icon={ArrowLeft}
          disabled={test.position === 0 || busy}
          onClick={() => usePlayer.getState().goTo(test.position - 1)}
        />
        <MobileNavButton label="Questions" icon={ListOrdered} onClick={onNavigator} />
        <MobileNavButton label="Menu" icon={Menu} expanded={menu} onClick={() => setMenu(true)} />
        <MobileNavButton
          label="Next"
          icon={ArrowRight}
          disabled={test.position === test.items.length - 1 || busy}
          onClick={() => usePlayer.getState().goTo(test.position + 1)}
        />
      </MobileNav>
      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent side="bottom" className="mobile-app-sheet max-h-[84dvh] gap-3 overflow-y-auto rounded-t-2xl p-4">
          <SheetTitle>Test menu</SheetTitle>
          <SheetDescription className="sr-only">Study tools and test actions</SheetDescription>
          <div className="grid grid-cols-2 gap-2">
            {tools.map(({ label, action }) => (
              <Button
                key={label}
                variant="outline"
                className="min-h-11 min-w-0 whitespace-normal"
                onClick={() => {
                  setMenu(false);
                  action();
                }}
              >
                {label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 border-t pt-3">
            {done ? (
              <Button className="min-h-11" onClick={onExit}>
                Exit review
              </Button>
            ) : (
              <>
                <Button variant="outline" className="min-h-11" onClick={onSuspend} disabled={busy}>
                  Suspend test
                </Button>
                <EndBlockDialog test={test} onEnd={onEnd}>
                  <Button variant="destructive" className="min-h-11" disabled={busy}>
                    End test
                  </Button>
                </EndBlockDialog>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
