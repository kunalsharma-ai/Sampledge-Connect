import { Ionicons } from '@expo/vector-icons';
import {
  BRAND,
  LOGO_GEOMETRY,
  LOGO_ON_TILE,
  logoVariant,
  type LogoVariant,
} from '@sampledge/design-tokens';
import { useT } from '@sampledge/i18n/react';
import { useEffect, useId, type ReactNode } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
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
  type AnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { weights } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/**
 * The official SampConnect logo, Together (two people linking arms), drawn from the shared
 * shapes in @sampledge/design-tokens so the phone, web and app icons match.
 */
const GEO = LOGO_GEOMETRY;
const AnimatedPath = Animated.createAnimatedComponent(Path);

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

type Side = 'left' | 'right';

/** Both people's gradients, inside <Defs>. */
function PeopleGradients({ id, v }: { id: string; v: LogoVariant }) {
  return (
    <>
      <LinearGradient id={`l${id}`} gradientUnits="userSpaceOnUse" {...GEO.leftGradient}>
        <Stop offset="0" stopColor={v.left[0]} />
        <Stop offset="1" stopColor={v.left[1]} />
      </LinearGradient>
      <LinearGradient id={`r${id}`} gradientUnits="userSpaceOnUse" {...GEO.rightGradient}>
        <Stop offset="0" stopColor={v.right[0]} />
        <Stop offset="1" stopColor={v.right[1]} />
      </LinearGradient>
    </>
  );
}

function Arms({ side, id }: { side: Side; id: string }) {
  return (
    <Path
      d={GEO[side].body}
      fill="none"
      stroke={`url(#${side[0]}${id})`}
      strokeWidth={GEO.width}
      strokeLinecap="round"
    />
  );
}

/** One person's arms, drawn from the outside in as `reach` goes from 0 to 1. */
function ReachingArms({ side, id, reach }: { side: Side; id: string; reach: SharedValue<number> }) {
  const props = useAnimatedProps(() => ({
    strokeDashoffset: (side === 'left' ? 1 : -1) * GEO.length * (1 - reach.value),
    // A round cap would leave a dot before the arms start.
    strokeOpacity: reach.value > 0.02 ? 1 : 0,
  }));
  return (
    <AnimatedPath
      d={GEO[side].body}
      fill="none"
      stroke={`url(#${side[0]}${id})`}
      strokeWidth={GEO.width}
      strokeLinecap="round"
      strokeDasharray={[GEO.length, GEO.length * 2]}
      animatedProps={props}
    />
  );
}

