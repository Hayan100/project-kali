import { useLiveQuery } from 'dexie-react-hooks';
import { Info, Search, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useBank } from '@/app/bank-shell';
import { Pager } from '@/components/pager';
import { PageSkeleton } from '@/components/skeleton';
import { Button } from '@/components/ui/button';
import { useIndex } from '@/lib/content';
import { db } from '@/lib/db';
import { matches } from '@/lib/search';
import { useAnswerStats } from '@/lib/stats';

const th = 'px-3 py-3 text-left text-xs font-semibold uppercase';
const ALL = '';
type Filters = { subject: string; system: string; topic: string };
const NONE: Filters = { subject: ALL, system: ALL, topic: ALL };

/** Search only the questions the student has already used (by ID, keyword, tags or their own note), never the whole bank. */
export function SearchPage() {
  const bank = useBank();
  const questions = useIndex(bank.id);
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).toArray(), [bank.id]);
  const words = useLiveQuery(() => db.words.where('bankId').equals(bank.id).toArray(), [bank.id]);
  const notes = useLiveQuery(() => db.notes.where('bankId').equals(bank.id).toArray(), [bank.id]);
  const statsOf = useAnswerStats(bank.id, tests);
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [draft, setDraft] = useState(NONE);
  const [filters, setFilters] = useState(NONE);
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(10);

  if (!questions || !tests || !words || !notes) return <PageSkeleton stats={false} />;

  // The test to open each used question in: the newest finished one, else the newest.
  const opensIn = new Map<string, string>();
  for (const t of [...tests].sort(
    (a, b) => Number(a.status === 'completed') - Number(b.status === 'completed') || a.createdAt - b.createdAt,
  ))
    for (const i of t.items) opensIn.set(i.qid, t.id);
  const used = questions.filter(q => opensIn.has(q.id));
  const text = new Map(words.map(w => [w.id.slice(bank.id.length + 1), w.words]));
  const noteOf = new Map(notes.map(n => [n.qid, n.text]));
  const options = (key: keyof Filters) =>
    [...new Set(used.flatMap(q => (key === 'subject' ? (q.subjects ?? [q.subject]) : (q[key] ?? []))))].sort();

  const q = query.trim();
  const rows = q
    ? used.filter(
        x =>
          (!filters.subject || (x.subjects ?? [x.subject]).includes(filters.subject)) &&
          (!filters.system || x.system === filters.system) &&
          (!filters.topic || x.topic === filters.topic) &&
          (x.id.toLowerCase() === q.toLowerCase() ||
            matches(q, [text.get(x.id), ...(x.subjects ?? [x.subject]), x.system, x.topic, noteOf.get(x.id)].join(' '))),
      )
    : [];
  const shown = rows.slice(page * perPage, (page + 1) * perPage);

  return (
    <div className="mx-auto grid max-w-6xl gap-5 text-sm text-[#3c4a57]">
      <section className="rounded-xl border border-[#e7eaec] bg-white p-8">
        <form
          onSubmit={e => {
            e.preventDefault();
            setQuery(input);
            setPage(0);
          }}
          className="flex items-center gap-4"
        >
          <label className="flex flex-1 items-center border-b border-[#e5e6e7]">
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Enter Question Id or Keywords"
              className="flex-1 py-2 text-base outline-none"
            />
            <button type="submit" aria-label="Search">
              <Search className="size-5 text-[#8d99a6]" />
            </button>
          </label>
          <span title="Search from the questions you have already used by entering the question ID or keywords">
            <Info className="size-5 text-primary" />
          </span>
        </form>
        {q && (
          <div className="mt-6">
            <button type="button" onClick={() => setShowFilters(v => !v)} className="flex items-center gap-2 text-primary">
              <SlidersHorizontal className="size-4" /> Filters
            </button>
            {showFilters && (
              <div className="mt-3 flex flex-wrap items-end gap-4">
                {(['subject', 'system', 'topic'] as const).map(key => (
                  <select
                    key={key}
                    aria-label={`${key} filter`}
                    value={draft[key]}
                    onChange={e => setDraft({ ...draft, [key]: e.target.value })}
                    className="w-52 border-b border-[#e5e6e7] py-2 outline-none"
                  >
                    <option value={ALL}>All {key === 'subject' ? 'Subjects' : key === 'system' ? 'Systems' : 'Topics'}</option>
                    {options(key).map(o => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ))}
                <Button
                  variant="outline"
                  onClick={() => {
                    setDraft(NONE);
                    setFilters(NONE);
                  }}
                >
                  Clear
                </Button>
                <Button
                  onClick={() => {
                    setFilters(draft);
                    setPage(0);
                  }}
                >
                  Apply
                </Button>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="min-h-40 rounded-xl border border-[#e7eaec] bg-white p-8">
        {!q ? (
          <p className="text-center text-[#8d99a6]">Please enter keywords to find previously tested questions</p>
        ) : (
          <>
            <p className="mb-4">Total results found: {rows.length}</p>
            {rows.length > 0 && (
              <table className="w-full">
                <thead className="border-b border-[#e7eaec]">
                  <tr>
                    <th className={th}>ID</th>
                    <th className={th}>Subject</th>
                    <th className={th}>System</th>
                    <th className={th}>Topic</th>
                    <th className={th}>% Correct</th>
                    <th className={th}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((x, i) => (
                    <tr key={x.id} className="border-b border-[#f0f0f0]">
                      <td className="px-3 py-3">
                        {page * perPage + i + 1} - {x.id}
                      </td>
                      <td className="px-3 py-3">{x.subject}</td>
                      <td className="px-3 py-3">{x.system}</td>
                      <td className="px-3 py-3">{x.topic ?? '-'}</td>
                      <td className="px-3 py-3">{statsOf(x.id).total ? `${statsOf(x.id).correct}%` : '-'}</td>
                      <td className="px-3 py-3">
                        <Link
                          to={`/bank/${bank.id}/test/${opensIn.get(x.id)}?q=${x.id}`}
                          className="text-primary hover:underline"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <Pager total={rows.length} page={page} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />
          </>
        )}
      </section>
    </div>
  );
}
