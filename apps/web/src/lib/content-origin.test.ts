import { describe, expect, it } from 'vitest';
import { isReleaseApi, usesContentCdn } from '../../content-origin';

describe('usesContentCdn', () => {
  const apiUrl = 'https://study-api.example.workers.dev';
  it('prevents releases that still point to the old Worker hostname', () => {
    expect(isReleaseApi('https://api.example.com')).toBe(true);
    expect(isReleaseApi(apiUrl)).toBe(false);
    expect(isReleaseApi('https://api.example.com/api')).toBe(false);
  });

  it('requires a separate HTTPS origin for a release', () => {
    expect(usesContentCdn(apiUrl, 'https://content.example.com')).toBe(true);
    expect(usesContentCdn(apiUrl, 'https://content.example.com/')).toBe(true);
    expect(usesContentCdn(apiUrl, undefined)).toBe(false);
    expect(usesContentCdn(apiUrl, `${apiUrl}/content`)).toBe(false);
    expect(usesContentCdn(apiUrl, 'https://other.example.workers.dev')).toBe(false);
    expect(usesContentCdn(apiUrl, 'http://content.example.com')).toBe(false);
    expect(usesContentCdn(apiUrl, 'https://content.example.com/path')).toBe(false);
  });
});
