import { Ionicons } from '@expo/vector-icons';
import { useT } from '@sampledge/i18n/react';
import { NETWORK_TENANT_SLUG, apiBaseFor, apiUrl } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { normaliseUrl } from '../auth/session';
import { AnimatedLogo } from '../components/AnimatedLogo';
import { AuthBackdrop } from '../components/auth/AuthBackdrop';
import { AuthField, isEmail } from '../components/auth/AuthField';
import { Glass } from '../components/Glass';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { DEFAULT_SERVER_URL } from '../lib/defaultServer';

/** Forgot password: the server emails a one-time link (works 30 minutes) to open in a browser. */
export default function ForgotPassword() {
  const { theme, motion } = useTheme();
  const p = useLocalSearchParams<{
    server?: string;
    workspace?: string;
    email?: string;
    personal?: string;
  }>();
  const [server, setServer] = useState(p.server ?? DEFAULT_SERVER_URL);
  const [workspace, setWorkspace] = useState(p.workspace ?? '');
  const [email, setEmail] = useState(p.email ?? '');
  const personal = p.personal === '1';
  const [busy, setBusy] = useState(false);
  const t = useT();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slug = personal ? NETWORK_TENANT_SLUG : workspace.trim().toLowerCase();
  const ok = server.trim() && isEmail(email) && slug.length >= 3;

  const send = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      const base = apiBaseFor(normaliseUrl(server));
      const r = await fetch(apiUrl(base, '/v1/auth/password/forgot'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tenantSlug: slug, email: email.trim() }),
      });
      if (!r.ok) {
        const body = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? t('Something went wrong. Try again.'));
      }
      setSent(true);
    } catch (e) {
      setError(
        e instanceof TypeError
          ? t('Couldn’t reach the server. Check the address and your connection.')
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <AuthBackdrop />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={t('Back')}
            hitSlop={8}
            style={{ alignSelf: 'flex-start' }}
          >
            <Ionicons name="chevron-back" size={26} color={theme.colors.accent} />
          </Pressable>
          <Animated.View
            entering={motion.slow ? FadeInDown.duration(motion.slow) : undefined}
            style={{ gap: space.xl }}
          >
            <View style={{ gap: space.md }}>
              <AnimatedLogo size={56} mode="intro" />
              <Text variant="display">
                {sent ? t('Check your inbox') : t('Forgot your password?')}
              </Text>
              <Text tone="muted">
                {sent
                  ? t(
                      'If {email} has an account, a reset link is on its way. Open it on any device within 30 minutes, then sign in here with the new password.',
                      { email: email.trim() },
                    )
                  : t(
                      'Enter the email you sign in with and we’ll send you a link to choose a new password.',
                    )}
              </Text>
            </View>
            <Glass style={{ padding: space.lg, gap: space.lg, borderRadius: radius.xl }}>
              {sent ? (
                <Animated.View
                  entering={motion.base ? ZoomIn : undefined}
                  style={{ alignItems: 'center', gap: space.md }}
                >
                  <View style={[styles.badge, { backgroundColor: theme.colors.success + '22' }]}>
                    <Ionicons name="mail-open-outline" size={34} color={theme.colors.success} />
                  </View>
                  <Text tone="muted" style={{ textAlign: 'center' }}>
                    {t(
                      'No email after a few minutes? Check spam, or ask your workspace admin to reset your password.',
                    )}
                  </Text>
                  <Pressable onPress={() => router.back()} accessibilityRole="button">
                    <Text variant="bodyStrong" tone="accent">
                      {t('Back to sign in')}
                    </Text>
                  </Pressable>
                </Animated.View>
              ) : (
                <>
                  <AuthField
                    label={t('Server address')}
                    icon="server-outline"
                    value={server}
                    onChangeText={setServer}
                    keyboardType="url"
                    placeholder="connect.yourcompany.com"
                  />
                  {personal ? null : (
                    <AuthField
                      label={t('Workspace')}
                      icon="business-outline"
                      value={workspace}
                      onChangeText={setWorkspace}
                      placeholder="your-workspace"
                      state={workspace.trim().length >= 3 ? 'valid' : 'idle'}
                    />
                  )}
                  <AuthField
                    label={t('Email')}
                    icon="mail-outline"
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoComplete="email"
                    state={isEmail(email) ? 'valid' : email ? 'invalid' : 'idle'}
                    error={t('That doesn’t look like an email address.')}
                    onSubmitEditing={() => void send()}
                  />
                  {error ? (
                    <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
                      {error}
                    </Text>
                  ) : null}
                  <Pressable
                    onPress={() => void send()}
                    disabled={!ok || busy}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.btn,
                      { opacity: !ok ? 0.6 : pressed ? 0.88 : 1 },
                    ]}
                  >
                    <LinearGradient
                      colors={['#2563EB', '#6D28D9', '#9333EA']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    {busy ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text variant="bodyStrong" style={{ color: '#fff' }}>
                        {t('Email me a reset link')}
                      </Text>
                    )}
                  </Pressable>
                </>
              )}
            </Glass>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: space.xl, gap: space.lg },
  btn: {
    height: 52,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
