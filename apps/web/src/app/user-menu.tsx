import { ChevronDown, LogOut, RotateCcw, Shield, UserRound } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAccount } from '@/lib/account';
import { signOut, supabase, useSession } from '@/lib/supabase';
import { flushAll } from '@/lib/sync';

export function UserMenu({ compact = false }: { compact?: boolean }) {
  const { email } = useSession();
  const { bankId } = useParams();
  const admin = useAccount(s => s.admin);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? 'icon' : 'sm'}
          aria-label="Account menu"
          className={
            compact ? 'size-11 shrink-0 rounded-full text-white hover:bg-white/15 hover:text-white' : 'min-w-0 max-w-[42%]'
          }
        >
          {compact ? (
            <UserRound />
          ) : (
            <>
              <span className="truncate">{email}</span>
              <ChevronDown />
            </>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link to="/profile">
            <UserRound /> Profile settings
          </Link>
        </DropdownMenuItem>
        {bankId && (
          <DropdownMenuItem asChild>
            <Link to={`/bank/${bankId}/reset`}>
              <RotateCcw /> Reset Options
            </Link>
          </DropdownMenuItem>
        )}
        {admin && (
          <DropdownMenuItem asChild>
            <Link to="/admin">
              <Shield /> Admin
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => flushAll().finally(signOut)} disabled={!supabase}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
