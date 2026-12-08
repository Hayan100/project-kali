import { Megaphone, X } from 'lucide-react';
import { useState } from 'react';
import { useAccount } from '@/lib/account';
import { cn } from '@/lib/utils';

const KEY = 'dismissed-announcement';

/** The admin's message to every student (Admin → Overview). Closing it hides that message on this device. */
export function AnnouncementBanner() {
  const a = useAccount(s => s.announcement);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(KEY));
  if (!a || dismissed === String(a.at)) return null;
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-3 px-4 py-2.5 text-sm',
        a.tone === 'warning' ? 'bg-[#fff4e0] text-[#7a4a00]' : 'bg-[#eef4ff] text-[#1d3f80]',
      )}
    >
      <Megaphone className="mt-0.5 size-4 shrink-0" />
      <p className="min-w-0 flex-1">{a.text}</p>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => {
          localStorage.setItem(KEY, String(a.at));
          setDismissed(String(a.at));
        }}
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
