import { useLiveQuery } from 'dexie-react-hooks';
import { Check as CheckIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useNavigate } from 'react-router';
import { useBank } from '@/app/bank-shell';
import { Switch } from '@/components/ui/switch';
import { createTest } from '@/features/player/test-model';
import { type QuestionMeta, useIndex } from '@/lib/content';
import { db } from '@/lib/db';
import { cn } from '@/lib/utils';
import { countBy, inPools, nextName, POOLS, type Pool, parseIds, pick, questionPools, subjectsOf } from './pools';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function CreateTestPage() {
  const bank = useBank();
  return bank.testMode === 'forms' ? <FormTests /> : <QuestionBankTests />;
}

function FormTests() {
  const bank = useBank();
  const questions = useIndex(bank.id);
  const navigate = useNavigate();
  const [tutor, setTutor] = useState(true);
  const [timed, setTimed] = useState(false);
  const [starting, setStarting] = useState(false);
  if (!questions) return null;
  const forms = new Map<string, QuestionMeta[]>();
  for (const question of questions) {
    const form = forms.get(question.subject);
    if (form) form.push(question);
    else forms.set(question.subject, [question]);
  }
  const start = async (name: string, form: QuestionMeta[]) => {
    setStarting(true);
    try {
      const test = {
        ...createTest({ bankId: bank.id, mode: tutor ? 'tutor' : 'timed', timed, questions: form }),
        name,
        pool: name,
      };
      await db.tests.add(test);
      navigate(`/bank/${bank.id}/test/${test.id}`);
    } finally {
      setStarting(false);
    }
  };
  return (
    <div className="mx-auto max-w-6xl rounded-xl border border-[#e7eaec] bg-white text-sm text-[#3c4a57]">
      <Section title="Test mode">
        <div className="flex gap-10">
          <Toggle label="Tutor" checked={tutor} onChange={setTutor} />
          <Toggle label="Timed" checked={timed} onChange={setTimed} />
        </div>
      </Section>
      <Section title="Choose a form">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...forms]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([name, items]) => {
              const ordered = [...items].sort((a, b) => (a.form_position ?? 0) - (b.form_position ?? 0));
              const complete = ordered.every((q, i) => q.form_position === i + 1);
              return (
                <button
                  key={name}
                  type="button"
                  disabled={starting || !complete}
                  onClick={() => void start(name, ordered)}
                  className="flex justify-between gap-3 rounded border p-4 text-left hover:bg-muted disabled:opacity-50"
                >
                  <span className="font-semibold">{name}</span>
                  <span>{complete ? `${items.length} questions` : 'Form unavailable'}</span>
                </button>
              );
            })}
        </div>
      </Section>
    </div>
  );
}

