import { useLiveQuery } from 'dexie-react-hooks';
import { Search, SquarePen, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useBank } from '@/app/bank-shell';
import { Pager } from '@/components/pager';
import { PageSkeleton } from '@/components/skeleton';
import { Button } from '@/components/ui/button';
import { saveNote } from '@/features/player/tool-dialogs';
import { useIndex } from '@/lib/content';
import { db, type Note } from '@/lib/db';
import { printPage } from '@/lib/utils';

const SORTS = { qid: 'Question ID', updated: 'Last Updated' } as const;

export function NotesPage() {
  const bank = useBank();
  const questions = useIndex(bank.id);
  const notes = useLiveQuery(() => db.notes.where('bankId').equals(bank.id).toArray(), [bank.id]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<keyof typeof SORTS>('qid');
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(10);
  const [editing, setEditing] = useState<{ qid: string; text: string }>();

  if (!questions || !notes) return <PageSkeleton stats={false} />;
  const byId = new Map(questions.map(q => [q.id, q]));
  const q = query.trim().toLowerCase();
  const rows = notes
    .filter(n => n.text && (n.qid.toLowerCase().includes(q) || n.text.toLowerCase().includes(q)))
    .sort((a, b) => (sort === 'qid' ? a.qid.localeCompare(b.qid, undefined, { numeric: true }) : b.updatedAt - a.updatedAt));
  const shown = rows.slice(page * perPage, (page + 1) * perPage);

  return (
    <div className="mx-auto max-w-6xl rounded-xl border border-[#e7eaec] bg-white p-8 text-sm text-[#3c4a57]">
      <div className="mb-8 flex flex-wrap items-end gap-6">
        <label className="flex w-80 items-center border-b border-[#e5e6e7]">
          <input
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder="Search"
            className="flex-1 py-2 outline-none"
          />
          <Search className="size-4 text-[#8d99a6]" />
        </label>
        <label className="grid text-[#8d99a6]">
          Sort By:
          <select
            value={sort}
            onChange={e => setSort(e.target.value as keyof typeof SORTS)}
            className="border-b border-[#e5e6e7] py-2 text-[#3c4a57] outline-none"
          >
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={printPage} className="ml-auto text-primary hover:underline print:hidden">
          Print
        </button>
      </div>

      <p className="mb-4 text-base">
        {rows.length} Total Note{rows.length === 1 ? '' : 's'}
      </p>
      {!rows.length && (
        <p className="py-10 text-center text-[#8d99a6]">
          {notes.some(n => n.text)
            ? 'No notes match your search.'
            : 'Add notes from the Notes button while taking or reviewing a test.'}
        </p>
      )}
      <div className="grid gap-4">
        {shown.map(n => {
          const meta = byId.get(n.qid);
          const isEditing = editing?.qid === n.qid;
          return (
            <article key={n.id} className="overflow-hidden rounded border border-[#e7eaec]">
              <header className="flex items-center gap-4 bg-[#f5f5f5] px-4 py-3">
                <span className="font-semibold">Question ID: {n.qid}</span>
                <span>
                  {meta?.subject}
                  {meta?.system && ` - ${meta.system}`}
                </span>
                <span className="ml-auto flex items-center gap-3 text-primary print:hidden">
                  <button
                    type="button"
                    aria-label="Edit Note"
                    title="Edit Note"
                    onClick={() => setEditing({ qid: n.qid, text: n.text })}
                  >
                    <SquarePen className="size-5" />
                  </button>
                  <span className="h-5 w-px bg-[#d5d8dc]" />
                  <DeleteButton note={n} />
                </span>
              </header>
              {isEditing ? (
                <div className="grid gap-2 p-4">
                  <textarea
                    aria-label="Note"
                    value={editing.text}
                    onChange={e => setEditing({ qid: n.qid, text: e.target.value })}
                    maxLength={5000}
                    rows={5}
                    className="w-full rounded border border-[#d5d8dc] p-2 outline-none focus:border-primary"
                  />
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={() => setEditing(undefined)}>
                      Cancel
                    </Button>
                    <Button onClick={() => saveNote(bank.id, n.qid, editing.text).then(() => setEditing(undefined))}>Save</Button>
                  </div>
                </div>
              ) : (
                <p className="px-4 py-3 whitespace-pre-wrap text-[#676a6c]">{n.text}</p>
              )}
            </article>
          );
        })}
      </div>
      <Pager total={rows.length} page={page} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />
    </div>
  );
}

function DeleteButton({ note }: { note: Note }) {
  const [confirm, setConfirm] = useState(false);
  return confirm ? (
    <span className="flex items-center gap-2 text-xs">
      Delete?
      <button type="button" className="font-semibold text-incorrect" onClick={() => saveNote(note.bankId, note.qid, '')}>
        Yes
      </button>
      <button type="button" className="text-[#8d99a6]" onClick={() => setConfirm(false)}>
        No
      </button>
    </span>
  ) : (
    <button type="button" aria-label="Delete Note" title="Delete Note" onClick={() => setConfirm(true)}>
      <Trash2 className="size-5" />
    </button>
  );
}
