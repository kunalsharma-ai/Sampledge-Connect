import { Ionicons } from '@expo/vector-icons';
import { useT } from '@sampledge/i18n/react';
import { LinearGradient as ExpoGradient } from 'expo-linear-gradient';
import { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, Text as RNText, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { useTheme } from '../../theme/ThemeProvider';

export type AuthIdentity = 'organization' | 'personal';

/** Colours each sign-in identity uses for its buttons, tabs and accents. */
export const IDENTITY_COLORS: Record<
  AuthIdentity,
  { button: [string, string, string]; tab: [string, string] }
> = {
  organization: { button: ['#0B2236', '#0F6B4F', '#12825C'], tab: ['#0B2236', '#0F6B4F'] },
  personal: { button: ['#EC4899', '#F97316', '#FACC15'], tab: ['#EC4899', '#F97316'] },
};

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/* ---------------------------------------------------------------- shared */

function useLoop(duration: number, delay = 0) {
  const { reducedMotion } = useTheme();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    t.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    return () => cancelAnimation(t);
  }, [duration, delay, reducedMotion, t]);
  return t;
}

function Orb({
  color,
  x,
  y,
  s,
  d,
  strength,
}: {
  color: string;
  x: number;
  y: number;
  s: number;
  d: number;
  strength: number;
}) {
  const { width } = useWindowDimensions();
  const t = useLoop(d);
  const size = width * 1.1 * s;
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: t.value * width * 0.12 },
      { translateY: -t.value * width * 0.1 },
      { scale: 1 + t.value * 0.12 },
    ],
  }));
  const id = `o${color.slice(1)}${Math.round(x * 100)}`;
  return (
    <Animated.View
      style={[
        { position: 'absolute', width: size, height: size, left: x * width, top: y * width * 1.8 },
        style,
      ]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={strength} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

/* ---------------------------------------------------------- organization */

// Node positions as fractions of the screen; links join them into a network.
const NODES: [number, number][] = [
  [0.08, 0.06],
  [0.34, 0.12],
  [0.7, 0.05],
  [0.92, 0.18],
  [0.18, 0.28],
  [0.55, 0.25],
  [0.85, 0.4],
  [0.06, 0.52],
  [0.4, 0.46],
  [0.66, 0.6],
  [0.94, 0.68],
  [0.2, 0.74],
  [0.5, 0.82],
  [0.8, 0.9],
  [0.1, 0.94],
];
const LINKS: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [0, 4],
  [1, 5],
  [2, 5],
  [3, 6],
  [4, 5],
  [4, 7],
  [5, 8],
  [5, 6],
  [6, 9],
  [7, 8],
  [8, 9],
  [9, 10],
  [7, 11],
  [8, 12],
  [11, 12],
  [12, 13],
  [10, 13],
  [11, 14],
];
const GOLD = new Set([2, 5, 9, 12]);

function PulseNode({
  cx,
  cy,
  gold,
  delay,
  dark,
}: {
  cx: number;
  cy: number;
  gold: boolean;
  delay: number;
  dark: boolean;
}) {
  const t = useLoop(2400, delay);
  const halo = useAnimatedProps(() => ({ r: 6 + t.value * 9, opacity: 0.45 - t.value * 0.35 }));
  const color = gold ? '#F5B83D' : dark ? '#34D399' : '#0F6B4F';
  return (
    <>
      <AnimatedCircle cx={cx} cy={cy} fill={color} animatedProps={halo} />
      <Circle cx={cx} cy={cy} r={gold ? 4 : 3} fill={color} />
    </>
  );
}

/** A packet of data travelling along one link. */
function Packet({
  a,
  b,
  w,
  h,
  delay,
  dark,
}: {
  a: number;
  b: number;
  w: number;
  h: number;
  delay: number;
  dark: boolean;
}) {
  const { reducedMotion } = useTheme();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    t.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 3200, easing: Easing.inOut(Easing.quad) }), -1, false),
    );
    return () => cancelAnimation(t);
  }, [delay, reducedMotion, t]);
  const [ax, ay] = NODES[a];
  const [bx, by] = NODES[b];
  const props = useAnimatedProps(() => ({
    cx: (ax + (bx - ax) * t.value) * w,
    cy: (ay + (by - ay) * t.value) * h,
    opacity: t.value < 0.05 || t.value > 0.95 ? 0 : 1,
  }));
  if (reducedMotion) return null;
  return <AnimatedCircle r={2.5} fill={dark ? '#A7F3D0' : '#12825C'} animatedProps={props} />;
}

