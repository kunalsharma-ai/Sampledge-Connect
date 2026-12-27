import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { ChatSide } from '@sampledge/contracts';
import { sideColors } from '../lib/appChats';
import { useTheme } from '../theme/ThemeProvider';
import { SideTile } from './ChatDock';

const BURST_MS = 900;
const LOGO = 92;
const SPARKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6;
  const far = i % 2 ? 150 : 108;
  return { dx: Math.sin(a) * far, dy: -Math.cos(a) * far };
});

let play: ((side: ChatSide) => void) | null = null;
/** Plays the burst of a side over the chat (docs/app-chats.md → The switch). Only for the person's own tap. */
export const playSideBurst = (side: ChatSide) => play?.(side);

/**
 * After a tap on the app switch, as on the web: the app's logo lands in the middle of the chat, a ring opens around it
 * and sparks in the app's colours fly out. It is drawn over the whole app, because the chat below it is replaced by the
 * other side's while it plays. Nothing with reduced motion. Touches pass through.
 */
export function SideBurst() {
  const { reducedMotion } = useTheme();
  const { width, height } = useWindowDimensions();
  const [on, setOn] = useState<{ side: ChatSide; n: number } | null>(null);
  const p = useRef(new Animated.Value(0)).current;
  const reduced = useRef(reducedMotion);
  reduced.current = reducedMotion;

  useEffect(() => {
    play = (side) => {
      if (!reduced.current) setOn((cur) => ({ side, n: (cur?.n ?? 0) + 1 }));
    };
    return () => {
      play = null;
    };
  }, []);
  // The clock starts once the picture is on screen (see SideTransition).
  useEffect(() => {
    if (!on) return;
    p.setValue(0);
    const anim = Animated.timing(p, {
      toValue: 1,
      duration: BURST_MS,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    anim.start(({ finished }) => finished && setOn((cur) => (cur?.n === on.n ? null : cur)));
    return () => anim.stop();
  }, [on, p]);

  if (!on) return null;
  const [from, to] = sideColors(on.side);
  const at = (inputRange: number[], outputRange: number[]) =>
    p.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
  return (
    <View
      key={on.n}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
      testID="side-burst"
    >
      <View style={{ position: 'absolute', left: width / 2, top: height * 0.44 }}>
        <Animated.View
          style={{
            position: 'absolute',
            left: -80,
            top: -80,
            width: 160,
            height: 160,
            borderRadius: 80,
            borderWidth: 4,
            borderColor: from,
            opacity: at([0.1, 0.2, 0.75], [0, 0.9, 0]),
            transform: [{ scale: at([0.1, 0.75], [0.35, 1.5]) }],
          }}
        />
        {SPARKS.map((s, i) => (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              left: -4,
              top: -4,
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: i % 3 === 2 ? '#fbbf24' : i % 3 ? to : from,
              opacity: at([0.15, 0.28, 0.6, 0.88], [0, 1, 1, 0]),
              transform: [
                { translateX: at([0.15, 0.4, 0.88], [0, s.dx * 0.7, s.dx]) },
                { translateY: at([0.15, 0.4, 0.88], [0, s.dy * 0.7, s.dy]) },
                { scale: at([0.15, 0.4, 0.88], [0.5, 1.2, 0.5]) },
              ],
            }}
          />
        ))}
        <Animated.View
          style={{
            position: 'absolute',
            left: -LOGO / 2,
            top: -LOGO / 2,
            borderRadius: LOGO * 0.3,
            backgroundColor: '#fff',
            shadowColor: from,
            shadowOpacity: 0.45,
            shadowRadius: 18,
            shadowOffset: { width: 0, height: 8 },
            elevation: 10,
            opacity: at([0, 0.16, 0.74, 1], [0, 1, 1, 0]),
            transform: [
              { scale: at([0, 0.34, 0.52, 0.74, 1], [0.2, 1.16, 1, 1, 1.45]) },
              {
                rotate: p.interpolate({
                  inputRange: [0, 0.34, 0.52, 1],
                  outputRange: ['-35deg', '6deg', '0deg', '0deg'],
                }),
              },
            ],
          }}
        >
          <SideTile side={on.side} size={LOGO} />
        </Animated.View>
      </View>
    </View>
  );
}
