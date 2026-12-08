import { describe, expect, it } from 'vitest';
import { gapLabel, newCard, review, reviewStats, stateOf } from './srs';

describe('review', () => {
  it('walks learning steps, graduates, grows, and lapses', () => {
    const now = 0;
    let c = newCard('b', 'deck', 'f', 'b');
    expect(['again', 'good', 'easy'].map(g => gapLabel(c, g as 'good', now))).toEqual(['<1m', '<10m', '4d']);
    c = review(c, 'good', now);
    expect([stateOf(c), c.step]).toEqual(['learning', 1]);
    c = review(c, 'good', now);
    expect([stateOf(c), c.interval]).toEqual(['review', 1]);
    c = review(c, 'good', now);
    expect(c.interval).toBe(3); // max(1 + 1, round(1 × 2.5))
    const lapsed = review(c, 'again', now);
    expect([stateOf(lapsed), lapsed.ease, gapLabel(lapsed, 'good', now)]).toEqual(['learning', 2.3, '1d']);
  });

  it('summarises the review log', () => {
    const r = (at: number, ms: number) => ({ id: `${at}`, bankId: 'b', updatedAt: at, ms });
    const now = new Date(2026, 0, 2, 12).getTime();
    const s = reviewStats([r(now, 4000), r(now - 86_400_000, 2000)], [], now);
    expect([s.today.cards, s.reviews, s.perDay, s.msPerCard]).toEqual([1, 2, 1, 3000]);
  });
});
