import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export function useProofImage(path: string) {
  const [url, setUrl] = useState('');
  const [loadError, setLoadError] = useState('');
  useEffect(() => {
    const request = new AbortController();
    let objectUrl: string | undefined;
    void api(path, { cache: 'no-store', signal: request.signal })
      .then(async response => {
        if (!response.ok) throw new Error('This proof image is no longer available.');
        const blob = await response.blob();
        if (!request.signal.aborted) {
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        }
      })
      .catch(reason => {
        if (!request.signal.aborted) setLoadError(reason.message);
      });
    return () => {
      request.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  return { url, loadError };
}
