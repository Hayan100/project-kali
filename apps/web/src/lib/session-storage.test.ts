import { afterEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
let keychain: string | undefined;
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (_cmd: string, { fresh }: { fresh: string }) => {
    if (keychain === 'broken') throw new Error('no secret service');
    keychain ??= fresh;
    return keychain;
  },
}));

const session = JSON.stringify({ access_token: 'aaa', refresh_token: 'rrr', provider_token: 'ggg' });

async function load(inApp: boolean) {
  vi.resetModules();
  vi.stubGlobal('window', inApp ? { __TAURI_INTERNALS__: {} } : {});
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  return (await import('./session-storage')).sessionStorageAdapter;
}

afterEach(() => {
  store.clear();
  keychain = undefined;
  vi.unstubAllGlobals();
});

describe('saved sign-in', () => {
  it('is sealed on the computer app and reads back without Google tokens', async () => {
    const s = await load(true);
    await s.setItem('sb', session);
    expect(store.get('sb')).toMatch(/^sealed:/);
    expect(store.get('sb')).not.toContain('rrr');
    expect(JSON.parse((await s.getItem('sb')) ?? '')).toEqual({ access_token: 'aaa', refresh_token: 'rrr' });
  });

  it('seals a sign-in saved by an older version when it is first read', async () => {
    store.set('sb', session);
    const s = await load(true);
    expect(await s.getItem('sb')).toBe(session);
    expect(store.get('sb')).toMatch(/^sealed:/);
  });

  it('copied files are useless with another keychain', async () => {
    await (await load(true)).setItem('sb', session);
    keychain = undefined; // another computer: a new key
    expect(await (await load(true)).getItem('sb')).toBeNull();
  });

  it('stays plain (minus Google tokens) in the browser or without a keychain', async () => {
    await (await load(false)).setItem('sb', session);
    expect(JSON.parse(store.get('sb') ?? '')).toEqual({ access_token: 'aaa', refresh_token: 'rrr' });
    keychain = 'broken';
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await (await load(true)).setItem('sb2', session);
    expect(store.get('sb2')).not.toMatch(/^sealed:/);
  });
});
