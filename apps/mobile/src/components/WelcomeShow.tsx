import { Ionicons } from '@expo/vector-icons';
import {
  WELCOME_CALM_MS,
  WELCOME_NODES,
  WELCOME_SKIP_MS,
  WELCOME_TIMELINES,
  canSplitLetters,
  welcomeHello,
  welcomeLink,
  welcomeStage,
  type SeasonDef,
  type WelcomeNodeId,
  type WelcomePlan,
  type WelcomePoint,
} from '@sampledge/contracts';
import { LOGO_GEOMETRY, logoVariant, type LogoVariant } from '@sampledge/design-tokens';
import { useI18n, useT } from '@sampledge/i18n/react';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  I18nManager,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient as SvgGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import { fonts } from '../theme/themes';
import { Avatar } from './Avatar';
import { SeasonScene } from './SeasonLayer';
import { Text } from './Text';

/**
 * The welcome animation on the phone (docs/occasion-themes.md → Welcome animation): the same
 * story, timing and layout as the web (WELCOME_TIMELINES and welcomeStage in contracts).
 *
 * One clock runs from 0 to the end on the UI thread and every part reads its place from it, so
 * it stays smooth while the app loads underneath, and a still picture is just a stopped clock.
 */
type Clock = SharedValue<number>;
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);

const ICONS: Record<WelcomeNodeId, keyof typeof Ionicons.glyphMap> = {
  messages: 'chatbubble-ellipses',
  calls: 'videocam',
  posts: 'image',
  people: 'people',
  communities: 'globe',
  calendar: 'calendar',
  games: 'game-controller',
  streaks: 'flame',
  apps: 'grid',
};
const SPARKS = ['•••', '📞', '❤️', '👋', '💬', '⏰', '🏆', '🔥', '✨'];
const CONFETTI = ['#F5B83D', '#34D399', '#8FE0B6', '#38BDF8', '#F472B6', '#A78BFA', '#FB923C'];

const DARK = {
  sky: ['#0A3527', '#052018', '#03110C'] as const,
  ink: '#F2FFF9',
  soft: '#B9DCCD',
  line: '#8FE0B6',
  glass: 'rgba(255,255,255,0.09)',
  edge: 'rgba(255,255,255,0.18)',
  name: ['#BAF5D6', '#34D399', '#FFD36E'],
  aurora: 0.55,
};
const LIGHT: {
  [K in keyof typeof DARK]: (typeof DARK)[K] extends readonly string[]
    ? readonly [string, string, string]
    : (typeof DARK)[K];
} = {
  sky: ['#FFFFFF', '#EEFAF4', '#DDF2E8'],
  ink: '#06281D',
  soft: '#3D6656',
  line: '#12825C',
  glass: 'rgba(255,255,255,0.8)',
  edge: 'rgba(15,107,79,0.2)',
  name: ['#0B5A42', '#12996A', '#C27803'],
  aurora: 0.22,
};

