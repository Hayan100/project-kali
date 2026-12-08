import { describe, expect, it } from 'vitest';
import { authenticatedAt, chooseDeviceSession } from './device-session';

const now = 1_790_000_000_000;
const first = { deviceId: 'desktop', sessionId: 'original', authenticatedAt: now - 60_000 };
const second = { deviceId: 'phone', sessionId: 'replacement', authenticatedAt: now - 1_000 };

describe('single active device', () => {
  it('binds a fresh sign-in and replaces it only with a newer sign-in', () => {
    expect(chooseDeviceSession(undefined, undefined, first, now)).toBe('replace');
    expect(chooseDeviceSession(first, undefined, second, now)).toBe('replace');
    expect(chooseDeviceSession(second, undefined, first, now)).toBe('sign-in');
  });

  it('allows refresh on the active device and denies the same session on another device', () => {
    expect(chooseDeviceSession(first, undefined, first, now + 600_000)).toBe('keep');
    expect(chooseDeviceSession(first, undefined, { ...first, deviceId: 'phone' }, now)).toBe('sign-in');
    expect(chooseDeviceSession(first, undefined, { ...second, authenticatedAt: 0 }, now)).toBe('sign-in');
  });

  it('preserves the legacy active device during rollout', () => {
    expect(chooseDeviceSession(undefined, first.deviceId, first, now + 600_000)).toBe('replace');
    expect(chooseDeviceSession(undefined, first.deviceId, second, now + 600_000)).toBe('sign-in');
  });

  it('treats Auth methods as seconds and ignores refresh events', () => {
    expect(
      authenticatedAt([
        { method: 'oauth', timestamp: 1_789_999_940 },
        { method: 'token_refresh', timestamp: 1_790_000_000 },
      ]),
    ).toBe(first.authenticatedAt);
  });
});
