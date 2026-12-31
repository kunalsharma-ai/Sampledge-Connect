import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient as Shade, Path, Stop } from 'react-native-svg';
import { Emblem } from '../../ranks/Emblem';
import { Text } from '../../Text';
import { Coins, Enter, Form, Rolling, Turning, useLoop, type CardView } from './cardParts';
import { PlayerFace } from './PlayerFace';

const TONE: Record<string, readonly [string, string]> = {
  played: ['#7dd3fc', '#2563eb'],
  wins: ['#6ee7b7', '#059669'],
  losses: ['#fda4af', '#e11d48'],
  'loss-rate': ['#fda4af', '#e11d48'],
  run: ['#fdba74', '#ea580c'],
  'best-run': ['#fbbf24', '#d97706'],
  achievements: ['#d8b4fe', '#9333ea'],
};
/** Left in per cent, size, milliseconds of one rise, and the wait before the first. */
const SPARKS = [
  [8, 4, 7000, 0],
  [27, 3, 8600, 2300],
  [46, 5, 7800, 900],
  [63, 3, 6600, 3100],
  [80, 4, 9000, 1500],
  [93, 3, 7400, 4000],
] as const;

function Spark({ at }: { at: (typeof SPARKS)[number] }) {
  const [left, size, ms, wait] = at;
  const t = useLoop(ms, { wait });
  return (
    <Animated.View
      style={{
        position: 'absolute',
        bottom: -8,
        left: `${left}%`,
        width: size,
        height: size,
        borderRadius: size,
        backgroundColor: '#fef3c7',
        opacity: t.interpolate({ inputRange: [0, 0.1, 0.6, 1], outputRange: [0, 0.9, 0.9, 0] }),
        transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -340] }) }],
      }}
    />
  );
}

