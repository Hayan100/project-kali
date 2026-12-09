import type { Letter, Question } from '@app/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlignLeft, Check, Clock, Flag, Headphones, Loader2, Play, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { type ExhibitItem, useImageExhibit } from '@/components/exhibit';
import { openQuestionMedia } from '@/lib/content';
import { reportCrash } from '@/lib/crash';
import { db, type TestItem } from '@/lib/db';
import { safeHtml } from '@/lib/html';
import { useAnswerStats } from '@/lib/stats';
import { cn } from '@/lib/utils';
import { type Clips, Highlightable } from './highlightable';
import { usePlayer } from './player-store';
import { useSettings } from './settings-store';
import { MEDIA_REF, stemMedia } from './stem-media';

const escapeText = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Explanation, "(Choice X)" notes and the objective as one HTML string. */
const explanationHtml = (q: Question, letters: Letter[]) =>
  q.explanation_html +
  letters.map(l => (q.choice_explanations?.[l] ? `<p><b>(Choice ${l})</b> ${q.choice_explanations[l]}</p>` : '')).join('') +
  (q.objective ? `<p><b>Educational objective:</b><br>${escapeText(q.objective)}</p>` : '');

const spent = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')} min, ${String(s % 60).padStart(2, '0')} secs`;
};

export function QuestionView({
  item,
  question,
  review,
  compact,
  onClip,
}: {
  item: TestItem;
  question: Question;
  review: boolean;
  compact?: boolean;
  onClip?: Clips;
}) {
  const { select, submit, toggleStrike, toggleMark, setHighlights, mode, bankId } = usePlayer(
    useShallow(s => ({
      select: s.select,
      submit: s.submit,
      toggleStrike: s.toggleStrike,
      toggleMark: s.toggleMark,
      setHighlights: s.setHighlights,
      mode: s.test?.mode,
      bankId: s.test?.bankId ?? '',
    })),
  );
  const { split, appearance, elimination, hidePercent } = useSettings();
  const choiceId = useId();
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bankId).toArray(), [bankId]);
  const nbme = appearance === 'nbme';
  const reveal = review || item.submitted;
  const statsOf = useAnswerStats(bankId, tests);
  const stats = reveal && !hidePercent ? statsOf(item.qid) : undefined;
  const showStats = !!stats?.total;
  const sourceStats = reveal && !hidePercent ? question.source_stats : undefined;
  const letters = Object.keys(question.choices) as Letter[];
  const onHighlights = (where: 'stem' | 'explanation') => (list: Parameters<typeof setHighlights>[2]) =>
    setHighlights(item.qid, where, list);
  const strike = (l: Letter) => elimination && !reveal && toggleStrike(l);
  const { onClick: openImage, open: openExhibit, exhibit } = useImageExhibit(onClip);

  const questionPane = (
    // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: a click on a picture opens it large
    <section
      className="space-y-5 [&_img]:cursor-zoom-in [&_u]:cursor-pointer"
      onClick={e => {
        openImage(e);
        openMediaRef(e);
      }}
    >
      {nbme && !compact && (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-[0.95em]">
          <input type="checkbox" checked={item.marked} onChange={toggleMark} className="size-4" />
          <Flag className={cn('size-4', item.marked && 'fill-[#d9342b] text-[#d9342b]')} /> Mark Question
        </label>
      )}
      <Highlightable
        onClip={onClip}
        key={`${item.qid}-stem`}
        html={question.stem_html}
        images={question.images}
        where="stem"
        saved={item.highlights}
        onChange={onHighlights('stem')}
      />
      <Figures question={question} where="question" onOpen={openExhibit} />
      {!reveal && mode === 'tutor' && question.hint_html && (
        <details className="w-fit max-w-full rounded border p-3">
          <summary className="cursor-pointer">Hint</summary>
          <div
            className="prose-q mt-2"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by safeHtml
            dangerouslySetInnerHTML={safeHtml(question.hint_html, question.images)}
          />
        </details>
      )}

      <ul className={cn('w-fit max-w-full', nbme ? 'border-2 border-[#5f86b8] bg-card/60 py-2 pr-3 pl-9' : 'pl-6')}>
        {letters.map(l => {
          const struck = item.struck.includes(l);
          const isAnswer = reveal && l === question.correct;
          const isWrong = reveal && l === item.selected && l !== question.correct;
          return (
            <li key={l} className="group relative flex items-center gap-2 py-1.5">
              {/* result marks sit just left of the radio (inside the NBME box), as in the reference */}
              <span className="absolute -left-6 w-5">
                {isAnswer && <Check className="size-5 text-success" />}
                {isWrong && <X className="size-5 text-destructive" />}
              </span>
              <div className="relative flex min-w-0 items-start gap-3 text-left">
                <button
                  type="button"
                  disabled={reveal}
                  aria-labelledby={`${choiceId}-${l}`}
                  aria-pressed={item.selected === l}
                  onClick={() => select(l)}
                  onContextMenu={e => {
                    e.preventDefault();
                    strike(l);
                  }}
                  className="absolute inset-0 min-w-full rounded disabled:cursor-default"
                />
                <span
                  className={cn(
                    'mt-0.5 grid size-[1.2em] shrink-0 place-items-center rounded-full border-2 border-[#555] bg-white',
                    item.selected === l && 'border-primary',
                  )}
                >
                  {item.selected === l && <span className="size-[0.6em] rounded-full bg-primary" />}
                </span>
                <div
                  id={`${choiceId}-${l}`}
                  className={cn('flex min-w-0 items-start gap-1', struck && 'text-muted-foreground line-through')}
                >
                  <span className="shrink-0 whitespace-nowrap">{l}.</span>
                  <div
                    className="prose-q choice-content min-w-0"
                    // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by safeHtml
                    dangerouslySetInnerHTML={safeHtml(question.choices[l] ?? '', question.images)}
                  />
                  {showStats && <span className="shrink-0 whitespace-nowrap">({stats.choice(l)}%)</span>}
                  {sourceStats?.choices?.[l] !== undefined && (
                    <span className="shrink-0 whitespace-nowrap">({sourceStats.choices[l]}% source)</span>
                  )}
                </div>
              </div>
              {elimination &&
                !reveal &&
                (nbme ? (
                  <button
                    type="button"
                    aria-label={`Strike out ${l}`}
                    aria-pressed={struck}
                    onClick={() => toggleStrike(l)}
                    className="ml-auto pl-6 text-xs text-muted-foreground line-through"
                  >
                    ab
                  </button>
                ) : (
                  // UWorld look: a small × appears on hover (or keyboard focus); click strikes the option through.
                  <button
                    type="button"
                    aria-label={`${struck ? 'Restore' : 'Strike out'} ${l}`}
                    aria-pressed={struck}
                    onClick={() => toggleStrike(l)}
                    className={cn(
                      'grid size-6 place-items-center rounded text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-muted focus-visible:opacity-100',
                      struck && 'opacity-100',
                    )}
                  >
                    <X className="size-3.5" />
                  </button>
                ))}
            </li>
          );
        })}
      </ul>

      {!reveal && mode === 'tutor' && (
        <button
          type="button"
          onClick={submit}
          disabled={!item.selected}
          className="h-[34px] w-[85px] rounded-full bg-[#2f4050] text-sm text-white disabled:opacity-60"
        >
          Submit
        </button>
      )}
      {reveal && (
        <Result
          item={item}
          correct={question.correct}
          answeredCorrectly={showStats ? stats.correct : undefined}
          sourceCorrect={sourceStats?.correct}
        />
      )}
    </section>
  );

  if (!reveal)
    return (
      <div className="p-[2.5em_2.5em]">
        {questionPane}
        {exhibit}
      </div>
    );

  const explanationPane = (
    // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: a click on a picture opens it large
    <section
      className="space-y-4 [&_img]:cursor-zoom-in"
      onClick={e => {
        const link = e.target instanceof Element ? e.target.closest<HTMLElement>('span[data-exhibit]') : null;
        const figure = link && e.currentTarget.querySelector<HTMLElement>(`figure[data-exhibit="${link.dataset.exhibit}"]`);
        if (!figure) return openImage(e);
        // the linked figure is kept hidden in the list; its image or play button does the opening
        (figure.querySelector('img, button') as HTMLElement | null)?.click();
      }}
    >
      <div className="border-b">
        <span className="inline-block rounded-t border border-b-0 bg-card px-4 py-2 text-[0.9em]">Explanation</span>
      </div>
      {/* one highlightable block, so choice notes and the objective can be highlighted too */}
      <Highlightable
        onClip={onClip}
        key={`${item.qid}-explanation`}
        html={explanationHtml(question, letters)}
        images={question.images}
        where="explanation"
        saved={item.highlights}
        onChange={onHighlights('explanation')}
      />
      <Figures question={question} where="explanation" onOpen={openExhibit} />
      <dl className={cn('grid gap-4 border-t pt-4', compact ? 'grid-cols-1' : 'grid-cols-3')}>
        <Meta label="Subject" value={question.subjects?.join(', ') ?? question.subject} />
        <Meta label="System" value={question.system} />
        <Meta label="Topic" value={question.topic ?? '-'} />
      </dl>
    </section>
  );

  return split && !compact ? (
    <div className="grid h-full grid-cols-2">
      <div className="overflow-y-auto p-[2.5em_2em_2.5em_2.5em]">{questionPane}</div>
      <div className="overflow-y-auto border-l p-[2em_2.5em]">{explanationPane}</div>
      {exhibit}
    </div>
  ) : (
    <div className={cn('space-y-8', compact ? 'p-4' : 'p-[2.5em]')}>
      {questionPane}
      {explanationPane}
      {exhibit}
    </div>
  );
}

