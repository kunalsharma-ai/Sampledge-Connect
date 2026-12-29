import { BRAND, LOGO_GEOMETRY, logoVariant } from '@sampledge/design-tokens';
import { useEffect, useId } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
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
import { fonts } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/**
 * The official SampConnect logo, the Connect C (an open C with a gold spark in its gap), drawn
 * from the shared shapes in @sampledge/design-tokens so the phone, web and app icons match.
 */
const GEO = LOGO_GEOMETRY;
const AnimatedPath = Animated.createAnimatedComponent(Path);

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

/** The C's gradient, inside <Defs>. */
function MarkGradient({ id, mark }: { id: string; mark: readonly [string, string] }) {
  return (
    <LinearGradient id={id} x1="0.2" y1="0" x2="0.6" y2="1">
      <Stop offset="0" stopColor={mark[0]} />
      <Stop offset="1" stopColor={mark[1]} />
    </LinearGradient>
  );
}

/** Static logo; `tile` false draws the C alone. */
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
        <MarkGradient id={`m${id}`} mark={v.mark} />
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
        <Path
          d={GEO.c}
          fill="none"
          stroke={`url(#m${id})`}
          strokeWidth={GEO.cWidth}
          strokeLinecap="round"
        />
        <Circle cx={GEO.dot.cx} cy={GEO.dot.cy} r={GEO.dot.r} fill={v.dot} />
      </G>
    </Svg>
  );
}

/**
 * Animated logo, same choreography as the web:
 * - intro: the tile pops in, the spark flies round and draws the C behind it, clicks into the
 *   gap and sends out a ring; now and then it takes another turn.
 * - loading: the spark keeps travelling round the C and clicking in.
 * - celebrate: intro, then a gentle hop (welcome greeting).
 * `tile` false draws the C alone (the wordmark uses it as its letter).
 * UI-thread animations only; holds still when reduced motion is on.
 */
