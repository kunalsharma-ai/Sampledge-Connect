import {
  ALL_TIME_BOARDS,
  BADGE_GROUPS,
  MAX_BREAK_DAYS,
  REWARD_BADGES,
  STREAK_BOARD_INFO,
  STREAK_INFO,
  canRestore,
  rankBadge,
  rankBadgeId,
  restoreText,
  type BadgeInfo,
  type DailyMission,
  type FriendStreakView,
  type StreakBoard,
  type StreakBoardCircle,
  type StreakBoardPeriod,
  type StreakKind,
  type StreakLeaderboard,
  type StreakPrefs,
  type StreakView,
  type StreaksOverview,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { PersonLink } from '../../components/PersonLink';
import { PersonAvatar } from '../../components/Avatar';
import { Screen } from '../../components/Screen';
import {
  DetailProvider,
  MilestonesBoard,
  RewardsTab,
  StreakStats,
  useDetail,
  type Detail,
} from '../../components/streaks/Details';
import { Flame, moodOf } from '../../components/streaks/Flame';
import {
  CalendarTab,
  ChallengesTab,
  OverallCard,
  RankLadder,
  RankLine,
} from '../../components/streaks/Journey';
import { LockerTab } from '../../components/streaks/Locker';
import { Text } from '../../components/Text';
import {
  useRewards,
  useShareAchievement,
  useStreakDetails,
  useStreaks,
  useStreaksApi,
} from '../../lib/streaks';
import { conversationTitle, useConversations, usePeople } from '../../state/hooks';
import { useWorkspace } from '../../state/AppProvider';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

type Tab =
  'today' | 'challenges' | 'calendar' | 'rewards' | 'boards' | 'badges' | 'locker' | 'settings';

/** Streaks & Rewards on the phone (docs/streaks.md): same data and rules as the web screen. */
function StreaksHome() {
  const { data, error, reload, setData } = useStreaks();
  const rewards = useRewards();
  const details = useStreakDetails();
  const reloadAll = useCallback(async () => {
    await Promise.all([reload(), rewards.reload(), details.reload()]);
  }, [reload, rewards, details]);
  return (
    <DetailProvider
      overview={data}
      rewards={rewards.data}
      rewardsError={rewards.error}
      details={details.data}
      reload={reloadAll}
    >
      <StreaksBody data={data} error={error} reload={reloadAll} setData={setData} />
    </DetailProvider>
  );
}

/** Opens what a notification points at (`?focus=badge:<id>` etc.), once. */
function detailForSubject(subject: string): Detail | Tab | null {
  const [k, id] = [subject.slice(0, subject.indexOf(':')), subject.slice(subject.indexOf(':') + 1)];
  if (k === 'badge' && id) return { kind: 'badge', id };
  if ((k === 'streak' || k === 'expire') && id) {
    const kind = id.split(':')[0]!;
    return kind === 'overall' || kind in STREAK_INFO
      ? { kind: 'streak', streak: kind as StreakKind }
      : null;
  }
  if (k === 'challenge') return 'challenges';
  if (k === 'climb') return 'boards';
  if (k === 'lvl') return { kind: 'level' };
  if (k === 'redeem') return 'rewards';
  if (subject === 'rewards') return 'rewards';
  return null;
}

function StreaksBody({
  data,
  error,
  reload,
  setData,
}: {
  data: StreaksOverview | null;
  error: string | null;
  reload: () => Promise<void>;
  setData: React.Dispatch<React.SetStateAction<StreaksOverview | null>>;
}) {
  const p = useLocalSearchParams<{ focus?: string; tab?: string }>();
  const [tab, setTab] = useState<Tab>((p.tab as Tab) || 'today');
  const { open } = useDetail();
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (!p.focus || !data || focused.current === p.focus) return;
    focused.current = p.focus;
    const d = detailForSubject(p.focus);
    if (typeof d === 'string') setTab(d);
    else if (d) open(d);
  }, [p.focus, data, open]);
  const [refreshing, setRefreshing] = useState(false);
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Streaks & Rewards' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void reload().finally(() => setRefreshing(false));
            }}
          />
        }
        testID="streaks-home"
      >
        <Hero data={data} tab={tab} setTab={setTab} />
        {error && !data ? <Text tone="danger">{error}</Text> : null}
        {!data && !error ? <Text tone="muted">Loading streaks…</Text> : null}
        {data && !data.enabled ? (
          <Text tone="muted">
            Streaks are paused for everyone right now. Nothing counts and nothing is lost until they
            are back.
          </Text>
        ) : null}
        {data && tab === 'today' ? <Today data={data} reload={reload} /> : null}
        {data && tab === 'challenges' ? <ChallengesTab data={data} /> : null}
        {data && tab === 'calendar' ? <CalendarTab data={data} /> : null}
        {data && tab === 'rewards' ? <RewardsTab /> : null}
        {data && tab === 'boards' ? <Boards me={data} /> : null}
        {data && tab === 'badges' ? <Badges data={data} /> : null}
        {data && tab === 'locker' ? <LockerTab /> : null}
        {data && tab === 'settings' ? <Settings data={data} setData={setData} /> : null}
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', StreaksHome);

