'use client';
import * as React from 'react';
import { useLegal } from '@/lib/legal';
import { LegalConsent } from './legal-consent';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Mail, MoreHorizontal, UserRound } from 'lucide-react';
import { cn, LogoSpinner } from '@sampledge/ui';
import {
  SAMPLEDGE_ACCOUNT,
  SIGN_IN_GLYPHS,
  signInGlyphKey,
  type MfaChallenge,
  type Session,
  type SocialOutcome,
  type SocialProvider,
  type SocialProvidersResponse,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from '@/lib/api';
import { deviceInfo } from '@/lib/auth-store';
import { offersSampledge } from '@/lib/sampledge';
import {
  exchangeSocial,
  fetchSocialProviders,
  lastSocialProvider,
  markSocialSignIn,
  pendingClaim,
  readSocialReturn,
  rememberClaim,
  socialStartUrl,
} from '@/lib/social';
import { AuthField, CheckRow, FormError, SubmitButton, isEmail } from './fields';

/** A provider's brand mark (or the logo its server sent, or a generic key). */
export function SignInGlyph({
  icon,
  iconUrl,
  className,
}: {
  icon: string;
  iconUrl?: string | null;
  className?: string;
}) {
  if (iconUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={iconUrl} alt="" className={cn('size-5 object-contain', className)} />;
  const g = SIGN_IN_GLYPHS[icon] ?? SIGN_IN_GLYPHS.generic!;
  // Black brand marks (X, Apple, GitHub) follow the text colour so they show on dark themes.
  const mono = icon === 'x' || icon === 'apple' || icon === 'github';
  return (
    <svg
      viewBox={g.viewBox ?? '0 0 24 24'}
      className={cn('size-5 shrink-0', mono && 'text-text', className)}
      aria-hidden
    >
      {g.paths.map((p, i) => (
        <path key={i} d={p.d} fill={mono ? 'currentColor' : (p.fill ?? g.color)} />
      ))}
    </svg>
  );
}

const errorText = (err: unknown) =>
  err instanceof ApiFailure
    ? err.error.message
    : 'Couldn’t reach SampConnect. Check your connection and try again.';

/**
 * "Continue with Google / LinkedIn / …" on the sign-in and sign-up pages, plus everything after
 * the OIDC server sends the person back: straight in, pick an account, or create one.
 * The list comes from the platform's OIDC server, so it changes without a release.
 */
export function SocialSignIn({
  intent,
  page,
  onSession,
  onMfa,
  onTakeover,
  onUsePassword,
}: {
  intent: 'login' | 'signup';
  /** This page's path, where the OIDC server returns to (/login or /signup). */
  page: '/login' | '/signup';
  onSession: (s: Session) => Promise<void>;
  onMfa?: (c: MfaChallenge) => void;
  /** True while a social step (create account, pick account) replaces the page's own form. */
  onTakeover?: (on: boolean) => void;
  /** "I already have an account": the page shows its password sign-in. */
  onUsePassword?: (providerName: string) => void;
}) {
  const [list, setList] = React.useState<SocialProvidersResponse | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [step, setStep] = React.useState<SocialOutcome | null>(null);
  const [claim, setClaim] = React.useState<string | null>(null);
  const [last, setLast] = React.useState<string | null>(null);

  React.useEffect(() => {
    setLast(lastSocialProvider());
    setClaim(pendingClaim()?.providerName ?? null);
    let live = true;
    fetchSocialProviders()
      .then((r) => live && setList(r))
      .catch(() => live && setList(null));
    return () => {
      live = false;
    };
  }, []);

  // Back from the OIDC server: `#social=<code>` or `#social_error=<message>`.
  React.useEffect(() => {
    const back = readSocialReturn();
    if (!back) return;
    if ('error' in back) return setError(back.error);
    setBusy('*');
    exchangeSocial(back.code)
      .then(async (o) => {
        if (o.kind === 'session') {
          markSocialSignIn(true);
          await onSession(o.session);
        } else if (o.kind === 'mfa') {
          markSocialSignIn(true);
          onMfa?.(o.challenge);
          setBusy(null);
        } else {
          setStep(o);
          onTakeover?.(true);
          setBusy(null);
        }
      })
      .catch((e: unknown) => {
        setError(errorText(e));
        setBusy(null);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const back = () => {
    setStep(null);
    setError(null);
    onTakeover?.(false);
  };

  if (step?.kind === 'signup')
    return (
      <SocialSignupStep
        step={step}
        terms={list}
        onSession={onSession}
        onBack={back}
        onUsePassword={() => {
          rememberClaim(step.ticket, step.providerName);
          setClaim(step.providerName);
          back();
          onUsePassword?.(step.providerName);
        }}
      />
    );
  if (step?.kind === 'choose')
    return <SocialChooseStep step={step} onSession={onSession} onBack={back} />;

  const providers = list?.enabled ? list.providers : [];
  const sampledge = offersSampledge(list);
  if (!providers.length && !list?.otherLabel && !sampledge)
    return error ? <FormError message={error} testId="social-error" /> : null;

  const go = (p: SocialProvider | null) => {
    setBusy(p?.id ?? '*');
    setError(null);
    // One Sampledge account: every button signs in to it, and /sampledge finishes here.
    if (sampledge)
      return window.location.assign(`/sampledge${p ? `?button=${encodeURIComponent(p.id)}` : ''}`);
    window.location.assign(socialStartUrl(p?.id ?? null, intent, page));
  };
  // The first three get full buttons; the rest sit in a row of round marks.
  const big = providers.slice(0, 3);
  const small = providers.slice(3);
  const verb = intent === 'signup' ? 'Sign up with' : 'Continue with';

  return (
    <div className="flex flex-col gap-2.5" data-testid="social-sign-in">
      {claim ? (
        <FormError
          notice
          message={`Sign in to your SampConnect account to connect ${claim}. You’ll only do this once.`}
        />
      ) : null}
      {sampledge ? (
        <button
          type="button"
          disabled={!!busy}
          onClick={() => go(null)}
          data-testid="sampledge-account"
          className="relative flex h-12 w-full items-center justify-center gap-3 rounded-xl bg-accent px-4 text-body font-semibold text-accent-fg shadow-sm transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        >
          <span className="absolute start-4 flex size-6 items-center justify-center">
            {busy === '*' ? (
              <LogoSpinner className="size-5" />
            ) : (
              <UserRound className="size-5" aria-hidden />
            )}
          </span>
          Continue with {SAMPLEDGE_ACCOUNT}
        </button>
      ) : null}
      {big.map((p, i) => (
        <motion.button
          key={p.id}
          type="button"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05 }}
          disabled={!!busy}
          onClick={() => go(p)}
          data-testid={`social-${p.id}`}
          className="group relative flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-border bg-surface-raised px-4 text-body font-semibold text-text shadow-sm transition-[transform,border-color,box-shadow] hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        >
          <span className="absolute start-4 flex size-6 items-center justify-center">
            {busy === p.id ? (
              <LogoSpinner className="size-5" />
            ) : (
              <SignInGlyph icon={p.icon} iconUrl={p.iconUrl} />
            )}
          </span>
          <span>
            {verb} {p.name}
          </span>
          {last === p.id ? (
            <span className="absolute end-3 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
              Last used
            </span>
          ) : null}
        </motion.button>
      ))}
      {small.length || list?.otherLabel ? (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
          {small.map((p) => (
            <button
              key={p.id}
              type="button"
              title={`${verb} ${p.name}`}
              aria-label={`${verb} ${p.name}`}
              disabled={!!busy}
              onClick={() => go(p)}
              data-testid={`social-${p.id}`}
              className="relative flex size-11 items-center justify-center rounded-full border border-border bg-surface-raised shadow-sm transition-[transform,border-color,box-shadow] hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              {busy === p.id ? (
                <LogoSpinner className="size-5" />
              ) : (
                <SignInGlyph icon={p.icon} iconUrl={p.iconUrl} />
              )}
              {last === p.id ? (
                <span className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-accent ring-2 ring-surface-raised" />
              ) : null}
            </button>
          ))}
          {list?.otherLabel ? (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => go(null)}
              className="flex h-11 items-center gap-1.5 rounded-full border border-border bg-surface-raised px-4 text-label text-text-muted shadow-sm hover:text-text disabled:opacity-60"
            >
              <MoreHorizontal className="size-4" aria-hidden /> {list.otherLabel}
            </button>
          ) : null}
        </div>
      ) : null}
      {sampledge && list?.registerUrl ? (
        <p className="text-center text-meta text-text-muted">
          One account for all Samp apps.{' '}
          <a
            href={list.registerUrl}
            className="font-semibold text-accent underline underline-offset-2"
            data-testid="sampledge-create"
          >
            Create a {SAMPLEDGE_ACCOUNT}
          </a>
        </p>
      ) : null}
      <FormError message={error} testId="social-error" />
      <div className="mt-1 flex items-center gap-3 text-meta text-text-subtle" aria-hidden>
        <span className="h-px flex-1 bg-border" />
        or {intent === 'signup' ? 'sign up' : 'continue'} with email
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}

function SocialSignupStep({
  step,
  terms,
  onSession,
  onBack,
  onUsePassword,
}: {
  step: Extract<SocialOutcome, { kind: 'signup' }>;
  terms: SocialProvidersResponse | null;
  onSession: (s: Session) => Promise<void>;
  onBack: () => void;
  onUsePassword: () => void;
}) {
  const [name, setName] = React.useState(step.profile.name);
  const [email, setEmail] = React.useState(step.profile.email ?? '');
  const [code, setCode] = React.useState('');
  const [sent, setSent] = React.useState(false);
  const [agree, setAgree] = React.useState(false);
  const legal = useLegal();
  const [tried, setTried] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [exists, setExists] = React.useState(false);
  const needsCode = step.emailNeedsCode;

  const sendCode = async () => {
    if (!isEmail(email)) return setError('Enter your email address.');
    setPending(true);
    setError(null);
    try {
      await apiRequest('POST', '/v1/auth/social/email-code', {
        body: { ticket: step.ticket, email: email.trim() },
      });
      setSent(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setPending(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!name.trim()) return setError('Enter your name.');
    if (needsCode && !sent) return void sendCode();
    if (needsCode && !/^\d{6}$/.test(code))
      return setError('Enter the 6-digit code we emailed you.');
    if (!agree) return setError('Accept the Terms and Privacy Policy to continue.');
    setPending(true);
    setError(null);
    try {
      const s = await apiRequest<Session>('POST', '/v1/auth/social/register', {
        body: {
          ticket: step.ticket,
          displayName: name.trim(),
          acceptTerms: true,
          legalVersion: legal?.version,
          ...(needsCode ? { email: email.trim(), emailCode: code } : {}),
          device: deviceInfo(),
        },
      });
      setDone(true);
      markSocialSignIn(true);
      await onSession(s);
    } catch (err) {
      setExists(
        err instanceof ApiFailure &&
          (err.error.details as { reason?: string } | undefined)?.reason === 'account_exists',
      );
      setError(errorText(err));
      setPending(false);
    }
  };

  return (
    <motion.form
      onSubmit={(e) => void submit(e)}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col gap-4"
      noValidate
      data-testid="social-signup"
    >
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface-raised p-3.5">
        <div className="relative">
          {step.profile.pictureUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={step.profile.pictureUrl}
              alt=""
              className="size-12 rounded-full object-cover"
            />
          ) : (
            <span className="flex size-12 items-center justify-center rounded-full bg-[linear-gradient(135deg,#0a6a49,#0b7a54)] text-title font-semibold text-white">
              {(name || '?').slice(0, 1).toUpperCase()}
            </span>
          )}
          <span className="absolute -bottom-1 -end-1 flex size-6 items-center justify-center rounded-full bg-surface-raised shadow ring-1 ring-border">
            <SignInGlyph
              icon={signInGlyphKey(step.provider, step.providerName)}
              className="size-3.5"
            />
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-label text-text">Verified by {step.providerName}</p>
          <p className="truncate text-meta text-text-muted">
            {step.profile.email ?? 'No email shared'}
          </p>
        </div>
      </div>
      {!step.signUpAllowed ? (
        <FormError message="New accounts can’t be created this way right now. Sign in with your SampConnect account to connect it." />
      ) : (
        <>
          <AuthField
            id="social-name"
            name="name"
            label="Your name"
            icon={UserRound}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            state={name.trim() ? 'valid' : tried ? 'invalid' : 'idle'}
            error="Enter your name."
          />
          {needsCode ? (
            <>
              <AuthField
                id="social-email"
                name="email"
                type="email"
                label="Email"
                icon={Mail}
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setSent(false);
                }}
                state={isEmail(email) ? 'valid' : tried ? 'invalid' : 'idle'}
                hint={`${step.providerName} didn’t confirm an email, so we’ll send you a code.`}
                error="Enter your email address."
              />
              {sent ? (
                <AuthField
                  id="social-code"
                  name="code"
                  label="6-digit code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  state={/^\d{6}$/.test(code) ? 'valid' : 'idle'}
                  hint={`We sent it to ${email.trim()}.`}
                />
              ) : null}
            </>
          ) : null}
          <LegalConsent
            id="social-terms"
            checked={agree}
            onChange={setAgree}
            invalid={tried && !agree}
            termsUrl={terms?.termsUrl}
            privacyUrl={terms?.privacyUrl}
          >
            SampConnect gets only your name, email and photo from {step.providerName}, never your
            password or posts.
          </LegalConsent>
          <FormError message={error} testId="social-signup-error" notice={exists} />
          <SubmitButton pending={pending} done={done}>
            {needsCode && !sent ? 'Send code' : 'Create my account'}
          </SubmitButton>
        </>
      )}
      <button
        type="button"
        onClick={onUsePassword}
        className={cn(
          'rounded-xl border border-border px-4 py-3 text-label text-text transition-colors hover:border-accent',
          exists && 'border-accent bg-accent-soft',
        )}
        data-testid="social-have-account"
      >
        I already have a SampConnect account
      </button>
      <button
        type="button"
        onClick={onBack}
        className="flex items-center justify-center gap-1.5 text-label text-text-muted hover:text-text"
      >
        <ArrowLeft className="size-4" aria-hidden /> Use another way
      </button>
    </motion.form>
  );
}

function SocialChooseStep({
  step,
  onSession,
  onBack,
}: {
  step: Extract<SocialOutcome, { kind: 'choose' }>;
  onSession: (s: Session) => Promise<void>;
  onBack: () => void;
}) {
  const [pending, setPending] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const pick = async (slug: string) => {
    setPending(slug);
    setError(null);
    try {
      const o = await apiRequest<SocialOutcome>('POST', '/v1/auth/social/choose', {
        body: { ticket: step.ticket, slug, device: deviceInfo() },
      });
      if (o.kind === 'session') {
        markSocialSignIn(true);
        await onSession(o.session);
      } else setError('Finish signing in with your authenticator code from the sign-in page.');
    } catch (e) {
      setError(errorText(e));
      setPending(null);
    }
  };
  return (
    <div className="flex flex-col gap-3" data-testid="social-choose">
      <FormError notice message="This sign-in is linked to more than one account. Which one?" />
      <AnimatePresence>
        {step.workspaces.map((w) => (
          <button
            key={w.slug}
            type="button"
            disabled={!!pending}
            onClick={() => void pick(w.slug)}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3 text-left transition-[transform,border-color,box-shadow] hover:-translate-y-0.5 hover:border-accent hover:shadow-md disabled:opacity-50"
          >
            <span className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-lg bg-[linear-gradient(135deg,#0a6a49,#0b7a54)] text-label font-semibold text-white">
                {w.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="text-label text-text">{w.name}</span>
            </span>
            {pending === w.slug ? (
              <LogoSpinner className="size-4" />
            ) : (
              <span className="text-meta text-text-subtle">
                {w.personal ? 'Personal account' : w.slug}
              </span>
            )}
          </button>
        ))}
      </AnimatePresence>
      <FormError message={error} />
      <button
        type="button"
        onClick={onBack}
        className="flex items-center justify-center gap-1.5 text-label text-text-muted hover:text-text"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back
      </button>
    </div>
  );
}
