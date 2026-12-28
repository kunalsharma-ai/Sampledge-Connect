import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeProvider';

/** The pictures of Trust & Safety: the same drawings as on the web and in the emails. */
const TRIANGLE =
  'M60 10c5 0 9 2.6 11.4 6.9l38 67.5c5 9-1.4 20-11.7 20H22.3c-10.3 0-16.7-11-11.7-20l38-67.5C51 12.6 55 10 60 10Z';
const SHIELD =
  'M60 8c14 9.6 28 13.6 42 14.6v31c0 25-17 42-42 52-25-10-42-27-42-52v-31c14-1 28-5 42-14.6Z';

const Fill = ({ id, colors: [a, b, c] }: { id: string; colors: [string, string, string] }) => (
  <Defs>
    <LinearGradient id={id} x1="0.15" y1="0" x2="0.75" y2="1">
      <Stop offset="0" stopColor={a} />
      <Stop offset="0.52" stopColor={b} />
      <Stop offset="1" stopColor={c} />
    </LinearGradient>
  </Defs>
);
const RED: [string, string, string] = ['#ff9aa0', '#e92d4c', '#8a0d2a'];
const AMBER: [string, string, string] = ['#ffe39a', '#f5a71c', '#9a5c05'];
const ORANGE: [string, string, string] = ['#ffc29a', '#f56a1c', '#9a3405'];
const GREEN: [string, string, string] = ['#8df0c0', '#16b37a', '#056142'];

export type HazardTone = 'red' | 'orange' | 'amber';
export function HazardSign({ size = 116, tone = 'red' }: { size?: number; tone?: HazardTone }) {
  const colors = { red: RED, orange: ORANGE, amber: AMBER }[tone];
  const id = `hz-${tone}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Fill id={id} colors={colors} />
      <Path d={TRIANGLE} fill={colors[2]} transform="translate(0 6)" />
      <Path d={TRIANGLE} fill={`url(#${id})`} stroke="#fff" strokeWidth={4} />
      <Path
        d="M60 18c2.6 0 4.7 1.3 6 3.5l24 42.5C74 56 46 56 30 64l24-42.5c1.3-2.2 3.4-3.5 6-3.5Z"
        fill="#fff"
        opacity={0.24}
      />
      <Path d="M60 40v27" stroke="#fff" strokeWidth={10} strokeLinecap="round" />
      <Circle cx={60} cy={86} r={6.5} fill="#fff" />
    </Svg>
  );
}

export function LockShield({ size = 132, open = false }: { size?: number; open?: boolean }) {
  const colors = open ? GREEN : RED;
  const id = open ? 'ls-green' : 'ls-red';
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Fill id={id} colors={colors} />
      <Path d={SHIELD} fill={colors[2]} transform="translate(0 5)" />
      <Path d={SHIELD} fill={`url(#${id})`} stroke="#fff" strokeWidth={4} strokeLinejoin="round" />
      <Path
        d="M60 14c11 7.5 23 11 36 12.5V52C74 44 46 44 24 52V26.5C37 25 49 21.5 60 14Z"
        fill="#fff"
        opacity={0.22}
      />
      {open ? (
        <Path
          d="m42 56 13 13 25-27"
          fill="none"
          stroke="#fff"
          strokeWidth={10}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <>
          <Path
            d="M47 52v-8a13 13 0 0 1 26 0v8"
            fill="none"
            stroke="#fff"
            strokeWidth={7}
            strokeLinecap="round"
          />
          <Rect x={38} y={50} width={44} height={33} rx={8} fill="#fff" />
          <Circle cx={60} cy={64} r={4.5} fill={colors[2]} />
          <Path d="M60 65v8" stroke={colors[2]} strokeWidth={4} strokeLinecap="round" />
        </>
      )}
    </Svg>
  );
}

/** Slow rings around a picture. Still for people who prefer less motion. */
export function Pulse({
  color,
  size,
  children,
}: {
  color: string;
  size: number;
  children: React.ReactNode;
}) {
  const { motion } = useTheme();
  const still = !motion.base;
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration: 3000,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [v, still]);
  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: size,
            borderWidth: 2,
            borderColor: color,
            opacity: still ? 0.3 : v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
            transform: [
              {
                scale: still ? 1 : v.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1.2] }),
              },
            ],
          },
        ]}
      />
      {children}
    </View>
  );
}
const styles = StyleSheet.create({ center: { alignItems: 'center', justifyContent: 'center' } });

const BLUE: [string, string, string] = ['#a5d0ff', '#2f7ff0', '#0a3a8a'];
const SHIELD_TONES = { red: RED, amber: AMBER, blue: BLUE };

/** The sign of the security gate (docs/security.md): a warning, a caught bug, or a running scan. */
export function WarnShield({
  size = 124,
  tone,
  sign,
}: {
  size?: number;
  tone: keyof typeof SHIELD_TONES;
  sign: 'warning' | 'bug' | 'scan';
}) {
  const colors = SHIELD_TONES[tone];
  const id = `ws-${tone}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Fill id={id} colors={colors} />
      <Path d={SHIELD} fill={colors[2]} transform="translate(0 5)" />
      <Path d={SHIELD} fill={`url(#${id})`} stroke="#fff" strokeWidth={4} strokeLinejoin="round" />
      <Path
        d="M60 14c11 7.5 23 11 36 12.5V52C74 44 46 44 24 52V26.5C37 25 49 21.5 60 14Z"
        fill="#fff"
        opacity={0.22}
      />
      {sign === 'warning' ? (
        <>
          <Path d="M60 32v26" stroke="#fff" strokeWidth={10} strokeLinecap="round" />
          <Circle cx={60} cy={76} r={6.5} fill="#fff" />
        </>
      ) : sign === 'bug' ? (
        <>
          <Path
            d="M52 40l-6-8M68 40l6-8M46 52l-13-5M74 52l13-5M46 62H32M74 62h14M48 71l-11 8M72 71l11 8"
            stroke="#fff"
            strokeWidth={5}
            strokeLinecap="round"
          />
          <Ellipse cx={60} cy={59} rx={13} ry={17} fill="#fff" />
          <Path d="M60 45v29" stroke={colors[1]} strokeWidth={3} />
        </>
      ) : (
        <>
          <Rect x={22} y={52} width={76} height={5} rx={2.5} fill="#fff" />
          <Rect x={24} y={57} width={72} height={20} fill="#fff" opacity={0.18} />
        </>
      )}
    </Svg>
  );
}

/** Hazard tape along the top of a warning. It moves slowly, and stands still with less motion. */
export function HazardTape({ color }: { color: string }) {
  const { motion } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!motion.base) return;
    const loop = Animated.loop(
      Animated.timing(x, {
        toValue: 1,
        duration: 2400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [x, motion.base]);
  return (
    <View style={{ height: 14, overflow: 'hidden', alignSelf: 'stretch' }}>
      <Animated.View
        style={{
          transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) }],
        }}
      >
        <Svg width={560} height={14}>
          {Array.from({ length: 15 }, (_, i) => (
            <Path key={i} d={`M${i * 40} 14 l14 -14 h20 l-14 14 Z`} fill={color} />
          ))}
        </Svg>
      </Animated.View>
    </View>
  );
}
