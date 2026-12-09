/** Production downloads must use a dedicated HTTPS origin, outside the API Worker. */
export function isReleaseApi(apiUrl: string | undefined) {
  try {
    const url = new URL(apiUrl ?? '');
    return url.protocol === 'https:' && !url.hostname.endsWith('.workers.dev') && url.href === `${url.origin}/`;
  } catch {
    return false;
  }
}

export function usesContentCdn(apiUrl: string | undefined, contentUrl: string | undefined) {
  if (!apiUrl || !contentUrl) return false;
  try {
    const api = new URL(apiUrl);
    const content = new URL(contentUrl);
    return (
      content.protocol === 'https:' &&
      content.hostname !== api.hostname &&
      !content.hostname.endsWith('.workers.dev') &&
      content.pathname === '/' &&
      !content.username &&
      !content.password &&
      !content.search &&
      !content.hash
    );
  } catch {
    return false;
  }
}
