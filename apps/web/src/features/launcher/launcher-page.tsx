import { type Bank, EXAMS, forExam } from '@app/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, BookOpen, HeartHandshake, Lock, MoreVertical, RefreshCw, Search } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { profileOf, STUDY_EXAMS } from '@/features/setup/profile';
import { useAccount } from '@/lib/account';
import { remote } from '@/lib/api';
import { banks, type Manifest, manifest } from '@/lib/content';
import { db } from '@/lib/db';
import { bankMediaSize, downloadBank, pauseBankDownload, removeDownload, splitsMedia, useDownloads } from '@/lib/downloads';
import { useSession } from '@/lib/supabase';
import { WorkspaceFrame } from './workspace-frame';

const number = new Intl.NumberFormat();
const bankLogos = [
  [/^uworld(?:-|$)/i, 'uworld.png'],
  [/^amboss(?:-|$)/i, 'amboss.png'],
  [/^(?:nbme(?:-|[0-9]|$)|cms(?:-|$))/i, 'nbme.jpg'],
  [/^mehlman(?:-|$)/i, 'mehlman.png'],
  [/^pastest(?:-|$)/i, 'pastest.svg'],
  [/^(?:abim|american-board-of-internal-medicine)(?:-|$)/i, 'abim.svg'],
] as const;

function useCatalog() {
  const access = useAccount(s => s.access);
  const { state: downloads } = useDownloads();
  const visible = banks.filter(b => !(remote && access[b.id]?.state === 'locked' && b.lockedCard === 'hide'));
  return {
    installed: visible.filter(bank => !remote || downloads[bank.id] !== undefined),
    all: visible,
  };
}

function useRefresh() {
  const checkin = useAccount(s => s.checkin);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = async () => {
    setRefreshing(true);
    setFailed(false);
    try {
      const updated = await checkin();
      setFailed(!updated);
      if (updated) setRevision(n => n + 1);
    } finally {
      setRefreshing(false);
    }
  };
  return { refreshing, failed, revision, refresh };
}

function PageHeader({
  title,
  subtitle,
  refresh,
  action,
}: {
  title: string;
  subtitle: string;
  refresh: ReturnType<typeof useRefresh>;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-[34px] leading-tight font-normal text-[#1f2530] sm:text-[40px]">{title}</h1>
        <p className="mt-1 text-[15px] text-[#6b7482]">{subtitle}</p>
        {refresh.failed && (
          <p role="status" className="mt-1 text-sm text-destructive">
            Could not refresh. Try again.
          </p>
        )}
      </div>
      <div className="flex gap-2">
        {remote && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void refresh.refresh()}
            disabled={refresh.refreshing}
            aria-label="Refresh QBanks"
          >
            <RefreshCw className={refresh.refreshing ? 'animate-spin' : undefined} />
          </Button>
        )}
        {action}
      </div>
    </header>
  );
}

const cardPill =
  'rounded-full bg-primary px-6 text-[15px] font-semibold text-white shadow-sm shadow-primary/30 hover:bg-primary/90';
const pill = 'rounded-full bg-accent px-6 text-[15px] font-medium text-primary shadow-none hover:bg-[#fbdcdd]';