function Result({
  item,
  correct,
  answeredCorrectly,
  sourceCorrect,
}: {
  item: TestItem;
  correct: Letter;
  answeredCorrectly?: number;
  sourceCorrect?: number;
}) {
  const label = item.correct === null ? 'Omitted' : item.correct ? 'Correct' : 'Incorrect';
  return (
    <div
      className={cn(
        'flex max-w-xl flex-wrap items-center gap-x-10 gap-y-3 rounded border border-l-4 bg-card px-3 py-3 shadow-sm',
        item.correct ? 'border-l-success' : 'border-l-destructive',
      )}
    >
      <div className="leading-tight">
        <div className={cn('text-[1.05em]', item.correct ? 'text-success' : 'text-destructive')}>{label}</div>
        <div className="text-[0.75em] text-muted-foreground">Correct answer</div>
        <div className="text-[0.9em]">{correct}</div>
      </div>
      {(
        [
          ['Answered correctly', answeredCorrectly],
          ['Answered correctly (source)', sourceCorrect],
        ] as const
      ).map(([label, percent]) =>
        percent === undefined ? null : (
          <div key={label} className="flex items-center gap-2 leading-tight">
            <AlignLeft className="size-7 stroke-1 text-muted-foreground" />
            <div>
              <div className="text-[0.9em]">{percent}%</div>
              <div className="text-[0.75em] text-muted-foreground">{label}</div>
            </div>
          </div>
        ),
      )}
      <div className="flex items-center gap-2 leading-tight">
        <Clock className="size-7 stroke-1 text-muted-foreground" />
        <div>
          <div className="text-[0.9em]">{spent(item.timeMs)}</div>
          <div className="text-[0.75em] text-muted-foreground">Time Spent</div>
        </div>
      </div>
    </div>
  );
}

