import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarCheck2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  EllipsisVertical,
  Filter,
  GripVertical,
  Pencil,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { type DragEvent, type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { nbmeBank, useBank } from '@/app/bank-shell';
import { PageSkeleton, Skeleton } from '@/components/skeleton';
import { Donut } from '@/components/stats';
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAccount } from '@/lib/account';
import { banks, loadIndex } from '@/lib/content';
import { db, type Plan, type Task } from '@/lib/db';
import { addDays, dayOf, days, examDates, hoursFrom, isCatchUp, MIN_PER_Q, plannedQuestions, progress } from '@/lib/planner';
import { useBackupReady } from '@/lib/sync';
import { cn } from '@/lib/utils';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
type Kind = Task['type'];
/** Each task type: its tag colours, the unit of its amount and the page that starts it. */
const TYPES: Record<Kind, { label: string; color: string; bg: string; unit: string; page?: string }> = {
  questions: { label: 'Practice Questions', color: '#e4609f', bg: '#fbd5e7', unit: 'Qs', page: 'create' },
  exam: { label: 'NBME Exam', color: '#7a5af5', bg: '#e5ddff', unit: 'Qs', page: 'nbme' },
  flashcards: { label: 'Review Flashcards', color: '#ee9b2f', bg: '#fde2bd', unit: 'Cards', page: 'flashcards' },
  reading: { label: 'Medical Library', color: '#3a95dd', bg: '#d2e8f9', unit: 'mins', page: 'library' },
  other: { label: 'Other', color: '#6fbb5d', bg: '#d8efd2', unit: 'mins' },
};
const ORDER: Kind[] = ['exam', 'questions', 'flashcards', 'reading', 'other'];
type Draft = Omit<Plan, 'id' | 'bankId' | 'updatedAt'>;
type View = 'day' | 'week' | 'month';
type Status = 'all' | 'complete' | 'incomplete' | 'overdue';

