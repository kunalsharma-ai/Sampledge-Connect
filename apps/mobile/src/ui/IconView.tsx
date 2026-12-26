import type { IconAnimationId, IconLook, IconStateId } from '@sampledge/contracts';
import {
  drawIcon,
  gradientLine,
  iconPalette,
  mix,
  toneColor,
  type DrawNode,
  type IconBase,
  type IconPalette,
  type Paint,
} from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useContext, useEffect, useId, useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient as SvgGradient,
  Mask,
  Path,
  Polygon,
  Polyline,
  Rect,
  Stop,
} from 'react-native-svg';
import { IconsLiveContext, type Glyph } from '../state/icons';
import { useTheme } from '../theme/ThemeProvider';
import type { Theme } from '../theme/themes';

/**
 * Draws customized icons on the phone (docs/iconverse.md) from the same recipes and colours as
 * the web (design-tokens icon-draw.ts). Phones can't move single parts of an SVG cheaply, so the
 * whole icon moves instead, on the UI thread, and only where `IconsLiveContext` allows it.
 */
const TAGS = {
  path: Path,
  circle: Circle,
  ellipse: Ellipse,
  line: Line,
  rect: Rect,
  polyline: Polyline,
  polygon: Polygon,
} as const;

export const themeIconBase = (theme: Theme): IconBase => ({
  main: theme.colors.accent,
  second: theme.colors.accentSecondary,
  third: theme.colors.accentSecondary,
  ink: theme.colors.accent,
  fg: theme.colors.onAccent,
  surface: theme.colors.surface,
  text: theme.colors.text,
  dark: theme.dark,
});

const Artwork = memo(function Artwork({
  parts,
  style,
  stroke,
  angle,
  palette,
  size,
}: {
  parts: Glyph['parts'];
  style: string;
  stroke: number;
  angle: number;
  palette: IconPalette;
  size: number;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const d = useMemo(() => drawIcon(parts, style, stroke), [parts, style, stroke]);
  const paint = (x: Paint) =>
    typeof x === 'object'
      ? `url(#${uid}g${x.grad})`
      : x === 'none'
        ? 'none'
        : toneColor(x, palette);
  const one = (n: DrawNode, i: number, cut = false) => {
    const Tag = TAGS[n.tag as keyof typeof TAGS] as typeof Path;
    if (!Tag) return null;
    const { transform: inner, ...attrs } = n.attrs;
    const transform = [n.transform, inner].filter(Boolean).join(' ');
    return (
      <Tag
        key={i}
        {...(attrs as { d: string })}
        {...(transform ? { transform } : {})}
        fill={cut ? 'none' : paint(n.fill)}
        stroke={cut ? '#000' : paint(n.stroke)}
        strokeWidth={n.width}
        strokeLinecap={n.square ? 'butt' : 'round'}
        strokeLinejoin={n.square ? 'miter' : 'round'}
        opacity={n.opacity}
        {...(n.dash ? { strokeDasharray: n.dash } : {})}
      />
    );
  };
  const body = d.nodes.map((n, i) => one(n, i));
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        {d.gradients.map((g, i) => (
          <SvgGradient
            key={i}
            id={`${uid}g${i}`}
            gradientUnits="userSpaceOnUse"
            {...gradientLine(g.angle + angle)}
          >
            {g.stops.map(([at, tone, opacity], j) => (
              <Stop
                key={j}
                offset={at}
                stopColor={toneColor(tone, palette)}
                stopOpacity={opacity}
              />
            ))}
          </SvgGradient>
        ))}
        {d.cut.length ? (
          <Mask id={`${uid}m`} maskUnits="userSpaceOnUse" x={-4} y={-4} width={32} height={32}>
            <Rect x={-4} y={-4} width={32} height={32} fill="#fff" />
            {d.cut.map((n, i) => one(n, i, true))}
          </Mask>
        ) : null}
      </Defs>
      {d.cut.length ? <G mask={`url(#${uid}m)`}>{body}</G> : body}
    </Svg>
  );
});

type Move = 'float' | 'pulse' | 'rotate' | 'bounce' | 'ring';
/** What each animation becomes when only the whole icon can move. */
const MOVES: Partial<Record<IconAnimationId, Move>> = {
  float: 'float',
  pulse: 'pulse',
  rotate: 'rotate',
  bounce: 'bounce',
  ring: 'ring',
  liquid: 'pulse',
  morph: 'pulse',
  colors: 'pulse',
  glow: 'pulse',
  particles: 'float',
  draw: 'pulse',
};

