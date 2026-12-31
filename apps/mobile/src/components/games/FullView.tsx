import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { BackHandler, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useFullView } from '../../lib/fullView';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

/** In a game's screen: full view hides the phone's status bar and, with `header`, the title bar above. */
export function FullViewBars({ header = true }: { header?: boolean }) {
  const [full, setFull] = useFullView();
  // Android's back button leaves full view first.
  useEffect(() => {
    if (!full) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setFull(false);
      return true;
    });
    return () => sub.remove();
  }, [full, setFull]);
  return (
    <>
      {header ? <Stack.Screen options={{ headerShown: !full }} /> : null}
      {full ? <StatusBar hidden /> : null}
    </>
  );
}

/** Into full view, and the way back. It stands in the game's own coloured bar. */
export function FullViewButton({ style }: { style?: ViewStyle }) {
  const [full, setFull] = useFullView();
  return (
    <Pressable
      onPress={() => setFull(!full)}
      accessibilityRole="button"
      accessibilityLabel={full ? 'Exit full view' : 'Full view'}
      hitSlop={8}
      style={({ pressed }) => [styles.button, { opacity: pressed ? 0.8 : 1 }, style]}
      testID="game-fullscreen"
    >
      <Ionicons name={full ? 'contract' : 'expand'} size={15} color="#0F172A" />
      <Text variant="meta" style={{ color: '#0F172A' }} numberOfLines={1}>
        {full ? 'Exit' : 'Full view'}
      </Text>
    </Pressable>
  );
}

/** Before a game: how it opens. Kept on this phone, for every game. */
export function PlayViewChoice({ style }: { style?: ViewStyle }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [full, setFull] = useFullView();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="How the game opens"
      style={[styles.choice, { borderColor: c.border, backgroundColor: c.surface }, style]}
      testID="play-view"
    >
      {[false, true].map((v) => {
        const on = full === v;
        const ink = on ? c.onAccent : c.textMuted;
        return (
          <Pressable
            key={String(v)}
            onPress={() => setFull(v)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={[styles.pick, on && { backgroundColor: c.accent }]}
            testID={v ? 'play-view-full' : 'play-view-normal'}
          >
            <Ionicons name={v ? 'expand' : 'phone-portrait-outline'} size={16} color={ink} />
            <Text variant="label" style={{ color: ink }}>
              {v ? 'Full view' : 'Normal view'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The scroll box of a game in full view, close to the edges; the board stands in the middle of what is left. */
export const fullContent = {
  flexGrow: 1,
  padding: 8,
  gap: 10,
  paddingBottom: 24,
} as const;
export const fullBoard = { marginVertical: 'auto' } as const;

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 30,
    paddingHorizontal: 9,
    borderRadius: 999,
    backgroundColor: '#fff',
  },
  choice: {
    flexDirection: 'row',
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 999,
    padding: 3,
  },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
  },
});