function Hero({
  data,
  tab,
  setTab,
}: {
  data: StreaksOverview | null;
  tab: Tab;
  setTab: (t: Tab) => void;
}) {
  const x = data?.xp;
  const { share, busy } = useShareAchievement();
  const { open } = useDetail();
  const pct = x && x.nextLevel ? (x.total - x.levelStart) / (x.nextLevel - x.levelStart) : 1;
  return (
    <LinearGradient
      colors={['#f97316', '#ec4899', '#7c3aed']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Current streak details"
          onPress={() => data && open({ kind: 'streak', streak: 'overall' })}
        >
          <Flame days={data?.flame ?? 0} mood={data ? moodOf(data.overall) : 'out'} />
        </Pressable>
        <Pressable
          style={{ flex: 1 }}
          accessibilityRole="button"
          accessibilityLabel="Level details"
          onPress={() => data && open({ kind: 'level' })}
        >
          <Text variant="overline" style={{ color: '#fff', opacity: 0.9 }}>
            ✨ Streaks & Rewards
          </Text>
          <Text variant="title" style={{ color: '#fff' }}>
            {data?.flame
              ? `${data.flame}-day streak`
              : data?.overall.longest
                ? 'Light your flame again'
                : 'Light your first flame'}
          </Text>
          {x ? (
            <Text variant="meta" style={{ color: '#fff', opacity: 0.95 }}>
              {x.tier.emoji} Level {x.level} {x.tier.title} · {x.total.toLocaleString()} XP
            </Text>
          ) : null}
          {data ? <RankLine data={data} /> : null}
        </Pressable>
        {data && data.flame > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share your flame as a status"
            disabled={busy === 'flame'}
            onPress={() => void share('flame', { what: 'flame' })}
            style={[styles.tab, { backgroundColor: 'rgba(255,255,255,0.22)' }]}
          >
            <Text variant="label" style={{ color: '#fff' }}>
              ↗ Share
            </Text>
          </Pressable>
        ) : null}
      </View>
      {x ? (
        <View>
          <View style={styles.bar}>
            <View
              style={[
                styles.barFill,
                { width: `${Math.round(pct * 100)}%`, backgroundColor: '#fff' },
              ]}
            />
          </View>
          <Text variant="meta" style={{ color: '#fff', opacity: 0.85, marginTop: 2 }}>
            {x.nextLevel
              ? `${(x.nextLevel - x.total).toLocaleString()} XP to level ${x.level + 1}`
              : 'Top level'}{' '}
            · today {x.today}/{x.cap}
          </Text>
        </View>
      ) : null}
      {data?.breakMode ? (
        <Text variant="label" style={{ color: '#fff' }}>
          ⏸️ On a break until {data.breakMode.until}
        </Text>
      ) : null}
      <View style={styles.tabs}>
        {(
          [
            ['today', 'Today'],
            [
              'challenges',
              `Challenges${data?.challenges.length ? ` (${data.challenges.filter((c) => c.status === 'active').length})` : ''}`,
            ],
            ['calendar', 'Calendar'],
            ['rewards', 'Rewards'],
            ['boards', 'Leaderboards'],
            ['badges', `Badges${data ? ` (${data.badges.length})` : ''}`],
            ['locker', 'Locker'],
            ['settings', 'Settings'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <Pressable
            key={id}
            onPress={() => setTab(id)}
            style={[
              styles.tab,
              { backgroundColor: tab === id ? '#fff' : 'rgba(255,255,255,0.18)' },
            ]}
          >
            <Text variant="label" style={{ color: tab === id ? '#db2777' : '#fff' }}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    </LinearGradient>
  );
}

const GO: Record<DailyMission['open'], Href> = {
  status: '/network/status/new' as Href,
  compose: '/posts/new' as Href,
  games: '/games',
  daily: '/games',
  feed: '/' as Href,
  communities: '/network/communities' as Href,
  messages: '/messages' as Href,
  calls: '/calls' as Href,
  people: '/people' as Href,
  work: '/tasks' as Href,
  meetings: '/meetings' as Href,
};

const goTo = (m: DailyMission) =>
  m.id.startsWith('friend:')
    ? router.push({ pathname: '/conversation/[id]', params: { id: m.id.slice(7) } } as never)
    : router.push(GO[m.open]);

function Today({ data, reload }: { data: StreaksOverview; reload: () => Promise<void> }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ gap: space.lg }}>
      <OverallCard data={data} reload={reload} onMission={goTo} />
      <RankLadder data={data} />
      <StreakStats />
      <View style={{ gap: space.sm }}>
        <Text variant="heading">🎯 Today’s missions</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10 }}
        >
          {data.missions.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => goTo(m)}
              style={[
                styles.mission,
                {
                  backgroundColor: m.done ? 'rgba(16,185,129,.14)' : c.surfaceRaised,
                  borderColor: c.border,
                },
              ]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 26 }}>{m.emoji}</Text>
                <Text variant="meta" style={{ color: '#f59e0b', fontWeight: '700' }}>
                  +{m.xp} XP
                </Text>
              </View>
              <Text variant="label" numberOfLines={2}>
                {m.title}
              </Text>
              <View style={[styles.bar, { backgroundColor: c.surfaceSunken }]}>
                <View
                  style={[
                    styles.barFill,
                    {
                      width: `${(Math.min(m.progress, m.goal) / m.goal) * 100}%`,
                      backgroundColor: m.done ? '#10b981' : '#f97316',
                    },
                  ]}
                />
              </View>
              <Text variant="meta" tone="muted">
                {m.done ? '✓ Done' : `${m.progress}/${m.goal} · Go →`}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <View style={{ gap: space.sm }}>
        <Text variant="heading">🔥 Activity streaks</Text>
        {data.streaks
          .filter((s) => !s.off)
          .map((s) => (
            <StreakCard key={s.kind} s={s} rules={data.rules} reload={reload} />
          ))}
      </View>
      <MilestonesBoard />
      <View style={{ gap: space.sm }}>
        <Text variant="heading">💞 Friend streaks</Text>
        {data.friends.length ? (
          data.friends.map((f) => <FriendRow key={f.conversationId} f={f} />)
        ) : (
          <Text tone="muted">Message a friend and get a reply the same day to start one.</Text>
        )}
      </View>
    </View>
  );
}

