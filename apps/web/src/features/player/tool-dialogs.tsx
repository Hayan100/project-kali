import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { db } from '@/lib/db';

const field = 'w-full rounded border border-[#d5d8dc] p-2 text-sm text-[#3c4a57] outline-none focus:border-primary';

interface Props {
  bankId: string;
  qid: string;
  open: boolean;
  onOpenChange(v: boolean): void;
}

export const saveNote = (bankId: string, qid: string, text: string) =>
  db.notes.put({ id: `${bankId}/${qid}`, bankId, qid, text: text.trim(), updatedAt: Date.now() });

/** The note on one question: write, change or delete it. */
export function NoteDialog({ bankId, qid, open, onOpenChange }: Props) {
  const note = useLiveQuery(() => db.notes.get(`${bankId}/${qid}`), [bankId, qid]);
  const [text, setText] = useState('');
  useEffect(() => {
    if (open) setText(note?.text ?? '');
  }, [open, note]);
  const save = (t: string) => saveNote(bankId, qid, t).then(() => onOpenChange(false));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-normal">Notes</DialogTitle>
        </DialogHeader>
        <textarea
          aria-label="Note"
          value={text}
          onChange={e => setText(e.target.value)}
          maxLength={5000}
          rows={8}
          className={field}
          placeholder="Type your note for this question"
        />
        <DialogFooter>
          {note?.text && (
            <Button variant="outline" className="mr-auto" onClick={() => save('')}>
              Delete
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => save(text)} disabled={!text.trim() && !note?.text}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const REASONS = {
  error: 'Wrong answer or fact',
  unclear: 'Unclear wording',
  image: 'Image problem',
  other: 'Something else',
} as const;

/** Feedback: tells the authors about a problem with this question (shows up in the admin portal's Reports). */
export function FeedbackDialog({ bankId, qid, version, open, onOpenChange }: Props & { version: number }) {
  const [reason, setReason] = useState<keyof typeof REASONS>('error');
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | Error>('idle');
  useEffect(() => {
    if (open) {
      setText('');
      setState('idle');
    }
  }, [open]);
  const send = async () => {
    setState('sending');
    try {
      await api('/reports', { method: 'POST', body: JSON.stringify({ bankId, qid, version, reason, text }) });
      setState('sent');
    } catch (e) {
      setState(e as Error);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-normal">Feedback on question {qid}</DialogTitle>
        </DialogHeader>
        {state === 'sent' ? (
          <p className="text-sm">Thank you. The authors will review this question.</p>
        ) : (
          <>
            <select
              aria-label="Problem"
              value={reason}
              onChange={e => setReason(e.target.value as keyof typeof REASONS)}
              className={field}
            >
              {Object.entries(REASONS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <textarea
              aria-label="Details"
              value={text}
              onChange={e => setText(e.target.value)}
              maxLength={2000}
              rows={6}
              className={field}
              placeholder="What is wrong, and what should it say?"
            />
            {state instanceof Error && <p className="text-destructive text-sm">{state.message}</p>}
          </>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {state === 'sent' ? 'Close' : 'Cancel'}
          </Button>
          {state !== 'sent' && (
            <Button onClick={send} disabled={state === 'sending' || !text.trim()}>
              Send
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
