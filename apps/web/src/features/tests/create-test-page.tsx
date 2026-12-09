import { useLiveQuery } from 'dexie-react-hooks';
import { Check as CheckIcon, ChevronDown, ChevronRight } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useNavigate } from 'react-router';
import { useBank } from '@/app/bank-shell';
import { PageSkeleton } from '@/components/skeleton';
import { Switch } from '@/components/ui/switch';
import { createTest } from '@/features/player/test-model';
import { type QuestionMeta, useQuestionIndex } from '@/lib/content';
import { db } from '@/lib/db';
import { cn } from '@/lib/utils';
import { countBy, inPools, nextName, POOLS, type Pool, parseIds, pick, questionPools, subjectsOf } from './pools';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function CreateTestPage() {
  const bank = useBank();
  return bank.testMode === 'forms' ? <FormTests key={bank.id} /> : <QuestionBankTests key={bank.id} />;
}

/** NBME self-assessments: one card per form with its status, score and Start, Resume or Review. */
function FormTests() {
  const bank = useBank();
  const index = useQuestionIndex(bank.id);
  const { questions } = index;
  const navigate = useNavigate();
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).toArray(), [bank.id]);
  const [exam, setExam] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string>();
  if (!questions || !tests) return questions ? <PageSkeleton /> : <TestIndexStatus {...index} />;
  const forms = new Map<string, QuestionMeta[]>();
  for (const question of questions) {
    const form = forms.get(question.subject);
    if (form) form.push(question);
    else forms.set(question.subject, [question]);
  }
  const start = async (name: string, form: QuestionMeta[]) => {
    setStarting(true);
    setError(undefined);
    try {
      const test = {
        ...createTest({ bankId: bank.id, mode: exam ? 'timed' : 'tutor', timed: exam, questions: form }),
        name,
        pool: name,
      };
      await db.tests.add(test);
      navigate(`/bank/${bank.id}/test/${test.id}`);
    } catch {
      setError('Could not save the test on this device. Try again.');
    } finally {
      setStarting(false);
    }
  };
  const score = (t: (typeof tests)[number]) => Math.round((t.items.filter(i => i.correct).length / t.items.length) * 100);
  const done = tests.filter(t => t.status === 'completed');
  const names = [...forms.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const taken = new Set(done.map(t => t.pool));
  const best = done.length ? Math.max(...done.map(score)) : undefined;
  const average = done.length ? Math.round(done.map(score).reduce((a, b) => a + b, 0) / done.length) : undefined;
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Forms completed" value={`${taken.size} / ${names.length}`} />
        <Stat label="Average score" value={average === undefined ? '—' : `${average}%`} />
        <Stat label="Best score" value={best === undefined ? '—' : `${best}%`} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#e7eaec] bg-white p-4">
        <div>
          <h2 className="font-semibold text-[#596375]">How do you want to take it?</h2>
          <p className="text-sm text-muted-foreground">
            {exam
              ? 'Timed like the real exam; answers and explanations at the end.'
              : 'Untimed; see the answer after each question.'}
          </p>
        </div>
        <fieldset className="m-0 flex min-w-0 rounded-lg border-0 bg-[#f1f2f4] p-1 text-sm font-medium" aria-label="Exam mode">
          {[
            [true, 'Exam mode'],
            [false, 'Tutor mode'],
          ].map(([value, label]) => (
            <button
              key={String(label)}
              type="button"
              aria-pressed={exam === value}
              onClick={() => setExam(value as boolean)}
              className={cn('rounded-md px-4 py-2', exam === value ? 'bg-white text-primary shadow-sm' : 'text-[#596375]')}
            >
              {label}
            </button>
          ))}
        </fieldset>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {names.map(name => {
          const ordered = [...(forms.get(name) ?? [])].sort((a, b) => (a.form_position ?? 0) - (b.form_position ?? 0));
          const complete = ordered.every((q, i) => q.form_position === i + 1);
          const attempts = tests.filter(t => t.pool === name).sort((a, b) => b.createdAt - a.createdAt);
          const open = attempts.find(t => t.status !== 'completed');
          const last = attempts.find(t => t.status === 'completed');
          const answered = open?.items.filter(i => i.selected).length ?? 0;
          return (
            <div key={name} className="flex flex-col rounded-[10px] border border-[#e7eaec] bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-[#2d3540]">{name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {ordered.length} questions · about {Math.round((ordered.length * 90) / 3600)} hours
                  </p>
                </div>
                {last ? (
                  <span className="rounded-full bg-[#e8f6ee] px-2.5 py-1 text-sm font-semibold text-[#1f8a4c]">
                    {score(last)}%
                  </span>
                ) : open ? (
                  <span className="rounded-full bg-[#fff4e0] px-2.5 py-1 text-xs font-semibold text-[#b26a00]">In progress</span>
                ) : (
                  <span className="rounded-full bg-[#f1f2f4] px-2.5 py-1 text-xs font-semibold text-[#596375]">Not started</span>
                )}
              </div>
              <p className="mt-3 min-h-5 text-xs text-muted-foreground">
                {open
                  ? `${answered} of ${ordered.length} answered`
                  : last
                    ? `Taken ${new Date(last.updatedAt ?? last.createdAt).toLocaleDateString()}`
                    : ''}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {!complete ? (
                  <span className="text-sm text-muted-foreground">Form unavailable</span>
                ) : open ? (
                  <button
                    type="button"
                    className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white"
                    onClick={() => navigate(`/bank/${bank.id}/test/${open.id}`)}
                  >
                    Resume
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={starting}
                    className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    onClick={() => void start(name, ordered)}
                  >
                    {last ? 'Retake' : 'Start exam'}
                  </button>
                )}
                {last && (
                  <button
                    type="button"
                    className="rounded-lg border px-4 py-2 text-sm font-semibold text-[#2d3540]"
                    onClick={() => navigate(`/bank/${bank.id}/tests/${last.id}`)}
                  >
                    Review
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-[10px] border border-[#e7eaec] bg-white p-4">
    <div className="text-sm font-semibold text-[#596375]">{label}</div>
    <div className="mt-1 text-2xl font-light text-[#2d3540]">{value}</div>
  </div>
);

function QuestionBankTests() {
  const bank = useBank();
  const navigate = useNavigate();
  const index = useQuestionIndex(bank.id);
  const { questions } = index;
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).toArray(), [bank.id]);

  const [tutor, setTutor] = useState(true);
  const [timed, setTimed] = useState(false);
  const [custom, setCustom] = useState(false);
  const [pools, setPools] = useState<Pool[]>(['unused']);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [systems, setSystems] = useState<string[]>([]);
  const [topics, setTopics] = useState<string[]>([]); // `${system}\u0000${topic}`
  const [openSystems, setOpenSystems] = useState<string[]>([]);
  const [count, setCount] = useState('');
  const [ids, setIds] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string>();

  if (!questions || !tests) return <TestIndexStatus {...index} />;

  const poolsOf = questionPools(tests);
  const inPool = questions.filter(inPools(poolsOf, pools));
  const bySubject = countBy(inPool, 'subject');
  // Questions with topics also require a topic selection. Older questions without a topic use the system selection.
  const inSubjects = inPool.filter(q => subjectsOf(q).some(subject => subjects.includes(subject)));
  const bySystem = countBy(inSubjects, 'system');
  const inSystems = inSubjects.filter(q => systems.includes(q.system));
  const topicKey = (system: string, topic: string) => `${system}\u0000${topic}`;
  const topicsBySystem = new Map<string, Map<string, number>>();
  for (const q of inSubjects) {
    const topic = q.topic ?? '';
    const m = topicsBySystem.get(q.system) ?? new Map<string, number>();
    m.set(topic, (m.get(topic) ?? 0) + 1);
    topicsBySystem.set(q.system, m);
  }
  for (const [system, counts] of topicsBySystem) {
    if (counts.size === 1 && counts.has('')) topicsBySystem.delete(system);
  }
  const selectedTopics = new Set(topics);
  const availableTopics = systems.flatMap(system =>
    Array.from(topicsBySystem.get(system)?.keys() ?? [], topic => topicKey(system, topic)),
  );
  const allTopicsSelected = availableTopics.every(key => selectedTopics.has(key));
  const chosen = inSystems.filter(q => !topicsBySystem.has(q.system) || selectedTopics.has(topicKey(q.system, q.topic ?? '')));
  const needsTopic = !chosen.length && inSystems.some(q => topicsBySystem.has(q.system));
  const parsed = custom ? parseIds(ids, questions) : { found: [], missing: [] };
  const available = custom ? parsed.found.length : chosen.length;
  const limit = Math.min(available, MAX_BLOCK);
  const countValue = Number(count);
  const validCount = Number.isSafeInteger(countValue) && countValue > 0 && countValue <= limit;
  const n = custom ? (available <= MAX_BLOCK ? available : 0) : validCount ? countValue : 0;

  const allSubjects = [...new Set(questions.flatMap(subjectsOf))].sort();
  const allSystems = [...new Set(questions.map(q => q.system))].sort();
  const generate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!n || generating) return;
    setGenerating(true);
    setError(undefined);
    try {
      const picked = custom ? parsed.found : pick(chosen, n);
      const test = {
        ...createTest({ bankId: bank.id, mode: tutor ? 'tutor' : 'timed', timed, questions: picked }),
        name: nextName(tests),
        pool: custom ? 'Custom' : pools.map(cap).join(', '),
      };
      await db.tests.add(test);
      navigate(`/bank/${bank.id}/test/${test.id}`);
    } catch {
      setError('Could not save the test on this device. Try again.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={generate}
      className="mx-auto max-w-6xl rounded-xl border border-[#e7eaec] bg-white text-sm text-[#3c4a57]"
    >
      <Section title="Test Mode">
        <div className="flex gap-10">
          <Toggle label="Tutor" checked={tutor} onChange={setTutor} />
          <Toggle label="Timed" checked={timed} onChange={setTimed} />
        </div>
      </Section>

      <Section
        title="Question Mode"
        note={
          <span className="text-xs italic text-[#8d99a6]">
            {custom ? 'Matching IDs' : 'In selected pools'} <Badge>{custom ? parsed.found.length : inPool.length}</Badge>
          </span>
        }
      >
        <div className="mb-4 inline-flex rounded-full bg-[#f3f3f4] p-0.5">
          {['Standard', 'Custom'].map(m => (
            <button
              key={m}
              type="button"
              aria-pressed={custom === (m === 'Custom')}
              onClick={() => setCustom(m === 'Custom')}
              className={cn('rounded-full px-5 py-1.5', custom === (m === 'Custom') && 'bg-white shadow')}
            >
              {m}
            </button>
          ))}
        </div>
        {custom ? (
          <div>
            <label htmlFor="ids" className="mb-1 block text-[#8d99a6]">
              Question IDs, separated by commas or spaces
            </label>
            <textarea
              id="ids"
              value={ids}
              onChange={e => setIds(e.target.value)}
              rows={3}
              className="w-full max-w-xl rounded border border-[#e5e6e7] p-2 font-mono text-xs"
              placeholder="sample-0001, sample-0002"
            />
            {!!parsed.missing.length && <p className="mt-1 text-destructive">Not in this bank: {parsed.missing.join(', ')}</p>}
          </div>
        ) : (
          <div className="flex flex-wrap gap-x-10 gap-y-2">
            {POOLS.map(p => (
              <Check
                key={p}
                label={cap(p)}
                count={questions.filter(q => poolsOf(q.id).has(p)).length}
                checked={pools.includes(p)}
                onChange={on => setPools(on ? [...pools, p] : pools.filter(x => x !== p))}
              />
            ))}
          </div>
        )}
      </Section>

      {!custom && (
        <>
          <Section title="Subjects" checkAll={[allSubjects, subjects, setSubjects, bySubject]}>
            <Grid>
              {allSubjects.map(s => (
                <Check
                  key={s}
                  label={s}
                  count={bySubject[s] ?? 0}
                  checked={subjects.includes(s)}
                  onChange={on => setSubjects(on ? [...subjects, s] : subjects.filter(x => x !== s))}
                />
              ))}
            </Grid>
          </Section>

          <Section
            title="Systems"
            note={
              availableTopics.length > 0 && (
                <button
                  type="button"
                  className="ml-auto text-xs font-semibold text-primary hover:underline"
                  onClick={() => setTopics(allTopicsSelected ? [] : availableTopics)}
                >
                  {allTopicsSelected ? 'Clear topics' : 'Select all topics in selected systems'}
                </button>
              )
            }
            checkAll={[
              allSystems,
              systems,
              selected => {
                setSystems(selected);
                setTopics(topics.filter(key => selected.includes(key.split('\u0000')[0])));
                if (!selected.length) setOpenSystems([]); // select-all leaves topic lists closed: big banks have hundreds
              },
              bySystem,
            ]}
          >
            <Grid>
              {allSystems.map(s => (
                <div key={s} className="min-w-0">
                  <div className="flex items-center gap-1">
                    <Check
                      label={s}
                      count={bySystem[s] ?? 0}
                      checked={systems.includes(s)}
                      onChange={on => {
                        setSystems(on ? [...systems, s] : systems.filter(x => x !== s));
                        if (on && topicsBySystem.has(s) && !openSystems.includes(s)) setOpenSystems([...openSystems, s]);
                        if (!on) setTopics(topics.filter(k => !k.startsWith(`${s}\u0000`)));
                      }}
                    />
                    {topicsBySystem.has(s) && (
                      <button
                        type="button"
                        aria-label={`${openSystems.includes(s) ? 'Hide' : 'Show'} ${s} topics`}
                        aria-expanded={openSystems.includes(s)}
                        onClick={() =>
                          setOpenSystems(openSystems.includes(s) ? openSystems.filter(x => x !== s) : [...openSystems, s])
                        }
                        className="ml-auto grid size-7 shrink-0 place-items-center rounded text-[#8d99a6] hover:bg-[#f3f3f4]"
                      >
                        {openSystems.includes(s) ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                      </button>
                    )}
                  </div>
                  {openSystems.includes(s) && (
                    <div className="mt-1.5 mb-2 space-y-1.5 border-l-2 border-[#e7eaec] pl-5">
                      {[...(topicsBySystem.get(s) ?? [])]
                        .sort(([a], [b]) => a.localeCompare(b))
                        .map(([t, n]) => {
                          const k = topicKey(s, t);
                          return (
                            <Check
                              key={k}
                              label={t || 'Uncategorized'}
                              count={n}
                              checked={topics.includes(k)}
                              onChange={on => {
                                setTopics(on ? [...topics, k] : topics.filter(x => x !== k));
                                if (on && !systems.includes(s)) setSystems([...systems, s]);
                              }}
                            />
                          );
                        })}
                    </div>
                  )}
                </div>
              ))}
            </Grid>
          </Section>

          <Section title="No. of Questions">
            <div className="flex items-center gap-3">
              <input
                type="number"
                aria-label="Number of questions"
                min={1}
                max={limit}
                value={count}
                aria-invalid={count !== '' && !validCount}
                onChange={e => setCount(e.target.value)}
                aria-describedby="question-limit"
                className="w-24 rounded border border-[#e5e6e7] bg-[#f3f3f4] px-2 py-1 text-center"
              />
              <span id="question-limit">
                Available <Badge>{available}</Badge>
                <span className="ml-2 text-muted-foreground">Max {MAX_BLOCK} per block</span>
              </span>
            </div>
          </Section>
        </>
      )}

      <div className="bg-[#f3f3f4] px-5 py-6">
        {error && (
          <p role="alert" className="mb-2 text-destructive">
            {error}
          </p>
        )}
        {!n && (custom ? available > MAX_BLOCK : true) && (
          <p className="mb-2 text-muted-foreground">
            {custom
              ? `A block can have at most ${MAX_BLOCK} questions.`
              : !subjects.length
                ? 'Pick at least one subject.'
                : !systems.length
                  ? 'Pick at least one system.'
                  : needsTopic
                    ? 'Pick at least one topic.'
                    : available
                      ? `Enter a question count from 1 to ${limit}.`
                      : 'No questions match. Change the question mode or filters.'}
          </p>
        )}
        <button
          type="submit"
          disabled={!n || generating}
          className="rounded bg-primary px-5 py-2 text-xs font-semibold uppercase text-white hover:bg-primary/90 disabled:opacity-40"
        >
          {generating ? 'Creating test…' : 'Generate Test'}
        </button>
      </div>
    </form>
  );
}

function TestIndexStatus({ error, retry }: ReturnType<typeof useQuestionIndex>) {
  return error ? (
    <div role="alert" className="mx-auto max-w-6xl rounded-xl border bg-white p-5">
      <p className="mb-3 text-destructive">Could not load the question list.</p>
      <button type="button" onClick={retry} className="font-semibold text-primary underline">
        Try again
      </button>
    </div>
  ) : (
    <PageSkeleton stats={false} />
  );
}

const Badge = ({ children }: { children: ReactNode }) => (
  <span className="ml-1 rounded-full border border-primary px-1.5 text-[11px] text-primary not-italic">{children}</span>
);

/** Most questions in one block. */
const MAX_BLOCK = 50;

const Grid = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-x-10 gap-y-2 pl-4 sm:grid-cols-2">{children}</div>
);

function Section({
  title,
  note,
  checkAll,
  children,
}: {
  title: string;
  note?: ReactNode;
  checkAll?: [string[], string[], (v: string[]) => void, Record<string, number>];
  children: ReactNode;
}) {
  let head: ReactNode = <h2 className="font-semibold">{title}</h2>;
  if (checkAll) {
    const [all, chosen, set, counts] = checkAll;
    const usable = all.filter(x => counts[x]);
    head = (
      <Check
        label={<span className="font-semibold">{title}</span>}
        checked={usable.length ? usable.every(x => chosen.includes(x)) : !!chosen.length}
        disabled={!usable.length && !chosen.length}
        onChange={on => set(on ? usable : [])}
      />
    );
  }
  return (
    <section className="border-b border-[#e7eaec] px-5 py-5">
      <div className="mb-4 flex items-center gap-3">
        {head}
        {note}
      </div>
      {children}
    </section>
  );
}

function Check({
  label,
  count,
  checked,
  disabled = count === 0 && !checked,
  onChange,
}: {
  label: ReactNode;
  count?: number;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className={cn('flex cursor-pointer items-center gap-2', disabled && 'cursor-default opacity-50')}>
      <span className="grid size-4 shrink-0 place-items-center">
        <input
          type="checkbox"
          className="peer col-start-1 row-start-1 size-full cursor-inherit appearance-none rounded-[3px] border-2 border-[#b6bcc2] checked:border-primary checked:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          checked={checked && !disabled}
          disabled={disabled}
          onChange={e => onChange(e.target.checked)}
        />
        <CheckIcon
          aria-hidden="true"
          className="pointer-events-none col-start-1 row-start-1 hidden size-3 text-primary-foreground peer-checked:block"
          strokeWidth={3}
        />
      </span>
      {label}
      {count !== undefined && <Badge>{count}</Badge>}
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <span className="flex items-center gap-2">
      <Switch id={label} checked={checked} onCheckedChange={onChange} className="data-[state=checked]:bg-primary" />
      <label htmlFor={label} className="cursor-pointer">
        {label}
      </label>
    </span>
  );
}
