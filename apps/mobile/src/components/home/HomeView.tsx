import { HOME_VIEW, homeSky, type MoodThemeId } from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { alpha } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * The view behind the Home greeting, the same as on the web (docs/home.md → The view): the sky of
 * this hour, the sun or the moon, clouds or stars, hills in the colours of your mood and a few
 * houses. Stands still with reduced motion.
 */
export function HomeView({ now, mood }: { now: Date; mood: MoodThemeId }) {
  const v = homeSky(now, mood);
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}
      testID="home-view"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <LinearGradient colors={v.sky} locations={[0, 0.5, 0.92]} style={StyleSheet.absoluteFill} />
      {v.stars > 0.1 ? (
        <Loop
          ms={2600}
          style={StyleSheet.absoluteFill}
          from={{ o: v.stars }}
          to={{ o: v.stars * 0.4 }}
        >
          {HOME_VIEW.stars.map(([x, y, r], i) => (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: `${x}%`,
                top: `${y}%`,
                width: r,
                height: r,
                borderRadius: r,
                backgroundColor: '#FFF6D6',
              }}
            />
          ))}
        </Loop>
      ) : null}
      <Loop ms={5000} style={styles.light} from={{ s: 1 }} to={{ s: 1.08 }}>
        <Svg width={150} height={150} viewBox="0 0 150 150">
          <Circle cx="75" cy="75" r="74" fill={alpha(v.light.color, 0.12)} />
          <Circle cx="75" cy="75" r="52" fill={alpha(v.light.color, 0.22)} />
          <Circle cx="75" cy="75" r={v.light.kind === 'sun' ? 32 : 24} fill={v.light.color} />
          {v.light.kind === 'moon' ? (
            <>
              <Circle cx="67" cy="69" r="5" fill="rgba(0,60,40,0.16)" />
              <Circle cx="83" cy="81" r="7" fill="rgba(0,60,40,0.13)" />
            </>
          ) : null}
        </Svg>
      </Loop>
      <Loop ms={38000} style={styles.cloud} from={{ x: 0 }} to={{ x: 150 }}>
        <Svg width={78} height={29} viewBox="0 0 120 44" opacity={0.45 * (1 - v.stars * 0.75)}>
          <Path d={HOME_VIEW.cloud} fill="#FFFFFF" />
        </Svg>
      </Loop>
      <Svg
        viewBox="0 0 1200 200"
        preserveAspectRatio="xMidYMax slice"
        width="100%"
        height={172}
        style={styles.hills}
      >
        <Path d={HOME_VIEW.hills[0]} fill={v.hills[0]} />
        <Path d={HOME_VIEW.hills[1]} fill={v.hills[1]} />
        {HOME_VIEW.houses.map(([x, y, s, wall, roof], i) => (
          <G key={i} transform={`translate(${x} ${y}) scale(${s})`}>
            <Rect x="-13" y="-18" width="26" height="20" rx="2" fill={wall} />
            <Path d="M-17-17 0-32 17-17Z" fill={roof} />
            <Rect
              x="-8"
              y="-12"
              width="6"
              height="7"
              rx="1"
              fill={v.windows ? '#FFD76A' : '#0B5A40'}
            />
            <Rect
              x="2"
              y="-12"
              width="6"
              height="7"
              rx="1"
              fill={v.windows ? '#FFD76A' : '#0B5A40'}
            />
          </G>
        ))}
        {HOME_VIEW.trees.map(([x, y, s], i) => (
          <G key={i} transform={`translate(${x} ${y}) scale(${s})`}>
            <Path d="M-2 0h4v-12h-4Z" fill="#5A3518" />
            <Ellipse cx="0" cy="-22" rx="11" ry="14" fill={v.hills[2]} />
          </G>
        ))}
        <Path d={HOME_VIEW.hills[2]} fill={v.hills[2]} />
      </Svg>
    </View>
  );
}

interface At {
  o?: number;
  x?: number;
  y?: number;
  s?: number;
}

/** Moves its children between two places for ever, or keeps the first with reduced motion. */
export function Loop({
  ms,
  from,
  to,
  style,
  children,
}: {
  ms: number;
  from: At;
  to: At;
  style?: ViewStyle;
  children: ReactNode;
}) {
  const { reducedMotion } = useTheme();
  const k = useSharedValue(0);
  useEffect(() => {
    k.value = 0;
    if (!reducedMotion)
      k.value = withRepeat(
        withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    return () => cancelAnimation(k);
  }, [reducedMotion, ms, k]);
  const moving = useAnimatedStyle(() => {
    const at = (a = 0, b = a) => a + (b - a) * k.value;
    return {
      opacity: at(from.o ?? 1, to.o ?? 1),
      transform: [
        { translateX: at(from.x, to.x) },
        { translateY: at(from.y, to.y) },
        { scale: at(from.s ?? 1, to.s ?? 1) },
      ],
    };
  });
  return <Animated.View style={[style, moving]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  light: { position: 'absolute', right: -8, bottom: 58, width: 150, height: 150 },
  cloud: { position: 'absolute', left: 24, bottom: 138 },
  hills: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
