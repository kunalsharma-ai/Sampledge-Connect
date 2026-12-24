'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Building2,
  CreditCard,
  KeyRound,
  LockKeyhole,
  Mail,
  Rocket,
  UserRound,
  ServerCog,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  CONSOLE_TENANT_SLUG,
  PASSWORD_CHANGE_REQUIRED,
  type ConsoleSetupStatus,
  type MfaChallenge,
  type OneTimeCodeSent,
} from '@sampledge/contracts';
import {
  AuthField,
  CheckRow,
  EyeToggle,
  FormError,
  PasswordChecklist,
  SubmitButton,
  isEmail,
  passwordOk,
} from '@/components/auth/fields';
import { LogoMark } from '@/components/brand';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { signInErrorText } from '@/lib/login-errors';
import { consoleRemember, setConsoleRemember } from './remember';

type Step =
  'password' | 'new-password' | 'code' | 'forgot' | 'forgot-sent' | 'setup' | 'setup-code';

/** Seconds until a "Send a new code" link works again (ticks every second). */
function useCountdown(until: string | null | undefined) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!until) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [until]);
  return until ? Math.max(0, Math.ceil((Date.parse(until) - now) / 1000)) : 0;
}

/** Six boxes for a 6-digit one-time code: typing, paste and backspace move between them. */
function CodeBoxes({
  value,
  onChange,
  idPrefix,
}: {
  value: string;
  onChange: (v: string) => void;
  idPrefix: string;
}) {
  const refs = React.useRef<(HTMLInputElement | null)[]>([]);
  const digits = value.padEnd(6, ' ').slice(0, 6).split('');
  const set = (i: number, d: string) => {
    const next = digits.slice();
    next[i] = d || ' ';
    onChange(next.join('').replace(/\s+$/, ''));
  };
  return (
    <div className="flex justify-between gap-2" role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input
          key={i}
          id={`${idPrefix}-${i}`}
          ref={(el) => {
            refs.current[i] = el;
          }}
          aria-label={`Digit ${i + 1}`}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoFocus={i === 0}
          maxLength={6}
          value={d.trim()}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '');
            if (v.length > 1) {
              // Pasted or autofilled: spread the digits from here.
              const next = (value.slice(0, i) + v).slice(0, 6);
              onChange(next);
              refs.current[Math.min(next.length, 5)]?.focus();
              return;
            }
            set(i, v);
            if (v && i < 5) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !d.trim() && i > 0) refs.current[i - 1]?.focus();
          }}
          className="h-14 w-full min-w-0 rounded-xl border border-border bg-surface text-center font-mono text-h2 text-text shadow-sm outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30"
        />
      ))}
    </div>
  );
}

const FEATURES = [
  { icon: Building2, label: 'Clients & workspaces', color: '#3b82f6' },
  { icon: CreditCard, label: 'Plans & billing', color: '#22c55e' },
  { icon: Users, label: 'People & access', color: '#a855f7' },
  { icon: ShieldCheck, label: 'Security & audit', color: '#14b8a6' },
  { icon: ServerCog, label: 'System health', color: '#f59e0b' },
];

/** The scene behind the console sign-in: aurora light, a grid, glass blocks and orbit rings. */
function Scene() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0 bg-[#060b18]" />
      <div className="sc-console-aurora" />
      <div className="sc-grid-bg absolute inset-0 opacity-60" />
      <div
        className="sc-console-cube left-[6%] top-[14%] size-28"
        style={{ animationDelay: '-2s' }}
      />
      <div
        className="sc-console-cube bottom-[10%] left-[38%] size-20"
        style={{ animationDelay: '-5s' }}
      />
      <div
        className="sc-console-cube right-[8%] top-[8%] size-16"
        style={{ animationDelay: '-7s' }}
      />
      <div className="sc-noise absolute inset-0" />
    </div>
  );
}

