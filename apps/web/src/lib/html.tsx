import type { Question } from '@usmle/core';
import DOMPurify from 'dompurify';
import type { ComponentProps } from 'react';

// Content is cleaned when imported; this is the second guard at render time. All content HTML goes through here.
export function safeHtml(html: string, images: Question['images'] = []) {
  if (!html.includes('data-fig')) return { __html: DOMPurify.sanitize(html) };
  const clean = DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true });
  if (!clean) return { __html: '' };
  const byId = new Map(images.flatMap(image => (image.inlineId ? [[image.inlineId, image] as const] : [])));
  for (const node of clean.querySelectorAll('img[data-fig]')) {
    const image = byId.get(node.getAttribute('data-fig') ?? '');
    if (!image) {
      node.remove();
      continue;
    }
    node.setAttribute('src', image.file);
    node.setAttribute('alt', image.label);
  }
  const container = document.createElement('div');
  container.append(clean);
  return { __html: container.innerHTML };
}

export function Html({ html, ...props }: { html: string } & ComponentProps<'span'>) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by safeHtml
  return <span {...props} dangerouslySetInnerHTML={safeHtml(html)} />;
}
