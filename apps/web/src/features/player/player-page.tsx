import type { Letter } from '@app/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useCompactLayout } from '@/app/mobile-navigation';
import { LoadingScreen } from '@/components/skeleton';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { CardDialog } from '@/features/flashcards/card-dialogs';
import { ClipDialog } from '@/features/notebook/clip-dialog';
import { Calculator } from '@/features/tools/calculator';
import { LabValues } from '@/features/tools/lab-values';
import { remote } from '@/lib/api';
import { useAppTheme } from '@/lib/app-theme';
import { banks } from '@/lib/content';
import { cn } from '@/lib/utils';
import { selectionHtml } from './highlightable';
import { MobilePlayerHeader, MobilePlayerNavigation } from './mobile-player-chrome';
import { NbmeBottomBar, NbmeStatusColumn, NbmeTopBar } from './nbme-chrome';
import { NavigatorDialog } from './player-dialogs';
import { usePlayer } from './player-store';
import { QuestionView } from './question-view';
import { SettingsPanel } from './settings-panel';
import { useSettings } from './settings-store';
import { FeedbackDialog, NoteDialog } from './tool-dialogs';
import { type ChromeProps, UWorldBottomBar, UWorldTopBar } from './uworld-chrome';
import { Watermark } from './watermark';

// Full-screen test player (outside the bank sidebar). Settings switch between the UWorld and NBME looks.
export function PlayerPage() {
  const { bankId = '', testId = '' } = useParams();
  const navigate = useNavigate();
  const compact = useCompactLayout();
  const [state, setState] = useState<'loading' | 'ok' | 'missing' | Error>('loading');
  const [panel, setPanel] = useState<'settings' | 'navigator' | 'notes' | 'feedback' | 'flashcard' | 'notebook' | 'labs' | null>(
    null,
  );
  const [selection, setSelection] = useState('');
  const [calculator, setCalculator] = useState(false);
  const at = useSearchParams()[0].get('q'); // open on this question, e.g. from Search
  const { test, questions, busy, actionError } = usePlayer();
  const [questionError, setQuestionError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const { fontSize, theme, appearance } = useSettings();
  const appDark = useAppTheme(s => s.dark);
  const playerTheme = theme === 'white' && appDark ? 'black' : theme;
  const player = usePlayer.getState();

  useEffect(() => {
    setState('loading');
    let cancelled = false;
    usePlayer
      .getState()
      .open(testId)
      .then(
        r => {
          if (cancelled) return;
          const i = usePlayer.getState().test?.items.findIndex(it => it.qid === at) ?? -1;
          if (i >= 0) usePlayer.getState().goTo(i);
          setState(r);
        },
        error => {
          if (!cancelled) setState(error);
        },
      );
    return () => {
      cancelled = true;
    };
  }, [testId, at]);

  // Clock, plus saving when the tab is hidden or closed, and when leaving the player.
  useEffect(() => {
    const { tick, save } = usePlayer.getState();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') tick(1000);
    }, 1000);
    const persist = () => void save().catch(() => {});
    const onHide = () => document.visibilityState === 'hidden' && persist();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', persist);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', persist);
      persist();
    };
  }, []);

  const questionId = test?.id === testId ? test.items[test.position].qid : undefined;
  const question = questionId ? questions.get(questionId) : undefined;
  const questionScroll = useRef<HTMLElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Each question opens at its start.
  useLayoutEffect(() => {
    questionScroll.current?.scrollTo({ top: 0 });
  }, [questionId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry reruns the same question request.
  useEffect(() => {
    if (state !== 'ok' || !questionId) return;
    let cancelled = false;
    setQuestionError(undefined);
    usePlayer
      .getState()
      .loadCurrent(testId, questionId)
      .catch(error => {
        if (!cancelled) setQuestionError(error instanceof Error ? error.message : 'Could not load this question.');
      });
    return () => {
      cancelled = true;
    };
  }, [testId, questionId, state, retry]);

  useHotkeys(
    'a,b,c,d,e,f,g,h,i,j',
    e => question?.choices[e.key.toUpperCase() as Letter] && player.select(e.key.toUpperCase() as Letter),
    [question],
  );
  useHotkeys('enter', () => player.submit());
  useHotkeys('left', () => test && player.goTo(test.position - 1), [test?.position]);
  useHotkeys('right', () => test && player.goTo(test.position + 1), [test?.position]);
  useHotkeys('m', () => player.toggleMark());

  if (state === 'missing') return <Navigate to={`/bank/${bankId}`} replace />;
  if (state instanceof Error)
    return (
      <div className="grid h-dvh place-items-center p-6 text-center">
        <div>
          <p className="mb-4">{state.message}</p>
          <Link to={`/bank/${bankId}/tests`} className="text-primary hover:underline">
            Back to Previous Tests
          </Link>
        </div>
      </div>
    );
  if (state === 'loading' || !test || test.id !== testId) return <LoadingScreen />;

  const tool = (kind: 'flashcard' | 'notebook') => (html: string) => {
    setSelection(html);
    setPanel(kind);
  };
  const results = () => navigate(`/bank/${bankId}/tests/${testId}`, { replace: true });
  const leave = async (action: 'suspend' | 'end') => {
    if (usePlayer.getState().busy) return;
    try {
      await player[action]();
      if (action === 'end') results();
      else navigate(`/bank/${bankId}/tests`, { replace: true });
    } catch {
      // The player keeps the test open and exposes the save or grading error.
    }
  };
  const item = test.items[test.position];
  const nbme = appearance === 'nbme';
  const chrome: ChromeProps = {
    dark: playerTheme === 'black',
    onDarkMode: () => useSettings.getState().set({ theme: 'white' }),
    test,
    features: banks.find(b => b.id === bankId)?.features ?? [],
    onSettings: () => setPanel('settings'),
    onNavigator: () => setPanel('navigator'),
    onNotes: () => setPanel('notes'),
    onFeedback: remote ? () => setPanel('feedback') : undefined,
    onFlashcard: () => tool('flashcard')(selectionHtml()),
    onNotebook: () => tool('notebook')(selectionHtml()),
    onLabs: () => setPanel('labs'),
    onCalculator: () => setCalculator(v => !v),
    busy,
    onSuspend: () => void leave('suspend'),
    onEnd: () => void leave('end'),
    onExit: results,
  };

  return (
    <div
      data-compact-player={compact || undefined}
      className={cn('player flex h-dvh flex-col bg-background text-foreground', `theme-${playerTheme}`, nbme && 'player-nbme')}
    >
      {compact ? <MobilePlayerHeader {...chrome} /> : nbme ? <NbmeTopBar {...chrome} /> : <UWorldTopBar {...chrome} />}
      {actionError && (
        <p role="alert" className="border-b px-4 py-2 text-destructive">
          {actionError}
        </p>
      )}
      <div className="relative flex min-h-0 flex-1">
        <Watermark />
        {nbme && !compact && <NbmeStatusColumn test={test} />}
        <main
          ref={questionScroll}
          className="player-content min-w-0 flex-1 overflow-y-auto overflow-x-clip leading-[1.6]"
          style={{ fontSize }}
        >
          {question ? (
            <QuestionView
              key={item.qid}
              item={item}
              question={question}
              compact={compact}
              review={test.status === 'completed'}
              onClip={{
                ...(chrome.features.includes('flashcards') && { flashcard: tool('flashcard') }),
                ...(chrome.features.includes('notebook') && { notebook: tool('notebook') }),
              }}
            />
          ) : (
            <div className="p-10 text-muted-foreground">
              <p role={questionError ? 'alert' : 'status'}>{questionError ?? 'Loading question…'}</p>
              {questionError && (
                <button type="button" className="mt-3 text-primary underline" onClick={() => setRetry(i => i + 1)}>
                  Retry
                </button>
              )}
            </div>
          )}
        </main>
      </div>
      {compact ? <MobilePlayerNavigation {...chrome} /> : nbme ? <NbmeBottomBar {...chrome} /> : <UWorldBottomBar {...chrome} />}
      <SettingsPanel compact={compact} open={panel === 'settings'} onOpenChange={o => setPanel(o ? 'settings' : null)} />
      <NavigatorDialog test={test} open={panel === 'navigator'} onOpenChange={o => setPanel(o ? 'navigator' : null)} />
      <NoteDialog bankId={bankId} qid={item.qid} open={panel === 'notes'} onOpenChange={o => setPanel(o ? 'notes' : null)} />
      {question && (
        <FeedbackDialog
          bankId={bankId}
          qid={item.qid}
          version={question.version}
          open={panel === 'feedback'}
          onOpenChange={o => setPanel(o ? 'feedback' : null)}
        />
      )}
      <CardDialog
        bankId={bankId}
        start={{ front: selection, qid: item.qid }}
        open={panel === 'flashcard'}
        onOpenChange={o => setPanel(o ? 'flashcard' : null)}
      />
      <Sheet open={panel === 'labs'} onOpenChange={o => setPanel(o ? 'labs' : null)}>
        <SheetContent className="w-full max-w-[560px] gap-0 bg-white p-4 font-sans sm:max-w-[560px]">
          <SheetHeader className="p-0 pb-2">
            <SheetTitle>Lab Values</SheetTitle>
          </SheetHeader>
          <LabValues className="h-full" />
        </SheetContent>
      </Sheet>
      {calculator && <Calculator onClose={() => setCalculator(false)} />}
      <ClipDialog
        bankId={bankId}
        qid={item.qid}
        html={selection}
        open={panel === 'notebook'}
        onOpenChange={o => setPanel(o ? 'notebook' : null)}
      />
    </div>
  );
}
