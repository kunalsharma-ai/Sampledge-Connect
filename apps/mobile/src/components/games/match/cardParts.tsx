import { Ionicons } from '@expo/vector-icons';
import type { GameOutcomeKind, MyGamingProfile } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { SampCoin } from '../../coin/SampCoin';
import { Text } from '../../Text';

/** One number on the card. */
export interface CardStat {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  value: React.ReactNode;
}
/** What the cards of Your Games and Brain Arena draw; the same as on the web. */
export interface CardView {
  me: MyGamingProfile;
  rank: MyGamingProfile['card']['games'];
  place: number | null;
  /** 0-1 of the way to the next rank. */
  progress: number;
  standing: string;
  stats: CardStat[];
  onOpen?: () => void;
}

/**
 * 0 to 1 again and again, on the device's own animation thread; stands at `still` with reduced
 * motion. `back` goes there and back instead of starting over.
 */
export function useLoop(ms: number, { back = false, still = 0, wait = 0 } = {}): Animated.Value {
  const { reducedMotion } = useTheme();
  const t = useRef(new Animated.Value(still)).current;
  useEffect(() => {
    if (reducedMotion) return t.setValue(still);
    t.setValue(0);
    const go = (toValue: number) =>
      Animated.timing(t, {
        toValue,
        duration: ms,
        easing: back ? Easing.inOut(Easing.sin) : Easing.linear,
        useNativeDriver: true,
      });
    const loop = Animated.loop(back ? Animated.sequence([go(1), go(0)]) : go(1));
    const timer = setTimeout(() => loop.start(), wait);
    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, [t, ms, back, still, wait, reducedMotion]);
  return t;
}

/** Comes in once, a little later for each `i`. */
export function Enter({
  i = 0,
  style,
  children,
  testID,
}: {
  i?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  testID?: string;
}) {
  const { reducedMotion } = useTheme();
  const t = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reducedMotion) return t.setValue(1);
    const a = Animated.spring(t, {
      toValue: 1,
      delay: 120 + i * 70,
      friction: 7,
      tension: 60,
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [t, i, reducedMotion]);
  return (
    <Animated.View
      testID={testID}
      style={[
        style,
        {
          opacity: t.interpolate({
            inputRange: [0, 0.6],
            outputRange: [0, 1],
            extrapolate: 'clamp',
          }),
          transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Turns round and round. */
export function Turning({
  ms,
  reverse,
  style,
  children,
}: {
  ms: number;
  reverse?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const t = useLoop(ms);
  const rotate = t.interpolate({
    inputRange: [0, 1],
    outputRange: reverse ? ['360deg', '0deg'] : ['0deg', '360deg'],
  });
  return (
    <Animated.View pointerEvents="none" style={[style, { transform: [{ rotate }] }]}>
      {children}
    </Animated.View>
  );
}

/** Rolls to a new value, from the one that was there. */
export function Rolling({
  to,
  end = '',
  style,
}: {
  to: number;
  end?: string;
  style?: StyleProp<TextStyle>;
}) {
  const { reducedMotion } = useTheme();
  const [v, setV] = useState(reducedMotion ? to : 0);
  const at = useRef(v);
  useEffect(() => {
    const from = at.current;
    if (reducedMotion || from === to) {
      at.current = to;
      setV(to);
      return;
    }
    let n = 0;
    const id = setInterval(() => {
      const k = Math.min(1, ++n / 18);
      at.current = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      setV(at.current);
      if (k === 1) clearInterval(id);
    }, 45);
    return () => clearInterval(id);
  }, [to, reducedMotion]);
  return (
    <Text variant="heading" style={style} numberOfLines={1}>
      {v.toLocaleString('en-IN')}
      {end}
    </Text>
  );
}

const FORM = {
  win: ['W', 'Won', '#34d399', '#022c22'],
  loss: ['L', 'Lost', '#fda4af', '#4c0519'],
  draw: ['D', 'Draw', '#cbd5e1', '#0f172a'],
  left: ['L', 'Left', '#fda4af', '#4c0519'],
} as const;

/** The last matches, the newest first. */
export function Form({ form }: { form: readonly GameOutcomeKind[] }) {
  return (
    <View style={styles.form} testID="gamer-form">
      {form.map((f, i) => (
        <Enter key={i} i={i + 3}>
          <View
            accessible
            accessibilityLabel={FORM[f][1]}
            style={[styles.chip, { backgroundColor: FORM[f][2] }]}
          >
            <Text style={[styles.chipText, { color: FORM[f][3] }]}>{FORM[f][0]}</Text>
          </View>
        </Enter>
      ))}
    </View>
  );
}

/** Your SampCoins, in gold, with a light that passes over them. */
export function Coins({ coins }: { coins: number }) {
  const t = useLoop(4200);
  return (
    <LinearGradient
      colors={['#fde68a', '#fbbf24', '#fb923c']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.coins}
      testID="gamer-coins"
    >
      <SampCoin size={24} />
      <Rolling to={coins} style={styles.coinText} />
      <Text variant="meta" style={styles.coinText} numberOfLines={1}>
        SampCoins
      </Text>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.pass,
          {
            transform: [
              {
                translateX: t.interpolate({
                  inputRange: [0, 0.35, 1],
                  outputRange: [-70, 260, 260],
                }),
              },
            ],
          },
        ]}
      >
        <LinearGradient
          colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.7)', 'rgba(255,255,255,0)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  form: { flexDirection: 'row', gap: 4 },
  chip: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 11, lineHeight: 15 },
  coins: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderRadius: 99,
    paddingVertical: 4,
    paddingLeft: 6,
    paddingRight: 12,
    overflow: 'hidden',
  },
  coinText: { color: '#451a03' },
  pass: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 60 },
});
