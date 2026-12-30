import { Ionicons } from '@expo/vector-icons';
import {
  fmtPct,
  PLAYER_TITLE_INFO,
  RANK_PERIODS,
  RANK_SORTS,
  RANK_SORT_INFO,
  hubGameTitle,
  type GameRewardBreakdown,
  sameLevelLine,
  type GameRewardTable,
  type RankBoard,
  type RankPeriod,
  type RankRow,
  type RankSort,
  DIFFICULTIES,
  DIFFICULTY_EMOJI,
  DIFFICULTY_LABELS,
  type RewardDifficulty,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useGamesApi, usePlayerName } from '../../lib/gamesHub';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PersonAvatar } from '../Avatar';
import { Text } from '../Text';

export const PERIOD_LABEL: Record<RankPeriod, string> = {
  day: 'Today',
  week: 'This week',
  month: 'This month',
  year: 'This year',
  all: 'All time',
};
export const DIFF_LABEL = Object.fromEntries(
  DIFFICULTIES.map((d) => [d, `${DIFFICULTY_EMOJI[d]} ${DIFFICULTY_LABELS[d]}`]),
) as Record<RewardDifficulty, string>;

function rangeLabel(b: RankBoard): string {
  if (b.ago === 0 || !b.from) return PERIOD_LABEL[b.period];
  const from = new Date(b.from);
  const to = new Date(Date.parse(b.to!) - 1);
  const d = (x: Date, o: Intl.DateTimeFormatOptions) =>
    x.toLocaleDateString(undefined, { timeZone: 'UTC', ...o });
  if (b.period === 'day') return d(from, { weekday: 'short', day: 'numeric', month: 'short' });
  if (b.period === 'week')
    return `${d(from, { day: 'numeric', month: 'short' })} – ${d(to, { day: 'numeric', month: 'short' })}`;
  if (b.period === 'month') return d(from, { month: 'long', year: 'numeric' });
  return String(from.getUTCFullYear());
}

function valueOf(r: RankRow, sort: RankSort): string {
  if (sort === 'wins') return `${r.wins} wins`;
  if (sort === 'winRate') return fmtPct(r.winRate);
  if (sort === 'winStreak') return `${r.winStreak} in a row`;
  if (sort === 'achievements') return `${r.achievements} badges`;
  if (sort === 'defeated') return `${r.defeated} beaten`;
  return `${r.points} SC`;
}

function Chip({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        { backgroundColor: on ? c.accent : c.surfaceRaised, borderColor: c.border },
      ]}
    >
      <Text variant="label" style={{ color: on ? c.onAccent : c.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Company leaderboard on the phone (docs/games-hub.md → Company leaderboard): period, earlier
 * periods, measure, difficulty and (from a game) that game only. Refreshes when anyone in the
 * workspace finishes a game. Tap a player for their gaming profile.
 */
export function CompanyBoard({ game }: { game?: string }) {
  const pn = usePlayerName();
  const api = useGamesApi();
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [period, setPeriod] = useState<RankPeriod>('week');
  const [sort, setSort] = useState<RankSort>('points');
  const [difficulty, setDifficulty] = useState<RewardDifficulty | ''>('');
  const [ago, setAgo] = useState(0);
  const [board, setBoard] = useState<RankBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setBoard(
        await api.ranks({
          period,
          sort,
          ago,
          ...(game ? { game } : {}),
          ...(difficulty ? { difficulty } : {}),
        }),
      );
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, period, sort, ago, game, difficulty]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    void load();
    return engine.events.on('gameRanks', () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), 600);
    });
  }, [load, engine]);

  const rows = board ? [...board.rows, ...(board.mine ? [board.mine] : [])] : [];
  return (
    <View style={{ gap: space.sm }} testID="company-board">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {RANK_PERIODS.map((p) => (
          <Chip
            key={p}
            on={period === p}
            label={PERIOD_LABEL[p]}
            onPress={() => {
              setPeriod(p);
              setAgo(0);
            }}
          />
        ))}
      </ScrollView>
      {period !== 'all' ? (
        <View style={[styles.row, { alignItems: 'center' }]}>
          <Pressable
            onPress={() => setAgo((a) => Math.min(24, a + 1))}
            hitSlop={10}
            accessibilityLabel="Earlier"
          >
            <Ionicons name="chevron-back" size={20} color={c.text} />
          </Pressable>
          <Text variant="label" style={{ minWidth: 140, textAlign: 'center' }}>
            {board ? rangeLabel(board) : PERIOD_LABEL[period]}
          </Text>
          <Pressable
            onPress={() => setAgo((a) => Math.max(0, a - 1))}
            disabled={ago === 0}
            hitSlop={10}
            accessibilityLabel="Later"
            style={{ opacity: ago === 0 ? 0.3 : 1 }}
          >
            <Ionicons name="chevron-forward" size={20} color={c.text} />
          </Pressable>
          <Text variant="meta" tone="muted" style={{ marginLeft: 'auto' }}>
            {board ? `${board.totalPlayers} players` : ''}
          </Text>
        </View>
      ) : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {RANK_SORTS.map((s) => (
          <Chip
            key={s}
            on={sort === s}
            label={`${RANK_SORT_INFO[s].emoji} ${RANK_SORT_INFO[s].title}`}
            onPress={() => setSort(s)}
          />
        ))}
      </ScrollView>
      <View style={styles.row}>
        {(['', 'easy', 'medium', 'hard'] as const).map((d) => (
          <Chip
            key={d || 'all'}
            on={difficulty === d}
            label={d ? DIFF_LABEL[d] : 'All levels'}
            onPress={() => setDifficulty(d)}
          />
        ))}
      </View>
      {error ? <Text tone="danger">{error}</Text> : null}
      {!board && !error ? <Text tone="muted">Loading…</Text> : null}
      {board && !board.rows.length ? (
        <Text tone="muted">
          {board.ago > 0
            ? 'No finished games in this period.'
            : 'Nobody yet. Finish a game to get on the board.'}
        </Text>
      ) : null}
      {rows.map((r) => (
        <Pressable
          key={r.userId}
          testID="rank-row"
          onPress={() =>
            router.push({ pathname: '/games/player/[id]', params: { id: r.userId } } as never)
          }
          style={[
            styles.item,
            {
              backgroundColor: r.me ? alpha(c.accent, 0.14) : c.surfaceRaised,
              borderColor: board?.mine?.userId === r.userId ? c.accent : c.border,
            },
          ]}
        >
          <Text variant="title" style={{ width: 40 }}>
            {r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : `#${r.rank}`}
          </Text>
          <PersonAvatar
            userId={r.userId}
            name={pn(r.userId, r.name)}
            size={36}
            uri={r.avatarUrl ?? undefined}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {r.me ? `${pn(r.userId, r.name)} (you)` : pn(r.userId, r.name)}
            </Text>
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {r.wins} wins · {r.played} played · {fmtPct(r.winRate)}
              {r.currentStreak ? ` · 🔥${r.currentStreak}` : ''}
              {r.bestGame && !game ? ` · ${hubGameTitle(r.bestGame)}` : ''}
            </Text>
            {r.titles[0] ? (
              <Text variant="meta" style={{ color: PLAYER_TITLE_INFO[r.titles[0].id].color }}>
                {PLAYER_TITLE_INFO[r.titles[0].id].emoji} {PLAYER_TITLE_INFO[r.titles[0].id].title}
              </Text>
            ) : null}
          </View>
          <Text variant="bodyStrong">{valueOf(r, sort)}</Text>
        </Pressable>
      ))}
      {board?.rows.length ? (
        <Text variant="meta" tone="subtle">
          {board.rules.join(' ')}
        </Text>
      ) : null}
    </View>
  );
}

