import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import {
  SIGN_IN_GLYPHS,
  apiBaseFor,
  apiUrl,
  signInGlyphKey,
  type MfaChallenge,
  type Session,
  type SocialOutcome,
  type SocialProvider,
  type SocialProvidersResponse,
} from '@sampledge/contracts';
import { runSocial } from '../../auth/socialFlow';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { AuthField, CheckRow, isEmail } from './AuthField';

/** A provider's brand mark, or the logo its server sent, or a generic key. */
export function SignInGlyph({
  icon,
  iconUrl,
  size = 20,
}: {
  icon: string;
  iconUrl?: string | null;
  size?: number;
}) {
  const { theme } = useTheme();
  if (iconUrl) return <Image source={{ uri: iconUrl }} style={{ width: size, height: size }} />;
  const g = SIGN_IN_GLYPHS[icon] ?? SIGN_IN_GLYPHS.generic!;
  const mono = theme.dark && (icon === 'x' || icon === 'apple' || icon === 'github');
  return (
    <Svg width={size} height={size} viewBox={g.viewBox ?? '0 0 24 24'}>
      {g.paths.map((p, i) => (
        <Path key={i} d={p.d} fill={mono ? '#FFFFFF' : (p.fill ?? g.color)} />
      ))}
    </Svg>
  );
}

/** One verified social sign-in waiting to be linked after a password sign-in (this app run). */
let pendingClaim: { serverUrl: string; ticket: string; providerName: string } | null = null;
export const socialClaimPending = () => pendingClaim;

/** After a password sign-in: link the social sign-in that brought the person here. */
export async function claimPendingSocial(token: string | undefined): Promise<string | null> {
  const p = pendingClaim;
  pendingClaim = null;
  if (!p || !token) return null;
  const r = await fetch(apiUrl(apiBaseFor(p.serverUrl), '/v1/me/identities/claim'), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ ticket: p.ticket }),
  }).catch(() => null);
  return r?.ok ? p.providerName : null;
}

async function post<T>(serverUrl: string, path: string, body: unknown): Promise<T> {
  const r = await fetch(apiUrl(apiBaseFor(serverUrl), path), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = (await r.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!r.ok) throw new Error(j.error?.message ?? `Sign-in failed (${r.status})`);
  return j;
}

/**
 * "Continue with Google / LinkedIn / …" on the phone (docs/social-login.md). The list comes
 * from the platform's OIDC server through SampConnect, so it changes without an app update.
 */
/** The server address as typed, or null while it isn't a usable address yet. */
function serverBase(typed: string): string | null {
  const t = typed.trim();
  if (!t || (!t.includes('.') && !t.includes('localhost'))) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return u.origin;
  } catch {
    return null;
  }
}

