import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { APP_NAME } from '@/lib/brand';

export type Reply = { from: 'admin' | 'student'; text: string; at: number };

/** The replies under one report or feedback, and a box to answer. Used by Messages (student) and the admin portal. */
export function Conversation({
  replies,
  me,
  onSend,
}: {
  replies: Reply[];
  me: Reply['from'];
  onSend(text: string): Promise<unknown>;
}) {
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await onSend(text.trim());
      setText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send your message.');
    } finally {
      setPending(false);
    }
  };
  return (
    <div className="mt-3 space-y-2">
      {replies.map(r => (
        <div
          key={r.at}
          className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm ${r.from === me ? 'ml-auto bg-primary/10' : 'bg-[#f1f3f5]'}`}
        >
          <div className="mb-0.5 text-xs font-semibold text-[#596375]">
            {r.from === 'admin' ? `${APP_NAME} team` : me === 'admin' ? 'Student' : 'You'} · {new Date(r.at).toLocaleString()}
          </div>
          <p className="whitespace-pre-wrap break-words">{r.text}</p>
        </div>
      ))}
      <form onSubmit={submit} className="flex items-end gap-2">
        <textarea
          aria-label="Reply"
          value={text}
          onChange={e => setText(e.target.value)}
          required
          maxLength={3000}
          rows={2}
          placeholder="Write a reply…"
          className="block min-w-0 flex-1 rounded-lg border border-input bg-white px-3 py-2 text-sm"
        />
        <Button size="sm" disabled={pending || !text.trim()}>
          {pending ? 'Sending…' : 'Send'}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
