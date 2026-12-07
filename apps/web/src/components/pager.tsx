import { ChevronLeft, ChevronRight } from 'lucide-react';

/** UWorld-style footer: "Items per page", "1 - 10 of 42", previous and next. */
export function Pager({
  total,
  page,
  perPage,
  onPage,
  onPerPage,
}: {
  total: number;
  page: number;
  perPage: number;
  onPage(p: number): void;
  onPerPage(n: number): void;
}) {
  if (!total) return null;
  const last = Math.ceil(total / perPage) - 1;
  return (
    <div className="mt-6 flex items-center justify-end gap-4 text-xs text-[#8d99a6] print:hidden">
      <label className="flex items-center gap-2">
        Items per page:
        <select
          value={perPage}
          onChange={e => {
            onPerPage(Number(e.target.value));
            onPage(0);
          }}
          className="border-b border-[#e5e6e7] py-1 text-[#3c4a57] outline-none"
        >
          {[10, 25, 50, 100].map(n => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <span>
        {page * perPage + 1} - {Math.min(total, (page + 1) * perPage)} of {total}
      </span>
      <button
        type="button"
        aria-label="Previous page"
        disabled={page === 0}
        onClick={() => onPage(page - 1)}
        className="disabled:opacity-30"
      >
        <ChevronLeft className="size-5" />
      </button>
      <button
        type="button"
        aria-label="Next page"
        disabled={page >= last}
        onClick={() => onPage(page + 1)}
        className="disabled:opacity-30"
      >
        <ChevronRight className="size-5" />
      </button>
    </div>
  );
}
