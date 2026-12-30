import { artShade, medalTone, prizeArt, type Outcome } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Defs, G, Path, RadialGradient, Stop, Circle } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { Sides, draw } from './GameArt';

/** Twelve rays of light around the middle of a box of 200 × 200. */
const RAYS = Array.from({ length: 12 }, (_, i) => {
  const at = (d: number) => {
    const a = ((i * 30 + d) * Math.PI) / 180;
    return `${(100 + 98 * Math.cos(a)).toFixed(1)},${(100 + 98 * Math.sin(a)).toFixed(1)}`;
  };
  return `M100,100 L${at(-5)} L${at(5)} Z`;
}).join(' ');

/** The cup, the medal or the two coins of a finished game (the web's game-art.tsx draws the same). */
export function Prize({ outcome, size = 128 }: { outcome: Outcome; size?: number }) {
  const { reducedMotion } = useTheme();
  const p = prizeArt(outcome);
  const [come] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [swing] = useState(() => new Animated.Value(0));
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reducedMotion) return;
    const go = (v: Animated.Value, toValue: number, duration: number, easing = Easing.inOut(Easing.sin)) => Animated.timing(v, { toValue, duration, easing, useNativeDriver: true }); // prettier-ignore
    const all = Animated.parallel([
      Animated.spring(come, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }),
      Animated.loop(
        Animated.sequence([go(swing, 1, 1100), go(swing, -1, 2200), go(swing, 0, 1100)]),
      ),
      Animated.loop(go(turn, 1, 18_000, Easing.linear)),
    ]);
    all.start();
    return () => all.stop();
  }, [come, swing, turn, reducedMotion]);
  const box = size * 1.44;
  return (
    <View
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`prize-${outcome}`}
    >
      <Animated.View
        style={{
          position: 'absolute',
          width: box,
          height: box,
          transform: [
            { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
          ],
        }}
      >
        <Svg width={box} height={box} viewBox="0 0 200 200">
          <Defs>
            <RadialGradient
              id={`prize-${outcome}`}
              cx="100"
              cy="100"
              r="98"
              gradientUnits="userSpaceOnUse"
            >
              <Stop offset="0.2" stopColor={p.glow} stopOpacity={0.55} />
              <Stop offset="1" stopColor={p.glow} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          {outcome === 'win' ? (
            <Path d={RAYS} fill={`url(#prize-${outcome})`} />
          ) : (
            <Circle cx={100} cy={100} r={98} fill={`url(#prize-${outcome})`} />
          )}
        </Svg>
      </Animated.View>
      <Animated.View
        style={{
          opacity: come.interpolate({
            inputRange: [0, 0.4],
            outputRange: [0, 1],
            extrapolate: 'clamp',
          }),
          transform: [
            { perspective: 600 },
            { translateY: come.interpolate({ inputRange: [0, 1], outputRange: [-50, 0] }) },
            { scale: come.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
            {
              rotateY: swing.interpolate({ inputRange: [-1, 1], outputRange: ['-24deg', '24deg'] }),
            },
          ],
        }}
      >
        <Svg width={size} height={size} viewBox="-4 -4 128 134">
          <Sides shapes={p.side} depth={[6, 4.5, 3, 1.5]} />
          <G>{p.shapes.map(draw)}</G>
        </Svg>
      </Animated.View>
    </View>
  );
}

/** A badge as a medallion with a rim, a thickness and a shine. */
export function Medal({ id, emoji, size = 44 }: { id: string; emoji: string; size?: number }) {
  const t = medalTone(id);
  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View
      style={{ width: size, height: size + 4 }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[round, { position: 'absolute', top: 4, backgroundColor: '#0F172A' }]} />
      <View style={[round, { position: 'absolute', top: 2.5, backgroundColor: t.rim }]} />
      <LinearGradient
        colors={[t.light, t.face, t.rim]}
        locations={[0, 0.5, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={[
          round,
          { borderWidth: 3, borderColor: t.rim, alignItems: 'center', justifyContent: 'center' },
        ]}
      >
        <Text style={{ fontSize: size * 0.44, lineHeight: size * 0.62 }}>{emoji}</Text>
      </LinearGradient>
    </View>
  );
}

/** A brain game's sign on a block with a side, like the web's .sc-brain-block. */
export function Block({
  emoji,
  colors,
  size = 48,
}: {
  emoji: string;
  colors: readonly [string, string];
  size?: number;
}) {
  // prettier-ignore
  const face = { width: size, height: size, borderRadius: size * 0.27 };
  return (
    <View style={{ width: size + 5, height: size + 5 }}>
      {[5, 3.5, 2].map((d) => (
        <View
          key={d}
          style={[
            face,
            { position: 'absolute', left: d, top: d, backgroundColor: artShade(colors[0], d > 4 ? -0.6 : -0.4) }, // prettier-ignore
          ]}
        />
      ))}
      <LinearGradient
        colors={['#FFFFFF', artShade(colors[1], 0.62)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[face, { alignItems: 'center', justifyContent: 'center' }]}
      >
        <Text style={{ fontSize: size * 0.52, lineHeight: size * 0.7, color: '#0F172A' }}>
          {emoji}
        </Text>
      </LinearGradient>
    </View>
  );
}
