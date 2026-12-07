import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeftRight, ChevronDown, Tag, Trash2, Zap } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { cleanHtml, RichEditor, textOf } from '@/components/rich-text';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { type Card, type Deck, db } from '@/lib/db';
import { Html } from '@/lib/html';
import { GRADES, type Grade, gapLabel, isDue, newCard, review, stateOf } from '@/lib/srs';
import { cn } from '@/lib/utils';

const MAX = 2000;
const AVATAR = ['#3fbf8f', '#6c6fd6', '#e5484d', '#f0a85b', '#1e88e5', '#9b59b6', '#16a2b8'];
export const DEFAULT_DECK = 'My Deck';

export const useDecks = (bankId: string) =>
  useLiveQuery(
    async () =>
      (await db.decks.where('bankId').equals(bankId).toArray())
        .filter(d => !d.deleted)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [bankId],
  );

export const addDeck = async (bankId: string, name: string) => {
  const deck: Deck = { id: crypto.randomUUID(), bankId, name: name.trim(), updatedAt: Date.now() };
  await db.decks.add(deck);
  return deck;
};

/** The coloured initial shown before a deck's name. */
export function DeckAvatar({ name }: { name: string }) {
  const color = AVATAR[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % AVATAR.length];
  return (
    <span className="grid size-6 shrink-0 place-items-center rounded-full text-xs text-white" style={{ background: color }}>
      {name[0]?.toUpperCase()}
    </span>
  );
}

/** A card face as UWorld draws it: a white panel with a "Front"/"Back" tab on top. */
function Face({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-1 flex-col', className)}>
      <span className="ml-auto rounded-t-md bg-white px-4 py-1 text-xs text-[#3c4a57]">{label}</span>
      <div className="flex flex-1 flex-col rounded-md rounded-tr-none bg-white">{children}</div>
    </div>
  );
}