/** Fixed scatter, 0..1 (same as the web). */
const at = (i: number, k = 0) => {
  const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
/** How far the clock is through [from, from + ms], 0..1. */
function part(t: number, from: number, ms: number) {
  'worklet';
  return Math.max(0, Math.min(1, (t - from) / ms));
}
function smooth(v: number) {
  'worklet';
  return v * v * (3 - 2 * v);
}
function out(v: number) {
  'worklet';
  return 1 - (1 - v) ** 3;
}
/** Shoots a little past its place and settles. */
function spring(v: number) {
  'worklet';
  const s = 1.9;
  return v >= 1 ? 1 : 1 + (s + 1) * (v - 1) ** 3 + s * (v - 1) ** 2;
}

// ── sky ──

function Glow({ size, color, id }: { size: number; color: string; id: string }) {
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={id}>
          <Stop offset="0" stopColor={color} stopOpacity="1" />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
    </Svg>
  );
}
function Aurora({
  t,
  i,
  w,
  h,
  opacity,
}: {
  t: Clock;
  i: number;
  w: number;
  h: number;
  opacity: number;
}) {
  const size = Math.max(w, h) * (i ? 0.95 : 1.2);
  const spot = [
    { left: -size * 0.45, top: -size * 0.5, color: '#12825C', o: 1 },
    { left: w - size * 0.5, top: h - size * 0.55, color: '#F5B83D', o: 0.4 },
    { left: w - size * 0.45, top: -size * 0.45, color: '#0EA5A0', o: 0.55 },
  ][i]!;
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.sin(t.value / 2600 + i * 2) * 34 },
      { translateY: Math.cos(t.value / 3100 + i) * 26 },
    ],
  }));
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: spot.left, top: spot.top, opacity: opacity * spot.o },
        style,
      ]}
    >
      <Glow size={size} color={spot.color} id={`wa${i}`} />
    </Animated.View>
  );
}
function Dust({ t, i, w, h, color }: { t: Clock; i: number; w: number; h: number; color: string }) {
  const soft = i % 4 === 0;
  const size = soft ? 18 + at(i, 2) * 44 : 2.5 + at(i, 2) * 3.5;
  const style = useAnimatedStyle(() => {
    const v = (t.value / (3200 + i * 137) + i * 0.37) % 1;
    return {
      opacity: Math.sin(v * Math.PI) * (soft ? 0.13 : 0.85),
      transform: [{ translateY: -v * 90 }],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: at(i) * w,
          top: at(i, 1) * h,
          width: size,
          height: size,
          borderRadius: size,
          backgroundColor: i % 3 ? color : '#F5B83D',
        },
        style,
      ]}
    />
  );
}
function Trail({
  t,
  i,
  w,
  h,
  color,
}: {
  t: Clock;
  i: number;
  w: number;
  h: number;
  color: string;
}) {
  const style = useAnimatedStyle(() => {
    const v = part(t.value, 150 + i * 620, 1400);
    return {
      opacity: v > 0 && v < 1 ? Math.min(1, v * 4, (1 - v) * 3) * 0.8 : 0,
      transform: [{ rotate: '-16deg' }, { translateX: -w * 0.8 + smooth(v) * w * 2.2 }],
    };
  });
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: 0, top: h * [0.1, 0.24, 0.72, 0.9][i]!, width: w * 0.6 },
        style,
      ]}
    >
      <LinearGradient
        colors={['transparent', i % 2 ? '#F5B83D' : color, '#fff']}
        locations={[0, 0.75, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ height: 2 }}
      />
    </Animated.View>
  );
}

// ── logo ──

const GEO = LOGO_GEOMETRY;
/** Length of the arms on the 120 grid (a little more than real, so their ends close). */
const ARMS = GEO.length + 2;

function Comet({ t, i, land, w, h }: { t: Clock; i: number; land: number; w: number; h: number }) {
  const style = useAnimatedStyle(() => {
    const v = part(t.value, i * 16, land);
    const x = (1 - out(v)) * -w * 0.62;
    // Up from below, over the top, then down onto its place.
    const y = v < 0.55 ? 0.3 - smooth(v / 0.55) * 0.46 : -0.16 * (1 - smooth((v - 0.55) / 0.45));
    return {
      opacity: v <= 0 || v >= 1 ? 0 : Math.min(1, v * 8) * (i ? 0.55 - i * 0.045 : 1),
      transform: [{ translateX: x }, { translateY: y * h }, { scale: 1 - i * 0.085 }],
    };
  });
  return <Animated.View style={[styles.comet, style]} />;
}
function Burst({ t, i, land, far }: { t: Clock; i: number; land: number; far: number }) {
  const a = (i / 14) * Math.PI * 2;
  const d = far * (0.5 + at(i) * 0.5);
  const style = useAnimatedStyle(() => {
    const v = part(t.value, land, 800);
    return {
      opacity: v <= 0 ? 0 : 1 - v,
      transform: [
        { translateX: Math.cos(a) * d * out(v) },
        { translateY: Math.sin(a) * d * out(v) },
      ],
    };
  });
  return <Animated.View style={[styles.burst, { backgroundColor: CONFETTI[i % 3]! }, style]} />;
}
function Ring({ t, from, size, color }: { t: Clock; from: number; size: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const v = part(t.value, from, 1100);
    return { opacity: v <= 0 ? 0 : 1 - v, transform: [{ scale: 0.5 + out(v) * 2.4 }] };
  });
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size,
          borderWidth: 2,
          borderColor: color,
        },
        style,
      ]}
    />
  );
}
/** A ring of light turning around the logo in space. */
function Gyro({
  t,
  size,
  land,
  back,
  color,
}: {
  t: Clock;
  size: number;
  land: number;
  back?: boolean;
  color: string;
}) {
  const s = size * (back ? 1.45 : 1.66);
  const style = useAnimatedStyle(() => ({
    opacity: part(t.value, land, 600),
    transform: [
      { rotateX: back ? '64deg' : '68deg' },
      { rotateY: back ? '-32deg' : '18deg' },
      { rotate: `${(back ? -1 : 1) * (t.value / (back ? 3400 : 2400)) * 360}deg` },
    ],
  }));
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: (size - s) / 2,
          top: (size - s) / 2,
          width: s,
          height: s,
          borderRadius: s,
          borderWidth: 2,
          borderColor: 'transparent',
          borderTopColor: color,
        },
        style,
      ]}
    />
  );
}

