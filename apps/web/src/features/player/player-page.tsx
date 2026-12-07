import type { Letter } from '@usmle/core';
import { useEffect, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { CardDialog } from '@/features/flashcards/card-dialogs';
import { ClipDialog } from '@/features/notebook/clip-dialog';
import { Calculator } from '@/features/tools/calculator';
import { LabValues } from '@/features/tools/lab-values';
import { remote } from '@/lib/api';
import { banks } from '@/lib/content';
import { cn } from '@/lib/utils';
import { selectionHtml } from './highlightable';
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
  const [state, setState] = useState<'loading' | 'ok' | 'missing' | Error>('loading');
  const [panel, setPanel] = useState<'settings' | 'navigator' | 'notes' | 'feedback' | 'flashcard' | 'notebook' | 'labs' | null>(
    null,
  );
  const [selection, setSelection] = useState('');
  const [calculator, setCalculator] = useState(false);
  const at = useSearchParams()[0].get('q'); // open on this question, e.g. from Search
  const { test, questions } = usePlayer();
  const { fontSize, theme, appearance } = useSettings();
  const player = usePlayer.getState();

  useEffect(() => {
    setState('loading');
    usePlayer
      .getState()
      .open(testId)
      .then(r => {
        const i = usePlayer.getState().test?.items.findIndex(it => it.qid === at) ?? -1;
        if (i >= 0) usePlayer.getState().goTo(i);
        setState(r);
      }, setState);
  }, [testId, at]);

  // Clock, plus saving when the tab is hidden or closed, and when leaving the player.
  useEffect(() => {
    const { tick, save } = usePlayer.getState();
    const timer = setInterval(() => tick(1000), 1000);
    const onHide = () => document.visibilityState === 'hidden' && save();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
      save();
    };
  }, []);

  const question = test && questions.get(test.items[test.position].qid);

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
  if (state === 'loading' || !test || test.id !== testId) return null;

  const tool = (kind: 'flashcard' | 'notebook') => (html: string) => {
    setSelection(html);
    setPanel(kind);
  };
  const results = () => navigate(`/bank/${bankId}/tests/${testId}`);
  const item = test.items[test.position];
  const nbme = appearance === 'nbme';
  const chrome: ChromeProps = {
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
    onSuspend: () => player.suspend().then(() => navigate(`/bank/${bankId}/tests`)),
    onEnd: () => player.end().then(results),
    onExit: results,
  };

  return (
    <div className={cn('player flex h-dvh flex-col bg-background text-foreground', `theme-${theme}`, nbme && 'player-nbme')}>
      {nbme ? <NbmeTopBar {...chrome} /> : <UWorldTopBar {...chrome} />}
      <div className="relative flex min-h-0 flex-1">
        <Watermark />
        {nbme && <NbmeStatusColumn test={test} />}
        <main className="player-content min-w-0 flex-1 overflow-y-auto leading-[1.6]" style={{ fontSize }}>
          {question ? (
            <QuestionView
              key={item.qid}
              item={item}
              question={question}
              review={test.status === 'completed'}
              onClip={{
                ...(chrome.features.includes('flashcards') && { flashcard: tool('flashcard') }),
                ...(chrome.features.includes('notebook') && { notebook: tool('notebook') }),
              }}
            />
          ) : (
            <p className="p-10 text-muted-foreground">This question is no longer available in the bank.</p>
          )}
        </main>
      </div>
      {nbme ? <NbmeBottomBar {...chrome} /> : <UWorldBottomBar {...chrome} />}
      <SettingsPanel open={panel === 'settings'} onOpenChange={o => setPanel(o ? 'settings' : null)} />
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
        <SheetContent className="w-[560px] gap-0 bg-white p-4 font-sans sm:max-w-[560px]">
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
