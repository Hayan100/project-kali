import type { Card, Review } from './db';

// Spaced repetition like UWorld's flashcards (Anki-style): new cards go through short learning steps (1 and 10 minutes),
// then graduate to reviews whose gaps grow by the card's ease. Three answers: Again, Good, Easy.

export type Grade = 'again' | 'good' | 'easy';
export const GRADES: Grade[] = ['again', 'good', 'easy'];
const MIN = 60_000;
const DAY = 86_400_000;
const STEPS = [MIN, 10 * MIN];
const GRADUATE_DAYS = 1;
const EASY_DAYS = 4;

export type CardState = 'new' | 'learning' | 'review';
export const stateOf = (c: Card): CardState => (!c.due ? 'new' : c.step !== undefined ? 'learning' : 'review');

export function review(card: Card, grade: Grade, now = Date.now()): Card {
  const at = { updatedAt: now, reps: card.reps + 1 };
  const learn = (step: number) => ({ ...card, ...at, step, due: now + STEPS[step] });
  const graduate = (interval: number, ease = card.ease) => ({
    ...card,
    ...at,
    step: undefined,
    interval,
    ease,
    due: now + interval * DAY,
  });

  if (stateOf(card) !== 'review') {
    const step = card.step ?? 0;
    if (grade === 'again') return learn(0);
    if (grade === 'easy') return graduate(EASY_DAYS);
    return step + 1 < STEPS.length ? learn(step + 1) : graduate(GRADUATE_DAYS);
  }
  if (grade === 'again') return { ...learn(STEPS.length - 1), interval: 1, ease: Math.max(1.3, card.ease - 0.2) };
  if (grade === 'easy')
    return graduate(Math.max(card.interval + 1, Math.round(card.interval * card.ease * 1.3)), card.ease + 0.15);
  return graduate(Math.max(card.interval + 1, Math.round(card.interval * card.ease)));
}

/** "<1m", "<10m", "4d", "3mo": the gap an answer would give, shown above its button. */
export function gapLabel(card: Card, grade: Grade, now = Date.now()) {
  const ms = review(card, grade, now).due - now;
  const d = Math.round(ms / DAY);
  if (ms < DAY) return `<${Math.max(1, Math.round(ms / MIN))}m`;
  return d < 30 ? `${d}d` : d < 365 ? `${Math.round(d / 30)}mo` : `${(d / 365).toFixed(1)}y`;
}

export const newCard = (bankId: string, deck: string, front: string, back: string, tags: string[] = [], qid?: string): Card => ({
  id: crypto.randomUUID(),
  bankId,
  deck,
  front,
  back,
  tags,
  qid,
  due: 0,
  interval: 0,
  ease: 2.5,
  reps: 0,
  updatedAt: Date.now(),
});

/** New cards plus learning and review cards whose time has come. */
export const isDue = (c: Card, now = Date.now()) => !c.deleted && c.due <= now;

/** UWorld's Statistics view, from the review log. */
export function reviewStats(reviews: Review[], cards: Card[], now = Date.now()) {
  const dayOf = (t: number) => new Date(t).toDateString();
  const today = reviews.filter(r => dayOf(r.updatedAt) === dayOf(now));
  const days = new Set(reviews.map(r => dayOf(r.updatedAt))).size || 1;
  const sum = (list: Review[]) => list.reduce((a, r) => a + r.ms, 0);
  const tomorrow = new Date(now);
  tomorrow.setHours(24, 0, 0, 0);
  const total = sum(reviews);
  return {
    today: { cards: today.length, ms: sum(today) },
    dueTomorrow: cards.filter(c => !c.deleted && c.due && c.due < tomorrow.getTime() + DAY).length,
    reviews: reviews.length,
    perDay: reviews.length / days,
    totalMs: total,
    msPerDay: total / days,
    msPerCard: reviews.length ? total / reviews.length : 0,
  };
}
