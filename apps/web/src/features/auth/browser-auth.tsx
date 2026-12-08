import { CheckCircle2 } from 'lucide-react';
import { useEffect } from 'react';
import { APP_NAME } from '@/lib/brand';
import { signOut, useSession } from '@/lib/supabase';
import { NewPasswordPage, Shell } from './login-page';

/**
 * In a web browser the app does not run; email links still land here. A password-reset link asks for the new password,
 * then everything ends with "open the app". The browser does not stay signed in.
 */
export function BrowserAuthPage() {
  const { session, recovery } = useSession();
  const done = session && !recovery;
  useEffect(() => {
    if (done) void signOut();
  }, [done]);
  if (session === undefined) return null;
  if (recovery) return <NewPasswordPage />;
  const failed = /error_description/.test(location.href);
  return (
    <Shell title={failed ? 'This link has expired' : 'You’re all set'}>
      <div className="space-y-4 text-center">
        {!failed && <CheckCircle2 className="mx-auto size-12 text-[#1f8a4c]" />}
        <p className="text-[#596375]">
          {failed
            ? `Open the ${APP_NAME} app and request a new link.`
            : `Open the ${APP_NAME} app on your phone or computer and sign in to start studying.`}
        </p>
        <a href="/#downloads" className="inline-block rounded-xl border px-4 py-2.5 text-sm font-semibold">
          Download {APP_NAME}
        </a>
      </div>
    </Shell>
  );
}
