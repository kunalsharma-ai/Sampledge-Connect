import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';

const COLORS = ['#12825C', '#F5B83D', '#8FE0B6', '#0EA5A0', '#F97316', '#EC4899', '#6366F1'];

function Bit({
  x,
  y,
  r,
  color,
  round,
  delay,
}: {
  x: number;
  y: number;
  r: number;
  color: string;
  round: boolean;
  delay: number;
}) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(delay, withTiming(1, { duration: 1300, easing: Easing.out(Easing.cubic) }));
  }, [delay, t]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value < 0.7 ? 1 : (1 - t.value) / 0.3,
    transform: [
      { translateX: x * t.value },
      { translateY: y * t.value + 60 * t.value * t.value },
      { rotate: `${r * t.value}deg` },
      { scale: 0.4 + 0.6 * Math.min(1, t.value * 3) },
    ],
  }));
  return (
    <Animated.View
      style={[
        round
          ? { width: 8, height: 8, borderRadius: 4 }
          : { width: 6, height: 10, borderRadius: 2 },
        { position: 'absolute', backgroundColor: color },
        style,
      ]}
    />
  );
}

/** A one-off burst of brand-coloured confetti from the top centre; nothing under reduced motion. */
export function Confetti({ count = 24, top = 70 }: { count?: number; top?: number }) {
  const { reducedMotion } = useTheme();
  const [bits] = useState(() =>
    Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const d = 70 + Math.random() * 90;
      return {
        x: Math.cos(a) * d,
        y: Math.sin(a) * d * 0.7 - 30,
        r: Math.random() * 360,
        color: COLORS[i % COLORS.length]!,
        round: i % 3 === 0,
        delay: 350 + Math.random() * 150,
      };
    }),
  );
  if (reducedMotion) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center' }]}>
      <View style={{ position: 'absolute', top }}>
        {bits.map((b, i) => (
          <Bit key={i} {...b} />
        ))}
      </View>
    </View>
  );
}