const date = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00`).toLocaleDateString('en-US', o);
const fmt = (d: string) => date(d, { month: 'short', day: '2-digit', year: 'numeric' });
/** "12 hrs, 18 mins", "16 hrs", "07 mins"; short: "12h 18m". */
export const duration = (mins: number, short = false) => {
  const h = Math.floor(Math.round(mins) / 60);
  const m = Math.round(mins) % 60;
  if (short) return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ') || '0m';
  return [h && `${h} hr${h > 1 ? 's' : ''}`, (m || !h) && `${String(m).padStart(2, '0')} mins`].filter(Boolean).join(', ');
};
const minutes = (plan: Plan, type: Kind, amount = 0) =>
  type === 'questions'
    ? amount * (plan.minPerQ ?? MIN_PER_Q)
    : type === 'exam'
      ? amount * 1.5 + 60 // about 90 s a question, plus breaks between blocks
      : type === 'flashcards'
        ? amount / (plan.cardsPerMin || 2)
        : amount;

/** Banks a plan's question targets can cover: every question bank the student can open (not the NBME forms). */
const studyBanks = (access: ReturnType<typeof useAccount.getState>['access']) =>
  banks.filter(b => b.testMode !== 'forms' && access[b.id]?.state !== 'locked');

/** Questions in the given banks and the tests taken in them. */
function useCoverage(ids: string[]) {
  const key = ids.join(',');
  const [total, setTotal] = useState<{ key: string; n: number }>();
  useEffect(() => {
    Promise.allSettled(
      key
        .split(',')
        .filter(Boolean)
        .map(id => loadIndex(id)),
    ).then(r => setTotal({ key, n: r.reduce((n, x) => n + (x.status === 'fulfilled' ? x.value.length : 0), 0) }));
  }, [key]);
  const tests = useLiveQuery(() => db.tests.where('bankId').anyOf(key.split(',')).toArray(), [key]);
  return total?.key === key && tests ? { total: total.n, tests } : undefined;
}

/** NBME forms (name → number of questions), in form order; empty when there is no NBME bank. */
function useForms() {
  const id = nbmeBank()?.id;
  const [forms, setForms] = useState<Map<string, number>>();
  useEffect(() => {
    if (!id) return setForms(new Map());
    loadIndex(id).then(
      qs => {
        const m = new Map<string, number>();
        for (const q of qs) m.set(q.subject, (m.get(q.subject) ?? 0) + 1);
        setForms(new Map([...m].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))));
      },
      () => setForms(new Map()),
    );
  }, [id]);
  return forms;
}

/** Replaces the plan's open exam tasks with the chosen forms spread over the plan; finished exams stay put. */
function scheduleExams(d: Draft, forms: Map<string, number>): Draft {
  const keep = (d.tasks ?? []).filter(t => t.type !== 'exam' || t.done);
  const taken = new Set(keep.filter(t => t.type === 'exam').map(t => t.title));
  const todo = (d.exams ?? []).filter(f => !taken.has(f) && forms.has(f));
  const dates = examDates({ ...d, tasks: keep }, todo.length);
  return {
    ...d,
    tasks: [
      ...keep,
      ...dates.map((date, i) => ({
        id: crypto.randomUUID(),
        date,
        type: 'exam' as const,
        title: todo[i] as string,
        amount: forms.get(todo[i] as string),
      })),
    ],
  };
}

/** One row in the planner: a task the student made, or the flexible plan's question target for a day. */
type Item = {
  id: string;
  date: string;
  type: Kind;
  title: string;
  amount?: number;
  mins: number;
  done: boolean;
  late: boolean;
  task?: Task;
};

/** Everything the planner page and the dashboard widget need. */
export function usePlanToday(bankId: string) {
  // On a new device, wait for the saved plan to arrive before offering to make one.
  const ready = useBackupReady(bankId);
  const plan = useLiveQuery(async () => (await db.plans.get(bankId)) ?? null, [bankId]);
  const live = plan && !plan.deleted ? plan : null;
  const coverage = useCoverage(live?.banks?.length ? live.banks : [bankId]);
  if (!ready || !coverage || plan === undefined) return undefined;
  const today = dayOf(Date.now());
  const { done, left } = progress(coverage.tests, coverage.total, today);
  const target = live ? plannedQuestions(live, done, left, today) : new Map<string, number>();
  const base = { plan: live, today, done, left, total: coverage.total, target };
  return { ...base, itemsOn: (d: string) => itemsOn(base, d) };
}
type Base = Omit<NonNullable<ReturnType<typeof usePlanToday>>, 'itemsOn'>;

function itemsOn({ plan, today, done, target }: Base, d: string): Item[] {
  if (!plan) return [];
  const out: Item[] = [];
  // Flexible plans: today and later show the day's question target; past days show what was done.
  const q = d >= today ? (target.get(d) ?? 0) : 0;
  const n = done.get(d) ?? 0;
  if (plan.kind !== 'custom' && (q > 0 || (d < today && n > 0)))
    out.push({
      id: `q-${d}`,
      date: d,
      type: 'questions',
      title: 'Practice Questions',
      amount: q || n,
      mins: minutes(plan, 'questions', q || n),
      done: d < today || n >= q,
      late: false,
    });
  for (const task of plan.tasks ?? [])
    if (task.date === d)
      out.push({
        id: task.id,
        date: d,
        type: task.type,
        title: task.title || TYPES[task.type].label,
        amount: task.amount,
        mins: minutes(plan, task.type, task.amount),
        done: !!task.done,
        late: !task.done && d < today,
        task,
      });
  return out.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
}

const saveTasks = (plan: Plan, tasks: Task[]) => db.plans.put({ ...plan, tasks, updatedAt: Date.now() });
const patch = (plan: Plan, ids: string[], change: Partial<Task>) =>
  saveTasks(
    plan,
    (plan.tasks ?? []).map(x => (ids.includes(x.id) ? { ...x, ...change } : x)),
  );
// Drag a task the student made onto another day to move it there (week, day and month views).
const MIME = 'application/x-plan-task';
const HOVER = 'bg-[#eaf3fd]';
const dragTask = (id: string) => ({
  draggable: true,
  onDragStart: (e: DragEvent) => {
    e.dataTransfer.setData(MIME, id);
    e.dataTransfer.effectAllowed = 'move';
  },
});
const dropDay = (plan: Plan, d: string) => ({
  onDragOver: (e: DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes(MIME)) return;
    e.preventDefault();
    e.currentTarget.classList.add(HOVER);
  },
  onDragLeave: (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.classList.remove(HOVER);
  },
  onDrop: (e: DragEvent<HTMLElement>) => {
    e.currentTarget.classList.remove(HOVER);
    const id = e.dataTransfer.getData(MIME);
    if (!id) return;
    e.preventDefault();
    patch(plan, [id], { date: d });
  },
});
const overdueOf = (t: Base) => (t.plan?.tasks ?? []).filter(x => !x.done && x.date < t.today);

export function PlannerPage() {
  const bank = useBank();
  const t = usePlanToday(bank.id);
  const [draft, setDraft] = useState<Draft>();
  const [kind, setKind] = useState<'flexible' | 'custom'>();
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState<Task>();
  const [view, setView] = useState<View>('week');
  const [cursor, setCursor] = useState(dayOf(Date.now()));
  const [types, setTypes] = useState<Kind[]>(ORDER);
  const [status, setStatus] = useState<Status>('all');
  const [overdueOpen, setOverdueOpen] = useState(false);
  const [moving, setMoving] = useState<string>();
  const [closed, setClosed] = useState<string[]>([]);
  if (!t) return <PageSkeleton stats={false} />;
  const { plan, today } = t;

  if (draft || !plan) {
    if (!draft)
      return (
        <ChoosePlan
          left={t.left}
          kind={kind}
          onKind={setKind}
          onStart={() =>
            kind &&
            // Starts blank, as in UWorld: the student fills in every choice.
            setDraft({
              kind,
              start: '',
              end: '',
              hours: [0, 0, 0, 0, 0, 0, 0],
              off: [],
              minPerQ: MIN_PER_Q,
              cardsPerMin: 2,
              catchUp: 0,
              banks: [],
              exams: [],
              tasks: [],
            })
          }
        />
      );
    return (
      <Setup
        draft={draft}
        left={t.left}
        today={today}
        onChange={setDraft}
        onCancel={() => setDraft(undefined)}
        onSave={(final: Draft) => {
          db.plans.put({ ...plan, ...final, id: bank.id, bankId: bank.id, deleted: false, updatedAt: Date.now() });
          setDraft(undefined);
        }}
        bankId={bank.id}
        editing={!!plan}
      />
    );
  }

  const tasks = plan.tasks ?? [];
  const overdue = overdueOf(t);
  const newTask = (d: string): Task => ({ id: crypto.randomUUID(), date: d, type: 'questions', title: '', amount: 20 });
  const shown = (d: string) =>
    t
      .itemsOn(d)
      .filter(
        x =>
          types.includes(x.type) &&
          (status === 'all' ||
            (status === 'complete' && x.done) ||
            (status === 'incomplete' && !x.done) ||
            (status === 'overdue' && x.late)),
      );
  const step = (n: number) =>
    setCursor(c => {
      if (view === 'day') return addDays(c, n);
      if (view === 'week') return addDays(c, 7 * n);
      const d = new Date(`${c.slice(0, 7)}-01T12:00`);
      d.setMonth(d.getMonth() + n);
      return dayOf(d.getTime());
    });
  const weekStart = addDays(cursor, -new Date(`${cursor}T12:00`).getDay());
  const dayProps: DayProps = {
    plan,
    today,
    bankId: bank.id,
    items: shown,
    onEdit: setEditing,
    onAdd: (d: string) => setEditing(newTask(d)),
    onMove: setMoving,
  };

  return (
    <div className="mx-auto max-w-6xl text-[#3c4a57]">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setCursor(today)}>
          Today
        </Button>
        <button type="button" aria-label="Previous" onClick={() => step(-1)} className="p-1.5">
          <ChevronLeft className="size-4" />
        </button>
        <button type="button" aria-label="Next" onClick={() => step(1)} className="p-1.5">
          <ChevronRight className="size-4" />
        </button>
        <span className="text-lg">
          {view === 'day'
            ? date(cursor, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
            : `${date(cursor, { month: 'long' })}, ${cursor.slice(0, 4)}`}
        </span>
        <span className="ml-auto" />
        <Button variant="outline" size="sm" onClick={() => setOverdueOpen(true)}>
          Overdue Tasks
          {overdue.length > 0 && (
            <span className="grid size-5 place-items-center rounded-full bg-incorrect text-[11px] text-white">
              {overdue.length}
            </span>
          )}
        </Button>
        <select
          aria-label="View"
          value={view}
          onChange={e => setView(e.target.value as View)}
          className="h-8 rounded-md border bg-white px-2 text-sm"
        >
          <option value="day">Day View</option>
          <option value="week">Week View</option>
          <option value="month">Month View</option>
        </select>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm">
              <Filter /> Filter
              {(types.length < ORDER.length || status !== 'all') && <span className="size-1.5 rounded-full bg-primary" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Task Type</DropdownMenuLabel>
            {ORDER.map(k => (
              <DropdownMenuCheckboxItem
                key={k}
                checked={types.includes(k)}
                onSelect={e => e.preventDefault()}
                onCheckedChange={on => setTypes(on ? [...types, k] : types.filter(x => x !== k))}
              >
                {TYPES[k].label}
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Task Status</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={status} onValueChange={v => setStatus(v as Status)}>
              {(['all', 'complete', 'incomplete', 'overdue'] as const).map(s => (
                <DropdownMenuRadioItem key={s} value={s} className="capitalize">
                  {s}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Plan settings">
              <Settings />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditing(newTask(cursor))}>
              <Plus /> Add Task
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setDraft(plan)}>Manage Plan Settings</DropdownMenuItem>
            <DropdownMenuItem className="text-incorrect" onSelect={() => setDeleting(true)}>
              Delete Plan
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <p className="mb-3 text-xs text-[#8d99a6]">
        {plan.kind === 'custom' ? 'Custom' : 'Flexible'} Study Plan · {fmt(plan.start)} – {fmt(plan.end)}
      </p>

      {view === 'month' ? (
        <MonthView cursor={cursor} {...dayProps} />
      ) : (
        <section className="rounded-md bg-white px-4 py-2 shadow-sm">
          {(view === 'day' ? [cursor] : Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))).map(d => (
            <DayBlock
              key={d}
              d={d}
              {...dayProps}
              open={!closed.includes(d)}
              onToggle={() => setClosed(c => (c.includes(d) ? c.filter(x => x !== d) : [...c, d]))}
            />
          ))}
        </section>
      )}

      <OverdueDialog open={overdueOpen} onClose={() => setOverdueOpen(false)} plan={plan} tasks={overdue} today={today} />
      <MoveDialog
        from={moving}
        onClose={() => setMoving(undefined)}
        onMove={to =>
          patch(
            plan,
            tasks.filter(x => x.date === moving && !x.done).map(x => x.id),
            { date: to },
          )
        }
      />
      <TaskDialog
        task={editing}
        exists={!!editing && tasks.some(x => x.id === editing.id)}
        onClose={() => setEditing(undefined)}
        onSave={task => saveTasks(plan, [...tasks.filter(x => x.id !== task.id), task])}
        onDelete={task =>
          saveTasks(
            plan,
            tasks.filter(x => x.id !== task.id),
          )
        }
      />
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete plan</AlertDialogTitle>
            <AlertDialogDescription>
              Delete your study plan and its tasks? Your tests and progress are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => db.plans.put({ ...plan, deleted: true, updatedAt: Date.now() })}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

type DayProps = {
  plan: Plan;
  today: string;
  bankId: string;
  items(d: string): Item[];
  onEdit(task: Task): void;
  onAdd(d: string): void;
  onMove(d: string): void;
};

const dayNote = (plan: Plan, d: string) =>
  d < plan.start || d > plan.end ? '' : plan.off.includes(d) ? 'Day off' : isCatchUp(plan, d) ? 'Catch-up day' : '';

/** The ⋮ menu of a day: add a task, mark all done, move all. */
function DayMenu({
  plan,
  d,
  items,
  onAdd,
  onMove,
}: { plan: Plan; d: string; items: Item[] } & Pick<DayProps, 'onAdd' | 'onMove'>) {
  const mine = items.filter(x => x.task && !x.done).map(x => x.id);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`Actions for ${fmt(d)}`} className="rounded p-0.5 text-[#8d99a6] hover:bg-[#f1f3f5]">
          <EllipsisVertical className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onAdd(d)}>
          <Plus /> Add Task
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!mine.length} onSelect={() => patch(plan, mine, { done: true })}>
          Mark All as Complete
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!mine.length} onSelect={() => onMove(d)}>
          Move All Tasks
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A day in the week or day view: a header with its total time and menu, then its task rows. */
function DayBlock({ d, open, onToggle, ...p }: DayProps & { d: string; open: boolean; onToggle(): void }) {
  const items = p.items(d);
  const total = items.reduce((s, x) => s + x.mins, 0);
  const note = dayNote(p.plan, d);
  return (
    <div className="border-b border-[#eef0f2] py-3 transition-colors last:border-0" {...dropDay(p.plan, d)}>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={open ? 'Collapse day' : 'Expand day'} onClick={onToggle} className="p-1">
          <ChevronDown className={cn('size-4 transition-transform', !open && '-rotate-90')} />
        </button>
        <span className={cn('grid size-7 place-items-center rounded-full text-base', d === p.today && 'bg-[#1e88e5] text-white')}>
          {Number(d.slice(8))}
        </span>
        <span className="font-semibold">{date(d, { weekday: 'long' })}</span>
        {note && <span className="rounded bg-[#f1f3f5] px-2 py-0.5 text-xs text-[#8d99a6]">{note}</span>}
        <span className="ml-auto text-sm">{total > 0 && duration(total)}</span>
        <DayMenu plan={p.plan} d={d} items={items} onAdd={p.onAdd} onMove={p.onMove} />
      </div>
      {open && items.length > 0 && (
        <ul className="mt-1 pl-8">
          {items.map(x => (
            <TaskRow key={x.id} item={x} plan={p.plan} bankId={p.bankId} onEdit={p.onEdit} />
          ))}
        </ul>
      )}
    </div>
  );
}

const Tag = ({ type }: { type: Kind }) => (
  <span
    className="rounded px-1.5 py-0.5 text-[11px] whitespace-nowrap text-[#4b3f46]"
    style={{ background: TYPES[type].bg, border: `1px solid ${TYPES[type].color}66` }}
  >
    {TYPES[type].label}
  </span>
);
const amountOf = (type: Kind, amount?: number) =>
  amount && (type === 'questions' || type === 'flashcards') ? `${amount} ${TYPES[type].unit}` : '';

/** One task: check circle (red when overdue), title (opens the task), type tag, amount and time. */
function TaskRow({
  item,
  plan,
  bankId,
  onEdit,
}: { item: Item } & Pick<DayProps, 'plan' | 'bankId'> & { onEdit?(task: Task): void }) {
  const page = TYPES[item.type].page;
  const title = <span className={cn('block truncate', item.done && 'text-[#8d99a6] line-through')}>{item.title}</span>;
  return (
    <li
      className={cn(
        'group relative flex items-center gap-3 rounded px-2 py-1.5 text-sm hover:bg-[#f8f9fa]',
        item.task && onEdit && 'cursor-grab active:cursor-grabbing',
      )}
      {...(item.task && onEdit ? dragTask(item.id) : {})}
    >
      {item.task && onEdit && (
        <GripVertical className="absolute -left-4 size-3.5 text-[#b8c0c8] opacity-0 group-hover:opacity-100" />
      )}
      <button
        type="button"
        disabled={!item.task}
        aria-label={item.done ? 'Mark not complete' : 'Mark complete'}
        title={item.task ? undefined : 'Done once you use these questions'}
        onClick={() => item.task && patch(plan, [item.id], { done: !item.done })}
      >
        <CircleCheck
          className={cn('size-[18px]', item.done ? 'text-correct' : item.late ? 'text-incorrect' : 'text-[#6aa9e9]')}
          fill={item.done ? 'currentColor' : 'none'}
          stroke={item.done ? 'white' : 'currentColor'}
        />
      </button>
      {page ? (
        <Link to={`/bank/${bankId}/${page}`} className="min-w-0 flex-1 hover:text-primary">
          {title}
        </Link>
      ) : (
        <button type="button" onClick={() => item.task && onEdit?.(item.task)} className="min-w-0 flex-1 text-left">
          {title}
        </button>
      )}
      {item.task && onEdit && (
        <button
          type="button"
          aria-label="Edit task"
          onClick={() => item.task && onEdit(item.task)}
          className="opacity-0 group-hover:opacity-100 focus:opacity-100"
        >
          <Pencil className="size-3.5 text-[#8d99a6]" />
        </button>
      )}
      <Tag type={item.type} />
      <span className="hidden w-20 text-right text-[#8d99a6] sm:block">{amountOf(item.type, item.amount)}</span>
      <span className="w-28 text-right text-[#8d99a6]">{duration(item.mins)}</span>
    </li>
  );
}

function MonthView({ cursor, ...p }: DayProps & { cursor: string }) {
  const first = `${cursor.slice(0, 7)}-01`;
  const lead = new Date(`${first}T12:00`).getDay();
  const next = new Date(`${first}T12:00`);
  next.setMonth(next.getMonth() + 1);
  const month = days(first, addDays(dayOf(next.getTime()), -1));
  return (
    <section className="overflow-hidden rounded-md bg-white shadow-sm">
      <div className="grid grid-cols-7 border-b text-[11px] font-semibold text-[#8d99a6] uppercase">
        {WEEKDAYS.map(w => (
          <div key={w} className="px-2 py-2">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: lead }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: blank cells before the 1st have no identity
          <div key={i} className="min-h-28 border-r border-b border-[#eef0f2] bg-[#fafbfc]" />
        ))}
        {month.map(({ date: d }) => {
          const items = p.items(d);
          const total = items.reduce((s, x) => s + x.mins, 0);
          return (
            <div
              key={d}
              className="min-h-28 min-w-0 border-r border-b border-[#eef0f2] p-1.5 text-xs transition-colors"
              {...dropDay(p.plan, d)}
            >
              <div className="flex items-center gap-1">
                <DayMenu plan={p.plan} d={d} items={items} onAdd={p.onAdd} onMove={p.onMove} />
                <span
                  className={cn(
                    'grid size-6 place-items-center rounded-full text-sm',
                    d === p.today && 'bg-[#1e88e5] text-white',
                  )}
                >
                  {Number(d.slice(8))}
                </span>
                <span className="ml-auto truncate text-[10px] text-[#8d99a6]">
                  {total > 0 ? duration(total, true) : dayNote(p.plan, d)}
                </span>
              </div>
              <ul className="mt-1 space-y-0.5">
                {items.map(x => {
                  const cls = cn(
                    'block w-full truncate border-l-[3px] pl-1.5 text-left',
                    x.done && 'text-[#8d99a6] line-through',
                    x.late && 'text-incorrect',
                  );
                  const style = { borderColor: TYPES[x.type].color };
                  return (
                    <li key={x.id}>
                      {x.task ? (
                        <button
                          type="button"
                          onClick={() => x.task && p.onEdit(x.task)}
                          className={cn(cls, 'cursor-grab')}
                          style={style}
                          {...dragTask(x.id)}
                        >
                          {x.title}
                        </button>
                      ) : (
                        <Link to={`/bank/${p.bankId}/${TYPES[x.type].page}`} className={cls} style={style}>
                          {x.title}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function OverdueDialog({
  open,
  onClose,
  plan,
  tasks,
  today,
}: {
  open: boolean;
  onClose(): void;
  plan: Plan;
  tasks: Task[];
  today: string;
}) {
  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="font-sans sm:max-w-3xl">
        <DialogHeader className="flex-row items-center gap-3 pr-8">
          <DialogTitle className="font-normal">Overdue Tasks</DialogTitle>
          <button
            type="button"
            disabled={!tasks.length}
            onClick={() =>
              patch(
                plan,
                tasks.map(x => x.id),
                { done: true },
              )
            }
            className="ml-auto flex items-center gap-1 text-sm text-primary disabled:opacity-40"
          >
            <CircleCheck className="size-4" /> Mark All as Complete
          </button>
        </DialogHeader>
        <ul className="max-h-[60vh] min-h-40 overflow-y-auto text-sm">
          {tasks.map(x => (
            <li key={x.id} className="flex items-center gap-3 border-b border-[#f1f1f1] py-2 last:border-0">
              <button type="button" aria-label="Mark complete" onClick={() => patch(plan, [x.id], { done: true })}>
                <CircleCheck className="size-[18px] text-incorrect" />
              </button>
              <span className="min-w-0 flex-1 truncate">{x.title || TYPES[x.type].label}</span>
              <span className="text-[#8d99a6]">{fmt(x.date)}</span>
              <Tag type={x.type} />
              <span className="w-20 text-right text-[#8d99a6]">{amountOf(x.type, x.amount)}</span>
              <span className="w-28 text-right text-[#8d99a6]">{duration(minutes(plan, x.type, x.amount))}</span>
              <button type="button" className="text-xs text-primary" onClick={() => patch(plan, [x.id], { date: today })}>
                Move to today
              </button>
            </li>
          ))}
          {!tasks.length && <li className="py-10 text-center text-[#8d99a6]">No overdue tasks.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function MoveDialog({ from, onClose, onMove }: { from?: string; onClose(): void; onMove(to: string): void }) {
  const [to, setTo] = useState('');
  if (!from) return null;
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="font-sans sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-normal">Move All Tasks</DialogTitle>
        </DialogHeader>
        <label className="space-y-1 text-sm">
          <span className="block">Move the unfinished tasks of {fmt(from)} to</span>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className="rounded border px-2 py-1" />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!to || to === from}
            onClick={() => {
              onMove(to);
              setTo('');
              onClose();
            }}
          >
            Move
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The dashboard's planner cards: today's tasks with an Overdue tab, and plan progress; or a prompt to make a plan. */
export function PlannerWidget({ bankId }: { bankId: string }) {
  const t = usePlanToday(bankId);
  const [tab, setTab] = useState<'upcoming' | 'overdue'>('upcoming');
  const card = 'rounded-[10px] border border-[#e7eaec] bg-white p-5';
  if (!t)
    return (
      <div className="grid gap-5 md:grid-cols-3" role="status" aria-label="Loading study plan">
        <div className={cn(card, 'space-y-4 md:col-span-2')}>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-8" />
          <Skeleton className="h-24" />
        </div>
        <div className={cn(card, 'space-y-4')}>
          <Skeleton className="h-5 w-36" />
          <Skeleton className="mx-auto size-36 rounded-full" />
        </div>
      </div>
    );
  const { plan, today } = t;
  const head = (
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-lg font-semibold text-[#596375]">Study Planner</h2>
      <span className="text-right text-sm">Today, {date(today, { month: 'long', day: 'numeric', year: 'numeric' })}</span>
    </div>
  );
  // No plan yet: the same two cards as a running plan, so the dashboard keeps its shape.
  if (!plan)
    return (
      <div className="grid gap-5 text-[#3c4a57] md:grid-cols-3">
        <section className={cn(card, 'md:col-span-2')}>
          {head}
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <span className="grid size-20 place-items-center rounded-2xl bg-[#e8f2fd] text-[#1e88e5]">
              <CalendarCheck2 className="size-10" />
            </span>
            <p className="text-2xl">Stay on Track for Exam Day</p>
            <p className="max-w-md text-sm">
              Pick the QBanks to finish, your exam date and study hours, and we lay out your daily work and NBME exams.
            </p>
            <Button asChild>
              <Link to={`/bank/${bankId}/planner`}>Set Up Your Study Plan</Link>
            </Button>
          </div>
        </section>
        <Link
          to={`/bank/${bankId}/planner`}
          aria-label="Study Plan Progress: open the Study Planner"
          className={cn(card, 'block transition-shadow hover:border-[#cfd6dd] hover:shadow-md')}
        >
          <h2 className="text-sm font-semibold text-[#596375]">Study Plan Progress</h2>
          <p className="mt-1">
            <b className="text-lg">0 / 0</b> <span className="text-sm">days remaining</span>
          </p>
          <div className="mt-3 flex justify-center">
            <Donut parts={[{ label: 'No plan', value: 1, color: '#e9ecef' }]} />
          </div>
          <p className="mt-3 text-center text-xs text-[#8d99a6]">Your progress shows here once you have a plan.</p>
        </Link>
      </div>
    );

  const overdue = overdueOf(t);
  const planDays = days(plan.start, plan.end);
  // Progress counts every task of the plan, plus the daily question targets from today on.
  const all = planDays.flatMap(d => t.itemsOn(d.date).filter(x => x.task || d.date >= today));
  const completed = all.filter(x => x.done).length;
  const late = all.filter(x => x.late).length;
  const rest = all.length - completed - late;
  const dayNo = today < plan.start ? 0 : Math.min(planDays.length, days(plan.start, today).length);
  const remaining = today > plan.end ? 0 : days(today > plan.start ? today : plan.start, plan.end).length;
  const rows = tab === 'upcoming' ? t.itemsOn(today) : overdue.flatMap(x => t.itemsOn(x.date).filter(i => i.id === x.id));
  const legend: [string, number, string][] = [
    ['Completed', completed, '#5cb85c'],
    ['Overdue', late, '#e5484d'],
    ['Incomplete', rest, '#6aa9e9'],
  ];

  return (
    <div className="grid gap-5 text-[#3c4a57] md:grid-cols-3">
      <section className={cn(card, 'md:col-span-2')}>
        {head}
        <div className="mt-2 flex items-center border-b text-sm">
          {(['upcoming', 'overdue'] as const).map(k => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={cn(
                '-mb-px flex items-center gap-1.5 border-b-2 border-transparent px-6 py-2 capitalize',
                tab === k && 'border-[#1e88e5] text-[#1e88e5]',
              )}
            >
              {k}
              {k === 'overdue' && overdue.length > 0 && (
                <span className="grid size-5 place-items-center rounded-full bg-incorrect text-[11px] text-white">
                  {overdue.length}
                </span>
              )}
            </button>
          ))}
          <Link to={`/bank/${bankId}/planner`} className="ml-auto text-[#1e88e5]">
            View Plan
          </Link>
        </div>
        <ul className="mt-1">
          {rows.map(x => (
            <TaskRow key={x.id} item={x} plan={plan} bankId={bankId} />
          ))}
          {!rows.length && (
            <li className="flex flex-col items-center gap-2 py-8 text-center">
              <CircleCheck className="size-12 text-correct" />
              <span className="text-2xl text-[#212529]">You're all caught up!</span>
              <span className="text-sm text-[#8d99a6]">
                {tab === 'upcoming' ? 'Nothing else is planned for today.' : 'No overdue tasks.'}
              </span>
            </li>
          )}
        </ul>
      </section>
      <Link
        to={`/bank/${bankId}/planner`}
        aria-label="Study Plan Progress: open the Study Planner"
        className={cn(card, 'block transition-shadow hover:border-[#cfd6dd] hover:shadow-md')}
      >
        <h2 className="text-sm font-semibold text-[#596375]">Study Plan Progress</h2>
        <p className="mt-1">
          <b className="text-lg">
            {dayNo} / {planDays.length}
          </b>{' '}
          <span className="text-sm">{remaining} days remaining</span>
        </p>
        <div className="mt-3 flex justify-center">
          <Donut parts={legend.map(([label, value, color]) => ({ label, value, color }))} />
        </div>
        <p className="mt-3 flex flex-wrap justify-center gap-3 text-xs">
          {legend.map(([label, value, color]) => (
            <span key={label} className="flex items-center gap-1">
              <i className="inline-block size-2 rounded-full" style={{ background: color }} />
              {label} <b>{value}</b>
            </span>
          ))}
        </p>
      </Link>
    </div>
  );
}

function TaskDialog({
  task,
  exists,
  onClose,
  onSave,
  onDelete,
}: {
  task?: Task;
  exists: boolean;
  onClose(): void;
  onSave(t: Task): void;
  onDelete(t: Task): void;
}) {
  const [form, setForm] = useState<Task>();
  const f = form?.id === task?.id ? form : task;
  if (!task || !f) return null;
  const set = (p: Partial<Task>) => setForm({ ...f, ...p });
  const unit = f.type === 'questions' ? 'Questions' : f.type === 'flashcards' ? 'Cards' : 'Minutes';
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="font-sans">
        <DialogHeader>
          <DialogTitle className="font-normal">{exists ? 'Edit Task' : 'Add Task'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap gap-2">
            {ORDER.map(k => (
              <button
                key={k}
                type="button"
                aria-pressed={f.type === k}
                onClick={() => set({ type: k })}
                className={cn('rounded-full border px-3 py-1', f.type !== k && 'text-[#8d99a6]')}
                style={f.type === k ? { background: TYPES[k].bg, borderColor: TYPES[k].color } : undefined}
              >
                {TYPES[k].label}
              </button>
            ))}
          </div>
          <label className="block space-y-1">
            <span className="font-semibold">Title (optional)</span>
            <input
              value={f.title}
              maxLength={80}
              onChange={e => set({ title: e.target.value })}
              placeholder={TYPES[f.type].label}
              className="block w-full rounded border px-2 py-1.5"
            />
          </label>
          <div className="flex gap-4">
            <label className="space-y-1">
              <span className="block font-semibold">Date</span>
              <input
                type="date"
                value={f.date}
                onChange={e => set({ date: e.target.value })}
                className="rounded border px-2 py-1"
              />
            </label>
            <label className="space-y-1">
              <span className="block font-semibold">{unit}</span>
              <input
                type="number"
                min={0}
                max={1000}
                value={f.amount ?? ''}
                onChange={e => set({ amount: e.target.value ? Number(e.target.value) : undefined })}
                className="w-24 rounded border px-2 py-1"
              />
            </label>
          </div>
        </div>
        <DialogFooter>
          {exists && (
            <Button
              variant="ghost"
              className="mr-auto text-incorrect"
              onClick={() => {
                onDelete(f);
                onClose();
              }}
            >
              <Trash2 /> Delete
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!f.date}
            onClick={() => {
              onSave(f);
              onClose();
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ChoosePlan({
  left,
  kind,
  onKind,
  onStart,
}: {
  left: number;
  kind?: 'flexible' | 'custom';
  onKind(k: 'flexible' | 'custom'): void;
  onStart(): void;
}) {
  const cards = [
    {
      kind: 'flexible' as const,
      title: 'Flexible Study Plan',
      hrs: Math.ceil((left * MIN_PER_Q) / 60),
      text: 'Gives you a daily number of new questions so you finish the QBank by your end date. Missed work moves to the days left, and you can add your own tasks.',
      ideal: 'Learners who want structure without choosing every task.',
      includes: ['Practice Questions', 'Your own tasks'],
    },
    {
      kind: 'custom' as const,
      title: 'Custom Study Plan',
      text: 'An empty calendar. Build your plan from scratch by adding and scheduling your own tasks: questions, flashcards, reading and more.',
      ideal: 'Self-directed learners who want full control.',
    },
  ];
  return (
    <div className="mx-auto max-w-4xl space-y-5 text-[#3c4a57]">
      <h2 className="text-center text-xl">Choose Your Plan Type</h2>
      <div className="grid gap-5 md:grid-cols-2">
        {cards.map(c => (
          <button
            key={c.kind}
            type="button"
            aria-pressed={kind === c.kind}
            onClick={() => onKind(c.kind)}
            className={cn(
              'flex flex-col gap-3 rounded-md border-2 border-transparent bg-white p-5 text-left text-sm shadow-sm',
              kind === c.kind && 'border-[#1e88e5]',
            )}
          >
            <span className="flex items-start gap-2">
              <span
                className={cn(
                  'mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border',
                  kind === c.kind && 'border-[#1e88e5]',
                )}
              >
                {kind === c.kind && <span className="size-2 rounded-full bg-[#1e88e5]" />}
              </span>
              <span className="flex-1 text-base">{c.title}</span>
              {c.hrs !== undefined && (
                <span className="text-right text-xs leading-tight">
                  <b className="text-sm">{c.hrs} hrs</b>
                  <br />
                  Needed to Complete
                </span>
              )}
            </span>
            <span>{c.text}</span>
            <span>
              <b>Ideal for:</b> {c.ideal}
            </span>
            {c.includes && (
              <span className="text-xs">
                <b className="mb-1 block">This plan includes</b>
                {c.includes.map(x => (
                  <span key={x} className="flex items-center gap-1.5 text-[#8d99a6]">
                    <CircleCheck className="size-3.5" /> {x}
                  </span>
                ))}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="flex justify-center">
        <Button disabled={!kind} onClick={onStart}>
          Get Started
        </Button>
      </div>
    </div>
  );
}

/** A collapsible card of the setup form. */
function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="rounded-md bg-white p-5 shadow-sm">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 text-left">
        <ChevronDown className={cn('size-4 transition-transform', !open && '-rotate-90')} />
        <span className="font-semibold">{title}</span>
      </button>
      {open && (
        <div className="mt-2 pl-6 text-sm">
          {note && <p className="mb-3 text-xs text-[#8d99a6]">{note}</p>}
          {children}
        </div>
      )}
    </section>
  );
}

function Setup({
  draft,
  today,
  editing,
  bankId,
  onChange,
  onSave,
  onCancel,
}: {
  draft: Draft;
  left: number;
  today: string;
  editing: boolean;
  bankId: string;
  onChange(d: Draft): void;
  onSave(d: Draft): void;
  onCancel(): void;
}) {
  const [off, setOff] = useState('');
  const access = useAccount(s => s.access);
  const forms = useForms();
  const flexible = draft.kind !== 'custom';
  // Plans saved before bank choice existed cover just this bank.
  const chosen = draft.banks ?? [bankId];
  const coverage = useCoverage(chosen);
  const left = coverage ? progress(coverage.tests, coverage.total, today).left : 0;
  const needed = Math.ceil((left * (draft.minPerQ ?? MIN_PER_Q)) / 60);
  const allocated = hoursFrom(draft, today).reduce((s, d) => s + d.hours, 0);
  const valid =
    !!draft.start &&
    !!draft.end &&
    draft.end >= draft.start &&
    draft.end >= today &&
    (!flexible || (allocated > 0 && chosen.length > 0));
  const toggle = (list: string[], x: string) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);
  const setHours = (i: number, h: number) =>
    onChange({ ...draft, hours: draft.hours.map((x, j) => (j === i ? Math.max(0, Math.min(16, h || 0)) : x)) });
  const num = (key: 'minPerQ' | 'cardsPerMin', label: string, max: number) => (
    <label className="flex items-center gap-3">
      <input
        type="number"
        min={0.5}
        max={max}
        step={0.5}
        value={draft[key] ?? ''}
        onChange={e => onChange({ ...draft, [key]: Number(e.target.value) || undefined })}
        className="w-16 rounded border px-2 py-1 text-center"
      />
      {label}
    </label>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-3 text-[#3c4a57]">
      {/* Floating summary: the time the plan needs against the time set aside. */}
      <div className="sticky top-2 z-10 mx-auto w-80 rounded-xl bg-white px-5 py-3 text-center text-xs shadow-md">
        <p className="font-semibold">{flexible ? 'Time Needed to Complete Plan' : 'Your Allocated Study Time'}</p>
        {flexible && (
          <div className="mt-2 h-2 rounded bg-[#e9ecef]">
            <div
              className={cn('h-2 rounded', allocated >= needed ? 'bg-correct' : 'bg-omitted')}
              style={{ width: `${needed ? Math.min(100, (allocated / needed) * 100) : 100}%` }}
            />
          </div>
        )}
        <p className="mt-1 text-[#8d99a6]">
          {allocated} h planned{flexible && ` · about ${needed} h needed for ${left} unused questions`}
        </p>
        {flexible && allocated < needed && <p className="text-omitted">Add study hours or move the end date later.</p>}
      </div>

      <h2 className="pt-2 text-xl">{editing ? 'Manage Plan Settings' : 'Getting Started'}</h2>

      {flexible && (
        <Section title="Which QBanks do you want to complete?" note="Your daily question targets cover every bank you pick.">
          <div className="grid gap-2 sm:grid-cols-2">
            {studyBanks(access).map(b => (
              <label
                key={b.id}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5',
                  chosen.includes(b.id) && 'border-[#1e88e5] bg-[#f2f8fe]',
                )}
              >
                <input
                  type="checkbox"
                  className="size-4 accent-[#1e88e5]"
                  checked={chosen.includes(b.id)}
                  onChange={() => onChange({ ...draft, banks: toggle(chosen, b.id) })}
                />
                <span className="font-medium">{b.name}</span>
              </label>
            ))}
          </div>
          {chosen.length > 0 && (
            <p className="mt-2 text-xs text-[#8d99a6]">
              {coverage ? `${left.toLocaleString()} unused questions to finish` : 'Counting questions…'}
            </p>
          )}
        </Section>
      )}

      <Section title="Choose your start date and exam date." note="Work is spread evenly across the days of your plan.">
        <div className="inline-flex items-center gap-2 rounded border px-3 py-1.5">
          <input
            type="date"
            aria-label="Start date"
            value={draft.start}
            onChange={e => onChange({ ...draft, start: e.target.value })}
          />
          –
          <input
            type="date"
            aria-label="End date"
            value={draft.end}
            min={draft.start}
            onChange={e => onChange({ ...draft, end: e.target.value })}
          />
        </div>
      </Section>

      {forms && forms.size > 0 && (
        <Section
          title="Schedule your NBME self-assessments"
          note="Pick the forms you want to take. The first is placed about a third of the way in as a baseline, the rest spread out, and the last a few days before your exam. No new questions are planned on exam days."
        >
          <div className="mb-2 flex gap-3 text-xs">
            <button type="button" className="text-[#1e88e5]" onClick={() => onChange({ ...draft, exams: [...forms.keys()] })}>
              Select all
            </button>
            <button type="button" className="text-[#1e88e5]" onClick={() => onChange({ ...draft, exams: [] })}>
              Clear
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[...forms].map(([name, n]) => (
              <label key={name} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2">
                <input
                  type="checkbox"
                  className="size-4 accent-[#7a5af5]"
                  checked={draft.exams?.includes(name) ?? false}
                  onChange={() => onChange({ ...draft, exams: toggle(draft.exams ?? [], name) })}
                />
                <span className="min-w-0 truncate">{name}</span>
                <span className="ml-auto text-xs text-[#8d99a6]">{n} Qs</span>
              </label>
            ))}
          </div>
        </Section>
      )}

      <Section title="Set your study pace">
        <div className="space-y-2">
          {num('minPerQ', 'Minutes per question', 10)}
          {num('cardsPerMin', 'Flashcards per minute', 10)}
          <button
            type="button"
            className="text-xs text-primary"
            onClick={() => onChange({ ...draft, minPerQ: MIN_PER_Q, cardsPerMin: 2 })}
          >
            Reset to Default
          </button>
        </div>
      </Section>

      <Section title="Select your study days and how many hours to give each.">
        <div className="space-y-2">
          {WEEKDAYS.map((w, i) => {
            const h = draft.hours[i] ?? 0;
            return (
              <div key={w} className="flex items-center gap-4">
                <label className="flex w-20 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={h > 0}
                    onChange={e => setHours(i, e.target.checked ? 4 : 0)}
                    className="accent-primary"
                  />
                  {w.slice(0, 3)}
                </label>
                <input
                  type="range"
                  aria-label={`${w} hours`}
                  min={0}
                  max={16}
                  value={h}
                  onChange={e => setHours(i, Number(e.target.value))}
                  className="flex-1 accent-primary"
                />
                <span className="flex items-center gap-1 text-xs">
                  <input
                    type="number"
                    aria-label={`${w} hours, exact`}
                    min={0}
                    max={16}
                    value={h}
                    onChange={e => setHours(i, Number(e.target.value))}
                    className="w-12 rounded border px-1 py-0.5 text-center"
                  />
                  hrs
                </span>
              </div>
            );
          })}
        </div>
      </Section>

      <Section
        title="Mark off days you can't study"
        note="Exams, time off, holidays or other plans. Nothing is scheduled on these days."
      >
        <div className="flex gap-2">
          <input
            type="date"
            aria-label="Day off"
            value={off}
            min={draft.start}
            max={draft.end}
            onChange={e => setOff(e.target.value)}
            className="rounded border px-2 py-1"
          />
          <Button
            variant="outline"
            size="sm"
            disabled={!off || draft.off.includes(off)}
            onClick={() => {
              onChange({ ...draft, off: [...draft.off, off].sort() });
              setOff('');
            }}
          >
            Add
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {draft.off.map(d => (
            <span key={d} className="flex items-center gap-1 rounded-full bg-[#f1f3f5] px-3 py-1 text-xs">
              {fmt(d)}
              <button
                type="button"
                aria-label={`Remove ${d}`}
                onClick={() => onChange({ ...draft, off: draft.off.filter(x => x !== d) })}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      </Section>

      <Section title="Add catch-up days" note="Regular days kept free to catch up on overdue work. Counted from the start date.">
        <select
          aria-label="Catch-up days"
          value={draft.catchUp ?? 0}
          onChange={e => onChange({ ...draft, catchUp: Number(e.target.value) })}
          className="rounded border px-2 py-1"
        >
          <option value={0}>None</option>
          {[5, 7, 10, 14].map(n => (
            <option key={n} value={n}>
              Every {n} days
            </option>
          ))}
        </select>
      </Section>

      <div className="flex items-center justify-between pt-2">
        <Button variant="link" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={!valid || !forms} onClick={() => forms && onSave(scheduleExams(draft, forms))}>
          {editing ? 'Apply Changes' : 'Create Plan'}
        </Button>
      </div>
    </div>
  );
}
