import { Ionicons } from '@expo/vector-icons';
import { useT } from '@sampledge/i18n/react';
import { LinearGradient as ExpoGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text as RNText, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop, SvgXml } from 'react-native-svg';
import { chatPaperXml } from '../../lib/chatPaper';
import { useTheme } from '../../theme/ThemeProvider';

export type AuthIdentity = 'organization' | 'personal';

/** Colours each sign-in identity uses for its buttons, tabs and accents. */
export const IDENTITY_COLORS: Record<
  AuthIdentity,
  { button: [string, string, string]; tab: [string, string] }
> = {
  organization: { button: ['#07553A', '#0B7A54', '#0B7A54'], tab: ['#07553A', '#0B7A54'] },
  personal: { button: ['#A83C06', '#B04A08', '#C4500F'], tab: ['#A83C06', '#C4500F'] },
};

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

/** Chat wallpaper over the sky colours of each identity: green for work, gold and orange for people. */
const SCENES = {
  organization: {
    light: ['#F0FAF4', '#E4F4EC', '#D6EEDF'],
    dark: ['#06201A', '#0A2C22', '#06281D'],
    orbs: ['#12825C', '#FFCB45', '#22B07D'],
  },
  personal: {
    light: ['#FFF8E6', '#FFF1DC', '#E9F7EE'],
    dark: ['#1F1608', '#14200F', '#06281D'],
    orbs: ['#FFAB45', '#FFCB45', '#22B07D'],
  },
} as const;

function Scene({ identity, dark }: { identity: AuthIdentity; dark: boolean }) {
  const look = SCENES[identity];
  const k = dark ? 0.35 : 0.3;
  return (
    <>
      <ExpoGradient colors={dark ? look.dark : look.light} style={StyleSheet.absoluteFill} />
      <Orb color={look.orbs[0]} x={-0.4} y={-0.2} s={1} d={15000} strength={k} />
      <Orb color={look.orbs[1]} x={0.5} y={0.1} s={0.7} d={17000} strength={k} />
      <Orb color={look.orbs[2]} x={0.3} y={0.75} s={0.9} d={19000} strength={k * 0.8} />
      <View style={[StyleSheet.absoluteFill, { opacity: dark ? 0.08 : 0.11 }]}>
        <SvgXml
          xml={chatPaperXml(dark ? '#A9F0CD' : identity === 'personal' ? '#B04A08' : '#0B7A54')}
          width="100%"
          height="100%"
        />
      </View>
    </>
  );
}

/** Animated full-screen scene behind the sign-in screens, one per identity. */
export function AuthBackdrop({ identity = 'organization' }: { identity?: AuthIdentity }) {
  const { theme } = useTheme();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Scene identity={identity} dark={theme.dark} />
    </View>
  );
}

/* ------------------------------------------------------ identity banner */

const RINGS = [
  { initials: 'LK', ring: ['#C4400F', '#FFB020'] },
  { initials: 'JT', ring: ['#B04A08', '#FACC15'] },
  { initials: 'AP', ring: ['#0B7A54', '#22B07D'] },
  { initials: 'RM', ring: ['#A16207', '#22C55E'] },
  { initials: 'BC', ring: ['#0F766E', '#FDC943'] },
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
        <RNText style={[styles.bannerText, { color: theme.dark ? '#FED79F' : '#A83C06' }]}>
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
          backgroundColor: theme.dark ? 'rgba(6,40,29,0.7)' : 'rgba(255,255,255,0.7)',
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
