import { type Bank, EXAMS } from '@usmle/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { Lock, MoreVertical, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { UserMenu } from '@/app/user-menu';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAccount } from '@/lib/account';
import { remote } from '@/lib/api';
import { banks, type Manifest, manifest } from '@/lib/content';
import { db } from '@/lib/db';
import { downloadBank, removeDownload, useDownloads } from '@/lib/downloads';

// Start screen after sign-in: every bank the student can see, grouped by exam, with access and download state.
export function LauncherPage() {
  const access = useAccount(s => s.access);
  const checkin = useAccount(s => s.checkin);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    setRefreshError(false);
    try {
      setRefreshError(!(await checkin()));
    } finally {
      setRefreshing(false);
    }
  };
  const visible = banks.filter(b => !(remote && access[b.id]?.state === 'locked' && b.lockedCard === 'hide'));
  const groups = Object.entries(Object.groupBy(visible, b => b.exam));
  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-t-4 border-t-primary bg-white px-6 py-2">
        <img src="/logo.webp" alt="Aorta Med" width={1047} height={454} className="h-12 w-auto" />
        <UserMenu />
      </header>

      <main className="mx-auto max-w-4xl space-y-8 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold">My QBanks</h1>
          {remote && (
            <Button variant="outline" onClick={() => void refresh()} disabled={refreshing}>
              <RefreshCw className={refreshing ? 'animate-spin' : undefined} /> {refreshing ? 'Refreshing…' : 'Refresh QBanks'}
            </Button>
          )}
        </div>
        {refreshError && (
          <p role="status" className="text-sm text-destructive">
            Could not refresh the catalog. Try again.
          </p>
        )}
        {groups.map(([exam, list]) => (
          <section key={exam} className="space-y-3">
            <h2 className="border-b pb-2 text-lg font-medium">{EXAMS[exam as keyof typeof EXAMS]}</h2>
            {list?.map(bank => (
              <BankCard key={bank.id} bank={bank} />
            ))}
          </section>
        ))}
      </main>
    </div>
  );
}

const mbFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mb = (bytes: number) => `${mbFormat.format(bytes / 1_000_000)} MB`;

function BankCard({ bank }: { bank: Bank }) {
  const access = useAccount(s => s.access[bank.id]);
  const { state: downloads, partials, progress } = useDownloads();
  const [m, setM] = useState<Manifest>();
  const [error, setError] = useState<string>();
  const locked = remote && access?.state === 'locked';
  useEffect(() => {
    if (remote && !locked) manifest(bank.id).then(setM, e => setError(e.message));
  }, [bank.id, locked]);
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).toArray(), [bank.id]);

  const used = new Set(tests?.flatMap(t => t.items.map(i => i.qid))).size;
  const last = Math.max(0, ...(tests ?? []).map(t => t.updatedAt ?? t.createdAt));
  const downloaded = downloads[bank.id];
  const transfer = progress.get(bank.id);
  const percent = transfer?.total ? Math.min(100, Math.floor((transfer.bytes / transfer.total) * 100)) : 0;
  const downloadText = transfer?.total ? `${mb(transfer.bytes)} of ${mb(transfer.total)}` : 'Preparing download…';
  const ready = !remote || downloaded !== undefined;
  const run = async (fn: () => Promise<void>) => {
    setError(undefined);
    try {
      await fn();
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  };

  let action = (
    <Button asChild>
      <Link to={`/bank/${bank.id}`}>Launch</Link>
    </Button>
  );
  if (locked)
    action = (
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Lock className="size-4" /> Locked
      </span>
    );
  else if (transfer)
    action = (
      <div
        className="w-44 max-w-full"
        role="progressbar"
        aria-valuenow={transfer.total ? percent : undefined}
        aria-valuetext={transfer.retrying ? `Retrying · ${downloadText}` : downloadText}
        aria-label={`Downloading ${bank.name}`}
      >
        <div className="h-2 overflow-hidden rounded bg-muted">
          <div className="h-full bg-primary transition-all" style={{ width: `${percent}%` }} />
        </div>
        <div className="mt-1 text-right text-xs tabular-nums text-muted-foreground">
          {transfer.retrying ? 'Retrying · ' : ''}
          {downloadText}
          {transfer.total ? ` (${percent}%)` : ''}
        </div>
      </div>
    );
  else if (!ready && m)
    action = (
      <Button onClick={() => run(() => downloadBank(bank.id))}>
        {partials[bank.id] === m.release ? 'Resume download' : `Download (${mb(m.size)})`}
      </Button>
    );

  return (
    <Card className="py-4">
      <CardContent className="flex items-center justify-between gap-4 px-5">
        <div className="min-w-0">
          <div className="font-medium">{bank.name}</div>
          <div className="text-sm text-muted-foreground">
            {locked ? 'You do not have access to this bank. Ask your administrator to request access.' : bank.description}
          </div>
          {!locked && ready && (m || !remote) && (
            <div className="mt-1 text-xs text-muted-foreground">
              {used} {m && `/ ${m.questions.length}`} used{m && ` · ${Math.round((used / m.questions.length) * 100)}%`}
              {last > 0 && ` · last studied ${new Date(last).toLocaleDateString()}`}
              {access?.expiresAt && ` · access until ${new Date(access.expiresAt).toLocaleDateString()}`}
            </div>
          )}
          {error && <div className="mt-1 text-xs text-destructive">{error}</div>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {ready && m && downloaded !== undefined && m.release > downloaded && !transfer && !locked && (
            <Button variant="outline" onClick={() => run(() => downloadBank(bank.id))}>
              {partials[bank.id] === m.release ? 'Resume update' : 'Update'}
            </Button>
          )}
          {action}
          {remote && downloaded !== undefined && !transfer && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={`More for ${bank.name}`}>
                  <MoreVertical />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => run(() => removeDownload(bank.id))}>
                  Remove download (progress is kept)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
