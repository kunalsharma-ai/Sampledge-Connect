import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

/** The green to orange of the large cards (docs/section-looks.md → Large cards). */
export const HERO_COLORS = ['#06583D', '#0B7A54', '#B45309'] as const;
const WAVE = 360;
/** Three waves side by side, so the card stays covered while they drift by one. */
const wave = (h: number) =>
  [0, 1, 2, 3]
    .map((i) => {
      const x = i * WAVE;
      return `${i ? 'L' : 'M'}${x} ${h / 2}C${x + 60} 0 ${x + 120} 0 ${x + 180} ${h / 2}S${x + 300} ${h} ${x + 360} ${h / 2}`;
    })
    .join('') + `V${h}H0Z`;
const RAYS = Array.from({ length: 12 }, (_, i) => {
  const at = (deg: number) =>
    `${150 + 150 * Math.cos((deg * Math.PI) / 180)} ${150 + 150 * Math.sin((deg * Math.PI) / 180)}`;
  return `M150 150L${at(i * 30)}L${at(i * 30 + 11)}Z`;
}).join('');

/** 0 to 1 for ever at one speed; stays at 0 with reduced motion. */
function useTurn(ms: number) {
  const { reducedMotion } = useTheme();
  const k = useSharedValue(0);
  useEffect(() => {
    k.value = 0;
    if (!reducedMotion)
      k.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(k);
  }, [reducedMotion, ms, k]);
  return k;
}

/** What moves behind the words: slow rays of light and two waves along the bottom edge. */
export function HeroLife() {
  const a = useTurn(24000);
  const b = useTurn(16000);
  const r = useTurn(80000);
  const back = useAnimatedStyle(() => ({ transform: [{ translateX: -WAVE * a.value }] }));
  const front = useAnimatedStyle(() => ({ transform: [{ translateX: WAVE * (b.value - 1) }] }));
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${360 * r.value}deg` }] }));
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={styles.life}
    >
      <Animated.View style={[styles.rays, turn]}>
        <Svg width={300} height={300}>
          <Path d={RAYS} fill="#FFCB45" opacity={0.12} />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.wave, back]}>
        <Svg width={WAVE * 4} height={36}>
          <Path d={wave(36)} fill="#FFCB45" opacity={0.16} />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.wave, front]}>
        <Svg width={WAVE * 4} height={26}>
          <Path d={wave(26)} fill="#FFFFFF" opacity={0.12} />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** A page's large card on the phone: full colour, white words, moving light and waves. */
export function HeroCard({
  colors = HERO_COLORS,
  style,
  children,
}: {
  colors?: readonly [string, string, ...string[]];
  style?: ViewStyle;
  children: ReactNode;
}) {
  return (
    <LinearGradient
      colors={colors as [string, string, ...string[]]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.card, style]}
    >
      <HeroLife />
      {children}
    </LinearGradient>
  );
}

/** Numbers at the top of a page, in one large card. */
export function HeroStats({ stats }: { stats: { label: string; value: ReactNode }[] }) {
  return (
    <HeroCard style={styles.stats}>
      {stats.map((s) => (
        <View key={s.label} style={styles.stat} accessible>
          <Text variant="heading" style={styles.value} adjustsFontSizeToFit numberOfLines={1}>
            {s.value}
          </Text>
          <Text variant="meta" style={styles.label} numberOfLines={2}>
            {s.label}
          </Text>
        </View>
      ))}
    </HeroCard>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, overflow: 'hidden' },
  life: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  rays: { position: 'absolute', left: -110, top: -100, width: 300, height: 300 },
  wave: { position: 'absolute', left: 0, bottom: -1 },
  stats: { flexDirection: 'row', gap: 8, padding: 10 },
  stat: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(0,20,12,0.26)',
  },
  value: { color: '#FFFFFF' },
  label: { color: 'rgba(255,255,255,0.92)', textAlign: 'center' },
});
