import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { useI18n } from '@sampledge/i18n/react';
import { useFeatures } from '../lib/features';
import { useApp } from '../state/AppProvider';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { Text } from './Text';

/**
 * SampConnect switched the phone app off for this organization, plan or person
 * (docs/console-control.md → Apps). The server refuses everything else; this says so, and goes
 * away by itself when it is switched on again.
 */
export function AppSwitchedOff() {
  const { signOut } = useApp();
  const { theme } = useTheme();
  const { t } = useI18n();
  const access = useFeatures()?.features['apps.mobile']?.access ?? 'on';
  if (access === 'on') return null;
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: theme.colors.background }]}
      accessibilityViewIsModal
      testID="app-switched-off"
    >
      <Ionicons name="phone-portrait-outline" size={56} color={theme.colors.accent} />
      <Text variant="title" style={{ textAlign: 'center' }}>
        {t('The phone app is switched off')}
      </Text>
      <Text tone="muted" style={{ textAlign: 'center' }}>
        {t(
          'SampConnect has switched the phone app off for your account. Nothing was deleted. You can still use SampConnect in a browser.',
        )}
      </Text>
      <Button title={t('Sign out')} kind="quiet" onPress={() => void signOut()} />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    zIndex: 60,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.lg,
    padding: space.xl,
  },
});
