import { Ionicons } from '@expo/vector-icons';
import type { LoopFieldOption } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

type IconName = keyof typeof Ionicons.glyphMap;

/** The registry names lucide icons (the web app's set); these are the phone's equivalents. */
const ICONS: Record<string, IconName> = {
  Table: 'grid-outline',
  List: 'list',
  ListChecks: 'checkbox-outline',
  ClipboardList: 'clipboard-outline',
  Vote: 'stats-chart-outline',
  ListOrdered: 'reorder-four-outline',
  Pilcrow: 'document-text-outline',
  Quote: 'chatbox-ellipses-outline',
  MessageCircleQuestion: 'help-circle-outline',
  Gavel: 'hammer-outline',
  NotebookPen: 'create-outline',
  ListTodo: 'checkmark-done-outline',
  Rocket: 'rocket-outline',
  Activity: 'pulse-outline',
  FileQuestion: 'document-outline',
};
export const loopIcon = (name: string): IconName => ICONS[name] ?? 'apps-outline';

/** The Loop mark: a gradient tile with the infinity sign. */
export function LoopMark({ size = 22 }: { size?: number }) {
  return (
    <LinearGradient
      colors={['#0EA5E9', '#6366F1']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2.6,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name="infinite" size={size * 0.68} color="#FFFFFF" />
    </LinearGradient>
  );
}

export function useToneColor() {
  const c = useTheme().theme.colors;
  return (tone: LoopFieldOption['tone'] | undefined) =>
    tone === 'accent'
      ? c.accent
      : tone === 'success'
        ? c.success
        : tone === 'warning'
          ? c.warning
          : tone === 'danger'
            ? c.danger
            : c.textMuted;
}

/**
 * A text field that edits like a document: what you type stays yours while the box has focus,
 * and goes out on a pause, on Enter or when you leave it, with the version you started from (so
 * the server can tell a real clash from your own earlier edit).
 */
export function LoopInput({
  value,
  version,
  readOnly,
  placeholder,
  multiline,
  label,
  onCommit,
  onSubmit,
  onBackspaceEmpty,
  autoFocus,
  style,
  testID,
}: {
  value: string;
  version: number;
  readOnly?: boolean;
  placeholder?: string;
  multiline?: boolean;
  label: string;
  onCommit: (value: string, base: number) => void;
  /** Enter on a one-line field (add the next item). */
  onSubmit?: () => void;
  onBackspaceEmpty?: () => void;
  autoFocus?: boolean;
  style?: StyleProp<TextStyle>;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [draft, setDraft] = useState<string | null>(null);
  const base = useRef(version);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ value, onCommit });
  latest.current = { value, onCommit };
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const commit = (v: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (v !== latest.current.value) latest.current.onCommit(v, base.current);
  };

  return (
    <TextInput
      value={draft ?? value}
      editable={!readOnly}
      // One-line text wraps too, so a long title is never cut off (Enter still finishes it).
      multiline={multiline || Platform.OS !== 'web'}
      autoFocus={autoFocus}
      placeholder={readOnly ? '' : placeholder}
      placeholderTextColor={c.textSubtle}
      accessibilityLabel={label}
      testID={testID}
      submitBehavior={multiline ? 'newline' : 'submit'}
      returnKeyType={multiline || !onSubmit ? 'default' : 'next'}
      onFocus={() => {
        base.current = version;
      }}
      onChangeText={(t) => {
        const next = multiline ? t : t.replace(/\s*\n+\s*/g, ' ');
        setDraft(next);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => commit(next), 900);
      }}
      onBlur={() => {
        if (draft !== null) commit(draft);
        setDraft(null);
      }}
      onSubmitEditing={() => {
        if (draft !== null) commit(draft);
        onSubmit?.();
      }}
      onKeyPress={(e) => {
        if (e.nativeEvent.key === 'Backspace' && !(draft ?? value) && onBackspaceEmpty)
          onBackspaceEmpty();
      }}
      style={[
        {
          color: c.text,
          fontWeight: weights.regular,
          fontSize: 15,
          lineHeight: 21,
          paddingVertical: 4,
          minHeight: 30,
        },
        multiline && { textAlignVertical: 'top' },
        style,
      ]}
    />
  );
}

export interface SheetOption {
  key: string;
  label: string;
  icon?: IconName;
  color?: string;
  selected?: boolean;
  danger?: boolean;
  onPress: () => void;
}

/** A bottom sheet: a title, choices and/or any content, keyboard-safe. */
export function LoopSheet({
  title,
  options,
  children,
  onClose,
}: {
  title: string;
  options?: SheetOption[];
  children?: ReactNode;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent visible animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <Pressable
          style={[styles.backdrop, { backgroundColor: alpha('#000000', theme.dark ? 0.55 : 0.3) }]}
          onPress={onClose}
          accessibilityLabel="Close"
        >
          <Pressable
            onPress={() => undefined}
            style={[
              styles.sheet,
              {
                backgroundColor: c.surfaceRaised,
                borderColor: c.border,
                paddingBottom: space.md + insets.bottom,
              },
            ]}
          >
            <View style={[styles.grab, { backgroundColor: c.border }]} />
            <Text variant="heading">{title}</Text>
            <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
              {children}
              {options?.map((o) => (
                <Pressable
                  key={o.key}
                  onPress={() => {
                    o.onPress();
                    onClose();
                  }}
                  accessibilityRole="button"
                  accessibilityState={
                    o.selected === undefined ? undefined : { selected: o.selected }
                  }
                  style={({ pressed }) => [
                    styles.row,
                    pressed && { backgroundColor: c.surfaceSunken },
                  ]}
                >
                  {o.icon ? (
                    <Ionicons
                      name={o.icon}
                      size={20}
                      color={o.danger ? c.danger : (o.color ?? c.textMuted)}
                    />
                  ) : o.color ? (
                    <View style={[styles.dot, { backgroundColor: o.color }]} />
                  ) : null}
                  <Text variant="body" tone={o.danger ? 'danger' : 'default'} style={{ flex: 1 }}>
                    {o.label}
                  </Text>
                  {o.selected ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** A small rounded chip button (assignee, due date, status...). */
export function LoopChip({
  label,
  color,
  icon,
  onPress,
  disabled,
  left,
  testID,
  a11y,
  caret = true,
}: {
  label: string;
  caret?: boolean;
  color?: string;
  icon?: IconName;
  onPress?: () => void;
  disabled?: boolean;
  left?: ReactNode;
  testID?: string;
  a11y?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const tint = color ?? c.textMuted;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      testID={testID}
      hitSlop={4}
      style={[
        styles.chip,
        {
          borderColor: color ? alpha(tint, 0.5) : c.border,
          backgroundColor: color ? alpha(tint, theme.dark ? 0.18 : 0.1) : 'transparent',
        },
      ]}
    >
      {left}
      {icon ? <Ionicons name={icon} size={13} color={tint} /> : null}
      <Text variant="meta" style={{ color: color ? tint : c.text }} numberOfLines={1}>
        {label}
      </Text>
      {onPress && !disabled && caret ? (
        <Ionicons name="chevron-down" size={12} color={c.textSubtle} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    padding: space.md,
    gap: space.sm,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 12,
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
    minHeight: 48,
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    minHeight: 30,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 200,
  },
});
