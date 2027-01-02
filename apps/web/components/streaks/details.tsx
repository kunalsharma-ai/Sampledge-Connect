'use client';
import * as React from 'react';
import { PointsNote } from '../rewards/policy';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Gift,
  Hourglass,
  Lock,
  Snowflake,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  BADGE_POINTS,
  STREAK_RANKS,
  LOCKER_ITEMS,
  REWARD_CATEGORIES,
  STREAK_INFO,
  streakInfo,
  badgeInfo,
  rewardCategoryInfo,
  type DayDetail,
  type ExpiredReward,
  type MilestoneView,
  type PendingReward,
  type RedeemOption,
  type RewardCategory,
  type RewardRef,
  type RewardTxn,
  type RewardTxnQuery,
  type RewardsSummary,
  type StreakDetails,
  type StreakId,
  type StreakView,
  type StreaksOverview,
  REWARD_TXN_LABELS,
  txnSigned,
  streakName,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, cn, useToast } from '@sampledge/ui';
import { useStreaksApi } from '@/lib/streaks';
import { Emblem } from '../ranks/emblem';
import { restoreText } from './flame';
import { ConfirmDialog } from '../games/confirm-dialog';

/**
 * Clickable details for Streaks & Rewards (docs/streaks.md → Rewards wallet, Streak details).
 * Every card, stat, day, badge, milestone, reward and history row opens one of these, with
 * real data from the server. One dialog at a time; Back returns to the previous one.
 */
export type Detail =
  | { kind: 'points' }
  | { kind: 'lifetime' }
  | { kind: 'redeemed' }
  | { kind: 'pending-list' }
  | { kind: 'expired-list' }
  | { kind: 'category'; id: RewardCategory }
  | { kind: 'history'; query?: RewardTxnQuery; title?: string }
  | { kind: 'txn'; id: string }
  | { kind: 'option'; id: string }
  | { kind: 'pending'; item: PendingReward }
  | { kind: 'expired'; item: ExpiredReward }
  | { kind: 'badge'; id: string }
  | { kind: 'streak'; streak: StreakId }
  | { kind: 'current' }
  | { kind: 'longest' }
  | { kind: 'period'; which: 'login' | 'games' | 'weekly' | 'monthly' | 'completion' }
  | { kind: 'day'; day: string }
  | { kind: 'milestone'; id: string }
  | { kind: 'level' }
  | { kind: 'weekly-bonus' };

type Ctx = {
  open: (d: Detail) => void;
  overview: StreaksOverview | null;
  rewards: RewardsSummary | null;
  /** Why the wallet didn't load (shown with Try again). */
  rewardsError?: string | null;
  details: StreakDetails | null;
  reload: () => Promise<void>;
  /** Leave Streaks for another section (Resume a game…). */
  go?: (to: 'games', id?: string) => void;
};
const DetailContext = React.createContext<Ctx | null>(null);
export function useDetail() {
  const c = React.useContext(DetailContext);
  if (!c) throw new Error('useDetail outside DetailProvider');
  return c;
}

/** The details opener when inside Streaks & Rewards (null elsewhere). */
export function useDetailMaybe() {
  return React.useContext(DetailContext);
}

export function DetailProvider({
  overview,
  rewards,
  rewardsError = null,
  details,
  reload,
  go,
  children,
}: Omit<Ctx, 'open'> & { children: React.ReactNode }) {
  const [stack, setStack] = React.useState<Detail[]>([]);
  const open = React.useCallback((d: Detail) => setStack((s) => [...s, d]), []);
  const value = React.useMemo(
    () => ({ open, overview, rewards, rewardsError, details, reload, go }),
    [open, overview, rewards, rewardsError, details, reload, go],
  );
  const top = stack[stack.length - 1];
  return (
    <DetailContext.Provider value={value}>
      {children}
      <Dialog open={!!top} onOpenChange={(o) => !o && setStack([])}>
        {top ? (
          <DialogContent
            title={titleOf(top, value)}
            className="max-w-lg"
            bodyClassName="flex flex-col gap-4"
          >
            {stack.length > 1 ? (
              <button
                type="button"
                className="-mt-3 self-start text-meta font-semibold text-accent hover:underline"
                onClick={() => setStack((s) => s.slice(0, -1))}
              >
                ← Back
              </button>
            ) : null}
            <div data-testid={`detail-${top.kind}`} className="flex flex-col gap-4">
              <DetailBody d={top} close={() => setStack([])} />
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </DetailContext.Provider>
  );
}

/** Which of the seven flames `rank-30` wears. */
const titlePlace = (id: string) =>
  STREAK_RANKS.filter((r) => r.days <= Number(id.slice(5))).length || 1;

function titleOf(d: Detail, c: Ctx): string {
  switch (d.kind) {
    case 'points':
      return 'Available SampCoins';
    case 'lifetime':
      return 'Lifetime earnings';
    case 'redeemed':
      return 'Used in SampConnect';
    case 'pending-list':
      return 'Pending rewards';
    case 'expired-list':
      return 'Expired rewards';
    case 'category':
      return rewardCategoryInfo(d.id).title;
    case 'history':
      return d.title ?? 'Rewards history';
    case 'txn':
      return 'Transaction';
    case 'option':
      return c.rewards?.options.find((o) => o.id === d.id)?.title ?? 'Reward';
    case 'pending':
      return d.item.title;
    case 'expired':
      return d.item.title;
    case 'badge':
      return (
        c.overview?.badges.find((b) => b.id === d.id)?.title ?? badgeInfo(d.id)?.title ?? 'Badge'
      );
    case 'streak':
      return streakInfo(d.streak).title;
    case 'current':
      return 'Current streak';
    case 'longest':
      return 'Longest streak';
    case 'period':
      return {
        login: 'Daily check-in streak',
        games: 'Daily game streak',
        weekly: 'Weekly streak',
        monthly: 'Monthly streak',
        completion: 'Games finished in a row',
      }[d.which];
    case 'day':
      return fmtLong(d.day);
    case 'milestone': {
      const m = c.details?.milestones.find((x) => x.id === d.id);
      return m ? `${m.days}-day ${streakName(streakInfo(m.kind).title)}` : 'Milestone';
    }
    case 'level':
      return 'Level and SampCoins';
    case 'weekly-bonus':
      return 'Weekly bonus';
  }
}

function DetailBody({ d, close }: { d: Detail; close: () => void }) {
  switch (d.kind) {
    case 'points':
    case 'lifetime':
    case 'redeemed':
      return <PointsDetail which={d.kind} />;
    case 'pending-list':
      return <PendingList />;
    case 'expired-list':
      return <ExpiredList />;
    case 'category':
      return <CategoryDetail id={d.id} />;
    case 'history':
      return <HistoryList initial={d.query ?? {}} />;
    case 'txn':
      return <TxnDetail id={d.id} />;
    case 'option':
      return <OptionDetail id={d.id} />;
    case 'pending':
      return <PendingDetail item={d.item} close={close} />;
    case 'expired':
      return <ExpiredDetail item={d.item} />;
    case 'badge':
      return <BadgeDetail id={d.id} />;
    case 'streak':
      return <StreakDetail kind={d.streak} />;
    case 'current':
      return <CurrentDetail />;
    case 'longest':
      return <LongestDetail />;
    case 'period':
      return <PeriodDetail which={d.which} />;
    case 'day':
      return <DayView day={d.day} />;
    case 'milestone':
      return <MilestoneDetail id={d.id} />;
    case 'level':
      return <LevelDetail />;
    case 'weekly-bonus':
      return <WeeklyBonusDetail />;
  }
}

// ─── small parts ──────────────────────────────────────────────────────────────

export function fmtLong(day: string) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString([], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
const fmtShort = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
const fmtAt = (iso: string) =>
  new Date(iso).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** A clickable row: icon, title, sub line, value, chevron. */
export function RowButton({
  icon,
  title,
  sub,
  value,
  tone,
  onClick,
  testId,
}: {
  icon: React.ReactNode;
  title: string;
  sub?: React.ReactNode;
  value?: React.ReactNode;
  tone?: string;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 text-left transition hover:-translate-y-px hover:border-border-strong hover:shadow-sm active:translate-y-0"
    >
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-lg text-lg [&_svg]:size-4"
        style={{ background: `${tone ?? '#f97316'}1f`, color: tone ?? '#f97316' }}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label font-semibold text-text">{title}</span>
        {sub ? <span className="block truncate text-meta text-text-muted">{sub}</span> : null}
      </span>
      {value !== undefined ? (
        <span className="shrink-0 text-label font-bold text-text">{value}</span>
      ) : null}
      <ChevronRight className="size-4 shrink-0 text-text-subtle" />
    </button>
  );
}

const STATUS_CHIP: Record<string, { cls: string; label: string; icon: React.ReactNode }> = {
  completed: {
    cls: 'bg-success/15 text-success',
    label: 'Completed',
    icon: <CheckCircle2 className="size-3" />,
  },
  pending: {
    cls: 'bg-warning/15 text-warning',
    label: 'Pending',
    icon: <Hourglass className="size-3" />,
  },
  failed: {
    cls: 'bg-danger/15 text-danger',
    label: 'Unsuccessful',
    icon: <XCircle className="size-3" />,
  },
};
export function StatusChip({ status }: { status: keyof typeof STATUS_CHIP }) {
  const s = STATUS_CHIP[status]!;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
        s.cls,
      )}
    >
      {s.icon}
      {s.label}
    </span>
  );
}