function Moving({
  move,
  speed,
  force,
  children,
}: {
  move: Move;
  speed: number;
  force: number;
  children: ReactNode;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    const ms = { float: 1400, pulse: 900, rotate: 6000, bounce: 800, ring: 2200 }[move] / speed;
    p.value = 0;
    p.value = withRepeat(
      withTiming(1, {
        duration: ms,
        easing: move === 'rotate' || move === 'ring' ? Easing.linear : Easing.inOut(Easing.quad),
      }),
      -1,
      move !== 'rotate' && move !== 'ring',
    );
    return () => cancelAnimation(p);
  }, [move, speed, p]);
  const style = useAnimatedStyle(() => {
    const v = p.value;
    if (move === 'float') return { transform: [{ translateY: -2.5 * force * v }] };
    if (move === 'pulse') return { transform: [{ scale: 1 + 0.1 * force * v }] };
    if (move === 'rotate') return { transform: [{ rotate: `${360 * v}deg` }] };
    if (move === 'bounce') return { transform: [{ translateY: -4 * force * v * v }] };
    // Rings for the first half, then rests.
    const swing = v < 0.5 ? Math.sin(v * Math.PI * 10) * (1 - v * 2) : 0;
    return { transform: [{ rotate: `${14 * force * swing}deg` }] };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

const FILLED = [
  'circle',
  'rounded',
  'square',
  'gradient-circle',
  'raised',
  'soft',
  'animated-gradient',
];
const ROUND = ['circle', 'gradient-circle'];

export function IconView({
  look,
  glyph,
  base,
  size,
  inline = false,
  color,
  state = null,
}: {
  look: IconLook & { matched?: boolean };
  glyph: Glyph;
  base: IconBase;
  size: number;
  /** A small icon in a row: no background, its colour taken from it instead. */
  inline?: boolean;
  /** Drawn in this colour (an icon on a coloured button). */
  color?: string;
  state?: IconStateId | null;
}) {
  const { theme, reducedMotion } = useTheme();
  const live = useContext(IconsLiveContext);
  const box = inline || color ? 'none' : (look.container ?? 'none');
  const palette = useMemo<IconPalette>(() => {
    if (color)
      return {
        ...iconPalette('none', { primary: color }, base),
        s: mix(color, base.main, 0.35),
        a: mix(color, base.main, 0.15),
      };
    // Matching the theme: its accent, whatever section the icon stands in.
    if (look.matched) return iconPalette(box, null, themeIconBase(theme));
    const own = state ? look.states?.[state] : null;
    const all = {
      ...look.colors,
      ...Object.fromEntries(Object.entries(own ?? {}).filter(([, v]) => v)),
    };
    const flat =
      inline && look.container && !['none', 'transparent'].includes(look.container)
        ? { primary: all.container ?? null, secondary: all.background ?? null }
        : all;
    return iconPalette(box, flat, base);
  }, [color, base, look, theme, box, inline, state]);

  const boxed = box !== 'none' && box !== 'transparent';
  const scale = Math.min((boxed ? 0.6 : inline ? 1 : 0.86) * (look.size ?? 1), boxed ? 0.84 : 1.1);
  const trigger = look.trigger ?? 'always';
  const animation = look.animation ?? 'none';
  const move = animation === 'signature' ? (glyph.motion ?? 'float') : MOVES[animation];
  const moving = live && !reducedMotion && !!move && (trigger === 'always' || state === 'selected');
  const art = (
    <Artwork
      parts={glyph.parts}
      style={look.style ?? 'outline'}
      stroke={look.stroke ?? 2}
      angle={look.angle ?? 0}
      palette={palette}
      size={size * scale}
    />
  );
  const drawn =
    moving && move ? (
      <Moving move={move} speed={look.speed ?? 1} force={look.intensity ?? 1}>
        {art}
      </Moving>
    ) : (
      art
    );
  const radius =
    (size * (ROUND.includes(box) ? 50 : (look.radius ?? (box === 'square' ? 10 : 28)))) / 100;
  const fade = {
    opacity: (look.opacity ?? 1) * (state === 'disabled' && !look.states?.disabled ? 0.45 : 1),
  };
  if (!boxed || !palette.c)
    return <View style={[styles.box, fade, { width: size, height: size }]}>{drawn}</View>;
  const [from, to] = [palette.c, palette.b ?? palette.c];
  const flat = ['circle', 'rounded', 'square', 'soft'].includes(box);
  const shadow = look.shadow ?? 0.35;
  const alpha = (hex: string, a: number) =>
    `${hex.slice(0, 7)}${Math.round(a * 255)
      .toString(16)
      .padStart(2, '0')}`;
  const colors: [string, string, ...string[]] =
    box === 'glass'
      ? [alpha(from, 0.28), alpha(to, 0.14)]
      : box === 'metallic'
        ? [mix(from, '#FFFFFF', 0.5), from, to, mix(from, '#FFFFFF', 0.4), to]
        : flat
          ? [from, from]
          : [from, to];
  return (
    <View
      style={[
        fade,
        {
          width: size,
          height: size,
          borderRadius: radius,
          shadowColor: palette.g,
          shadowOpacity: box === 'neon' ? 0.7 : shadow,
          shadowRadius: size * 0.16,
          shadowOffset: { width: 0, height: box === 'neon' ? 0 : size * 0.08 },
        },
        // Android draws a shadow only behind something solid.
        FILLED.includes(box) && shadow > 0 ? { elevation: 3, backgroundColor: from } : null,
      ]}
    >
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.box,
          styles.fill,
          { borderRadius: radius },
          ['neon', 'glass', 'metallic'].includes(box)
            ? {
                borderWidth: box === 'neon' ? 1.5 : StyleSheet.hairlineWidth,
                borderColor: palette.bd,
              }
            : null,
        ]}
      >
        {box === 'raised' ? (
          <LinearGradient
            colors={['rgba(255,255,255,0.4)', 'rgba(255,255,255,0)']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 0.5 }}
            style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
            pointerEvents="none"
          />
        ) : null}
        {drawn}
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1, overflow: 'hidden' },
});