const STATUS: Record<StreakView['status'], [string, string]> = {
  done: ['✓ Done today', '#10b981'],
  at_risk: ['⏳ Ends tonight', '#f59e0b'],
  frozen: ['❄️ Freeze will cover it', '#0ea5e9'],
  paused: ['⏸️ Paused', '#94a3b8'],
  protected: ['🛡️ Protected day', '#818cf8'],
  lost: ['↺ Ended', '#94a3b8'],
  none: ['Not started', '#94a3b8'],
};
const DOT = {
  done: '#f97316',
  frozen: '#38bdf8',
  paused: '#64748b',
  recovered: '#10b981',
  protected: '#a5b4fc',
  missed: 'rgba(148,163,184,.25)',
  today: 'transparent',
};

function StreakCard({
  s,
  rules,
  reload,
}: {
  s: StreakView;
  rules: StreaksOverview['rules'];
  reload: () => Promise<void>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useStreaksApi();
  const [label, color] = STATUS[s.status];
  const { share } = useShareAchievement();
  const restorable = canRestore(rules.recovery.method, s);
  const { open } = useDetail();
  return (
    <View
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
      testID={`streak-${s.kind}`}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${s.title} details`}
        onPress={() => open({ kind: 'streak', streak: s.kind })}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
      >
        <View style={[styles.icon, { backgroundColor: `${s.color}22` }]}>
          <Text style={{ fontSize: 24 }}>{s.emoji}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{s.title}</Text>
          <Text variant="meta" style={{ color, fontWeight: '600' }}>
            {label}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text variant="title">{s.current > 0 ? `🔥${s.current}` : s.current}</Text>
          <Text variant="meta" tone="subtle">
            {s.lost && s.current === 0 ? `ended at ${s.lost.length}` : `best ${s.longest}`} ›
          </Text>
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 3, marginTop: 10 }}>
        {s.recent.map((d) => (
          <Pressable
            key={d.day}
            accessibilityLabel={`${d.day}: ${d.state}`}
            onPress={() => open({ kind: 'day', day: d.day })}
            hitSlop={{ top: 10, bottom: 10 }}
            style={{
              flex: 1,
              height: 10,
              borderRadius: 4,
              backgroundColor: DOT[d.state],
              borderWidth: d.state === 'today' ? 1.5 : 0,
              borderColor: '#f97316',
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <Text variant="meta" tone="muted">
          <Text
            variant="meta"
            tone="muted"
            accessibilityRole="button"
            onPress={() => open({ kind: 'option', id: 'freeze' })}
          >
            ❄️ {s.freezes}/{rules.freeze.max} freezes
          </Text>
          {s.current > 0 ? (
            <Text
              variant="meta"
              tone="accent"
              accessibilityRole="button"
              onPress={() => void share(s.kind, { what: 'streak', kind: s.kind as StreakKind })}
            >
              {'  ·  ↗ Share'}
            </Text>
          ) : null}
        </Text>
        <Text
          variant="meta"
          tone="accent"
          accessibilityRole="button"
          onPress={() =>
            s.nextMilestone
              ? open({ kind: 'milestone', id: `${s.kind}-${s.nextMilestone}` })
              : open({ kind: 'streak', streak: s.kind })
          }
        >
          {s.nextMilestone
            ? `${s.nextMilestone - s.current} to ${s.nextMilestone}-day badge`
            : 'All milestones 👑'}
        </Text>
      </View>
      {s.restore ? (
        <View style={[styles.restore]}>
          <Text variant="label">Restore your {s.restore.length}-day streak</Text>
          <Text variant="meta" tone="muted">
            {s.restore.available ? restoreText(rules.recovery, s) : s.restore.reason}
          </Text>
          {restorable ? (
            <Pressable
              onPress={() =>
                void api
                  .restore(s.kind)
                  .then(reload)
                  .catch((e) => Alert.alert((e as Error).message))
              }
              style={[styles.btn, { backgroundColor: '#f97316' }]}
            >
              <Text variant="label" style={{ color: '#fff' }}>
                {rules.recovery.method === 'approval' ? 'Ask to restore' : '↺ Restore streak'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function FriendRow({ f }: { f: FriendStreakView }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const words: Record<FriendStreakView['status'], string> = {
    done: 'Both done today',
    at_risk: 'Ends tonight, say hi',
    waiting_them: 'Waiting for their message',
    waiting_you: 'Your turn to message',
    none: '',
  };
  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: '/conversation/[id]', params: { id: f.conversationId } } as never)
      }
      style={[styles.row, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
    >
      <PersonAvatar userId={f.otherUserId} name={f.name} size={40} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{f.name}</Text>
        <Text
          variant="meta"
          style={{
            color: f.status === 'at_risk' || f.status === 'waiting_you' ? '#f59e0b' : c.textMuted,
          }}
        >
          {words[f.status]}
        </Text>
      </View>
      <Text variant="heading">
        {f.status === 'at_risk' ? '⏳' : ''}🔥{f.current}
      </Text>
    </Pressable>
  );
}

function Chips<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6 }}
    >
      {options.map(([id, label]) => (
        <Pressable
          key={id}
          onPress={() => onChange(id)}
          style={[
            styles.chip,
            { backgroundColor: value === id ? c.accent : c.surfaceRaised, borderColor: c.border },
          ]}
        >
          <Text variant="label" style={{ color: value === id ? c.onAccent : c.text }}>
            {label}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Places gained or lost since yesterday. */
function Move({ n }: { n: number | null }) {
  if (n === null || n === 0)
    return (
      <Text variant="meta" tone="subtle" style={{ width: 30, textAlign: 'center' }}>
        {n === null ? 'new' : '–'}
      </Text>
    );
  return (
    <Text
      variant="meta"
      accessibilityLabel={n > 0 ? `Up ${n}` : `Down ${-n}`}
      style={{
        width: 30,
        textAlign: 'center',
        color: n > 0 ? '#16a34a' : '#dc2626',
        fontWeight: '700',
      }}
    >
      {n > 0 ? '▲' : '▼'}
      {Math.abs(n)}
    </Text>
  );
}

function Boards({ me }: { me: StreaksOverview }) {
  const { selfId } = useWorkspace();
  const nameOf = usePeople();
  const { conversations } = useConversations();
  const groups = conversations.filter((x) => x.kind !== 'dm' && !x.archivedAt);
  const [group, setGroup] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useStreaksApi();
  const [board, setBoard] = useState<StreakBoard>('xp');
  const [period, setPeriod] = useState<StreakBoardPeriod>('week');
  const [circle, setCircle] = useState<StreakBoardCircle>('workspace');
  const needGroup = circle === 'group' && !group;
  const [data, setData] = useState<StreakLeaderboard | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    if (needGroup) return;
    void api
      .leaderboard({ board, period, circle, ...(circle === 'group' ? { group } : {}) })
      .then((d) => live && setData(d))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [api, board, period, circle, group, needGroup]);
  const medal = ['🥇', '🥈', '🥉'];
  return (
    <View style={{ gap: space.sm }}>
      <Chips
        value={board}
        onChange={setBoard}
        options={(Object.keys(STREAK_BOARD_INFO) as StreakBoard[]).map((b) => [
          b,
          `${STREAK_BOARD_INFO[b].emoji} ${STREAK_BOARD_INFO[b].title}`,
        ])}
      />
      {ALL_TIME_BOARDS.includes(board) ? null : (
        <Chips
          value={period}
          onChange={setPeriod}
          options={[
            ['day', 'Today'],
            ['week', 'This week'],
            ['month', 'This month'],
            ['all', 'All time'],
          ]}
        />
      )}
      <Chips
        value={circle}
        onChange={setCircle}
        options={[
          ['workspace', 'My workspace'],
          ['connections', 'Connections'],
          ['group', 'A group'],
          ...(me.rules.boards.everyone
            ? ([['everyone', 'Everyone']] as [StreakBoardCircle, string][])
            : []),
        ]}
      />
      {circle === 'group' ? (
        <Chips
          value={group}
          onChange={setGroup}
          options={groups.map((x) => [x.conversationId, conversationTitle(x, nameOf, selfId)])}
        />
      ) : null}
      {needGroup ? <Text tone="muted">Pick a group you are in.</Text> : null}
      {error ? <Text tone="danger">{error}</Text> : null}
      {!data && !error && !needGroup ? <Text tone="muted">Loading…</Text> : null}
      {data && !data.rows.length ? <Text tone="muted">No scores yet. Be the first!</Text> : null}
      {data?.rows.map((r) => (
        <View
          key={r.userId}
          style={[
            styles.row,
            { backgroundColor: r.me ? `${c.accent}22` : c.surfaceRaised, borderColor: c.border },
          ]}
        >
          <Text variant="heading" style={{ width: 30, textAlign: 'center' }}>
            {medal[r.rank - 1] ?? r.rank}
          </Text>
          <Move n={r.move} />
          <PersonAvatar userId={r.userId} name={r.name} size={36} openProfile={!r.me} />
          <View style={{ flex: 1 }}>
            <PersonLink
              userId={r.me ? null : r.userId}
              name={r.name}
              variant="bodyStrong"
              numberOfLines={1}
            >
              {r.me ? `${r.name} (you)` : r.name}
            </PersonLink>
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {r.title ? `${r.title.emoji} ${r.title.title} · ` : ''}
              {r.streak ? `🔥 ${r.streak} · ` : ''}🏅 {r.badges} · Lv {r.level}
            </Text>
          </View>
          <Text variant="heading">{r.score.toLocaleString()}</Text>
        </View>
      ))}
      {data?.me && !data.rows.some((r) => r.me) ? (
        <Text variant="meta" tone="muted">
          You are #{data.me.rank} with {data.me.score.toLocaleString()}{' '}
          {STREAK_BOARD_INFO[board].unit}.
        </Text>
      ) : null}
      <Text variant="meta" tone="subtle">
        Only names, photos and verified scores. People choose which boards they appear on.
      </Text>
    </View>
  );
}

function Badges({ data }: { data: StreaksOverview }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const have = new Map(data.badges.map((b) => [b.id, b]));
  const { open } = useDetail();
  return (
    <View style={{ gap: space.md }}>
      <Text tone="muted">
        {data.badges.length} badge{data.badges.length === 1 ? '' : 's'} earned. Badges are cosmetic.
      </Text>
      {BADGE_GROUPS.map((g) => {
        // Ranks and challenges are set in the Console; what you earned stays as it was.
        const list: BadgeInfo[] =
          g.id === 'ranks'
            ? [
                ...data.ranks.map((x) => have.get(rankBadgeId(x.days)) ?? rankBadge(x)),
                ...data.badges.filter(
                  (b) =>
                    b.group === 'ranks' && !data.ranks.some((x) => rankBadgeId(x.days) === b.id),
                ),
              ]
            : g.id === 'challenges'
              ? data.badges.filter((b) => b.group === 'challenges')
              : REWARD_BADGES.filter((b) => b.group === g.id);
        if (!list.length) return null;
        return (
          <View key={g.id} style={{ gap: 8 }}>
            <Text variant="heading">
              {g.title} · {list.filter((b) => have.has(b.id)).length}/{list.length}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {list.map((b) => {
                const on = have.has(b.id);
                return (
                  <Pressable
                    key={b.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${b.title} badge`}
                    onPress={() => open({ kind: 'badge', id: b.id })}
                    style={[
                      styles.badge,
                      {
                        backgroundColor: c.surfaceRaised,
                        borderColor: on ? b.color : c.border,
                        opacity: on ? 1 : 0.4,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 24 }}>{b.emoji}</Text>
                    <Text variant="meta" numberOfLines={2} style={{ textAlign: 'center' }}>
                      {b.title}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Settings({
  data,
  setData,
}: {
  data: StreaksOverview;
  setData: (fn: (d: StreaksOverview | null) => StreaksOverview | null) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useStreaksApi();
  const p = data.prefs;
  const save = (patch: Partial<StreakPrefs>) => {
    setData((d) => (d ? { ...d, prefs: { ...d.prefs, ...patch } } : d));
    void api.setPrefs(patch).catch((e) => Alert.alert((e as Error).message));
  };
  const Row = ({
    title,
    body,
    children,
  }: {
    title: string;
    body?: string;
    children: React.ReactNode;
  }) => (
    <View style={[styles.setRow, { borderColor: c.border }]}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        {body ? (
          <Text variant="meta" tone="muted">
            {body}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
  const cycle = <T extends string>(list: [T, string][], cur: T, set: (v: T) => void) => (
    <Pressable
      onPress={() => set(list[(list.findIndex(([v]) => v === cur) + 1) % list.length]![0])}
      style={[styles.chip, { borderColor: c.border }]}
    >
      <Text variant="label">{list.find(([v]) => v === cur)?.[1]} ▾</Text>
    </Pressable>
  );
  return (
    <View
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border, gap: 0 }]}
    >
      <Row title="Who sees my streaks" body="Blocked people never do.">
        {cycle(
          [
            ['everyone', 'Everyone'],
            ['connections', 'Connections'],
            ['only_me', 'Only me'],
          ],
          p.visibility,
          (v) => save({ visibility: v }),
        )}
      </Row>
      <Row title="Show my badges">
        <Switch value={p.showBadges} onValueChange={(v) => save({ showBadges: v })} />
      </Row>
      <Row title="Leaderboards">
        {cycle(
          [
            ['everyone', 'All boards'],
            ['connections', 'Close circles'],
            ['off', 'Hide me'],
          ],
          p.leaderboard,
          (v) => save({ leaderboard: v }),
        )}
      </Row>
      <Row title="Streak reminders" body="At most one a day, only for streaks of 3+ days.">
        <Switch value={p.reminders} onValueChange={(v) => save({ reminders: v })} />
      </Row>
      <Row title="Reminder time">
        {cycle(
          Array.from(
            { length: 18 },
            (_, i) =>
              [String(i + 6), `${(i + 6) % 12 || 12} ${i + 6 < 12 ? 'AM' : 'PM'}`] as [
                string,
                string,
              ],
          ),
          String(p.reminderHour),
          (v) => save({ reminderHour: Number(v) }),
        )}
      </Row>
      <Row title="Leaderboard news" body="Once a week at most, when you climb.">
        <Switch value={p.boardAlerts} onValueChange={(v) => save({ boardAlerts: v })} />
      </Row>
      <Row title="Celebration screens">
        <Switch value={p.celebrations} onValueChange={(v) => save({ celebrations: v })} />
      </Row>
      <Row title="Friend streak flames in chats">
        <Switch value={p.friendStreaks} onValueChange={(v) => save({ friendStreaks: v })} />
      </Row>
      {data.streaks.map(({ kind, emoji, title }) => {
        const k = kind as StreakKind;
        return (
          <Row key={k} title={`${emoji} ${title}`}>
            <Switch
              value={!p.off.includes(k)}
              onValueChange={(v) => save({ off: v ? p.off.filter((x) => x !== k) : [...p.off, k] })}
            />
          </Row>
        );
      })}
      <Row title="Break mode" body={`Pause every streak for up to ${MAX_BREAK_DAYS} days.`}>
        <Pressable
          onPress={() =>
            void (data.breakMode ? api.endBreak() : api.startBreak(7))
              .then((d) => setData(() => d))
              .catch((e) => Alert.alert((e as Error).message))
          }
          style={[styles.btn, { backgroundColor: c.accent }]}
        >
          <Text variant="label" style={{ color: c.onAccent }}>
            {data.breakMode ? 'End break' : 'Take 7 days'}
          </Text>
        </Pressable>
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 24, padding: space.lg, gap: space.sm },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  tab: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  bar: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.25)', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  mission: {
    width: 170,
    borderRadius: 18,
    padding: 12,
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  card: { borderRadius: radius.lg, padding: 14, borderWidth: StyleSheet.hairlineWidth },
  icon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  restore: {
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(249,115,22,.12)',
    gap: 2,
  },
  btn: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: StyleSheet.hairlineWidth,
  },
  badge: {
    width: 98,
    alignItems: 'center',
    gap: 4,
    padding: 8,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
