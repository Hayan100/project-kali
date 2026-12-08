import type { Question } from '@usmle/core';
import { Plus, Upload } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { textOf } from '@/components/rich-text';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { Manifest } from '@/lib/content';
import { cn } from '@/lib/utils';
import {
  type AdminBank,
  imageName,
  liveManifest,
  missingImages,
  publish,
  saveQuestions,
  send,
  uploadImage,
  useAdmin,
} from './admin-api';
import { input, td, th } from './admin-page';

const STATUS = { ready: 'Ready', pending: 'Draft', archived: 'Archived' } as const;
const PAGE = 100;

export function QuestionsPage() {
  const { bankId = '' } = useParams();
  const banks = useAdmin<AdminBank[]>('/admin/banks');
  const bank = banks.data?.find(b => b.id === bankId);
  const { data, error, reload } = useAdmin<Question[]>(`/admin/banks/${bankId}/questions`);
  const [live, setLive] = useState<Manifest | null>();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'' | Question['status']>('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const [importing, setImporting] = useState(false);
  const [publishing, setPublishing] = useState<string>();
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    liveManifest(bankId).then(setLive);
  }, [bankId]);

  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (data ?? [])
      .filter(x => !status || x.status === status)
      .filter(x => {
        if (!words.length) return true;
        const hay = `${x.id} ${x.subject} ${x.system} ${x.topic ?? ''} ${textOf(x.stem_html)}`.toLowerCase();
        return words.every(w => hay.includes(w));
      })
      .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  }, [data, q, status]);
  const shown = list.slice(page * PAGE, (page + 1) * PAGE);

  // What students would get from Publish that they don't have now.
  const changes = useMemo(() => {
    if (!data || live === undefined) return null;
    const now = new Map(data.filter(x => x.status === 'ready').map(x => [x.id, x.version]));
    const was = new Map((live?.questions ?? []).map(x => [x.id, x.version]));
    return new Set([...now.keys(), ...was.keys()].filter(id => now.get(id) !== was.get(id))).size;
  }, [data, live]);

  const setMany = async (s: Question['status']) => {
    await send(`/admin/banks/${bankId}/status`, 'POST', { ids: [...picked], status: s });
    setPicked(new Set());
    reload();
  };

  const runPublish = async () => {
    setMessage(undefined);
    try {
      const r = await publish(bankId, bank?.release, setPublishing);
      setMessage(`Release #${r.release} is live: ${r.count} questions (${r.uploaded} new files).`);
      setLive(await liveManifest(bankId));
      banks.reload();
    } catch (e) {
      setMessage((e as Error).message);
    }
    setPublishing(undefined);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <Link to="/admin/banks" className="text-muted-foreground text-sm hover:underline">
            Banks
          </Link>
          <h1 className="font-semibold text-2xl">{bank?.name ?? bankId}</h1>
        </div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={() => setImporting(true)}>
            <Upload /> Import
          </Button>
          <Button variant="outline" asChild>
            <Link to={`/admin/bank/${bankId}/q/new`}>
              <Plus /> New question
            </Link>
          </Button>
          <Button onClick={runPublish} disabled={!!publishing || changes === 0}>
            {publishing ?? 'Publish'}
          </Button>
        </div>
      </div>
      <p className="text-sm">
        {live ? `Students have release #${live.release} with ${live.questions.length} questions.` : 'Not published yet.'}{' '}
        {changes ? (
          <b>{changes} question changes are waiting to be published.</b>
        ) : (
          changes === 0 && <span className="text-muted-foreground">Everything Ready is published.</span>
        )}
      </p>
      {message && <p className="whitespace-pre-wrap rounded-md border bg-white p-3 text-sm">{message}</p>}
      {error && <p className="text-destructive">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <input
          className={cn(input, 'max-w-sm')}
          placeholder="Search id, subject, system, topic or text"
          value={q}
          onChange={e => {
            setQ(e.target.value);
            setPage(0);
          }}
        />
        <select
          className={cn(input, 'w-36')}
          value={status}
          onChange={e => {
            setStatus(e.target.value as typeof status);
            setPage(0);
          }}
        >
          <option value="">Any status</option>
          {Object.entries(STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <span className="text-muted-foreground text-sm">{list.length} questions</span>
        {picked.size > 0 && (
          <span className="ml-auto flex items-center gap-2 text-sm">
            {picked.size} selected: mark as
            {Object.entries(STATUS).map(([k, v]) => (
              <Button key={k} size="sm" variant="outline" onClick={() => setMany(k as Question['status'])}>
                {v}
              </Button>
            ))}
          </span>
        )}
      </div>

      <table className="w-full rounded-lg border bg-white text-sm">
        <thead>
          <tr>
            <th className={th}>
              <input
                type="checkbox"
                aria-label="Select all shown"
                checked={shown.length > 0 && shown.every(x => picked.has(x.id))}
                onChange={e => {
                  const next = new Set(picked);
                  for (const x of shown) e.target.checked ? next.add(x.id) : next.delete(x.id);
                  setPicked(next);
                }}
              />
            </th>
            {['ID', 'Question', 'Subject', 'System', 'Status', 'Version'].map(h => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map(x => (
            <tr key={x.id}>
              <td className={td}>
                <input
                  type="checkbox"
                  aria-label={`Select ${x.id}`}
                  checked={picked.has(x.id)}
                  onChange={e => {
                    const next = new Set(picked);
                    e.target.checked ? next.add(x.id) : next.delete(x.id);
                    setPicked(next);
                  }}
                />
              </td>
              <td className={td}>
                <Link
                  to={`/admin/bank/${bankId}/q/${encodeURIComponent(x.id)}`}
                  className="font-medium text-primary hover:underline"
                >
                  {x.id}
                </Link>
              </td>
              <td className={`${td} max-w-md truncate`}>{textOf(x.stem_html).slice(0, 110)}</td>
              <td className={td}>{x.subject}</td>
              <td className={td}>{x.system}</td>
              <td className={td}>{STATUS[x.status]}</td>
              <td className={td}>{x.version}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {list.length > PAGE && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <Button size="sm" variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          Page {page + 1} of {Math.ceil(list.length / PAGE)}
          <Button size="sm" variant="outline" disabled={(page + 1) * PAGE >= list.length} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
      {importing && (
        <ImportDialog
          bankId={bankId}
          onClose={() => setImporting(false)}
          onDone={text => {
            setImporting(false);
            setMessage(text);
            reload();
          }}
        />
      )}
    </div>
  );
}

/** Import: question JSON files (one question or an array) plus the image files they name. All or nothing. */
function ImportDialog({ bankId, onClose, onDone }: { bankId: string; onClose(): void; onDone(text: string): void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  const run = async () => {
    setError(undefined);
    try {
      setBusy('Reading files…');
      const questions: { images?: { file: string }[] }[] = [];
      for (const f of files.filter(f => f.name.endsWith('.json'))) {
        const parsed = JSON.parse(await f.text());
        questions.push(...(Array.isArray(parsed) ? parsed : [parsed]));
      }
      if (!questions.length) throw new Error('Choose at least one .json file of questions.');
      const images = new Map(files.filter(f => !f.name.endsWith('.json')).map(f => [imageName(f.name), f]));
      const named = [...new Set(questions.flatMap(q => (q.images ?? []).map(i => i.file)))];
      const absent = await missingImages(
        bankId,
        named.filter(n => !images.has(n)),
      );
      if (absent.length)
        throw new Error(`These images are named in the questions but not chosen or uploaded: ${absent.join(', ')}`);
      let n = 0;
      for (const name of named.filter(x => images.has(x))) {
        setBusy(`Uploading image ${++n}…`);
        await uploadImage(bankId, images.get(name) as File, name);
      }
      setBusy('Checking and saving questions…');
      const r = await saveQuestions(bankId, questions);
      onDone(
        `Imported: ${r.created} new and ${r.updated} changed questions. Mark them Ready and Publish to give them to students.`,
      );
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(undefined);
  };

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Import questions</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <p className="text-muted-foreground">
            Choose the question .json files and their media together. If any question has a problem, nothing is saved and you get
            the full list. A question with an existing id replaces it as a new version.
          </p>
          <input type="file" multiple accept=".json,image/*,.mp3,.mp4" onChange={e => setFiles([...(e.target.files ?? [])])} />
          {files.length > 0 && (
            <p>
              {files.filter(f => f.name.endsWith('.json')).length} question files,{' '}
              {files.filter(f => !f.name.endsWith('.json')).length} media files
            </p>
          )}
          {error && <p className="max-h-60 overflow-y-auto whitespace-pre-wrap text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={run} disabled={!files.length || !!busy}>
            {busy ?? 'Import'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