/** One exam's QBanks under its own heading, as the account page groups subscriptions. */
function ExamGroups({ list, revision }: { list: Bank[]; revision: number }) {
  const exams = [...new Set(list.map(b => b.exam))];
  return (
    <div className="space-y-10">
      {exams.map(exam => (
        <section key={exam} aria-labelledby={`exam-${exam}`}>
          <h2 id={`exam-${exam}`} className="border-b border-[#e3e6ea] pb-3 text-[26px] font-normal text-[#2d3540]">
            {EXAMS[exam]}
          </h2>
          <div className="mt-1 space-y-3">
            {list
              .filter(b => b.exam === exam)
              .map(bank => (
                <BankCard key={bank.id} bank={bank} revision={revision} />
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function LauncherPage() {
  const { installed } = useCatalog();
  const refresh = useRefresh();
  return (
    <WorkspaceFrame>
      <div className="space-y-10">
        <PageHeader
          title="My QBanks"
          subtitle={installed.length ? 'Choose a QBank to continue studying.' : 'Your downloaded QBanks appear here.'}
          refresh={refresh}
          action={
            remote &&
            installed.length > 0 && (
              <Button className={pill} asChild>
                <Link to="/get">Browse QBank Library</Link>
              </Button>
            )
          }
        />
        <Link to="/support-education" className="flex items-center gap-3 rounded-xl border bg-card p-4 hover:border-primary/50">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-primary">
            <HeartHandshake className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Support education in Pakistan</span>
            <span className="block text-sm text-muted-foreground">Help keep free study resources available.</span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
        {installed.length ? (
          <div>
            <ExamGroups list={installed} revision={refresh.revision} />
            <p className="mt-3 text-[13px] text-primary">
              Downloaded QBanks work offline. Removing a download keeps your progress.
            </p>
          </div>
        ) : (
          <div className="rounded-[10px] border border-[#e7eaec] bg-white px-6 py-12 text-center">
            <BookOpen className="mx-auto size-9 text-[#b9c0ca]" />
            <h2 className="mt-3 text-lg font-semibold text-[#3c4450]">You don’t have any QBanks yet</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[#7a8494]">
              Browse the QBank Library and download the ones you want to study.
            </p>
            <Button className={`mt-5 ${pill}`} asChild>
              <Link to="/get">Browse QBank Library</Link>
            </Button>
          </div>
        )}
      </div>
    </WorkspaceFrame>
  );
}

/** Every QBank the student can see. Downloaded ones show Launch instead of Download. */
export function GetQBanksPage() {
  const { session } = useSession();
  const profile = profileOf(session);
  const { all } = useCatalog();
  const refresh = useRefresh();
  const [exam, setExam] = useState<string>(profile?.exam ?? 'all');
  const [search, setSearch] = useState('');
  const shown = all.filter(
    b =>
      (exam === 'all' || forExam(b, exam)) &&
      [b.name, EXAMS[b.exam], b.description].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  );
  const chips = [['all', 'All'], ...Object.entries(STUDY_EXAMS).map(([k, v]) => [k, v.replace('USMLE ', '')])];
  return (
    <WorkspaceFrame>
      <div className="space-y-8">
        <PageHeader
          title="QBank Library"
          subtitle="Download a QBank to study it, even offline. Downloaded QBanks open from here or from My QBanks."
          refresh={refresh}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <fieldset className="m-0 min-w-0 border-0 p-0 flex flex-wrap gap-2" aria-label="Exam">
            {chips.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={exam === value}
                onClick={() => setExam(value)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition ${exam === value ? 'bg-accent text-primary' : 'border border-[#e3e6ea] bg-white text-[#596375] hover:border-[#c9ced5]'}`}
              >
                {label}
              </button>
            ))}
          </fieldset>
          <div className="relative w-full max-w-xs">
            <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#8a93a0]" />
            <input
              className="h-11 w-full rounded-xl border border-[#e3e6ea] bg-white pr-3 pl-10 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/10"
              type="search"
              aria-label="Search QBanks"
              placeholder="Search QBanks"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>
        {shown.length ? (
          <ExamGroups list={shown} revision={refresh.revision} />
        ) : (
          <div className="rounded-[10px] border border-[#e7eaec] bg-white p-8 text-center text-[#6b7482]">
            {search ? 'No QBanks match this search.' : 'No QBanks for this exam yet.'}
          </div>
        )}
      </div>
    </WorkspaceFrame>
  );
}

const mbFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mb = (bytes: number) => `${mbFormat.format(bytes / 1_000_000)} MB`;

const numberedCms =
  /^(?:emergency-medicine|family-medicine|medicine|neurology|ob-gyn|pediatrics|pedtiatrics|psychiatry|surgery|form)-[0-9]+$/i;

function BankCard({ bank, revision }: { bank: Bank; revision: number }) {
  const logo =
    bankLogos.find(([matches]) => matches.test(bank.id))?.[1] ??
    (bank.exam === 'step2ck' && numberedCms.test(bank.id) ? 'nbme.jpg' : undefined);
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
    <Button className={cardPill} asChild>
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
      <Button
        className={`h-auto min-h-10 max-w-full whitespace-normal ${cardPill}`}
        onClick={() => run(() => downloadBank(bank.id))}
      >
        {partials[bank.id] === m.release ? 'Resume download' : `${practiceLabel} (${mb(m.size - mediaBytes)})`}
      </Button>
    ) : (
      <Button className={cardPill} disabled>
        {error ? 'Download unavailable' : 'Checking download…'}
      </Button>
    );

  return (
    <div
      className={`relative min-w-0 overflow-hidden rounded-[10px] border border-[#e7eaec] bg-white p-5 text-[#1f2530] shadow-[0_8px_24px_-16px_rgba(16,24,40,0.25)] transition-shadow hover:shadow-[0_14px_32px_-16px_rgba(16,24,40,0.32)] ${locked ? 'opacity-75' : ''}`}
    >
      <div className="relative flex flex-wrap items-center gap-4">
        <div className="qbank-logo grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-[#eef0f2] bg-white text-primary shadow-sm">
          {logo ? (
            <img className="h-12 w-14 object-contain" src={`/qbank-logos/${logo}`} alt="" width={56} height={48} />
          ) : (
            <BookOpen className="size-6" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xl font-semibold tracking-tight">{bank.name}</div>
          <div className="text-sm text-[#6b7482]">
            {locked
              ? access?.reason === 'exam'
                ? `For ${[bank.exam, ...(bank.exams ?? [])].map(e => EXAMS[e]).join(', ')} students. Use an account set up for that exam.`
                : 'Locked. Ask your administrator for access.'
              : coverage}
          </div>
          {!locked && ready && (m || !remote) && total > 0 && (
            <div className="mt-2.5 max-w-64">
              <div className="h-1.5 overflow-hidden rounded-full bg-[#eef0f2]">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.min(100, Math.round((used / total) * 100))}%` }}
                />
              </div>
              <div className="mt-1 text-xs text-[#8d99a6] tabular-nums">
                {number.format(used)} / {number.format(total)} studied
                {access?.expiresAt && ` · until ${new Date(access.expiresAt).toLocaleDateString()}`}
              </div>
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
            <Button className={cardPill} asChild>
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
      </div>
    </div>
  );
}
