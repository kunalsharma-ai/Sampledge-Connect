import { Ionicons } from '@expo/vector-icons';
import { useT } from '@sampledge/i18n/react';
import { router, usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFeatureShown } from '../../lib/features';
import { voiceSectionOfPath } from '../../lib/voiceSection';
import { alpha } from '../../theme/themes';
import type { HeaderMenuItem } from '../../ui/HeaderMenu';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * The feedback shortcut in every header (docs/your-voice.md → The shortcut). It opens a sheet
 * over the screen you are on, with that part of the app already chosen; closing it puts you back
 * exactly where you were.
 */
export function VoiceShortcut() {
  const { theme } = useTheme();
  const item = useVoiceMenuItem();
  if (!item) return null;
  return (
    <Pressable
      onPress={item.onPress}
      accessibilityRole="button"
      accessibilityLabel={item.label}
      testID="voice-shortcut"
      hitSlop={6}
      style={({ pressed }) => [
        styles.icon,
        { backgroundColor: pressed ? alpha(theme.colors.text, 0.08) : 'transparent' },
      ]}
    >
      <Ionicons name={item.icon} size={21} color={theme.colors.text} />
    </Pressable>
  );
}

/** The same shortcut as a line in a header's ⋮ menu, for headers with buttons of their own. */
export function useVoiceMenuItem(): HeaderMenuItem | null {
  const t = useT();
  const path = usePathname();
  const shown = useFeatureShown('voice.hub');
  if (!shown || path === '/voice' || path.startsWith('/voice/')) return null;
  return {
    key: 'feedback',
    label: t('Send feedback'),
    icon: 'chatbox-ellipses-outline',
    onPress: () =>
      router.push({
        pathname: '/voice/new',
        params: { quick: '1', section: voiceSectionOfPath(path) ?? '' },
      }),
  };
}

/** `headerRight` of a screen that has its own buttons there: the shortcut comes first. */
export const withVoiceShortcut = (own?: () => ReactNode) => () => (
  <View style={styles.row}>
    <VoiceShortcut />
    {own?.()}
  </View>
);

const styles = StyleSheet.create({
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
