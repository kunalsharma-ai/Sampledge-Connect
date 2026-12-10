import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { alpha, radius, type Theme } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/** A tiny picture of the app in some colours: sidebar, chat bubbles, composer. */
export function AppMock({ t, big }: { t: Theme; big?: boolean }) {
  const c = t.colors;
  return (
    <View style={[styles.mock, { backgroundColor: c.background, height: big ? 120 : 70 }]}>
      <View style={[styles.mockSide, { backgroundColor: c.surface }]}>
        <View style={[styles.mockLine, { backgroundColor: c.accent, width: '70%' }]} />
        <View style={[styles.mockLine, { backgroundColor: alpha(c.text, 0.2) }]} />
        <View style={[styles.mockLine, { backgroundColor: alpha(c.text, 0.2) }]} />
      </View>
      <View style={{ flex: 1, padding: 6, gap: 5, justifyContent: 'flex-end' }}>
        <View style={[styles.mockBubble, { backgroundColor: c.bubbleOther, width: '60%' }]} />
        <View
          style={[
            styles.mockBubble,
            { backgroundColor: c.bubbleOwn, width: '50%', alignSelf: 'flex-end' },
          ]}
        />
        <View style={[styles.mockBubble, { backgroundColor: alpha(c.text, 0.1), width: '100%' }]} />
      </View>
    </View>
  );
}

export function ThemeTile({
  t,
  label,
  detail,
  active,
  disabled,
  onPress,
  testID,
}: {
  t: Theme;
  label: string;
  detail?: string;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected: active, disabled }}
      aria-checked={active}
      accessibilityLabel={label}
      testID={testID}
      style={[
        styles.tile,
        {
          borderColor: active ? theme.colors.accent : theme.colors.border,
          borderWidth: active ? 2 : StyleSheet.hairlineWidth,
          opacity: disabled && !active ? 0.45 : 1,
        },
      ]}
    >
      <AppMock t={t} />
      <View style={styles.tileLabel}>
        <View style={{ flex: 1 }}>
          <Text variant="label" numberOfLines={1}>
            {label}
          </Text>
          {detail ? (
            <Text variant="meta" tone="subtle">
              {detail}
            </Text>
          ) : null}
        </View>
        {active ? <Ionicons name="checkmark-circle" size={18} color={theme.colors.accent} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { width: '47.5%', borderRadius: radius.lg, overflow: 'hidden' },
  tileLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  mock: { flexDirection: 'row', overflow: 'hidden', borderRadius: 10 },
  mockSide: { width: '30%', padding: 6, gap: 5 },
  mockLine: { height: 5, borderRadius: 3 },
  mockBubble: { height: 9, borderRadius: 5 },
});
