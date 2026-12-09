import { expect, test } from 'vitest';
import { olderThan, versionStatus } from './version';

test('compares app versions by number, not text', () => {
  expect(olderThan('0.3.9', '0.3.10')).toBe(true);
  expect(olderThan('0.4.0', '0.3.10')).toBe(false);
  expect(olderThan('0.3.5', '0.3.5')).toBe(false);
  expect(olderThan('', '0.3.5')).toBe(false);
});

test('warns old apps until the block date, then blocks them', () => {
  const rule = { min: '0.4.0', blockAt: 1000 };
  expect(versionStatus('0.3.9', rule, 999)).toBe('warn');
  expect(versionStatus('0.3.9', rule, 1000)).toBe('blocked');
  expect(versionStatus('0.4.0', rule, 5000)).toBe('ok');
  expect(versionStatus('0.3.9', null)).toBe('ok');
});
