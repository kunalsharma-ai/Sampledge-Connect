import { BRAND_GRADIENTS } from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { AnimatedLogo } from '../components/AnimatedLogo';
import { useWelcome } from '../lib/welcome';
import { Text } from '../components/Text';
import { fonts, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';

/** Shown once per app start, so returning from the background is instant. */
let shownThisLaunch = false;

/**
 * Animated launch screen that takes over from the native splash: the SampConnect mark pops
 * in on royal blue, the name rises under it, then the whole layer lifts away to reveal the
 * app (under a second). Skipped with reduced motion, and when the welcome animation plays: it
 * starts with the logo itself (docs/occasion-themes.md → Welcome animation).
 */
export function BootSplash() {
  const { reducedMotion } = useTheme();
  const [done, setDone] = useState(shownThisLaunch || reducedMotion);
  const welcome = !!useWelcome();
  useEffect(() => {
    if (!welcome) return;
    shownThisLaunch = true;
    setDone(true);
  }, [welcome]);
  const out = useSharedValue(0);
  useEffect(() => {
    if (done) return;
    shownThisLaunch = true;
    out.value = withDelay(
      650,
      withTiming(1, { duration: 250, easing: Easing.in(Easing.cubic) }, (fin) => {
        if (fin) runOnJS(setDone)(true);
      }),
    );
  }, [done, out]);
  const layer = useAnimatedStyle(() => ({
    opacity: 1 - out.value,
    transform: [{ scale: 1 + out.value * 0.08 }],
  }));
  if (done || welcome) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, layer]} pointerEvents="none">
      <LinearGradient
        colors={BRAND_GRADIENTS.aurora as unknown as [string, string, string]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={styles.fill}
      >
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Circle cx="85%" cy="12%" r="120" fill="rgba(255,255,255,0.07)" />
          <Circle cx="8%" cy="88%" r="150" fill="rgba(255,255,255,0.05)" />
        </Svg>
        <AnimatedLogo size={96} mode="intro" />
        <Animated.View
          entering={FadeInDown.delay(250).springify().damping(16)}
          style={{ alignItems: 'center' }}
        >
          <Text style={styles.word}>SampConnect</Text>
          <Text style={styles.tag}>Connect. Share. Work together.</Text>
        </Animated.View>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  word: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, color: '#fff', letterSpacing: -1 },
  tag: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 4,
  },
});
