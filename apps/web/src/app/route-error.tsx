import { TriangleAlert } from 'lucide-react';
import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { reportCrash } from '@/lib/crash';

/** Shown when a page crashes. The crash is sent to Admin → Crashes; the student's data is untouched. */
export function RouteError() {
  const error = useRouteError();
  const missing = isRouteErrorResponse(error) && error.status === 404; // a wrong address, not a crash
  useEffect(() => {
    if (!missing) reportCrash(error);
  }, [error, missing]);
  return (
    <div className="grid min-h-dvh place-items-center bg-[#f6f7f9] p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#e7eaec] bg-white p-7 text-center">
        <TriangleAlert className="mx-auto size-10 text-primary" />
        <h1 className="mt-3 text-xl font-semibold text-[#1f2530]">{missing ? 'Page not found' : 'Something went wrong'}</h1>
        <p className="mt-1.5 text-sm text-[#596375]">
          {missing ? 'This page doesn’t exist.' : 'We’ve been sent a report and will fix it.'} Your progress is safe.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => location.reload()}
            className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white"
          >
            Reload
          </button>
          <a href="/" className="rounded-xl border px-4 py-2.5 text-sm font-semibold text-[#2d3540]">
            My QBanks
          </a>
        </div>
      </div>
    </div>
  );
}
