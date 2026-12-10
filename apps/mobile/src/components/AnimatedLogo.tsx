import { BRAND, LOGO_GEOMETRY, logoVariant } from '@sampledge/design-tokens';
import { useEffect, useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';

/**
 * The official SampConnect logo (green speech bubble, white S, gold dot), drawn from the
 * shared shapes in @sampledge/design-tokens so the phone, web and app icons match.
 */
const GEO = LOGO_GEOMETRY;
const AnimatedPath = Animated.createAnimatedComponent(Path);
// The S stroke is about 100 units long on the 120 grid, so dash values read as percentages.

/** Where a point on the 120 grid lands inside the tile (the mark sits at 75% scale). */
const inTile = (v: number) => (15 + v * 0.75) / 120;

function Tile({ size, variant, id }: { size: number; variant: string; id: string }) {
  const v = logoVariant(variant);
  return (
    <Svg width={size} height={size} viewBox={GEO.viewBox}>
      <Defs>
        <LinearGradient id={`t${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={v.tile[0]} />
          <Stop offset="1" stopColor={v.tile[1]} />
        </LinearGradient>
      </Defs>
      <Rect
        width="120"
        height="120"
        rx="34"
        fill={`url(#t${id})`}
        stroke="rgba(6,40,29,0.12)"
        strokeWidth={1.5}
      />
    </Svg>
  );
}

/** Static logo; `tile` false draws the bubble alone. */
export function LogoMark({
  size = 40,
  variant = 'classic',
  tile = true,
}: {
  size?: number;
  variant?: string;
  tile?: boolean;
}) {
  const id = useId().replace(/:/g, '');
  const v = logoVariant(variant);
  return (
    <Svg width={size} height={size} viewBox={GEO.viewBox}>
      <Defs>
        <LinearGradient id={`t${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={v.tile[0]} />
          <Stop offset="1" stopColor={v.tile[1]} />
        </LinearGradient>
        <LinearGradient id={`b${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={v.bubble[0]} />
          <Stop offset="1" stopColor={v.bubble[1]} />
        </LinearGradient>
      </Defs>
      {tile ? (
        <Rect
          width="120"
          height="120"
          rx="34"
          fill={`url(#t${id})`}
          stroke="rgba(6,40,29,0.12)"
          strokeWidth={1.5}
        />
      ) : null}
      <G transform={tile ? 'translate(15 15) scale(0.75)' : undefined}>
        <Path d={GEO.bubble} fill={`url(#b${id})`} />
        <Path d={GEO.s} fill="none" stroke={v.s} strokeWidth={GEO.sWidth} strokeLinecap="round" />
        <Circle
          cx={GEO.dot.cx}
          cy={GEO.dot.cy}
          r={GEO.dot.r}
          fill={v.dot}
          stroke={v.dotRing}
          strokeWidth={GEO.dot.ring}
        />
      </G>
    </Svg>
  );
}

/**
 * Animated logo, same choreography as the web:
 * - intro: the tile pops in, the bubble grows from its tail, the S writes itself and the gold
 *   dot drops in with a bounce, then ripples.
 * - loading: a light runs along the S, the bubble breathes, the dot ripples.
 * - celebrate: intro, then a gentle hop (welcome greeting).
 * UI-thread animations only; holds still when reduced motion is on.
 */
export function AnimatedLogo({
  size = 64,
  mode = 'loading',
  variant = 'classic',
  style,
}: {
  size?: number;
  mode?: 'intro' | 'loading' | 'celebrate';
  variant?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { reducedMotion } = useTheme();
  const id = useId().replace(/:/g, '');
  const v = logoVariant(variant);
  const entering = mode !== 'loading' && !reducedMotion;
  const tile = useSharedValue(entering ? 0 : 1);
  const bubble = useSharedValue(entering ? 0 : 1);
  const draw = useSharedValue(entering ? 0 : 1);
  const dot = useSharedValue(entering ? 0 : 1);
  const breathe = useSharedValue(0);
  const run = useSharedValue(0);
  const ripple = useSharedValue(0);
  const halo = useSharedValue(0);
  const hop = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) return;
    if (mode !== 'loading') {
      tile.value = withSpring(1, { damping: 10, stiffness: 170 });
      bubble.value = withDelay(150, withSpring(1, { damping: 10, stiffness: 160 }));
      draw.value = withDelay(
        450,
        withTiming(1, { duration: 700, easing: Easing.inOut(Easing.cubic) }),
      );
      dot.value = withDelay(950, withSpring(1, { damping: 8, stiffness: 180 }));
      if (mode === 'celebrate')
        hop.value = withDelay(
          1600,
          withRepeat(
            withSequence(
              withTiming(1, { duration: 480, easing: Easing.out(Easing.quad) }),
              withTiming(0, { duration: 1100, easing: Easing.bounce }),
            ),
            -1,
          ),
        );
    } else {
      breathe.value = withRepeat(
        withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.quad) }),
        -1,
        true,
      );
      run.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.linear }), -1);
    }
    ripple.value = withDelay(
      mode === 'loading' ? 0 : 1400,
      withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1),
    );
    halo.value = withRepeat(withTiming(1, { duration: 2400 }), -1, true);
    return () => {
      for (const s of [tile, bubble, draw, dot, breathe, run, ripple, halo, hop])
        cancelAnimation(s);
    };
  }, [mode, reducedMotion, tile, bubble, draw, dot, breathe, run, ripple, halo, hop]);

  const tileStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, tile.value * 1.5),
    transform: [
      { translateY: -hop.value * size * 0.06 },
      { scale: 0.6 + tile.value * 0.4 },
      { rotate: `${(1 - tile.value) * -10 - hop.value * 3}deg` },
    ],
  }));
  const bubbleStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, bubble.value * 1.4),
    transform: [{ scale: (0.2 + bubble.value * 0.8) * (1 - breathe.value * 0.06) }],
  }));
  const sProps = useAnimatedProps(() =>
    mode === 'loading' && !reducedMotion
      ? { strokeDasharray: [34, 66], strokeDashoffset: -run.value * 100 }
      : { strokeDasharray: [100, 100], strokeDashoffset: 100 - draw.value * 100 },
  );
  const dotStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, dot.value * 2),
    transform: [
      { translateY: (1 - dot.value) * -size * 0.33 },
      { scale: 0.4 + dot.value * 0.6 + Math.sin(halo.value * Math.PI) * 0.12 },
    ],
  }));
  const rippleStyle = useAnimatedStyle(() => ({
    opacity: 0.8 * (1 - ripple.value),
    transform: [{ scale: 1 + ripple.value * 1.8 }],
  }));
  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.18 + halo.value * 0.2,
    transform: [{ scale: 1.2 + halo.value * 0.1 }],
  }));

  const dotSize = ((GEO.dot.r * 2 + GEO.dot.ring) * 0.75 * size) / 120;
  const dotLeft = inTile(GEO.dot.cx) * size - dotSize / 2;
  const dotTop = inTile(GEO.dot.cy) * size - dotSize / 2;
  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: size / 2, backgroundColor: BRAND.mint },
          haloStyle,
        ]}
      />
      <Animated.View style={[StyleSheet.absoluteFill, tileStyle]}>
        <Tile size={size} variant={variant} id={id} />
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { transformOrigin: `${inTile(18) * 100}% ${inTile(100) * 100}%` },
            bubbleStyle,
          ]}
        >
          <Svg width={size} height={size} viewBox={GEO.viewBox}>
            <Defs>
              <LinearGradient id={`b${id}`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={v.bubble[0]} />
                <Stop offset="1" stopColor={v.bubble[1]} />
              </LinearGradient>
            </Defs>
            <G transform="translate(15 15) scale(0.75)">
              <Path d={GEO.bubble} fill={`url(#b${id})`} />
              <AnimatedPath
                d={GEO.s}
                fill="none"
                stroke={v.s}
                strokeWidth={GEO.sWidth}
                strokeLinecap="round"
                animatedProps={reducedMotion ? undefined : sProps}
              />
            </G>
          </Svg>
        </Animated.View>
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: dotLeft,
              top: dotTop,
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize,
              borderWidth: 2,
              borderColor: v.dot,
            },
            rippleStyle,
          ]}
        />
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: dotLeft,
              top: dotTop,
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize,
              backgroundColor: v.dot,
              borderWidth: (GEO.dot.ring * 0.75 * size) / 120,
              borderColor: v.dotRing,
            },
            dotStyle,
          ]}
        />
      </Animated.View>
    </View>
  );
}
