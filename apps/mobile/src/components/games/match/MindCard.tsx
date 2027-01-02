import { Ionicons } from '@expo/vector-icons';
import { RANK_COUNT } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient as Shade, Line, Path, Stop } from 'react-native-svg';
import { useTheme } from '../../../theme/ThemeProvider';
import { Emblem } from '../../ranks/Emblem';
import { Text } from '../../Text';
import { Coins, Enter, Form, Rolling, Turning, useLoop, type CardView } from './cardParts';
import { PlayerFace } from './PlayerFace';

const LIGHT = {
  ground: ['#ddf8ea', '#d4f0e1', '#fed8a3', '#fed7aa'],
  ink: '#002d1e',
  soft: '#035636',
  glass: 'rgba(255,255,255,0.8)',
  rim: 'rgba(255,255,255,0.95)',
  line: 'rgba(99,102,241,0.32)',
  node: '#189060',
  step: 'rgba(99,102,241,0.2)',
} as const;
const DARK = {
  ground: ['#1B352B', '#002d1e', '#083526', '#093627'],
  ink: '#ffffff',
  soft: '#b6e4cc',
  glass: 'rgba(9,12,48,0.62)',
  rim: 'rgba(199,210,254,0.25)',
  line: 'rgba(165,180,252,0.28)',
  node: '#d0ebdd',
  step: 'rgba(199,210,254,0.2)',
} as const;
const TONE: Record<string, readonly [string, string]> = {
  practice: ['#fb923c', '#c2410c'],
  'practice-days': ['#fdc943', '#0c7b50'],
  best: ['#facc15', '#b45309'],
  achievements: ['#febd56', '#a04819'],
};
const FIRST = Object.keys(TONE);

/** The web of thoughts: places in per cent of the card, and which are joined. */
const NODES = [
  [3, 30],
  [46, 24],
  [97, 14],
  [30, 50],
  [96, 46],
  [55, 62],
  [4, 70],
  [94, 78],
  [48, 95],
] as const;
const LINKS = [
  [0, 1],
  [1, 2],
  [0, 3],
  [1, 3],
  [2, 4],
  [3, 5],
  [4, 5],
  [3, 6],
  [5, 7],
  [6, 8],
  [7, 8],
] as const;

function Node({ i, color }: { i: number; color: string }) {
  const [x, y] = NODES[i]!;
  const t = useLoop(1500 + i * 130, { back: true });
  return (
    <Animated.View
      style={[
        styles.node,
        {
          left: `${x}%`,
          top: `${y}%`,
          backgroundColor: color,
          opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
          transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.6] }) }],
        },
      ]}
    />
  );
}

/** A path around the crystal, leaning its own way, with a light on it. */
function Orbit({ lean, color, ms }: { lean: string; color: string; ms: number }) {
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { transform: [{ rotate: lean }, { scaleY: 0.38 }] }]}
    >
      <Turning ms={ms} style={[StyleSheet.absoluteFill, styles.orbit, { borderColor: color }]}>
        <View style={[styles.moon, { backgroundColor: color }]} />
      </Turning>
    </View>
  );
}

