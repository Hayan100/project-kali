import DOMPurify from 'dompurify';
import type { ComponentProps } from 'react';

// Content is cleaned when imported; this is the second guard at render time. All content HTML goes through here.
export const safeHtml = (html: string) => ({ __html: DOMPurify.sanitize(html) });

export function Html({ html, ...props }: { html: string } & ComponentProps<'span'>) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by safeHtml
  return <span {...props} dangerouslySetInnerHTML={safeHtml(html)} />;
}
