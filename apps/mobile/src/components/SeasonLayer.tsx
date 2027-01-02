import {
  SEASON_SCENES,
  SEASON_SHAPES,
  seasonColor,
  seasonScatter,
  type SeasonMove,
  type SeasonShape,
} from '@sampledge/design-tokens';
import type { SeasonDef } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useActiveSeason, useSeasonPrefs } from '../state/seasons';
import { alpha } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';

function Picture({
  shape,
  colors,
  turn,
  size,
}: {
  shape: SeasonShape;
  colors: readonly string[];
  turn: number;
  size: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {SEASON_SHAPES[shape].map((p, i) => (
        <Path
          key={i}
          d={p.d}
          fill={seasonColor(p.fill, colors, turn)}
          stroke={p.stroke === undefined ? undefined : seasonColor(p.stroke, colors, turn)}
          strokeWidth={p.width}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={p.opacity}
        />
      ))}
    </Svg>
  );
}

/** One slow piece. Only transform and opacity change, on the UI thread. */
function Piece({
  i,
  move,
  shape,
  colors,
  w,
  h,
}: {
  i: number;
  move: SeasonMove;
  shape: SeasonShape;
  colors: readonly string[];
  w: number;
  h: number;
}) {
  const t = useSharedValue(0);
  const still = move === 'sway' || move === 'twinkle' || move === 'burst';
  useEffect(() => {
    const ms = (still ? 3 : 16) * 1000 + seasonScatter(i, 3) * (still ? 5000 : 11_000);
    t.value = withDelay(
      seasonScatter(i, 4) * (still ? 2500 : 14_000),
      withRepeat(
        withTiming(1, { duration: ms, easing: still ? Easing.inOut(Easing.quad) : Easing.linear }),
        -1,
        still,
      ),
    );
    return () => cancelAnimation(t);
  }, [i, still, t]);
  const drift = (seasonScatter(i, 5) - 0.5) * 90;
  const style = useAnimatedStyle(() => {
    const v = t.value;
    const edge = Math.min(1, v * 8, (1 - v) * 6);
    if (move === 'fall' || move === 'rise')
      return {
        opacity: 0.5 * edge,
        transform: [
          { translateX: drift * v },
          { translateY: (move === 'fall' ? 1 : -1) * (h + 60) * v },
          { rotate: `${move === 'fall' ? 280 * v : 0}deg` },
        ],
      };
    if (move === 'fly')
      return {
        opacity: 0.45 * edge,
        transform: [{ translateX: (w + 80) * v }, { translateY: Math.sin(v * Math.PI * 2) * -30 }],
      };
    if (move === 'sway')
      return {
        opacity: 0.35 + 0.2 * v,
        transform: [
          { translateX: drift * (v - 0.5) },
          { translateY: -22 * v },
          { rotate: `${-14 + 28 * v}deg` },
        ],
      };
    return { opacity: 0.1 + 0.45 * v, transform: [{ scale: 0.6 + 0.5 * v }] };
  });
  const size =
    (shape === 'puff' ? 40 : shape === 'kite' ? 24 : 11) + Math.round(seasonScatter(i, 6) * 8);
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: move === 'fly' ? -40 : seasonScatter(i) * (w - size),
          top:
            move === 'fall'
              ? -40
              : move === 'rise'
                ? h + 20
                : h * (0.08 + seasonScatter(i, 2) * (move === 'fly' ? 0.4 : 0.55)),
        },
        style,
      ]}
    >
      <Picture shape={shape} colors={colors} turn={i % 3} size={size} />
    </Animated.View>
  );
}

/** One occasion's decoration inside a box of this size (the whole screen, or a card). */
export function SeasonScene({
  season,
  motion,
  width,
  height,
  top = 0,
  small,
}: {
  season: Pick<SeasonDef, 'effect' | 'colors'>;
  motion: 'full' | 'calm' | 'off';
  width: number;
  height: number;
  top?: number;
  small?: boolean;
}) {
  const scene = SEASON_SCENES[season.effect]!;
  const bulbs = small ? 8 : 13;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}
    >
      <LinearGradient
        colors={[
          alpha(season.colors[0], small ? 0.24 : 0.12),
          alpha(season.colors[1], small ? 0.12 : 0.05),
          alpha(season.colors[1], 0),
        ]}
        start={{ x: 0, y: 0 }}
        // Straight down on the whole screen, so it fades out before its lower edge.
        end={{ x: small ? 0.7 : 0, y: 1 }}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: small ? '100%' : 220 }}
      />
      <View style={[styles.garland, { top }]}>
        {Array.from({ length: bulbs }, (_, i) => (
          <View key={i} style={{ marginTop: 1 + Math.abs(Math.sin((i / 4) * Math.PI)) * 5 }}>
            <Picture shape={scene.garland} colors={season.colors} turn={i % 3} size={10} />
          </View>
        ))}
      </View>
      {motion === 'full'
        ? Array.from({ length: Math.min(small ? 3 : 8, scene.count) }, (_, i) => (
            <Piece
              key={i}
              i={i}
              move={scene.move}
              shape={scene.piece}
              colors={season.colors}
              w={width}
              h={height}
            />
          ))
        : null}
    </View>
  );
}

/** Screens the decoration keeps away from: calls, stories, reels and games. */
const QUIET = /^\/(call|network\/status|posts\/reels|games\/(play|room)|brain\/play)(\/|$)/;

/**
 * The seasonal look over the app (docs/occasion-themes.md): a thin garland, a soft glow and a
 * few slow pieces. It never takes a touch, keeps out of calls and full-screen media, and stands
 * still for people who prefer reduced motion.
 */
export function SeasonLayer() {
  const active = useActiveSeason();
  const { season: prefs } = useSeasonPrefs();
  const { reducedMotion, setGuestPalette } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const palette = active && prefs.colours ? active.season.palette : null;
  useEffect(() => {
    setGuestPalette(palette);
    return () => setGuestPalette(null);
  }, [palette, setGuestPalette]);
  if (!active || QUIET.test(path)) return null;
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="season-layer"
      accessibilityElementsHidden
    >
      <SeasonScene
        season={active.season}
        // The flying pieces stay on Home; elsewhere they would cross the words people read.
        motion={reducedMotion ? 'off' : path === '/' ? prefs.motion : 'calm'}
        width={width}
        height={height}
        top={Math.max(0, insets.top - 6)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  garland: {
    position: 'absolute',
    left: 6,
    right: 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
