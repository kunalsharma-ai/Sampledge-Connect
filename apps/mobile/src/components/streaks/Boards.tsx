import {
  ALL_TIME_BOARDS,
  STREAK_BOARD_INFO,
  type StreakBoard,
  type StreakBoardCircle,
  type StreakBoardPeriod,
  type StreakLeaderboard,
  type StreakLeaderboardRow,
  type StreaksOverview,
} from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useStreaksApi } from '../../lib/streaks';
import { conversationTitle, useConversations, usePeople } from '../../state/hooks';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Field } from '../NetworkBits';
import { Text } from '../Text';
import { Panel, PillRow, Podium, RingPhoto, StatusDot, ago, openAchiever } from './SphereBits';

type Query = Parameters<ReturnType<typeof useStreaksApi>['leaderboard']>[0];

function useBoard(q: Query | null) {
  const api = useStreaksApi();
  const [data, setData] = useState<StreakLeaderboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(q);
  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    if (key === 'null') return;
    api.leaderboard(JSON.parse(key) as Query).then(
      (d) => live && setData(d),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [api, key]);
  return { data, error };
}

type View_ = 'global' | 'week' | 'month' | 'legends' | 'category' | 'organization' | 'more';
const VIEWS: Record<View_, [string, string]> = {
  global: ['🌍 Global top 10', 'The longest streaks running right now'],
  week: ['⚡ Weekly top performers', 'SampCoins earned since Monday'],
  month: ['🏆 Monthly champions', 'SampCoins earned this month'],
  legends: ['👑 All-time legends', 'Lifetime SampCoins, never reset'],
  category: ['🎯 Category champions', 'Days each activity was finished'],
  organization: ['🏢 My organization', 'You and your colleagues'],
  more: ['All boards', 'Pick the board, period and circle yourself'],
};
const PERIODS: [StreakBoardPeriod, string][] = [
  ['day', 'Today'],
  ['week', 'This week'],
  ['month', 'This month'],
  ['all', 'All time'],
];

/** Top Streakers: the same boards as on the web. */
export function BoardsTab({ me }: { me: StreaksOverview }) {
  const { selfId } = useWorkspace();
  const nameOf = usePeople();
  const { conversations } = useConversations();
  const groups = conversations.filter((x) => x.kind !== 'dm' && !x.archivedAt);
  const everyone = me.rules.boards.everyone && me.social.visible;
  const views = (Object.keys(VIEWS) as View_[]).filter(
    (v) => everyone || v === 'organization' || v === 'more',
  );
  const [view, setView] = useState<View_>(views[0]!);
  const [board, setBoard] = useState<StreakBoard>('xp');
  const [period, setPeriod] = useState<StreakBoardPeriod>('week');
  const [circle, setCircle] = useState<StreakBoardCircle>('connections');
  const [group, setGroup] = useState('');
  const [category, setCategory] = useState(me.categories[0]?.id.replace(/^cat-/, '') ?? '');
  const needGroup = view === 'more' && circle === 'group' && !group;
  const q: Query | null = needGroup
    ? null
    : {
        global: { board: 'streak', period: 'all', circle: 'everyone', limit: 10 } as const,
        week: { board: 'xp', period: 'week', circle: 'everyone' } as const,
        month: { board: 'xp', period: 'month', circle: 'everyone' } as const,
        legends: { board: 'xp', period: 'all', circle: 'everyone' } as const,
        category: { board: 'xp', period, circle: 'everyone', category } as const,
        organization: { board: 'xp', period, circle: 'workspace' } as const,
        more: { board, period, circle, ...(circle === 'group' ? { group } : {}) } as const,
      }[view];
  const { data, error } = useBoard(q);
  const unit = view === 'category' ? 'days' : STREAK_BOARD_INFO[q?.board ?? board].unit;
  const stage = (data?.rows.length ?? 0) >= 3;
  return (
    <View style={{ gap: space.md }} testID="boards">
      <PillRow
        label="Leaderboard"
        value={view}
        onChange={setView}
        options={views.map((v) => [v, VIEWS[v][0]])}
      />
      <Text variant="meta" tone="muted">
        {VIEWS[view][1]}
      </Text>
      {view === 'category' ? (
        <PillRow
          label="Category"
          value={category}
          onChange={setCategory}
          options={me.categories.map((c) => [c.id.replace(/^cat-/, ''), `${c.emoji} ${c.title}`])}
        />
      ) : null}
      {view === 'more' ? (
        <PillRow
          label="Board"
          value={board}
          onChange={setBoard}
          options={(Object.keys(STREAK_BOARD_INFO) as StreakBoard[]).map((b) => [
            b,
            `${STREAK_BOARD_INFO[b].emoji} ${STREAK_BOARD_INFO[b].title}`,
          ])}
        />
      ) : null}
      {view === 'organization' ||
      view === 'category' ||
      (view === 'more' && !ALL_TIME_BOARDS.includes(board)) ? (
        <PillRow label="Period" value={period} onChange={setPeriod} options={PERIODS} />
      ) : null}
      {view === 'more' ? (
        <PillRow
          label="Circle"
          value={circle}
          onChange={setCircle}
          options={[
            ['connections', 'My connections'],
            ['workspace', 'My organization'],
            ['group', 'A group'],
            ...(everyone ? ([['everyone', 'Everyone']] as [StreakBoardCircle, string][]) : []),
          ]}
        />
      ) : null}
      {view === 'more' && circle === 'group' ? (
        <PillRow
          label="Group"
          value={group}
          onChange={setGroup}
          options={groups.map((x) => [x.conversationId, conversationTitle(x, nameOf, selfId)])}
        />
      ) : null}
      {needGroup ? <Text tone="muted">Pick a group you are in.</Text> : null}
      {error ? <Text tone="danger">{error}</Text> : null}
      {!data && !error && !needGroup ? <Text tone="muted">Loading…</Text> : null}
      {data ? (
        <>
          <Podium
            people={data.rows.slice(0, 3).map((r) => ({
              person: r,
              streak: r.streak,
              status: r.status,
              score: `${r.score.toLocaleString()} ${unit}`,
              line: `${r.tier.emoji} ${r.tier.title}`,
            }))}
          />
          {!data.rows.length ? (
            <Text tone="muted">
              Nobody is on this board yet. Finish something today and lead it.
            </Text>
          ) : null}
          {data.rows.slice(stage ? 3 : 0).map((r) => (
            <Row key={r.userId} r={r} unit={unit} />
          ))}
          {data.me && !data.rows.some((r) => r.me) ? <Row r={data.me} unit={unit} /> : null}
          <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
            {data.hiddenByPrefs
              ? 'Your settings keep you off this board. You can change that in Settings.'
              : 'Everyone is scored by the same rules, from activity the server verified.'}
          </Text>
        </>
      ) : null}
    </View>
  );
}

