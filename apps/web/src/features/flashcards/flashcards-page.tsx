import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  ChartNoAxesColumn,
  ChevronDown,
  CircleArrowRight,
  EllipsisVertical,
  FolderPlus,
  Plus,
  Search,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useBank } from '@/app/bank-shell';
import { textOf } from '@/components/rich-text';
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { type Card, type Deck, db } from '@/lib/db';
import { reviewStats } from '@/lib/srs';
import { cn } from '@/lib/utils';
import { CardDialog, DeckAvatar, DeckDialog, dueCounts, StudyDialog, useDecks } from './card-dialogs';

const tab = 'px-6 py-3 text-base';
const th = 'px-3 py-3 text-left text-sm font-semibold';
const searchBox = 'flex w-72 items-center border-b border-[#e5e6e7]';

/** "My Decks": Browse (decks and their cards) and Study (due counts, the study window, statistics), like UWorld. */
export function FlashcardsPage() {
  const bank = useBank();
  const decks = useDecks(bank.id);
  const cards = useLiveQuery(
    async () => (await db.cards.where('bankId').equals(bank.id).toArray()).filter(c => !c.deleted),
    [bank.id],
  );
  const [view, setView] = useState<'browse' | 'study' | 'stats'>('browse');
  const [editing, setEditing] = useState<{ card?: Card; deck?: string }>();
  const [deckDialog, setDeckDialog] = useState<{ deck?: Deck }>();
  const [deleting, setDeleting] = useState<Deck>();
  const [studying, setStudying] = useState<Deck>();

  if (!decks || !cards) return <PageSkeleton stats={false} />;
  const inDeck = (d: Deck) => cards.filter(c => c.deck === d.id);
  const deckMenu = (d: Deck) => (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`${d.name} options`} className="text-[#8d99a6]">
        <EllipsisVertical className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={() => setDeckDialog({ deck: d })}>
          <SquarePen /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setDeleting(d)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const props = { bank: bank.name, decks, inDeck, deckMenu };

  return (
    <div className="mx-auto max-w-6xl text-sm text-[#3c4a57]">
      <div className="flex">
        {(['browse', 'study'] as const).map(t => (
          <button
            key={t}
            type="button"
            onClick={() => setView(t)}
            className={cn(tab, 'rounded-t-lg capitalize', (view === t || (t === 'study' && view === 'stats')) && 'bg-white')}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="min-h-80 rounded-b-xl rounded-tr-xl bg-white p-6">
        {view === 'browse' && (
          <Browse
            {...props}
            onCreateDeck={() => setDeckDialog({})}
            onNewCard={() => setEditing({})}
            onEditCard={card => setEditing({ card })}
          />
        )}
        {view === 'study' && <Study {...props} onStudy={setStudying} onStats={() => setView('stats')} />}
        {view === 'stats' && <Stats bankId={bank.id} cards={cards} onBack={() => setView('study')} />}
      </div>

      <CardDialog
        bankId={bank.id}
        open={!!editing}
        onOpenChange={o => !o && setEditing(undefined)}
        card={editing?.card}
        start={editing?.deck ? { deck: editing.deck } : undefined}
      />
      <DeckDialog
        bankId={bank.id}
        deck={deckDialog?.deck}
        open={!!deckDialog}
        onOpenChange={o => !o && setDeckDialog(undefined)}
      />
      {studying && <StudyDialog deck={studying} cards={inDeck(studying)} onClose={() => setStudying(undefined)} />}
      <AlertDialog open={!!deleting} onOpenChange={o => !o && setDeleting(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete deck</AlertDialogTitle>
            <AlertDialogDescription>
              Delete "{deleting?.name}" and its {deleting ? inDeck(deleting).length : 0} cards? This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!deleting) return;
                const at = Date.now();
                db.transaction('rw', db.decks, db.cards, async () => {
                  await db.decks.put({ ...deleting, deleted: true, updatedAt: at });
                  await db.cards.bulkPut(inDeck(deleting).map(c => ({ ...c, deleted: true, updatedAt: at })));
                });
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

interface ListProps {
  bank: string;
  decks: Deck[];
  inDeck(d: Deck): Card[];
  deckMenu(d: Deck): React.ReactNode;
}

/** The bank's name as a foldable group header, like UWorld's "MCAT". */
function Group({ name, children }: { name: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} className="flex items-center gap-1 py-2 text-[#8d99a6] uppercase">
        {name} <ChevronDown className={cn('size-4 transition-transform', !open && '-rotate-90')} />
      </button>
      {open && children}
    </div>
  );
}

function Browse({
  bank,
  decks,
  inDeck,
  deckMenu,
  onCreateDeck,
  onNewCard,
  onEditCard,
}: ListProps & { onCreateDeck(): void; onNewCard(): void; onEditCard(c: Card): void }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const hit = (c: Card) => !q || `${textOf(c.front)} ${textOf(c.back)} ${c.tags.join(' ')}`.toLowerCase().includes(q);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className={cn(searchBox, 'basis-full sm:basis-auto')}>
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search"
            className="flex-1 py-2 outline-none"
          />
          <Search className="size-4 text-[#8d99a6]" />
        </label>
        <button type="button" onClick={onCreateDeck} className="ml-auto flex items-center gap-1 whitespace-nowrap text-primary">
          <FolderPlus className="size-4" /> Create Deck
        </button>
        <button type="button" onClick={onNewCard} className="flex items-center gap-1 whitespace-nowrap text-primary">
          <Plus className="size-4" /> New Card
        </button>
      </div>
      <Group name={bank}>
        {!decks.length && <p className="py-6 text-[#8d99a6]">No decks yet. Create a deck, or add a card from any question.</p>}
        {decks.map(d => {
          const list = inDeck(d).filter(hit);
          return (
            <section key={d.id} className="mb-5 pl-4">
              <div className="flex items-center gap-2 py-2 font-semibold">
                <DeckAvatar name={d.name} /> {d.name} {deckMenu(d)}
              </div>
              {!list.length ? (
                <p className="py-2 text-[#676a6c]">No cards found for this deck.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map(c => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onEditCard(c)}
                      className="grid gap-1 rounded-md border border-[#e7eaec] p-3 text-left hover:border-primary"
                    >
                      <span className="line-clamp-2 font-semibold">{textOf(c.front)}</span>
                      <span className="line-clamp-2 text-[#676a6c]">{textOf(c.back)}</span>
                      {c.tags.length > 0 && <span className="text-xs text-[#8d99a6]">{c.tags.join(', ')}</span>}
                    </button>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </Group>
    </>
  );
}

function Study({ bank, decks, inDeck, deckMenu, onStudy, onStats }: ListProps & { onStudy(d: Deck): void; onStats(): void }) {
  const [query, setQuery] = useState('');
  const shown = decks.filter(d => d.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      <div className="mb-4 flex items-center">
        <label className={searchBox}>
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search deck names"
            className="flex-1 py-2 outline-none"
          />
          <Search className="size-4 text-[#8d99a6]" />
        </label>
        <button type="button" onClick={onStats} className="ml-auto flex items-center gap-1 whitespace-nowrap text-primary">
          <ChartNoAxesColumn className="size-4" /> View Stats
        </button>
      </div>
      <table className="w-full">
        <thead>
          <tr>
            <th className={th}>Choose Deck</th>
            <th className={cn(th, 'text-center')}>New Cards</th>
            <th className={cn(th, 'text-center')}>Learning</th>
            <th className={cn(th, 'text-center')}>To Review</th>
            <th className={cn(th, 'text-center')}>Last Used</th>
            <th className={cn(th, 'text-center')}>Action</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={6}>
              <span className="text-xs text-[#8d99a6] uppercase">{bank}</span>
            </td>
          </tr>
          {shown.map(d => {
            const list = inDeck(d);
            const n = dueCounts(list);
            const studied = list.filter(c => c.reps).map(c => c.updatedAt);
            return (
              <tr key={d.id} className="border-b border-[#f0f0f0]">
                <td className="px-3 py-3 pl-6">
                  <span className="flex items-center gap-2">
                    <DeckAvatar name={d.name} /> {d.name} {deckMenu(d)}
                  </span>
                </td>
                <td className="text-center text-omitted">{n.new}</td>
                <td className="text-center text-incorrect">{n.learning}</td>
                <td className="text-center text-correct">{n.review}</td>
                <td className="text-center">{studied.length ? new Date(Math.max(...studied)).toLocaleDateString() : '-'}</td>
                <td className="text-center">
                  {n.new + n.learning + n.review > 0 && (
                    <button
                      type="button"
                      aria-label={`Study ${d.name}`}
                      title="Study"
                      onClick={() => onStudy(d)}
                      className="text-[#3c4a57]"
                    >
                      <CircleArrowRight className="size-5" />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

const dur = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)}sec` : `${Math.round(ms / 60_000)} mins`);

function Stats({ bankId, cards, onBack }: { bankId: string; cards: Card[]; onBack(): void }) {
  const reviews = useLiveQuery(
    () =>
      db.reviews
        .where('bankId')
        .equals(bankId)
        .filter(r => !r.deleted)
        .toArray(),
    [bankId],
  );
  if (!reviews) return null;
  const s = reviewStats(reviews, cards);
  const perMin = s.msPerCard ? (60_000 / s.msPerCard).toFixed(1) : '0';
  const rows: [string, string[]][] = [
    [
      'Today',
      [
        `You have studied ${s.today.cards} cards in ${dur(s.today.ms)} today (${Math.round(s.today.cards ? s.today.ms / s.today.cards / 1000 : 0)} secs/card)`,
      ],
    ],
    ['Forecast', [`Due tomorrow: ${s.dueTomorrow} cards`]],
    ['Review Count', [`Total: ${s.reviews} reviews`, `Average for days studied: ${Math.round(s.perDay)} reviews/day`]],
    [
      'Time Spent',
      [
        `Total: ${dur(s.totalMs)}`,
        `Average for days studied: ${dur(s.msPerDay)}/day`,
        `Average answer time: ${Math.round(s.msPerCard / 1000)} secs (${perMin} card/min)`,
      ],
    ],
  ];
  return (
    <>
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-primary">
        <ArrowLeft className="size-4" /> Back to decks
      </button>
      <h2 className="mt-10 mb-4 text-center text-base">Statistics</h2>
      <table className="mx-auto w-full max-w-xl">
        <tbody>
          {rows.map(([label, lines]) => (
            <tr key={label} className="border-b border-[#e7eaec] align-top">
              <th className="w-40 py-3 text-left font-semibold">{label}</th>
              <td className="py-3">
                {lines.map(l => (
                  <div key={l}>{l}</div>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
