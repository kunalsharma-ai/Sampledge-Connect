import { SignInThemeButton } from '../components/SignInThemeSheet';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import { LanguagePicker } from '../components/LanguagePicker';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AnimatedLogo } from '../components/AnimatedLogo';
import {
  AuthBackdrop,
  IDENTITY_COLORS,
  IdentityBanner,
  IdentityTabs,
} from '../components/auth/AuthBackdrop';
import { AuthField, CheckRow, EyeToggle, isEmail, passwordOk } from '../components/auth/AuthField';
import {
  CountryField,
  PhoneField,
  phoneE164,
  type PhoneValue,
} from '../components/auth/CountryPicker';
import { LegalConsent, LegalLoginNote } from '../components/auth/LegalConsent';
import { useLegal } from '../lib/legal';
import { Glass } from '../components/Glass';
import { requestWelcome } from '../lib/welcome';
import { Screen } from '../components/Screen';
import { PublicMaintenance } from '../components/SystemNotices';
import { Text } from '../components/Text';
import {
  DEFAULT_APP_NAME,
  NETWORK_TENANT_SLUG,
  type PublicBranding,
  type SsoInfo,
  PASSWORD_CHANGE_REQUIRED,
  apiBaseFor,
  apiUrl,
  countryFromLocale,
  loginErrorMessage,
  loginFailureReason,
  type LoginWorkspaceChoice,
} from '@sampledge/contracts';
import { runSso } from '../auth/ssoFlow';
import { SocialSignIn, claimPendingSocial } from '../components/auth/SocialSignIn';
import { normaliseUrl, type PendingMfa } from '../auth/session';
import { DEFAULT_SERVER_URL } from '../lib/defaultServer';
import { devicePlatform, useApp } from '../state/AppProvider';
import { TransportError } from '../sync/transport';
import { weights, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { returnAfterSwap } from '../lib/accountSwitch';
import { OpeningPage } from '../components/AccountSwapCover';
import { PublicAppeal } from '../components/PublicAppeal';

/** Whether this server is being updated (docs/maintenance.md); null while it is being typed. */
function statusUrl(server: string): string | null {
  try {
    return apiUrl(apiBaseFor(normaliseUrl(server)), '/v1/system/status');
  } catch {
    return null;
  }
}

function errorText(e: unknown): string {
  if (e instanceof TransportError)
    return loginErrorMessage({
      status: e.kind === 'network' ? 0 : undefined,
      code: e.code ?? null,
      message: e.message,
      details: e.details,
    });
  return e instanceof Error && e.message ? e.message : loginErrorMessage({ code: 'INTERNAL' });
}

/** The second step's errors come from the server, which says what to do next. */
function codeErrorText(e: unknown): { text: string; restart: boolean } {
  if (e instanceof TransportError && e.kind === 'network')
    return { text: errorText(e), restart: false };
  if (e instanceof TransportError && e.code === 'RATE_LIMITED')
    return { text: errorText(e), restart: false };
  const text = e instanceof Error && e.message ? e.message : msg('That code didn’t work.');
  // The challenge is gone (expired, or too many wrong codes): back to the password step.
  return { text, restart: /password again/i.test(text) };
}

/** First guess for the country picker: the phone's region setting. */
function localCountry() {
  try {
    return countryFromLocale(Intl.DateTimeFormat().resolvedOptions().locale, 'IN');
  } catch {
    return 'IN';
  }
}

export default function SignIn() {
  const t = useT();
  const { theme, motion } = useTheme();
  const { sessions, sessionState, session, workspace } = useApp();
  const reauth = sessionState === 'expired';
  const [serverUrl, setServerUrl] = useState(session?.serverUrl ?? DEFAULT_SERVER_URL);
  const [tenantSlug, setTenantSlug] = useState(session?.tenant.slug ?? '');
  const [email, setEmail] = useState(session?.user.email ?? '');
  const [password, setPassword] = useState('');
  /** An admin or SampConnect reset the password: choose a new one to sign in. */
  const [mustChange, setMustChange] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Banned or suspended (docs/safety.md): they can appeal from here, signed out. */
  const [blocked, setBlocked] = useState<{ caseNo: string | null } | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  /** Several workspaces fit this email and password: the person picks one. */
  const [choices, setChoices] = useState<LoginWorkspaceChoice[] | null>(null);
  const [mfa, setMfa] = useState<PendingMfa | null>(null);
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [brand, setBrand] = useState<PublicBranding | null>(null);
  const [sso, setSso] = useState<SsoInfo | null>(null);
  // Shown under the SSO button, where the person is looking after the browser closes.
  const [ssoError, setSsoError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  // Organization account, or a free personal SampConnect Network account (no workspace).
  const [kind, setKind] = useState<'work' | 'personal'>(
    session?.tenant.slug === NETWORK_TENANT_SLUG ? 'personal' : 'work',
  );
  const [signup, setSignup] = useState(false);
  /** A social step (create account, pick account) replaces the form. */
  const [socialStep, setSocialStep] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [revealPassword, setRevealPassword] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [country, setCountry] = useState(localCountry);
  const [phone, setPhone] = useState<PhoneValue>(() => ({ country: localCountry(), national: '' }));
  const [terms, setTerms] = useState(false);
  const legal = useLegal(serverUrl);
  /** "Remember me": off gives a session the server ends a day after sign-in. */
  const [remember, setRemember] = useState(true);
  const [tried, setTried] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const personal = kind === 'personal';
  const slug = personal ? NETWORK_TENANT_SLUG : tenantSlug.trim().toLowerCase();

  // The workspace's own logo, name and sign-in message once the address and workspace are typed.
  useEffect(() => {
    if (personal) {
      setSso(null);
      return setBrand(null);
    }
    const slug = tenantSlug.trim().toLowerCase();
    let base: string;
    try {
      base = normaliseUrl(serverUrl);
    } catch {
      setSso(null);
      return setBrand(null);
    }
    if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug) || slug.length < 3) {
      setSso(null);
      return setBrand(null);
    }
    let alive = true;
    const t = setTimeout(() => {
      fetch(apiUrl(apiBaseFor(base), `/v1/branding/public/${slug}`))
        .then((r) => (r.ok ? (r.json() as Promise<PublicBranding>) : null))
        .then((b) => alive && setBrand(b))
        .catch(() => alive && setBrand(null));
      // Whether this workspace signs in through its identity provider.
      fetch(apiUrl(apiBaseFor(base), `/v1/auth/sso/${slug}`))
        .then((r) => (r.ok ? (r.json() as Promise<SsoInfo>) : null))
        .then((x) => alive && setSso(x?.enabled ? x : null))
        .catch(() => alive && setSso(null));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [serverUrl, tenantSlug, personal]);

  // Leave this screen once the account's local database is open (it opens after sign-in).
  // Also when nothing needs signing in: switching between work and SampConnect Network closes
  // one space's database before the other opens, and the protected screens drop to here
  // meanwhile. Only an expired session (re-sign-in) keeps this screen open.
  const nothingToDo = sessionState === 'active';
  useEffect(() => {
    if (!(signedIn || nothingToDo) || !workspace) return;
    // Signed in with a password after "I already have an account": link that social sign-in.
    void sessions.primaryToken().then(claimPendingSocial);
    // Your two accounts swapped (one app, docs/unified-app.md): back to the tab you were on.
    if (!signedIn && !router.canGoBack()) returnAfterSwap(sessions.space);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [signedIn, nothingToDo, workspace]);

  // Personal accounts can also sign in with their Connect ID (@handle).
  const idOk =
    isEmail(email) || (personal && !signup && /^@?[a-z0-9][a-z0-9._-]{2,}$/i.test(email.trim()));
  const signupOk =
    displayName.trim().length > 0 &&
    passwordOk(password) &&
    confirm === password &&
    !!phoneE164(phone) &&
    terms;
  const canSubmit =
    serverUrl.trim() &&
    idOk &&
    (signup ? signupOk : password) &&
    (!mustChange || newPassword.length >= 12) &&
    !busy;
  const emailState = idOk ? 'valid' : (emailTouched || tried) && email.trim() ? 'invalid' : 'idle';

  const createAccount = async () => {
    setBusy(true);
    setError(null);
    try {
      await sessions.signUpPersonal(
        serverUrl,
        {
          displayName: displayName.trim(),
          email: email.trim(),
          password,
          phone: phoneE164(phone)!,
          country,
          legalVersion: legal?.version,
          ...(handle.trim() ? { handle: handle.trim().replace(/^@/, '').toLowerCase() } : {}),
        },
        { name: Constants.deviceName ?? `${Platform.OS} device`, platform: devicePlatform },
      );
      requestWelcome('signup');
      setSignedIn(true);
    } catch (e) {
      setError(
        e instanceof TransportError && e.code === 'CONFLICT'
          ? e.message || t('That email or Connect ID is already used.')
          : errorText(e),
      );
      setBusy(false);
    }
  };

  const submit = async (pickSlug?: string) => {
    if (busy) return; // one sign-in at a time
    setBusy(true);
    setError(null);
    setSsoError(null);
    setChoices(null);
    try {
      const pending = await sessions.signIn({
        serverUrl,
        tenantSlug: pickSlug ?? slug,
        email: email.trim(),
        password,
        remember,
        ...(mustChange ? { newPassword } : {}),
        deviceName: Constants.deviceName ?? `${Platform.OS} device`,
        platform: devicePlatform,
      });
      if (pending) {
        setMfa(pending);
        setCode('');
        setUseRecovery(false);
        setBusy(false);
      } else {
        requestWelcome('login');
        setSignedIn(true);
      }
    } catch (e) {
      if (
        e instanceof TransportError &&
        (e.details as { reason?: string } | undefined)?.reason === PASSWORD_CHANGE_REQUIRED
      )
        setMustChange(true);
      const d =
        e instanceof TransportError
          ? (e.details as { reason?: string; caseNo?: string | null } | undefined)
          : undefined;
      setBlocked(
        d?.reason === 'account_banned' || d?.reason === 'safety_suspended'
          ? { caseNo: d.caseNo ?? null }
          : null,
      );
      if (e instanceof TransportError && loginFailureReason(e.details) === 'choose_workspace')
        setChoices((e.details as { workspaces?: LoginWorkspaceChoice[] }).workspaces ?? null);
      setError(errorText(e));
      setBusy(false);
    }
  };

  const signInWithSso = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setSsoError(null);
    try {
      const serverBase = normaliseUrl(serverUrl);
      const r = await runSso({
        serverUrl: serverBase,
        tenantSlug: tenantSlug.trim().toLowerCase(),
        deviceId: await sessions.deviceId(),
        deviceName: Constants.deviceName ?? `${Platform.OS} device`,
        platform: devicePlatform,
      });
      if (!r) return setBusy(false);
      if ('error' in r) {
        setSsoError(r.error);
        return setBusy(false);
      }
      await sessions.signInWithSso(serverBase, r.code, r.codeVerifier);
      requestWelcome('login');
      setSignedIn(true);
    } catch (e) {
      setSsoError(
        e instanceof TransportError && e.isAuth
          ? t('This sign-in could not be verified. Try again.')
          : errorText(e),
      );
      setBusy(false);
    }
  };
  // SSO-only workspaces hide the password form (the owner can still open it).
  const passwordForm = !sso || sso.passwordLogin || showPassword;

  const codeReady = useRecovery ? code.trim().length >= 6 : /^\d{6}$/.test(code.trim());
  const verify = async () => {
    if (!mfa || !codeReady || busy) return;
    setBusy(true);
    setError(null);
    try {
      await sessions.verifyMfa(mfa, code);
      requestWelcome('login');
      setSignedIn(true);
    } catch (e) {
      const { text, restart } = codeErrorText(e);
      setError(text);
      setCode('');
      if (restart) {
        setMfa(null);
        setPassword('');
      }
      setBusy(false);
    }
  };
  const leaveMfa = () => {
    setMfa(null);
    setCode('');
    setPassword('');
    setError(null);
  };

  const FIELD_ICONS: Record<string, ComponentProps<typeof Ionicons>['name']> = {
    [t('Server address')]: 'server-outline',
    [t('Workspace')]: 'business-outline',
    [t('Your name')]: 'person-outline',
    [t('Connect ID (optional)')]: 'at-outline',
    [t('New password')]: 'key-outline',
  };
  const field = (props: TextInputProps & { label: string }) => (
    <AuthField icon={FIELD_ICONS[props.label]} {...props} />
  );

  // Signed in already: the other account is opening, so there is no form to show.
  if (nothingToDo && !signedIn && !busy) return <OpeningPage />;

  return (
    <Screen>
      <AuthBackdrop identity={personal ? 'personal' : 'organization'} />
      <PublicMaintenance url={statusUrl(serverUrl)} />
      <View style={styles.topBar}>
        <LanguagePicker variant="pill" />
        <SignInThemeButton />
      </View>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Animated.View
            entering={motion.slow ? FadeInDown.duration(motion.slow) : undefined}
            style={{ gap: space.xl }}
          >
            <View style={{ gap: space.md }}>
              {brand?.logo ? (
                <Image
                  source={{ uri: brand.logo }}
                  style={styles.logo}
                  resizeMode="contain"
                  accessibilityLabel={`${brand.displayName} logo`}
                />
              ) : brand ? (
                <LinearGradient
                  colors={[brand.primary, brand.secondary]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.logo}
                >
                  <Text
                    style={{ fontWeight: weights.bold, fontSize: 24, color: theme.colors.onAccent }}
                  >
                    {brand.displayName.slice(0, 1).toUpperCase()}
                  </Text>
                </LinearGradient>
              ) : (
                <AnimatedLogo size={60} mode="intro" />
              )}
              {!brand && !reauth ? (
                <IdentityBanner identity={personal ? 'personal' : 'organization'} />
              ) : null}
              <Text variant="display">
                {reauth ? t('Sign in again') : (brand?.displayName ?? DEFAULT_APP_NAME)}
              </Text>
              {brand &&
              !reauth &&
              brand.displayName !== DEFAULT_APP_NAME &&
              !brand.hidePoweredBy ? (
                <Text variant="meta" tone="subtle">
                  {t('with SampConnect')}
                </Text>
              ) : null}
              <Text tone="muted">
                {reauth
                  ? t(
                      'Your session ended. Messages you wrote are still queued on this device and send once you sign in.',
                    )
                  : (brand?.loginMessage ??
                    (personal
                      ? t('Your people. Your moments. All in one place.')
                      : t('Your whole organization, connected.')))}
              </Text>
            </View>

            {mfa ? (
              <Glass style={{ padding: space.lg, gap: space.lg, borderRadius: radius.xl }}>
                <View style={{ gap: space.xs }}>
                  <Text variant="title">{t('Two-step verification')}</Text>
                  <Text tone="muted">
                    {useRecovery
                      ? t(
                          'Enter one of the recovery codes you saved when you set this up. Each works once.',
                        )
                      : t(
                          'Open your authenticator app and enter the 6-digit code for SampConnect.',
                        )}
                  </Text>
                </View>
                <View style={{ gap: 6 }}>
                  <Text variant="label" tone="muted">
                    {useRecovery ? t('Recovery code') : t('Code')}
                  </Text>
                  <TextInput
                    key={useRecovery ? 'recovery' : 'totp'}
                    value={code}
                    onChangeText={(v) =>
                      setCode(useRecovery ? v : v.replace(/\D/g, '').slice(0, 6))
                    }
                    autoFocus
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType={useRecovery ? 'default' : 'number-pad'}
                    textContentType="oneTimeCode"
                    autoComplete="one-time-code"
                    maxLength={useRecovery ? 20 : 6}
                    placeholder={useRecovery ? 'xxxx-xxxx' : '123456'}
                    placeholderTextColor={theme.colors.textSubtle}
                    onSubmitEditing={() => void verify()}
                    accessibilityLabel={useRecovery ? t('Recovery code') : t('Code')}
                    style={[
                      styles.input,
                      styles.code,
                      {
                        color: theme.colors.text,
                        backgroundColor: theme.colors.surfaceSunken,
                        borderColor: theme.colors.border,
                      },
                    ]}
                  />
                </View>
                {error ? (
                  <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
                    {t(error)}
                  </Text>
                ) : null}
                <Pressable
                  onPress={() => void verify()}
                  disabled={!codeReady || busy}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.primary,
                    {
                      backgroundColor: theme.colors.accent,
                      opacity: !codeReady || busy ? 0.5 : pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator color={theme.colors.onAccent} />
                  ) : (
                    <Text variant="bodyStrong" tone="onAccent">
                      {t('Verify and sign in')}
                    </Text>
                  )}
                </Pressable>
                <Pressable
                  onPress={() => {
                    setUseRecovery((r) => !r);
                    setCode('');
                    setError(null);
                  }}
                  accessibilityRole="button"
                  hitSlop={6}
                >
                  <Text variant="label" tone="accent" style={{ textAlign: 'center' }}>
                    {useRecovery
                      ? t('Use my authenticator app instead')
                      : t('Lost your phone? Use a recovery code')}
                  </Text>
                </Pressable>
                <Pressable onPress={leaveMfa} accessibilityRole="button" hitSlop={6}>
                  <Text variant="label" tone="muted" style={{ textAlign: 'center' }}>
                    {reauth ? t('Enter my password again') : t('Use a different account')}
                  </Text>
                </Pressable>
              </Glass>
            ) : (
              <Glass style={{ padding: space.lg, gap: space.lg, borderRadius: radius.xl }}>
                {!reauth ? (
                  <IdentityTabs
                    value={personal ? 'personal' : 'organization'}
                    onChange={(id) => {
                      const k = id === 'personal' ? 'personal' : 'work';
                      setKind(k);
                      if (k === 'work') setSignup(false);
                      setError(null);
                    }}
                  />
                ) : null}
                {personal ? (
                  <Text variant="meta" tone="muted">
                    {signup
                      ? t(
                          'A free SampConnect Network account: connect, chat and call with people in any organization.',
                        )
                      : t(
                          'Your SampConnect Network account, for people who are not in an organization.',
                        )}
                  </Text>
                ) : null}
                {field({
                  label: t('Server address'),
                  value: serverUrl,
                  onChangeText: setServerUrl,
                  placeholder: 'connect.yourcompany.com',
                  keyboardType: 'url',
                  editable: !reauth,
                })}
                {!reauth ? (
                  <SocialSignIn
                    serverUrl={serverUrl}
                    intent={signup ? 'signup' : 'login'}
                    device={async () => ({
                      deviceId: await sessions.deviceId(),
                      name: Constants.deviceName ?? `${Platform.OS} device`,
                      platform: devicePlatform,
                    })}
                    onTakeover={setSocialStep}
                    onUsePassword={() => setSignup(false)}
                    onMfa={(challenge) => {
                      setMfa({ serverUrl: normaliseUrl(serverUrl), challenge });
                      setCode('');
                    }}
                    onSession={async (s) => {
                      await sessions.signInWithSession(serverUrl, s);
                      requestWelcome(signup ? 'signup' : 'login');
                      setSignedIn(true);
                    }}
                  />
                ) : null}
                {socialStep ? null : (
                  <>
                    {personal
                      ? null
                      : field({
                          label: 'Workspace',
                          value: tenantSlug,
                          onChangeText: setTenantSlug,
                          placeholder: 'Optional: we’ll find it',
                          editable: !reauth,
                        })}
                    {personal && signup ? (
                      <>
                        {field({
                          label: 'Your name',
                          value: displayName,
                          onChangeText: setDisplayName,
                          placeholder: 'Maria Lopez',
                          autoCapitalize: 'words',
                          autoComplete: 'name',
                        })}
                        {field({
                          label: 'Connect ID (optional)',
                          value: handle,
                          onChangeText: setHandle,
                          placeholder: 'maria.lopez',
                        })}
                      </>
                    ) : null}
                    {sso ? (
                      <View style={{ gap: space.md }}>
                        <Pressable
                          onPress={() => void signInWithSso()}
                          disabled={busy}
                          accessibilityRole="button"
                          style={({ pressed }) => [
                            styles.primary,
                            styles.ssoButton,
                            {
                              backgroundColor: theme.colors.accent,
                              opacity: busy ? 0.5 : pressed ? 0.85 : 1,
                            },
                          ]}
                        >
                          {busy ? (
                            <ActivityIndicator color={theme.colors.onAccent} />
                          ) : (
                            <>
                              <Ionicons
                                name="key-outline"
                                size={18}
                                color={theme.colors.onAccent}
                              />
                              <Text variant="bodyStrong" tone="onAccent">
                                {sso.label || 'Sign in with single sign-on'}
                              </Text>
                            </>
                          )}
                        </Pressable>
                        {ssoError ? (
                          <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
                            {ssoError}
                          </Text>
                        ) : null}
                        {passwordForm ? (
                          <View style={styles.divider}>
                            <View style={[styles.rule, { backgroundColor: theme.colors.border }]} />
                            <Text variant="meta" tone="subtle">
                              or use your password
                            </Text>
                            <View style={[styles.rule, { backgroundColor: theme.colors.border }]} />
                          </View>
                        ) : (
                          <Pressable
                            onPress={() => setShowPassword(true)}
                            accessibilityRole="button"
                            hitSlop={6}
                          >
                            <Text variant="label" tone="muted" style={{ textAlign: 'center' }}>
                              Workspace owner? Sign in with a password
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    ) : null}
                    {passwordForm ? (
                      <>
                        <AuthField
                          label={personal && !signup ? 'Email or Connect ID' : 'Email'}
                          icon="mail-outline"
                          value={email}
                          onChangeText={setEmail}
                          onBlur={() => setEmailTouched(true)}
                          placeholder={personal ? 'you@example.com' : 'you@company.com'}
                          keyboardType="email-address"
                          autoComplete="email"
                          textContentType="username"
                          state={emailState}
                          error="That doesn’t look like an email address."
                          success="Looks good"
                        />
                        {signup ? (
                          <>
                            <CountryField
                              value={country}
                              onChange={(c) => {
                                setCountry(c);
                                if (!phone.national.trim() || phone.country === country)
                                  setPhone((p) => ({ ...p, country: c }));
                              }}
                            />
                            <PhoneField value={phone} onChange={setPhone} showErrors={tried} />
                          </>
                        ) : null}
                        <AuthField
                          label="Password"
                          icon="lock-closed-outline"
                          value={password}
                          onChangeText={setPassword}
                          secureTextEntry={!revealPassword}
                          autoComplete={signup ? 'new-password' : 'password'}
                          textContentType={signup ? 'newPassword' : 'password'}
                          placeholder={signup ? 'At least 12 characters' : undefined}
                          state={
                            signup
                              ? passwordOk(password)
                                ? 'valid'
                                : password || tried
                                  ? 'invalid'
                                  : 'idle'
                              : 'idle'
                          }
                          error="Use at least 12 characters."
                          trailing={
                            <EyeToggle
                              shown={revealPassword}
                              onToggle={() => setRevealPassword((v) => !v)}
                            />
                          }
                          right={
                            signup || reauth ? null : (
                              <Pressable
                                onPress={() =>
                                  router.push({
                                    pathname: '/forgot-password',
                                    params: {
                                      server: serverUrl,
                                      workspace: personal ? '' : tenantSlug,
                                      email,
                                      personal: personal ? '1' : '',
                                    },
                                  })
                                }
                                accessibilityRole="link"
                                hitSlop={8}
                              >
                                <Text variant="label" tone="accent">
                                  Forgot password?
                                </Text>
                              </Pressable>
                            )
                          }
                          onSubmitEditing={() =>
                            canSubmit && void (signup ? createAccount() : submit())
                          }
                        />
                        {signup ? (
                          <>
                            <AuthField
                              label="Confirm password"
                              icon="lock-closed-outline"
                              value={confirm}
                              onChangeText={setConfirm}
                              secureTextEntry={!revealPassword}
                              autoComplete="new-password"
                              textContentType="newPassword"
                              state={
                                confirm && confirm === password
                                  ? 'valid'
                                  : confirm
                                    ? 'invalid'
                                    : 'idle'
                              }
                              error="The two passwords don’t match."
                              success="Passwords match"
                            />
                            <LegalConsent
                              legal={legal}
                              serverUrl={serverUrl}
                              checked={terms}
                              onChange={setTerms}
                              invalid={tried && !terms}
                            />
                          </>
                        ) : reauth ? null : (
                          <CheckRow checked={remember} onChange={setRemember}>
                            <Text variant="label" tone="muted">
                              Remember me on this phone
                            </Text>
                          </CheckRow>
                        )}
                        {mustChange
                          ? field({
                              label: 'New password',
                              value: newPassword,
                              onChangeText: setNewPassword,
                              secureTextEntry: true,
                              autoComplete: 'new-password',
                              textContentType: 'newPassword',
                              placeholder: 'At least 12 characters',
                              onSubmitEditing: () => canSubmit && void submit(),
                            })
                          : null}
                      </>
                    ) : null}
                    {error ? (
                      <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
                        {error}
                      </Text>
                    ) : null}
                    {blocked ? (
                      <PublicAppeal serverUrl={serverUrl} email={email} caseNo={blocked.caseNo} />
                    ) : null}
                    {choices?.map((w) => (
                      <Pressable
                        key={w.slug}
                        accessibilityRole="button"
                        onPress={() => {
                          if (w.personal) setKind('personal');
                          else setTenantSlug(w.slug);
                          void submit(w.slug);
                        }}
                        style={[styles.choice, { borderColor: theme.colors.border }]}
                      >
                        <Text variant="bodyStrong">{w.name}</Text>
                        <Text variant="meta" tone="muted">
                          {w.personal ? 'Personal account' : w.slug}
                        </Text>
                      </Pressable>
                    ))}
                    {passwordForm ? (
                      <Pressable
                        onPress={() => {
                          setTried(true);
                          if (canSubmit) void (signup ? createAccount() : submit());
                        }}
                        disabled={busy}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.primary,
                          styles.gradientBtn,
                          {
                            opacity: !canSubmit ? 0.6 : pressed ? 0.88 : 1,
                            transform: [{ scale: pressed ? 0.98 : 1 }],
                          },
                        ]}
                      >
                        <LinearGradient
                          colors={IDENTITY_COLORS[personal ? 'personal' : 'organization'].button}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={StyleSheet.absoluteFill}
                        />
                        {busy ? (
                          <ActivityIndicator color="#fff" />
                        ) : (
                          <Text variant="bodyStrong" style={{ color: '#fff' }}>
                            {signup
                              ? 'Create free account'
                              : mustChange
                                ? 'Set new password and sign in'
                                : 'Sign in'}
                          </Text>
                        )}
                      </Pressable>
                    ) : null}
                    {personal && !reauth ? (
                      <Pressable
                        onPress={() => {
                          setSignup((v) => !v);
                          setError(null);
                        }}
                        accessibilityRole="button"
                        hitSlop={6}
                      >
                        <Text variant="label" tone="accent" style={{ textAlign: 'center' }}>
                          {signup
                            ? 'I already have an account'
                            : 'New to SampConnect? Create a free account'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </>
                )}
              </Glass>
            )}

            {!mfa && !(personal && signup) ? (
              <LegalLoginNote legal={legal} serverUrl={serverUrl} />
            ) : null}
            {!reauth && !mfa ? (
              <Pressable
                onPress={() => void sessions.enterDemo().then(() => setSignedIn(true))}
                accessibilityRole="button"
                style={[styles.secondary, { borderColor: theme.colors.border }]}
              >
                <Text variant="bodyStrong" tone="accent">
                  {t('Explore the offline demo')}
                </Text>
                <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                  {t('Sample conversations stored only on this phone. No server is contacted.')}
                </Text>
              </Pressable>
            ) : null}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
  },
  gradientBtn: { overflow: 'hidden', borderRadius: radius.lg },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: space.xl },
  choice: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: 2 },
  logo: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  input: {
    fontWeight: weights.regular,
    fontSize: 16,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  code: { textAlign: 'center', fontSize: 22, letterSpacing: 6, fontWeight: weights.semibold },
  ssoButton: { flexDirection: 'row', gap: space.sm },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  primary: { height: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  secondary: {
    alignItems: 'center',
    gap: 4,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
