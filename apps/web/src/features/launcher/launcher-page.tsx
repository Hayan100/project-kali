import { type Bank, EXAMS } from '@usmle/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Lock, MoreVertical, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAccount } from '@/lib/account';
import { remote } from '@/lib/api';
import { banks, type Manifest, manifest } from '@/lib/content';
import { db } from '@/lib/db';
import { bankMediaSize, downloadBank, pauseBankDownload, removeDownload, splitsMedia, useDownloads } from '@/lib/downloads';
import { useSession } from '@/lib/supabase';
import { WorkspaceFrame } from './workspace-frame';

const number = new Intl.NumberFormat();
const bankLogos: Record<string, string> = {
  'uworld-step-1': '/qbank-logos/uworld.png',
  'amboss-usmle-step-1-2026': '/qbank-logos/amboss.png',
  'nbme-step1': '/qbank-logos/nbme.jpg',
};

export function LauncherPage() {
  const { session } = useSession();
  const profile = session?.user.user_metadata;
  const name = [profile?.display_name, profile?.full_name, profile?.name].find(
    value => typeof value === 'string' && value.trim(),
  );
  const access = useAccount(s => s.access);
  const checkin = useAccount(s => s.checkin);
  const { state: downloads } = useDownloads();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState('');

  const refresh = async () => {
    setRefreshing(true);
    setRefreshError(false);
    try {
      const updated = await checkin();
      setRefreshError(!updated);
      if (updated) setRevision(n => n + 1);
    } finally {
      setRefreshing(false);
    }
  };
  const visible = banks.filter(b => !(remote && access[b.id]?.state === 'locked' && b.lockedCard === 'hide'));
  const installed = visible.filter(bank => !remote || downloads[bank.id] !== undefined);
  const available = visible.filter(bank => remote && downloads[bank.id] === undefined);
  const matching = available.filter(b =>
    [b.name, EXAMS[b.exam], b.description].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  );
  const groups = Object.entries(Object.groupBy(matching, b => b.exam));

  return (
    <WorkspaceFrame>
      <div className="space-y-10">
        <section className="relative isolate flex flex-wrap items-end justify-between gap-5 overflow-hidden rounded-3xl bg-[#141519] p-6 text-white shadow-[0_24px_60px_-30px_rgba(20,21,25,0.6)] sm:p-9">
          <div aria-hidden className="absolute -top-24 -left-16 -z-10 size-80 rounded-full bg-primary/30 blur-[90px]" />
          <div aria-hidden className="absolute -right-24 -bottom-32 -z-10 size-80 rounded-full bg-[#7a5af5]/20 blur-[90px]" />
          <div
            aria-hidden
            className="absolute inset-0 -z-10 bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] bg-[length:22px_22px] [mask-image:linear-gradient(to_right,black,transparent)]"
          />
          <div className="min-w-0">
            <p className="mb-1.5 text-xs font-semibold tracking-[0.18em] text-[#ff8a93] uppercase">
              {name ? `Welcome back, ${String(name).slice(0, 80)}` : 'Welcome to Aorta Med'}
            </p>
            <h1 className="text-3xl font-bold tracking-tight sm:text-[40px]">My QBanks</h1>
            <p className="mt-1.5 text-sm text-white/60">
              {installed.length
                ? `${installed.length} downloaded · pick up where you left off`
                : 'Download a QBank to start studying'}
            </p>
          </div>
          {remote && (
            <Button
              variant="outline"
              className="border-white/15 bg-white/10 text-white backdrop-blur hover:bg-white/20 hover:text-white"
              onClick={() => void refresh()}
              disabled={refreshing}
            >
              <RefreshCw className={refreshing ? 'animate-spin' : undefined} /> {refreshing ? 'Refreshing…' : 'Refresh QBanks'}
            </Button>
          )}
        </section>
        {refreshError && (
          <p role="status" className="text-sm text-destructive">
            Could not refresh the catalog. Try again.
          </p>
        )}
        <section aria-label="Downloaded question banks">
          {installed.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {installed.map(bank => (
                <BankCard key={bank.id} bank={bank} revision={revision} />
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-[#ded2da] bg-white p-6">
              <div>
                <h2 className="font-semibold">No question banks downloaded</h2>
                <p className="text-sm text-muted-foreground">Download a bank to start studying.</p>
              </div>
              <Button variant="outline" asChild>
                <a href="#browse">Browse QBanks</a>
              </Button>
            </div>
          )}
        </section>
        <section id="browse" aria-labelledby="browse-title" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="browse-title" className="text-2xl font-bold tracking-tight">
              Browse more QBanks
            </h2>
            <input
              className="h-10 w-full max-w-xs rounded-lg border bg-white px-3 text-sm"
              type="search"
              aria-label="Search available question banks"
              placeholder="Search available QBanks"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          {groups.length ? (
            groups.map(([exam, list]) => (
              <div key={exam} className="space-y-3">
                <h3 className="font-semibold">{EXAMS[exam as keyof typeof EXAMS]}</h3>
                <div className="grid gap-4 lg:grid-cols-2">
                  {list?.map(bank => (
                    <BankCard key={bank.id} bank={bank} revision={revision} />
                  ))}
                </div>
              </div>
            ))
          ) : (
            <p className="rounded-xl border bg-white p-5 text-muted-foreground">
              {search ? 'No question banks match this search.' : 'You have downloaded all available question banks.'}
            </p>
          )}
        </section>
      </div>
    </WorkspaceFrame>
  );
}

const mbFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mb = (bytes: number) => `${mbFormat.format(bytes / 1_000_000)} MB`;

function BankCard({ bank, revision }: { bank: Bank; revision: number }) {
  const access = useAccount(s => s.access[bank.id]);
  const { state: downloads, partials, media, mediaPartials, progress } = useDownloads();
  const [m, setM] = useState<Manifest>();
  const [error, setError] = useState<string>();
  const locked = remote && access?.state === 'locked';
  useEffect(() => {
    let current = true;
    if (remote && !locked) {
      manifest(bank.id, revision > 0).then(
        result => {
          if (current) {
            setM(result);
            setError(undefined);
          }
        },
        error => {
          if (current) setError(error.message);
        },
      );
    }
    return () => {
      current = false;
    };
  }, [bank.id, locked, revision]);
  const tests = useLiveQuery(() => db.tests.where('bankId').equals(bank.id).toArray(), [bank.id]);

  const used = new Set(tests?.flatMap(t => t.items.filter(i => i.selected || i.timeMs > 0).map(i => i.qid))).size;
  const total = m?.questions.length ?? 0;
  const systems = new Set(m?.questions.map(q => q.system).filter(system => system !== 'Unclassified' && system !== 'All Systems'))
    .size;
  const forms = bank.testMode === 'forms' ? new Set(m?.questions.map(q => q.subject)).size : 0;
  const coverage = [total && `${number.format(total)} questions`, forms && `${forms} forms`, systems && `${systems} systems`]
    .filter(Boolean)
    .join(' · ');
  const last = Math.max(0, ...(tests ?? []).map(t => t.updatedAt ?? t.createdAt));
  const downloaded = downloads[bank.id];
  const transfer = progress.get(bank.id);
  const split = m && splitsMedia(bank.id, m);
  const mediaBytes = split && m ? bankMediaSize(m) : 0;
  const mediaRelease = media[bank.id] ?? downloaded;
  const practiceLabel = split ? 'Download questions and figures' : 'Download';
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
        aria-label={`Downloading ${bank.name}${transfer.kind === 'media' ? ' audio and video' : ''}`}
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
  else if (!ready)
    action = m ? (
      <Button className="h-auto min-h-9 max-w-full whitespace-normal" onClick={() => run(() => downloadBank(bank.id))}>
        {partials[bank.id] === m.release ? 'Resume download' : `${practiceLabel} (${mb(m.size - mediaBytes)})`}
      </Button>
    ) : (
      <Button disabled>{error ? 'Download unavailable' : 'Checking download…'}</Button>
    );

  return (
    <Card className="min-w-0 rounded-xl border-[#e9e0e5] bg-white py-5 shadow-none">
      <CardContent className="flex flex-wrap items-start gap-4 px-5">
        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-[#f6e6ec] text-[#9b2541]">
          {bankLogos[bank.id] ? (
            <img className="size-10 rounded-md object-contain" src={bankLogos[bank.id]} alt="" width={40} height={40} />
          ) : (
            <BookOpen className="size-5" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold">{bank.name}</div>
          <div className="text-sm text-muted-foreground">
            {locked ? 'You do not have access to this bank. Ask your administrator to request access.' : bank.description}
          </div>
          {coverage && <p className="mt-2 text-sm font-semibold text-[#754355]">{coverage}</p>}
          {!locked && ready && (m || !remote) && (
            <div className="mt-1 text-xs text-muted-foreground">
              {number.format(used)} {total > 0 && `/ ${number.format(total)}`} studied
              {total > 0 && ` · ${Math.min(100, Math.round((used / total) * 100))}%`}
              {last > 0 && ` · last studied ${new Date(last).toLocaleDateString()}`}
              {access?.expiresAt && ` · access until ${new Date(access.expiresAt).toLocaleDateString()}`}
            </div>
          )}
          {error && <div className="mt-1 text-xs text-destructive">{error}</div>}
        </div>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:max-w-full">
          {ready && m && downloaded !== undefined && m.release > downloaded && !transfer && !locked && (
            <Button variant="outline" onClick={() => run(() => downloadBank(bank.id))}>
              {partials[bank.id] === m.release ? 'Resume update' : 'Update'}
            </Button>
          )}
          {action}
          {!locked && transfer && (
            <Button variant="outline" onClick={() => pauseBankDownload(bank.id)}>
              Pause download
            </Button>
          )}
          {!locked && split && m && ready && downloaded === m.release && transfer?.kind === 'media' && (
            <Button asChild>
              <Link to={`/bank/${bank.id}`}>Launch</Link>
            </Button>
          )}
          {!locked &&
            split &&
            m &&
            ready &&
            downloaded === m.release &&
            !transfer &&
            (mediaRelease === m.release ? (
              <span className="text-sm text-muted-foreground">Audio and video downloaded</span>
            ) : (
              <Button
                variant="outline"
                className="h-auto min-h-9 max-w-full whitespace-normal"
                onClick={() => run(() => downloadBank(bank.id, 'media'))}
              >
                {mediaPartials[bank.id] === m.release ? 'Resume audio and video' : `Download audio and video (${mb(mediaBytes)})`}
              </Button>
            ))}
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