export const MILESTONE_LOOK: Record<
  MilestoneView['state'],
  { label: string; cls: string; icon: React.ReactNode }
> = {
  completed: {
    label: 'Completed',
    cls: 'bg-success/15 text-success ring-success/40',
    icon: <CheckCircle2 className="size-3" />,
  },
  active: {
    label: 'Active',
    cls: 'bg-[#f97316]/15 text-[#f97316] ring-[#f97316]/50',
    icon: <Flame className="size-3" />,
  },
  upcoming: {
    label: 'Upcoming',
    cls: 'bg-info/15 text-info ring-info/40',
    icon: <Clock className="size-3" />,
  },
  missed: {
    label: 'Missed',
    cls: 'bg-danger/15 text-danger ring-danger/40',
    icon: <AlertCircle className="size-3" />,
  },
  locked: {
    label: 'Locked',
    cls: 'bg-surface-raised text-text-muted ring-border',
    icon: <Lock className="size-3" />,
  },
};
export function StateChip({ state }: { state: MilestoneView['state'] }) {
  const l = MILESTONE_LOOK[state];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1',
        l.cls,
      )}
    >
      {l.icon}
      {l.label}
    </span>
  );
}

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-border rounded-xl border border-border bg-surface">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-start justify-between gap-4 px-3 py-2 text-label">
          <dt className="text-text-muted">{k}</dt>
          <dd className="text-right font-semibold text-text">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Note({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'warn' }) {
  return (
    <p
      className={cn(
        'rounded-xl p-3 text-meta',
        tone === 'warn' ? 'bg-warning/10 text-text' : 'bg-surface-raised text-text-muted',
      )}
    >
      {children}
    </p>
  );
}

function Loading() {
  return <div className="h-24 animate-pulse rounded-xl bg-surface-raised" />;
}

const signed = (t: RewardTxn) => txnSigned(t);

/** One history row (opens the transaction). */
export function TxnRow({ t }: { t: RewardTxn }) {
  const { open } = useDetail();
  const cat = t.category === 'redeem' ? null : rewardCategoryInfo(t.category);
  return (
    <RowButton
      testId="txn-row"
      icon={
        t.type === 'redeemed' ? (
          <Gift />
        ) : t.type === 'over_cap' ? (
          <Hourglass />
        ) : (
          (cat?.emoji ?? '✨')
        )
      }
      tone={t.type === 'redeemed' ? '#c4693d' : t.type === 'over_cap' ? '#8fa99b' : cat?.color}
      title={t.title}
      sub={
        <>
          {fmtAt(t.at)}
          {t.status !== 'completed' ? ` · ${STATUS_CHIP[t.status]!.label}` : ''}
          {t.type === 'over_cap' ? ' · not credited' : ''}
        </>
      }
      value={
        <span
          className={cn(
            t.type === 'over_cap' || t.status === 'failed'
              ? 'text-text-subtle line-through'
              : t.type === 'redeemed'
                ? 'text-[#c4693d]'
                : 'text-success',
          )}
        >
          {signed(t)}
        </span>
      }
      onClick={() => open({ kind: 'txn', id: t.id })}
    />
  );
}

/** Opens what a reward points at (a streak, a badge, a game…). */
function useOpenRef() {
  const { open, go } = useDetail();
  return (ref: RewardRef | null, close?: () => void) => {
    if (!ref) return null;
    if (ref.kind === 'badge') return () => open({ kind: 'badge', id: ref.id });
    if (ref.kind === 'streak' && (ref.id === 'overall' || ref.id in STREAK_INFO))
      return () => open({ kind: 'streak', streak: ref.id as StreakId });
    if (ref.kind === 'rank') return () => open({ kind: 'badge', id: `rank-${ref.id}` });
    if (ref.kind === 'week') return () => open({ kind: 'weekly-bonus' });
    if (ref.kind === 'item' && ref.id === 'freeze')
      return () => open({ kind: 'option', id: 'freeze' });
    if (ref.kind === 'item' && LOCKER_ITEMS.some((i) => i.id === ref.id))
      return () => open({ kind: 'option', id: ref.id });
    if (ref.kind === 'game' && go)
      return () => {
        close?.();
        go('games', ref.id);
      };
    return null;
  };
}

// ─── wallet details ───────────────────────────────────────────────────────────

function PointsDetail({ which }: { which: 'points' | 'lifetime' | 'redeemed' }) {
  const { rewards: r, open } = useDetail();
  if (!r) return <Loading />;
  return (
    <>
      <div className="rounded-2xl bg-gradient-to-br from-[#f97316] to-[#c2410c] p-4 text-white">
        <p className="text-meta opacity-90">
          {which === 'points'
            ? 'You can spend'
            : which === 'lifetime'
              ? 'Earned in total'
              : 'Spent on rewards'}
        </p>
        <p className="text-display font-black">
          {(which === 'points'
            ? r.available
            : which === 'lifetime'
              ? r.lifetime
              : r.redeemed
          ).toLocaleString()}{' '}
          <span className="text-title">SampCoins</span>
        </p>
        <p className="text-meta opacity-90">
          {r.lifetime.toLocaleString()} earned − {r.redeemed.toLocaleString()} used ={' '}
          {r.available.toLocaleString()} available
        </p>
      </div>
      {which === 'redeemed' ? (
        <HistoryList initial={{ type: 'redeemed' }} />
      ) : (
        <>
          <p className="text-label font-semibold text-text">Where your SampCoins came from</p>
          <div className="flex flex-col gap-2">
            {r.byCategory.map((c) => {
              const info = rewardCategoryInfo(c.id);
              return (
                <RowButton
                  key={c.id}
                  icon={info.emoji}
                  tone={info.color}
                  title={info.title}
                  sub={`${c.count} reward${c.count === 1 ? '' : 's'}`}
                  value={`${c.points.toLocaleString()}`}
                  onClick={() => open({ kind: 'category', id: c.id })}
                />
              );
            })}
            {r.earlier ? (
              <RowButton
                icon={<Sparkles />}
                title="Earlier SampCoins"
                sub="Earned before the rewards history began"
                value={r.earlier.toLocaleString()}
                onClick={() => open({ kind: 'lifetime' })}
              />
            ) : null}
            <RowButton
              icon={<Gift />}
              tone="#c4693d"
              title="Used in SampConnect"
              sub="Items and freezes you bought"
              value={`−${r.redeemed.toLocaleString()}`}
              onClick={() => open({ kind: 'redeemed' })}
            />
          </div>
          <Facts
            rows={[
              ['Earned today', `${r.today} SC`],
              ['Earned this week', `${r.thisWeek} SC`],
              ['Pending', `${r.pending.count} (${r.pending.points} SC)`],
            ]}
          />
          <Note>{r.expiryNote} Spending SampCoins never lowers your level.</Note>
          <Button variant="secondary" onClick={() => open({ kind: 'history' })}>
            See all transactions
          </Button>
        </>
      )}
    </>
  );
}

