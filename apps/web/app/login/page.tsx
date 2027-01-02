'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { Building2, KeyRound, LockKeyhole, Mail, ShieldCheck, User } from 'lucide-react';
import { Button, Field, Input } from '@sampledge/ui';
import { AuthShell } from '@/components/auth-shell';
import {
  AuthField,
  CheckRow,
  EyeToggle,
  FormError,
  SubmitButton,
  isEmail,
  type FieldState,
} from '@/components/auth/fields';
import {
  rememberChoice,
  rememberedEmail,
  requestGreeting,
  setRememberChoice,
} from '@/lib/remember-me';
import { ApiFailure } from '@/lib/api';
import { apiRequest } from '@/lib/api';
import { ssoStartUrl, useAuth } from '@/lib/auth';
import { keptRoom } from '@/lib/room-link';
import { returnToApp } from '@/lib/section-url';
import { LegalLoginNote } from '@/components/auth/legal-consent';
import { SocialSignIn } from '@/components/auth/social-sign-in';
import { useWorkspaceSignupOpen } from '@/lib/signup-options';
import { takeEndedMessage } from '@/lib/session-ended';
import { signInErrorText, workspaceChoices } from '@/lib/login-errors';
import { PublicAppeal, safetyBlock } from '@/components/auth/public-appeal';
import {
  NETWORK_TENANT_SLUG,
  type LoginWorkspaceChoice,
  type MfaChallenge,
  type PublicBranding,
  type SsoInfo,
  PASSWORD_CHANGE_REQUIRED,
} from '@sampledge/contracts';

const SLUG = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const LAST_SLUG = 'sampledge.lastWorkspace';
const CONNECT_ID = /^@?[a-z0-9][a-z0-9._-]{2,}$/i;

