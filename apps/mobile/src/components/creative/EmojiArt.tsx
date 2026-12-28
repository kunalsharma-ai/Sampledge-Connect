import {
  emojiArtPath,
  emojiArtWords,
  type EmojiArtMessage,
  type EmojiArtStyle,
  type EmojiEffect,
} from '@sampledge/contracts';
import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { useWorkspace } from '../../state/AppProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

/**
 * One emoji as its 3D or animated picture (docs/creative-studio.md), kept on the phone once
 * seen. The plain emoji shows when the picture can't load; with reduced motion an animated
 * emoji shows its still 3D picture.
 */
export function EmojiArt({
  emoji,
  style,
  size,
}: {
  emoji: string;
  style: EmojiArtStyle;
  size: number;
}) {
  const { engine } = useWorkspace();
  const { motion } = useTheme();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [emoji, style]);
  if (failed)
    return (
      <View style={[styles.center, { width: size, height: size }]}>
        <Text style={{ fontSize: size * 0.72, lineHeight: size }}>{emoji}</Text>
      </View>
    );
  return (
    <Image
      source={{ uri: engine.siteUrl(emojiArtPath(emoji, motion ? style : '3d')) }}
      cachePolicy="disk"
      recyclingKey={`${style}${emoji}`}
      contentFit="contain"
      accessible={false}
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
    />
  );
}

/** Moves whatever is inside; the same movements as on the web. */
export function Moving({
  effect,
  delay = 0,
  children,
}: {
  effect: EmojiEffect;
  delay?: number;
  children: ReactNode;
}) {
  const { motion } = useTheme();
  const v = useRef(new Animated.Value(0)).current;
  const on = motion && effect !== 'none';
  useEffect(() => {
    v.setValue(0);
    if (!on) return;
    const ms = {
      none: 0,
      bounce: 1100,
      float: 3000,
      spin: 2800,
      pulse: 1600,
      wiggle: 1800,
      jump: 1700,
      dance: 1300,
      swing: 2000,
      sway: 3000,
      shake: 1500,
      tada: 2000,
      zoom: 1900,
    };
    const loop = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration: ms[effect],
        delay: 0,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    const t = setTimeout(() => loop.start(), delay);
    return () => {
      clearTimeout(t);
      loop.stop();
    };
  }, [v, on, effect, delay]);
  if (!on) return <>{children}</>;
  const at = <T extends number | string>(inputRange: number[], outputRange: T[]) =>
    v.interpolate({ inputRange, outputRange });
  const transform = {
    none: [],
    bounce: [{ translateY: at([0, 0.45, 1], [0, -14, 0]) }],
    float: [
      { translateY: at([0, 0.5, 1], [4, -6, 4]) },
      { rotate: at([0, 0.5, 1], ['-3deg', '3deg', '-3deg']) },
    ],
    spin: [{ perspective: 500 }, { rotateY: at([0, 1], ['0deg', '360deg']) }],
    pulse: [{ scale: at([0, 0.15, 0.3, 0.45, 1], [1, 1.14, 1.03, 1.14, 1]) }],
    wiggle: [
      {
        rotate: at(
          [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 1],
          ['0deg', '-10deg', '10deg', '-10deg', '10deg', '-10deg', '0deg', '0deg'],
        ),
      },
    ],
    jump: [
      { translateY: at([0, 0.08, 0.28, 0.46, 0.55, 1], [0, 3, -18, 2, 0, 0]) },
      { scaleY: at([0, 0.08, 0.28, 0.46, 0.55, 1], [1, 0.9, 1.05, 0.94, 1, 1]) },
    ],
    dance: [
      { translateX: at([0, 0.5, 1], [-5, 5, -5]) },
      { translateY: at([0, 0.25, 0.5, 0.75, 1], [0, -7, 0, -7, 0]) },
      { rotate: at([0, 0.5, 1], ['-8deg', '8deg', '-8deg']) },
    ],
    swing: [{ rotate: at([0, 0.5, 1], ['-9deg', '9deg', '-9deg']) }],
    sway: [{ perspective: 500 }, { rotateY: at([0, 0.5, 1], ['-32deg', '32deg', '-32deg']) }],
    shake: [
      { translateX: at([0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.5, 1], [0, -4, 4, -4, 4, -4, 0, 0]) },
    ],
    tada: [
      { scale: at([0, 0.08, 0.18, 0.42, 0.6, 1], [1, 0.9, 1.12, 1.12, 1, 1]) },
      {
        rotate: at(
          [0, 0.08, 0.18, 0.26, 0.34, 0.42, 0.6, 1],
          ['0deg', '-4deg', '5deg', '-5deg', '5deg', '-5deg', '0deg', '0deg'],
        ),
      },
    ],
    zoom: [{ scale: at([0, 0.5, 1], [0.86, 1.1, 0.86]) }],
  }[effect];
  return <Animated.View style={{ transform }}>{children}</Animated.View>;
}

const sizeFor = (n: number) => (n === 1 ? 128 : n <= 3 ? 80 : n <= 6 ? 58 : 44);

/** A studio emoji message in the chat. Tapping an emoji makes it jump. */
export function EmojiArtBubble({
  art,
  text,
  own,
  onLongPress,
}: {
  art: EmojiArtMessage;
  text: string;
  own: boolean;
  onLongPress: () => void;
}) {
  const c = useTheme().theme.colors;
  const words = emojiArtWords(text);
  const size = sizeFor(art.items.length);
  return (
    <View style={{ gap: 6, alignItems: own ? 'flex-end' : 'flex-start' }} testID="emoji-art">
      <View style={[styles.row, own && { justifyContent: 'flex-end' }]}>
        {art.items.map((x, i) => (
          <Moving key={i} effect={art.effect} delay={i * 180}>
            <Jump onLongPress={onLongPress} label={x.e}>
              <EmojiArt emoji={x.e} style={x.s} size={size} />
            </Jump>
          </Moving>
        ))}
      </View>
      {words ? (
        <View
          style={[
            styles.words,
            { backgroundColor: own ? c.bubbleOwn : c.bubbleOther, borderColor: c.border },
          ]}
        >
          <Text style={{ color: own ? c.bubbleOwnText : (c.bubbleOtherText ?? c.text) }}>
            {words}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function Jump({
  children,
  label,
  onLongPress,
}: {
  children: ReactNode;
  label: string;
  onLongPress: () => void;
}) {
  const { motion } = useTheme();
  const v = useRef(new Animated.Value(0)).current;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      delayLongPress={300}
      onLongPress={onLongPress}
      onPress={() => {
        if (!motion) return;
        v.setValue(0);
        Animated.timing(v, {
          toValue: 1,
          duration: 700,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }).start();
      }}
    >
      <Animated.View
        style={{
          transform: [
            { perspective: 500 },
            { translateY: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, -26, 0] }) },
            { rotateY: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
            { scale: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1.2, 1] }) },
          ],
        }}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  words: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    paddingVertical: 8,
    maxWidth: 280,
  },
});
