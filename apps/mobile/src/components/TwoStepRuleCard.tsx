import { useCallback, useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { TWO_STEP_GRACE_DAYS, type SessionPolicy } from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';
import { confirmThen } from '../lib/confirm';
import { useWorkspace } from '../state/AppProvider';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from './Glass';
import { netErrorText } from './NetworkBits';
import { Text } from './Text';

/** Administration › Devices: the owner's "Require two-step verification" rule (docs/sign-in.md). */
export function TwoStepRuleCard() {
  const { theme } = useTheme();
  const { engine } = useWorkspace();
  const { t, fmt } = useI18n();
  const [policy, setPolicy] = useState<SessionPolicy | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    engine
      .mfa<SessionPolicy>('GET', '/v1/auth/session-policy')
      .then(setPolicy)
      .catch(() => undefined); // offline, or not theirs to see: no card
  }, [engine]);
  useEffect(load, [load]);

  const save = async (requireTwoStep: boolean) => {
    if (!policy) return;
    setBusy(true);
    setError(null);
    try {
      setPolicy(
        await engine.mfa<SessionPolicy>('PUT', '/v1/auth/session-policy', {
          idleDays: policy.idleDays,
          maxAgeDays: policy.maxAgeDays,
          requireTwoStep,
        }),
      );
    } catch (e) {
      setError(netErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  const about = t(
    'Everyone who signs in with a password needs an authenticator app. People get {days} days to set it up, then SampConnect opens only once they have. Single sign-on follows your provider’s own rules.',
    { days: TWO_STEP_GRACE_DAYS },
  );
  const toggle = (on: boolean) =>
    on
      ? confirmThen(
          t('Require two-step verification?'),
          about,
          t('Require it'),
          () => void save(true),
        )
      : void save(false);

  if (!policy) return null;
  return (
    <Glass style={{ padding: space.lg, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {t('Require two-step verification')}
        </Text>
        <Switch
          value={!!policy.requireTwoStep}
          disabled={busy}
          onValueChange={toggle}
          trackColor={{ true: theme.colors.accent }}
          accessibilityLabel={t('Require two-step verification')}
        />
      </View>
      <Text variant="meta" tone="muted">
        {about}
      </Text>
      {policy.requireTwoStep && policy.twoStepDueAt ? (
        <Text variant="meta">
          {t('Required from {date}.', { date: fmt.date(policy.twoStepDueAt) })}
        </Text>
      ) : null}
      {error ? (
        <Text variant="meta" tone="danger">
          {error}
        </Text>
      ) : null}
    </Glass>
  );
}