/** The SampConnect logo inside two orbiting rings (still when reduced motion is on). */
function OrbitLogo() {
  return (
    <div className="relative grid size-40 place-items-center" aria-hidden>
      <div className="sc-console-ring inset-0" style={{ ['--dot' as string]: '#fbbf24' }} />
      <div
        className="sc-console-ring inset-5"
        style={{
          ['--dot' as string]: '#34d399',
          animationDirection: 'reverse',
          animationDuration: '26s',
        }}
      />
      <div className="absolute inset-10 rounded-full bg-emerald-400/20 blur-2xl" />
      <LogoMark className="relative size-16 drop-shadow-[0_12px_30px_rgba(16,185,129,0.55)]" />
    </div>
  );
}

export function ConsoleSignIn({ notice }: { notice?: string | null }) {
  const auth = useAuth();
  const reduce = useReducedMotion();
  const [step, setStep] = React.useState<Step>('password');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [next, setNext] = React.useState('');
  const [nextAgain, setNextAgain] = React.useState('');
  const [code, setCode] = React.useState('');
  const [recovery, setRecovery] = React.useState(false);
  const [show, setShow] = React.useState(false);
  const [remember, setRemember] = React.useState(true);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(notice ?? null);
  const [challenge, setChallenge] = React.useState<MfaChallenge | null>(null);
  const [tried, setTried] = React.useState(false);
  const [setupCode, setSetupCode] = React.useState('');
  /** false in the first minutes after the server started (no code needed then). */
  const [codeRequired, setCodeRequired] = React.useState(true);
  const [name, setName] = React.useState('');
  /** Where the setup page's one-time code went, once sent. */
  const [sent, setSent] = React.useState<OneTimeCodeSent | null>(null);
  const [emailReady, setEmailReady] = React.useState(false);
  const [emailCode, setEmailCode] = React.useState('');
  const [resendAfter, setResendAfter] = React.useState<string | null>(null);
  const resendIn = useCountdown(resendAfter);

  React.useEffect(() => {
    const r = consoleRemember();
    setRemember(r.remember);
    setEmail((e) => e || r.email);
    // First run: no Console Admin exists yet, so the console offers to create one.
    apiRequest<ConsoleSetupStatus>('GET', '/v1/console/setup')
      .then((s) => {
        if (!s.needed) return;
        setCodeRequired(s.codeRequired !== false);
        setEmailReady(!!s.emailReady);
        setStep('setup');
      })
      .catch(() => undefined);
  }, []);

  const finish = () => setConsoleRemember(remember, email.trim());

  async function signIn(withNew?: string) {
    setPending(true);
    setError(null);
    try {
      const c = await auth.login({
        console: true,
        email: email.trim(),
        password,
        remember,
        ...(withNew ? { newPassword: withNew } : {}),
      });
      if (c) {
        setChallenge(c);
        setResendAfter(c.sent?.resendAfter ?? null);
        setCode('');
        setStep('code');
      } else finish();
    } catch (e) {
      if (
        e instanceof ApiFailure &&
        (e.error.details as { reason?: string } | undefined)?.reason === PASSWORD_CHANGE_REQUIRED
      ) {
        setStep('new-password');
        setError(null);
      } else setError(signInErrorText(e));
    } finally {
      setPending(false);
    }
  }

  const isEmailCode = !!challenge?.methods.includes('email');

  /** Setup step 1 → 2: sends the one-time code (to the email typed, or the API log). */
  async function sendSetupCode() {
    setPending(true);
    setError(null);
    try {
      const r = await apiRequest<OneTimeCodeSent>('POST', '/v1/console/setup/code', {
        body: {
          ...(codeRequired ? { setupCode } : {}),
          name: name.trim(),
          email: email.trim(),
        },
      });
      setSent(r);
      setResendAfter(r.resendAfter);
      setEmailCode('');
      setStep('setup-code');
    } catch (err) {
      const reason = (
        err instanceof ApiFailure ? (err.error.details as { reason?: string } | undefined) : null
      )?.reason;
      if (reason === 'setup_code_invalid' && !codeRequired) {
        setCodeRequired(true);
        setStep('setup');
        setError('The first minutes after the server started are over. Enter the setup code.');
      } else if (reason === 'setup_closed') {
        setStep('password');
        setError('The console is already set up. Sign in with your console account.');
      } else setError(err instanceof ApiFailure ? err.error.message : signInErrorText(err));
    } finally {
      setPending(false);
    }
  }

  /** "Send a new code" on an email sign-in code step. */
  async function resendSignInCode() {
    if (!challenge) return;
    setError(null);
    try {
      const c = await apiRequest<MfaChallenge>('POST', '/v1/auth/mfa/resend', {
        body: { challengeId: challenge.challengeId },
      });
      setChallenge(c);
      setResendAfter(c.sent?.resendAfter ?? null);
      setCode('');
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : signInErrorText(err));
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (step === 'password') {
      if (!isEmail(email) || !password) return;
      await signIn();
    } else if (step === 'setup') {
      if ((codeRequired && setupCode.trim().length < 8) || !name.trim() || !isEmail(email)) return;
      if (!passwordOk(next) || next !== nextAgain) return;
      await sendSetupCode();
    } else if (step === 'setup-code') {
      if (emailCode.length !== 6) {
        setError('Enter the 6-digit code.');
        return;
      }
      setPending(true);
      setError(null);
      try {
        await apiRequest('POST', '/v1/console/setup', {
          body: {
            ...(codeRequired ? { setupCode } : {}),
            emailCode,
            name: name.trim(),
            email: email.trim(),
            password: next,
          },
        });
        setPassword(next);
        // Signed straight in. Two-step verification is optional (My account → Security).
        const c = await auth.login({
          console: true,
          email: email.trim(),
          password: next,
          remember,
        });
        if (c) {
          setChallenge(c);
          setResendAfter(c.sent?.resendAfter ?? null);
          setCode('');
          setStep('code');
        } else finish();
      } catch (err) {
        const reason = (
          err instanceof ApiFailure ? (err.error.details as { reason?: string } | undefined) : null
        )?.reason;
        if (reason === 'setup_code_invalid' && !codeRequired) {
          // The no-code window closed while the form was open: ask for the code now.
          setCodeRequired(true);
          setStep('setup');
          setError('The first minutes after the server started are over. Enter the setup code.');
        } else if (reason === 'setup_email_code_expired' || reason === 'setup_email_code_missing') {
          setEmailCode('');
          setResendAfter(null);
          setError(err instanceof ApiFailure ? err.error.message : signInErrorText(err));
        } else if (reason === 'setup_closed') {
          setStep('password');
          setError('The console is already set up. Sign in with your console account.');
        } else setError(err instanceof ApiFailure ? err.error.message : signInErrorText(err));
      } finally {
        setPending(false);
      }
    } else if (step === 'new-password') {
      if (!passwordOk(next) || next !== nextAgain) return;
      await signIn(next);
    } else if (step === 'code' && challenge) {
      setPending(true);
      setError(null);
      if (isEmailCode && code.replace(/\D/g, '').length !== 6) {
        setError('Enter the 6-digit code.');
        setPending(false);
        return;
      }
      try {
        await auth.verifyMfa(challenge.challengeId, code.trim());
        finish();
      } catch (err) {
        setError(signInErrorText(err));
      } finally {
        setPending(false);
      }
    } else if (step === 'forgot') {
      if (!isEmail(email)) return;
      setPending(true);
      try {
        await apiRequest('POST', '/v1/auth/password/forgot', {
          body: { tenantSlug: CONSOLE_TENANT_SLUG, email: email.trim() },
        });
        setStep('forgot-sent');
      } catch (err) {
        setError(signInErrorText(err));
      } finally {
        setPending(false);
      }
    }
  }

  const codeWhere = (s: OneTimeCodeSent | null | undefined) =>
    s?.sentTo === 'email'
      ? `We emailed a 6-digit code to ${s.email}. It works once, for 10 minutes.`
      : 'Email isn’t set up on this server yet, so the 6-digit code is in the API log. It works once, for 10 minutes.';
  const title =
    step === 'setup-code'
      ? 'Enter your one-time code'
      : step === 'setup'
        ? 'Set up the Console'
        : step === 'new-password'
          ? 'Choose your own password'
          : step === 'code'
            ? isEmailCode
              ? 'Check your email'
              : 'Two-step verification'
            : step === 'forgot' || step === 'forgot-sent'
              ? 'Reset your password'
              : 'Sign in to the Console';
  const subtitle =
    step === 'setup-code'
      ? codeWhere(sent)
      : step === 'setup'
        ? `Create the first Console Admin login. This page works only once, until a Console Admin exists. Next we send a one-time code ${emailReady ? 'to this email' : 'to the API log (email isn’t set up yet)'}.`
        : step === 'new-password'
          ? 'You signed in with a temporary password. Choose a new one to continue.'
          : step === 'code'
            ? isEmailCode
              ? codeWhere(challenge?.sent)
              : recovery
                ? 'Enter one of your recovery codes.'
                : 'Enter the 6-digit code from your authenticator app.'
            : step === 'forgot'
              ? 'We’ll email a reset link to your console account.'
              : step === 'forgot-sent'
                ? 'If that email has a console account, a reset link is on its way.'
                : 'For the SampConnect team only. Workspace accounts sign in at the app.';

  return (
    <main
      className="relative isolate min-h-dvh overflow-hidden text-white"
      data-testid="console-sign-in"
    >
      <Scene />
      <div className="relative z-10 mx-auto grid min-h-dvh max-w-7xl grid-cols-1 items-center gap-12 px-5 py-10 sm:px-8 lg:grid-cols-[1.1fr_minmax(0,460px)]">
        <section className="hidden lg:block">
          <motion.div
            initial={{ opacity: 0, x: reduce ? 0 : -24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            <OrbitLogo />
            <p className="mt-6 text-meta font-semibold uppercase tracking-[0.28em] text-emerald-300">
              SampConnect Console
            </p>
            <h1 className="mt-3 max-w-xl font-display text-[44px] font-bold leading-[1.08] tracking-tight">
              Run SampConnect{' '}
              <span className="bg-[linear-gradient(100deg,#34d399,#60a5fa_45%,#f472b6)] bg-clip-text text-transparent">
                from one place.
              </span>
            </h1>
            <p className="mt-4 max-w-lg text-body text-white/70">
              Set up clients, choose their plans, look after people and keep the platform healthy.
              Separate from every workspace.
            </p>
            <ul className="mt-8 flex max-w-xl flex-wrap gap-2.5">
              {FEATURES.map((f, i) => (
                <motion.li
                  key={f.label}
                  initial={{ opacity: 0, y: reduce ? 0 : 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.25 + i * 0.07, duration: 0.4 }}
                  className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] py-1.5 pl-1.5 pr-3.5 text-label text-white/85 backdrop-blur"
                >
                  <span
                    className="sc-console-tile size-7 rounded-full"
                    style={{ ['--tile' as string]: f.color }}
                  >
                    <f.icon className="size-3.5" />
                  </span>
                  {f.label}
                </motion.li>
              ))}
            </ul>
          </motion.div>
        </section>

        <motion.section
          initial={{ opacity: 0, y: reduce ? 0 : 18, scale: reduce ? 1 : 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="sc-console-glass w-full rounded-[28px] p-7 text-text sm:p-9"
        >
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <LogoMark className="size-10" />
            <div>
              <p className="font-display text-h3 text-text">SampConnect</p>
              <p className="text-meta font-semibold uppercase tracking-[0.2em] text-accent">
                Console
              </p>
            </div>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              initial={{ opacity: 0, x: reduce ? 0 : 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: reduce ? 0 : -16 }}
              transition={{ duration: 0.25 }}
            >
              <h2 className="font-display text-h2 text-text">{title}</h2>
              <p className="mt-1.5 text-label font-normal text-text-muted">{subtitle}</p>
              <form className="mt-6 flex flex-col gap-4" onSubmit={submit} noValidate>
                {step === 'setup' ? (
                  <>
                    {codeRequired ? (
                      <>
                        <AuthField
                          id="console-setup-code"
                          label="Setup code"
                          icon={Rocket}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="XXXX-XXXX-XXXX-XXXX"
                          value={setupCode}
                          onChange={(e) => setSetupCode(e.target.value.toUpperCase())}
                          state={tried && setupCode.trim().length < 8 ? 'invalid' : 'idle'}
                          error="Enter the setup code from the API log"
                          autoFocus
                        />
                        <p className="-mt-2 text-meta text-text-subtle">
                          On the server run{' '}
                          <code className="font-mono">docker compose logs api</code> and copy the
                          code under “SampConnect Console has no Console Admin yet”, or restart the
                          API and open this page within 30 minutes.
                        </p>
                      </>
                    ) : null}
                    <AuthField
                      id="console-setup-name"
                      label="Your name"
                      icon={UserRound}
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      state={name.trim() ? 'valid' : tried ? 'invalid' : 'idle'}
                      error="Enter your name"
                      autoFocus={!codeRequired}
                    />
                    <AuthField
                      id="console-setup-email"
                      label="Work email"
                      icon={Mail}
                      type="email"
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      state={isEmail(email) ? 'valid' : tried && email ? 'invalid' : 'idle'}
                      error="Enter a valid email"
                    />
                    <AuthField
                      id="console-setup-password"
                      label="Password"
                      icon={KeyRound}
                      type={show ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={next}
                      onChange={(e) => setNext(e.target.value)}
                      trailing={<EyeToggle shown={show} onToggle={() => setShow(!show)} />}
                    />
                    <PasswordChecklist value={next} />
                    <AuthField
                      id="console-setup-password-again"
                      label="Type it again"
                      icon={KeyRound}
                      type={show ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={nextAgain}
                      onChange={(e) => setNextAgain(e.target.value)}
                      state={nextAgain ? (nextAgain === next ? 'valid' : 'invalid') : 'idle'}
                      error="The passwords don’t match"
                    />
                  </>
                ) : null}
                {step === 'setup-code' ? (
                  <>
                    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-sunken p-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
                        {sent?.sentTo === 'email' ? (
                          <Mail className="size-4" aria-hidden />
                        ) : (
                          <ServerCog className="size-4" aria-hidden />
                        )}
                      </span>
                      <div className="min-w-0 text-label">
                        <p className="truncate font-semibold text-text">{email.trim()}</p>
                        <p className="text-meta text-text-muted">
                          {sent?.sentTo === 'email' ? (
                            'Check your inbox (and spam).'
                          ) : (
                            <>
                              Run <code className="font-mono">docker compose logs api</code> and
                              copy the code under “Console setup: one-time code”.
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    <CodeBoxes
                      value={emailCode}
                      onChange={setEmailCode}
                      idPrefix="console-setup-otp"
                    />
                    <div className="flex items-center justify-between gap-3 text-label">
                      <button
                        type="button"
                        onClick={() => {
                          setStep('setup');
                          setError(null);
                        }}
                        className="flex items-center gap-1.5 text-text-muted hover:text-text"
                      >
                        <ArrowLeft className="size-4" /> Change details
                      </button>
                      <button
                        type="button"
                        disabled={resendIn > 0 || pending}
                        onClick={() => void sendSetupCode()}
                        className="text-accent hover:underline disabled:cursor-default disabled:text-text-subtle disabled:no-underline"
                      >
                        {resendIn > 0 ? `Send a new code in ${resendIn}s` : 'Send a new code'}
                      </button>
                    </div>
                  </>
                ) : null}
                {step === 'password' || step === 'forgot' ? (
                  <AuthField
                    id="console-email"
                    label="Work email"
                    icon={Mail}
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    state={isEmail(email) ? 'valid' : tried && email ? 'invalid' : 'idle'}
                    error="Enter the email of your console account"
                    autoFocus={!email}
                  />
                ) : null}
                {step === 'password' ? (
                  <>
                    <AuthField
                      id="console-password"
                      label="Password"
                      icon={LockKeyhole}
                      type={show ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      state={tried && !password ? 'invalid' : 'idle'}
                      error="Enter your password"
                      trailing={<EyeToggle shown={show} onToggle={() => setShow(!show)} />}
                      autoFocus={!!email}
                    />
                    <div className="flex items-center justify-between gap-3">
                      <CheckRow id="console-remember" checked={remember} onChange={setRemember}>
                        Remember me
                      </CheckRow>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setTried(false);
                          setStep('forgot');
                        }}
                        className="text-label text-accent hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                  </>
                ) : null}
                {step === 'new-password' ? (
                  <>
                    <AuthField
                      id="console-new"
                      label="New password"
                      icon={KeyRound}
                      type={show ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={next}
                      onChange={(e) => setNext(e.target.value)}
                      trailing={<EyeToggle shown={show} onToggle={() => setShow(!show)} />}
                      autoFocus
                    />
                    <PasswordChecklist value={next} />
                    <AuthField
                      id="console-new-again"
                      label="Type it again"
                      icon={KeyRound}
                      type={show ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={nextAgain}
                      onChange={(e) => setNextAgain(e.target.value)}
                      state={nextAgain ? (nextAgain === next ? 'valid' : 'invalid') : 'idle'}
                      error="The passwords don’t match"
                    />
                  </>
                ) : null}
                {step === 'code' && isEmailCode ? (
                  <>
                    <CodeBoxes value={code} onChange={setCode} idPrefix="console-email-otp" />
                    <button
                      type="button"
                      disabled={resendIn > 0}
                      onClick={() => void resendSignInCode()}
                      className="w-fit text-label text-accent hover:underline disabled:cursor-default disabled:text-text-subtle disabled:no-underline"
                    >
                      {resendIn > 0 ? `Send a new code in ${resendIn}s` : 'Send a new code'}
                    </button>
                  </>
                ) : null}
                {step === 'code' && !isEmailCode ? (
                  <>
                    <AuthField
                      id="console-code"
                      label={recovery ? 'Recovery code' : 'Code'}
                      icon={ShieldCheck}
                      inputMode={recovery ? 'text' : 'numeric'}
                      autoComplete="one-time-code"
                      maxLength={recovery ? 12 : 6}
                      placeholder={recovery ? 'xxxx-xxxx' : '123456'}
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => (setRecovery(!recovery), setCode(''))}
                      className="w-fit text-label text-accent hover:underline"
                    >
                      {recovery
                        ? 'Use the authenticator app'
                        : 'Lost your phone? Use a recovery code'}
                    </button>
                  </>
                ) : null}
                <FormError message={error} testId="console-error" />
                {step !== 'forgot-sent' ? (
                  <SubmitButton pending={pending}>
                    {step === 'setup'
                      ? 'Send code'
                      : step === 'setup-code'
                        ? 'Verify and create Console Admin'
                        : step === 'password'
                          ? 'Sign in'
                          : step === 'new-password'
                            ? 'Save and sign in'
                            : step === 'code'
                              ? 'Verify'
                              : 'Send reset link'}
                  </SubmitButton>
                ) : null}
                {step !== 'password' && step !== 'setup' && step !== 'setup-code' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStep('password');
                      setError(null);
                      setCode('');
                      setChallenge(null);
                    }}
                    className="flex w-fit items-center gap-1.5 text-label text-text-muted hover:text-text"
                  >
                    <ArrowLeft className="size-4" /> Back to sign in
                  </button>
                ) : null}
              </form>
            </motion.div>
          </AnimatePresence>
          <p className="mt-7 flex items-center gap-2 border-t border-border pt-5 text-meta text-text-subtle">
            <ShieldCheck className="size-4 text-success" aria-hidden />
            One-time codes work once and run out after 10 minutes. Two-step verification and email
            sign-in codes are optional (My account). Every sign-in is recorded in the audit log.
          </p>
        </motion.section>
      </div>
    </main>
  );
}