/** What a game pays on each level (Console → Game rewards). */
export function RewardTableCard({ gameId }: { gameId: string }) {
  const api = useGamesApi();
  const { theme } = useTheme();
  const [t, setT] = useState<GameRewardTable | null>(null);
  useEffect(() => {
    void api
      .rewardTable(gameId)
      .then(setT)
      .catch(() => setT(null));
  }, [api, gameId]);
  if (!t) return null;
  if (!t.enabled) return <Text tone="muted">This game doesn’t pay SampCoins right now.</Text>;
  return (
    <View style={{ gap: 6 }} testID="reward-table">
      <Text variant="label">
        🏆 SampCoins
        {t.event ? ` · ${t.event.title} ×${(t.event.multiplierPct / 100).toFixed(1)}` : ''}
      </Text>
      <View style={styles.row}>
        {t.rows.map((r) => (
          <View
            key={r.difficulty}
            style={[styles.cell, { backgroundColor: theme.colors.surfaceRaised }]}
          >
            <Text variant="meta">{DIFF_LABEL[r.difficulty]}</Text>
            <Text variant="title">{r.from === r.to ? r.to : `${r.from}–${r.to}`}</Text>
            {r.timeLimitSec ? (
              <Text variant="meta" tone="muted">
                ⏱{' '}
                {r.timeLimitSec >= 120
                  ? `${Math.round(r.timeLimitSec / 60)} min`
                  : `${r.timeLimitSec} s`}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      <Text variant="meta" tone="muted">
        The better you play, the more it pays (pass mark {t.minAccuracyPct}% right)
        {t.winBonusPct ? `, +${t.winBonusPct}% for beating another player` : ''}. {sameLevelLine(t)}{' '}
        {t.partialPct ? `Only a win pays; a draw pays ${t.partialPct}%.` : 'Only wins pay.'}{' '}
        Quitting pays nothing. Up to {t.dailyCap} SC a day and {t.weeklyCap} SC a week from Games
        and Brain Arena.
      </Text>
    </View>
  );
}

export function RewardBreakdownView({ reward }: { reward: GameRewardBreakdown }) {
  return (
    <View style={{ gap: 2, alignSelf: 'stretch' }} testID="reward-breakdown">
      <Text variant="label">
        👑 +{reward.total} SC ({reward.difficulty})
      </Text>
      {reward.lines.map((l) => (
        <Text key={l} variant="meta" tone="muted">
          • {l}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: StyleSheet.hairlineWidth,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  cell: { flex: 1, minWidth: 90, padding: 8, borderRadius: radius.md, alignItems: 'center' },
});