const Meta = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dd className="font-semibold">{value}</dd>
    <dt className="text-[0.85em] text-muted-foreground">{label}</dt>
  </div>
);

/** Question or explanation images with their label and credit. `file` is already a URL (decrypted blob or dev file). */
function Figures({
  question,
  where,
  onOpen,
}: {
  question: Question;
  where: 'question' | 'explanation';
  onOpen(item: ExhibitItem): void;
}) {
  const linked = where === 'explanation' ? exhibitLinks(question) : new Set<number>();
  return (question.images ?? [])
    .map((img, index) => ({ img, index }))
    .filter(({ img }) => !img.inlineId && (where === 'question') === inQuestion(question, img))
    .map(({ img, index }) => (
      <figure
        key={`${question.id}-${img.file}-${img.label}`}
        className="w-fit max-w-full"
        hidden={linked.has(index)}
        data-exhibit={index}
        data-media={stemMedia(question).get(img)}
      >
        {img.mediaType ? (
          <MediaExhibit question={question} image={img} onOpen={onOpen} />
        ) : (
          <img
            src={img.file}
            alt={img.label}
            data-credit={img.credit}
            className="max-h-[60vh] max-w-full rounded border bg-white"
            draggable={false}
          />
        )}
        <figcaption className="mt-1 text-[0.8em] text-muted-foreground">
          {!img.mediaType && <>{img.label} · </>}
          <span className="opacity-70">{img.credit}</span>
        </figcaption>
      </figure>
    ));
}

