import type { StreaksOverview } from '@sampledge/contracts';
import { useEffect, useId, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

/**
 * The same moods as on the web (docs/streaks.md → Moments). lit: kept today. risk: still to do
 * today (it burns low). frozen: a freeze covered a missed day. out: no streak. ending and
 * rising play once: a streak that ended goes out in smoke, a restored one lights up again.
 */
export type FlameMood = 'lit' | 'risk' | 'frozen' | 'out' | 'ending' | 'rising';

export function moodOf(o: StreaksOverview['overall']): FlameMood {
  if (o.status === 'done') return 'lit';
  if (o.status === 'frozen') return 'frozen';
  return o.current > 0 ? 'risk' : 'out';
}

/** Reduced motion: from Appearance, or from the phone's own setting. */
export const useStill = () => useTheme().motion.base === 0;

/** Counts to a number once. */
export function useCountUp(from: number, to: number, ms = 900): number {
  const still = useStill();
  const [n, setN] = useState(still ? to : from);
  useEffect(() => {
    if (still || from === to) return setN(to);
    let raf = 0;
    const start = Date.now();
    const tick = () => {
      const p = Math.min(1, (Date.now() - start) / ms);
      setN(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [from, to, ms, still]);
  return n;
}

const OUTER = 'M32 3c3 9 15 15 15 31a15 15 0 1 1-30 0c0-7 3-11 6-14 0 5 2 8 5 9-1-10 1-19 4-26z';
const INNER = 'M32 26c2 6 9 9 9 17a9 9 0 1 1-18 0c0-4 2-7 4-8 0 3 1 5 3 6 0-6 1-11 2-15z';

/** An animated flame with a number in it (transform and opacity only, on the native driver). */
export function Flame({
  days,
  size = 72,
  mood = days > 0 ? 'lit' : 'out',
  from,
}: {
  days: number;
  size?: number;
  mood?: FlameMood;
  /** Count from this number to `days` (an ending flame counts from `days` to 0). */
  from?: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const still = useStill();
  const loop = useRef(new Animated.Value(0)).current;
  const once = useRef(new Animated.Value(still ? 1 : 0)).current;
  const moving = !still && (mood === 'lit' || mood === 'risk' || mood === 'rising');
  useEffect(() => {
    if (!moving) return;
    const ms = mood === 'risk' ? 1100 : 700;
    const step = (toValue: number) =>
      Animated.timing(loop, {
        toValue,
        duration: ms,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      });
    const a = Animated.loop(Animated.sequence([step(1), step(0)]));
    a.start();
    return () => a.stop();
  }, [loop, moving, mood]);
  const plays = mood === 'ending' || mood === 'rising';
  useEffect(() => {
    if (!plays) return;
    if (still) return once.setValue(1);
    once.setValue(0);
    const a = Animated.timing(once, {
      toValue: 1,
      duration: mood === 'ending' ? 1800 : 1100,
      easing: mood === 'ending' ? Easing.in(Easing.quad) : Easing.out(Easing.back(1.6)),
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [once, plays, mood, still]);
  const n = useCountUp(
    mood === 'ending' ? days : (from ?? days),
    mood === 'ending' ? 0 : days,
    mood === 'ending' ? 1600 : 900,
  );
  const ice = mood === 'frozen';
  const grey = mood === 'out';
  const [bottom, middle, top] = grey
    ? ['#64748b', '#94a3b8', '#cbd5e1']
    : ice
      ? ['#2563eb', '#0ea5e9', '#bae6fd']
      : ['#f43f5e', '#f97316', '#fbbf24'];
  const [inA, inB] = grey
    ? ['#94a3b8', '#e2e8f0']
    : ice
      ? ['#38bdf8', '#f0f9ff']
      : ['#fb923c', '#fef08a'];
  const risk = mood === 'risk';
  const scale = plays
    ? once.interpolate({
        inputRange: [0, 1],
        outputRange: mood === 'ending' ? [1, 0.55] : [0.2, 1],
      })
    : loop.interpolate({ inputRange: [0, 1], outputRange: risk ? [0.86, 0.92] : [1, 1.06] });
  const opacity = plays
    ? once.interpolate({
        inputRange: [0, 1],
        outputRange: mood === 'ending' ? [1, 0.12] : [0, 1],
        extrapolate: 'clamp',
      })
    : risk
      ? loop.interpolate({ inputRange: [0, 1], outputRange: [0.65, 0.95] })
      : grey
        ? 0.6
        : 1;
  const rotate = loop.interpolate({ inputRange: [0, 1], outputRange: ['-2deg', '2deg'] });
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${days} day streak`}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Animated.View style={{ position: 'absolute', opacity, transform: [{ scale }, { rotate }] }}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <SvgGradient id={`${id}o`} x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor={bottom} />
              <Stop offset="0.55" stopColor={middle} />
              <Stop offset="1" stopColor={top} />
            </SvgGradient>
            <SvgGradient id={`${id}i`} x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor={inA} />
              <Stop offset="1" stopColor={inB} />
            </SvgGradient>
          </Defs>
          <Path d={OUTER} fill={`url(#${id}o)`} />
          <Path d={INNER} fill={`url(#${id}i)`} />
        </Svg>
      </Animated.View>
      {mood === 'ending' && !still
        ? [0, 1, 2].map((i) => <Smoke key={i} i={i} size={size} />)
        : null}
      <Text
        style={{
          marginTop: size * 0.28,
          color: '#fff',
          fontSize: size * (days > 99 ? 0.22 : 0.28),
          lineHeight: size * 0.34,
          fontWeight: '900',
          textShadowColor: 'rgba(0,0,0,.35)',
          textShadowRadius: 4,
        }}
      >
        {n}
      </Text>
    </View>
  );
}

function Smoke({ i, size }: { i: number; size: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, {
      toValue: 1,
      delay: 900 + i * 350,
      duration: 1600,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [v, i]);
  const d = size * 0.22;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: size * 0.25,
        left: size / 2 - d / 2 + (i - 1) * size * 0.12,
        width: d,
        height: d,
        borderRadius: d,
        backgroundColor: 'rgba(255,255,255,.4)',
        opacity: v.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.8, 0] }),
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.6] }) },
          { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.8] }) },
        ],
      }}
    />
  );
}

/** Time left until a moment, twice a minute: "5 h 12 min". Null when it is over. */
export function useTimeLeft(iso: string | null | undefined): string | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [iso]);
  if (!iso) return null;
  const min = Math.ceil((Date.parse(iso) - now) / 60_000);
  if (min <= 0) return null;
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}
