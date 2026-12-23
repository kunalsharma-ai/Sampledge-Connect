import * as Clipboard from 'expo-clipboard';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { MfaStatus, RecoveryCodes, TotpSetup } from '@sampledge/contracts';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { Field, netErrorText } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Step = 'idle' | 'setup' | 'codes' | 'disable' | 'regenerate';

/**
 * Two-step verification with an authenticator app, turned on (or off) by the person. Optional
 * unless their workspace requires it (docs/sign-in.md → Two-step rule). Same API as the web card.
 */
export default function TwoStepSettings() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [step, setStep] = useState<Step>('idle');
  const [setup, setSetup] = useState<TotpSetup | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await engine.mfa<MfaStatus>('GET', '/v1/auth/mfa'));
      setError(null);
    } catch (e) {
      setError(netErrorText(e));
    }
  }, [engine]);
  useEffect(() => void load(), [load]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(netErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  const reset = (s: Step = 'idle') => {
    setStep(s);
    setCode('');
    setPassword('');
    setError(null);
  };

  const start = () =>
    run(async () => {
      setSetup(await engine.mfa<TotpSetup>('POST', '/v1/auth/mfa/totp/setup'));
      reset('setup');
    });
  const enable = () =>
    run(async () => {
      const r = await engine.mfa<RecoveryCodes>('POST', '/v1/auth/mfa/totp/enable', {
        code: code.trim(),
      });
      setCodes(r.recoveryCodes);
      setSetup(null);
      reset('codes');
      await load();
    });
  const disable = () =>
    run(async () => {
      await engine.mfa('POST', '/v1/auth/mfa/disable', { password, code: code.trim() });
      reset();
      await load();
    });
  const regenerate = () =>
    run(async () => {
      const r = await engine.mfa<RecoveryCodes>('POST', '/v1/auth/mfa/recovery-codes', {
        code: code.trim(),
      });
      setCodes(r.recoveryCodes);
      reset('codes');
      await load();
    });

  const on = !!status?.enabled;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Two-step verification' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text variant="meta" tone="muted">
          {status?.required ? 'Your workspace requires this.' : 'Optional.'} When it is on, signing
          in also asks for a code from an authenticator app (Google Authenticator, Microsoft
          Authenticator, 1Password, Authy…) or one of your recovery codes.
        </Text>

        <Glass style={{ padding: space.md, gap: space.sm }}>
          <Text variant="bodyStrong">
            {status ? (on ? 'Two-step verification is on' : 'Two-step verification is off') : '…'}
          </Text>
          {on ? (
            <Text variant="meta" tone="muted">
              {status!.recoveryCodesLeft} recovery code{status!.recoveryCodesLeft === 1 ? '' : 's'}{' '}
              left.
            </Text>
          ) : null}
          {step === 'idle' && status ? (
            on ? (
              <View style={{ gap: space.sm }}>
                <Button
                  title="New recovery codes"
                  kind="quiet"
                  icon="refresh-outline"
                  onPress={() => reset('regenerate')}
                />
                {status.required ? null : (
                  <Button
                    title="Turn off"
                    kind="danger"
                    icon="close-circle-outline"
                    onPress={() => reset('disable')}
                  />
                )}
              </View>
            ) : (
              <Button
                title="Turn on"
                icon="shield-checkmark-outline"
                busy={busy}
                onPress={() => void start()}
              />
            )
          ) : null}
        </Glass>

        {step === 'setup' && setup ? (
          <Glass style={{ padding: space.md, gap: space.md }}>
            <Text variant="bodyStrong">1. Scan this in your authenticator app</Text>
            <View
              style={{
                alignSelf: 'center',
                backgroundColor: '#fff',
                padding: 10,
                borderRadius: 12,
              }}
            >
              <SvgXml xml={setup.qrSvg} width={200} height={200} />
            </View>
            <Text variant="meta" tone="muted">
              Or enter this key by hand:
            </Text>
            <Text variant="label" selectable style={{ fontFamily: 'monospace' }}>
              {setup.secret}
            </Text>
            <Button
              title="Copy key"
              kind="quiet"
              icon="copy-outline"
              onPress={() => void Clipboard.setStringAsync(setup.secret)}
            />
            <Text variant="bodyStrong">2. Enter the 6-digit code it shows</Text>
            <Field
              label="Code"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={6}
            />
            <Button
              title="Turn on"
              busy={busy}
              disabled={code.trim().length !== 6}
              onPress={() => void enable()}
            />
            <Button title="Cancel" kind="quiet" onPress={() => reset()} />
          </Glass>
        ) : null}

        {step === 'codes' ? (
          <Glass style={{ padding: space.md, gap: space.md }}>
            <Text variant="bodyStrong">Save your recovery codes</Text>
            <Text variant="meta" tone="muted">
              Each code signs you in once if you lose your phone. They won’t be shown again.
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {codes.map((k) => (
                <Text
                  key={k}
                  variant="label"
                  selectable
                  style={{ fontFamily: 'monospace', width: '45%' }}
                >
                  {k}
                </Text>
              ))}
            </View>
            <Button
              title="Copy codes"
              kind="quiet"
              icon="copy-outline"
              onPress={() => void Clipboard.setStringAsync(codes.join('\n'))}
            />
            <Button
              title="Share or save"
              kind="quiet"
              icon="share-outline"
              onPress={() =>
                void Share.share({ message: `SampConnect recovery codes\n${codes.join('\n')}` })
              }
            />
            <Button title="I’ve saved them" onPress={() => reset()} />
          </Glass>
        ) : null}

        {step === 'disable' || step === 'regenerate' ? (
          <Glass style={{ padding: space.md, gap: space.md }}>
            <Text variant="bodyStrong">
              {step === 'disable' ? 'Turn off two-step verification' : 'New recovery codes'}
            </Text>
            <Text variant="meta" tone="muted">
              {step === 'disable'
                ? 'Confirm with your password and a current code (or a recovery code).'
                : 'Enter a current authenticator code. Your old recovery codes stop working.'}
            </Text>
            {step === 'disable' ? (
              <Field
                label="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                textContentType="password"
              />
            ) : null}
            <Field
              label={step === 'disable' ? 'Code or recovery code' : 'Code'}
              value={code}
              onChangeText={setCode}
              autoCapitalize="none"
              textContentType="oneTimeCode"
              maxLength={20}
            />
            <Button
              title={step === 'disable' ? 'Turn off' : 'Get new codes'}
              kind={step === 'disable' ? 'danger' : 'primary'}
              busy={busy}
              disabled={code.trim().length < 6 || (step === 'disable' && !password)}
              onPress={() => void (step === 'disable' ? disable() : regenerate())}
            />
            <Button title="Cancel" kind="quiet" onPress={() => reset()} />
          </Glass>
        ) : null}

        {error ? (
          <Text variant="meta" style={{ color: c.danger }} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
