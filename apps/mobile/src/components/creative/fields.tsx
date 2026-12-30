import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

/** The first name to put on a card, or nothing while names are still loading. */
export const firstName = (name: string) =>
  name === '…' || name.startsWith('Member ') ? '' : (name.split(' ')[0] ?? '');

/** The small form pieces shared by the card screens. */
export function Field({
  label,
  tall,
  height = 96,
  ...input
}: { label: string; tall?: boolean; height?: number } & TextInputProps) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ gap: 6, flex: tall ? undefined : 1 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.textMuted}
        multiline={tall}
        {...input}
        style={[
          styles.field,
          tall && { height, paddingTop: 10, textAlignVertical: 'top' },
          { color: c.text, borderColor: c.border, backgroundColor: c.surfaceRaised },
        ]}
      />
    </View>
  );
}

export function Choice<T extends string>({
  label,
  list,
  value,
  onChange,
}: {
  label?: string;
  list: readonly { id: T; name: string }[];
  value: T | null;
  onChange: (id: T) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Text variant="label" tone="muted">
          {label}
        </Text>
      ) : null}
      <View style={styles.wrap}>
        {list.map((x) => (
          <Pressable
            key={x.id}
            onPress={() => onChange(x.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === x.id }}
            testID={`choice-${x.id}`}
            style={[
              styles.chip,
              {
                backgroundColor: value === x.id ? c.accent : c.surfaceRaised,
                borderColor: value === x.id ? c.accent : c.border,
              },
            ]}
          >
            <Text variant="label" style={{ color: value === x.id ? c.onAccent : c.textMuted }}>
              {x.name}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Choices in one line that scrolls sideways. */
export function ChipRow({
  list,
  value,
  onChange,
}: {
  list: readonly { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingHorizontal: space.lg, alignItems: 'center' }}
    >
      {list.map((x) => (
        <Pressable
          key={x.id}
          onPress={() => onChange(x.id)}
          accessibilityRole="button"
          accessibilityState={{ selected: value === x.id }}
          testID={`chip-${x.id}`}
          style={[
            styles.chip,
            {
              backgroundColor: value === x.id ? c.accent : c.surfaceRaised,
              borderColor: value === x.id ? c.accent : c.border,
            },
          ]}
        >
          <Text variant="label" style={{ color: value === x.id ? c.onAccent : c.textMuted }}>
            {x.name}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const COLORS = [
  '#ffffff',
  '#1f2937',
  '#7f1d1d',
  '#c2185b',
  '#ff5a3c',
  '#ff9800',
  '#ffd166',
  '#d9b25f',
  '#fff3d6',
  '#2e9e4f',
  '#0f5132',
  '#0ea5a4',
  '#2f80ed',
  '#123a63',
  '#6d28d9',
  '#f8bbd0',
  '#c8e6c9',
  '#bbdefb',
];
export function Colors({
  label,
  value,
  colors = COLORS,
  onChange,
}: {
  label: string;
  value: string;
  colors?: readonly string[];
  onChange: (c: string) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <View style={styles.wrap}>
        {colors.map((x) => (
          <Pressable
            key={x}
            onPress={() => onChange(x)}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === x }}
            accessibilityLabel={`${label} ${x}`}
            style={[styles.ring, { borderColor: value === x ? c.accent : 'transparent' }]}
          >
            <View style={[styles.dot, { backgroundColor: x, borderColor: c.border }]} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** A number with minus and plus. */
export function Step({
  label,
  value,
  by,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  by: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const c = useTheme().theme.colors;
  const go = (d: number) =>
    onChange(Math.max(min, Math.min(max, Math.round((value + d) * 100) / 100)));
  const button = (text: string, d: number, name: string): ReactNode => (
    <Pressable
      onPress={() => go(d)}
      accessibilityRole="button"
      accessibilityLabel={`${name} ${label.toLowerCase()}`}
      hitSlop={6}
      style={[styles.step, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
    >
      <Text variant="bodyStrong">{text}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text variant="label" tone="muted" style={{ flex: 1 }}>
        {label}
      </Text>
      {button('−', -by, 'Less')}
      <Text style={{ minWidth: 40, textAlign: 'center' }}>{Math.round(value * 100) / 100}</Text>
      {button('+', by, 'More')}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    height: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    fontWeight: weights.regular,
    fontSize: 15,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { borderWidth: 2, borderRadius: 20, padding: 3 },
  dot: { width: 28, height: 28, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  step: {
    width: 40,
    height: 36,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