/** The colours of the two people. */
function PeopleColours({ v, id }: { v: LogoVariant; id: string }) {
  return (
    <Defs>
      {(['left', 'right'] as const).map((side) => (
        <SvgGradient
          key={side}
          id={`${id}-${side}`}
          gradientUnits="userSpaceOnUse"
          {...GEO[`${side}Gradient`]}
        >
          <Stop offset="0" stopColor={v[side][0]} />
          <Stop offset="1" stopColor={v[side][1]} />
        </SvgGradient>
      ))}
    </Defs>
  );
}

/** The official logo, drawn as the gold light flies in; it lands where the arms meet. */
function LightLogo({
  t,
  size,
  land,
  w,
  h,
  still,
}: {
  t: Clock;
  size: number;
  land: number;
  w: number;
  h: number;
  still: boolean;
}) {
  const v = logoVariant('midnight');
  const turn = useAnimatedStyle(() => {
    const p = part(t.value, 0, land + 350);
    const sway = p < 1 || still ? 0 : Math.sin((t.value - land) / 640) * 8;
    return {
      transform: [
        { perspective: 700 },
        { rotateY: `${(1 - spring(p)) * -110 + sway}deg` },
        { scale: 0.75 + 0.25 * spring(p) },
      ],
    };
  });
  const trace = useAnimatedProps(() => ({
    strokeDashoffset: ARMS * (1 - smooth(part(t.value, 0, land * 0.8))),
    opacity: 1 - part(t.value, land * 0.8, land * 0.35),
  }));
  const s = useAnimatedProps(() => ({
    strokeDashoffset: ARMS * (1 - smooth(part(t.value, land * 0.35, land * 0.6))),
    opacity: t.value > land * 0.36 ? 1 : 0,
  }));
  const glow = useAnimatedStyle(() => {
    const p = out(part(t.value, land, 600));
    return {
      opacity: p * (0.62 + Math.sin(t.value / 420) * 0.12),
      transform: [{ scale: 0.3 + 0.7 * p }],
    };
  });
  /** The heads pop up as the light lands and the arms link. */
  const heads = useAnimatedStyle(() => {
    const p = part(t.value, land, 450);
    return { opacity: Math.min(1, p * 3), transform: [{ scale: 0.6 + 0.4 * spring(p) }] };
  });
  const x = (GEO.hands.cx / 120) * size;
  const y = (GEO.hands.cy / 120) * size;
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View
        style={[{ position: 'absolute', left: -size * 0.75, top: -size * 0.75 }, glow]}
      >
        <Glow size={size * 2.5} color="#5FE3AE" id="wl" />
      </Animated.View>
      {still ? null : (
        <>
          <Gyro t={t} size={size} land={land} color="#FFD36E" />
          <Gyro t={t} size={size} land={land} color="#8FE0B6" back />
          <Ring t={t} from={land} size={size} color="#F5B83D" />
          <Ring t={t} from={land + 130} size={size} color="#8FE0B6" />
        </>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, turn]}>
        <Svg width={size} height={size} viewBox={GEO.viewBox}>
          <PeopleColours v={v} id="wa" />
          {(['left', 'right'] as const).map((side) => (
            <G key={side}>
              <AnimatedPath
                d={GEO[side].body}
                fill="none"
                stroke={`url(#wa-${side})`}
                strokeWidth={GEO.width}
                strokeLinecap="round"
                strokeDasharray={[ARMS, ARMS]}
                animatedProps={s}
              />
              <AnimatedPath
                d={GEO[side].body}
                fill="none"
                stroke="#FFE3A1"
                strokeWidth={2.5}
                strokeDasharray={[ARMS, ARMS]}
                animatedProps={trace}
              />
            </G>
          ))}
        </Svg>
        <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: '50% 60%' }, heads]}>
          <Svg width={size} height={size} viewBox={GEO.viewBox}>
            <PeopleColours v={v} id="wh" />
            <Circle {...GEO.left.head} fill="url(#wh-left)" />
            <Circle {...GEO.right.head} fill="url(#wh-right)" />
            <Path d={GEO.link.body} fill="none" stroke="url(#wh-left)" strokeWidth={GEO.width} />
            <Circle {...GEO.link.hand} fill="url(#wh-left)" />
          </Svg>
        </Animated.View>
      </Animated.View>
      {still ? null : (
        <View style={{ position: 'absolute', left: x, top: y }}>
          {Array.from({ length: 10 }, (_, i) => (
            <Comet key={`c${i}`} t={t} i={i} land={land} w={w} h={h} />
          ))}
          {Array.from({ length: 14 }, (_, i) => (
            <Burst key={i} t={t} i={i} land={land} far={size * 0.95} />
          ))}
        </View>
      )}
    </View>
  );
}

