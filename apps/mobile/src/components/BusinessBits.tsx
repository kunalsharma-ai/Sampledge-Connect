import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { alpha, radius, space, type as typeScale } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/** Small building blocks shared by the phone's Business screens (docs/business.md). */

export const BUSINESS_GRADIENT = ['#0F766E', '#1E3A8A'] as const;

export function Pill({
  label,
  on,
  onPress,
  count,
  color,
  link,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  count?: number;
  color?: string;
  /** Opens another screen instead of choosing. */
  link?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const tint = color ?? c.accent;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={link ? 'link' : 'radio'}
      accessibilityState={link ? undefined : { checked: on }}
      aria-checked={link ? undefined : on}
      accessibilityLabel={count !== undefined ? `${label}, ${count}` : label}
      style={[
        styles.pill,
        {
          backgroundColor: on ? alpha(tint, 0.16) : c.surfaceRaised,
          borderColor: on ? alpha(tint, 0.55) : c.border,
        },
      ]}
    >
      {color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
      <Text variant="label" style={{ color: on ? tint : c.textMuted }}>
        {label}
      </Text>
      {count !== undefined ? (
        <Text variant="meta" tone="subtle">
          {count}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function PillRow({
  children,
  label,
  links,
}: {
  children: ReactNode;
  label: string;
  links?: boolean;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={styles.row}
      accessibilityRole={links ? 'list' : 'radiogroup'}
      accessibilityLabel={label}
    >
      {children}
    </ScrollView>
  );
}

export function Card({ children, title }: { children: ReactNode; title?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      {title ? (
        <Text variant="overline" tone="subtle" style={{ marginBottom: space.sm }}>
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

export function FieldInput({
  label,
  error,
  ...props
}: TextInputProps & { label: string; error?: string | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ gap: 4 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <TextInput
        placeholderTextColor={c.textSubtle}
        accessibilityLabel={label}
        {...props}
        style={[
          typeScale.body,
          styles.input,
          {
            color: c.text,
            backgroundColor: c.surfaceRaised,
            borderColor: error ? c.danger : c.border,
          },
          props.multiline ? { minHeight: 80, textAlignVertical: 'top' } : null,
        ]}
      />
      {error ? (
        <Text variant="meta" tone="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  filled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  filled?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.iconBtn, { backgroundColor: filled ? c.accent : c.surfaceRaised }]}
    >
      <Ionicons name={icon} size={filled ? 22 : 19} color={filled ? c.onAccent : c.accent} />
    </Pressable>
  );
}

/** "Today 4:30 PM" / "12 Jan" for follow-ups and timelines. */
export function shortWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const same = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (same) return `Today ${time}`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/** Quick follow-up times (the phone has no date picker dependency). */
export function followUpChoices(now = new Date()): { key: string; label: string; at: string }[] {
  const at = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    d.setHours(10, 0, 0, 0);
    return d.toISOString();
  };
  return [
    { key: '1', label: 'Tomorrow', at: at(1) },
    { key: '3', label: 'In 3 days', at: at(3) },
    { key: '7', label: 'Next week', at: at(7) },
    { key: '14', label: 'In 2 weeks', at: at(14) },
  ];
}

export const businessStyles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    gap: space.sm,
  },
  body: { padding: space.lg, gap: space.md, paddingBottom: 140 },
  empty: { alignItems: 'center', gap: space.md, padding: space.xxl },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
});

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    gap: space.sm,
    alignItems: 'center',
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
