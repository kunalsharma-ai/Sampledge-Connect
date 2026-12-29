import {
  BRAND,
  LOGO_GEOMETRY,
  LOGO_ON_TILE,
  logoVariant,
  type LogoVariant,
} from '@sampledge/design-tokens';
import { useEffect, useId, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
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
  type AnimatedStyle,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { fonts } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/**
 * The official SampConnect logo, Together (two people linking arms), drawn from the shared
 * shapes in @sampledge/design-tokens so the phone, web and app icons match.
 */
const GEO = LOGO_GEOMETRY;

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

/** The left person's hand over the right one's arm: this links them. */
function Link({ id }: { id: string }) {
  return (
    <>
      <Path d={GEO.link.body} fill="none" stroke={`url(#l${id})`} strokeWidth={GEO.width} />
      <Circle {...GEO.link.hand} fill={`url(#l${id})`} />
    </>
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
        <Arms side="left" id={id} />
        <Circle {...GEO.left.head} fill={`url(#l${id})`} />
        <Arms side="right" id={id} />
        <Circle {...GEO.right.head} fill={`url(#r${id})`} />
        <Link id={id} />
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
 * - intro: the tile pops in, the people come in from both sides and link arms, then they nod
 *   to each other.
 * - loading: they keep nodding in turn.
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
  const meet = useSharedValue(entering ? 0 : 1);
  const link = useSharedValue(entering ? 0 : 1);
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
      meet.value = withDelay(150, withSpring(1, { damping: 11, stiffness: 130 }));
      link.value = withDelay(420, withTiming(1, { duration: 60 }));
    }
    nodLeft.value = nod(loading ? 0 : 1300);
    nodRight.value = nod(loading ? 280 : 1550);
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
    halo.value = withRepeat(withTiming(1, { duration: 2400 }), -1, true);
    return () => {
      for (const s of [tile, meet, link, nodLeft, nodRight, halo, hop]) cancelAnimation(s);
    };
  }, [mode, reducedMotion, tile, meet, link, nodLeft, nodRight, halo, hop]);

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
  const leftStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, meet.value * 2),
    transform: [
      { translateX: (1 - meet.value) * -46 * unit },
      { rotate: `${(1 - meet.value) * -14}deg` },
    ],
  }));
  const rightStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, meet.value * 2),
    transform: [
      { translateX: (1 - meet.value) * 46 * unit },
      { rotate: `${(1 - meet.value) * 14}deg` },
    ],
  }));
  const linkStyle = useAnimatedStyle(() => ({
    opacity: link.value,
    transform: [
      { translateX: (1 - meet.value) * -46 * unit },
      { rotate: `${(1 - meet.value) * -14}deg` },
    ],
  }));
  const leftHead = useAnimatedStyle(() => ({
    transform: [{ translateY: -7 * unit * nodLeft.value }],
  }));
  const rightHead = useAnimatedStyle(() => ({
    transform: [{ translateY: -7 * unit * nodRight.value }],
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
        <Animated.View style={[StyleSheet.absoluteFill, leftStyle]}>
          <Layer {...layer} id={`${id}a`} style={{}}>
            <Arms side="left" id={`${id}a`} />
          </Layer>
          <Layer {...layer} id={`${id}b`} style={leftHead}>
            <Circle {...GEO.left.head} fill={`url(#l${id}b)`} />
          </Layer>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, rightStyle]}>
          <Layer {...layer} id={`${id}c`} style={{}}>
            <Arms side="right" id={`${id}c`} />
          </Layer>
          <Layer {...layer} id={`${id}d`} style={rightHead}>
            <Circle {...GEO.right.head} fill={`url(#r${id}d)`} />
          </Layer>
        </Animated.View>
        <Layer {...layer} id={`${id}e`} style={linkStyle}>
          <Link id={`${id}e`} />
        </Layer>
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
            fontFamily: fonts.medium,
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
          style={[line, { fontFamily: fonts.bold, color: connect }]}
        >
          {l}
        </Letter>
      ))}
    </View>
  );
}
