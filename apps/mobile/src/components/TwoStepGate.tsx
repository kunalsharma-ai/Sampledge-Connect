import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { MfaStatus } from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';
import { useApp } from '../state/AppProvider';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { Text } from './Text';

const SETUP = '/settings/two-step';

/**
 * The workspace's two-step rule for someone who hasn't set it up (docs/sign-in.md → Two-step
 * rule): a reminder with the date once each time the app opens, then, when the rule applies,
 * this screen stays in front of everything but the set-up. The server enforces it.
 */
export function TwoStepGate() {
  const { sessionState, workspace, engineState, space: appSpace, signOut } = useApp();
  const { theme } = useTheme();
  const { t, fmt } = useI18n();
  const path = usePathname();
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [later, setLater] = useState(false);
  const engine = workspace?.engine;
  const online = engineState?.networkUp === true || engineState?.socket === 'connected';
  // Work accounts only: a personal account has no owner to set a rule.
  const active = sessionState === 'active' && appSpace === 'work' && !!engine;
  const onSetup = path === SETUP;

  // Asked when the app comes online and again after leaving the set-up screen.
  useEffect(() => {
    if (!active || !online || onSetup) return;
    let alive = true;
    engine
      .mfa<MfaStatus>('GET', '/v1/auth/mfa')
      .then((s) => alive && setStatus(s))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [active, online, onSetup, engine]);

  if (!active || onSetup || !status?.required || status.enabled || !status.requiredFrom)
    return null;
  const due = Date.parse(status.requiredFrom) <= Date.now();
  if (!due && later) return null;

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: theme.colors.background }]}
      accessibilityViewIsModal
      testID="two-step-gate"
    >
      <Ionicons name="shield-checkmark" size={56} color={theme.colors.accent} />
      <Text variant="title" style={{ textAlign: 'center' }}>
        {t('Set up two-step verification')}
      </Text>
      <Text tone="muted" style={{ textAlign: 'center' }}>
        {due
          ? t(
              'Your workspace asks everyone to confirm sign-in with a code from an authenticator app. It takes about a minute.',
            )
          : t('Your workspace requires two-step verification from {date}.', {
              date: fmt.date(status.requiredFrom),
            })}
      </Text>
      <View style={{ alignSelf: 'stretch', gap: space.sm }}>
        <Button title={t('Set up now')} onPress={() => router.push(SETUP)} />
        {due ? (
          <Button title={t('Sign out')} kind="quiet" onPress={() => void signOut()} />
        ) : (
          <Button title={t('Remind me later')} kind="quiet" onPress={() => setLater(true)} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    zIndex: 50,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.lg,
    padding: space.xl,
  },
});