/** The gaming card of Brain Arena, a crystal in a web of thoughts: mind-card.tsx on the web. */
export function MindCard({ me, rank, place, progress, standing, stats, onOpen }: CardView) {
  const { theme } = useTheme();
  const c = theme.dark ? DARK : LIGHT;
  const float = useLoop(3000, { back: true });
  const { winRate, form } = me.brain.people;
  const at = me.ranks.brain.rank;
  const first = FIRST.flatMap((id) => stats.find((x) => x.id === id) ?? []);
  const rest = stats.filter((x) => !FIRST.includes(x.id));
  const ink = { color: c.ink };
  const soft = { color: c.soft };
  const glass = [styles.glass, { backgroundColor: c.glass, borderColor: c.rim }];
  const len = Math.PI * 42;
  return (
    <LinearGradient
      colors={c.ground}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
      testID="gaming-header"
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          width="100%"
          height="100%"
          style={StyleSheet.absoluteFill}
        >
          {LINKS.map(([a, b], i) => (
            <Line
              key={i}
              x1={NODES[a][0]}
              y1={NODES[a][1]}
              x2={NODES[b][0]}
              y2={NODES[b][1]}
              stroke={c.line}
              strokeWidth={0.4}
            />
          ))}
        </Svg>
        {NODES.map((_, i) => (
          <Node key={i} i={i} color={c.node} />
        ))}
      </View>
      <View style={styles.row}>
        <View style={styles.crystal}>
          <Orbit lean="0deg" color="#249867" ms={4500} />
          <Orbit lean="60deg" color="#db2777" ms={6000} />
          <Orbit lean="120deg" color="#d97706" ms={7500} />
          <Animated.View
            style={{
              transform: [
                { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [2, -3] }) },
                { scale: float.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1.05] }) },
              ],
            }}
          >
            <Emblem system="brain" art={rank.art} size={62} />
          </Animated.View>
        </View>
        <View style={[glass, styles.rank]} testID="gamer-rank">
          <Text variant="meta" style={soft}>
            My rank, {at} of {RANK_COUNT}
          </Text>
          <Text variant="heading" style={ink} numberOfLines={1} adjustsFontSizeToFit>
            {rank.title}
          </Text>
          <View
            style={styles.steps}
            accessibilityRole="progressbar"
            accessibilityLabel="Progress to the next rank"
            accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
          >
            {Array.from({ length: RANK_COUNT }, (_, i) => (
              <View key={i} style={[styles.step, { backgroundColor: c.step }]}>
                {i < at || (i === at && progress > 0) ? (
                  <View
                    style={[
                      styles.step,
                      {
                        width: i < at ? '100%' : `${Math.max(15, progress * 100)}%`,
                        backgroundColor: STEPS[i],
                      },
                    ]}
                  />
                ) : null}
              </View>
            ))}
          </View>
          <Text variant="meta" style={ink} numberOfLines={2}>
            {standing}
          </Text>
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="My gaming profile"
        disabled={!onOpen}
        onPress={onOpen}
        style={[glass, styles.row, styles.who]}
      >
        <LinearGradient
          colors={['#fdc943', '#189060', '#ec4899']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.frame}
        >
          <PlayerFace avatar={me.card.avatar} name={me.card.name} size={48} />
        </LinearGradient>
        <View style={styles.grow}>
          <Text variant="heading" style={ink} numberOfLines={1}>
            {me.self.name}
          </Text>
          <Text variant="label" style={ink} numberOfLines={1}>
            {me.card.name}
          </Text>
          <Text variant="meta" style={soft} numberOfLines={1}>
            {me.card.playerId}
            {place ? ` · #${place} by rating` : ''}
          </Text>
        </View>
        {onOpen ? <Ionicons name="chevron-forward" size={20} color={c.ink} /> : null}
      </Pressable>
      <View style={styles.row}>
        <View style={[glass, styles.dial]} testID="gamer-rate">
          <Svg viewBox="0 0 108 62" width={96} height={55}>
            <Defs>
              <Shade id="mind-rate" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#fdc943" />
                <Stop offset="0.5" stopColor="#189060" />
                <Stop offset="1" stopColor="#ec4899" />
              </Shade>
            </Defs>
            <Path
              d="M12 54A42 42 0 0 1 96 54"
              stroke={c.step}
              strokeWidth={10}
              strokeLinecap="round"
              fill="none"
            />
            {winRate ? (
              <Path
                d="M12 54A42 42 0 0 1 96 54"
                stroke="url(#mind-rate)"
                strokeWidth={10}
                strokeLinecap="round"
                strokeDasharray={`${len} 400`}
                strokeDashoffset={len * (1 - winRate / 100)}
                fill="none"
              />
            ) : null}
          </Svg>
          <View style={styles.dialText}>
            {winRate === null ? (
              <Text variant="heading" style={ink}>
                –
              </Text>
            ) : (
              <Rolling to={winRate} end="%" style={ink} />
            )}
            <Text style={[soft, styles.small]}>Win rate</Text>
          </View>
        </View>
        <View style={[styles.grow, styles.gap]}>
          <Coins coins={me.card.coins ?? 0} />
          {form.length ? (
            <Form form={form} />
          ) : (
            <Text variant="meta" style={ink}>
              Your first match against a player starts this.
            </Text>
          )}
        </View>
      </View>
      <View style={styles.tiles}>
        {first.map((x, i) => (
          <Enter key={x.id} i={i} style={[glass, styles.tile]} testID={`gamer-${x.id}`}>
            <LinearGradient
              colors={TONE[x.id]!}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.icon}
            >
              <Ionicons name={x.icon} size={18} color="#fff" />
            </LinearGradient>
            <View style={styles.grow}>
              {typeof x.value === 'number' ? (
                <Rolling to={x.value} style={ink} />
              ) : (
                <Text variant="heading" style={ink} numberOfLines={1} adjustsFontSizeToFit>
                  {x.value}
                </Text>
              )}
              <Text style={[soft, styles.small]} numberOfLines={2}>
                {x.label}
              </Text>
            </View>
          </Enter>
        ))}
      </View>
      <View style={[glass, styles.facts]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {rest.map((x) => (
            <View key={x.id} style={styles.fact} testID={`gamer-${x.id}`}>
              <Ionicons name={x.icon} size={16} color={c.node} />
              <Text variant="label" style={ink}>
                {x.value}
              </Text>
              <Text variant="meta" style={soft}>
                {x.label}
              </Text>
            </View>
          ))}
        </ScrollView>
      </View>
    </LinearGradient>
  );
}
/** From cyan over indigo to pink, one for each rank. */
const STEPS = [
  '#fdc943',
  '#fdc943',
  '#39a775',
  '#2f9f6e',
  '#249767',
  '#179060',
  '#b85e32',
  '#bd6237',
  '#c4693d',
  '#ec4899',
];

const styles = StyleSheet.create({
  card: { borderRadius: 26, padding: 12, gap: 10, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1, minWidth: 0 },
  gap: { gap: 8 },
  small: { fontSize: 11, lineHeight: 14 },
  node: {
    position: 'absolute',
    width: 6,
    height: 6,
    marginLeft: -3,
    marginTop: -3,
    borderRadius: 3,
  },
  crystal: { width: 92, height: 92, alignItems: 'center', justifyContent: 'center' },
  orbit: { borderWidth: 1.5, borderRadius: 46 },
  moon: {
    position: 'absolute',
    top: -5,
    left: 40,
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  glass: { borderWidth: 1, borderRadius: 20 },
  rank: { flex: 1, minWidth: 0, paddingHorizontal: 13, paddingVertical: 9 },
  steps: { flexDirection: 'row', gap: 3, marginVertical: 6 },
  step: { flex: 1, height: 8, borderRadius: 4 },
  who: { padding: 8, paddingRight: 12 },
  frame: { padding: 3, borderRadius: 27 },
  dial: { width: 122, height: 78, alignItems: 'center', paddingTop: 9 },
  dialText: { position: 'absolute', bottom: 6, alignItems: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    flexBasis: '46%',
    flexGrow: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    padding: 9,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  facts: { overflow: 'hidden' },
  fact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
