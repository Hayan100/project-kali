import { describe, expect, it } from 'vitest';
import { FLAG_AT, SLOW_AT, suspicion } from './suspicion';

const now = 1_000_000_000;
const human = Array.from({ length: 80 }, (_, i) => 30_000 + ((i * 7919) % 90_000)); // 30 s to 2 min, uneven

describe('suspicion score', () => {
  it('leaves a normal student alone', () => {
    const r = suspicion({ distinct: 120, limit: 300, calls: [now - 3_000_000, now], times: human, now });
    expect(r.score).toBeLessThan(SLOW_AT);
  });

  it('slows a student who skims fast, without flagging', () => {
    const r = suspicion({ distinct: 60, limit: 300, calls: [now], times: human.map((t, i) => (i % 3 ? 2000 + i * 13 : t)), now });
    expect(r.score).toBeGreaterThanOrEqual(SLOW_AT);
    expect(r.score).toBeLessThan(FLAG_AT);
  });

  it('flags a scraper: many blocks in minutes, near the limit, even fast answers', () => {
    const calls = Array.from({ length: 15 }, (_, i) => now - i * 30_000);
    const r = suspicion({ distinct: 260, limit: 300, calls, times: Array(60).fill(1500), now });
    expect(r.score).toBeGreaterThanOrEqual(FLAG_AT);
    expect(r.reasons).toHaveLength(4);
  });

  it('slows someone skipping through a big block, and flags opening 150+ in minutes', () => {
    const skim = Array.from({ length: 90 }, (_, i) => now - i * 5_000);
    expect(suspicion({ distinct: 90, limit: 300, calls: [now], opened: skim, times: human, now }).score).toBe(SLOW_AT);
    const copy = Array.from({ length: 160 }, (_, i) => now - i * 2_000);
    const r = suspicion({ distinct: 160, limit: 300, calls: [now], opened: copy, times: human, now });
    expect(r.score).toBeGreaterThanOrEqual(FLAG_AT);
    expect(r.reasons[0]).toBe('160 questions opened in 10 minutes');
  });
});
