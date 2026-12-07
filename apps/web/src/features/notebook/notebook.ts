import { useLiveQuery } from 'dexie-react-hooks';
import { cleanHtml } from '@/components/rich-text';
import { db, type Page } from '@/lib/db';

export const usePages = (bankId: string) =>
  useLiveQuery(
    async () =>
      (await db.pages.where('bankId').equals(bankId).toArray()).filter(p => !p.deleted).sort((a, b) => a.createdAt - b.createdAt),
    [bankId],
  );

export async function addPage(bankId: string, title: string, html = '', parent?: string) {
  const now = Date.now();
  const page: Page = {
    id: crypto.randomUUID(),
    bankId,
    parent,
    title: title.trim() || 'Untitled',
    html: cleanHtml(html),
    tags: [],
    createdAt: now,
    updatedAt: now,
  };
  await db.pages.add(page);
  return page;
}

export const savePage = (page: Page, changes: Partial<Pick<Page, 'title' | 'html' | 'tags' | 'parent'>>) =>
  db.pages.put({
    ...page,
    ...changes,
    ...(changes.html !== undefined && { html: cleanHtml(changes.html) }),
    updatedAt: Date.now(),
  });

/** A page and everything nested under it. */
export function withChildren(pages: Page[], id: string): Page[] {
  const self = pages.filter(p => p.id === id);
  return [...self, ...pages.filter(p => p.parent === id).flatMap(p => withChildren(pages, p.id))];
}

export const deletePage = (pages: Page[], id: string) => {
  const at = Date.now();
  return db.pages.bulkPut(withChildren(pages, id).map(p => ({ ...p, deleted: true, updatedAt: at })));
};

/** Text clipped from a question, with where it came from. */
/** A clipped block for a notebook page; `source` is a sanitized footer line, e.g. the question or book page it came from. */
export const clip = (html: string, source: string) => `<blockquote>${html}</blockquote><p><em>${source}</em></p>`;
