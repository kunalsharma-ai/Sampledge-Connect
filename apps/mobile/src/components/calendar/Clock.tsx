import { Ionicons } from '@expo/vector-icons';
import {
  CALENDY_LOOKS,
  CLOCK_STYLES,
  isSummerTime,
  timeZoneName,
  timeZoneOffset,
  zoneClock,
  type CalendyItem,
  type CalendyPrefs,
  type ClockStyle,
  type ZoneClock,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeOutUp,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';
import { useNow } from '../../state/hooks';
import { calendarFormat, dayText, hoursShown, timeText } from '../../state/useCalendy';
import { weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

const SKY = {
  morning: ['#B45309', '#DB2777', '#97400D'],
  afternoon: ['#017149', '#0C7B50', '#05784E'],
  evening: ['#97400D', '#BE185D', '#C2410C'],
  night: ['#0B1D16', '#1D4737', '#7F3304'],
} as const;
export const skyOf = (
  part: ZoneClock['part'],
  look: CalendyPrefs['look']['theme'] = 'sky',
): readonly [string, string, string] =>
  CALENDY_LOOKS.find((l) => l.id === look)?.colors ?? SKY[part];

const WHITE = { color: '#fff' } as const;
const GOLD = '#FDE68A';

/** An analog clock of any size. */
export function AnalogFace({
  clock: c,
  size,
  numerals = false,
}: {
  clock: ZoneClock;
  size: number;
  numerals?: boolean;
}) {
  const hand = (deg: number, from: number, to: number, width: number, color: string) => (
    <G rotation={deg} origin="100, 100">
      <Line
        x1="100"
        y1={from}
        x2="100"
        y2={to}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
      />
    </G>
  );
  return (
    <Svg width={size} height={size} viewBox="0 0 200 200">
      <Circle
        cx="100"
        cy="100"
        r="96"
        fill="rgba(255,255,255,0.1)"
        stroke="rgba(255,255,255,0.55)"
        strokeWidth="3"
      />
      {Array.from({ length: 12 }, (_, i) => (
        <G key={i} rotation={i * 30} origin="100, 100">
          <Line
            x1="100"
            y1="10"
            x2="100"
            y2={i % 3 ? 20 : 26}
            stroke="#fff"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </G>
      ))}
      {numerals
        ? [12, 3, 6, 9].map((n) => (
            <SvgText
              key={n}
              x={100 + Math.sin((n * Math.PI) / 6) * 60}
              y={107 - Math.cos((n * Math.PI) / 6) * 60}
              textAnchor="middle"
              fontSize="21"
              fontWeight="700"
              fill="#fff"
            >
              {n}
            </SvgText>
          ))
        : null}
      {hand(((c.h24 % 12) + c.m / 60) * 30, 112, 56, 8, '#fff')}
      {hand((c.m + c.s / 60) * 6, 116, 30, 5, '#fff')}
      {hand(c.s * 6, 122, 22, 2.4, '#FCD34D')}
      <Circle cx="100" cy="100" r="6" fill="#FCD34D" />
    </Svg>
  );
}

/** Digits that roll into place when they change. */
function Digits({ value, size, color = '#fff' }: { value: string; size: number; color?: string }) {
  const { reducedMotion } = useTheme();
  return (
    <View style={{ flexDirection: 'row', height: size * 1.16, overflow: 'hidden' }}>
      {[...value].map((d, i) => (
        <Animated.Text
          key={`${value.length - i}${d}`}
          entering={reducedMotion ? undefined : FadeInDown.duration(240)}
          exiting={reducedMotion ? undefined : FadeOutUp.duration(160)}
          maxFontSizeMultiplier={1}
          style={{
            color,
            fontWeight: weights.bold,
            fontSize: size,
            lineHeight: size * 1.16,
            fontVariant: ['tabular-nums'],
          }}
        >
          {d}
        </Animated.Text>
      ))}
    </View>
  );
}

function FlipCard({ value, label }: { value: string; label: string }) {
  const { reducedMotion } = useTheme();
  const turn = useSharedValue(0);
  const was = useRef(value);
  useEffect(() => {
    if (was.current === value) return;
    was.current = value;
    if (reducedMotion) return;
    turn.value = -90;
    turn.value = withTiming(0, { duration: 360, easing: Easing.out(Easing.cubic) });
  }, [value, reducedMotion, turn]);
  const style = useAnimatedStyle(() => ({
    transform: [{ perspective: 400 }, { rotateX: `${turn.value}deg` }],
  }));
  return (
    <View style={{ alignItems: 'center', gap: 4 }}>
      <Animated.View style={[styles.flip, style]}>
        <Text maxFontSizeMultiplier={1} style={styles.flipText}>
          {value}
        </Text>
        <View style={styles.flipLine} />
      </Animated.View>
      <Text variant="overline" style={{ color: 'rgba(255,255,255,0.85)', fontSize: 9 }}>
        {label}
      </Text>
    </View>
  );
}

function Rings({ c }: { c: ZoneClock }) {
  const ring = (r: number, part: number, color: string) => {
    const len = 2 * Math.PI * r;
    return (
      <G rotation={-90} origin="100, 100">
        <Circle
          cx="100"
          cy="100"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="11"
        />
        <Circle
          cx="100"
          cy="100"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={[len, len]}
          strokeDashoffset={len * (1 - part)}
        />
      </G>
    );
  };
  return (
    <View style={{ width: 168, height: 168, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={168} height={168} viewBox="0 0 200 200" style={StyleSheet.absoluteFill}>
        {ring(92, c.s / 60, '#FCD34D')}
        {ring(77, (c.m + c.s / 60) / 60, '#6EE7B7')}
        {ring(62, ((c.h24 % 12) + c.m / 60) / 12, '#fff')}
      </Svg>
      <Text maxFontSizeMultiplier={1} style={[WHITE, { fontWeight: weights.bold, fontSize: 23 }]}>
        {c.hour}:{c.minute}
      </Text>
      <Text maxFontSizeMultiplier={1} variant="label" style={{ color: GOLD }}>
        {c.second} {c.period}
      </Text>
    </View>
  );
}

/** The time in the style the person picked. */
export function ClockFace({ clock: c, look }: { clock: ZoneClock; look: ClockStyle }) {
  if (look === 'analog') return <AnalogFace clock={c} size={168} numerals />;
  if (look === 'rings') return <Rings c={c} />;
  if (look === 'flip')
    return (
      <View style={{ flexDirection: 'row', gap: 7 }}>
        <FlipCard value={c.hour.padStart(2, '0')} label="Hour" />
        <FlipCard value={c.minute} label="Min" />
        <FlipCard value={c.second} label={c.period ? `Sec · ${c.period}` : 'Sec'} />
      </View>
    );
  if (look === 'glass')
    return (
      <View style={styles.glass}>
        <Digits value={`${c.hour}:${c.minute}`} size={44} />
        <Text variant="bodyStrong" style={{ color: GOLD }}>
          {c.second} <Text style={WHITE}>{c.period}</Text>
        </Text>
      </View>
    );
  if (look === 'minimal')
    return (
      <View>
        <Text
          maxFontSizeMultiplier={1}
          style={{ color: '#fff', fontWeight: weights.regular, fontSize: 56, lineHeight: 64 }}
        >
          {c.hour}:{c.minute}
        </Text>
        <View style={styles.line}>
          <View style={[styles.lineFill, { width: `${(c.s / 59) * 100}%` }]} />
        </View>
        <Text variant="meta" style={WHITE}>
          {c.second} seconds {c.period}
        </Text>
      </View>
    );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Digits value={`${c.hour}:${c.minute}`} size={56} />
      <View style={{ gap: 2 }}>
        {c.period ? (
          <View style={styles.period}>
            <Text variant="label" style={[WHITE, { fontWeight: weights.bold }]}>
              {c.period}
            </Text>
          </View>
        ) : null}
        <Digits value={c.second} size={24} color={GOLD} />
      </View>
    </View>
  );
}

/** Days, hours, minutes and seconds left. */
export function TimeLeft({ to, now }: { to: Date; now: Date }) {
  const left = Math.max(0, Math.floor((to.getTime() - now.getTime()) / 1000));
  const d = Math.floor(left / 86_400);
  const cells: [number, string][] = [
    ...(d ? ([[d, d === 1 ? 'day' : 'days']] as [number, string][]) : []),
    [Math.floor(left / 3600) % 24, 'hrs'],
    [Math.floor(left / 60) % 60, 'min'],
    ...(d > 99 ? [] : ([[left % 60, 'sec']] as [number, string][])),
  ];
  return (
    <View
      style={{ flexDirection: 'row', gap: 6 }}
      accessibilityLabel={`${cells.map(([n, l]) => `${n} ${l}`).join(' ')} left`}
      accessible
    >
      {cells.map(([n, label], i) => (
        <View key={label} style={styles.left}>
          <Text variant="bodyStrong" style={[WHITE, { fontVariant: ['tabular-nums'] }]}>
            {i ? String(n).padStart(2, '0') : n}
          </Text>
          <Text variant="overline" style={{ color: 'rgba(255,255,255,0.85)', fontSize: 9 }}>
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** "2 d 04:10:09", counted down in one line. */
const untilText = (to: Date, now: Date) => {
  const left = Math.max(0, Math.floor((to.getTime() - now.getTime()) / 1000));
  const d = Math.floor(left / 86_400);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d ? `${d} d ` : ''}${two(Math.floor(left / 3600) % 24)}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}`;
};

/** The top of My Calendar: the time to the second, what is next, and other cities. */
export function ClockDashboard({
  prefs,
  next,
  specials,
  small,
  onSmall,
  onStyle,
  onOpen,
  onCities,
}: {
  prefs: CalendyPrefs;
  next: CalendyItem | null;
  specials: CalendyItem[];
  small: boolean;
  onSmall: (on: boolean) => void;
  onStyle: (s: ClockStyle) => void;
  onOpen: (i: CalendyItem) => void;
  onCities: () => void;
}) {
  const { reducedMotion } = useTheme();
  const now = new Date(useNow(1000));
  const zone = prefs.clock.zone ?? calendarFormat.zone;
  const hours = hoursShown();
  const c = zoneClock(now, zone, hours);
  const float = useSharedValue(0);
  useEffect(() => {
    if (!reducedMotion)
      float.value = withRepeat(
        withTiming(1, { duration: 5200, easing: Easing.inOut(Easing.quad) }),
        -1,
        true,
      );
  }, [reducedMotion, float]);
  const orb = useAnimatedStyle(() => ({
    transform: [{ translateY: 9 * float.value }, { translateX: -7 * float.value }],
  }));
  const [styling, setStyling] = useState(false);
  const night = c.part === 'night' || c.part === 'evening';
  const on = !!next && next.start <= now;
  if (small)
    return (
      <Pressable
        onPress={() => onSmall(false)}
        accessibilityRole="button"
        accessibilityLabel="Show the clock"
        testID="clock-small"
      >
        <LinearGradient
          colors={skyOf(c.part, prefs.look.theme)}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.small}
        >
          <Text variant="heading" style={[WHITE, { fontVariant: ['tabular-nums'] }]}>
            {c.hour}:{c.minute}
            <Text variant="heading" style={{ color: GOLD }}>
              :{c.second}
            </Text>{' '}
            {c.period}
          </Text>
          <Text variant="label" style={[WHITE, { flex: 1 }]} numberOfLines={1}>
            {dayText(c.date, { weekday: 'short', day: 'numeric', month: 'long' })}
          </Text>
          <Ionicons name="chevron-down" size={18} color="#fff" />
        </LinearGradient>
      </Pressable>
    );
  return (
    <LinearGradient
      colors={skyOf(c.part, prefs.look.theme)}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
      testID="calendy-clock"
    >
      <Animated.View style={[styles.orb, orb]} aria-hidden>
        <LinearGradient
          colors={night ? ['#FFFFFF', '#82CBA7'] : ['#FFFBEB', '#FBBF24']}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <View style={styles.tools}>
        <Pressable
          onPress={() => setStyling(!styling)}
          accessibilityRole="button"
          accessibilityLabel="Clock style"
          accessibilityState={{ expanded: styling }}
          hitSlop={6}
          style={styles.tool}
          testID="clock-style"
        >
          <Ionicons name="color-palette-outline" size={16} color="#fff" />
        </Pressable>
        <Pressable
          onPress={() => onSmall(true)}
          accessibilityRole="button"
          accessibilityLabel="Make the clock small"
          hitSlop={6}
          style={styles.tool}
        >
          <Ionicons name="chevron-up" size={16} color="#fff" />
        </Pressable>
      </View>
      {styling ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {CLOCK_STYLES.map((s) => (
            <Pressable
              key={s.id}
              onPress={() => onStyle(s.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: prefs.clock.style === s.id }}
              testID={`clock-style-${s.id}`}
              style={[styles.city, prefs.clock.style === s.id && { backgroundColor: '#fff' }]}
            >
              <Text
                variant="label"
                style={{ color: prefs.clock.style === s.id ? '#0F1D17' : '#fff' }}
              >
                {s.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <View
        style={styles.row}
        accessible
        accessibilityLabel={`${c.hour}:${c.minute} ${c.period ?? ''}, ${dayText(c.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${timeZoneName(zone)}`}
      >
        <ClockFace clock={c} look={prefs.clock.style} />
        <View style={{ flexShrink: 1, minWidth: 130 }}>
          <Text variant="title" style={WHITE}>
            {dayText(c.date, { weekday: 'long' })}
          </Text>
          <Text variant="bodyStrong" style={WHITE}>
            {dayText(c.date, { day: 'numeric', month: 'long', year: 'numeric' })}
          </Text>
          <Text variant="meta" style={{ color: 'rgba(255,255,255,0.9)' }}>
            {timeZoneName(zone)} · {timeZoneOffset(zone, now)}
            {isSummerTime(now, zone) ? ' · Summer time' : ''}
          </Text>
        </View>
      </View>
      {next || specials.length ? (
        <View style={styles.next}>
          {next ? (
            <>
              <Pressable
                onPress={() => onOpen(next)}
                accessibilityRole="button"
                testID="clock-next"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
              >
                <Text style={{ fontSize: 18 }}>{next.emoji}</Text>
                <View style={{ flex: 1 }}>
                  <Text variant="overline" style={{ color: 'rgba(255,255,255,0.85)', fontSize: 9 }}>
                    {on ? 'Happening now' : 'Next'}
                  </Text>
                  <Text variant="bodyStrong" style={WHITE} numberOfLines={1}>
                    {next.title}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text variant="bodyStrong" style={{ color: GOLD, fontVariant: ['tabular-nums'] }}>
                    {untilText(on ? next.end : next.start, now)}
                  </Text>
                  <Text variant="meta" style={WHITE}>
                    {on ? `until ${timeText(next.end)}` : timeText(next.start)}
                  </Text>
                </View>
              </Pressable>
            </>
          ) : null}
          {specials.slice(0, next ? 1 : 3).map((i) => (
            <Pressable key={i.key} onPress={() => onOpen(i)} accessibilityRole="button">
              <Text variant="label" style={WHITE} numberOfLines={1}>
                {i.emoji} Today: {i.title}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {prefs.cities.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {prefs.cities.slice(0, 5).map((x, i) => {
            const t = zoneClock(now, x.zone, hours);
            return (
              <Pressable
                key={`${x.zone}${i}`}
                onPress={onCities}
                accessibilityRole="button"
                accessibilityLabel={`${x.name} ${t.hour}:${t.minute} ${t.period ?? ''}. Open the world clock`}
                style={styles.city}
              >
                <Text variant="label" style={WHITE}>
                  {t.part === 'night' || t.part === 'evening' ? '🌙' : '☀️'} {x.name} {t.hour}:
                  {t.minute} {t.period}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space.lg, overflow: 'hidden', gap: space.md },
  small: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 18, rowGap: 8 },
  orb: {
    position: 'absolute',
    right: 22,
    top: 58,
    width: 46,
    height: 46,
    borderRadius: 23,
    overflow: 'hidden',
    opacity: 0.85,
  },
  tools: { position: 'absolute', right: 12, top: 12, flexDirection: 'row', gap: 6, zIndex: 2 },
  tool: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  period: {
    borderRadius: 6,
    paddingHorizontal: 6,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
  },
  next: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.3)',
    backgroundColor: 'rgba(0,0,0,0.22)',
    padding: space.md,
    gap: space.sm,
  },
  city: {
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: 'rgba(0,0,0,0.24)',
  },
  left: {
    minWidth: 44,
    alignItems: 'center',
    borderRadius: 10,
    paddingVertical: 4,
    paddingHorizontal: 6,
    backgroundColor: 'rgba(0,0,0,0.26)',
  },
  flip: {
    width: 62,
    height: 74,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0F1D17',
  },
  flipText: { color: '#fff', fontWeight: weights.bold, fontSize: 40, lineHeight: 48 },
  flipLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 36.5,
    height: 1.5,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  glass: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: 'center',
  },
  line: {
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
    marginVertical: 5,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  lineFill: { height: 3, borderRadius: 2, backgroundColor: GOLD },
});