export function SocialSignIn({
  serverUrl: typed,
  intent,
  device,
  onSession,
  onMfa,
  onTakeover,
  onUsePassword,
}: {
  serverUrl: string;
  intent: 'login' | 'signup';
  device: () => Promise<{ deviceId: string; name: string; platform: 'ios' | 'android' }>;
  onSession: (s: Session) => Promise<void>;
  onMfa: (c: MfaChallenge) => void;
  onTakeover: (on: boolean) => void;
  onUsePassword: (providerName: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const serverUrl = serverBase(typed) ?? '';
  const [list, setList] = useState<SocialProvidersResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<SocialOutcome | null>(null);

  useEffect(() => {
    if (!serverUrl) return setList(null);
    let alive = true;
    const t = setTimeout(() => {
      fetch(apiUrl(apiBaseFor(serverUrl), '/v1/auth/social/providers'))
        .then((r) => (r.ok ? (r.json() as Promise<SocialProvidersResponse>) : null))
        .then((x) => alive && setList(x))
        .catch(() => alive && setList(null));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [serverUrl]);

  const back = () => {
    setStep(null);
    setError(null);
    onTakeover(false);
  };

  const go = async (p: SocialProvider | null) => {
    if (busy) return;
    setBusy(p?.id ?? '*');
    setError(null);
    try {
      const d = await device();
      const r = await runSocial({
        serverUrl,
        provider: p?.id ?? null,
        intent,
        deviceId: d.deviceId,
        deviceName: d.name,
        platform: d.platform,
      });
      if (!r) return setBusy(null);
      if ('error' in r) {
        setError(r.error);
        return setBusy(null);
      }
      const o = await post<SocialOutcome>(serverUrl, '/v1/auth/social/exchange', r);
      if (o.kind === 'session') await onSession(o.session);
      else if (o.kind === 'mfa') onMfa(o.challenge);
      else {
        setStep(o);
        onTakeover(true);
      }
      setBusy(null);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  if (step?.kind === 'signup')
    return (
      <SignupStep
        serverUrl={serverUrl}
        step={step}
        list={list}
        device={device}
        onSession={onSession}
        onBack={back}
        onUsePassword={() => {
          pendingClaim = { serverUrl, ticket: step.ticket, providerName: step.providerName };
          back();
          onUsePassword(step.providerName);
        }}
      />
    );
  if (step?.kind === 'choose')
    return (
      <View style={{ gap: space.sm }}>
        <Text variant="label" tone="muted">
          This sign-in is linked to more than one account. Which one?
        </Text>
        {step.workspaces.map((w) => (
          <Pressable
            key={w.slug}
            disabled={!!busy}
            onPress={async () => {
              setBusy(w.slug);
              try {
                const o = await post<SocialOutcome>(serverUrl, '/v1/auth/social/choose', {
                  ticket: step.ticket,
                  slug: w.slug,
                  device: await device(),
                });
                if (o.kind === 'session') await onSession(o.session);
                else if (o.kind === 'mfa') onMfa(o.challenge);
              } catch (e) {
                setError((e as Error).message);
              }
              setBusy(null);
            }}
            style={[styles.row, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
          >
            <Text variant="bodyStrong">{w.name}</Text>
            {busy === w.slug ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <Text variant="meta" tone="subtle">
                {w.personal ? 'Personal account' : w.slug}
              </Text>
            )}
          </Pressable>
        ))}
        {error ? (
          <Text variant="label" tone="danger">
            {error}
          </Text>
        ) : null}
        <Pressable onPress={back} hitSlop={6}>
          <Text variant="label" tone="muted" style={{ textAlign: 'center' }}>
            Back
          </Text>
        </Pressable>
      </View>
    );

  const providers = list?.enabled ? list.providers : [];
  if (!providers.length && !list?.otherLabel) return null;
  const big = providers.slice(0, 3);
  const small = providers.slice(3);
  const verb = intent === 'signup' ? 'Sign up with' : 'Continue with';

  return (
    <View style={{ gap: space.sm }} testID="social-sign-in">
      {pendingClaim ? (
        <Text variant="label" tone="accent">
          Sign in to your SampConnect account to connect {pendingClaim.providerName}. You’ll only do
          this once.
        </Text>
      ) : null}
      {big.map((p, i) => (
        <Animated.View key={p.id} entering={FadeInDown.delay(i * 50)}>
          <Pressable
            onPress={() => void go(p)}
            disabled={!!busy}
            accessibilityRole="button"
            accessibilityLabel={`${verb} ${p.name}`}
            style={({ pressed }) => [
              styles.button,
              {
                borderColor: c.border,
                backgroundColor: c.surfaceRaised,
                opacity: busy && busy !== p.id ? 0.5 : pressed ? 0.85 : 1,
              },
            ]}
          >
            <View style={styles.glyph}>
              {busy === p.id ? (
                <ActivityIndicator color={c.accent} />
              ) : (
                <SignInGlyph icon={p.icon} iconUrl={p.iconUrl} />
              )}
            </View>
            <Text variant="bodyStrong">
              {verb} {p.name}
            </Text>
          </Pressable>
        </Animated.View>
      ))}
      {small.length || list?.otherLabel ? (
        <View style={styles.smallRow}>
          {small.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => void go(p)}
              disabled={!!busy}
              accessibilityRole="button"
              accessibilityLabel={`${verb} ${p.name}`}
              style={[styles.round, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
            >
              {busy === p.id ? (
                <ActivityIndicator color={c.accent} />
              ) : (
                <SignInGlyph icon={p.icon} iconUrl={p.iconUrl} />
              )}
            </Pressable>
          ))}
          {list?.otherLabel ? (
            <Pressable
              onPress={() => void go(null)}
              disabled={!!busy}
              style={[styles.more, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
            >
              <Ionicons name="ellipsis-horizontal" size={16} color={c.textMuted} />
              <Text variant="label" tone="muted">
                {list.otherLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {error ? (
        <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <View style={styles.divider}>
        <View style={[styles.rule, { backgroundColor: c.border }]} />
        <Text variant="meta" tone="subtle">
          or {intent === 'signup' ? 'sign up' : 'continue'} with email
        </Text>
        <View style={[styles.rule, { backgroundColor: c.border }]} />
      </View>
    </View>
  );
}

function SignupStep({
  serverUrl,
  step,
  list,
  device,
  onSession,
  onBack,
  onUsePassword,
}: {
  serverUrl: string;
  step: Extract<SocialOutcome, { kind: 'signup' }>;
  list: SocialProvidersResponse | null;
  device: () => Promise<{ deviceId: string; name: string; platform: 'ios' | 'android' }>;
  onSession: (s: Session) => Promise<void>;
  onBack: () => void;
  onUsePassword: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [name, setName] = useState(step.profile.name);
  const [email, setEmail] = useState(step.profile.email ?? '');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [agree, setAgree] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setTried(true);
    setError(null);
    if (!name.trim()) return setError('Enter your name.');
    if (step.emailNeedsCode && !sent) {
      if (!isEmail(email)) return setError('Enter your email address.');
      setBusy(true);
      try {
        await post(serverUrl, '/v1/auth/social/email-code', {
          ticket: step.ticket,
          email: email.trim(),
        });
        setSent(true);
      } catch (e) {
        setError((e as Error).message);
      }
      return setBusy(false);
    }
    if (step.emailNeedsCode && !/^\d{6}$/.test(code)) return setError('Enter the 6-digit code.');
    if (!agree) return setError('Accept the Terms and Privacy Policy to continue.');
    setBusy(true);
    try {
      const s = await post<Session>(serverUrl, '/v1/auth/social/register', {
        ticket: step.ticket,
        displayName: name.trim(),
        acceptTerms: true,
        ...(step.emailNeedsCode ? { email: email.trim(), emailCode: code } : {}),
        device: await device(),
      });
      await onSession(s);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.md }} testID="social-signup">
      <View style={[styles.row, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flex: 1 }}>
          <SignInGlyph icon={signInGlyphKey(step.provider, step.providerName)} size={24} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Verified by {step.providerName}</Text>
            <Text variant="meta" tone="subtle" numberOfLines={1}>
              {step.profile.email ?? 'No email shared'}
            </Text>
          </View>
        </View>
      </View>
      {step.signUpAllowed ? (
        <>
          <AuthField
            label="Your name"
            icon="person-outline"
            value={name}
            onChangeText={setName}
            autoComplete="name"
            state={name.trim() ? 'valid' : tried ? 'invalid' : 'idle'}
            error="Enter your name."
          />
          {step.emailNeedsCode ? (
            <AuthField
              label="Email"
              icon="mail-outline"
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                setSent(false);
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              state={isEmail(email) ? 'valid' : tried ? 'invalid' : 'idle'}
              hint={`${step.providerName} didn’t confirm an email, so we’ll send you a code.`}
            />
          ) : null}
          {sent ? (
            <AuthField
              label="6-digit code"
              icon="keypad-outline"
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
              keyboardType="number-pad"
              maxLength={6}
              hint={`We sent it to ${email.trim()}.`}
            />
          ) : null}
          <CheckRow checked={agree} onChange={setAgree} invalid={tried && !agree}>
            <Text variant="label" tone="muted">
              I agree to the{' '}
              <Text
                variant="label"
                tone="accent"
                onPress={() => void Linking.openURL(list?.termsUrl ?? `${serverUrl}/terms`)}
              >
                Terms
              </Text>{' '}
              and{' '}
              <Text
                variant="label"
                tone="accent"
                onPress={() => void Linking.openURL(list?.privacyUrl ?? `${serverUrl}/terms`)}
              >
                Privacy Policy
              </Text>
              . SampConnect gets only your name, email and photo from {step.providerName}.
            </Text>
          </CheckRow>
        </>
      ) : (
        <Text variant="label" tone="muted">
          New accounts can’t be created this way right now. Sign in with your SampConnect account to
          connect it.
        </Text>
      )}
      {error ? (
        <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {step.signUpAllowed ? (
        <Pressable
          onPress={() => void submit()}
          disabled={busy}
          accessibilityRole="button"
          style={[styles.primary, { backgroundColor: c.accent, opacity: busy ? 0.6 : 1 }]}
        >
          {busy ? (
            <ActivityIndicator color={c.onAccent} />
          ) : (
            <Text variant="bodyStrong" tone="onAccent">
              {step.emailNeedsCode && !sent ? 'Send code' : 'Create my account'}
            </Text>
          )}
        </Pressable>
      ) : null}
      <Pressable
        onPress={onUsePassword}
        style={[styles.row, { borderColor: c.border, justifyContent: 'center' }]}
      >
        <Text variant="label">I already have a SampConnect account</Text>
      </Pressable>
      <Pressable onPress={onBack} hitSlop={6}>
        <Text variant="label" tone="muted" style={{ textAlign: 'center' }}>
          Use another way
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 50,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  glyph: { position: 'absolute', left: space.lg, width: 24, alignItems: 'center' },
  smallRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm },
  round: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  more: {
    height: 46,
    borderRadius: 23,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  primary: { height: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 4 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
});
