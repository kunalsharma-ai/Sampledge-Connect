import {
  RANKING_INFO,
  type RankedPerson,
  type RankingBoardId,
  type RankingCard,
  type RankingRow,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { PlayerFace } from '../games/match/PlayerFace';
import { useStill } from '../streaks/Flame';
import { Text } from '../Text';

/** Small shared pieces of the rankings on the phone (docs/rankings.md). */

/** Deep enough for white words on every one of them. */
export const BOARD_LOOK: Record<RankingBoardId, [string, string, string]> = {
  overall: ['#4C1D95', '#7C2D92', '#9D174D'],
  games: ['#312E81', '#3730A3', '#075985'],
  brain: ['#134E4A', '#115E59', '#166534'],
  streaks: ['#7C2D12', '#9A3412', '#92400E'],
  learning: ['#0C4A6E', '#075985', '#065F46'],
};
export const PERIOD_WORD = {
  day: 'today',
  week: 'this week',
  month: 'this month',
  all: 'all time',
} as const;

export const openRankings = (p: Record<string, string | undefined> = {}) =>
  router.push({ pathname: '/rankings', params: p } as unknown as Href);
export const openGrowth = (p: RankedPerson) =>
  router.push({ pathname: '/rankings/[id]', params: { id: p.id } } as unknown as Href);

export const nameOfRow = (p: RankedPerson) => (p.me ? 'You' : p.name);
/** "1 point", "12 days". */
export function scoreText(board: RankingBoardId, n: number): string {
  const unit = RANKING_INFO[board].unit;
  return `${n.toLocaleString()} ${n === 1 ? unit.replace(/s$/, '') : unit}`;
}
export const hasPoints = (board: RankingBoardId) => RANKING_INFO[board].unit === 'points';

const START: Record<RankingBoardId, string> = {
  overall: 'Do one thing today and you are on the board',
  games: 'Finish one game and you are on the board',
  brain: 'Finish one round and you are on the board',
  streaks: 'Start a streak and you are on the board',
  learning: 'Get one challenge question right and you are on the board',
};
/** What to say about a place: the next step up, never how far down somebody is. */
export function rankLine(card: Pick<RankingCard, 'board' | 'me' | 'next'>): string {
  if (!card.me) return START[card.board];
  if (!card.next) return 'You lead this board. Well done!';
  return `Only ${scoreText(card.board, card.next.gap)} to #${card.next.rank}`;
}

/** The photo of somebody you know, the player avatar of everybody else. */
export function Face({ p, size = 42 }: { p: RankedPerson; size?: number }) {
  return p.avatar ? (
    <PlayerFace avatar={p.avatar} name={p.name} size={size} />
  ) : (
    <Avatar name={p.name} uri={p.avatarUrl} size={size} />
  );
}

/** Rises into its place; stands still with reduced motion. */
export function Rise({
  children,
  delay = 0,
  style,
}: {
  children: ReactNode;
  delay?: number;
  style?: object;
}) {
  const still = useStill();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, {
      toValue: 1,
      duration: still ? 0 : 420,
      delay: still ? 0 : delay,
      easing: Easing.out(Easing.back(1.2)),
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [v, still, delay]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v.interpolate({
            inputRange: [0, 0.6],
            outputRange: [0, 1],
            extrapolate: 'clamp',
          }),
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const STEP = [
  { from: '#FDE68A', to: '#D97706', h: 88, cup: '🏆' },
  { from: '#E2E8F0', to: '#94A3B8', h: 62, cup: '🥈' },
  { from: '#FED7AA', to: '#C2703D', h: 44, cup: '🥉' },
] as const;

/** The best three on a stage. */
export function Stage({ board, rows }: { board: RankingBoardId; rows: RankingRow[] }) {
  return (
    <LinearGradient colors={BOARD_LOOK[board]} style={styles.stage} testID="rank-podium">
      {[1, 0, 2].map((i) => {
        const p = rows[i];
        const s = STEP[i]!;
        if (!p) return <View key={i} style={styles.place} />;
        return (
          <Rise key={p.id} delay={(2 - i) * 130} style={styles.place}>
            <Pressable
              onPress={() => openGrowth(p)}
              accessibilityRole="button"
              accessibilityLabel={`Place ${p.rank}: ${nameOfRow(p)}, ${scoreText(board, p.score)}`}
              style={styles.placeInner}
            >
              {i === 0 ? <Text style={{ fontSize: 28, lineHeight: 36 }}>👑</Text> : null}
              <Face p={p} size={i === 0 ? 64 : 48} />
              <Text variant="label" style={styles.white} numberOfLines={1}>
                {nameOfRow(p)}
              </Text>
              <Text variant="meta" style={styles.white} numberOfLines={1}>
                Level {p.level}
                {p.streak > 0 ? ` · 🔥 ${p.streak}` : ''}
              </Text>
              <Text variant="label" style={[styles.white, { fontWeight: '800' }]} numberOfLines={1}>
                {scoreText(board, p.score)}
              </Text>
              <LinearGradient colors={[s.from, s.to]} style={[styles.step, { height: s.h }]}>
                <Text style={{ fontSize: 26, lineHeight: 34 }}>
                  {STEP[Math.min(p.rank, 3) - 1]!.cup}
                </Text>
              </LinearGradient>
            </Pressable>
          </Rise>
        );
      })}
    </LinearGradient>
  );
}

/** One place on a board. */
export function Row({
  board,
  r,
  delay = 0,
}: {
  board: RankingBoardId;
  r: RankingRow;
  delay?: number;
}) {
  const c = useTheme().theme.colors;
  return (
    <Rise delay={delay}>
      <Pressable
        testID="rank-row"
        onPress={() => openGrowth(r)}
        accessibilityRole="button"
        accessibilityLabel={`Place ${r.rank}: ${nameOfRow(r)}, ${scoreText(board, r.score)}`}
        style={[
          styles.row,
          {
            backgroundColor: r.me ? alpha(c.accent, 0.14) : c.surface,
            borderColor: r.me ? c.accent : c.border,
          },
        ]}
      >
        <Text variant="bodyStrong" tone="muted" style={styles.rank}>
          {r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}
        </Text>
        <Face p={r} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {nameOfRow(r)} {r.badges.slice(0, 2).map((b) => b.emoji)}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {r.tier ? `${r.tier.emoji} ` : ''}Level {r.level}
            {r.streak > 0 ? ` · 🔥 ${r.streak} days` : ''}
          </Text>
        </View>
        <Text variant="label" style={{ fontWeight: '800' }}>
          {scoreText(board, r.score)}
        </Text>
      </Pressable>
    </Rise>
  );
}

const styles = StyleSheet.create({
  stage: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    borderRadius: 24,
    paddingTop: 16,
    paddingHorizontal: 12,
    overflow: 'hidden',
  },
  place: { flex: 1, minWidth: 0 },
  placeInner: { alignItems: 'center', gap: 3 },
  white: { color: '#fff', textAlign: 'center' },
  step: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingTop: 6,
    marginTop: 6,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  rank: { width: 32, textAlign: 'center' },
});
