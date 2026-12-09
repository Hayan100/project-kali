import { Outlet } from 'react-router';
import { UpdateGate } from '@/components/update-banner';
import { LoginPage, NewPasswordPage } from '@/features/auth/login-page';
import { remote } from '@/lib/api';
import { supabase, useSession } from '@/lib/supabase';
import { AccountGate } from './account-gate';

/** Every page sits behind sign-in. */
export function AuthGate() {
  return (
    <UpdateGate>
      <SignedIn />
    </UpdateGate>
  );
}

function SignedIn() {
  const { session, recovery } = useSession();
  if (session === undefined) return null; // checking the saved sign-in; avoids a login flash
  if (supabase && !session) return <LoginPage />;
  if (recovery) return <NewPasswordPage />;
  return remote ? <AccountGate /> : <Outlet />;
}
