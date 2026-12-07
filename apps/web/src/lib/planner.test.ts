import { describe, expect, it } from 'vitest';
import { days, targets } from './planner';

describe('planner', () => {
  const plan = { start: '2026-12-07', end: '2026-12-13', hours: [0, 2, 2, 2, 2, 2, 4], off: ['2026-12-09'] };

  it('lists dates with weekdays, across a month end', () => {
    expect(days('2026-12-30', '2027-01-02').map(d => d.date)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(days('2026-12-07', '2026-12-07')[0]?.dow).toBe(1); // Monday
  });

  it('spreads questions by hours, skipping days off and zero-hour days, adding up exactly', () => {
    const t = targets(plan, 100, '2026-12-07');
    expect(t.get('2026-12-09')).toBe(0); // day off
    expect(t.get('2026-12-13')).toBe(0); // Sunday, 0 hours
    expect(t.get('2026-12-12')).toBe(33); // Saturday: 4 of the week's 12 hours
    expect([...t.values()].reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('moves the remaining work onto the days left', () => {
    const t = targets(plan, 50, '2026-12-11');
    expect([...t.keys()][0]).toBe('2026-12-11');
    expect([...t.values()].reduce((a, b) => a + b, 0)).toBe(50);
  });
});

describe('catch-up days', () => {
  it('keeps every Nth day free', async () => {
    const { isCatchUp, targets } = await import('./planner');
    const plan = { start: '2026-12-07', end: '2026-12-13', hours: [2, 2, 2, 2, 2, 2, 2], off: [], catchUp: 3 };
    expect(isCatchUp(plan, '2026-12-09')).toBe(true);
    expect(isCatchUp(plan, '2026-12-08')).toBe(false);
    const t = targets(plan, 50, '2026-12-07');
    expect(t.get('2026-12-12')).toBe(0);
    expect([...t.values()].reduce((a, b) => a + b, 0)).toBe(50);
  });
});
