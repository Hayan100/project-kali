import { type Letter, Question } from '@usmle/core';
import { Eye, History, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { cleanHtml, RichEditor } from '@/components/rich-text';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { MIME } from '@/lib/content';
import { cn } from '@/lib/utils';
import { saveQuestions, uploadImage, useAdmin } from './admin-api';
import { input } from './admin-page';

const LETTERS = 'ABCDEFGHIJKL'.split('') as Letter[];
const empty: Question = {
  id: '',
  version: 1,
  status: 'pending',
  subject: '',
  system: '',
  topic: '',
  stem_html: '',
  choices: { A: '', B: '', C: '', D: '', E: '' },
  correct: 'A',
  explanation_html: '',
  choice_explanations: {},
  objective: '',
};

/** Drops empty optional parts so the question passes the same checks as an import. */
function tidy(q: Question): Question {
  const letters = LETTERS.slice(0, Object.keys(q.choices).length);
  const ce = Object.fromEntries(
    Object.entries(q.choice_explanations ?? {}).filter(([k, v]) => v?.trim() && letters.includes(k as Letter)),
  );
  return {
    ...q,
    topic: q.topic?.trim() || undefined,
    choice_explanations: Object.keys(ce).length ? ce : undefined,
    images: q.images?.length ? q.images : undefined,
  };
}

export function QuestionEditor() {
  const { bankId = '', qid = 'new' } = useParams();
  const isNew = qid === 'new';
  const navigate = useNavigate();
  const all = useAdmin<Question[]>(`/admin/banks/${bankId}/questions`);
  const history = useAdmin<Question[]>(isNew ? null : `/admin/banks/${bankId}/questions/${encodeURIComponent(qid)}/history`);
  const [q, setQ] = useState<Question>();
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const [preview, setPreview] = useState<Question>();

  useEffect(() => {
    if (!all.data) return;
    setQ(isNew ? empty : all.data.find(x => x.id === qid));
  }, [all.data, isNew, qid]);

  if (all.error) return <p className="text-destructive">{all.error}</p>;
  if (!all.data) return null;
  if (!q) return <p>Question {qid} was not found.</p>;

  const set = (change: Partial<Question>) => {
    setQ({ ...q, ...change });
    setSaved(undefined);
  };
  const letters = Object.keys(q.choices) as Letter[];
  const problems = Question.safeParse(tidy(q)).error?.issues.map(i => `${i.path.join('.') || 'question'}: ${i.message}`) ?? [];
  if (isNew && q.id && all.data.some(x => x.id === q.id)) problems.unshift('id: already used in this bank');

  const save = async () => {
    setError(undefined);
    try {
      const r = await saveQuestions(bankId, [tidy(q)]);
      setSaved(r.created || r.updated ? 'Saved. Publish the bank to give it to students.' : 'No changes to save.');
      if (isNew) navigate(`/admin/bank/${bankId}/q/${encodeURIComponent(q.id)}`, { replace: true });
      all.reload();
      history.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const addImage = async (file: File) => {
    try {
      const name = await uploadImage(bankId, file);
      set({
        images: [...(q.images ?? []), { file: name, label: name.replace(/\.\w+$/, ''), where: 'question', credit: 'Own work' }],
      });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <Link to={`/admin/bank/${bankId}`} className="text-muted-foreground text-sm hover:underline">
            {bankId}
          </Link>
          <h1 className="font-semibold text-2xl">{isNew ? 'New question' : `${q.id} · version ${q.version}`}</h1>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" onClick={() => setPreview(tidy(q))}>
            <Eye /> Preview
          </Button>
          <Button onClick={save} disabled={problems.length > 0}>
            Save
          </Button>
        </div>
      </div>
      {saved && <p className="rounded-md border bg-white p-3 text-sm">{saved}</p>}
      {(error || problems.length > 0) && (
        <div className="whitespace-pre-wrap rounded-md border border-destructive/40 bg-white p-3 text-destructive text-sm">
          {error ?? `Before saving: ${problems.join('; ')}`}
        </div>
      )}

      <div className="grid gap-3 rounded-lg border bg-white p-4 text-sm sm:grid-cols-3">
        {isNew && (
          <label className="grid gap-1">
            Question id
            <input
              className={input}
              value={q.id}
              onChange={e => set({ id: e.target.value.trim() })}
              placeholder="s1-renal-0042"
            />
          </label>
        )}
        <label className="grid gap-1">
          Status
          <select className={input} value={q.status} onChange={e => set({ status: e.target.value as Question['status'] })}>
            <option value="pending">Draft (students don't get it)</option>
            <option value="ready">Ready (in the next publish)</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <Field label="Subject" value={q.subject} onChange={v => set({ subject: v })} list={all.data.map(x => x.subject)} />
        <Field label="System" value={q.system} onChange={v => set({ system: v })} list={all.data.map(x => x.system)} />
        <Field
          label="Topic (optional)"
          value={q.topic ?? ''}
          onChange={v => set({ topic: v })}
          list={all.data.map(x => x.topic ?? '')}
        />
      </div>

      <Section title="Question">
        <RichEditor
          label="Question stem"
          value={q.stem_html}
          onChange={v => set({ stem_html: v })}
          className="rounded-md border"
        />
      </Section>

      <Section title="Answer choices (select the correct one)">
        <div className="space-y-3">
          {letters.map(l => (
            <div key={l} className="grid gap-1.5 rounded-md border p-3">
              <div className="flex items-center gap-2">
                <input
                  type="radio"
                  name="correct"
                  aria-label={`${l} is correct`}
                  checked={q.correct === l}
                  onChange={() => set({ correct: l })}
                />
                <b className="w-4">{l}.</b>
                <input
                  className={input}
                  value={q.choices[l] ?? ''}
                  onChange={e => set({ choices: { ...q.choices, [l]: e.target.value } })}
                  placeholder="Choice text"
                />
              </div>
              <input
                className={cn(input, 'ml-10 w-auto text-muted-foreground')}
                value={q.choice_explanations?.[l] ?? ''}
                onChange={e => set({ choice_explanations: { ...q.choice_explanations, [l]: e.target.value } })}
                placeholder="Why this choice is right or wrong (optional)"
              />
            </div>
          ))}
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={letters.length >= 10}
              onClick={() => set({ choices: { ...q.choices, [LETTERS[letters.length]]: '' } })}
            >
              <Plus /> Add choice
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={letters.length <= 2}
              onClick={() => {
                const last = letters[letters.length - 1];
                const { [last]: _, ...choices } = q.choices;
                set({ choices, correct: q.correct === last ? 'A' : q.correct });
              }}
            >
              <Trash2 /> Remove last choice
            </Button>
          </div>
        </div>
      </Section>

      <Section title="Explanation">
        <RichEditor
          label="Explanation"
          value={q.explanation_html}
          onChange={v => set({ explanation_html: v })}
          className="rounded-md border"
        />
        <label className="mt-3 grid gap-1 text-sm">
          Educational objective
          <input className={input} value={q.objective} onChange={e => set({ objective: e.target.value })} />
        </label>
      </Section>

      <Section title="Images">
        <div className="space-y-3 text-sm">
          {q.images?.map((img, i) => (
            <div key={img.file} className="flex flex-wrap items-start gap-3 rounded-md border p-3">
              <AdminImage bankId={bankId} file={img.file} className="h-24 w-32 rounded border object-contain" />
              <div className="grid flex-1 gap-2 sm:grid-cols-3">
                <label className="grid gap-1">
                  Label
                  <input
                    className={input}
                    value={img.label}
                    onChange={e => set({ images: q.images?.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
                  />
                </label>
                <label className="grid gap-1">
                  Shown in
                  <select
                    className={input}
                    value={img.where}
                    onChange={e =>
                      set({
                        images: q.images?.map((x, j) => (j === i ? { ...x, where: e.target.value as typeof img.where } : x)),
                      })
                    }
                  >
                    <option value="question">Question</option>
                    <option value="explanation">Explanation</option>
                  </select>
                </label>
                <label className="grid gap-1">
                  Credit
                  <input
                    className={input}
                    value={img.credit}
                    onChange={e => set({ images: q.images?.map((x, j) => (j === i ? { ...x, credit: e.target.value } : x)) })}
                  />
                </label>
              </div>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Remove image"
                onClick={() => set({ images: q.images?.filter((_, j) => j !== i) })}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border bg-white px-3 py-2 hover:bg-muted">
            <ImagePlus className="size-4" /> Add image
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={e => e.target.files?.[0] && addImage(e.target.files[0])}
            />
          </label>
        </div>
      </Section>

      {!isNew && (
        <Section title="Earlier versions">
          {history.data?.length ? (
            <ul className="space-y-1 text-sm">
              {history.data.map(v => (
                <li key={v.version} className="flex items-center gap-2">
                  <History className="size-4 text-muted-foreground" /> Version {v.version}
                  <Button size="xs" variant="ghost" onClick={() => setPreview(v)}>
                    View
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">None. Saving a change keeps the old version here.</p>
          )}
        </Section>
      )}

      {preview && <Preview bankId={bankId} q={preview} onClose={() => setPreview(undefined)} />}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-white p-4">
      <h2 className="mb-3 font-medium">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, value, onChange, list }: { label: string; value: string; onChange(v: string): void; list: string[] }) {
  const id = `opts-${label.replace(/\W/g, '')}`;
  return (
    <label className="grid gap-1">
      {label}
      <input className={input} value={value} list={id} onChange={e => onChange(e.target.value)} />
      <datalist id={id}>
        {[...new Set(list.filter(Boolean))].sort().map(v => (
          <option key={v} value={v} />
        ))}
      </datalist>
    </label>
  );
}

/** Admin images need the sign-in header, so they are fetched and shown from a blob. */
function AdminImage({ bankId, file, className }: { bankId: string; file: string; className?: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let made: string | undefined;
    api(`/admin/images/${bankId}/${encodeURIComponent(file)}`)
      .then(async r => (r.ok ? new Blob([await r.arrayBuffer()], { type: MIME[file.split('.').pop() ?? ''] }) : null))
      .then(b => {
        if (!b) return;
        made = URL.createObjectURL(b);
        setUrl(made);
      });
    return () => {
      if (made) URL.revokeObjectURL(made);
    };
  }, [bankId, file]);
  return url ? <img src={url} alt={file} className={className} /> : <div className={`${className} bg-muted`} />;
}

/** Roughly what a student sees after answering: stem, choices with the right one marked, then the explanation. */
function Preview({ bankId, q, onClose }: { bankId: string; q: Question; onClose(): void }) {
  const images = (where: 'question' | 'explanation') =>
    q.images
      ?.filter(i => i.where === where)
      .map(i => (
        <figure key={i.file} className="my-3">
          <AdminImage bankId={bankId} file={i.file} className="max-h-72 rounded border" />
          <figcaption className="text-muted-foreground text-xs">
            {i.label} · {i.credit}
          </figcaption>
        </figure>
      ));
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {q.id || 'New question'} · version {q.version}
          </DialogTitle>
        </DialogHeader>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: cleaned with DOMPurify */}
        <div className="prose-q text-sm" dangerouslySetInnerHTML={{ __html: cleanHtml(q.stem_html) }} />
        {images('question')}
        <ul className="space-y-1 text-sm">
          {(Object.keys(q.choices) as Letter[]).map(l => (
            <li key={l} className={`rounded px-2 py-1 ${l === q.correct ? 'bg-[#eaf7ea] font-medium' : ''}`}>
              {/* biome-ignore lint/security/noDangerouslySetInnerHtml: cleaned with DOMPurify */}
              {l}. <span dangerouslySetInnerHTML={{ __html: cleanHtml(q.choices[l] ?? '') }} />
              {q.choice_explanations?.[l] && <div className="font-normal text-muted-foreground">{q.choice_explanations[l]}</div>}
            </li>
          ))}
        </ul>
        <h3 className="mt-2 font-medium">Explanation</h3>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: cleaned with DOMPurify */}
        <div className="prose-q text-sm" dangerouslySetInnerHTML={{ __html: cleanHtml(q.explanation_html) }} />
        {images('explanation')}
        <p className="text-sm">
          <b>Educational objective:</b> {q.objective}
        </p>
      </DialogContent>
    </Dialog>
  );
}
