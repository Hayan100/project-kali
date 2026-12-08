import { cn } from '@/lib/utils';

/** A grey shimmering block that stands in for content while it loads. */
export const Skeleton = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn('skeleton rounded-md', className)} />
);

/** Page placeholder: a row of stat cards and two panels, roughly the shape of most bank pages. */
export function PageSkeleton({ stats = true }: { stats?: boolean }) {
  return (
    <div role="status" aria-label="Loading" className="mx-auto max-w-6xl space-y-5">
      {stats && (
        <div className="grid gap-5 md:grid-cols-3">
          {[0, 1, 2].map(i => (
            <div key={i} className="flex items-center justify-between rounded-[10px] border border-[#e7eaec] bg-white p-5">
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-6 w-20" />
              </div>
              <Skeleton className="size-11 rounded-lg" />
            </div>
          ))}
        </div>
      )}
      {[0, 1].map(i => (
        <div key={i} className="space-y-3 rounded-[10px] border border-[#e7eaec] bg-white p-5">
          <Skeleton className="h-4 w-40" />
          {[0, 1, 2, 3, 4].map(j => (
            <Skeleton key={j} className="h-3.5" />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Full-screen loader for opening a test: logo mark, a spinner and what is happening. */
export function LoadingScreen({ label = 'Loading your test…' }: { label?: string }) {
  return (
    <div role="status" className="fixed inset-0 z-50 grid place-items-center bg-white">
      <div className="flex flex-col items-center gap-5">
        <img src="/icon-192.png" alt="" width={64} height={64} className="size-16 rounded-2xl shadow-md" />
        <span className="size-9 animate-spin rounded-full border-[3px] border-[#e9ecef] border-t-primary" />
        <p className="text-sm font-medium text-[#596375]">{label}</p>
      </div>
    </div>
  );
}
