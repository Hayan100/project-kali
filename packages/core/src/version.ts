/** True when app version `a` (like "0.3.5") is older than `b`. An empty version counts as not older. */
export function olderThan(a: string, b: string) {
  if (!a || !b) return false;
  const [x, y] = [a, b].map(v => v.split('.').map(n => Number.parseInt(n, 10) || 0));
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}

/** The app's minimum version: older apps see a warning until `blockAt`, and are blocked from then on. */
export type AppVersionRule = { min: string; blockAt: number };
/** 'ok', 'warn' (update before blockAt) or 'blocked'. */
export const versionStatus = (version: string, rule: AppVersionRule | null | undefined, now = Date.now()) =>
  !rule || !olderThan(version, rule.min) ? 'ok' : now >= rule.blockAt ? 'blocked' : 'warn';
