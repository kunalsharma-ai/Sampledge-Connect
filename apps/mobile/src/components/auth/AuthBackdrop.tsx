import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeProvider';

const ORBS = [
  { color: '#3B82F6', x: -0.35, y: -0.15, s: 1.0, d: 14000 },
  { color: '#7C3AED', x: 0.45, y: 0.55, s: 1.05, d: 18000 },
  { color: '#EC4899', x: 0.55, y: -0.1, s: 0.6, d: 16000 },
  { color: '#F59E0B', x: -0.2, y: 0.75, s: 0.55, d: 20000 },
];

function Orb({ color, x, y, s, d }: (typeof ORBS)[number]) {
  const { width } = useWindowDimensions();
  const { theme, reducedMotion } = useTheme();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    t.value = withRepeat(
      withTiming(1, { duration: d, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    return () => cancelAnimation(t);
  }, [d, reducedMotion, t]);
  const size = width * 1.1 * s;
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: t.value * width * 0.12 },
      { translateY: -t.value * width * 0.1 },
      { scale: 1 + t.value * 0.12 },
    ],
  }));
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          width: size,
          height: size,
          left: x * width,
          top: y * width * 1.8,
        },
        style,
      ]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={`o${color}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={theme.dark ? 0.55 : 0.42} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#o${color})`} />
      </Svg>
    </Animated.View>
  );
}

/** Slowly drifting colour orbs behind the sign-in screens. */
export function AuthBackdrop() {
  const { theme } = useTheme();
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { overflow: 'hidden', backgroundColor: theme.colors.background },
      ]}
    >
      {ORBS.map((o) => (
        <Orb key={o.color} {...o} />
      ))}
    </View>
  );
}