export default function LoginPage() {
  const t = useT();
  const signupOpen = useWorkspaceSignupOpen();
  const auth = useAuth();
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  /** Banned or suspended (docs/safety.md): they can appeal from here, signed out. */
  const [blocked, setBlocked] = React.useState<{ caseNo: string | null } | null>(null);
  const [pending, setPending] = React.useState(false);
  const [challenge, setChallenge] = React.useState<MfaChallenge | null>(null);
  const [useRecovery, setUseRecovery] = React.useState(false);
  /** An admin or SampConnect reset the password: choose a new one to sign in. */
  const [mustChange, setMustChange] = React.useState(false);

  const [slug, setSlug] = React.useState('');
  const [sso, setSso] = React.useState<SsoInfo | null>(null);
  const [brand, setBrand] = React.useState<PublicBranding | null>(null);
  const [showPassword, setShowPassword] = React.useState(false);
  const [redirecting, setRedirecting] = React.useState(false);
  // Personal SampConnect Network account (no organization): signs in to the network space.
  const [personal, setPersonal] = React.useState(false);
  const [email, setEmail] = React.useState('');
  const [emailTouched, setEmailTouched] = React.useState(false);
  const [password, setPassword] = React.useState('');
  const [revealPassword, setRevealPassword] = React.useState(false);
  const [remember, setRemember] = React.useState(true);
  const [tried, setTried] = React.useState(false);
  const [done, setDone] = React.useState(false);
  /** A social step (create account, pick account) is showing instead of the form. */
  const [socialStep, setSocialStep] = React.useState(false);

  /** Came with a link into a game room (lib/room-link.ts). */
  const [room, setRoom] = React.useState<string | null>(null);
  React.useEffect(() => setRoom(keptRoom()), []);
  React.useEffect(() => {
    setRemember(rememberChoice());
    setEmail((e) => e || rememberedEmail());
    const ended = takeEndedMessage();
    if (ended) setError(ended);
  }, []);

  // Personal accounts can also sign in with their Connect ID (@handle).
  const idOk = isEmail(email) || (personal && CONNECT_ID.test(email.trim()));
  const emailState: FieldState = idOk
    ? 'valid'
    : (emailTouched || tried) && email.trim()
      ? 'invalid'
      : tried
        ? 'invalid'
        : 'idle';
  // The workspace is optional: left empty, the server finds the account's workspace.
  const slugState: FieldState = !slug.trim()
    ? 'idle'
    : slug.trim().length >= 3 && SLUG.test(slug.trim().toLowerCase())
      ? 'valid'
      : tried || slug.trim().length >= 3
        ? 'invalid'
        : 'idle';
  const signedIn = () => {
    setRememberChoice(remember, email.trim());
    requestGreeting('login');
    setDone(true);
    router.replace(returnToApp());
  };

  React.useEffect(() => {
    if (auth.status === 'signed-in' && !auth.expired) router.replace(returnToApp());
  }, [auth.status, auth.expired, router]);

  // Back from the identity provider: `#sso=<one-time code>` or `#sso_error=<message>`.
  React.useEffect(() => {
    try {
      setSlug(localStorage.getItem(LAST_SLUG) ?? '');
    } catch {
      /* storage blocked */
    }
    const h = new URLSearchParams(window.location.hash.slice(1));
    const code = h.get('sso');
    const failed = h.get('sso_error');
    if (!code && !failed) return;
    window.history.replaceState(null, '', window.location.pathname);
    if (failed) {
      setError(failed);
      return;
    }
    setPending(true);
    auth
      .completeSso(code!)
      .then(() => {
        requestGreeting('login');
        router.replace(returnToApp());
      })
      .catch((err: unknown) => {
        setError(signInErrorText(err));
        setPending(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ask whether this workspace offers single sign-on once the name looks complete.
  React.useEffect(() => {
    const s = slug.trim().toLowerCase();
    if (personal || s.length < 3 || !SLUG.test(s)) {
      setSso(null);
      setBrand(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      apiRequest<SsoInfo>('GET', `/v1/auth/sso/${s}`)
        .then((r) => live && setSso(r.enabled ? r : null))
        .catch(() => live && setSso(null));
      apiRequest<PublicBranding>('GET', `/v1/branding/public/${s}`)
        .then((r) => live && setBrand(r))
        .catch(() => live && setBrand(null));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [slug, personal]);

  const rememberSlug = () => {
    try {
      localStorage.setItem(LAST_SLUG, slug.trim().toLowerCase());
    } catch {
      /* storage blocked */
    }
  };
  const ssoOnly = !personal && !!sso && !sso.passwordLogin && !showPassword;

  /** Several workspaces fit this email and password: the person picks one. */
  const [choices, setChoices] = React.useState<LoginWorkspaceChoice[] | null>(null);
  const submitting = React.useRef(false);
  const lastForm = React.useRef<{ email: string; password: string; newPassword?: string } | null>(
    null,
  );

  async function signIn(form: {
    workspace: string;
    email: string;
    password: string;
    newPassword?: string;
  }) {
    // One sign-in at a time, however often the button is pressed.
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      const ch = await auth.login({
        tenantSlug: personal ? NETWORK_TENANT_SLUG : form.workspace.trim().toLowerCase(),
        email: form.email.trim(),
        password: form.password,
        remember,
        ...(form.newPassword ? { newPassword: form.newPassword } : {}),
      });
      if (ch) {
        setChallenge(ch);
        return;
      }
      signedIn();
    } catch (err) {
      if (
        err instanceof ApiFailure &&
        (err.error.details as { reason?: string } | undefined)?.reason === PASSWORD_CHANGE_REQUIRED
      )
        setMustChange(true);
      const list = workspaceChoices(err);
      setChoices(list);
      setBlocked(safetyBlock(err));
      setError(signInErrorText(err));
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setTried(true);
    if (!idOk || slugState === 'invalid' || !password) {
      setChoices(null);
      return setError(
        slugState === 'invalid'
          ? t('Check the workspace: lowercase letters, numbers and dashes. Or leave it empty.')
          : !idOk
            ? personal
              ? t('Enter your email address or Connect ID.')
              : t('Enter a valid email address.')
            : t('Enter your password.'),
      );
    }
    if (!personal && slug.trim()) rememberSlug();
    const newPassword = mustChange ? String(f.get('newPassword') ?? '') : undefined;
    if (mustChange && newPassword !== String(f.get('newPasswordAgain') ?? '')) {
      return setError(t('The two new passwords don’t match.'));
    }
    lastForm.current = {
      email: String(f.get('email') ?? ''),
      password: String(f.get('password') ?? ''),
      newPassword,
    };
    await signIn({ workspace: String(f.get('workspace') ?? ''), ...lastForm.current });
  }

  /** Signs in to the workspace picked from the list. */
  function chooseWorkspace(w: LoginWorkspaceChoice) {
    if (!lastForm.current) return;
    setChoices(null);
    setPersonal(w.personal);
    if (!w.personal) setSlug(w.slug);
    void signIn({ workspace: w.slug, ...lastForm.current });
  }

  async function onVerify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!challenge) return;
    const code = String(new FormData(e.currentTarget).get('code') ?? '');
    setPending(true);
    setError(null);
    try {
      await auth.verifyMfa(challenge.challengeId, code);
      signedIn();
    } catch (err) {
      const msg =
        err instanceof ApiFailure && !err.transient ? err.error.message : signInErrorText(err);
      setError(msg);
      // The challenge is gone (expired or too many tries): back to the password step.
      if (/password again/.test(msg)) setChallenge(null);
    } finally {
      setPending(false);
    }
  }

  if (challenge)
    return (
      <AuthShell
        brand={brand}
        identity={personal ? 'personal' : 'organization'}
        title={t('Two-step verification')}
        subtitle={
          useRecovery
            ? t('Enter one of the recovery codes you saved when you set this up. Each works once.')
            : t('Open your authenticator app and enter the 6-digit code for SampConnect.')
        }
        footer={
          <button
            type="button"
            className="font-semibold text-accent hover:underline"
            onClick={() => {
              setChallenge(null);
              setError(null);
            }}
          >
            {t('Use a different account')}
          </button>
        }
      >
        <form onSubmit={onVerify} className="flex flex-col gap-4" noValidate>
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#0a6a49,#0b7a54)] text-white shadow-lg">
            <ShieldCheck className="size-7" aria-hidden />
          </div>
          <Field label={useRecovery ? t('Recovery code') : t('Code')} htmlFor="code">
            <Input
              key={useRecovery ? 'r' : 't'}
              id="code"
              name="code"
              autoFocus
              required
              autoComplete="one-time-code"
              inputMode={useRecovery ? 'text' : 'numeric'}
              pattern={useRecovery ? undefined : '[0-9]*'}
              maxLength={useRecovery ? 12 : 6}
              placeholder={useRecovery ? 'xxxx-xxxx' : '123456'}
              className="h-14 rounded-xl text-center font-mono text-[1.5rem] tracking-[0.4em]"
            />
          </Field>
          <FormError message={error && t(error)} />
          <SubmitButton pending={pending} done={done}>
            {t('Verify and sign in')}
          </SubmitButton>
          <button
            type="button"
            className="text-label text-text-muted hover:text-text"
            onClick={() => {
              setUseRecovery(!useRecovery);
              setError(null);
            }}
          >
            {useRecovery
              ? t('Use my authenticator app instead')
              : t('Lost your phone? Use a recovery code')}
          </button>
        </form>
      </AuthShell>
    );

  return (
    <AuthShell
      brand={brand}
      identity={personal ? 'personal' : 'organization'}
      title={
        brand
          ? t('Welcome to {name}', { name: brand.displayName })
          : personal
            ? t('Hey, welcome back!')
            : t('Welcome back')
      }
      subtitle={
        personal
          ? t('Sign in to your personal SampConnect account.')
          : brand
            ? t('Sign in to {name}.', { name: brand.organizationName })
            : t('Sign in to your organization’s workspace.')
      }
      footer={
        personal ? (
          <>
            {t('No account yet?')}{' '}
            <Link href="/signup" className="font-semibold text-accent underline underline-offset-2">
              {t('Create a free personal account')}
            </Link>
          </>
        ) : (
          <>
            {t('New to SampConnect?')}{' '}
            <Link
              href="/register"
              className="font-semibold text-accent underline underline-offset-2"
            >
              {signupOpen === false
                ? t('Get SampConnect for your company')
                : t('Create an organization')}
            </Link>
          </>
        )
      }
    >
      <SocialSignIn
        intent="login"
        page="/login"
        onTakeover={setSocialStep}
        onMfa={(c) => setChallenge(c)}
        onSession={async (s) => {
          await auth.adoptSession(s);
          requestGreeting('login');
          setDone(true);
          router.replace(returnToApp());
        }}
      />
      {room ? (
        <p
          className="mt-4 rounded-xl border border-accent bg-accent-soft px-3 py-2.5 text-body"
          role="status"
          data-testid="login-room"
        >
          {t(
            'You are invited to a game. Sign in and the room opens by itself. If you use SampConnect inside your survey panel, open it from your dashboard there and enter the code {code}.',
            { code: room },
          )}
        </p>
      ) : null}
      {socialStep ? null : (
        <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-4" noValidate>
          <div
            className="relative grid grid-cols-2 rounded-2xl border border-border bg-surface-sunken/70 p-1"
            role="tablist"
            aria-label="Account type"
          >
            {[
              { on: !personal, label: 'Organization', icon: Building2, set: false },
              { on: personal, label: 'Personal account', icon: User, set: true },
            ].map((t) => (
              <button
                key={t.label}
                type="button"
                role="tab"
                aria-selected={t.on}
                onClick={() => {
                  setPersonal(t.set);
                  setError(null);
                  setTried(false);
                }}
                className={
                  'relative flex h-10 items-center justify-center gap-2 rounded-xl text-label transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ' +
                  (t.on ? 'text-white' : 'text-text-muted hover:text-text')
                }
              >
                {t.on ? (
                  <motion.span
                    layoutId="login-tab"
                    className={
                      'absolute inset-0 rounded-xl shadow-md ' +
                      (t.set
                        ? 'bg-[linear-gradient(110deg,#b04a08,#c4400f)]'
                        : 'bg-[linear-gradient(110deg,#0a6a49,#0b7a54)]')
                    }
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  />
                ) : null}
                <t.icon className="relative size-4" aria-hidden />
                <span className="relative">{t.label}</span>
              </button>
            ))}
          </div>
          {personal ? null : (
            <AuthField
              id="workspace"
              name="workspace"
              label="Workspace"
              icon={Building2}
              autoComplete="organization"
              placeholder="acme-research"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              state={slugState}
              hint="Optional. Leave it empty and we’ll find your workspace."
              error="Use lowercase letters, numbers and dashes (at least 3)."
              success={brand ? `${brand.organizationName}` : null}
            />
          )}
          {brand?.loginMessage ? (
            <p
              className="rounded-xl border border-border bg-surface-raised px-3.5 py-2.5 text-label font-normal text-text"
              data-testid="login-message"
            >
              {brand.loginMessage}
            </p>
          ) : null}
          {sso && !personal ? (
            <>
              <Button
                type="button"
                size="lg"
                variant={ssoOnly ? 'primary' : 'secondary'}
                loading={redirecting}
                className="rounded-xl"
                onClick={() => {
                  rememberSlug();
                  setRedirecting(true);
                  window.location.assign(ssoStartUrl(slug.trim().toLowerCase()));
                }}
              >
                <KeyRound /> {sso.label ?? 'Continue with single sign-on'}
              </Button>
              {ssoOnly ? (
                <button
                  type="button"
                  className="text-label text-text-muted hover:text-text"
                  onClick={() => setShowPassword(true)}
                >
                  Organization owner? Sign in with your password
                </button>
              ) : (
                <div className="flex items-center gap-3 text-meta text-text-subtle" aria-hidden>
                  <span className="h-px flex-1 bg-border" />
                  or use your password
                  <span className="h-px flex-1 bg-border" />
                </div>
              )}
            </>
          ) : null}
          {ssoOnly ? null : (
            <>
              <AuthField
                id="email"
                name="email"
                label={personal ? 'Email or Connect ID' : 'Work email'}
                icon={Mail}
                type={personal ? 'text' : 'email'}
                autoComplete="email"
                required
                placeholder={personal ? 'you@example.com or @your.id' : 'you@company.com'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setEmailTouched(true)}
                state={emailState}
                error={
                  email.trim()
                    ? 'That doesn’t look like an email address.'
                    : 'Enter your email address.'
                }
                success="Looks good"
              />
              <AuthField
                id="password"
                name="password"
                label="Password"
                icon={LockKeyhole}
                type={revealPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                state={tried && !password ? 'invalid' : 'idle'}
                error="Enter your password."
                trailing={
                  <EyeToggle shown={revealPassword} onToggle={() => setRevealPassword((v) => !v)} />
                }
                labelExtra={
                  <Link
                    href={
                      personal
                        ? `/forgot-password?email=${encodeURIComponent(email.trim())}`
                        : `/forgot-password?w=${encodeURIComponent(slug.trim().toLowerCase())}&email=${encodeURIComponent(email.trim())}`
                    }
                    className="text-label font-semibold text-accent hover:underline"
                  >
                    Forgot password?
                  </Link>
                }
              />
              {mustChange ? (
                <>
                  <Field label="New password" htmlFor="newPassword" hint="At least 12 characters.">
                    <Input
                      id="newPassword"
                      name="newPassword"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      required
                    />
                  </Field>
                  <Field label="New password again" htmlFor="newPasswordAgain">
                    <Input
                      id="newPasswordAgain"
                      name="newPasswordAgain"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      required
                    />
                  </Field>
                </>
              ) : null}
              <CheckRow id="remember" checked={remember} onChange={setRemember}>
                Remember me on this device
              </CheckRow>
              <FormError message={error} testId="login-error" notice={!!choices?.length} />
              {blocked ? <PublicAppeal email={email} caseNo={blocked.caseNo} /> : null}
              {choices?.length ? (
                <ul className="grid gap-2" data-testid="workspace-choices">
                  {choices.map((w) => (
                    <li key={w.slug}>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => chooseWorkspace(w)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3 text-left transition-[transform,border-color,box-shadow] hover:-translate-y-0.5 hover:border-accent hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                      >
                        <span className="flex items-center gap-3">
                          <span className="flex size-9 items-center justify-center rounded-lg bg-[linear-gradient(135deg,#0a6a49,#0b7a54)] text-label font-semibold text-white">
                            {w.name.slice(0, 1).toUpperCase()}
                          </span>
                          <span className="text-label text-text">{w.name}</span>
                        </span>
                        <span className="text-meta text-text-subtle">
                          {w.personal ? 'Personal account' : w.slug}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <SubmitButton pending={pending} done={done}>
                {mustChange ? 'Set new password and sign in' : 'Sign in'}
              </SubmitButton>
            </>
          )}
          {ssoOnly ? <FormError message={error} testId="login-error" /> : null}
        </form>
      )}
      {socialStep ? null : <LegalLoginNote />}
    </AuthShell>
  );
}
