import { Ionicons } from '@expo/vector-icons';
import { useT } from '@sampledge/i18n/react';
import {
  forwardRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { Text } from '../Text';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

export type FieldState = 'idle' | 'valid' | 'invalid';

const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*\.[A-Za-z]{2,}$/;
export const isEmail = (v: string) => EMAIL.test(v.trim()) && v.trim().length <= 254;
export const passwordOk = (v: string) => v.length >= 12;

/**
 * Sign-in field with an icon, and a green tick that pops in only when the value really passes
 * the server's rule (or a red cross with a message once it's clearly wrong).
 */
export const AuthField = forwardRef<
  ComponentRef<typeof TextInput>,
  TextInputProps & {
    label: string;
    icon?: ComponentProps<typeof Ionicons>['name'];
    state?: FieldState;
    error?: string | null;
    success?: string | null;
    hint?: string | null;
    leading?: ReactNode;
    trailing?: ReactNode;
    right?: ReactNode;
  }
>(function AuthField(
  { label, icon, state = 'idle', error, success, hint, leading, trailing, right, style, ...input },
  ref,
) {
  const t = useT();
  const { theme, reducedMotion } = useTheme();
  const c = theme.colors;
  const [focused, setFocused] = useState(false);
  const border =
    state === 'valid'
      ? alpha(c.success, 0.7)
      : state === 'invalid'
        ? alpha(c.danger, 0.8)
        : focused
          ? c.accent
          : c.border;
  const msg = state === 'invalid' && error ? error : state === 'valid' && success ? success : hint;
  const tone = state === 'invalid' ? c.danger : state === 'valid' ? c.success : c.textSubtle;
  const enter = reducedMotion ? undefined : ZoomIn.springify().damping(14);
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.labelRow}>
        <Text variant="label" tone="muted">
          {label}
        </Text>
        {right}
      </View>
      <View
        style={[
          styles.box,
          {
            borderColor: border,
            backgroundColor: focused ? c.surface : alpha(c.surfaceSunken, 0.85),
            borderWidth: focused || state !== 'idle' ? 1.5 : StyleSheet.hairlineWidth * 2,
          },
        ]}
      >
        {leading}
        {icon && !leading ? (
          <Ionicons
            name={icon}
            size={18}
            color={
              state === 'valid'
                ? c.success
                : state === 'invalid'
                  ? c.danger
                  : focused
                    ? c.accent
                    : c.textSubtle
            }
            style={{ marginLeft: 14 }}
          />
        ) : null}
        <TextInput
          ref={ref}
          placeholderTextColor={c.textSubtle}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={label}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          style={[styles.input, { color: c.text }, style]}
        />
        <View style={styles.trail}>
          {state === 'valid' ? (
            <Animated.View key="ok" entering={enter} exiting={reducedMotion ? undefined : ZoomOut}>
              <Ionicons
                name="checkmark-circle"
                size={22}
                color={c.success}
                accessibilityLabel={t('Valid')}
              />
            </Animated.View>
          ) : state === 'invalid' ? (
            <Animated.View key="bad" entering={enter} exiting={reducedMotion ? undefined : ZoomOut}>
              <Ionicons
                name="close-circle"
                size={22}
                color={c.danger}
                accessibilityLabel={t('Not valid')}
              />
            </Animated.View>
          ) : null}
          {trailing}
        </View>
      </View>
      {msg ? (
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn}
          exiting={reducedMotion ? undefined : FadeOut}
        >
          <Text
            variant="meta"
            style={{ color: tone }}
            accessibilityLiveRegion={state === 'invalid' ? 'polite' : 'none'}
          >
            {msg}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
});

export function EyeToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  const t = useT();
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onToggle}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={shown ? t('Hide password') : t('Show password')}
      style={{ padding: 4 }}
    >
      <Ionicons
        name={shown ? 'eye-off-outline' : 'eye-outline'}
        size={20}
        color={theme.colors.textSubtle}
      />
    </Pressable>
  );
}

export function CheckRow({
  checked,
  onChange,
  children,
  invalid,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
  invalid?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      style={styles.check}
    >
      <View
        style={[
          styles.box20,
          {
            borderColor: invalid ? c.danger : checked ? c.accent : c.textSubtle,
            backgroundColor: checked ? c.accent : 'transparent',
          },
        ]}
      >
        {checked ? <Ionicons name="checkmark" size={14} color={c.onAccent} /> : null}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  box: { flexDirection: 'row', alignItems: 'center', height: 52, borderRadius: radius.md + 2 },
  input: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    height: '100%',
    paddingHorizontal: space.md,
    fontWeight: weights.regular,
    fontSize: 16,
  },
  trail: { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: 12 },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  box20: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
});
