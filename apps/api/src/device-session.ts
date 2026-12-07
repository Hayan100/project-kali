const FRESH_SIGN_IN_MS = 5 * 60_000;
const AUTH_METHODS = new Set(['password', 'oauth', 'otp', 'magiclink', 'email/signup', 'recovery', 'invite', 'sso/saml']);

export type DeviceSession = { deviceId: string; sessionId: string; authenticatedAt: number };

export function authenticatedAt(methods: unknown): number {
  if (!Array.isArray(methods)) return 0;
  let latest = 0;
  for (const entry of methods) {
    if (
      entry &&
      typeof entry === 'object' &&
      AUTH_METHODS.has(entry.method) &&
      typeof entry.timestamp === 'number' &&
      Number.isSafeInteger(entry.timestamp)
    ) {
      latest = Math.max(latest, entry.timestamp * 1000);
    }
  }
  return latest;
}

/** A new OAuth or password session can replace the active device. Refreshing an old token cannot. */
export function chooseDeviceSession(
  active: DeviceSession | undefined,
  legacyDevice: string | undefined,
  incoming: DeviceSession,
  now: number,
): 'keep' | 'replace' | 'sign-in' {
  if (active?.sessionId === incoming.sessionId) return active.deviceId === incoming.deviceId ? 'keep' : 'sign-in';
  if (!active && legacyDevice === incoming.deviceId) return 'replace';
  const fresh = incoming.authenticatedAt > now - FRESH_SIGN_IN_MS && incoming.authenticatedAt <= now + 30_000;
  if (!fresh || (active && incoming.authenticatedAt <= active.authenticatedAt)) return 'sign-in';
  return 'replace';
}
