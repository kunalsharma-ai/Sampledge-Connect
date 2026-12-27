import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { setLook, useDeep, useGameLook, type BoardLook } from '../../lib/gameLook';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

const NEXT: Record<BoardLook['quality'], BoardLook['quality']> = {
  auto: 'low',
  low: 'medium',
  medium: 'high',
  high: 'auto',
};
const NAMES = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High' };

/** 3D or 2D over a game, and how fine the 3D picture is (tap to change). */
export function LookSwitch({ style }: { style?: ViewStyle }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const look = useGameLook();
  const { reader } = useDeep();
  if (reader) return null;
  return (
    <View style={[styles.row, style]} testID="look-switch">
      <View style={[styles.seg, { borderColor: c.border, backgroundColor: c.surface }]}>
        {(['3d', '2d'] as const).map((v) => {
          const on = look.view === v;
          return (
            <Pressable
              key={v}
              accessibilityRole="button"
              accessibilityLabel={`${v.toUpperCase()} picture`}
              accessibilityState={{ selected: on }}
              onPress={() => setLook({ view: v })}
              hitSlop={6}
              style={[styles.pill, on && { backgroundColor: c.accent }]}
              testID={`look-${v}`}
            >
              <Text variant="label" style={{ color: on ? c.onAccent : c.textMuted }}>
                {v.toUpperCase()}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {look.view === '3d' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`3D quality: ${NAMES[look.quality]}`}
          onPress={() => setLook({ quality: NEXT[look.quality] })}
          hitSlop={6}
          style={[styles.seg, styles.pill, { borderColor: c.border, backgroundColor: c.surface }]}
          testID="look-quality"
        >
          <Text variant="label" tone="muted">
            Quality: {NAMES[look.quality]}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', gap: 6 },
  seg: { flexDirection: 'row', borderWidth: 1, borderRadius: 999, padding: 2 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
});