// ── the parts of SampConnect ──

function Link({
  t,
  from,
  to,
  start,
  color,
  still,
}: {
  t: Clock;
  from: WelcomePoint;
  to: WelcomePoint;
  start: number;
  color: string;
  still: boolean;
}) {
  const d = welcomeLink(from, to);
  const len = Math.hypot(to.x - from.x, to.y - from.y) * 1.08;
  const line = useAnimatedProps(() => {
    const v = out(part(t.value, start, 500));
    return { strokeDashoffset: len * (1 - v), opacity: v > 0 ? 0.4 : 0 };
  });
  const pulse = useAnimatedProps(() => {
    const v = part(t.value, start + 500, 1500);
    return { strokeDashoffset: 12 - v * (len + 12), opacity: v > 0 && v < 1 ? 1 : 0 };
  });
  return (
    <>
      <AnimatedPath
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeDasharray={[len, len]}
        animatedProps={line}
      />
      {still ? null : (
        <AnimatedPath
          d={d}
          fill="none"
          stroke="#FFD36E"
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={[12, len * 3]}
          animatedProps={pulse}
        />
      )}
    </>
  );
}
function Orbit({
  t,
  start,
  stage,
}: {
  t: Clock;
  start: number;
  stage: ReturnType<typeof welcomeStage>;
}) {
  const len = Math.PI * (stage.rx + stage.ry) * 1.02;
  const props = useAnimatedProps(() => {
    const v = smooth(part(t.value, start, 1500));
    return { strokeDashoffset: len * (1 - v), opacity: v > 0 ? 0.45 : 0 };
  });
  return (
    <AnimatedEllipse
      cx={stage.center.x}
      cy={stage.center.y}
      rx={stage.rx}
      ry={stage.ry}
      fill="none"
      stroke="#F5B83D"
      strokeWidth={1.2}
      strokeDasharray={[len, len]}
      animatedProps={props}
    />
  );
}
function Node({
  t,
  leave,
  i,
  p,
  center,
  size,
  label,
  start,
  look,
  still,
}: {
  t: Clock;
  leave: Clock;
  i: number;
  p: WelcomePoint;
  center: WelcomePoint;
  size: number;
  label: number;
  start: number;
  look: Look;
  still: boolean;
}) {
  const tr = useT();
  const n = WELCOME_NODES[i]!;
  const dx = center.x - p.x;
  const dy = center.y - p.y;
  const style = useAnimatedStyle(() => {
    const v = part(t.value, start, 750);
    const go = smooth(Math.min(1, leave.value * 1.8));
    const away = 1 - spring(v) + go;
    return {
      opacity: Math.min(1, v * 2.5) * (1 - go ** 4),
      transform: [
        { translateX: dx * away },
        { translateY: dy * away + (v < 1 || still ? 0 : Math.sin((t.value - start) / 540) * 3.5) },
        { scale: Math.max(0.1, 1 - 0.9 * away) },
        { rotate: `${(1 - out(v)) * -50}deg` },
      ],
    };
  });
  const spark = useAnimatedStyle(() => {
    const v = part(t.value, start + 380, 1500);
    return {
      opacity: Math.min(1, v * 4, (1 - v) * 2.5) * (1 - leave.value),
      transform: [{ translateY: 12 - out(Math.min(1, v * 4)) * 12 - part(v, 0.6, 0.4) * 16 }],
    };
  });
  const box = Math.max(label, size);
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: p.x - box / 2,
          top: p.y - size / 2,
          width: box,
          alignItems: 'center',
        },
        style,
      ]}
    >
      <View
        style={[
          styles.tile,
          { width: size, height: size, borderRadius: size * 0.32, shadowColor: n.colors[1] },
        ]}
      >
        <LinearGradient
          colors={[n.colors[0], n.colors[1]]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: size * 0.32 }]}
        />
        <LinearGradient
          colors={['rgba(255,255,255,0.5)', 'rgba(255,255,255,0)']}
          style={{
            position: 'absolute',
            left: 2,
            right: 2,
            top: 2,
            height: size * 0.42,
            borderRadius: size * 0.3,
          }}
        />
        <Ionicons name={ICONS[n.id]} size={size * 0.48} color="#fff" />
      </View>
      {label ? (
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.1}
          style={[styles.label, { width: label, color: look.soft }]}
        >
          {tr(n.label)}
        </Text>
      ) : null}
      {still || !label ? null : (
        <Animated.View
          style={[
            styles.spark,
            {
              left: box / 2 + size * 0.2,
              top: -size * 0.24,
              backgroundColor: look.glass,
              borderColor: look.edge,
            },
            spark,
          ]}
        >
          <Text maxFontSizeMultiplier={1} style={{ fontSize: 11, lineHeight: 15, color: look.ink }}>
            {SPARKS[i]}
          </Text>
        </Animated.View>
      )}
    </Animated.View>
  );
}
function You({
  t,
  leave,
  stage,
  start,
  user,
}: {
  t: Clock;
  leave: Clock;
  stage: ReturnType<typeof welcomeStage>;
  start: number;
  user: { displayName: string; avatarUrl?: string | null };
}) {
  const { you, photo, center } = stage;
  const dy = center.y - you.y;
  const style = useAnimatedStyle(() => {
    const v = part(t.value, start, 800);
    const go = smooth(Math.min(1, leave.value * 1.8));
    const away = 1 - spring(v) + go;
    return {
      opacity: Math.min(1, v * 2.5) * (1 - go ** 4),
      transform: [{ translateY: dy * away }, { scale: Math.max(0.1, 1 - 0.9 * away) }],
    };
  });
  const spin = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(t.value / 3000) * 360}deg` }],
  }));
  const ring = photo + 10;
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: you.x - ring / 2,
          top: you.y - ring / 2,
          width: ring,
          height: ring,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { borderRadius: ring, overflow: 'hidden' }, spin]}
      >
        <LinearGradient
          colors={['#12825C', '#8FE0B6', '#F5B83D', '#0EA5A0']}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Avatar name={user.displayName} size={photo} uri={user.avatarUrl ?? null} />
    </Animated.View>
  );
}
function Bit({
  t,
  i,
  start,
  stage,
}: {
  t: Clock;
  i: number;
  start: number;
  stage: ReturnType<typeof welcomeStage>;
}) {
  const x = Math.cos(i * 0.42) * (0.25 + at(i) * 0.75) * stage.width * 0.55;
  const up = -stage.height * (0.12 + at(i, 1) * 0.5);
  const down = stage.height * (0.45 + at(i, 2) * 0.5);
  const from = start + 150 + at(i, 4) * 200 + (i % 2) * 900;
  const turn = (at(i, 3) - 0.5) * 1400;
  const style = useAnimatedStyle(() => {
    const v = part(t.value, from, 2400);
    const y = v < 0.35 ? up * out(v / 0.35) : up + (down - up) * ((v - 0.35) / 0.65) ** 2;
    return {
      opacity: v <= 0 ? 0 : Math.min(1, (1 - v) * 5),
      transform: [{ translateX: x * out(v) }, { translateY: y }, { rotate: `${turn * v}deg` }],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: stage.center.x,
          top: stage.center.y,
          width: 7,
          height: 12,
          borderRadius: i % 3 ? 2 : 7,
          backgroundColor: CONFETTI[i % CONFETTI.length]!,
        },
        style,
      ]}
    />
  );
}

// ── words ──

type Look = typeof DARK | typeof LIGHT;

function Piece({
  t,
  start,
  text,
  style,
  hop,
}: {
  t: Clock;
  start: number;
  text: string;
  style: object;
  hop?: number;
}) {
  const anim = useAnimatedStyle(() => {
    const v = part(t.value, start, 520);
    const j = hop ? Math.sin(part(t.value, hop, 460) * Math.PI) : 0;
    return {
      opacity: Math.min(1, v * 1.6),
      transform: [{ translateY: (1 - spring(v)) * 20 - j * 5 }, { scale: 0.7 + 0.3 * spring(v) }],
    };
  });
  return (
    <Animated.View style={anim}>
      <Text maxFontSizeMultiplier={1.15} style={style}>
        {text}
      </Text>
    </Animated.View>
  );
}
/** A sentence, word by word; `{name}` is replaced by `name`, letter by letter in brand colours. */
function Sentence({
  t,
  text,
  name,
  start,
  step = 70,
  size,
  color,
  colors,
  bold,
  max,
}: {
  t: Clock;
  text: string;
  name?: string;
  start: number;
  step?: number;
  size: number;
  color: string;
  colors?: readonly string[];
  bold?: boolean;
  /** Room for the longest word; a very long name gets smaller. */
  max: number;
}) {
  const base = {
    fontFamily: bold ? fonts.bold : fonts.medium,
    fontSize: size,
    lineHeight: Math.round(size * 1.28),
    letterSpacing: bold ? -0.5 : 0,
    color,
  };
  const words = text.split(' ');
  const { dir } = useI18n();
  const rtl = Platform.OS === 'web' ? dir === 'rtl' : I18nManager.isRTL;
  return (
    <View
      accessible
      accessibilityLabel={text.replace('{name}', name ?? '')}
      style={{
        direction: rtl ? 'rtl' : 'ltr',
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        columnGap: size * 0.27,
      }}
    >
      {words.map((word, i) => {
        if (!name || !colors || !word.includes('{name}'))
          return <Piece key={i} t={t} start={start + i * step} text={word} style={base} />;
        const [before, after] = word.split('{name}');
        const letters = canSplitLetters(name) ? [...name] : [name];
        const fit = Math.min(size, max / ([...name].length * 0.62));
        const from = start + 180;
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'baseline' }}>
            {before ? <Piece t={t} start={from} text={before} style={base} /> : null}
            {/* Only left-to-right names are split, so their letters keep that order. */}
            <View style={{ direction: 'ltr', flexDirection: 'row', alignItems: 'baseline' }}>
              {letters.map((c, k) => (
                <Piece
                  key={k}
                  t={t}
                  start={from + k * 45}
                  hop={from + letters.length * 45 + 300 + k * 45}
                  text={c}
                  style={{
                    ...base,
                    fontSize: fit,
                    color: interpolateColor(
                      letters.length > 1 ? k / (letters.length - 1) : 0.5,
                      [0, 0.5, 1],
                      colors as string[],
                    ),
                  }}
                />
              ))}
            </View>
            {after ? (
              <Piece t={t} start={from + letters.length * 45} text={after} style={base} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
/** One of the three texts under the picture; fades out before the next comes in. */
function Lines({
  t,
  leave,
  until,
  children,
}: {
  t: Clock;
  leave: Clock;
  until: number | null;
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const go = until === null ? 0 : part(t.value, until - 320, 300);
    return {
      opacity: (1 - go) * (1 - Math.min(1, leave.value * 3)),
      transform: [{ translateY: -18 * go }],
    };
  });
  return <Animated.View style={[styles.lines, style]}>{children}</Animated.View>;
}

export interface WelcomeShowProps {
  first: boolean;
  /** Asked once, when the greeting is about to appear: what is known by then. */
  plan: () => WelcomePlan;
  user: { displayName: string; avatarUrl?: string | null };
  season?: SeasonDef | null;
  calm: boolean;
  dark: boolean;
  sound: boolean;
  onSound: (on: boolean) => void;
  onDone: () => void;
}

export const WelcomeShow = memo(function WelcomeShow(props: WelcomeShowProps) {
  const { first, user, season, calm, dark, sound, onSound } = props;
  const tr = useT();
  const insets = useSafeAreaInsets();
  const { width: w, height: h } = useWindowDimensions();
  const stage = useMemo(() => welcomeStage(w, h), [w, h]);
  const look: Look = dark ? DARK : LIGHT;
  const early = WELCOME_TIMELINES[first && !calm ? 'first' : 'returning'];
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const [plan, setPlan] = useState<WelcomePlan | null>(() => (calm ? props.plan() : null));
  const time = calm ? early : WELCOME_TIMELINES[plan?.variant ?? (first ? 'first' : 'returning')];
  // The still version is this same picture with the clock stopped where everything is in place.
  const t = useSharedValue(calm ? early.exit : 0);
  const leave = useSharedValue(0);
  const shown = useSharedValue(calm ? 0 : 1);
  const [leaving, setLeaving] = useState<'end' | 'skip' | null>(null);
  const skip = useCallback(() => setLeaving((l) => l ?? 'skip'), []);

  useEffect(() => {
    const steady = { easing: Easing.linear, reduceMotion: ReduceMotion.Never } as const;
    if (calm) shown.value = withTiming(1, { ...steady, duration: 350 });
    else t.value = withTiming(12_000, { ...steady, duration: 12_000 });
    return () => {
      cancelAnimation(t);
      cancelAnimation(shown);
    };
  }, [calm, shown, t]);
  useEffect(() => {
    if (calm) return;
    const id = setTimeout(() => setPlan(latest.current.plan()), early.greet);
    return () => clearTimeout(id);
  }, [calm, early.greet]);
  const planned = plan !== null;
  useEffect(() => {
    if (!planned) return;
    const id = setTimeout(
      () => setLeaving((l) => l ?? 'end'),
      calm ? WELCOME_CALM_MS - 400 : time.exit - time.greet,
    );
    return () => clearTimeout(id);
  }, [planned, calm, time.exit, time.greet]);
  const quick = leaving === 'skip' || calm;
  const goMs = quick ? WELCOME_SKIP_MS : time.end - time.exit;
  useEffect(() => {
    if (!leaving) return;
    const config = { duration: goMs, reduceMotion: ReduceMotion.Never };
    if (quick) shown.value = withTiming(0, config);
    else leave.value = withTiming(1, { ...config, easing: Easing.linear });
    const id = setTimeout(() => latest.current.onDone(), goMs + 20);
    return () => clearTimeout(id);
  }, [leaving, goMs, quick, leave, shown]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      skip();
      return true;
    });
    return () => sub.remove();
  }, [skip]);

  const top = Math.max(insets.top, Math.round((h - stage.height - stage.words) / 2));
  const cy = top + stage.center.y;
  // Leaving: the camera flies into the logo while a ring of light opens over the app.
  const root = useAnimatedStyle(() => {
    const v = part(leave.value, 0.45, 0.55);
    return { opacity: shown.value * (1 - v * v), transform: [{ scale: 1 + v * 0.35 }] };
  });
  const logo = useAnimatedStyle(() => {
    const v = smooth(part(leave.value, 0.25, 0.6));
    return { opacity: 1 - part(leave.value, 0.5, 0.3), transform: [{ scale: 1 + v * 1.8 }] };
  });
  const links = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, leave.value * 3) }));
  const portal = useAnimatedStyle(() => {
    const v = part(leave.value, 0.35, 0.65);
    return { opacity: v <= 0 ? 0 : 1 - v * 0.8, transform: [{ scale: 0.1 + v * v * 7 }] };
  });
  const bar = useAnimatedStyle(() => ({
    transform: [{ translateX: -w * (1 - part(t.value, 0, time.end)) }],
  }));
  const ringSize = Math.max(w, h) * 0.24;
  const party = !calm && (plan?.variant === 'birthday' || plan?.variant === 'achievement');
  const text = Math.min(w - 40, 720);
  const big = Math.min(46, Math.max(27, w * 0.075));
  const small = Math.min(20, Math.max(15, w * 0.041));
  return (
    <Animated.View
      testID="welcome-greeting"
      // The picture is the same in right-to-left languages; only the sentences turn.
      style={[StyleSheet.absoluteFill, { zIndex: 100, overflow: 'hidden', direction: 'ltr' }, root]}
      pointerEvents={leaving ? 'none' : 'auto'}
    >
      <LinearGradient colors={look.sky} style={StyleSheet.absoluteFill} />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {[0, 1, 2].map((i) => (
          <Aurora key={i} t={t} i={i} w={w} h={h} opacity={look.aurora} />
        ))}
        {calm
          ? null
          : [0, 1, 2, 3].map((i) => <Trail key={i} t={t} i={i} w={w} h={h} color={look.line} />)}
        {calm
          ? null
          : Array.from({ length: 22 }, (_, i) => (
              <Dust key={i} t={t} i={i} w={w} h={h} color={look.line} />
            ))}
      </View>
      {season ? (
        <SeasonScene
          season={season}
          motion={calm ? 'off' : 'full'}
          width={w}
          height={h}
          top={insets.top}
        />
      ) : null}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={skip}
        accessibilityRole="button"
        accessibilityLabel={tr('Skip')}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top,
          left: (w - stage.width) / 2,
          width: stage.width,
          height: stage.height,
        }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Animated.View style={[StyleSheet.absoluteFill, links]}>
          <Svg width={stage.width} height={stage.height} style={{ overflow: 'visible' }}>
            <G>
              <Orbit t={t} start={early.nodes - 350} stage={stage} />
              {stage.nodes.map((p, i) => (
                <Link
                  key={i}
                  t={t}
                  from={stage.center}
                  to={p}
                  start={early.nodes + i * early.nodeGap - 220}
                  color={look.line}
                  still={calm}
                />
              ))}
              <Link
                t={t}
                from={stage.center}
                to={stage.you}
                start={early.greet}
                color={look.line}
                still={calm}
              />
            </G>
          </Svg>
        </Animated.View>
        {stage.nodes.map((p, i) => (
          <Node
            key={i}
            t={t}
            leave={leave}
            i={i}
            p={p}
            center={stage.center}
            size={stage.node}
            label={stage.label}
            start={early.nodes + i * early.nodeGap}
            look={look}
            still={calm}
          />
        ))}
        {plan ? <You t={t} leave={leave} stage={stage} start={early.greet} user={user} /> : null}
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: stage.center.x - stage.logo / 2,
              top: stage.center.y - stage.logo / 2,
            },
            logo,
          ]}
        >
          <LightLogo t={t} size={stage.logo} land={early.logo} w={w} h={h} still={calm} />
        </Animated.View>
        {party
          ? Array.from({ length: 36 }, (_, i) => (
              <Bit key={i} t={t} i={i} start={time.greet} stage={stage} />
            ))
          : null}
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: top + stage.height,
          left: 0,
          right: 0,
          height: stage.words,
        }}
        accessibilityLiveRegion="polite"
      >
        {early.brand !== null ? (
          <Lines t={t} leave={leave} until={early.greet}>
            <Sentence
              t={t}
              text={tr('Welcome to {name}')}
              name="SampConnect"
              start={early.brand}
              size={big}
              color={look.ink}
              colors={look.name}
              bold
              max={text}
            />
            <Sentence
              t={t}
              text={tr('Connect. Communicate. Collaborate. Celebrate.')}
              start={early.brand + 750}
              step={190}
              size={small}
              color={look.soft}
              max={text}
            />
          </Lines>
        ) : null}
        {plan ? (
          <Lines t={t} leave={leave} until={time.finale}>
            <Sentence
              t={t}
              text={welcomeHello(plan, tr)}
              name={plan.first}
              start={early.greet + 40}
              size={big}
              color={look.ink}
              colors={look.name}
              bold
              max={text}
            />
            <Sentence
              t={t}
              text={
                first && calm ? tr('Your space. Your people. Your SampConnect.') : tr(plan.line)
              }
              start={early.greet + 650}
              size={small}
              color={look.soft}
              max={text}
            />
            {plan.chip ? (
              <View style={[styles.chip, { backgroundColor: look.glass, borderColor: look.edge }]}>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.15}
                  style={{
                    fontFamily: fonts.semibold,
                    fontSize: 14,
                    lineHeight: 20,
                    color: look.ink,
                  }}
                >
                  {plan.chip.emoji} {plan.chip.text}
                </Text>
              </View>
            ) : null}
          </Lines>
        ) : null}
        {plan && time.finale !== null ? (
          <Lines t={t} leave={leave} until={null}>
            <Sentence
              t={t}
              text={tr('Your space. Your people. Your SampConnect.')}
              start={time.finale + 100}
              step={110}
              size={big * 0.86}
              color={look.ink}
              bold
              max={text}
            />
          </Lines>
        ) : null}
      </View>
      {calm ? null : (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              left: w / 2 - ringSize / 2,
              top: cy - ringSize / 2,
              width: ringSize,
              height: ringSize,
              borderRadius: ringSize,
              borderWidth: 9,
              borderColor: '#FFD36E',
            },
            portal,
          ]}
        />
      )}
      <View style={[styles.controls, { top: insets.top + 12, end: 14 + insets.right }]}>
        <Pressable
          onPress={() => onSound(!sound)}
          hitSlop={6}
          accessibilityRole="switch"
          accessibilityState={{ checked: sound }}
          accessibilityLabel={tr('Welcome sound')}
          testID="welcome-sound"
          style={[styles.control, { backgroundColor: look.glass, borderColor: look.edge }]}
        >
          <Ionicons name={sound ? 'volume-high' : 'volume-mute'} size={17} color={look.ink} />
        </Pressable>
        <Pressable
          onPress={skip}
          hitSlop={6}
          accessibilityRole="button"
          testID="welcome-skip"
          style={[styles.control, { backgroundColor: look.glass, borderColor: look.edge }]}
        >
          <Text
            maxFontSizeMultiplier={1.15}
            style={{ fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: look.ink }}
          >
            {tr('Skip')}
          </Text>
        </Pressable>
      </View>
      {calm ? null : (
        <Animated.View style={[styles.bar, bar]} pointerEvents="none">
          <LinearGradient
            colors={['#0F6B4F', '#34D399', '#F5B83D']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ flex: 1 }}
          />
        </Animated.View>
      )}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  comet: {
    position: 'absolute',
    left: -8,
    top: -8,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFE08F',
    shadowColor: '#F5B83D',
    shadowOpacity: 1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  burst: { position: 'absolute', left: -3, top: -3, width: 6, height: 6, borderRadius: 3 },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
  },
  label: {
    marginTop: 4,
    textAlign: 'center',
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 15,
  },
  spark: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 11,
    borderBottomLeftRadius: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  lines: {
    position: 'absolute',
    left: 20,
    right: 20,
    top: 14,
    alignItems: 'center',
    gap: 6,
  },
  chip: {
    marginTop: 4,
    maxWidth: '100%',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: StyleSheet.hairlineWidth,
  },
  controls: { position: 'absolute', flexDirection: 'row', gap: 8 },
  control: {
    minWidth: 42,
    height: 38,
    paddingHorizontal: 13,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 },
});
