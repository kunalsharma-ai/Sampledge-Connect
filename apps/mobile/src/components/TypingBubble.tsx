import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  ZoomIn,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { typingLabel, type TypingActivity } from '@sampledge/contracts';
import { PersonAvatar } from './Avatar';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/themes';

/** One dot: a soft hop with a squash on landing and a fade (UI thread, transform + opacity). */
function Dot({ delay, color, size }: { delay: number; color: string; size: number }) {
  const { reducedMotion } = useTheme();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    const ease = Easing.bezier(0.45, 0.05, 0.35, 1);
    t.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 260, easing: ease }),
          withTiming(0, { duration: 260, easing: ease }),
          withTiming(0, { duration: 780 }),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(t);
  }, [t, delay, reducedMotion]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.45 + 0.55 * t.value,
    transform: [{ translateY: -4 * t.value }, { scale: 1 + 0.12 * t.value }],
  }));
  return (
    <Animated.View
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }, style]}
    />
  );
}

/** Three hopping dots, staggered (Instagram/Snapchat feel). */
export function TypingDots({ color, size = 6 }: { color?: string; size?: number }) {
  const { theme } = useTheme();
  const c = color ?? theme.colors.accent;
  return (
    <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no">
      {[0, 1, 2].map((i) => (
        <Dot key={i} delay={i * 160} color={c} size={size} />
      ))}
    </View>
  );
}

/** Header line under the chat name: dots + "Typing…" / "Priya is typing…". */
export function TypingLine({
  names,
  direct,
  activity,
}: {
  names: string[];
  direct?: boolean;
  /** The one person is recording or uploading rather than writing. */
  activity?: TypingActivity;
}) {
  const { theme } = useTheme();
  if (!names.length) return null;
  const label = typingLabel(names, { direct, activity });
  return (
    <View style={styles.line} accessibilityLiveRegion="polite" accessibilityLabel={label}>
      <TypingDots size={5} />
      <Text variant="meta" numberOfLines={1} style={{ color: theme.colors.accent }}>
        {label}
      </Text>
    </View>
  );
}

/**
 * In the conversation, where the next message lands: the typer's small photo (up to three in
 * a group) and a bubble with the hopping dots, like Instagram. Pops in and fades out.
 */
export function TypingBubble({
  people,
  direct,
  testID = 'typing-bubble',
}: {
  people: { userId: string; name: string; activity?: TypingActivity }[];
  direct?: boolean;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  if (!people.length) return null;
  const label = typingLabel(
    people.map((p) => p.name.split(' ')[0] ?? ''),
    { direct, activity: people[0]?.activity },
  );
  return (
    <Animated.View
      entering={ZoomIn.springify().damping(16)}
      exiting={FadeOut.duration(160)}
      style={styles.row}
      accessibilityLiveRegion="polite"
      accessibilityLabel={label}
      testID={testID}
    >
      <View style={styles.faces}>
        {people.slice(0, 3).map((p, i) => (
          <Animated.View
            key={p.userId}
            entering={FadeIn.duration(150)}
            style={[
              styles.face,
              { marginLeft: i ? -8 : 0, borderColor: c.background, zIndex: 3 - i },
            ]}
          >
            <PersonAvatar userId={p.userId} name={p.name} size={22} presence={false} />
          </Animated.View>
        ))}
      </View>
      <View style={[styles.bubble, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
        <TypingDots />
        {people.length > 1 || people[0]?.activity ? (
          <Text variant="meta" tone="muted" numberOfLines={1} style={{ maxWidth: 200 }}>
            {label}
          </Text>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingBottom: space.xs,
  },
  faces: { flexDirection: 'row' },
  face: { borderWidth: 2, borderRadius: 13 },
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 18,
    borderBottomLeftRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
