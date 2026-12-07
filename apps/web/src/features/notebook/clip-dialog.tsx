import { NotebookText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Html } from '@/lib/html';
import { addPage, clip, savePage, usePages } from './notebook';

const NEW = '';

/** Adds the text selected in a question to a notebook page, new or existing. */
export function ClipDialog({
  bankId,
  qid,
  source,
  html,
  open,
  onOpenChange,
}: {
  bankId: string;
  qid?: string;
  source?: string; // footer HTML in place of "From Question ID"
  html: string;
  open: boolean;
  onOpenChange(v: boolean): void;
}) {
  const pages = usePages(bankId);
  const [target, setTarget] = useState(NEW);
  const [title, setTitle] = useState('');
  useEffect(() => {
    if (open) setTitle('');
  }, [open]);
  const page = pages?.find(p => p.id === target);

  const add = async () => {
    const block = clip(html, source ?? `From Question ID: ${qid}`);
    if (page) await savePage(page, { html: page.html + block });
    else setTarget((await addPage(bankId, title, block)).id);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-normal">
            <NotebookText className="size-4" /> Add to My Notebook
          </DialogTitle>
        </DialogHeader>
        {html ? (
          <Html
            html={html}
            className="prose-q block max-h-40 overflow-y-auto rounded border-l-4 border-primary bg-[#fafafa] p-3 text-sm"
          />
        ) : (
          <p className="text-sm text-[#8d99a6]">Select text in the question or explanation first, then add it here.</p>
        )}
        <label className="grid gap-1 text-sm">
          Page
          <select
            value={target}
            onChange={e => setTarget(e.target.value)}
            className="border-b border-[#e5e6e7] py-2 outline-none"
          >
            <option value={NEW}>New page…</option>
            {pages?.map(p => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        {!page && (
          <input
            aria-label="New page title"
            value={title}
            onChange={e => setTitle(e.target.value)}
            maxLength={120}
            placeholder="Page title"
            className="border-b border-[#e5e6e7] py-2 text-sm outline-none focus:border-primary"
          />
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={add} disabled={!html}>
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