function OrgScene({ dark }: { dark: boolean }) {
  const { width: w, height: h } = useWindowDimensions();
  const drift = useLoop(16000);
  const floor = useAnimatedStyle(() => ({ transform: [{ translateY: drift.value * 24 }] }));
  const line = dark ? 'rgba(52,211,153,0.28)' : 'rgba(15,107,79,0.22)';
  return (
    <>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="orgbg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={dark ? '#071A2B' : '#F1F6F4'} />
            <Stop offset="0.6" stopColor={dark ? '#0A2A2A' : '#E6F0EC'} />
            <Stop offset="1" stopColor={dark ? '#06281D' : '#DCEBE4'} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={w} height={h} fill="url(#orgbg)" />
      </Svg>
      <Orb color="#12825C" x={-0.4} y={-0.2} s={1} d={15000} strength={dark ? 0.4 : 0.25} />
      <Orb color="#F5B83D" x={0.5} y={0.62} s={0.6} d={19000} strength={dark ? 0.22 : 0.2} />
      {/* Perspective grid floor */}
      <Animated.View style={[styles.floor, { top: h * 0.62 }, floor]}>
        <Svg width={w * 2} height={h * 0.6}>
          {Array.from({ length: 13 }, (_, i) => (
            <Line
              key={`v${i}`}
              x1={(w * 2 * i) / 12}
              y1={0}
              x2={w + ((w * 2 * i) / 12 - w) * 2.2}
              y2={h * 0.6}
              stroke={line}
              strokeWidth={1}
            />
          ))}
          {Array.from({ length: 8 }, (_, i) => {
            const y = (h * 0.6 * (i * i)) / 49;
            return (
              <Line key={`h${i}`} x1={0} y1={y} x2={w * 2} y2={y} stroke={line} strokeWidth={1} />
            );
          })}
        </Svg>
      </Animated.View>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        {LINKS.map(([a, b]) => (
          <Line
            key={`${a}-${b}`}
            x1={NODES[a][0] * w}
            y1={NODES[a][1] * h}
            x2={NODES[b][0] * w}
            y2={NODES[b][1] * h}
            stroke={dark ? 'rgba(52,211,153,0.3)' : 'rgba(15,107,79,0.25)'}
            strokeWidth={1}
          />
        ))}
        {[
          [0, 1],
          [5, 8],
          [9, 10],
          [11, 12],
          [2, 3],
          [4, 7],
        ].map(([a, b], i) => (
          <Packet key={`p${a}`} a={a} b={b} w={w} h={h} delay={i * 520} dark={dark} />
        ))}
        {NODES.map(([x, y], i) => (
          <PulseNode
            key={i}
            cx={x * w}
            cy={y * h}
            gold={GOLD.has(i)}
            delay={(i * 330) % 2400}
            dark={dark}
          />
        ))}
      </Svg>
    </>
  );
}

/* -------------------------------------------------------------- personal */

const SPHERES = [
  { c1: '#FBCFE8', c2: '#EC4899', x: 0.78, y: 0.08, s: 54, d: 6000 },
  { c1: '#FED7AA', c2: '#F97316', x: 0.86, y: 0.36, s: 34, d: 7000 },
  { c1: '#DDD6FE', c2: '#8B5CF6', x: 0.82, y: 0.56, s: 44, d: 6500 },
  { c1: '#A5F3FC', c2: '#06B6D4', x: 0.02, y: 0.86, s: 40, d: 7600 },
  { c1: '#FEF08A', c2: '#EAB308', x: 0.55, y: 0.92, s: 26, d: 5600 },
];

