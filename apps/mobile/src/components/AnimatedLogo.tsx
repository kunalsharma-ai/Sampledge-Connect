import { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';

/** The SampConnect mark (same artwork as the web app). Swap for official assets here. */
const S_PATH =
  'M20 22a10 10 0 0 1 10-10h14v8H30a2 2 0 0 0 0 4h4a10 10 0 0 1 0 20H20v-8h14a2 2 0 0 0 0-4h-4a10 10 0 0 1-10-10z';

export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <LinearGradient id="scg" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#3B82F6" />
          <Stop offset="1" stopColor="#7C3AED" />
        </LinearGradient>
      </Defs>
      <Rect width="64" height="64" rx="16" fill="url(#scg)" />
      <Path d={S_PATH} fill="#fff" />
      <Circle cx="46" cy="46" r="6" fill="#F59E0B" />
    </Svg>
  );
}

/**
 * Animated mark: pops in (intro), then breathes with a pulsing amber dot and ripple while
 * something loads. Native-thread animations only; still when reduced motion is on.
 */
export function AnimatedLogo({
  size = 64,
  mode = 'loading',
  style,
}: {
  size?: number;
  mode?: 'intro' | 'loading';
  style?: StyleProp<ViewStyle>;
}) {
  const { reducedMotion } = useTheme();
  const scale = useSharedValue(mode === 'intro' && !reducedMotion ? 0.6 : 1);
  const rotate = useSharedValue(mode === 'intro' && !reducedMotion ? -8 : 0);
  const ripple = useSharedValue(0);
  const halo = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) return;
    if (mode === 'intro') {
      scale.value = withSpring(1, { damping: 9, stiffness: 160 });
      rotate.value = withSpring(0, { damping: 10 });
    } else {
      scale.value = withRepeat(
        withSequence(
          withTiming(0.95, { duration: 1200, easing: Easing.inOut(Easing.quad) }),
          withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
      );
    }
    ripple.value = withDelay(
      mode === 'intro' ? 600 : 0,
      withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1),
    );
    halo.value = withRepeat(withTiming(1, { duration: 2400 }), -1, true);
    return () => {
      cancelAnimation(scale);
      cancelAnimation(ripple);
      cancelAnimation(halo);
    };
  }, [mode, reducedMotion, scale, rotate, ripple, halo]);

  const tile = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }, { rotate: `${rotate.value}deg` }],
  }));
  const rippleStyle = useAnimatedStyle(() => ({
    opacity: 0.8 * (1 - ripple.value),
    transform: [{ scale: 1 + ripple.value * 1.6 }],
  }));
  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.18 + halo.value * 0.18,
    transform: [{ scale: 1 + halo.value * 0.08 }],
  }));
  const dot = (size * 12) / 64;
  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: size / 2, backgroundColor: '#6D5BF0', transform: [{ scale: 1.25 }] },
          haloStyle,
        ]}
      />
      <Animated.View style={tile}>
        <LogoMark size={size} />
      </Animated.View>
      <Animated.View
        style={[
          {
            position: 'absolute',
            width: dot,
            height: dot,
            left: (size * 40) / 64,
            top: (size * 40) / 64,
            borderRadius: dot,
            borderWidth: 2,
            borderColor: '#F59E0B',
          },
          rippleStyle,
        ]}
      />
    </View>
  );
}
