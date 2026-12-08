import { describe, expect, it } from 'vitest';
import { decryptJson, encryptJson, fromB64, questionKey, toB64 } from './crypto';

const master = toB64(crypto.getRandomValues(new Uint8Array(32)));

describe('crypto', () => {
  it('derives a stable key per question version', async () => {
    const a = await questionKey(master, 'b', 'q1', 1);
    expect(a).toEqual(await questionKey(master, 'b', 'q1', 1));
    expect(a).not.toEqual(await questionKey(master, 'b', 'q1', 2));
    expect(fromB64(toB64(a))).toEqual(a);
  });

  it('round-trips, is deterministic, and rejects the wrong key', async () => {
    const key = await questionKey(master, 'b', 'q1', 1);
    const sealed = await encryptJson(key, { stem: 'x' });
    expect(sealed).toEqual(await encryptJson(key, { stem: 'x' }));
    expect(await decryptJson(key, sealed)).toEqual({ stem: 'x' });
    await expect(decryptJson(await questionKey(master, 'b', 'q2', 1), sealed)).rejects.toThrow();
  });
});
