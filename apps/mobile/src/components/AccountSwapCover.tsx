import { useT } from '@sampledge/i18n/react';
import { StyleSheet, View } from 'react-native';
import { useSwappingAccount } from '../lib/accountSwitch';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { AnimatedLogo } from './AnimatedLogo';
import { Text } from './Text';

/** A quiet "Opening…" page, shown instead of the sign-in form and closing screens underneath. */
export function OpeningPage() {
  const { theme } = useTheme();
  const t = useT();
  return (
    <View
      style={[styles.fill, { backgroundColor: theme.colors.background }]}
      accessibilityLiveRegion="polite"
      testID="account-swap"
    >
      <AnimatedLogo size={72} />
      <Text tone="muted">{t('Opening…')}</Text>
    </View>
  );
}

/** Mounted once at the root, above every screen, while the two accounts swap. */
export function AccountSwapCover() {
  return useSwappingAccount() ? (
    <View style={StyleSheet.absoluteFill}>
      <OpeningPage />
    </View>
  ) : null;
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md },
});