/** A small burst of light from the linked hands. */
const SPARKS = [...Array(10).keys()].map((i) => {
  const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
  return {
    x: Math.cos(a),
    y: Math.sin(a),
    color: ['#22C795', '#FFB845', '#14A07A', '#FF8A3D', '#FFD479'][i % 5]!,
  };
});
function SparkDot({
  i,
  unit,
  size,
  burst,
  tile,
}: {
  i: number;
  unit: number;
  size: number;
  burst: SharedValue<number>;
  tile: boolean;
}) {
  const { x, y, color } = SPARKS[i]!;
  const d = Math.max(2, 7 * unit);
  const cx = tile ? size / 2 : GEO.hands.cx * unit;
  const cy = tile ? (15.2 + GEO.hands.cy * 0.8) * (size / 120) : GEO.hands.cy * unit;
  const style = useAnimatedStyle(() => {
    const far = 62 * unit * burst.value;
    return {
      opacity: burst.value <= 0 || burst.value >= 1 ? 0 : 1 - burst.value * burst.value,
      transform: [{ translateX: x * far }, { translateY: y * far }, { scale: 1.2 - burst.value }],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: cx - d / 2,
          top: cy - d / 2,
          width: d,
          height: d,
          borderRadius: d / 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

/** Static logo; `tile` false draws the people alone. */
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
        <PeopleGradients id={id} v={v} />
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
      <G transform={tile ? LOGO_ON_TILE : undefined}>
        <Arms side="right" id={id} />
        <Circle {...GEO.right.head} fill={`url(#r${id})`} />
        <Arms side="left" id={id} />
        <Circle {...GEO.left.head} fill={`url(#l${id})`} />
      </G>
    </Svg>
  );
}

/** One layer of the mark, the size of the whole logo, so it can move on the UI thread. */
function Layer({
  size,
  tile,
  id,
  v,
  style,
  children,
}: {
  size: number;
  tile: boolean;
  id: string;
  v: LogoVariant;
  style: AnimatedStyle<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={size} height={size} viewBox={GEO.viewBox}>
        <Defs>
          <PeopleGradients id={id} v={v} />
        </Defs>
        <G transform={tile ? LOGO_ON_TILE : undefined}>{children}</G>
      </Svg>
    </Animated.View>
  );
}

/**
 * Animated logo, same choreography as the web:
 * - intro: two balls bounce in, arms grow from them and link with a small burst of light, then
 *   the two people nod to each other.
 * - loading: they keep bouncing in turn.
 * - celebrate: intro, then a gentle hop (welcome greeting).
 * `tile` false draws the people alone (as in the wordmark).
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
  const dropLeft = useSharedValue(entering ? 0 : 1);
  const dropRight = useSharedValue(entering ? 0 : 1);
  const reach = useSharedValue(entering ? 0 : 1);
  const burst = useSharedValue(0);
  const nodLeft = useSharedValue(0);
  const nodRight = useSharedValue(0);
  const halo = useSharedValue(0);
  const hop = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) return;
    const loading = mode === 'loading';
    const beat = loading ? 330 : 600;
    const nod = (delay: number) =>
      withDelay(
        delay,
        withRepeat(
          withSequence(
            withTiming(1, { duration: beat, easing: Easing.inOut(Easing.quad) }),
            withTiming(0, { duration: beat, easing: Easing.inOut(Easing.quad) }),
            withTiming(0, { duration: loading ? 440 : 800 }),
          ),
          -1,
        ),
      );
    if (!loading) {
      tile.value = withSpring(1, { damping: 10, stiffness: 170 });
      const fall = { duration: 850, easing: Easing.bounce };
      dropLeft.value = withDelay(100, withTiming(1, fall));
      dropRight.value = withDelay(240, withTiming(1, fall));
      reach.value = withDelay(
        620,
        withTiming(1, { duration: 600, easing: Easing.bezier(0.5, 0, 0.2, 1) }),
      );
      burst.value = withDelay(
        1180,
        withTiming(1, { duration: 750, easing: Easing.out(Easing.cubic) }),
      );
    }
    nodLeft.value = nod(loading ? 0 : 2100);
    nodRight.value = nod(loading ? 280 : 2350);
    if (mode === 'celebrate')
      hop.value = withDelay(
        2100,
        withRepeat(
          withSequence(
            withTiming(1, { duration: 480, easing: Easing.out(Easing.quad) }),
            withTiming(0, { duration: 1100, easing: Easing.bounce }),
          ),
          -1,
        ),
      );
    halo.value = withRepeat(withTiming(1, { duration: 2400 }), -1, true);
    return () => {
      for (const s of [tile, dropLeft, dropRight, reach, burst, nodLeft, nodRight, halo, hop])
        cancelAnimation(s);
    };
  }, [mode, reducedMotion, tile, dropLeft, dropRight, reach, burst, nodLeft, nodRight, halo, hop]);

  const unit = (size / 120) * (withTile ? 0.8 : 1);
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
  const lift = (mode === 'loading' ? 12 : 7) * unit;
  const leftHead = useAnimatedStyle(() => ({
    opacity: Math.min(1, dropLeft.value * 6),
    transform: [{ translateY: -70 * unit * (1 - dropLeft.value) - lift * nodLeft.value }],
  }));
  const rightHead = useAnimatedStyle(() => ({
    opacity: Math.min(1, dropRight.value * 6),
    transform: [{ translateY: -70 * unit * (1 - dropRight.value) - lift * nodRight.value }],
  }));
  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.18 + halo.value * 0.2,
    transform: [{ scale: 1.2 + halo.value * 0.1 }],
  }));

  const layer = { size, tile: withTile, v };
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
        <Layer {...layer} id={`${id}c`} style={{}}>
          <ReachingArms side="right" id={`${id}c`} reach={reach} />
        </Layer>
        <Layer {...layer} id={`${id}d`} style={rightHead}>
          <Circle {...GEO.right.head} fill={`url(#r${id}d)`} />
        </Layer>
        <Layer {...layer} id={`${id}a`} style={{}}>
          <ReachingArms side="left" id={`${id}a`} reach={reach} />
        </Layer>
        <Layer {...layer} id={`${id}b`} style={leftHead}>
          <Circle {...GEO.left.head} fill={`url(#l${id}b)`} />
        </Layer>
        {entering
          ? SPARKS.map((_, i) => (
              <SparkDot key={i} i={i} unit={unit} size={size} burst={burst} tile={withTile} />
            ))
          : null}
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
    if (animated) p.value = withDelay(480 + i * 45, withSpring(1, { damping: 9, stiffness: 220 }));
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
 * The logo with the name: "Samp" stays quiet, "Connect" is bold and green.
 * `animated`: the people link arms and the letters of Connect jump in one by one.
 * `onColor`: white and gold for coloured backgrounds (launch screen).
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
  const connect = onColor ? '#FFFFFF' : theme.dark ? '#27CE95' : '#0F9A6E';
  const variant = onColor ? 'emerald' : theme.dark ? 'midnight' : 'classic';
  const mark = { marginLeft: -size * 0.08, marginRight: size * 0.16 };
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', direction: 'ltr' }}
      accessible
      accessibilityLabel="SampConnect"
    >
      {move ? (
        <AnimatedLogo size={size * 1.3} mode="intro" tile={false} variant={variant} style={mark} />
      ) : (
        <View style={mark}>
          <LogoMark size={size * 1.3} tile={false} variant={variant} />
        </View>
      )}
      <Text
        style={[
          line,
          {
            fontWeight: weights.medium,
            color: onColor ? 'rgba(255,255,255,0.85)' : theme.colors.textMuted,
          },
        ]}
      >
        Samp
      </Text>
      {[...'Connect'].map((l, i) => (
        <Letter
          key={i}
          i={i}
          animated={move}
          style={[line, { fontWeight: weights.bold, color: connect }]}
        >
          {l}
        </Letter>
      ))}
    </View>
  );
}

/** True for an organization with its own app name or without "with SampConnect". */
export function useOwnBrand() {
  return !!useTheme().org?.ownBrand;
}

/** Page loader: the logo, or the plain spinner for an organization with its own brand. */
export function LogoLoader({
  size = 56,
  color,
  style,
}: {
  size?: number;
  /** Colour of the plain spinner. */
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useT();
  const own = useOwnBrand();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('Loading')}
      style={[{ alignItems: 'center' }, style]}
    >
      {own ? <ActivityIndicator color={color} /> : <AnimatedLogo size={size} />}
    </View>
  );
}

/** Small sign-off with the animated wordmark, at the end of a menu or settings page. */
export function BrandFoot() {
  return useOwnBrand() ? null : (
    <View style={{ alignItems: 'center', paddingVertical: 12, opacity: 0.9 }}>
      <Wordmark size={17} animated />
    </View>
  );
}

/** Icons that tell of a problem or a closed door keep to themselves. */
const SERIOUS = /offline|refresh|alert|warning|lock|eye-off|ban/;

/** The icon of an empty list, with the logo saying hello beside it. */
export function EmptyIcon({
  icon,
  size = 36,
  color,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  size?: number;
  color?: string;
}) {
  const { theme } = useTheme();
  const own = useOwnBrand();
  return (
    <View>
      <Ionicons name={icon} size={size} color={color ?? theme.colors.textSubtle} />
      {own || SERIOUS.test(icon) ? null : (
        <AnimatedLogo
          size={size * 0.75}
          mode="intro"
          style={{ position: 'absolute', right: -size * 0.45, bottom: -size * 0.18 }}
        />
      )}
    </View>
  );
}
