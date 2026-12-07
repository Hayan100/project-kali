import DOMPurify from 'dompurify';
import { Bold, IndentDecrease, IndentIncrease, Italic, List, ListOrdered, Underline } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

// A small rich-text box for flashcards and notebook pages. Stores sanitized HTML.
// shortcut: uses document.execCommand (deprecated, but every browser still supports it); swap for an editor library if it breaks.

const TOOLS = [
  { cmd: 'bold', icon: Bold, label: 'Bold' },
  { cmd: 'italic', icon: Italic, label: 'Italic' },
  { cmd: 'underline', icon: Underline, label: 'Underline' },
  { cmd: 'insertOrderedList', icon: ListOrdered, label: 'Numbered list' },
  { cmd: 'insertUnorderedList', icon: List, label: 'Bulleted list' },
  { cmd: 'outdent', icon: IndentDecrease, label: 'Decrease indent' },
  { cmd: 'indent', icon: IndentIncrease, label: 'Increase indent' },
] as const;

export const cleanHtml = (html: string) => DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'input'] });
export const textOf = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';

export function RichEditor({
  value,
  onChange,
  label,
  className,
  max,
}: {
  value: string;
  onChange(html: string): void;
  label: string;
  className?: string;
  max?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  // Only write the DOM when the value changes from outside, so typing keeps the caret.
  useEffect(() => {
    if (box.current && box.current.innerHTML !== value) box.current.innerHTML = cleanHtml(value);
  }, [value]);
  const length = textOf(value).length;

  return (
    <div className={cn('flex flex-col', className)}>
      {/* biome-ignore lint/a11y/useSemanticElements: a rich-text box can't be a textarea */}
      <div
        ref={box}
        role="textbox"
        aria-label={label}
        aria-multiline
        tabIndex={0}
        contentEditable
        suppressContentEditableWarning
        onInput={e => onChange(e.currentTarget.innerHTML)} // cleaned on save; cleaning here would move the caret
        className="prose-q min-h-32 flex-1 overflow-y-auto p-3 text-sm outline-none [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
      />
      <div className="flex items-center gap-1 border-t border-[#e7eaec] px-2 py-1 text-[#3c4a57]">
        {TOOLS.map(({ cmd, icon: Icon, label: name }) => (
          <button
            key={cmd}
            type="button"
            aria-label={name}
            title={name}
            onMouseDown={e => e.preventDefault()} // keep the selection in the box
            onClick={() => {
              document.execCommand(cmd);
              if (box.current) onChange(box.current.innerHTML);
            }}
            className="grid size-7 place-items-center rounded hover:bg-[#f0f0f0]"
          >
            <Icon className="size-3.5" />
          </button>
        ))}
      </div>
      {max && (
        <p className={cn('mt-1 text-[11px] italic', length > max ? 'text-incorrect' : 'text-[#676a6c]')}>
          Max {max} characters allowed{length > max && ` (${length})`}
        </p>
      )}
    </div>
  );
}