function CategoryDetail({ id }: { id: RewardCategory }) {
  const { rewards } = useDetail();
  const info = rewardCategoryInfo(id);
  const c = rewards?.byCategory.find((x) => x.id === id);
  return (
    <>
      <div
        className="flex items-center gap-3 rounded-2xl p-3"
        style={{ background: `${info.color}1a` }}
      >
        <span className="text-3xl">{info.emoji}</span>
        <div>
          <p className="text-title font-black text-text">{(c?.points ?? 0).toLocaleString()} SC</p>
          <p className="text-meta text-text-muted">
            {c?.count ?? 0} reward{c?.count === 1 ? '' : 's'} so far
          </p>
        </div>
      </div>
      <Note>{info.blurb}</Note>
      <HistoryList initial={{ type: 'all', category: id }} />
    </>
  );
}

const HISTORY_TABS: { id: NonNullable<RewardTxnQuery['type']>; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'earned', label: 'Earned' },
  { id: 'redeemed', label: 'Used' },
  { id: 'pending', label: 'Pending' },
  { id: 'expired', label: 'Expired' },
];

/** Transaction history with type tabs, a category filter and Load more. */
export function HistoryList({ initial }: { initial: RewardTxnQuery }) {
  const api = useStreaksApi();
  const [q, setQ] = React.useState<RewardTxnQuery>({ type: 'all', ...initial });
  const [items, setItems] = React.useState<RewardTxn[] | null>(null);
  const [next, setNext] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [more, setMore] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    setItems(null);
    setError(null);
    api
      .transactions(q)
      .then((p) => {
        if (!live) return;
        setItems(p.items);
        setNext(p.next);
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [api, q]);
  const loadMore = async () => {
    if (!next) return;
    setMore(true);
    try {
      const p = await api.transactions({ ...q, before: next });
      setItems((x) => [...(x ?? []), ...p.items]);
      setNext(p.next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMore(false);
    }
  };
  return (
    <div className="flex flex-col gap-3" data-testid="history-list">
      <PointsNote about="all" className="self-start" />
      {!initial.day ? (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Transaction type">
          {HISTORY_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={q.type === t.id}
              onClick={() => setQ({ ...q, type: t.id })}
              className={cn(
                'rounded-full px-3 py-1 text-meta font-semibold transition',
                q.type === t.id
                  ? 'bg-accent text-accent-fg'
                  : 'bg-surface-raised text-text-muted hover:text-text',
              )}
            >
              {t.label}
            </button>
          ))}
          <select
            aria-label="Category"
            value={q.category ?? ''}
            onChange={(e) =>
              setQ({ ...q, category: (e.target.value || undefined) as RewardCategory | undefined })
            }
            className="ms-auto rounded-full border border-border bg-surface px-2 py-1 text-meta text-text"
          >
            <option value="">All categories</option>
            {REWARD_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {error ? (
        <StateView state="error" title="History didn’t load" description={error} />
      ) : !items ? (
        <Loading />
      ) : !items.length ? (
        <p className="rounded-xl bg-surface-raised p-4 text-center text-meta text-text-muted">
          Nothing here yet.
          {q.type === 'expired'
            ? ' SampCoins never expire; only SampCoins over the daily cap show here.'
            : ''}
        </p>
      ) : (
        <div className="flex max-h-[45vh] flex-col gap-1.5 overflow-y-auto pe-1">
          {items.map((t) => (
            <TxnRow key={t.id} t={t} />
          ))}
          {next ? (
            <Button variant="ghost" size="sm" loading={more} onClick={() => void loadMore()}>
              Load more
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function TxnDetail({ id }: { id: string }) {
  const api = useStreaksApi();
  const openRef = useOpenRef();
  const [t, setT] = React.useState<RewardTxn | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    api
      .transaction(id)
      .then(setT)
      .catch((e) => setError((e as Error).message));
  }, [api, id]);
  if (error) return <StateView state="error" title="Not found" description={error} />;
  if (!t) return <Loading />;
  const target = openRef(t.ref);
  const cat = t.category === 'redeem' ? null : rewardCategoryInfo(t.category);
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-title font-bold text-text">{t.title}</p>
          <p className="text-meta text-text-muted">{fmtAt(t.at)}</p>
        </div>
        <StatusChip status={t.status} />
      </div>
      <p
        className={cn(
          'text-display font-black',
          t.type === 'over_cap' || t.status === 'failed'
            ? 'text-text-subtle line-through'
            : t.type === 'redeemed'
              ? 'text-[#c4693d]'
              : 'text-success',
        )}
      >
        {signed(t)} SC
      </p>
      <Facts
        rows={[
          ['Type', REWARD_TXN_LABELS[t.type]],
          ['Category', cat ? `${cat.emoji} ${cat.title}` : 'Redemption'],
          ['Counts for', fmtLong(t.day)],
          ...(t.wanted && t.wanted !== t.amount
            ? ([['Would have been', `${t.wanted} SC`]] as [string, React.ReactNode][])
            : []),
        ]}
      />
      <div>
        <p className="text-label font-semibold text-text">
          {t.type === 'redeemed' ? 'What happened' : 'How it was earned'}
        </p>
        <p className="text-body text-text-muted">{t.detail}</p>
      </div>
      {t.reason ? <Note tone={t.status === 'completed' ? 'info' : 'warn'}>{t.reason}</Note> : null}
      {target ? (
        <Button variant="secondary" onClick={target}>
          Open{' '}
          {t.ref?.kind === 'game' ? 'the game' : t.ref?.kind === 'badge' ? 'the badge' : 'details'}
        </Button>
      ) : null}
    </>
  );
}

// ─── redeem ───────────────────────────────────────────────────────────────────

function OptionDetail({ id }: { id: string }) {
  const { rewards, reload, overview } = useDetail();
  const max = overview?.rules.freeze.max ?? 2;
  const api = useStreaksApi();
  const { toast } = useToast();
  const o = rewards?.options.find((x) => x.id === id);
  const [kind, setKind] = React.useState<StreakId | null>(null);
  const [confirm, setConfirm] = React.useState(false);
  const [result, setResult] = React.useState<{
    status: RewardTxn['status'];
    txn: RewardTxn;
  } | null>(null);
  React.useEffect(() => {
    if (o?.streaks && !kind) {
      const first = o.streaks.find((s) => s.current > 0 && s.freezes < max);
      if (first) setKind(first.kind);
    }
  }, [o, kind, max]);
  if (!rewards) return <Loading />;
  if (!o) return <StateView state="empty" title="This reward isn’t available" />;
  const pickedOk =
    o.kind !== 'freeze' ||
    (!!kind && !!o.streaks?.find((s) => s.kind === kind && s.current > 0 && s.freezes < max));
  const canRedeem = o.eligible && !o.owned && pickedOk;
  return (
    <>
      <OptionArt o={o} />
      <p className="text-body text-text-muted">{o.description}</p>
      <Facts
        rows={[
          ['Required SampCoins', `${o.cost.toLocaleString()}`],
          ['Your SampCoins', `${rewards.available.toLocaleString()}`],
          ['Eligible now', o.owned ? 'Already yours' : canRedeem ? 'Yes' : 'Not yet'],
          ['Expiry', o.kind === 'freeze' ? 'Lasts until used' : 'Never expires'],
        ]}
      />
      <div>
        <p className="text-label font-semibold text-text">Conditions</p>
        <ul className="mt-1 list-disc ps-5 text-meta text-text-muted">
          {o.conditions.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
      {o.kind === 'freeze' && o.streaks ? (
        <div>
          <p className="mb-1 text-label font-semibold text-text">Which streak?</p>
          <div className="grid grid-cols-2 gap-1.5">
            {o.streaks.map((s) => {
              const ok = s.current > 0 && s.freezes < max;
              return (
                <button
                  key={s.kind}
                  type="button"
                  disabled={!ok}
                  onClick={() => setKind(s.kind)}
                  aria-pressed={kind === s.kind}
                  className={cn(
                    'rounded-xl border p-2 text-left text-meta transition',
                    kind === s.kind ? 'border-accent bg-accent/10' : 'border-border bg-surface',
                    !ok && 'cursor-not-allowed opacity-50',
                  )}
                >
                  <span className="block font-semibold text-text">
                    {s.emoji} {s.title}
                  </span>
                  <span className="text-text-muted">
                    {s.current ? `${s.current} days` : 'Not running'} · {s.freezes}/{max} ❄️
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      {result ? (
        <div
          data-testid="redeem-result"
          className={cn(
            'flex items-start gap-2 rounded-xl p-3 text-label',
            result.status === 'completed'
              ? 'bg-success/10 text-success'
              : result.status === 'pending'
                ? 'bg-warning/10 text-warning'
                : 'bg-danger/10 text-danger',
          )}
        >
          {result.status === 'completed' ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          ) : result.status === 'pending' ? (
            <Hourglass className="mt-0.5 size-4 shrink-0" />
          ) : (
            <XCircle className="mt-0.5 size-4 shrink-0" />
          )}
          <span>
            <b>
              {result.status === 'completed'
                ? 'Unlocked!'
                : result.status === 'pending'
                  ? 'Processing…'
                  : 'Not unlocked'}
            </b>{' '}
            {result.status === 'completed'
              ? o.kind === 'freeze'
                ? 'The freeze is on your streak.'
                : 'It’s in your Locker: put it on any time.'
              : (result.txn.reason ?? result.txn.detail)}
          </span>
        </div>
      ) : null}
      {!o.owned ? (
        <>
          {!canRedeem && o.blocked ? <Note tone="warn">{o.blocked}</Note> : null}
          <Button
            disabled={!canRedeem}
            onClick={() => setConfirm(true)}
            data-testid="redeem-button"
          >
            <Gift /> Unlock for {o.cost.toLocaleString()} SC
          </Button>
        </>
      ) : null}
      <ConfirmDialog
        open={confirm}
        title={`Unlock ${o.title}?`}
        description={`${o.cost.toLocaleString()} SC will be taken from your ${rewards.available.toLocaleString()} available SampCoins. Your level doesn’t change.`}
        confirm="Unlock"
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          try {
            const r = await api.redeem(o.id, o.kind === 'freeze' ? (kind ?? undefined) : undefined);
            setResult(r);
            setConfirm(false);
            toast({
              tone:
                r.status === 'completed' ? 'success' : r.status === 'pending' ? 'info' : 'danger',
              title:
                r.status === 'completed'
                  ? `Unlocked ${o.title}`
                  : r.status === 'pending'
                    ? 'Redemption is processing'
                    : 'Redemption unsuccessful',
              description: r.status === 'failed' ? (r.txn.reason ?? undefined) : undefined,
            });
            await reload();
          } catch (e) {
            setConfirm(false);
            toast({
              tone: 'danger',
              title: 'Redemption failed',
              description: (e as Error).message,
            });
          }
        }}
      />
    </>
  );
}

export function OptionArt({ o, small = false }: { o: RedeemOption; small?: boolean }) {
  const c = o.colors;
  return (
    <span
      className={cn(
        'relative flex items-center justify-center rounded-2xl',
        small ? 'h-20 w-full' : 'h-28 w-full',
      )}
      style={{
        background:
          o.kind === 'flair'
            ? `${c[0]}22`
            : `linear-gradient(135deg, ${c.slice(0, 3).join(', ')}${c.length < 2 ? `, ${c[0]}` : ''})`,
      }}
    >
      {o.kind === 'frame' ? (
        <span
          className="flex size-14 items-center justify-center rounded-full bg-surface text-2xl ring-4"
          style={{ boxShadow: `0 0 0 4px ${c[1] ?? c[0]}` }}
        >
          {o.emoji}
        </span>
      ) : o.kind === 'flair' ? (
        <span
          className="rounded-full px-3 py-1 text-label font-bold text-white shadow"
          style={{ background: c[0] }}
        >
          {o.emoji} {o.title}
        </span>
      ) : (
        <span className={small ? 'text-3xl' : 'text-5xl'}>{o.emoji}</span>
      )}
      {o.owned ? (
        <span className="absolute right-2 top-2 rounded-full bg-success px-2 py-0.5 text-[10px] font-bold text-white">
          Owned
        </span>
      ) : null}
    </span>
  );
}

// ─── pending / expired ────────────────────────────────────────────────────────

function PendingList() {
  const { rewards, open } = useDetail();
  if (!rewards) return <Loading />;
  if (!rewards.pendingItems.length)
    return <Note>Nothing pending. Rewards are credited as soon as the activity is checked.</Note>;
  return (
    <div className="flex flex-col gap-1.5">
      {rewards.pendingItems.map((p) => (
        <RowButton
          key={p.id}
          icon={p.emoji}
          title={p.title}
          sub={p.reason}
          value={p.points ? `+${p.points}` : undefined}
          onClick={() => open({ kind: 'pending', item: p })}
        />
      ))}
    </div>
  );
}

function PendingDetail({ item: p, close }: { item: PendingReward; close: () => void }) {
  const openRef = useOpenRef();
  const target = openRef(p.ref, close);
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="text-4xl">{p.emoji}</span>
        <div>
          <StatusChip status="pending" />
          <p className="mt-1 text-title font-bold text-text">
            {p.points ? `${p.points} SC when it completes` : 'A reward on its way'}
          </p>
        </div>
      </div>
      <div>
        <p className="text-label font-semibold text-text">Why it is pending</p>
        <p className="text-body text-text-muted">{p.reason}</p>
      </div>
      <div>
        <p className="text-label font-semibold text-text">What completes it</p>
        <p className="text-body text-text-muted">{p.next}</p>
      </div>
      {p.progress ? <Bar done={p.progress.done} goal={p.progress.goal} /> : null}
      {target ? (
        <Button onClick={target}>
          {p.ref?.kind === 'game' ? 'Resume the game' : 'Open details'}
        </Button>
      ) : null}
    </>
  );
}

function ExpiredList() {
  const { rewards, open } = useDetail();
  if (!rewards) return <Loading />;
  return (
    <>
      <Note>{rewards.expiryNote}</Note>
      {rewards.expiredItems.length ? (
        <div className="flex flex-col gap-1.5">
          {rewards.expiredItems.map((p) => (
            <RowButton
              key={p.id}
              icon={p.emoji}
              tone="#8fa99b"
              title={p.title}
              sub={p.reason}
              value={p.points ? `${p.points}` : undefined}
              onClick={() => open({ kind: 'expired', item: p })}
            />
          ))}
        </div>
      ) : (
        <p className="rounded-xl bg-surface-raised p-4 text-center text-meta text-text-muted">
          Nothing expired in the last 30 days.
        </p>
      )}
    </>
  );
}

function ExpiredDetail({ item: p }: { item: ExpiredReward }) {
  const { open } = useDetail();
  return (
    <>
      <p className="text-body text-text-muted">{p.reason}</p>
      <Facts
        rows={[
          ['SampCoins not credited', p.points ? `${p.points}` : '–'],
          ['Ended', fmtLong(p.day)],
        ]}
      />
      {p.id.startsWith('cap:') ? (
        <Button variant="secondary" onClick={() => open({ kind: 'day', day: p.day })}>
          See that day
        </Button>
      ) : p.ref?.kind === 'streak' ? (
        <Button
          variant="secondary"
          onClick={() => open({ kind: 'streak', streak: p.ref!.id as StreakId })}
        >
          Open the streak
        </Button>
      ) : null}
    </>
  );
}

function WeeklyBonusDetail() {
  const { rewards } = useDetail();
  if (!rewards) return <Loading />;
  const w = rewards.weekly;
  return (
    <>
      <p className="text-body text-text-muted">
        Be active (anything that counts for a streak) on {w.goal} days of a week, Monday to Sunday
        in your time zone, for {w.points} SC. Once a week, on top of the daily cap.
      </p>
      <Bar done={Math.min(w.days, w.goal)} goal={w.goal} label="active days this week" />
      <Note>
        {w.claimed ? '✅ Earned this week.' : `${Math.max(0, w.goal - w.days)} more day(s) to go.`}
      </Note>
    </>
  );
}

function Bar({ done, goal, label }: { done: number; goal: number; label?: string }) {
  const pct = Math.min(100, Math.round((done / Math.max(1, goal)) * 100));
  return (
    <div>
      <div
        className="h-2.5 overflow-hidden rounded-full bg-surface-raised"
        role="progressbar"
        aria-valuenow={done}
        aria-valuemax={goal}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#f97316] to-[#c2410c] transition-all duration-700"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1 text-meta text-text-muted">
        {done} of {goal} {label ?? ''}
      </p>
    </div>
  );
}

// ─── badges, levels ───────────────────────────────────────────────────────────

function BadgeDetail({ id }: { id: string }) {
  const api = useStreaksApi();
  const { open } = useDetail();
  const [d, setD] = React.useState<Awaited<ReturnType<typeof api.badge>> | null>(null);
  React.useEffect(() => {
    void api
      .badge(id)
      .then(setD)
      .catch(() => setD(null));
  }, [api, id]);
  // Titles and challenge badges come from the server, as the Console set them.
  const info = d?.badge ?? badgeInfo(id);
  if (!info) return <Loading />;
  const unlocks = LOCKER_ITEMS.filter((i) => 'badge' in i.unlock && i.unlock.badge === id);
  const m = /^streak-(\w+)-(\d+)$/.exec(id);
  return (
    <>
      <div className="flex items-center gap-4">
        {info.group === 'ranks' ? (
          <Emblem system="streak" art={titlePlace(id)} size={76} />
        ) : (
          <span
            className={cn(
              'flex size-16 items-center justify-center rounded-full text-4xl',
              d?.earnedAt && 'sc-badge-shine',
            )}
            style={{ background: `${info.color}26` }}
          >
            {info.emoji}
          </span>
        )}
        <div>
          {d?.earnedAt ? <StateChip state="completed" /> : <StateChip state="locked" />}
          <p className="mt-1 text-meta capitalize text-text-muted">{info.rarity} badge</p>
        </div>
      </div>
      <div>
        <p className="text-label font-semibold text-text">
          {d?.earnedAt ? 'How you earned it' : 'How to earn it'}
        </p>
        <p className="text-body text-text-muted">{info.description}</p>
      </div>
      <Facts
        rows={[
          ['Earned', d?.earnedAt ? fmtAt(d.earnedAt) : 'Not yet'],
          ['SampCoins', `${d?.points ?? BADGE_POINTS[info.rarity]}${d?.txn ? ' (credited)' : ''}`],
          ...(unlocks.length
            ? ([['Unlocks', unlocks.map((u) => `${u.emoji} ${u.title}`).join(', ')]] as [
                string,
                React.ReactNode,
              ][])
            : []),
        ]}
      />
      {d?.txn ? (
        <Button variant="secondary" onClick={() => open({ kind: 'txn', id: d.txn!.id })}>
          See the SampCoins
        </Button>
      ) : null}
      {m && m[1]! in STREAK_INFO ? (
        <Button variant="ghost" onClick={() => open({ kind: 'streak', streak: m[1] as StreakId })}>
          Open the {streakName(streakInfo(m[1] as StreakId).title)}
        </Button>
      ) : null}
    </>
  );
}

function LevelDetail() {
  const { overview, rewards, open } = useDetail();
  if (!overview) return <Loading />;
  const x = overview.xp;
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="text-4xl">{x.tier.emoji}</span>
        <div>
          <p className="text-title font-black text-text">
            Level {x.level} · {x.tier.title}
          </p>
          <p className="text-meta text-text-muted">{x.total.toLocaleString()} lifetime SampCoins</p>
        </div>
      </div>
      {x.nextLevel ? (
        <Bar
          done={x.total - x.levelStart}
          goal={x.nextLevel - x.levelStart}
          label={`SampCoins to level ${x.level + 1}`}
        />
      ) : (
        <Note>Top level reached 👑</Note>
      )}
      <Bar done={x.today} goal={x.cap} label="SampCoins today (daily cap; bonuses are on top)" />
      <ol className="flex flex-col gap-1" aria-label="Recognition levels">
        {[...overview.levels]
          .sort((a, b) => a.from - b.from)
          .map((t) => (
            <li
              key={t.id}
              className={cn(
                'flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-label',
                t.id === x.tier.id ? 'bg-accent/10 font-bold text-text' : 'text-text-muted',
              )}
            >
              <span
                className="flex size-8 items-center justify-center rounded-full text-lg"
                style={{
                  background: `${t.color}33`,
                  boxShadow: x.level >= t.from ? `0 0 0 2px ${t.color}` : undefined,
                }}
              >
                {t.emoji}
              </span>
              <span className="flex-1">{t.title}</span>
              <span className="text-meta">{x.level >= t.from ? 'Reached' : `Level ${t.from}`}</span>
            </li>
          ))}
      </ol>
      <Note>Your level follows lifetime SampCoins, so using SampCoins never lowers it.</Note>
      {rewards ? (
        <Button variant="secondary" onClick={() => open({ kind: 'points' })}>
          SampCoins breakdown
        </Button>
      ) : null}
    </>
  );
}

// ─── streaks ──────────────────────────────────────────────────────────────────

const DAY_LOOK: Record<string, string> = {
  done: 'bg-[#f97316] text-white',
  partial: 'bg-[#fdba74] text-text',
  frozen: 'bg-[#fdc943] text-white',
  paused: 'bg-[#febd56] text-white',
  recovered: 'bg-[#10b981] text-white',
  protected: 'bg-[#82cba7] text-[#002d1e]',
  missed: 'bg-danger/80 text-white',
  today: 'bg-surface ring-2 ring-[#f97316] text-text',
  none: 'bg-surface-raised text-text-muted',
};

function StreakDetail({ kind }: { kind: StreakId }) {
  const { overview, details, open } = useDetail();
  const s = kind === 'overall' ? overview?.overall : overview?.streaks.find((x) => x.kind === kind);
  if (!s) return <Loading />;
  const info = streakInfo(kind);
  const ms = details?.milestones.filter((m) => m.kind === kind) ?? [];
  const runs = details?.history.filter((r) => r.kind === kind).slice(0, 6) ?? [];
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <MiniStat
          label="Current"
          value={`${s.current}`}
          onClick={() => open({ kind: 'current' })}
        />
        <MiniStat
          label="Longest"
          value={`${s.longest}`}
          onClick={() => open({ kind: 'longest' })}
        />
        <MiniStat
          label="Freezes"
          value={`${s.freezes}/${overview?.rules.freeze.max ?? s.freezes}`}
          onClick={() => open({ kind: 'option', id: 'freeze' })}
        />
      </div>
      <Note>{info.rule}</Note>
      <div>
        <p className="mb-1 text-label font-semibold text-text">Last 14 days · tap a day</p>
        <div className="grid grid-cols-7 gap-1.5">
          {s.recent.map((d) => (
            <button
              key={d.day}
              type="button"
              onClick={() => open({ kind: 'day', day: d.day })}
              className={cn(
                'flex h-10 flex-col items-center justify-center rounded-lg text-[10px] font-semibold transition hover:scale-105',
                DAY_LOOK[d.state],
              )}
              title={`${fmtShort(d.day)}: ${d.state}`}
            >
              <span>{Number(d.day.slice(8))}</span>
              <span className="opacity-80">
                {d.state === 'done'
                  ? '🔥'
                  : d.state === 'frozen'
                    ? '❄️'
                    : d.state === 'recovered'
                      ? '🦅'
                      : d.state === 'protected'
                        ? '🛡️'
                        : d.state === 'missed'
                          ? '✕'
                          : ''}
              </span>
            </button>
          ))}
        </div>
      </div>
      {s.restore ? (
        <Note tone="warn">
          Your {s.restore.length}-day streak ended.{' '}
          {s.restore.available ? restoreText(overview!.rules.recovery, s) : s.restore.reason}
        </Note>
      ) : null}
      {ms.length ? (
        <div>
          <p className="mb-1 text-label font-semibold text-text">Milestones</p>
          <div className="flex flex-col gap-1.5">
            {ms.map((m) => (
              <MilestoneRow key={m.id} m={m} />
            ))}
          </div>
        </div>
      ) : null}
      {runs.length ? (
        <div>
          <p className="mb-1 text-label font-semibold text-text">Past runs</p>
          <div className="flex flex-col gap-1">
            {runs.map((r) => (
              <RowButton
                key={`${r.start}`}
                icon={info.emoji}
                tone={info.color}
                title={`${r.days} days`}
                sub={`${fmtShort(r.start)} – ${fmtShort(r.end)}${r.state === 'active' ? ' · running' : ''}`}
                onClick={() => open({ kind: 'day', day: r.end })}
              />
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

export function MilestoneRow({ m }: { m: MilestoneView }) {
  const { open } = useDetail();
  const info = streakInfo(m.kind);
  return (
    <button
      type="button"
      data-testid="milestone-row"
      onClick={() => open({ kind: 'milestone', id: m.id })}
      className={cn(
        'flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-left transition hover:-translate-y-px hover:shadow-sm',
        m.state === 'locked' && 'opacity-70',
      )}
    >
      <span
        className={cn(
          'flex size-9 items-center justify-center rounded-full text-sm font-black',
          m.state === 'completed'
            ? 'bg-success text-white'
            : m.state === 'active'
              ? 'bg-[#f97316] text-white'
              : m.state === 'missed'
                ? 'bg-danger text-white'
                : 'bg-surface-raised text-text-muted',
        )}
      >
        {m.state === 'locked' ? <Lock className="size-4" /> : m.days}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label font-semibold text-text">
          {info.emoji} {m.days} days
        </span>
        <span className="block truncate text-meta text-text-muted">
          {m.state === 'completed'
            ? `Earned ${m.earnedAt?.slice(0, 10)}`
            : m.remaining !== null
              ? `${m.remaining} day${m.remaining === 1 ? '' : 's'} to go · +${m.points} SC`
              : ''}
        </span>
      </span>
      <StateChip state={m.state} />
    </button>
  );
}

function MilestoneDetail({ id }: { id: string }) {
  const { details, open } = useDetail();
  const m = details?.milestones.find((x) => x.id === id);
  if (!m) return <Loading />;
  const info = streakInfo(m.kind);
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="text-4xl">{m.badge?.emoji ?? info.emoji}</span>
        <div>
          <StateChip state={m.state} />
          <p className="mt-1 text-meta text-text-muted">{info.title}</p>
        </div>
      </div>
      <p className="text-body text-text">{m.note}</p>
      {m.remaining !== null && m.state !== 'completed' ? (
        <Bar done={m.days - m.remaining} goal={m.days} label="days in a row" />
      ) : null}
      <div>
        <p className="text-label font-semibold text-text">Rewards</p>
        <ul className="mt-1 flex flex-col gap-1 text-meta text-text-muted">
          <li>
            🎁 {m.points} SC
            {m.badge && m.badge.group !== 'ranks'
              ? ` (${m.points - BADGE_POINTS[m.badge.rarity]} milestone bonus + ${BADGE_POINTS[m.badge.rarity]} for the badge)`
              : ''}
          </li>
          {m.badge ? (
            <li>
              <button
                type="button"
                className="text-accent hover:underline"
                onClick={() => open({ kind: 'badge', id: m.badge!.id })}
              >
                {m.badge.emoji} Badge: {m.badge.title}
              </button>
            </li>
          ) : null}
          {m.unlocks.map((u) => (
            <li key={u.id}>
              {u.emoji} Unlocks the {u.title} in your Locker
            </li>
          ))}
        </ul>
      </div>
      <Button variant="secondary" onClick={() => open({ kind: 'streak', streak: m.kind })}>
        Open the streak
      </Button>
    </>
  );
}

function MiniStat({
  label,
  value,
  onClick,
}: {
  label: string;
  value: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border border-border bg-surface p-2.5 text-center transition hover:-translate-y-px hover:shadow-sm"
    >
      <p className="text-title font-black text-text">{value}</p>
      <p className="text-meta text-text-muted">{label}</p>
    </button>
  );
}

function CurrentDetail() {
  const { details, open } = useDetail();
  if (!details) return <Loading />;
  const c = details.current;
  return (
    <>
      <p className="text-display font-black text-text">
        🔥 {c.days} day{c.days === 1 ? '' : 's'}
      </p>
      <p className="text-body text-text-muted">
        {c.kind
          ? `Your longest running streak right now is your ${streakName(streakInfo(c.kind).title)}.`
          : 'No streak is running. Do any activity today to start one.'}
      </p>
      <p className="text-label font-semibold text-text">Complete streak history</p>
      {details.history.length ? (
        <div className="flex max-h-[40vh] flex-col gap-1 overflow-y-auto pe-1">
          {details.history.map((r) => {
            const info = streakInfo(r.kind);
            return (
              <RowButton
                key={`${r.kind}-${r.start}`}
                icon={info.emoji}
                tone={info.color}
                title={`${info.title}: ${r.days} days`}
                sub={`${fmtShort(r.start)} – ${fmtShort(r.end)}`}
                value={
                  r.state === 'active' ? <span className="text-success">Running</span> : 'Ended'
                }
                onClick={() => open({ kind: 'streak', streak: r.kind })}
              />
            );
          })}
        </div>
      ) : (
        <Note>Runs of two days or more show here.</Note>
      )}
    </>
  );
}

function LongestDetail() {
  const { details, open } = useDetail();
  if (!details) return <Loading />;
  const l = details.longest;
  return (
    <>
      <p className="text-display font-black text-text">
        🏆 {l.days} day{l.days === 1 ? '' : 's'}
      </p>
      <Facts
        rows={[
          ['Streak', l.kind ? `${streakInfo(l.kind).emoji} ${streakInfo(l.kind).title}` : '–'],
          ['Reached on', l.day ? fmtLong(l.day) : '–'],
        ]}
      />
      {l.day ? (
        <Button variant="secondary" onClick={() => open({ kind: 'day', day: l.day! })}>
          See that day
        </Button>
      ) : null}
    </>
  );
}

function PeriodDetail({
  which,
}: {
  which: 'login' | 'games' | 'weekly' | 'monthly' | 'completion';
}) {
  const { details, open } = useDetail();
  if (!details) return <Loading />;
  const unit =
    which === 'weekly'
      ? 'week'
      : which === 'monthly'
        ? 'month'
        : which === 'completion'
          ? 'game'
          : 'day';
  const v = which === 'completion' ? { ...details.completion, longestDay: null } : details[which];
  const text = {
    login: 'Counted when you open SampConnect on any device, once a day in your time zone.',
    games: 'A day counts when you finish any game (finished, not quit).',
    weekly: 'A week (Monday to Sunday) counts when anything counted on at least one day.',
    monthly: 'A calendar month counts when anything counted on at least one day.',
    completion:
      'Games you finished one after another. Quitting or restarting a game before the end starts it again.',
  }[which];
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <MiniStat
          label="Current"
          value={`${v.current} ${unit}${v.current === 1 ? '' : 's'}`}
          onClick={() => open({ kind: 'current' })}
        />
        <MiniStat
          label="Longest"
          value={`${v.longest} ${unit}${v.longest === 1 ? '' : 's'}`}
          onClick={() => open({ kind: 'longest' })}
        />
      </div>
      <Note>{text}</Note>
      {'longestDay' in v && v.longestDay ? (
        <Facts rows={[['Longest reached', fmtLong(v.longestDay)]]} />
      ) : null}
      {which === 'login' || which === 'games' ? (
        <Button variant="secondary" onClick={() => open({ kind: 'streak', streak: which })}>
          Open the streak
        </Button>
      ) : null}
    </>
  );
}

/** One calendar day: XP, per streak what happened (and whether a missed day can be recovered). */
export function DayView({ day }: { day: string }) {
  const api = useStreaksApi();
  const [d, setD] = React.useState<DayDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    setD(null);
    api
      .day(day)
      .then(setD)
      .catch((e) => setError((e as Error).message));
  }, [api, day]);
  if (error) return <StateView state="error" title="Day didn’t load" description={error} />;
  if (!d) return <Loading />;
  const label: Record<string, string> = {
    done: 'Done',
    partial: 'Partly done',
    frozen: 'Frozen',
    paused: 'Paused',
    recovered: 'Recovered',
    protected: 'Protected',
    missed: 'Missed',
    today: 'Today',
    none: '–',
  };
  return (
    <>
      <Facts rows={[['SampCoins earned', `${d.xp}`]]} />
      <div className="flex flex-col gap-1.5">
        {d.kinds.map((k) => (
          <div
            key={k.kind}
            data-testid={`day-${k.kind}`}
            className="flex items-start gap-3 rounded-xl border border-border bg-surface px-3 py-2"
          >
            <span className="text-xl">{k.emoji}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-label font-semibold text-text">
                {k.title}
                <span className={cn('rounded-full px-2 py-0.5 text-[10px]', DAY_LOOK[k.state])}>
                  {label[k.state]}
                </span>
                {k.recoverable ? (
                  <span className="rounded-full bg-success/15 px-2 py-0.5 text-[10px] text-success">
                    Recoverable
                  </span>
                ) : null}
              </span>
              <span className="block text-meta text-text-muted">{k.note}</span>
            </span>
          </div>
        ))}
      </div>
      <p className="text-label font-semibold text-text">SampCoins that day</p>
      {d.transactions.length ? (
        <div className="flex max-h-[30vh] flex-col gap-1 overflow-y-auto pe-1">
          {d.transactions.map((t) => (
            <TxnRow key={t.id} t={t} />
          ))}
        </div>
      ) : (
        <Note>No SampCoins recorded that day.</Note>
      )}
    </>
  );
}

// ─── sections on the screens ─────────────────────────────────────────────────

/** Rewards wallet tab. */
export function RewardsTab() {
  const { rewards: r, rewardsError, reload, open } = useDetail();
  if (!r && rewardsError)
    return (
      <StateView
        state="error"
        title="Your rewards didn’t load"
        description={rewardsError}
        action={
          <Button variant="secondary" onClick={() => void reload()}>
            Try again
          </Button>
        }
      />
    );
  if (!r)
    return (
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-surface-raised" />
        ))}
      </div>
    );
  const stats: {
    id: Detail;
    label: string;
    value: string;
    icon: React.ReactNode;
    tone: string;
    testId: string;
  }[] = [
    {
      id: { kind: 'points' },
      label: 'Available SampCoins',
      value: r.available.toLocaleString(),
      icon: <Sparkles />,
      tone: '#f97316',
      testId: 'stat-available',
    },
    {
      id: { kind: 'lifetime' },
      label: 'Total earned (lifetime)',
      value: r.lifetime.toLocaleString(),
      icon: <Trophy />,
      tone: '#f59e0b',
      testId: 'stat-lifetime',
    },
    {
      id: { kind: 'redeemed' },
      label: 'Used',
      value: r.redeemed.toLocaleString(),
      icon: <Gift />,
      tone: '#c4693d',
      testId: 'stat-redeemed',
    },
    {
      id: { kind: 'pending-list' },
      label: 'Pending rewards',
      value: `${r.pending.count}`,
      icon: <Hourglass />,
      tone: '#eab308',
      testId: 'stat-pending',
    },
    {
      id: { kind: 'expired-list' },
      label: 'Expired (30 days)',
      value: `${r.expired.points}`,
      icon: <Clock />,
      tone: '#8fa99b',
      testId: 'stat-expired',
    },
    {
      id: { kind: 'history', query: { type: 'earned' }, title: 'Earned this week' },
      label: 'Earned this week',
      value: `${r.thisWeek}`,
      icon: <CalendarDays />,
      tone: '#10b981',
      testId: 'stat-week',
    },
  ];
  return (
    <div className="flex flex-col gap-5" data-testid="rewards-tab">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {stats.map((s) => (
          <button
            key={s.label}
            type="button"
            data-testid={s.testId}
            onClick={() => open(s.id)}
            className="sc-pop-in group rounded-2xl border border-border bg-surface p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md active:scale-[.99] [&_svg]:size-5"
          >
            <span style={{ color: s.tone }}>{s.icon}</span>
            <p className="mt-2 text-2xl font-black text-text">{s.value}</p>
            <p className="flex items-center gap-1 text-meta text-text-muted">
              {s.label}
              <ChevronRight className="!size-3 opacity-0 transition group-hover:opacity-100" />
            </p>
          </button>
        ))}
      </div>

      <section>
        <h2 className="mb-2 text-title font-bold text-text">Categories</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {r.byCategory.map((c) => {
            const info = rewardCategoryInfo(c.id);
            return (
              <RowButton
                key={c.id}
                testId={`category-${c.id}`}
                icon={info.emoji}
                tone={info.color}
                title={info.title}
                sub={`${c.count} reward${c.count === 1 ? '' : 's'}`}
                value={c.points.toLocaleString()}
                onClick={() => open({ kind: 'category', id: c.id })}
              />
            );
          })}
          <RowButton
            icon="🎁"
            tone="#10b981"
            title="Weekly bonus"
            sub={
              r.weekly.claimed
                ? 'Earned this week'
                : `${Math.min(r.weekly.days, r.weekly.goal)}/${r.weekly.goal} active days`
            }
            value={`+${r.weekly.points}`}
            onClick={() => open({ kind: 'weekly-bonus' })}
          />
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-title font-bold text-text">Unlock with SampCoins</h2>
          <span className="text-meta text-text-muted">Cosmetic items and streak freezes</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {r.options.map((o) => (
            <button
              key={o.id}
              type="button"
              data-testid={`option-${o.id}`}
              onClick={() => open({ kind: 'option', id: o.id })}
              className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-2.5 text-left transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <OptionArt o={o} small />
              <span className="truncate text-label font-semibold text-text">{o.title}</span>
              <span className="flex items-center justify-between text-meta">
                <span className="font-bold text-[#f97316]">{o.cost.toLocaleString()} SC</span>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                    o.owned
                      ? 'bg-success/15 text-success'
                      : o.eligible
                        ? 'bg-accent/15 text-accent'
                        : 'bg-surface-raised text-text-muted',
                  )}
                >
                  {o.owned ? 'Owned' : o.eligible ? 'Unlock' : 'Locked'}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-title font-bold text-text">Recent activity</h2>
            <button
              type="button"
              className="text-meta font-semibold text-accent hover:underline"
              onClick={() => open({ kind: 'history' })}
              data-testid="open-history"
            >
              Transaction history
            </button>
          </div>
          {r.recent.length ? (
            <div className="flex flex-col gap-1.5">
              {r.recent.map((t) => (
                <TxnRow key={t.id} t={t} />
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-surface-raised p-4 text-center text-meta text-text-muted">
              Your SampCoins history starts with your next activity.
            </p>
          )}
        </div>
        <div>
          <h2 className="mb-2 text-title font-bold text-text">Pending</h2>
          {r.pendingItems.length ? (
            <div className="flex flex-col gap-1.5">
              {r.pendingItems.slice(0, 6).map((p) => (
                <RowButton
                  key={p.id}
                  icon={p.emoji}
                  title={p.title}
                  sub={p.next}
                  value={p.points ? `+${p.points}` : undefined}
                  onClick={() => open({ kind: 'pending', item: p })}
                />
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-surface-raised p-4 text-center text-meta text-text-muted">
              Nothing pending.
            </p>
          )}
          <p className="mt-3 flex items-center gap-1.5 text-meta text-text-muted">
            <Snowflake className="size-3.5 text-[#fdc943]" /> {r.expiryNote}
          </p>
        </div>
      </section>
    </div>
  );
}

/** Streak stats row (Today tab): every number opens its details. */
export function StreakStats() {
  const { details: d, open } = useDetail();
  if (!d) return <div className="h-24 animate-pulse rounded-2xl bg-surface-raised" />;
  const items: { label: string; value: string; sub: string; detail: Detail; emoji: string }[] = [
    {
      label: 'Current streak',
      value: `${d.current.days}`,
      sub: d.current.kind ? streakInfo(d.current.kind).title : 'Start today',
      detail: { kind: 'current' },
      emoji: '🔥',
    },
    {
      label: 'Longest streak',
      value: `${d.longest.days}`,
      sub: d.longest.day ? fmtShort(d.longest.day) : '–',
      detail: { kind: 'longest' },
      emoji: '🏆',
    },
    {
      label: 'Daily check-in',
      value: `${d.login.current}`,
      sub: `best ${d.login.longest}`,
      detail: { kind: 'period', which: 'login' },
      emoji: '📲',
    },
    {
      label: 'Game days',
      value: `${d.games.current}`,
      sub: `best ${d.games.longest}`,
      detail: { kind: 'period', which: 'games' },
      emoji: '🎮',
    },
    {
      label: 'Weekly',
      value: `${d.weekly.current}w`,
      sub: `best ${d.weekly.longest}w`,
      detail: { kind: 'period', which: 'weekly' },
      emoji: '📅',
    },
    {
      label: 'Monthly',
      value: `${d.monthly.current}m`,
      sub: `best ${d.monthly.longest}m`,
      detail: { kind: 'period', which: 'monthly' },
      emoji: '🗓️',
    },
    {
      label: 'Games finished in a row',
      value: `${d.completion.current}`,
      sub: `best ${d.completion.longest}`,
      detail: { kind: 'period', which: 'completion' },
      emoji: '✅',
    },
  ];
  return (
    <div
      className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7"
      data-testid="streak-stats"
    >
      {items.map((x) => (
        <button
          key={x.label}
          type="button"
          onClick={() => open(x.detail)}
          className="sc-pop-in rounded-2xl border border-border bg-surface p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md active:scale-[.99]"
        >
          <span className="text-xl">{x.emoji}</span>
          <p className="mt-1 text-2xl font-black text-text">{x.value}</p>
          <p className="truncate text-meta font-semibold text-text">{x.label}</p>
          <p className="truncate text-[11px] text-text-muted">{x.sub}</p>
        </button>
      ))}
    </div>
  );
}

/** Milestones board: active and upcoming first, with filters. */
export function MilestonesBoard() {
  const { details } = useDetail();
  const [filter, setFilter] = React.useState<MilestoneView['state'] | 'all'>('all');
  if (!details) return null;
  const order: MilestoneView['state'][] = ['active', 'missed', 'upcoming', 'completed', 'locked'];
  const list = details.milestones
    .filter((m) => (filter === 'all' ? m.state !== 'locked' : m.state === filter))
    .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || a.days - b.days)
    .slice(0, filter === 'all' ? 12 : 60);
  return (
    <section data-testid="milestones">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-title font-bold text-text">Streak milestones</h2>
        <div className="ms-auto flex flex-wrap gap-1" role="tablist" aria-label="Milestone state">
          {(['all', ...order] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize transition',
                filter === f
                  ? 'bg-accent text-accent-fg'
                  : 'bg-surface-raised text-text-muted hover:text-text',
              )}
            >
              {f === 'all' ? 'Next up' : MILESTONE_LOOK[f].label}
            </button>
          ))}
        </div>
      </div>
      {list.length ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((m) => (
            <MilestoneRow key={m.id} m={m} />
          ))}
        </div>
      ) : (
        <p className="rounded-xl bg-surface-raised p-4 text-center text-meta text-text-muted">
          No{' '}
          {filter === 'all'
            ? ''
            : MILESTONE_LOOK[filter as MilestoneView['state']].label.toLowerCase()}{' '}
          milestones.
        </p>
      )}
    </section>
  );
}

export type { StreakView };