function Row({ r, unit }: { r: StreakLeaderboardRow; unit: string }) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => openAchiever(r.userId)}
      style={[
        styles.row,
        {
          backgroundColor: r.me ? alpha(c.accent, 0.14) : c.surfaceRaised,
          borderColor: c.border,
        },
      ]}
    >
      <View style={{ width: 30, alignItems: 'center' }}>
        <Text variant="heading">{r.rank}</Text>
        {r.move ? (
          <Text
            variant="meta"
            accessibilityLabel={r.move > 0 ? `Up ${r.move}` : `Down ${-r.move}`}
            style={{ color: r.move > 0 ? '#16a34a' : '#dc2626', fontWeight: '700' }}
          >
            {r.move > 0 ? '▲' : '▼'}
            {Math.abs(r.move)}
          </Text>
        ) : null}
      </View>
      <RingPhoto person={r} days={r.streak} status={r.status} size={36} press={false} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {r.name}
          {r.me ? ' (you)' : ''}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {r.tier.emoji} {r.tier.title} · best {r.longest}{' '}
          {r.topBadges.map((b) => b.emoji).join('')}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text variant="heading">{r.score.toLocaleString()}</Text>
        <Text variant="meta" tone="muted">
          {unit}
        </Text>
      </View>
    </Pressable>
  );
}

/** Everybody whose streaks you may see. */
export function CommunityTab({ me }: { me: StreaksOverview }) {
  const everyone = me.rules.boards.everyone && me.social.visible;
  const [circle, setCircle] = useState<StreakBoardCircle>(everyone ? 'everyone' : 'workspace');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(24);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const { data, error } = useBoard({ board: 'streak', period: 'all', circle, q, limit });
  return (
    <View style={{ gap: space.md }} testID="community-streaks">
      <PillRow
        label="Whose streaks"
        value={circle}
        onChange={setCircle}
        options={[
          ...(everyone ? ([['everyone', 'Everyone']] as [StreakBoardCircle, string][]) : []),
          ['connections', 'My connections'],
          ['workspace', 'My organization'],
        ]}
      />
      <Field label="Find someone by name or @handle" value={text} onChangeText={setText} />
      {error ? <Text tone="danger">{error}</Text> : null}
      {!data && !error ? <Text tone="muted">Loading…</Text> : null}
      {data && !data.rows.length ? (
        <Text tone="muted">{q ? `Nobody called “${q}”.` : 'No running streaks here yet.'}</Text>
      ) : null}
      {data?.rows.map((r) => (
        <Pressable key={r.userId} accessibilityRole="button" onPress={() => openAchiever(r.userId)}>
          <Panel>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <RingPhoto person={r} days={r.streak} status={r.status} press={false} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {r.name}
                  {r.me ? ' (you)' : ''}
                </Text>
                <Text variant="meta" numberOfLines={1}>
                  {r.tier.emoji} {r.tier.title}
                  {r.title ? ` · ${r.title.emoji} ${r.title.title}` : ''}
                </Text>
                <StatusDot status={r.status} />
              </View>
              <Text style={{ fontSize: 18 }}>{r.topBadges.map((b) => b.emoji).join('')}</Text>
            </View>
            <View style={{ flexDirection: 'row' }}>
              {(
                [
                  ['Now', r.streak],
                  ['Longest', r.longest],
                  ['SampCoins', r.points],
                ] as const
              ).map(([l, n]) => (
                <View key={l} style={{ flex: 1, alignItems: 'center' }}>
                  <Text variant="heading">{n.toLocaleString()}</Text>
                  <Text variant="meta" tone="muted">
                    {l}
                  </Text>
                </View>
              ))}
            </View>
            {r.latest ? (
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {r.latest.emoji} {r.latest.title} · {ago(r.latest.at)}
              </Text>
            ) : null}
          </Panel>
        </Pressable>
      ))}
      {data && data.rows.length === limit && limit < 100 ? (
        <Pressable accessibilityRole="button" onPress={() => setLimit(100)}>
          <Text variant="label" tone="accent" style={{ textAlign: 'center' }}>
            Show more people
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
