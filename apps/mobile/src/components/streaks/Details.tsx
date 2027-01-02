import { Ionicons } from '@expo/vector-icons';
import {
  BADGE_POINTS,
  STREAK_RANKS,
  LOCKER_ITEMS,
  REWARD_CATEGORIES,
  STREAK_INFO,
  restoreText,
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
  type StreaksOverview,
  REWARD_TXN_LABELS,
  txnSigned,
  streakName,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Emblem } from '../ranks/Emblem';
import { confirmThen } from '../../lib/confirm';
import { useGamesApi } from '../../lib/gamesHub';
import { useStreaksApi } from '../../lib/streaks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';

/**
 * Clickable details for Streaks & Rewards on the phone (docs/streaks.md → Rewards wallet,
 * Streak details): the same details as the web screen, in a sheet with Back. Every stat,
 * card, day, badge, milestone, reward and history row opens one, with data from the server.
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
  close: () => void;
  overview: StreaksOverview | null;
  rewards: RewardsSummary | null;
  /** Why the wallet didn't load (shown with Try again). */
  rewardsError?: string | null;
  details: StreakDetails | null;
  reload: () => Promise<void>;
};
const DetailContext = createContext<Ctx | null>(null);
export function useDetail() {
  const c = useContext(DetailContext);
  if (!c) throw new Error('useDetail outside DetailProvider');
  return c;
}
/** The details opener inside Streaks & Rewards (null elsewhere, e.g. the Locker on a profile). */
export function useDetailMaybe() {
  return useContext(DetailContext);
}

export function DetailProvider({
  overview,
  rewards,
  rewardsError = null,
  details,
  reload,
  children,
}: Omit<Ctx, 'open' | 'close'> & { children: React.ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [stack, setStack] = useState<Detail[]>([]);
  const open = useCallback((d: Detail) => setStack((s) => [...s, d]), []);
  const close = useCallback(() => setStack([]), []);
  const value = useMemo(
    () => ({ open, close, overview, rewards, rewardsError, details, reload }),
    [open, close, overview, rewards, rewardsError, details, reload],
  );
  const top = stack[stack.length - 1];
  return (
    <DetailContext.Provider value={value}>
      {children}
      <Modal
        visible={!!top}
        animationType="slide"
        presentationStyle="pageSheet"
        transparent={false}
        onRequestClose={() => setStack((s) => s.slice(0, -1))}
      >
        <View style={{ flex: 1, backgroundColor: c.background }}>
          <View style={[styles.sheetHead, { borderColor: c.border }]}>
            {stack.length > 1 ? (
              <Pressable
                accessibilityLabel="Back"
                onPress={() => setStack((s) => s.slice(0, -1))}
                hitSlop={10}
              >
                <Ionicons name="chevron-back" size={24} color={c.accent} />
              </Pressable>
            ) : null}
            <Text variant="title" style={{ flex: 1 }} numberOfLines={1}>
              {top ? titleOf(top, value) : ''}
            </Text>
            <Pressable accessibilityLabel="Close" onPress={close} hitSlop={10}>
              <Ionicons name="close" size={24} color={c.textSubtle} />
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 60 }}
            testID={top ? `detail-${top.kind}` : undefined}
          >
            {top ? <DetailBody key={stack.length} d={top} /> : null}
          </ScrollView>
        </View>
      </Modal>
    </DetailContext.Provider>
  );
}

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

