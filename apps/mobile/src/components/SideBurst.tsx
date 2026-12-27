import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { ChatSide } from '@sampledge/contracts';
import { sideColors, sideName } from '../lib/appChats';
import { useTheme } from '../theme/ThemeProvider';
import { SideTile } from './ChatDock';
import { Text } from './Text';

const BURST_MS = 760;
const LOGO = 92;
const SPARKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6;
  const far = i % 2 ? 168 : 132;
  return { dx: Math.sin(a) * far, dy: -Math.cos(a) * far };
});

/* Whether the logo plays now: the chat keeps its messages back until it is over (HiddenInBurst). */
let playing = false;
let over: ReturnType<typeof setTimeout> | null = null;
const watchers = new Set<() => void>();
function setPlaying(on: boolean) {
  if (over) clearTimeout(over);
  // Whatever happens to the animation, the messages come back.
  over = on ? setTimeout(() => setPlaying(false), BURST_MS + 500) : null;
  if (playing === on) return;
  playing = on;
  watchers.forEach((fn) => fn());
}
const usePlaying = () =>
  useSyncExternalStore(
    (fn) => {
      watchers.add(fn);
      return () => void watchers.delete(fn);
    },
    () => playing,
  );

/** What must not lie under the big logo: gone while it plays, then rising in. */
export function HiddenInBurst({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const hidden = usePlaying();
  const p = useRef(new Animated.Value(hidden ? 0 : 1)).current;
  useEffect(() => {
    const anim = Animated.timing(p, {
      toValue: hidden ? 0 : 1,
      duration: hidden ? 110 : 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [hidden, p]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: p,
          transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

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
      if (reduced.current) return;
      setPlaying(true);
      setOn((cur) => ({ side, n: (cur?.n ?? 0) + 1 }));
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
    anim.start(({ finished }) => {
      if (!finished) return;
      setPlaying(false);
      setOn((cur) => (cur?.n === on.n ? null : cur));
    });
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
      <View style={{ position: 'absolute', left: width / 2, top: height * 0.5 }}>
        <Animated.View
          style={{
            position: 'absolute',
            left: -115,
            top: -115,
            width: 230,
            height: 230,
            borderRadius: 115,
            borderWidth: 4,
            borderColor: from,
            opacity: at([0.1, 0.2, 0.75], [0, 0.9, 0]),
            transform: [{ scale: at([0.1, 0.75], [0.6, 1.25]) }],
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
                { translateX: at([0.15, 0.4, 0.88], [s.dx * 0.4, s.dx * 0.8, s.dx]) },
                { translateY: at([0.15, 0.4, 0.88], [s.dy * 0.4, s.dy * 0.8, s.dy]) },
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
            opacity: at([0.12, 0.3, 0.82, 1], [0, 1, 1, 0]),
            transform: [
              { scale: at([0.12, 0.42, 0.58, 0.82, 1], [0.3, 1.1, 1, 1, 0.9]) },
              {
                rotate: p.interpolate({
                  inputRange: [0.12, 0.42, 0.58, 1],
                  outputRange: ['-35deg', '6deg', '0deg', '0deg'],
                }),
              },
            ],
          }}
        >
          <SideTile side={on.side} size={LOGO} />
        </Animated.View>
        <Animated.View
          style={{
            position: 'absolute',
            left: -width / 2,
            width,
            top: LOGO / 2 + 16,
            alignItems: 'center',
            opacity: at([0.25, 0.45, 0.82, 1], [0, 1, 1, 0]),
          }}
        >
          <View
            style={{
              backgroundColor: from,
              borderRadius: 999,
              paddingHorizontal: 14,
              paddingVertical: 4,
            }}
          >
            <Text variant="label" numberOfLines={1} style={{ color: '#fff', fontWeight: '700' }}>
              {sideName(on.side)}
            </Text>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}
