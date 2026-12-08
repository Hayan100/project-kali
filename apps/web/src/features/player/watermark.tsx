import { markText } from '@usmle/core';
import { useEffect } from 'react';
import { useAccount } from '@/lib/account';

/** Anti-leak mark for the test player: text copied from it carries the account's mark as invisible characters. */
export function Watermark() {
  const mark = useAccount(s => s.mark);

  useEffect(() => {
    if (!mark) return;
    const onCopy = (e: ClipboardEvent) => {
      const text = window.getSelection()?.toString();
      if (!text || !e.clipboardData) return;
      e.clipboardData.setData('text/plain', markText(text, mark));
      e.preventDefault(); // plain text only: the formatted copy would not carry the mark
    };
    document.addEventListener('copy', onCopy);
    return () => document.removeEventListener('copy', onCopy);
  }, [mark]);

  return null; // the visible overlay was removed at the owner's request (2026-12-08); copies still carry the mark
}
