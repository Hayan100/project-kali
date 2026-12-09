import { ChevronDown, HeartHandshake, LogOut, Monitor, RotateCcw, Shield, UserRound } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAccount } from '@/lib/account';
import { type AppTheme, appThemes, useAppTheme } from '@/lib/app-theme';
import { ADMIN_EDITION } from '@/lib/edition';
import { signOut, supabase, useSession } from '@/lib/supabase';
import { flushAll } from '@/lib/sync';

export function UserMenu({ compact = false }: { compact?: boolean }) {
  const { email } = useSession();
  const { bankId } = useParams();
  const admin = useAccount(s => s.admin);
  const { theme, setTheme } = useAppTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? 'icon' : 'sm'}
          aria-label="Account menu"
          className={
            compact
              ? 'size-11 shrink-0 rounded-full text-primary-foreground hover:bg-black/10 hover:text-primary-foreground'
              : 'min-w-0 max-w-[42%]'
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
        <DropdownMenuItem asChild>
          <Link to="/support-education">
            <HeartHandshake /> Support education
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Monitor className="size-4" /> Appearance
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={theme} onValueChange={value => setTheme(value as AppTheme)}>
              {appThemes.map(([id, label]) => (
                <DropdownMenuRadioItem key={id} value={id}>
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {bankId && (
          <DropdownMenuItem asChild>
            <Link to={`/bank/${bankId}/reset`}>
              <RotateCcw /> Reset Options
            </Link>
          </DropdownMenuItem>
        )}
        {ADMIN_EDITION && admin && (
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
