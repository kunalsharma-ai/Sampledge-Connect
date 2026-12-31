import { Ionicons } from '@expo/vector-icons';
import {
  RANK_SYSTEM_TITLE,
  RATED_HOW,
  anyGameById,
  hubGameTitle,
  matchableGame,
  rankColors,
  type MyRank,
  type MyRanks,
  type RankStep,
  type RankSystem,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMatchFinder } from '../../lib/matchFinder';
import { useMyRanks } from '../../lib/playerRanks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { Emblem } from './Emblem';

const num = (v: number) => v.toLocaleString('en');

/** What moves a rank, in the same words as the web. */
const HOW: Record<RankSystem, string> = {
  games:
    'Rated matches in the Gaming Arena move your rating: a win up, a loss down. Your best game counts. SampCoins never buy a rank.',
  brain:
    'Every checked round moves your rating. Harder levels and different games take you higher, a miss costs a little. SampCoins never buy a rank.',
};
function source(system: RankSystem, d: MyRanks): string {
  if (system === 'games')
    return d.games.game
      ? `${hubGameTitle(d.games.game)} · ${num(d.games.matches)} rated matches`
      : `${num(d.games.matches)} rated matches`;
  return `${num(d.brain.runs)} rounds · ${d.brain.different} different games`;
}

/** Your rank, how far the next one is, and the way to all ten. */
export function PlayerRankCard({ system }: { system: RankSystem }) {
  const data = useMyRanks();
  const [open, setOpen] = useState(false);
  const finder = useMatchFinder();
  if (!data) return null;
  const me: MyRank = data[system];
  const ladder = data.rules[system];
  const step = ladder[me.rank - 1]!;
  const next = me.next ? ladder[me.next - 1]! : null;
  const games = system === 'games';
  const unrated = games && !data.games.game;
  const placement = data.rules.placement;
  // Three in ONE game: the button goes on with the game that is nearest.
  const near = unrated ? (data.games.towards ?? null) : null;
  const on = near && matchableGame(anyGameById(near.game)) ? near.game : null;
  const progress = unrated ? Math.min(1, (near?.done ?? 0) / placement) : me.progress;
  const line = near
    ? `${near.done} of ${placement} rated matches in ${hubGameTitle(near.game)}. ${placement - near.done} more in this game and you get your rating.`
    : unrated
      ? me.need
      : `Rating ${num(me.rating)}${next && me.left ? `. ${num(me.left)} more to ${next.title}.` : ''}${next ? '' : '. The highest rank.'}${me.need ? ` ${me.need}` : ''}`;
  return (
    <LinearGradient
      colors={['#111827', '#1f2937']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.card, { borderColor: alpha(rankColors(system, step.art)[0], 0.6) }]}
      testID={`my-rank-${system}`}
    >
      <View style={styles.row}>
        <Emblem system={system} art={step.art} size={84} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="meta" style={styles.soft}>
            {RANK_SYSTEM_TITLE[system]}
          </Text>
          <Text variant="title" style={styles.white} testID="rank-title">
            {step.title}
          </Text>
          <View
            style={styles.bar}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={next ? `Progress to ${next.title}` : 'Highest rank'}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
          >
            <View style={[styles.fill, { width: `${Math.max(2, progress * 100)}%` }]} />
          </View>
        </View>
      </View>
      <Text variant="label" style={styles.white}>
        {line}
      </Text>
      {games ? (
        <Text variant="meta" style={styles.soft}>
          {RATED_HOW}
        </Text>
      ) : null}
      <View style={styles.buttons}>
        {games && finder ? (
          <Pressable
            accessibilityRole="button"
            disabled={finder.looking}
            onPress={() =>
              on ? void finder.find({ game: on, section: 'games' }) : finder.choose('games')
            }
            style={[styles.all, styles.play]}
            testID="play-rated"
          >
            <Text variant="label" style={{ color: '#0f172a', fontWeight: '700' }}>
              {finder.looking ? 'Looking…' : 'Play rated match'}
            </Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={styles.all}>
          <Text variant="label" style={{ color: '#0f172a', fontWeight: '700' }}>
            All ranks
          </Text>
          <Ionicons name="chevron-forward" size={16} color="#0f172a" />
        </Pressable>
      </View>
      {open ? (
        <Ladder
          system={system}
          data={data}
          ladder={ladder}
          me={me}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </LinearGradient>
  );
}

/** All ten, the reached ones in colour. */
function Ladder({
  system,
  data,
  ladder,
  me,
  onClose,
}: {
  system: RankSystem;
  data: MyRanks;
  ladder: readonly RankStep[];
  me: MyRank;
  onClose: () => void;
}) {
  const { theme, reducedMotion } = useTheme();
  const c = theme.colors;
  return (
    <Modal visible animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
        <View style={styles.head}>
          <Text variant="title" style={{ flex: 1 }}>
            {RANK_SYSTEM_TITLE[system]}s
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={onClose}
            style={styles.close}
          >
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: 0, gap: space.md }}>
          <Text tone="muted">{HOW[system]}</Text>
          <View style={styles.grid} testID="rank-ladder">
            {ladder.map((r, i) => {
              const n = i + 1;
              const here = n === me.rank;
              return (
                <View
                  key={n}
                  accessible
                  accessibilityLabel={`${r.title}, ${here ? 'you are here' : r.from ? `from ${r.from}` : 'start'}`}
                  style={[
                    styles.step,
                    {
                      borderColor: here ? c.accent : c.border,
                      borderWidth: here ? 2 : 1,
                      backgroundColor: here ? alpha(c.accent, 0.1) : 'transparent',
                    },
                  ]}
                >
                  <Emblem system={system} art={r.art} size={64} locked={n > me.best} />
                  <Text variant="label" style={{ textAlign: 'center', fontWeight: '700' }}>
                    {r.title}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {here ? 'You are here' : r.from ? `from ${num(r.from)}` : 'Start'}
                  </Text>
                </View>
              );
            })}
          </View>
          <Text variant="meta" tone="muted">
            {source(system, data)}
            {me.best > me.rank ? ` · Best so far: ${ladder[me.best - 1]!.title}` : ''}
          </Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  white: { color: '#fff' },
  soft: { color: 'rgba(255,255,255,0.8)' },
  bar: {
    height: 10,
    borderRadius: 99,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  fill: { height: '100%', borderRadius: 99, backgroundColor: '#fbbf24' },
  all: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 99,
    backgroundColor: '#fff',
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  play: { backgroundColor: '#fcd34d' },
  head: { flexDirection: 'row', alignItems: 'center', padding: space.lg },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  step: {
    flexBasis: '46%',
    flexGrow: 1,
    borderRadius: radius.lg,
    padding: space.md,
    alignItems: 'center',
    gap: 4,
  },
});
