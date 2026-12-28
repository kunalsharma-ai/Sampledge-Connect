import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';

/** One line of the facts on the warning and the suspension screen. */
export const Fact = ({ label, value }: { label: string; value: string }) => (
  <View style={safetyStyles.fact}>
    <Text variant="meta" style={safetyStyles.dim}>
      {label}
    </Text>
    <Text variant="label" style={[safetyStyles.white, styles.value]}>
      {value}
    </Text>
  </View>
);

export function SafetyButton({
  title,
  onPress,
  amber,
  orange,
  green,
  blue,
  quiet,
  disabled,
  busy,
}: {
  title: string;
  onPress: () => void;
  amber?: boolean;
  orange?: boolean;
  green?: boolean;
  blue?: boolean;
  quiet?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  const off = disabled || busy;
  const ink = amber || orange ? '#241703' : '#fff';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: amber
            ? '#f5b13d'
            : orange
              ? '#ff8a3d'
              : green
                ? '#12875d'
                : blue
                  ? '#1f6fe0'
                  : quiet
                    ? 'rgba(255,255,255,0.12)'
                    : '#d9274a',
          opacity: off ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      {busy ? <ActivityIndicator color={ink} /> : null}
      <Text variant="bodyStrong" style={{ color: ink }}>
        {title}
      </Text>
    </Pressable>
  );
}

/** These screens keep their own dark colours in every theme. */
export const safetyStyles = StyleSheet.create({
  white: { color: '#fff' },
  soft: { color: '#f3d9de' },
  dim: { color: '#d3b1b8' },
  facts: { alignSelf: 'stretch', borderRadius: 16, overflow: 'hidden', gap: 1 },
  fact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
});
const styles = StyleSheet.create({
  value: { flexShrink: 1, textAlign: 'right' },
  button: {
    alignSelf: 'stretch',
    minHeight: 50,
    borderRadius: 14,
    marginTop: 6,
    paddingHorizontal: 20,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