/** Rays that turn behind the emblem. */
const RAYS = Array.from({ length: 12 }, (_, i) => {
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(50 + 50 * Math.cos(a)).toFixed(1)} ${(50 + 50 * Math.sin(a)).toFixed(1)}`;
  };
  return `M50 50L${at(i * 30)}L${at(i * 30 + 12)}Z`;
}).join('');

function Rate({ rate }: { rate: number | null }) {
  const len = 2 * Math.PI * 40;
  return (
    <View style={styles.rate} testID="gamer-rate">
      <Svg viewBox="0 0 100 100" width={88} height={88}>
        <Defs>
          <Shade id="arena-rate" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#a3e635" />
            <Stop offset="1" stopColor="#22d3ee" />
          </Shade>
        </Defs>
        <Circle
          cx={50}
          cy={50}
          r={40}
          fill="rgba(15,7,45,0.5)"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth={9}
        />
        {rate ? (
          <Circle
            cx={50}
            cy={50}
            r={40}
            fill="none"
            stroke="url(#arena-rate)"
            strokeWidth={9}
            strokeLinecap="round"
            strokeDasharray={`${len}`}
            strokeDashoffset={len * (1 - rate / 100)}
            transform="rotate(-90 50 50)"
          />
        ) : null}
      </Svg>
      <Turning ms={5000} style={StyleSheet.absoluteFill}>
        <View style={styles.comet} />
      </Turning>
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        {rate === null ? (
          <Text variant="heading" style={styles.white}>
            –
          </Text>
        ) : (
          <Rolling to={rate} end="%" style={styles.white} />
        )}
        <Text style={[styles.white, styles.small]}>Win rate</Text>
      </View>
    </View>
  );
}

/** The gaming card of Your Games, a neon arena: the same as arena-card.tsx on the web. */
export function ArenaCard({ me, rank, place, progress, standing, stats, onOpen }: CardView) {
  const drift = useLoop(9000, { back: true });
  const float = useLoop(2600, { back: true });
  const sheen = useLoop(7000);
  const { winRate, form } = me.games.people;
  return (
    <LinearGradient
      colors={['#22d3ee', '#a78bfa', '#f472b6', '#fde047']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.edge}
      testID="gaming-header"
    >
      <LinearGradient
        colors={['#1e1065', '#5b21b6', '#a21caf']}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Animated.View
            style={[
              styles.glow,
              {
                transform: [
                  { translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [0, 90] }) },
                  { scale: drift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }) },
                ],
              },
            ]}
          />
          {SPARKS.map((s) => (
            <Spark key={s[0]} at={s} />
          ))}
          <Animated.View
            style={[
              styles.sheen,
              {
                transform: [
                  {
                    translateX: sheen.interpolate({
                      inputRange: [0, 0.3, 1],
                      outputRange: [-140, 700, 700],
                    }),
                  },
                ],
              },
            ]}
          >
            <LinearGradient
              colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.18)', 'rgba(255,255,255,0)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="My gaming profile"
          disabled={!onOpen}
          onPress={onOpen}
          style={styles.row}
        >
          <View style={styles.face}>
            <Turning ms={6000} style={StyleSheet.absoluteFill}>
              <LinearGradient
                colors={['#22d3ee', '#a78bfa', '#f472b6', '#fde047']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.ring}
              />
            </Turning>
            <PlayerFace avatar={me.card.avatar} name={me.card.name} size={62} />
            {place ? (
              <View style={styles.place}>
                <Text style={styles.placeText}>#{place}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.grow}>
            <Text variant="heading" style={styles.white} numberOfLines={1}>
              {me.self.name}
            </Text>
            <Text variant="label" style={styles.white} numberOfLines={1}>
              {me.card.name}
            </Text>
            <Text variant="meta" style={styles.soft} numberOfLines={1}>
              {me.card.playerId}
              {place ? ` · #${place} by rating` : ''}
            </Text>
          </View>
          {onOpen ? <Ionicons name="chevron-forward" size={20} color="#fff" /> : null}
        </Pressable>
        <View style={[styles.row, styles.between, styles.wrap]}>
          <Coins coins={me.card.coins ?? 0} />
          {form.length ? <Form form={form} /> : null}
        </View>
        <View style={styles.row}>
          <View style={[styles.row, styles.rank]} testID="gamer-rank">
            <View style={styles.emblem}>
              <Turning ms={18000} style={styles.rays}>
                <Svg viewBox="0 0 100 100" width={74} height={74}>
                  <Path d={RAYS} fill="rgba(255,255,255,0.22)" />
                </Svg>
              </Turning>
              <Animated.View
                style={{
                  transform: [
                    { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [2, -4] }) },
                  ],
                }}
              >
                <Emblem system="games" art={rank.art} size={50} />
              </Animated.View>
            </View>
            <View style={styles.grow}>
              <Text variant="meta" style={styles.soft}>
                My rank
              </Text>
              <Text variant="heading" style={styles.white} numberOfLines={1} adjustsFontSizeToFit>
                {rank.title}
              </Text>
              <View
                style={styles.track}
                accessibilityRole="progressbar"
                accessibilityLabel="Progress to the next rank"
                accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
              >
                <LinearGradient
                  colors={['#22d3ee', '#a3e635', '#fde047', '#fb923c']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.bar, { width: `${Math.max(6, progress * 100)}%` }]}
                />
              </View>
              <Text variant="meta" style={styles.soft} numberOfLines={2}>
                {standing}
              </Text>
            </View>
          </View>
          <Rate rate={winRate} />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.stats}
          contentContainerStyle={styles.statRow}
        >
          {stats.map((x, i) => {
            const [a, b] = TONE[x.id] ?? TONE.achievements!;
            return (
              <Enter key={x.id} i={i} testID={`gamer-${x.id}`}>
                <LinearGradient colors={[`${b}cc`, 'rgba(15,7,45,0.65)']} style={styles.stat}>
                  <LinearGradient
                    colors={[a, b]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.icon}
                  >
                    <Ionicons name={x.icon} size={18} color="#fff" />
                  </LinearGradient>
                  {typeof x.value === 'number' ? (
                    <Rolling to={x.value} style={styles.white} />
                  ) : (
                    <Text variant="heading" style={styles.white} numberOfLines={1}>
                      {x.value}
                    </Text>
                  )}
                  <Text style={[styles.white, styles.small]} numberOfLines={1}>
                    {x.label}
                  </Text>
                </LinearGradient>
              </Enter>
            );
          })}
        </ScrollView>
      </LinearGradient>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  edge: { borderRadius: 26, padding: 2.5 },
  card: { borderRadius: 24, padding: 12, gap: 12, overflow: 'hidden' },
  glow: {
    position: 'absolute',
    left: -90,
    top: -110,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(59,130,246,0.2)',
  },
  sheen: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 130 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { justifyContent: 'space-between' },
  wrap: { flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 0 },
  center: { alignItems: 'center', justifyContent: 'center' },
  white: { color: '#fff' },
  soft: { color: 'rgba(255,255,255,0.88)' },
  small: { fontSize: 11, lineHeight: 15 },
  face: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  ring: { width: 72, height: 72, borderRadius: 36 },
  place: {
    position: 'absolute',
    bottom: -7,
    borderRadius: 99,
    paddingHorizontal: 9,
    backgroundColor: '#fbbf24',
  },
  placeText: { color: '#451a03', fontSize: 11, lineHeight: 16 },
  rank: {
    flex: 1,
    minWidth: 0,
    borderRadius: 20,
    padding: 10,
    overflow: 'hidden',
    backgroundColor: 'rgba(15,7,45,0.45)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  emblem: { width: 54, height: 60, alignItems: 'center', justifyContent: 'center' },
  rays: { position: 'absolute', width: 74, height: 74 },
  track: {
    height: 9,
    borderRadius: 5,
    marginVertical: 5,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  bar: { height: 9, borderRadius: 5 },
  rate: { width: 88, height: 88 },
  comet: {
    position: 'absolute',
    top: 0,
    left: 41,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#a5f3fc',
  },
  stats: { marginHorizontal: -12 },
  statRow: { gap: 8, paddingHorizontal: 12 },
  stat: {
    width: 96,
    alignItems: 'center',
    gap: 3,
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
});