function Sphere({ c1, c2, x, y, s, d }: (typeof SPHERES)[number]) {
  const { width: w, height: h } = useWindowDimensions();
  const t = useLoop(d);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -t.value * 18 }, { rotate: `${t.value * 12}deg` }],
  }));
  const id = `s${c2.slice(1)}`;
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: x * w, top: y * h, width: s, height: s, borderRadius: s / 2 },
        styles.sphereShadow,
        style,
      ]}
    >
      <Svg width={s} height={s}>
        <Defs>
          <RadialGradient id={id} cx="35%" cy="30%" r="70%">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="0.25" stopColor={c1} />
            <Stop offset="1" stopColor={c2} />
          </RadialGradient>
        </Defs>
        <Circle cx={s / 2} cy={s / 2} r={s / 2} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

const REACTIONS = ['❤️', '😂', '🎉', '🔥', '😍', '👏'];

function Rising({ emoji, i }: { emoji: string; i: number }) {
  const { width: w, height: h } = useWindowDimensions();
  const { reducedMotion } = useTheme();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    t.value = withDelay(
      i * 1300,
      withRepeat(withTiming(1, { duration: 8000, easing: Easing.linear }), -1, false),
    );
    return () => cancelAnimation(t);
  }, [i, reducedMotion, t]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value < 0.1 ? t.value * 10 : t.value > 0.8 ? (1 - t.value) * 5 : 1,
    transform: [
      { translateY: -t.value * h * 0.5 },
      { translateX: Math.sin(t.value * Math.PI * 4) * 12 },
      { scale: 0.8 + t.value * 0.4 },
    ],
  }));
  if (reducedMotion) return null;
  return (
    <Animated.View
      style={[{ position: 'absolute', left: ((i * 0.17 + 0.05) % 0.92) * w, top: h * 0.92 }, style]}
    >
      <RNText style={{ fontSize: 22 }}>{emoji}</RNText>
    </Animated.View>
  );
}

function PersonalScene({ dark }: { dark: boolean }) {
  const { width: w, height: h } = useWindowDimensions();
  const strength = dark ? 0.55 : 0.38;
  return (
    <>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="perbg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={dark ? '#1E1033' : '#FFF5FA'} />
            <Stop offset="0.55" stopColor={dark ? '#24123A' : '#FFF7ED'} />
            <Stop offset="1" stopColor={dark ? '#2A1020' : '#F5F3FF'} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={w} height={h} fill="url(#perbg)" />
      </Svg>
      <Orb color="#EC4899" x={-0.4} y={-0.15} s={1} d={13000} strength={strength} />
      <Orb color="#8B5CF6" x={0.45} y={0.1} s={0.85} d={17000} strength={strength} />
      <Orb color="#F97316" x={0.4} y={0.6} s={0.9} d={15000} strength={strength} />
      <Orb color="#06B6D4" x={-0.35} y={0.55} s={0.75} d={19000} strength={strength * 0.8} />
      {SPHERES.map((s) => (
        <Sphere key={s.c2} {...s} />
      ))}
      {REACTIONS.map((e, i) => (
        <Rising key={e} emoji={e} i={i} />
      ))}
    </>
  );
}

/** Animated full-screen scene behind the sign-in screens, one per identity. */
export function AuthBackdrop({ identity = 'organization' }: { identity?: AuthIdentity }) {
  const { theme } = useTheme();
  const scene = useMemo(
    () =>
      identity === 'personal' ? (
        <PersonalScene dark={theme.dark} />
      ) : (
        <OrgScene dark={theme.dark} />
      ),
    [identity, theme.dark],
  );
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {scene}
    </View>
  );
}

/* ------------------------------------------------------ identity banner */

const RINGS = [
  { initials: 'LK', ring: ['#EC4899', '#F97316'] },
  { initials: 'JT', ring: ['#F97316', '#FACC15'] },
  { initials: 'AP', ring: ['#8B5CF6', '#EC4899'] },
  { initials: 'RM', ring: ['#06B6D4', '#22C55E'] },
  { initials: 'BC', ring: ['#6366F1', '#06B6D4'] },
];

