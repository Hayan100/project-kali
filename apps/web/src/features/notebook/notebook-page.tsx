import { ChevronDown, ChevronRight, Ellipsis, Plus, Search, SquarePen, Tag, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useBank } from '@/app/bank-shell';
import { RichEditor, textOf } from '@/components/rich-text';
import { PageSkeleton } from '@/components/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { Page } from '@/lib/db';
import { Html } from '@/lib/html';
import { cn } from '@/lib/utils';
import { addPage, deletePage, savePage, usePages, withChildren } from './notebook';

const date = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** My Notebook: a tree of pages on the left, the open page on the right, like UWorld's. */
export function NotebookPage() {
  const bank = useBank();
  const pages = usePages(bank.id);
  const [openId, setOpenId] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState('');
  const [deleting, setDeleting] = useState<Page>();

  if (!pages) return <PageSkeleton stats={false} />;
  const page = pages.find(p => p.id === openId) ?? pages.find(p => !p.parent);
  const create = async (parent?: string) => {
    const p = await addPage(bank.id, 'Untitled', '', parent);
    setOpenId(p.id);
    setEditing(true);
  };
  const q = query.trim().toLowerCase();
  const found = q ? pages.filter(p => `${p.title} ${textOf(p.html)} ${p.tags.join(' ')}`.toLowerCase().includes(q)) : [];

  return (
    <div className="mx-auto flex min-h-[75vh] max-w-6xl overflow-hidden rounded-xl bg-white text-sm text-[#3c4a57]">
      <aside className="w-72 shrink-0 border-r border-[#e7eaec] p-5">
        <label className="mb-5 flex items-center gap-2 border-b border-[#e5e6e7]">
          <Search className="size-4 text-[#8d99a6]" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search notes"
            className="flex-1 py-2 outline-none"
          />
        </label>
        <div className="mb-3 flex items-center">
          <h2 className="text-lg font-semibold">Create New Note</h2>
          <button
            type="button"
            aria-label="Create new note"
            title="Create new note"
            onClick={() => create()}
            className="ml-auto text-primary"
          >
            <Plus className="size-5" />
          </button>
        </div>
        {q ? (
          <ul>
            {!found.length && <li className="text-[#8d99a6]">No notes match.</li>}
            {found.map(p => (
              <li key={p.id}>
                <button type="button" onClick={() => setOpenId(p.id)} className="py-1.5 text-left hover:text-primary">
                  {p.title}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Tree
            pages={pages}
            parent={undefined}
            active={page?.id}
            onOpen={id => {
              setOpenId(id);
              setEditing(false);
            }}
          />
        )}
      </aside>

      <section className="min-w-0 flex-1 p-6">
        {!page ? (
          <div className="grid h-full place-items-center text-center text-[#8d99a6]">
            <div>
              <p className="mb-4">
                Your notebook is empty. Create a note, or select text in a question and add it to your notebook.
              </p>
              <Button onClick={() => create()}>
                <Plus /> Create New Note
              </Button>
            </div>
          </div>
        ) : editing ? (
          <Editor key={page.id} page={page} onDone={() => setEditing(false)} />
        ) : (
          <>
            <div className="flex items-start gap-4">
              <h2 className="flex-1 text-3xl font-semibold">{page.title}</h2>
              <DropdownMenu>
                <DropdownMenuTrigger aria-label="Page options" className="text-[#8d99a6]">
                  <Ellipsis className="size-5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setEditing(true)}>
                    <SquarePen /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => create(page.id)}>
                    <Plus /> Add Sub-page
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setDeleting(page)}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="mt-3 flex border-b border-[#e7eaec] pb-3 text-xs text-[#8d99a6]">
              <span>Created: {date(page.createdAt)}</span>
              <span className="ml-auto">Last Updated: {date(page.updatedAt)}</span>
            </div>
            <Html
              html={page.html || '<p>This page is empty. Use Edit to write in it.</p>'}
              className="prose-q block py-4 leading-relaxed [&_blockquote]:border-l-4 [&_blockquote]:border-[#e7eaec] [&_blockquote]:pl-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
            />
            <Tags page={page} />
          </>
        )}
      </section>

      <AlertDialog open={!!deleting} onOpenChange={o => !o && setDeleting(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete note</AlertDialogTitle>
            <AlertDialogDescription>
              Delete "{deleting?.title}"
              {deleting && withChildren(pages, deleting.id).length > 1 ? ' and the pages inside it' : ''}? This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && deletePage(pages, deleting.id).then(() => setOpenId(undefined))}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Tree({ pages, parent, active, onOpen }: { pages: Page[]; parent?: string; active?: string; onOpen(id: string): void }) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const level = pages.filter(p => p.parent === parent);
  if (!level.length) return null;
  return (
    <ul className={cn(parent && 'pl-4')}>
      {level.map(p => {
        const kids = pages.some(c => c.parent === p.id);
        const shut = closed.has(p.id);
        return (
          <li key={p.id}>
            <div className="flex items-center gap-1">
              {kids ? (
                <button
                  type="button"
                  aria-label={shut ? 'Expand' : 'Collapse'}
                  onClick={() => setClosed(s => new Set(s.has(p.id) ? [...s].filter(x => x !== p.id) : [...s, p.id]))}
                  className="text-[#8d99a6]"
                >
                  {shut ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                </button>
              ) : (
                <span className="grid size-3.5 place-items-center text-[#3c4a57]">•</span>
              )}
              <button
                type="button"
                onClick={() => onOpen(p.id)}
                className={cn('truncate py-1.5 text-left hover:text-primary', active === p.id && 'text-primary')}
              >
                {p.title}
              </button>
            </div>
            {!shut && <Tree pages={pages} parent={p.id} active={active} onOpen={onOpen} />}
          </li>
        );
      })}
    </ul>
  );
}

function Editor({ page, onDone }: { page: Page; onDone(): void }) {
  const [title, setTitle] = useState(page.title);
  const [html, setHtml] = useState(page.html);
  return (
    <div className="grid gap-4">
      <input
        aria-label="Title"
        value={title}
        onChange={e => setTitle(e.target.value)}
        maxLength={120}
        className="border-b border-[#e5e6e7] py-2 text-3xl font-semibold outline-none focus:border-primary"
      />
      <RichEditor label="Note" value={html} onChange={setHtml} className="min-h-80 rounded border border-[#e7eaec]" />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={() => savePage(page, { title: title.trim() || 'Untitled', html }).then(onDone)}>Save</Button>
      </div>
    </div>
  );
}

function Tags({ page }: { page: Page }) {
  const [text, setText] = useState(page.tags.join(', '));
  useEffect(() => {
    setText(page.tags.join(', '));
  }, [page.tags]);
  const save = () => {
    const tags = [
      ...new Set(
        text
          .split(',')
          .map(t => t.trim())
          .filter(Boolean),
      ),
    ];
    if (tags.join() !== page.tags.join()) savePage(page, { tags });
  };
  return (
    <label className="mt-4 flex items-center gap-2 border-t border-[#e7eaec] pt-3 text-[#8d99a6]">
      <Tag className="size-4" />
      <input
        value={text}
        onChange={e => setText(e.target.value)}
        onBlur={save}
        onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
        maxLength={200}
        placeholder="Click to add tags"
        className="flex-1 bg-transparent outline-none"
      />
    </label>
  );
}