type Image = NonNullable<Question['images']>[number];

/** Images the explanation opens from a phrase (UWorld's linked words), so they are not listed again below it. */
const exhibitLinks = (question: Question) =>
  new Set([...question.explanation_html.matchAll(/data-exhibit="(\d+)"/g)].map(m => Number(m[1])));

const inQuestion = (question: Question, img: Image) => img.where === 'question' || stemMedia(question).has(img);

/** A click on the stem's "Media N" text opens the Nth audio or video shown under the question. */
function openMediaRef(e: React.MouseEvent<HTMLElement>) {
  const ref = e.target instanceof HTMLElement && MEDIA_REF.exec(e.target.textContent?.trim() ?? '');
  if (!ref || e.target === e.currentTarget) return;
  const figure = e.currentTarget.querySelector<HTMLElement>(`figure[data-media="${Number(ref[1])}"]`);
  if (!figure) return;
  figure.scrollIntoView({ block: 'nearest' });
  const open = figure.querySelector('button');
  if (open) open.click();
  else void figure.querySelector<HTMLMediaElement>('audio, video')?.play();
}

/** Audio or video as a compact card: decrypted on the first click, then played in the exhibit window. */
function MediaExhibit({ question, image, onOpen }: { question: Question; image: Image; onOpen(item: ExhibitItem): void }) {
  const [attempt, setAttempt] = useState(0);
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<string>();
  const show = (src: string) =>
    onOpen({
      title: image.label,
      credit: image.credit,
      kind: image.mediaType,
      media: <MediaPlayer image={image} src={src} autoPlay onError={setError} />,
    });

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per load; show is new each render
  useEffect(() => {
    if (!attempt) return;
    let cancelled = false;
    let close: (() => void) | undefined;
    openQuestionMedia(question, image.file).then(
      exhibit => {
        if (cancelled) exhibit.close();
        else {
          close = exhibit.close;
          setUrl(exhibit.url);
          show(exhibit.url);
        }
      },
      (reason: Error) => {
        if (!cancelled) setError(reason.message);
      },
    );
    return () => {
      cancelled = true;
      close?.();
    };
  }, [attempt, image.file, question]);

  const loading = attempt > 0 && !url && !error;
  const Icon = image.mediaType === 'audio' ? Headphones : Play;
  return (
    <>
      <button
        type="button"
        disabled={loading}
        onClick={() => {
          setError(undefined);
          if (url) show(url);
          else setAttempt(value => value + 1);
        }}
        className="group flex w-72 max-w-full items-center gap-3 rounded-lg border bg-card p-2.5 pr-4 text-left shadow-sm transition hover:border-primary/60 hover:shadow disabled:opacity-70"
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-white">
          {loading ? <Loader2 className="size-5 animate-spin" /> : <Icon className="size-5" />}
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate font-medium">{image.label}</span>
          <span className="text-[0.8em] text-muted-foreground">
            {loading ? 'Loading…' : `${image.mediaType === 'audio' ? 'Audio' : 'Video'} · ${url ? 'Play again' : 'Play'}`}
          </span>
        </span>
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

/** Reports a file this device can't play, so it shows up in Admin → Crashes with the device it failed on. */
function MediaPlayer({
  image,
  src,
  autoPlay,
  onError,
}: {
  image: Image;
  src: string;
  autoPlay: boolean;
  onError(message: string): void;
}) {
  const failed = (e: React.SyntheticEvent<HTMLMediaElement>) => {
    const code = e.currentTarget.error?.code;
    onError(`This ${image.mediaType} can't play on this device${code === 4 ? ' (format not supported)' : ''}.`);
    reportCrash(new Error(`Media ${image.mediaType} failed (code ${code}): ${image.file}`));
  };
  return image.mediaType === 'audio' ? (
    // biome-ignore lint/a11y/useMediaCaption: the source exhibit has no caption track
    <audio src={src} aria-label={image.label} controls autoPlay={autoPlay} preload="metadata" onError={failed} />
  ) : (
    // biome-ignore lint/a11y/useMediaCaption: the source exhibit has no caption track
    <video src={src} aria-label={image.label} controls playsInline autoPlay={autoPlay} preload="metadata" onError={failed} />
  );
}