function QuestionBankTests() {
  const bank = useBank();
  const navigate = useNavigate();
  const questions = useIndex(bank.id);
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).toArray(), [bank.id]);

  const [tutor, setTutor] = useState(true);
  const [timed, setTimed] = useState(false);
  const [custom, setCustom] = useState(false);
  const [pools, setPools] = useState<Pool[]>(['unused']);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [systems, setSystems] = useState<string[]>([]);
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState('');
  const [ids, setIds] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string>();

  if (!questions || !tests) return null;

  const poolsOf = questionPools(tests);
  const inPool = questions.filter(inPools(poolsOf, pools));
  const bySubject = countBy(inPool, 'subject');
  const inSubjects = inPool.filter(q => subjectsOf(q).some(subject => subjects.includes(subject)));
  const bySystem = countBy(inSubjects, 'system');
  const inSystems = inSubjects.filter(q => systems.includes(q.system));
  const byTopic = countBy(inSystems, 'topic');
  const selectedTopic = byTopic[topic] ? topic : '';
  const chosen = selectedTopic ? inSystems.filter(q => q.topic === selectedTopic) : inSystems;
  const parsed = parseIds(ids, questions);
  const available = custom ? parsed.found.length : chosen.length;
  const countValue = Number(count);
  const validCount = Number.isSafeInteger(countValue) && countValue > 0 && countValue <= available;
  const n = custom ? available : validCount ? countValue : 0;

  const allSubjects = [...new Set(questions.flatMap(subjectsOf))].sort();
  const allSystems = [...new Set(questions.map(q => q.system))].sort();
  // Changing an upper filter drops choices below it that no longer have questions.
  const setSubjectsAndPrune = (next: string[]) => {
    setSubjects(next);
    const left = new Set(inPool.filter(q => subjectsOf(q).some(subject => next.includes(subject))).map(q => q.system));
    setSystems(s => s.filter(x => left.has(x)));
  };

  const generate = async () => {
    if (n === 0 || generating) return;
    setGenerating(true);
    setError(undefined);
    const picked = custom ? parsed.found : pick(chosen, n);
    const test = {
      ...createTest({ bankId: bank.id, mode: tutor ? 'tutor' : 'timed', timed, questions: picked }),
      name: nextName(tests),
      pool: custom ? 'Custom' : pools.map(cap).join(', '),
    };
    try {
      await db.tests.add(test);
      navigate(`/bank/${bank.id}/test/${test.id}`);
    } catch {
      setError('Could not save the test. Try again.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl rounded-xl border border-[#e7eaec] bg-white text-sm text-[#3c4a57]">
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
            Total Available <Badge>{custom ? parsed.found.length : inPool.length}</Badge>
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
          <Section title="Subjects" checkAll={[allSubjects, subjects, setSubjectsAndPrune, bySubject]}>
            <Grid>
              {allSubjects.map(s => (
                <Check
                  key={s}
                  label={s}
                  count={bySubject[s] ?? 0}
                  checked={subjects.includes(s)}
                  onChange={on => setSubjectsAndPrune(on ? [...subjects, s] : subjects.filter(x => x !== s))}
                />
              ))}
            </Grid>
          </Section>

          <Section title="Systems" checkAll={[allSystems, systems, setSystems, bySystem]}>
            <Grid>
              {allSystems.map(s => (
                <Check
                  key={s}
                  label={s}
                  count={bySystem[s] ?? 0}
                  checked={systems.includes(s)}
                  onChange={on => setSystems(on ? [...systems, s] : systems.filter(x => x !== s))}
                />
              ))}
            </Grid>
          </Section>

          {Object.keys(byTopic).length > 0 && (
            <Section title="Topic">
              <select
                aria-label="Topic"
                value={selectedTopic}
                onChange={e => setTopic(e.target.value)}
                className="max-w-full rounded border px-3 py-2"
              >
                <option value="">All topics</option>
                {Object.keys(byTopic)
                  .sort()
                  .map(name => (
                    <option key={name} value={name}>
                      {name} ({byTopic[name]})
                    </option>
                  ))}
              </select>
            </Section>
          )}

          <Section title="No. of Questions">
            <div className="flex items-center gap-3">
              <input
                type="number"
                aria-label="Number of questions"
                min={1}
                max={available}
                value={count}
                aria-invalid={count !== '' && !validCount}
                onChange={e => setCount(e.target.value)}
                className="w-16 rounded border border-[#e5e6e7] bg-[#f3f3f4] px-2 py-1 text-center"
              />
              Available to select <Badge>{available}</Badge>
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
        {!custom && !n && (
          <p className="mb-2 text-muted-foreground">
            {available
              ? `Enter a question count from 1 to ${available}.`
              : 'Select subjects and systems with available questions.'}
          </p>
        )}
        <button
          type="button"
          disabled={!n || generating}
          onClick={generate}
          className="rounded bg-primary px-5 py-2 text-xs font-semibold uppercase text-white hover:bg-primary/90 disabled:opacity-40"
        >
          {generating ? 'Creating test…' : 'Generate Test'}
        </button>
      </div>
    </div>
  );
}

const Badge = ({ children }: { children: ReactNode }) => (
  <span className="ml-1 rounded-full border border-primary px-1.5 text-[11px] text-primary not-italic">{children}</span>
);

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
        checked={!!usable.length && usable.every(x => chosen.includes(x))}
        disabled={!usable.length}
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
  disabled = count === 0,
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
      <span className="relative grid size-4 shrink-0 place-items-center">
        <input
          type="checkbox"
          className="peer size-full cursor-inherit appearance-none rounded-[3px] border-2 border-[#b6bcc2] checked:border-primary checked:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          checked={checked && !disabled}
          disabled={disabled}
          onChange={e => onChange(e.target.checked)}
        />
        <CheckIcon
          aria-hidden="true"
          className="pointer-events-none absolute hidden size-3 text-primary-foreground peer-checked:block"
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
