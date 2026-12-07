import { markText } from '@usmle/core';
import { useEffect } from 'react';
import { useAccount } from '@/lib/account';
import { useSession } from '@/lib/supabase';

const xml = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/**
 * Anti-leak marks for the test player. A faint, repeated "email · mark" lies over the questions and images, so a
 * screenshot names its account. Text copied from the player carries the account's mark as invisible characters.
 * Must sit inside a positioned box; it covers that box and lets every click through.
 */
export function Watermark() {
  const mark = useAccount(s => s.mark);
  const { email } = useSession();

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

  const label = [email, mark].filter(Boolean).join(' · ');
  if (!label) return null;
  // Mid-gray at low opacity reads faintly on the white, sepia and dark themes alike.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="220"><text x="20" y="120" transform="rotate(-24 190 110)" font-family="Arial, sans-serif" font-size="13" fill="#808080" fill-opacity="0.16">${xml(label)}</text></svg>`;
  return (
    <div
      aria-hidden
      data-watermark
      className="pointer-events-none absolute inset-0 z-10 select-none"
      style={{ backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")` }}
    />
  );
}