export function AnimatedLogo({
  size = 64,
  mode = 'loading',
  variant = 'classic',
  tile: withTile = true,
  style,
}: {
  size?: number;
  mode?: 'intro' | 'loading' | 'celebrate';
  variant?: string;
  tile?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { reducedMotion } = useTheme();
  const id = useId().replace(/:/g, '');
  const v = logoVariant(variant);
  const entering = mode !== 'loading' && !reducedMotion;
  const tile = useSharedValue(entering ? 0 : 1);
  const draw = useSharedValue(entering ? 0 : 1);
  /** Turns of the spark round the C; whole numbers are its place in the gap. */
  const turn = useSharedValue(entering ? 0 : 1);
  const ripple = useSharedValue(1);
  const halo = useSharedValue(0);
  const hop = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) return;
    const lap = Easing.bezier(0.6, 0, 0.3, 1);
    const ring = () =>
      withSequence(
        withTiming(0, { duration: 0 }),
        withTiming(1, { duration: 1000, easing: Easing.out(Easing.quad) }),
      );
    if (mode !== 'loading') {
      tile.value = withSpring(1, { damping: 10, stiffness: 170 });
      draw.value = withDelay(
        120,
        withTiming(1, { duration: 720, easing: Easing.bezier(0.5, 0, 0.3, 1) }),
      );
      turn.value = withSequence(
        withDelay(80, withTiming(1, { duration: 840, easing: Easing.bezier(0.5, 0, 0.25, 1) })),
        withRepeat(
          withSequence(
            withDelay(1700, withTiming(2, { duration: 1300, easing: lap })),
            withDelay(2000, withTiming(1, { duration: 0 })),
          ),
          -1,
        ),
      );
      ripple.value = withDelay(900, ring());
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
      turn.value = withRepeat(
        withSequence(
          withTiming(2, { duration: 1320, easing: lap }),
          withDelay(180, withTiming(1, { duration: 0 })),
        ),
        -1,
      );
      ripple.value = withDelay(1300, withRepeat(ring(), -1));
    }
    halo.value = withRepeat(withTiming(1, { duration: 2400 }), -1, true);
    return () => {
      for (const s of [tile, draw, turn, ripple, halo, hop]) cancelAnimation(s);
    };
  }, [mode, reducedMotion, tile, draw, turn, ripple, halo, hop]);

  const tileStyle = useAnimatedStyle(() =>
    withTile
      ? {
          opacity: Math.min(1, tile.value * 1.5),
          transform: [
            { translateY: -hop.value * size * 0.06 },
            { scale: 0.6 + tile.value * 0.4 },
            { rotate: `${(1 - tile.value) * -10 - hop.value * 3}deg` },
          ],
        }
      : {},
  );
  const cProps = useAnimatedProps(() => ({
    strokeDashoffset: GEO.cLength * (1 - draw.value),
    // A round cap would show as a dot before the line starts.
    opacity: draw.value > 0.01 ? 1 : 0,
  }));
  const sparkStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, turn.value * 10),
    transform: [{ rotate: `${-360 * turn.value}deg` }],
  }));
  const rippleStyle = useAnimatedStyle(() => ({
    opacity: 0.85 * (1 - ripple.value),
    transform: [{ scale: 1 + ripple.value * 1.8 }],
  }));
  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.18 + halo.value * 0.2,
    transform: [{ scale: 1.2 + halo.value * 0.1 }],
  }));

  const at = (n: number) => (withTile ? inTile(n) : n / 120) * size;
  const dotSize = (GEO.dot.r * 2 * (withTile ? 0.75 : 1) * size) / 120;
  const dotBox = {
    position: 'absolute',
    left: at(GEO.dot.cx) - dotSize / 2,
    top: at(GEO.dot.cy) - dotSize / 2,
    width: dotSize,
    height: dotSize,
    borderRadius: dotSize,
  } as const;
  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {withTile ? (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: size / 2, backgroundColor: BRAND.mint },
            haloStyle,
          ]}
        />
      ) : null}
      <Animated.View style={[StyleSheet.absoluteFill, tileStyle]}>
        {withTile ? <Tile size={size} variant={variant} id={id} /> : null}
        <Svg width={size} height={size} viewBox={GEO.viewBox} style={StyleSheet.absoluteFill}>
          <Defs>
            <MarkGradient id={`m${id}`} mark={v.mark} />
          </Defs>
          <G transform={withTile ? 'translate(15 15) scale(0.75)' : undefined}>
            <AnimatedPath
              d={GEO.c}
              fill="none"
              stroke={`url(#m${id})`}
              strokeWidth={GEO.cWidth}
              strokeLinecap="round"
              strokeDasharray={[GEO.cLength, GEO.cLength * 2]}
              animatedProps={reducedMotion ? undefined : cProps}
            />
          </G>
        </Svg>
        {reducedMotion ? null : (
          <Animated.View
            style={[
              dotBox,
              { borderWidth: Math.max(1, size / 40), borderColor: v.dot },
              rippleStyle,
            ]}
          />
        )}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              transformOrigin: `${(at(GEO.center.cx) / size) * 100}% ${(at(GEO.center.cy) / size) * 100}%`,
            },
            sparkStyle,
          ]}
        >
          <View style={[dotBox, { backgroundColor: v.dot }]} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function Letter({
  children,
  i,
  style,
  animated,
}: {
  children: string;
  i: number;
  style: StyleProp<TextStyle>;
  animated: boolean;
}) {
  const p = useSharedValue(animated ? 0 : 1);
  useEffect(() => {
    if (animated) p.value = withDelay(760 + i * 45, withSpring(1, { damping: 9, stiffness: 220 }));
  }, [animated, i, p]);
  const move = useAnimatedStyle(() => ({
    opacity: Math.min(1, p.value * 1.5),
    transform: [{ translateX: (1 - p.value) * -8 }, { scale: 0.5 + p.value * 0.5 }],
  }));
  return (
    <Animated.View style={move}>
      <Text style={style}>{children}</Text>
    </Animated.View>
  );
}

/**
 * The name with the logo as the C of Connect: "Samp" stays quiet, "Connect" is bold and green.
 * `animated`: the spark draws the C and the other letters jump out of it one by one.
 * `onColor`: white letters for coloured backgrounds (launch screen).
 */
export function Wordmark({
  size = 22,
  animated = false,
  onColor = false,
}: {
  size?: number;
  animated?: boolean;
  onColor?: boolean;
}) {
  const { reducedMotion, theme } = useTheme();
  const move = animated && !reducedMotion;
  const line = { fontSize: size, lineHeight: size * 1.25, letterSpacing: -size * 0.035 };
  const connect = onColor ? '#FFFFFF' : theme.dark ? '#2AD398' : '#0C8F67';
  const variant = onColor ? 'emerald' : theme.dark ? 'midnight' : 'classic';
  const mark = { marginLeft: size * 0.05, marginRight: size * 0.01 };
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', direction: 'ltr' }}
      accessible
      accessibilityLabel="SampConnect"
    >
      <Text
        style={[
          line,
          {
            fontFamily: fonts.medium,
            color: onColor ? 'rgba(255,255,255,0.85)' : theme.colors.textMuted,
          },
        ]}
      >
        Samp
      </Text>
      {move ? (
        <AnimatedLogo size={size * 1.02} mode="intro" tile={false} variant={variant} style={mark} />
      ) : (
        <View style={mark}>
          <LogoMark size={size * 1.02} tile={false} variant={variant} />
        </View>
      )}
      {[...'onnect'].map((l, i) => (
        <Letter
          key={i}
          i={i}
          animated={move}
          style={[line, { fontFamily: fonts.bold, color: connect }]}
        >
          {l}
        </Letter>
      ))}
    </View>
  );
}