function DetailBody({ d }: { d: Detail }) {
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
      return <PendingDetail item={d.item} />;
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
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
export const fmtShort = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
const fmtAt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** A tappable row: icon, title, sub line, value, chevron. */
export function RowButton({
  icon,
  title,
  sub,
  value,
  valueColor,
  strike,
  tone = '#f97316',
  onPress,
  testID,
}: {
  icon: React.ReactNode;
  title: string;
  sub?: string;
  value?: string;
  valueColor?: string;
  strike?: boolean;
  tone?: string;
  onPress: () => void;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: c.surfaceRaised, borderColor: c.border, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[styles.rowIcon, { backgroundColor: alpha(tone, 0.14) }]}>
        {typeof icon === 'string' ? <Text style={{ fontSize: 18 }}>{icon}</Text> : icon}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {value !== undefined ? (
        <Text
          variant="label"
          style={{
            color: valueColor ?? c.text,
            fontWeight: '800',
            textDecorationLine: strike ? 'line-through' : 'none',
          }}
        >
          {value}
        </Text>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
    </Pressable>
  );
}

const STATUS_CHIP: Record<RewardTxn['status'], { label: string; icon: string; color: string }> = {
  completed: { label: 'Completed', icon: '✓', color: '#16a34a' },
  pending: { label: 'Pending', icon: '⏳', color: '#d97706' },
  failed: { label: 'Unsuccessful', icon: '✕', color: '#dc2626' },
};
export function StatusChip({ status }: { status: RewardTxn['status'] }) {
  const s = STATUS_CHIP[status];
  return <Chip color={s.color} text={`${s.icon} ${s.label}`} />;
}

export const MILESTONE_LOOK: Record<
  MilestoneView['state'],
  { label: string; icon: string; color: string }
> = {
  completed: { label: 'Completed', icon: '✓', color: '#16a34a' },
  active: { label: 'Active', icon: '🔥', color: '#f97316' },
  upcoming: { label: 'Upcoming', icon: '🕒', color: '#63ab89' },
  missed: { label: 'Missed', icon: '!', color: '#dc2626' },
  locked: { label: 'Locked', icon: '🔒', color: '#8fa99b' },
};
export function StateChip({ state }: { state: MilestoneView['state'] }) {
  const l = MILESTONE_LOOK[state];
  return <Chip color={l.color} text={`${l.icon} ${l.label}`} />;
}
function Chip({ color, text }: { color: string; text: string }) {
  return (
    <View style={[styles.chip, { backgroundColor: alpha(color, 0.15) }]}>
      <Text variant="meta" style={{ color, fontWeight: '700', fontSize: 11 }}>
        {text}
      </Text>
    </View>
  );
}

function Facts({ rows }: { rows: [string, string][] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.facts, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}>
      {rows.map(([k, v], i) => (
        <View
          key={k}
          style={[
            styles.fact,
            i ? { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border } : null,
          ]}
        >
          <Text variant="label" tone="muted">
            {k}
          </Text>
          <Text variant="label" style={{ fontWeight: '700', flexShrink: 1, textAlign: 'right' }}>
            {v}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Note({ children, warn }: { children: React.ReactNode; warn?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      style={[styles.note, { backgroundColor: warn ? alpha(c.warning, 0.12) : c.surfaceSunken }]}
    >
      <Text variant="meta" tone={warn ? 'default' : 'muted'}>
        {children}
      </Text>
    </View>
  );
}

function Loading() {
  const { theme } = useTheme();
  return (
    <View style={[styles.loading, { backgroundColor: theme.colors.surfaceRaised }]}>
      <Text tone="muted">Loading…</Text>
    </View>
  );
}
function Failed({ title, error }: { title: string; error: string }) {
  return (
    <Note warn>
      {title}: {error}
    </Note>
  );
}
function H({ children }: { children: React.ReactNode }) {
  return (
    <Text variant="label" style={{ fontWeight: '700' }}>
      {children}
    </Text>
  );
}

const signed = (t: RewardTxn) => txnSigned(t);
const txnColor = (t: RewardTxn) =>
  t.type === 'over_cap' || t.status === 'failed'
    ? '#8fa99b'
    : t.type === 'redeemed'
      ? '#c4693d'
      : '#16a34a';

/** One history row (opens the transaction). */
export function TxnRow({ t }: { t: RewardTxn }) {
  const { open } = useDetail();
  const cat = t.category === 'redeem' ? null : rewardCategoryInfo(t.category);
  return (
    <RowButton
      testID="txn-row"
      icon={t.type === 'redeemed' ? '🎁' : t.type === 'over_cap' ? '⏳' : (cat?.emoji ?? '✨')}
      tone={t.type === 'redeemed' ? '#c4693d' : t.type === 'over_cap' ? '#8fa99b' : cat?.color}
      title={t.title}
      sub={`${fmtAt(t.at)}${t.status !== 'completed' ? ` · ${STATUS_CHIP[t.status].label}` : ''}${
        t.type === 'over_cap' ? ' · not credited' : ''
      }`}
      value={signed(t)}
      valueColor={txnColor(t)}
      strike={t.type === 'over_cap' || t.status === 'failed'}
      onPress={() => open({ kind: 'txn', id: t.id })}
    />
  );
}

/** Opens what a reward points at (a streak, a badge, a game…). */
function useOpenRef() {
  const { open, close } = useDetail();
  const games = useGamesApi();
  return (ref: RewardRef | null): (() => void) | null => {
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
    if (ref.kind === 'game')
      return () => {
        close();
        void games
          .solo(ref.id)
          .then((s) =>
            router.push({
              pathname: '/games/play',
              params: {
                game: s.game,
                mode: s.mode,
                difficulty: s.difficulty,
                ...(s.daily ? { daily: '1' } : {}),
                resume: s.sessionId,
              },
            }),
          )
          .catch(() => router.push('/games'));
      };
    return null;
  };
}

function Bar({ done, goal, label }: { done: number; goal: number; label?: string }) {
  const { theme } = useTheme();
  const pct = Math.min(100, Math.round((done / Math.max(1, goal)) * 100));
  return (
    <View style={{ gap: 4 }}>
      <View style={[styles.track, { backgroundColor: theme.colors.surfaceSunken }]}>
        <LinearGradient
          colors={['#f97316', '#db2777']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ width: `${pct}%`, height: '100%', borderRadius: 99 }}
        />
      </View>
      <Text variant="meta" tone="muted">
        {done} of {goal} {label ?? ''}
      </Text>
    </View>
  );
}

function MiniStat({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.mini, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
    >
      <Text variant="title">{value}</Text>
      <Text variant="meta" tone="muted">
        {label}
      </Text>
    </Pressable>
  );
}

// ─── wallet details ───────────────────────────────────────────────────────────

function PointsDetail({ which }: { which: 'points' | 'lifetime' | 'redeemed' }) {
  const { rewards: r, open } = useDetail();
  if (!r) return <Loading />;
  const n = which === 'points' ? r.available : which === 'lifetime' ? r.lifetime : r.redeemed;
  return (
    <>
      <LinearGradient
        colors={['#f97316', '#db2777']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.money}
      >
        <Text variant="meta" style={{ color: '#fff', opacity: 0.9 }}>
          {which === 'points'
            ? 'You can spend'
            : which === 'lifetime'
              ? 'Earned in total'
              : 'Spent on rewards'}
        </Text>
        <Text variant="display" style={{ color: '#fff' }}>
          {n.toLocaleString()} SC
        </Text>
        <Text variant="meta" style={{ color: '#fff', opacity: 0.9 }}>
          {r.lifetime.toLocaleString()} earned − {r.redeemed.toLocaleString()} used ={' '}
          {r.available.toLocaleString()} available
        </Text>
      </LinearGradient>
      {which === 'redeemed' ? (
        <HistoryList initial={{ type: 'redeemed' }} />
      ) : (
        <>
          <H>Where your SampCoins came from</H>
          {r.byCategory.map((c) => {
            const info = rewardCategoryInfo(c.id);
            return (
              <RowButton
                key={c.id}
                icon={info.emoji}
                tone={info.color}
                title={info.title}
                sub={`${c.count} reward${c.count === 1 ? '' : 's'}`}
                value={c.points.toLocaleString()}
                onPress={() => open({ kind: 'category', id: c.id })}
              />
            );
          })}
          {r.earlier ? (
            <RowButton
              icon="✨"
              title="Earlier SampCoins"
              sub="Earned before the rewards history began"
              value={r.earlier.toLocaleString()}
              onPress={() => open({ kind: 'lifetime' })}
            />
          ) : null}
          <RowButton
            icon="🎁"
            tone="#c4693d"
            title="Used in SampConnect"
            sub="Items and freezes you bought"
            value={`−${r.redeemed.toLocaleString()}`}
            onPress={() => open({ kind: 'redeemed' })}
          />
          <Facts
            rows={[
              ['Earned today', `${r.today} SC`],
              ['Earned this week', `${r.thisWeek} SC`],
              ['Pending', `${r.pending.count} (${r.pending.points} SC)`],
            ]}
          />
          <Note>{r.expiryNote} Spending SampCoins never lowers your level.</Note>
          <Button
            title="See all transactions"
            kind="quiet"
            onPress={() => open({ kind: 'history' })}
          />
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
      <View style={[styles.banner, { backgroundColor: alpha(info.color, 0.12) }]}>
        <Text style={{ fontSize: 32 }}>{info.emoji}</Text>
        <View>
          <Text variant="title">{(c?.points ?? 0).toLocaleString()} SC</Text>
          <Text variant="meta" tone="muted">
            {c?.count ?? 0} reward{c?.count === 1 ? '' : 's'} so far
          </Text>
        </View>
      </View>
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

/** Transaction history with type tabs, category chips and Load more. */
export function HistoryList({ initial }: { initial: RewardTxnQuery }) {
  const api = useStreaksApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const [q, setQ] = useState<RewardTxnQuery>({ type: 'all', ...initial });
  const [items, setItems] = useState<RewardTxn[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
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
  const pill = (on: boolean, label: string, onPress: () => void) => (
    <Pressable
      key={label}
      onPress={onPress}
      style={[styles.pill, { backgroundColor: on ? c.accent : c.surfaceRaised }]}
    >
      <Text variant="meta" style={{ color: on ? c.onAccent : c.textMuted, fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }} testID="history-list">
      {!initial.day ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {HISTORY_TABS.map((t) =>
                pill(q.type === t.id, t.label, () => setQ({ ...q, type: t.id })),
              )}
            </View>
          </ScrollView>
          {!initial.category ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {pill(!q.category, 'All categories', () => setQ({ ...q, category: undefined }))}
                {REWARD_CATEGORIES.map((x) =>
                  pill(q.category === x.id, `${x.emoji} ${x.title}`, () =>
                    setQ({ ...q, category: x.id }),
                  ),
                )}
              </View>
            </ScrollView>
          ) : null}
        </>
      ) : null}
      {error ? (
        <Failed title="History didn’t load" error={error} />
      ) : !items ? (
        <Loading />
      ) : !items.length ? (
        <Note>
          Nothing here yet.
          {q.type === 'expired'
            ? ' SampCoins never expire; only SampCoins over the daily cap show here.'
            : ''}
        </Note>
      ) : (
        <>
          {items.map((t) => (
            <TxnRow key={t.id} t={t} />
          ))}
          {next ? (
            <Button title="Load more" kind="quiet" busy={more} onPress={() => void loadMore()} />
          ) : null}
        </>
      )}
    </View>
  );
}

function TxnDetail({ id }: { id: string }) {
  const api = useStreaksApi();
  const openRef = useOpenRef();
  const [t, setT] = useState<RewardTxn | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api
      .transaction(id)
      .then(setT)
      .catch((e) => setError((e as Error).message));
  }, [api, id]);
  if (error) return <Failed title="Not found" error={error} />;
  if (!t) return <Loading />;
  const target = openRef(t.ref);
  const cat = t.category === 'redeem' ? null : rewardCategoryInfo(t.category);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text variant="title">{t.title}</Text>
          <Text variant="meta" tone="muted">
            {fmtAt(t.at)}
          </Text>
        </View>
        <StatusChip status={t.status} />
      </View>
      <Text
        variant="display"
        style={{
          color: txnColor(t),
          textDecorationLine:
            t.type === 'over_cap' || t.status === 'failed' ? 'line-through' : 'none',
        }}
      >
        {signed(t)} SC
      </Text>
      <Facts
        rows={[
          ['Type', REWARD_TXN_LABELS[t.type]],
          ['Category', cat ? `${cat.emoji} ${cat.title}` : 'Redemption'],
          ['Counts for', fmtLong(t.day)],
          ...(t.wanted && t.wanted !== t.amount
            ? ([['Would have been', `${t.wanted} SC`]] as [string, string][])
            : []),
        ]}
      />
      <H>{t.type === 'redeemed' ? 'What happened' : 'How it was earned'}</H>
      <Text tone="muted">{t.detail}</Text>
      {t.reason ? <Note warn={t.status !== 'completed'}>{t.reason}</Note> : null}
      {target ? (
        <Button
          title={`Open ${t.ref?.kind === 'game' ? 'the game' : t.ref?.kind === 'badge' ? 'the badge' : 'details'}`}
          kind="quiet"
          onPress={target}
        />
      ) : null}
    </>
  );
}

// ─── redeem ───────────────────────────────────────────────────────────────────

function OptionDetail({ id }: { id: string }) {
  const { rewards, reload, overview } = useDetail();
  const max = overview?.rules.freeze.max ?? 2;
  const api = useStreaksApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const o = rewards?.options.find((x) => x.id === id);
  const [kind, setKind] = useState<StreakId | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ status: RewardTxn['status']; text: string } | null>(null);
  useEffect(() => {
    if (o?.streaks && !kind) {
      const first = o.streaks.find((s) => s.current > 0 && s.freezes < max);
      if (first) setKind(first.kind);
    }
  }, [o, kind, max]);
  if (!rewards) return <Loading />;
  if (!o) return <Note>This reward isn’t available.</Note>;
  const pickedOk =
    o.kind !== 'freeze' ||
    (!!kind && !!o.streaks?.find((s) => s.kind === kind && s.current > 0 && s.freezes < max));
  const canRedeem = o.eligible && !o.owned && pickedOk;
  const redeem = async () => {
    setBusy(true);
    try {
      const r = await api.redeem(o.id, o.kind === 'freeze' ? (kind ?? undefined) : undefined);
      setResult({
        status: r.status,
        text:
          r.status === 'completed'
            ? o.kind === 'freeze'
              ? 'The freeze is on your streak.'
              : 'It’s in your Locker: put it on any time.'
            : (r.txn.reason ?? r.txn.detail),
      });
      await reload();
    } catch (e) {
      setResult({ status: 'failed', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const look = result ? STATUS_CHIP[result.status] : null;
  return (
    <>
      <OptionArt o={o} />
      <Text tone="muted">{o.description}</Text>
      <Facts
        rows={[
          ['Required SampCoins', o.cost.toLocaleString()],
          ['Your SampCoins', rewards.available.toLocaleString()],
          ['Eligible now', o.owned ? 'Already yours' : canRedeem ? 'Yes' : 'Not yet'],
          ['Expiry', o.kind === 'freeze' ? 'Lasts until used' : 'Never expires'],
        ]}
      />
      <H>Conditions</H>
      {o.conditions.map((x) => (
        <Text key={x} variant="meta" tone="muted">
          • {x}
        </Text>
      ))}
      {o.kind === 'freeze' && o.streaks ? (
        <>
          <H>Which streak?</H>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {o.streaks.map((s) => {
              const ok = s.current > 0 && s.freezes < max;
              const on = kind === s.kind;
              return (
                <Pressable
                  key={s.kind}
                  disabled={!ok}
                  onPress={() => setKind(s.kind)}
                  accessibilityState={{ selected: on, disabled: !ok }}
                  style={[
                    styles.pick,
                    {
                      borderColor: on ? c.accent : c.border,
                      backgroundColor: on ? alpha(c.accent, 0.1) : c.surfaceRaised,
                      opacity: ok ? 1 : 0.5,
                    },
                  ]}
                >
                  <Text variant="label">
                    {s.emoji} {s.title}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {s.current ? `${s.current} days` : 'Not running'} · {s.freezes}/{max} ❄️
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
      {result && look ? (
        <View
          testID="redeem-result"
          style={[styles.note, { backgroundColor: alpha(look.color, 0.12) }]}
        >
          <Text variant="label" style={{ color: look.color }}>
            {look.icon}{' '}
            {result.status === 'completed'
              ? 'Unlocked!'
              : result.status === 'pending'
                ? 'Processing…'
                : 'Not unlocked'}{' '}
            <Text variant="label" tone="default">
              {result.text}
            </Text>
          </Text>
        </View>
      ) : null}
      {!o.owned ? (
        <>
          {!canRedeem && o.blocked ? <Note warn>{o.blocked}</Note> : null}
          <Button
            title={`Unlock for ${o.cost.toLocaleString()} SC`}
            icon="gift"
            busy={busy}
            disabled={!canRedeem}
            onPress={() =>
              confirmThen(
                `Unlock ${o.title}?`,
                `${o.cost.toLocaleString()} SC will be taken from your ${rewards.available.toLocaleString()} available SampCoins. Your level doesn’t change.`,
                'Unlock',
                () => void redeem(),
              )
            }
          />
        </>
      ) : null}
    </>
  );
}

export function OptionArt({ o, small = false }: { o: RedeemOption; small?: boolean }) {
  const { theme } = useTheme();
  const cs = o.colors.length > 1 ? o.colors.slice(0, 3) : [o.colors[0]!, o.colors[0]!];
  const inner =
    o.kind === 'frame' ? (
      <View
        style={[
          styles.frameDot,
          { backgroundColor: theme.colors.surface, borderColor: o.colors[1] ?? o.colors[0] },
        ]}
      >
        <Text style={{ fontSize: 24 }}>{o.emoji}</Text>
      </View>
    ) : o.kind === 'flair' ? (
      <View style={[styles.chip, { backgroundColor: o.colors[0], paddingHorizontal: 12 }]}>
        <Text variant="label" style={{ color: '#fff', fontWeight: '800' }}>
          {o.emoji} {o.title}
        </Text>
      </View>
    ) : (
      <Text style={{ fontSize: small ? 30 : 46 }}>{o.emoji}</Text>
    );
  return (
    <View style={{ height: small ? 76 : 110, borderRadius: radius.lg, overflow: 'hidden' }}>
      {o.kind === 'flair' ? (
        <View style={[styles.art, { backgroundColor: alpha(o.colors[0]!, 0.14) }]}>{inner}</View>
      ) : (
        <LinearGradient
          colors={cs as [string, string, ...string[]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.art}
        >
          {inner}
        </LinearGradient>
      )}
      {o.owned ? (
        <View style={[styles.owned]}>
          <Text variant="meta" style={{ color: '#fff', fontWeight: '800', fontSize: 10 }}>
            Owned
          </Text>
        </View>
      ) : null}
    </View>
  );
}

// ─── pending / expired ────────────────────────────────────────────────────────

function PendingList() {
  const { rewards, open } = useDetail();
  if (!rewards) return <Loading />;
  if (!rewards.pendingItems.length)
    return <Note>Nothing pending. Rewards are credited as soon as the activity is checked.</Note>;
  return (
    <>
      {rewards.pendingItems.map((p) => (
        <RowButton
          key={p.id}
          icon={p.emoji}
          title={p.title}
          sub={p.reason}
          value={p.points ? `+${p.points}` : undefined}
          onPress={() => open({ kind: 'pending', item: p })}
        />
      ))}
    </>
  );
}

function PendingDetail({ item: p }: { item: PendingReward }) {
  const target = useOpenRef()(p.ref);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={{ fontSize: 40 }}>{p.emoji}</Text>
        <View style={{ flex: 1, gap: 4, alignItems: 'flex-start' }}>
          <StatusChip status="pending" />
          <Text variant="title">
            {p.points ? `${p.points} SC when it completes` : 'A reward on its way'}
          </Text>
        </View>
      </View>
      <H>Why it is pending</H>
      <Text tone="muted">{p.reason}</Text>
      <H>What completes it</H>
      <Text tone="muted">{p.next}</Text>
      {p.progress ? <Bar done={p.progress.done} goal={p.progress.goal} /> : null}
      {target ? (
        <Button
          title={p.ref?.kind === 'game' ? 'Resume the game' : 'Open details'}
          icon={p.ref?.kind === 'game' ? 'play' : undefined}
          onPress={target}
        />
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
        rewards.expiredItems.map((p) => (
          <RowButton
            key={p.id}
            icon={p.emoji}
            tone="#8fa99b"
            title={p.title}
            sub={p.reason}
            value={p.points ? `${p.points}` : undefined}
            onPress={() => open({ kind: 'expired', item: p })}
          />
        ))
      ) : (
        <Note>Nothing expired in the last 30 days.</Note>
      )}
    </>
  );
}

function ExpiredDetail({ item: p }: { item: ExpiredReward }) {
  const { open } = useDetail();
  return (
    <>
      <Text tone="muted">{p.reason}</Text>
      <Facts
        rows={[
          ['SampCoins not credited', p.points ? `${p.points}` : '–'],
          ['Ended', fmtLong(p.day)],
        ]}
      />
      {p.id.startsWith('cap:') ? (
        <Button
          title="See that day"
          kind="quiet"
          onPress={() => open({ kind: 'day', day: p.day })}
        />
      ) : p.ref?.kind === 'streak' ? (
        <Button
          title="Open the streak"
          kind="quiet"
          onPress={() => open({ kind: 'streak', streak: p.ref!.id as StreakId })}
        />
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
      <Text tone="muted">
        Be active (anything that counts for a streak) on {w.goal} days of a week, Monday to Sunday
        in your time zone, for {w.points} SC. Once a week, on top of the daily cap.
      </Text>
      <Bar done={Math.min(w.days, w.goal)} goal={w.goal} label="active days this week" />
      <Note>
        {w.claimed ? '✅ Earned this week.' : `${Math.max(0, w.goal - w.days)} more day(s) to go.`}
      </Note>
    </>
  );
}

// ─── badges, levels ───────────────────────────────────────────────────────────

/** Which of the seven flames `rank-30` wears. */
const titlePlace = (id: string) =>
  STREAK_RANKS.filter((r) => r.days <= Number(id.slice(5))).length || 1;

function BadgeDetail({ id }: { id: string }) {
  const api = useStreaksApi();
  const { open } = useDetail();
  const [d, setD] = useState<Awaited<ReturnType<typeof api.badge>> | null>(null);
  useEffect(() => {
    void api
      .badge(id)
      .then(setD)
      .catch(() => setD(null));
  }, [api, id]);
  // Ranks and challenge badges come from the server, as they were when earned.
  const info = d?.badge ?? badgeInfo(id);
  if (!info) return <Loading />;
  const unlocks = LOCKER_ITEMS.filter((i) => 'badge' in i.unlock && i.unlock.badge === id);
  const m = /^streak-(\w+)-(\d+)$/.exec(id);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        {info.group === 'ranks' ? (
          <Emblem system="streak" art={titlePlace(id)} size={76} />
        ) : (
          <View style={[styles.badgeBig, { backgroundColor: alpha(info.color, 0.16) }]}>
            <Text style={{ fontSize: 36 }}>{info.emoji}</Text>
          </View>
        )}
        <View style={{ gap: 4, alignItems: 'flex-start' }}>
          <StateChip state={d?.earnedAt ? 'completed' : 'locked'} />
          <Text variant="meta" tone="muted" style={{ textTransform: 'capitalize' }}>
            {info.rarity} badge
          </Text>
        </View>
      </View>
      <H>{d?.earnedAt ? 'How you earned it' : 'How to earn it'}</H>
      <Text tone="muted">{info.description}</Text>
      <Facts
        rows={[
          ['Earned', d?.earnedAt ? fmtAt(d.earnedAt) : 'Not yet'],
          ['SampCoins', `${d?.points ?? BADGE_POINTS[info.rarity]}${d?.txn ? ' (credited)' : ''}`],
          ...(unlocks.length
            ? ([['Unlocks', unlocks.map((u) => `${u.emoji} ${u.title}`).join(', ')]] as [
                string,
                string,
              ][])
            : []),
        ]}
      />
      {d?.txn ? (
        <Button
          title="See the SampCoins"
          kind="quiet"
          onPress={() => open({ kind: 'txn', id: d.txn!.id })}
        />
      ) : null}
      {m && m[1]! in STREAK_INFO ? (
        <Button
          title={`Open the ${streakName(streakInfo(m[1] as StreakId).title)}`}
          kind="quiet"
          onPress={() => open({ kind: 'streak', streak: m[1] as StreakId })}
        />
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={{ fontSize: 40 }}>{x.tier.emoji}</Text>
        <View>
          <Text variant="title">
            Level {x.level} · {x.tier.title}
          </Text>
          <Text variant="meta" tone="muted">
            {x.total.toLocaleString()} lifetime SampCoins
          </Text>
        </View>
      </View>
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
      <View style={{ gap: 6 }} accessibilityLabel="Recognition levels">
        {[...overview.levels]
          .sort((a, b) => a.from - b.from)
          .map((t) => (
            <View
              key={t.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                padding: 6,
                borderRadius: radius.md,
                backgroundColor: t.id === x.tier.id ? alpha(t.color, 0.18) : 'transparent',
              }}
            >
              <Text style={{ fontSize: 20 }}>{t.emoji}</Text>
              <Text variant="label" style={{ flex: 1 }}>
                {t.title}
              </Text>
              <Text variant="meta" tone="muted">
                {x.level >= t.from ? 'Reached' : `Level ${t.from}`}
              </Text>
            </View>
          ))}
      </View>
      <Note>Your level follows lifetime SampCoins, so using SampCoins never lowers it.</Note>
      {rewards ? (
        <Button title="SampCoins breakdown" kind="quiet" onPress={() => open({ kind: 'points' })} />
      ) : null}
    </>
  );
}

// ─── streaks ──────────────────────────────────────────────────────────────────

export const DAY_LOOK: Record<string, { bg: string; fg: string }> = {
  done: { bg: '#f97316', fg: '#fff' },
  partial: { bg: '#fdba74', fg: '#202d27' },
  frozen: { bg: '#fdc943', fg: '#fff' },
  paused: { bg: '#febd56', fg: '#fff' },
  recovered: { bg: '#10b981', fg: '#fff' },
  protected: { bg: '#82cba7', fg: '#002d1e' },
  missed: { bg: '#ef4444', fg: '#fff' },
  today: { bg: 'transparent', fg: '#f97316' },
  none: { bg: 'rgba(148,163,184,.2)', fg: '#8fa99b' },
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
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <MiniStat
          label="Current"
          value={`${s.current}`}
          onPress={() => open({ kind: 'current' })}
        />
        <MiniStat
          label="Longest"
          value={`${s.longest}`}
          onPress={() => open({ kind: 'longest' })}
        />
        <MiniStat
          label="Freezes"
          value={`${s.freezes}/${overview?.rules.freeze.max ?? s.freezes}`}
          onPress={() => open({ kind: 'option', id: 'freeze' })}
        />
      </View>
      <Note>{info.rule}</Note>
      <H>Last 14 days · tap a day</H>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {s.recent.map((d) => {
          const l = DAY_LOOK[d.state] ?? DAY_LOOK.none!;
          return (
            <Pressable
              key={d.day}
              accessibilityLabel={`${fmtShort(d.day)}: ${d.state}`}
              onPress={() => open({ kind: 'day', day: d.day })}
              style={[
                styles.dayCell,
                {
                  backgroundColor: l.bg,
                  borderWidth: d.state === 'today' ? 2 : 0,
                  borderColor: '#f97316',
                },
              ]}
            >
              <Text variant="meta" style={{ color: l.fg, fontWeight: '700', fontSize: 11 }}>
                {Number(d.day.slice(8))}
              </Text>
              <Text style={{ fontSize: 10, color: l.fg }}>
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
                          : ' '}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {s.restore ? (
        <Note warn>
          Your {s.restore.length}-day streak ended.{' '}
          {s.restore.available ? restoreText(overview!.rules.recovery, s) : s.restore.reason}
        </Note>
      ) : null}
      {ms.length ? (
        <>
          <H>Milestones</H>
          {ms.map((m) => (
            <MilestoneRow key={m.id} m={m} />
          ))}
        </>
      ) : null}
      {runs.length ? (
        <>
          <H>Past runs</H>
          {runs.map((r) => (
            <RowButton
              key={r.start}
              icon={info.emoji}
              tone={info.color}
              title={`${r.days} days`}
              sub={`${fmtShort(r.start)} – ${fmtShort(r.end)}${r.state === 'active' ? ' · running' : ''}`}
              onPress={() => open({ kind: 'day', day: r.end })}
            />
          ))}
        </>
      ) : null}
    </>
  );
}

export function MilestoneRow({ m }: { m: MilestoneView }) {
  const { open } = useDetail();
  const { theme } = useTheme();
  const c = theme.colors;
  const info = streakInfo(m.kind);
  const bg =
    m.state === 'completed'
      ? '#16a34a'
      : m.state === 'active'
        ? '#f97316'
        : m.state === 'missed'
          ? '#dc2626'
          : c.surfaceSunken;
  return (
    <Pressable
      testID="milestone-row"
      onPress={() => open({ kind: 'milestone', id: m.id })}
      style={[
        styles.row,
        {
          backgroundColor: c.surfaceRaised,
          borderColor: c.border,
          opacity: m.state === 'locked' ? 0.7 : 1,
        },
      ]}
    >
      <View style={[styles.msDot, { backgroundColor: bg }]}>
        <Text
          variant="label"
          style={{
            color: ['completed', 'active', 'missed'].includes(m.state) ? '#fff' : c.textMuted,
            fontWeight: '900',
          }}
        >
          {m.state === 'locked' ? '🔒' : m.days}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" numberOfLines={1}>
          {info.emoji} {m.days} days
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {m.state === 'completed'
            ? `Earned ${m.earnedAt?.slice(0, 10)}`
            : m.remaining !== null
              ? `${m.remaining} day${m.remaining === 1 ? '' : 's'} to go · +${m.points} SC`
              : ''}
        </Text>
      </View>
      <StateChip state={m.state} />
    </Pressable>
  );
}

function MilestoneDetail({ id }: { id: string }) {
  const { details, open } = useDetail();
  const m = details?.milestones.find((x) => x.id === id);
  if (!m) return <Loading />;
  const info = streakInfo(m.kind);
  const badgePts = m.badge ? BADGE_POINTS[m.badge.rarity] : 0;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={{ fontSize: 40 }}>{m.badge?.emoji ?? info.emoji}</Text>
        <View style={{ gap: 4, alignItems: 'flex-start' }}>
          <StateChip state={m.state} />
          <Text variant="meta" tone="muted">
            {info.title}
          </Text>
        </View>
      </View>
      <Text>{m.note}</Text>
      {m.remaining !== null && m.state !== 'completed' ? (
        <Bar done={m.days - m.remaining} goal={m.days} label="days in a row" />
      ) : null}
      <H>Rewards</H>
      <Text variant="meta" tone="muted">
        🎁 {m.points} SC
        {m.badge && m.badge.group !== 'ranks'
          ? ` (${m.points - badgePts} milestone bonus + ${badgePts} for the badge)`
          : ''}
      </Text>
      {m.badge ? (
        <Text
          variant="meta"
          tone="accent"
          accessibilityRole="button"
          onPress={() => open({ kind: 'badge', id: m.badge!.id })}
        >
          {m.badge.emoji} Badge: {m.badge.title} ›
        </Text>
      ) : null}
      {m.unlocks.map((u) => (
        <Text key={u.id} variant="meta" tone="muted">
          {u.emoji} Unlocks the {u.title} in your Locker
        </Text>
      ))}
      <Button
        title="Open the streak"
        kind="quiet"
        onPress={() => open({ kind: 'streak', streak: m.kind })}
      />
    </>
  );
}

function CurrentDetail() {
  const { details, open } = useDetail();
  if (!details) return <Loading />;
  const c = details.current;
  return (
    <>
      <Text variant="display">
        🔥 {c.days} day{c.days === 1 ? '' : 's'}
      </Text>
      <Text tone="muted">
        {c.kind
          ? `Your longest running streak right now is your ${streakName(streakInfo(c.kind).title)}.`
          : 'No streak is running. Do any activity today to start one.'}
      </Text>
      <H>Complete streak history</H>
      {details.history.length ? (
        details.history.map((r) => {
          const info = streakInfo(r.kind);
          return (
            <RowButton
              key={`${r.kind}-${r.start}`}
              icon={info.emoji}
              tone={info.color}
              title={`${info.title}: ${r.days} days`}
              sub={`${fmtShort(r.start)} – ${fmtShort(r.end)}`}
              value={r.state === 'active' ? 'Running' : 'Ended'}
              valueColor={r.state === 'active' ? '#16a34a' : undefined}
              onPress={() => open({ kind: 'streak', streak: r.kind })}
            />
          );
        })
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
      <Text variant="display">
        🏆 {l.days} day{l.days === 1 ? '' : 's'}
      </Text>
      <Facts
        rows={[
          ['Streak', l.kind ? `${streakInfo(l.kind).emoji} ${streakInfo(l.kind).title}` : '–'],
          ['Reached on', l.day ? fmtLong(l.day) : '–'],
        ]}
      />
      {l.day ? (
        <Button
          title="See that day"
          kind="quiet"
          onPress={() => open({ kind: 'day', day: l.day! })}
        />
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
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <MiniStat
          label="Current"
          value={`${v.current} ${unit}${v.current === 1 ? '' : 's'}`}
          onPress={() => open({ kind: 'current' })}
        />
        <MiniStat
          label="Longest"
          value={`${v.longest} ${unit}${v.longest === 1 ? '' : 's'}`}
          onPress={() => open({ kind: 'longest' })}
        />
      </View>
      <Note>{text}</Note>
      {'longestDay' in v && v.longestDay ? (
        <Facts rows={[['Longest reached', fmtLong(v.longestDay)]]} />
      ) : null}
      {which === 'login' || which === 'games' ? (
        <Button
          title="Open the streak"
          kind="quiet"
          onPress={() => open({ kind: 'streak', streak: which })}
        />
      ) : null}
    </>
  );
}

/** One calendar day: points, and per streak what happened (and if a miss can be recovered). */
function DayView({ day }: { day: string }) {
  const api = useStreaksApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const [d, setD] = useState<DayDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setD(null);
    api
      .day(day)
      .then(setD)
      .catch((e) => setError((e as Error).message));
  }, [api, day]);
  if (error) return <Failed title="Day didn’t load" error={error} />;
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
      {d.kinds.map((k) => {
        const l = DAY_LOOK[k.state] ?? DAY_LOOK.none!;
        return (
          <View
            key={k.kind}
            testID={`day-${k.kind}`}
            style={[styles.row, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          >
            <Text style={{ fontSize: 20 }}>{k.emoji}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <View
                style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}
              >
                <Text variant="label">{k.title}</Text>
                <View
                  style={[
                    styles.chip,
                    {
                      backgroundColor: l.bg === 'transparent' ? alpha('#f97316', 0.15) : l.bg,
                    },
                  ]}
                >
                  <Text variant="meta" style={{ color: l.fg, fontSize: 10, fontWeight: '700' }}>
                    {label[k.state]}
                  </Text>
                </View>
                {k.recoverable ? <Chip color="#16a34a" text="Recoverable" /> : null}
              </View>
              <Text variant="meta" tone="muted">
                {k.note}
              </Text>
            </View>
          </View>
        );
      })}
      <H>SampCoins that day</H>
      {d.transactions.length ? (
        d.transactions.map((t) => <TxnRow key={t.id} t={t} />)
      ) : (
        <Note>No SampCoins recorded that day.</Note>
      )}
    </>
  );
}

// ─── sections on the screen ──────────────────────────────────────────────────

/** Rewards wallet tab. */
export function RewardsTab() {
  const { rewards: r, rewardsError, reload, open } = useDetail();
  const { theme } = useTheme();
  const c = theme.colors;
  if (!r && rewardsError)
    return (
      <View style={{ gap: 8 }}>
        <Failed title="Your rewards didn’t load" error={rewardsError} />
        <Button title="Try again" kind="quiet" onPress={() => void reload()} />
      </View>
    );
  if (!r) return <Loading />;
  const stats: {
    d: Detail;
    label: string;
    value: string;
    emoji: string;
    tone: string;
    id: string;
  }[] = [
    {
      d: { kind: 'points' },
      label: 'Available SampCoins',
      value: r.available.toLocaleString(),
      emoji: '✨',
      tone: '#f97316',
      id: 'stat-available',
    },
    {
      d: { kind: 'lifetime' },
      label: 'Total earned',
      value: r.lifetime.toLocaleString(),
      emoji: '🏆',
      tone: '#f59e0b',
      id: 'stat-lifetime',
    },
    {
      d: { kind: 'redeemed' },
      label: 'Used',
      value: r.redeemed.toLocaleString(),
      emoji: '🎁',
      tone: '#c4693d',
      id: 'stat-redeemed',
    },
    {
      d: { kind: 'pending-list' },
      label: 'Pending rewards',
      value: `${r.pending.count}`,
      emoji: '⏳',
      tone: '#eab308',
      id: 'stat-pending',
    },
    {
      d: { kind: 'expired-list' },
      label: 'Expired (30 days)',
      value: `${r.expired.points}`,
      emoji: '🕒',
      tone: '#8fa99b',
      id: 'stat-expired',
    },
    {
      d: { kind: 'history', query: { type: 'earned' }, title: 'Earned this week' },
      label: 'Earned this week',
      value: `${r.thisWeek}`,
      emoji: '📅',
      tone: '#10b981',
      id: 'stat-week',
    },
  ];
  return (
    <View style={{ gap: space.lg }} testID="rewards-tab">
      <View style={styles.grid2}>
        {stats.map((s) => (
          <Pressable
            key={s.id}
            testID={s.id}
            accessibilityRole="button"
            onPress={() => open(s.d)}
            style={({ pressed }) => [
              styles.stat,
              {
                backgroundColor: c.surfaceRaised,
                borderColor: c.border,
                borderTopColor: s.tone,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              },
            ]}
          >
            <Text style={{ fontSize: 20 }}>{s.emoji}</Text>
            <Text variant="title" style={{ fontSize: 24 }}>
              {s.value}
            </Text>
            <Text variant="meta" tone="muted">
              {s.label} ›
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={{ gap: 8 }}>
        <Text variant="heading">Categories</Text>
        {r.byCategory.map((x) => {
          const info = rewardCategoryInfo(x.id);
          return (
            <RowButton
              key={x.id}
              testID={`category-${x.id}`}
              icon={info.emoji}
              tone={info.color}
              title={info.title}
              sub={`${x.count} reward${x.count === 1 ? '' : 's'}`}
              value={x.points.toLocaleString()}
              onPress={() => open({ kind: 'category', id: x.id })}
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
          onPress={() => open({ kind: 'weekly-bonus' })}
        />
      </View>

      <View style={{ gap: 8 }}>
        <Text variant="heading">Unlock with SampCoins</Text>
        <Text variant="meta" tone="muted">
          Cosmetic items and streak freezes. Spending never lowers your level.
        </Text>
        <View style={styles.grid2}>
          {r.options.map((o) => (
            <Pressable
              key={o.id}
              testID={`option-${o.id}`}
              onPress={() => open({ kind: 'option', id: o.id })}
              style={[styles.option, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            >
              <OptionArt o={o} small />
              <Text variant="label" numberOfLines={1}>
                {o.title}
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="meta" style={{ color: '#f97316', fontWeight: '800' }}>
                  {o.cost.toLocaleString()} SC
                </Text>
                <Text
                  variant="meta"
                  style={{
                    fontWeight: '700',
                    color: o.owned ? '#16a34a' : o.eligible ? c.accent : c.textSubtle,
                  }}
                >
                  {o.owned ? 'Owned' : o.eligible ? 'Unlock' : 'Locked'}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}
        >
          <Text variant="heading">Recent activity</Text>
          <Text
            variant="label"
            tone="accent"
            accessibilityRole="button"
            testID="open-history"
            onPress={() => open({ kind: 'history' })}
          >
            Transaction history ›
          </Text>
        </View>
        {r.recent.length ? (
          r.recent.map((t) => <TxnRow key={t.id} t={t} />)
        ) : (
          <Note>Your SampCoins history starts with your next activity.</Note>
        )}
      </View>

      <View style={{ gap: 8 }}>
        <Text variant="heading">Pending</Text>
        {r.pendingItems.length ? (
          r.pendingItems
            .slice(0, 6)
            .map((p) => (
              <RowButton
                key={p.id}
                icon={p.emoji}
                title={p.title}
                sub={p.next}
                value={p.points ? `+${p.points}` : undefined}
                onPress={() => open({ kind: 'pending', item: p })}
              />
            ))
        ) : (
          <Note>Nothing pending.</Note>
        )}
        <Text variant="meta" tone="muted">
          ❄️ {r.expiryNote}
        </Text>
      </View>
    </View>
  );
}

/** Streak stats (Today tab): every number opens its details. */
export function StreakStats() {
  const { details: d, open } = useDetail();
  const { theme } = useTheme();
  const c = theme.colors;
  if (!d) return <Loading />;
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
      label: 'Games in a row',
      value: `${d.completion.current}`,
      sub: `best ${d.completion.longest}`,
      detail: { kind: 'period', which: 'completion' },
      emoji: '✅',
    },
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8 }}
      testID="streak-stats"
    >
      {items.map((x) => (
        <Pressable
          key={x.label}
          accessibilityRole="button"
          onPress={() => open(x.detail)}
          style={[styles.statSmall, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
        >
          <Text style={{ fontSize: 18 }}>{x.emoji}</Text>
          <Text variant="title" style={{ fontSize: 22 }}>
            {x.value}
          </Text>
          <Text variant="meta" style={{ fontWeight: '700' }} numberOfLines={1}>
            {x.label}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1} style={{ fontSize: 11 }}>
            {x.sub}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Milestones board: active and upcoming first, with state filters. */
export function MilestonesBoard() {
  const { details } = useDetail();
  const { theme } = useTheme();
  const c = theme.colors;
  const [filter, setFilter] = useState<MilestoneView['state'] | 'all'>('all');
  if (!details) return null;
  const order: MilestoneView['state'][] = ['active', 'missed', 'upcoming', 'completed', 'locked'];
  const list = details.milestones
    .filter((m) => (filter === 'all' ? m.state !== 'locked' : m.state === filter))
    .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || a.days - b.days)
    .slice(0, filter === 'all' ? 8 : 40);
  return (
    <View style={{ gap: 8 }} testID="milestones">
      <Text variant="heading">🏁 Streak milestones</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {(['all', ...order] as const).map((f) => (
            <Pressable
              key={f}
              onPress={() => setFilter(f)}
              style={[styles.pill, { backgroundColor: filter === f ? c.accent : c.surfaceRaised }]}
            >
              <Text
                variant="meta"
                style={{ color: filter === f ? c.onAccent : c.textMuted, fontWeight: '700' }}
              >
                {f === 'all' ? 'Next up' : MILESTONE_LOOK[f].label}
              </Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
      {list.length ? (
        list.map((m) => <MilestoneRow key={m.id} m={m} />)
      ) : (
        <Note>
          No {filter === 'all' ? '' : MILESTONE_LOOK[filter].label.toLowerCase()} milestones.
        </Note>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  facts: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, padding: 10 },
  note: { borderRadius: radius.md, padding: 12 },
  loading: { height: 90, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  track: { height: 10, borderRadius: 99, overflow: 'hidden' },
  mini: {
    flex: 1,
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: 10,
  },
  money: { borderRadius: radius.lg, padding: 16, gap: 4 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.lg,
    padding: 12,
  },
  pill: { borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6 },
  pick: { width: '48%', borderWidth: 1, borderRadius: radius.md, padding: 8 },
  art: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frameDot: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  owned: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: '#16a34a',
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  badgeBig: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCell: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  msDot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    width: '47.5%',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 3,
    borderRadius: radius.lg,
    padding: 12,
    gap: 2,
  },
  statSmall: {
    width: 118,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: 10,
    gap: 1,
  },
  option: {
    width: '47.5%',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: 8,
    gap: 6,
  },
});