/** New or edit a flashcard: deck, front, back (swap them), tags. `start` prefills the front from a test selection. */
export function CardDialog({
  bankId,
  open,
  onOpenChange,
  card,
  start,
}: {
  bankId: string;
  open: boolean;
  onOpenChange(v: boolean): void;
  card?: Card;
  start?: { front?: string; back?: string; qid?: string; deck?: string };
}) {
  const decks = useDecks(bankId);
  const [deck, setDeck] = useState<string>();
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [tags, setTags] = useState('');
  useEffect(() => {
    if (!open) return;
    setDeck(card?.deck ?? start?.deck);
    setFront(card?.front ?? start?.front ?? '');
    setBack(card?.back ?? start?.back ?? '');
    setTags(card?.tags.join(', ') ?? '');
  }, [open, card, start]);

  const chosen = decks?.find(d => d.id === deck) ?? decks?.[0];
  const tooLong = textOf(front).length > MAX || textOf(back).length > MAX;
  const empty = !textOf(front).trim() || !textOf(back).trim();
  const save = async () => {
    const deckId = chosen?.id ?? (await addDeck(bankId, DEFAULT_DECK)).id;
    const tagList = [
      ...new Set(
        tags
          .split(',')
          .map(t => t.trim())
          .filter(Boolean),
      ),
    ];
    const f = cleanHtml(front);
    const b = cleanHtml(back);
    await db.cards.put(
      card
        ? { ...card, deck: deckId, front: f, back: b, tags: tagList, updatedAt: Date.now() }
        : newCard(bankId, deckId, f, b, tagList, start?.qid),
    );
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 bg-[#f4f5f7] p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-[#e7eaec] bg-white px-4 py-3">
          <DialogTitle className="flex items-center gap-2 font-normal">
            <Zap className="size-4" /> Flashcards
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 p-4">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex w-fit items-center gap-2 text-lg text-[#3c4a57]">
              {chosen ? (
                <>
                  <DeckAvatar name={chosen.name} /> {chosen.name}
                </>
              ) : (
                <>
                  <DeckAvatar name={DEFAULT_DECK} /> {DEFAULT_DECK}
                </>
              )}
              <ChevronDown className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {decks?.map(d => (
                <DropdownMenuItem key={d.id} onSelect={() => setDeck(d.id)}>
                  <DeckAvatar name={d.name} /> {d.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="flex items-stretch gap-3">
            <Face label="Front">
              <RichEditor label="Front" value={front} onChange={setFront} max={MAX} className="h-64" />
            </Face>
            <button
              type="button"
              aria-label="Swap front and back"
              title="Swap front and back"
              onClick={() => {
                setFront(back);
                setBack(front);
              }}
              className="self-center text-[#3c4a57]"
            >
              <ArrowLeftRight className="size-5" />
            </button>
            <Face label="Back">
              <RichEditor label="Back" value={back} onChange={setBack} max={MAX} className="h-64" />
            </Face>
          </div>
          <label className="flex items-center gap-2 rounded-md bg-white px-3 py-3 text-sm">
            <Tag className="size-4 text-[#8d99a6]" />
            <input
              value={tags}
              onChange={e => setTags(e.target.value)}
              placeholder="Tag name, comma separated"
              maxLength={200}
              className="flex-1 outline-none"
            />
          </label>
        </div>
        <DialogFooter className="border-t border-[#e7eaec] bg-white px-6 py-3 sm:justify-between">
          <div className="flex gap-6">
            <button type="button" className="text-[#676a6c]" onClick={() => onOpenChange(false)}>
              Cancel
            </button>
            {card && (
              <button
                type="button"
                className="flex items-center gap-1 text-incorrect"
                onClick={() => db.cards.put({ ...card, deleted: true, updatedAt: Date.now() }).then(() => onOpenChange(false))}
              >
                <Trash2 className="size-4" /> Delete
              </button>
            )}
          </div>
          <button type="button" className="text-primary disabled:text-[#b5b5b5]" disabled={empty || tooLong} onClick={save}>
            Save
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Create or rename a deck. */
export function DeckDialog({
  bankId,
  deck,
  open,
  onOpenChange,
}: {
  bankId: string;
  deck?: Deck;
  open: boolean;
  onOpenChange(v: boolean): void;
}) {
  const [name, setName] = useState('');
  useEffect(() => {
    if (open) setName(deck?.name ?? '');
  }, [open, deck]);
  const save = async () => {
    if (deck) await db.decks.put({ ...deck, name: name.trim(), updatedAt: Date.now() });
    else await addDeck(bankId, name);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-normal">{deck ? 'Edit Deck' : 'Create Deck'}</DialogTitle>
        </DialogHeader>
        <input
          aria-label="Deck name"
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && name.trim() && save()}
          maxLength={60}
          placeholder="Deck name"
          className="border-b border-[#e5e6e7] py-2 text-sm outline-none focus:border-primary"
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!name.trim()}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const COUNT_COLOR = { new: 'text-omitted', learning: 'text-incorrect', review: 'text-correct' } as const;

/** Due counts the way UWorld shows them: new + learning + to review. */
export function dueCounts(cards: Card[], now = Date.now()) {
  const due = cards.filter(c => isDue(c, now));
  return {
    new: due.filter(c => stateOf(c) === 'new').length,
    learning: due.filter(c => stateOf(c) === 'learning').length,
    review: due.filter(c => stateOf(c) === 'review').length,
  };
}

/** Studying one deck: front, Show Answer, then Again / Good / Easy, as in UWorld's flashcard window. */
export function StudyDialog({ deck, cards, onClose }: { deck: Deck; cards: Card[]; onClose(): void }) {
  const [now, setNow] = useState(Date.now);
  const [shown, setShown] = useState(false);
  const [double, setDouble] = useState(true);
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [startedAt, setStartedAt] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 10_000); // learning cards come back within minutes
    return () => clearInterval(t);
  }, []);

  // Learning cards first, then reviews, then new ones.
  const order = { learning: 0, review: 1, new: 2 };
  const queue = cards.filter(c => isDue(c, now)).sort((a, b) => order[stateOf(a)] - order[stateOf(b)] || a.due - b.due);
  const card = queue[0];
  const counts = dueCounts(cards, now);
  const waiting = cards.filter(c => !c.deleted && stateOf(c) === 'learning' && c.due > now).sort((a, b) => a.due - b.due)[0];

  const reveal = () => {
    setShown(true);
    setSide('back');
  };
  const grade = async (g: Grade) => {
    const at = Date.now();
    await db.transaction('rw', db.cards, db.reviews, async () => {
      await db.cards.put(review(card, g, at));
      await db.reviews.add({
        id: crypto.randomUUID(),
        bankId: card.bankId,
        ms: Math.min(at - startedAt, 600_000),
        updatedAt: at,
      });
    });
    setShown(false);
    setSide('front');
    setNow(at);
    setStartedAt(at);
  };

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="gap-0 bg-[#f4f5f7] p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-[#e7eaec] bg-white px-4 py-3">
          <DialogTitle className="flex items-center gap-2 font-normal">
            <Zap className="size-4" /> Flashcards
          </DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-4 px-4 pt-3 text-sm text-[#3c4a57]">
          <span className="flex min-w-0 items-center gap-2">
            <DeckAvatar name={deck.name} /> <span className="truncate">{deck.name}</span>
          </span>
          <select
            aria-label="View"
            value={double ? 'double' : 'single'}
            onChange={e => setDouble(e.target.value === 'double')}
            className="bg-transparent outline-none"
          >
            <option value="double">Double Side View</option>
            <option value="single">Single Side View</option>
          </select>
        </div>
        {card ? (
          <div className="grid gap-3 p-4">
            {double ? (
              <div className="flex gap-3">
                <Face label="Front">
                  <Html html={card.front} className="prose-q block h-72 overflow-y-auto p-4 text-sm" />
                </Face>
                <Face label="Back">
                  {shown ? (
                    <Html html={card.back} className="prose-q block h-72 overflow-y-auto p-4 text-sm" />
                  ) : (
                    <div className="h-72 rounded-md bg-[#d9dadc]" />
                  )}
                </Face>
              </div>
            ) : (
              <div className="flex flex-col">
                <div className="ml-auto flex text-xs">
                  {(['front', 'back'] as const).map(s => (
                    <button
                      key={s}
                      type="button"
                      disabled={s === 'back' && !shown}
                      onClick={() => setSide(s)}
                      className={cn('rounded-t-md px-4 py-1 capitalize', side === s ? 'bg-white' : 'text-[#8d99a6]')}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <Html
                  html={side === 'front' ? card.front : card.back}
                  className="prose-q block h-72 overflow-y-auto rounded-md rounded-tr-none bg-white p-4 text-sm"
                />
              </div>
            )}
          </div>
        ) : (
          <p className="px-4 py-24 text-center text-[#3c4a57]">
            {waiting
              ? `Congratulations! Your learning cards come back in ${Math.ceil((waiting.due - now) / 60_000)} min.`
              : 'Congratulations! You have finished this deck for now.'}
          </p>
        )}
        <div className="grid justify-items-center gap-2 border-t border-[#e7eaec] bg-white py-3">
          {card && !shown && (
            <>
              <span className="text-sm">
                {(['new', 'learning', 'review'] as const).map((k, i) => (
                  <span key={k}>
                    {i > 0 && ' + '}
                    <span className={cn(COUNT_COLOR[k], card && stateOf(card) === k && 'underline')}>{counts[k]}</span>
                  </span>
                ))}
              </span>
              <button
                type="button"
                onClick={reveal}
                className="rounded-full border border-[#d5d8dc] px-4 py-1 text-xs hover:bg-[#f4f5f7]"
              >
                Show Answer
              </button>
            </>
          )}
          {card && shown && (
            <div className="flex gap-4">
              {GRADES.map(g => (
                <div key={g} className="grid justify-items-center gap-2 text-xs">
                  <span>{gapLabel(card, g)}</span>
                  <button
                    type="button"
                    onClick={() => grade(g)}
                    className="rounded-full border border-[#d5d8dc] px-4 py-1 capitalize hover:bg-[#f4f5f7]"
                  >
                    {g}
                  </button>
                </div>
              ))}
            </div>
          )}
          {!card && (
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
