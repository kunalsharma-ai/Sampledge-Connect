import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import {
  SAFETY_ACCOUNT_STATUS_LABELS,
  SAFETY_APPEAL_STATUS_LABELS,
  SAFETY_CATEGORY_INFO,
  SAFETY_SURFACE_LABELS,
  safetyRestrictionMessage,
  type SafetyStanding,
} from '@sampledge/contracts';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { Field, netErrorText } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Settings → Security → Account standing (docs/safety.md): what was blocked and why, any limits
 * on the account, and appeals. Same data as the web card, kept live on every device.
 */
export default function AccountStanding() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [s, setS] = useState<SafetyStanding | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const load = useCallback(() => {
    engine.safety<SafetyStanding>('GET', '/v1/safety/me').then(
      (r) => (setS(r), setError(null)),
      (e) => setError(netErrorText(e)),
    );
  }, [engine]);
  useEffect(() => {
    load();
    return engine.events.on('safety', (e) => e.kind === 'standing' && load());
  }, [engine, load]);

  const appeal = async () => {
    setBusy(true);
    try {
      await engine.safety('POST', '/v1/safety/appeals', { message });
      setMessage('');
      setNote('Appeal sent. A SampConnect reviewer will decide; you’ll see it here.');
      load();
    } catch (e) {
      setNote(netErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  const good = s?.status === 'active' || s?.status === 'reactivated';
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Account standing' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg }}
        keyboardShouldPersistTaps="handled"
      >
        {!s ? (
          <Text variant="meta" tone="muted">
            {error ?? 'Loading…'}
          </Text>
        ) : (
          <>
            <Glass style={{ padding: space.md, gap: space.xs }}>
              <Text variant="bodyStrong" style={{ color: good ? c.success : c.danger }}>
                {SAFETY_ACCOUNT_STATUS_LABELS[s.status]}
              </Text>
              <Text variant="meta" tone="muted">
                {good
                  ? 'Nothing against your account. SampConnect blocks abusive, sexual, hateful, violent and scam content everywhere. After the official warnings, the next violation suspends the account.'
                  : s.warningsLeft > 0
                    ? `Warnings left before a suspension: ${s.warningsLeft}. Older violations stop counting after a while.`
                    : 'You have used your warnings. The next violation suspends your account on every device.'}
              </Text>
              {s.restrictions.map((r, i) => (
                <Text key={i} variant="meta" style={{ color: c.warning }}>
                  {safetyRestrictionMessage(r)}
                </Text>
              ))}
            </Glass>
            {s.violations.length ? (
              <Glass style={{ padding: space.md, gap: space.xs }}>
                <Text variant="label" tone="muted">
                  Blocked
                </Text>
                {s.violations.slice(0, 10).map((v, i) => (
                  <Text key={i} variant="meta" tone="muted">
                    {when(v.at)} · {SAFETY_CATEGORY_INFO[v.category].label} ·{' '}
                    {SAFETY_SURFACE_LABELS[v.surface]}
                    {v.caseNo ? ` · ${v.caseNo}` : ''}
                    {v.warning ? ` · Warning ${v.warning}` : ''}
                    {v.dismissed ? ' · Taken back, it doesn’t count' : ''}
                    {v.warning && !v.dismissed && v.acknowledgedAt
                      ? ` · Acknowledged ${when(v.acknowledgedAt)}`
                      : ''}
                    {v.warning && !v.dismissed && !v.acknowledgedAt ? (
                      <Text
                        variant="meta"
                        accessibilityRole="button"
                        style={{ color: c.accent, textDecorationLine: 'underline' }}
                        onPress={() =>
                          void engine
                            .safety('POST', `/v1/safety/warnings/${v.id}/acknowledge`)
                            .then(load, () => undefined)
                        }
                      >
                        {'  Acknowledge'}
                      </Text>
                    ) : null}
                  </Text>
                ))}
              </Glass>
            ) : null}
            {s.appeals.map((a) => (
              <Text key={a.appealId} variant="meta" tone="muted">
                Appeal {a.appealNo} · {SAFETY_APPEAL_STATUS_LABELS[a.status]}
                {a.decisionNote ? `: ${a.decisionNote}` : ''}
              </Text>
            ))}
            {s.canAppeal ? (
              <View style={{ gap: space.sm }}>
                <Field
                  label="Appeal"
                  hint="Tell us why this was a mistake. A SampConnect reviewer reads every appeal."
                  value={message}
                  onChangeText={setMessage}
                  multiline
                  autoCorrect
                />
                <Button
                  title="Send appeal"
                  onPress={() => void appeal()}
                  busy={busy}
                  disabled={message.trim().length < 10}
                />
              </View>
            ) : null}
            {note ? (
              <Text variant="meta" tone="muted" accessibilityLiveRegion="polite">
                {note}
              </Text>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
