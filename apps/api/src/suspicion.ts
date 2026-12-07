// Scraper detection for the key server. Kept apart from index.ts so it can be tested without Workers.
export const SLOW_AT = 25;
export const FLAG_AT = 50;

/**
 * Scores how much an account looks like a scraper, from 0 up. Each sign adds points:
 * near the daily limit, many blocks unlocked within minutes, most answers given in a few seconds, and answer times
 * so even that a script likely made them. People skim sometimes, so one sign alone only slows the account down.
 */
export function suspicion({
  distinct,
  limit,
  calls,
  times,
  now,
}: {
  distinct: number;
  limit: number;
  calls: number[];
  times: number[];
  now: number;
}) {
  const reasons: string[] = [];
  let score = 0;
  if (distinct >= limit * 0.8) {
    score += 25;
    reasons.push(`${distinct} questions today`);
  }
  const burst = calls.filter(t => now - t < 600_000).length;
  if (burst >= 12) {
    score += 25;
    reasons.push(`${burst} blocks in 10 minutes`);
  }
  if (times.length >= 40) {
    const fast = times.filter(t => t < 4000).length / times.length;
    if (fast >= 0.6) {
      score += 35;
      reasons.push(`${Math.round(fast * 100)}% of answers under 4 s`);
    }
    const mean = times.reduce((a, b) => a + b, 0) / times.length;
    const sd = Math.sqrt(times.reduce((a, b) => a + (b - mean) ** 2, 0) / times.length);
    if (mean > 0 && sd / mean < 0.2) {
      score += 25;
      reasons.push('answer times too regular');
    }
  }
  return { score, reasons };
}