function StoryRing({
  initials,
  ring,
  i,
  t,
}: {
  initials: string;
  ring: string[];
  i: number;
  t: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.sin((t.value + i * 0.2) * Math.PI * 2) * 3 }],
  }));
  const id = `r${initials}`;
  return (
    <Animated.View style={[{ marginStart: i ? -8 : 0 }, style]}>
      <Svg width={40} height={40}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={ring[0]} />
            <Stop offset="1" stopColor={ring[1]} />
          </LinearGradient>
        </Defs>
        <Circle cx={20} cy={20} r={18.5} stroke={`url(#${id})`} strokeWidth={3} fill="#FFFFFF" />
      </Svg>
      <View style={StyleSheet.absoluteFill}>
        <View style={styles.ringCenter}>
          <RNText style={[styles.ringText, { color: ring[0] }]}>{initials}</RNText>
        </View>
      </View>
    </Animated.View>
  );
}

/** A small identity banner above the sign-in card: story rings or a corporate badge. */
export function IdentityBanner({ identity }: { identity: AuthIdentity }) {
  const t = useT();
  const { theme } = useTheme();
  const tick = useLoop(3000);
  if (identity === 'personal') {
    return (
      <View
        style={styles.bannerRow}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={{ flexDirection: 'row' }}>
          {RINGS.map((r, i) => (
            <StoryRing key={r.initials} {...r} i={i} t={tick} />
          ))}
        </View>
        <RNText style={[styles.bannerText, { color: theme.dark ? '#FBCFE8' : '#BE185D' }]}>
          {t('{n} new stories', { n: 5 })}
        </RNText>
      </View>
    );
  }
  return (
    <View
      style={[
        styles.badge,
        {
          borderColor: 'rgba(245,184,61,0.5)',
          backgroundColor: theme.dark ? 'rgba(11,34,54,0.7)' : 'rgba(255,255,255,0.7)',
        },
      ]}
    >
      <View style={styles.badgeDot} />
      <RNText style={[styles.badgeText, { color: theme.dark ? '#F5B83D' : '#9A6A0F' }]}>
        {t('For organizations').toLocaleUpperCase()}
      </RNText>
    </View>
  );
}

const styles = StyleSheet.create({
  floor: { position: 'absolute', left: '-50%', opacity: 0.9 },
  sphereShadow: {
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 10 },
  },
  ringCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ringText: { fontSize: 11, fontWeight: '700' },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bannerText: { fontSize: 13, fontWeight: '700' },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#34D399' },
  badgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 2.4 },
});

/** Organization / Personal account switch, filled with the selected identity's gradient. */
export function IdentityTabs({
  value,
  onChange,
}: {
  value: AuthIdentity;
  onChange: (identity: AuthIdentity) => void;
}) {
  const t = useT();
  const { theme } = useTheme();
  const tabs: { key: AuthIdentity; label: string; icon: 'business-outline' | 'person-outline' }[] =
    [
      { key: 'organization', label: t('Organization'), icon: 'business-outline' },
      { key: 'personal', label: t('Personal account'), icon: 'person-outline' },
    ];
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('Account')}
      style={[
        tabStyles.wrap,
        {
          backgroundColor: theme.dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)',
          borderColor: theme.colors.border,
        },
      ]}
    >
      {tabs.map((tab) => {
        const on = value === tab.key;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            aria-checked={on}
            style={[tabStyles.tab, on && tab.key === 'organization' && tabStyles.orgOn]}
          >
            {on ? (
              <ExpoGradient
                colors={IDENTITY_COLORS[tab.key].tab}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[StyleSheet.absoluteFill, { borderRadius: 999 }]}
              />
            ) : null}
            <Ionicons name={tab.icon} size={15} color={on ? '#fff' : theme.colors.textMuted} />
            <RNText
              numberOfLines={1}
              style={[tabStyles.label, { color: on ? '#fff' : theme.colors.text }]}
            >
              {tab.label}
            </RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

const tabStyles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 999,
    overflow: 'hidden',
  },
  orgOn: { borderWidth: 1, borderColor: 'rgba(245,184,61,0.55)' },
  label: { fontSize: 14, fontWeight: '600' },
});
