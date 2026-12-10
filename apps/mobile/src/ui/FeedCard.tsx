import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { PressableScale } from './PressableScale';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * Compact social card for the Home feed: who, what and when in one header line, up to three
 * lines of text, and a row of actions. Sized so two or three fit on a phone screen.
 */
export function FeedCard({
  avatar,
  title,
  verb,
  meta,
  body,
  unread,
  tag,
  onPress,
  actions,
  accessibilityLabel,
}: {
  avatar: ReactNode;
  title: string;
  verb?: string;
  meta?: string;
  body?: string | null;
  unread?: boolean;
  tag?: { icon: IconName; color: string };
  onPress: () => void;
  actions?: ReactNode;
  accessibilityLabel?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.985}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${title} ${verb ?? ''}`}
      style={[
        styles.card,
        {
          backgroundColor: c.surface,
          borderColor: unread ? alpha(c.accent, 0.35) : c.border,
        },
      ]}
    >
      <View style={styles.head}>
        <View>
          {avatar}
          {tag ? (
            <View style={[styles.tag, { backgroundColor: tag.color, borderColor: c.surface }]}>
              <Ionicons name={tag.icon} size={10} color="#fff" />
            </View>
          ) : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {title}
            {verb ? <Text tone="muted"> {verb}</Text> : null}
          </Text>
          {meta ? (
            <Text variant="meta" tone="subtle" numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
        </View>
        {unread ? <View style={[styles.dot, { backgroundColor: c.accent }]} /> : null}
      </View>
      {body ? (
        <Text numberOfLines={3} style={{ marginTop: space.sm }}>
          {body}
        </Text>
      ) : null}
      {actions ? (
        <View style={[styles.actions, { borderTopColor: c.border }]}>{actions}</View>
      ) : null}
    </PressableScale>
  );
}

/** Small text-and-icon action inside a feed card's footer. */
export function FeedAction({
  icon,
  label,
  onPress,
  active,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  const { theme } = useTheme();
  const color = active ? theme.colors.accent : theme.colors.textMuted;
  return (
    <PressableScale
      onPress={onPress}
      haptic
      scaleTo={0.9}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.action}
    >
      <Ionicons name={icon} size={18} color={color} />
      <Text variant="label" style={{ color }}>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2 },
  tag: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  actions: {
    flexDirection: 'row',
    gap: space.lg,
    marginTop: space.md,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
});
