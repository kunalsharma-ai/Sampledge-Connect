'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, LockKeyhole, MailCheck, ShieldCheck } from 'lucide-react';
import { Button, LogoSpinner } from '@sampledge/ui';
import {
  SAMPLEDGE_ACCOUNT,
  type LoginWorkspaceChoice,
  type SampledgeOutcome,
} from '@sampledge/contracts';
import { AuthShell } from '@/components/auth-shell';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { deviceInfo } from '@/lib/auth-store';
import { requestGreeting } from '@/lib/remember-me';
import { finishSampledge, mayRestart, sampledgeDone, startSampledge } from '@/lib/sampledge';
import { returnToApp, returnToPlace } from '@/lib/section-url';
import { readSocialReturn, rememberClaim } from '@/lib/social';
import { AuthField, EyeToggle, FormError, SubmitButton } from './fields';

const errorText = (e: unknown) =>
  e instanceof ApiFailure
    ? e.error.message
    : 'Couldn’t reach SampConnect. Check your connection and try again.';

type Step = Exclude<SampledgeOutcome, { kind: 'session' }>;

/**
 * The whole sign-in with a Sampledge account on one page (docs/sampledge-account.md): it leaves for
 * the identity server at once, and comes back here with a one-time code.
 */
export function SampledgeScreen() {
  const auth = useAuth();
  const router = useRouter();
  const [step, setStep] = React.useState<Step | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [connected, setConnected] = React.useState(false);

  const start = React.useCallback((button?: string | null, loginHint?: string | null) => {
    setError(null);
    startSampledge({ button, loginHint }).catch(() =>
      setError('This browser can’t start the sign-in. Allow site storage, then try again.'),
    );
  }, []);

  const arrive = async (o: SampledgeOutcome) => {
    if (o.kind !== 'session') return setStep(o);
    sampledgeDone();
    setConnected(o.linked);
    await auth.adoptSession(o.session);
    requestGreeting('login');
    // Long enough to read that the accounts are connected now.
    if (o.linked) await new Promise((r) => setTimeout(r, 1800));
    router.replace(returnToApp());
  };

  const opened = React.useRef(false);
  React.useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const back = readSocialReturn();
    if (!back) {
      const q = new URLSearchParams(window.location.search);
      returnToPlace(q.get('return'));
      return start(q.get('button'), q.get('login_hint'));
    }
    if ('error' in back) return setError(back.error);
    Promise.resolve()
      .then(() => finishSampledge(back.code))
      .then((o) => {
        if (o) return arrive(o);
        if (mayRestart()) return start();
        setError('The sign-in was started in another browser window. Try again here.');
      })
      .catch((e: unknown) => setError(errorText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copy = connected
    ? ['Connected', `From now on you can sign in with your ${SAMPLEDGE_ACCOUNT}.`]
    : error
      ? ['We couldn’t sign you in', 'Nothing was changed.']
      : step?.kind === 'mfa'
        ? ['Two-step verification', 'Enter your code for SampConnect to finish signing in.']
        : step?.kind === 'choose'
          ? ['Which workspace?', 'Your email belongs to more than one workspace.']
          : step?.kind === 'confirm'
            ? ['Is this your account?', 'We ask only once, then your accounts are connected.']
            : step?.kind === 'no_access'
              ? [
                  'You have no access to SampConnect yet',
                  `${step.email ?? `This ${SAMPLEDGE_ACCOUNT}`} is not connected to a SampConnect account.`,
                ]
              : ['Signing you in', `With your ${SAMPLEDGE_ACCOUNT}.`];

  return (
    <AuthShell
      title={copy[0]!}
      subtitle={copy[1]!}
      footer={
        <Link href="/login" className="font-semibold text-accent underline underline-offset-2">
          Use another way to sign in
        </Link>
      }
    >
      <div className="flex flex-col gap-4" data-testid="sampledge">
        {connected ? (
          <p role="status" className="flex items-center gap-2 text-label text-text">
            <CheckCircle2 className="size-5 text-success" aria-hidden />
            Your password keeps working. We’ve emailed you about this change.
          </p>
        ) : error ? (
          <>
            <FormError message={error} testId="sampledge-error" />
            <Button onClick={() => start()}>Try again</Button>
          </>
        ) : step?.kind === 'mfa' ? (
          <TwoStep
            email={step.challenge.methods.includes('email')}
            verify={async (code) => {
              await auth.verifyMfa(step.challenge.challengeId, code);
              sampledgeDone();
              requestGreeting('login');
              router.replace(returnToApp());
            }}
          />
        ) : step?.kind === 'choose' ? (
          <Choose step={step} onDone={arrive} />
        ) : step?.kind === 'confirm' ? (
          <Confirm step={step} onDone={arrive} />
        ) : step?.kind === 'no_access' ? (
          <NoAccess step={step} />
        ) : (
          <div role="status" className="flex items-center gap-3 text-body text-text-muted">
            <LogoSpinner className="size-6" /> One moment…
          </div>
        )}
      </div>
    </AuthShell>
  );
}

function TwoStep({ email, verify }: { email: boolean; verify: (code: string) => Promise<void> }) {
  const [code, setCode] = React.useState('');
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!code.trim()) return setError('Enter your code.');
        setPending(true);
        setError(null);
        verify(code.trim()).catch((err: unknown) => {
          setError(errorText(err));
          setPending(false);
        });
      }}
    >
      <AuthField
        id="code"
        name="code"
        label="Code"
        icon={ShieldCheck}
        autoComplete="one-time-code"
        maxLength={12}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        hint={
          email
            ? 'We emailed you a 6-digit code.'
            : 'The 6-digit code from your authenticator app, or a recovery code.'
        }
      />
      <FormError message={error} />
      <SubmitButton pending={pending} done={false}>
        Verify and sign in
      </SubmitButton>
    </form>
  );
}

function Choose({
  step,
  onDone,
}: {
  step: Extract<Step, { kind: 'choose' }>;
  onDone: (o: SampledgeOutcome) => Promise<void>;
}) {
  const [pending, setPending] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const pick = async (w: LoginWorkspaceChoice) => {
    setPending(w.slug);
    setError(null);
    try {
      await onDone(
        await apiRequest<SampledgeOutcome>('POST', '/v1/auth/sampledge/choose', {
          body: { ticket: step.ticket, slug: w.slug, device: deviceInfo() },
        }),
      );
    } catch (e) {
      setError(errorText(e));
      setPending(null);
    }
  };
  return (
    <>
      <ul className="grid gap-2">
        {step.workspaces.map((w) => (
          <li key={w.slug}>
            <button
              type="button"
              disabled={!!pending}
              onClick={() => void pick(w)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3 text-start transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <span className="text-label text-text">{w.name}</span>
              {pending === w.slug ? (
                <LogoSpinner className="size-4" />
              ) : (
                <span className="text-meta text-text-subtle">
                  {w.personal ? 'Personal account' : w.slug}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      <FormError message={error} />
    </>
  );
}

/** The email was never confirmed here, so the password (or an emailed link) proves it once. */
function Confirm({
  step,
  onDone,
}: {
  step: Extract<Step, { kind: 'confirm' }>;
  onDone: (o: SampledgeOutcome) => Promise<void>;
}) {
  const [password, setPassword] = React.useState('');
  const [show, setShow] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return setError('Enter your password.');
    setPending(true);
    setError(null);
    try {
      await onDone(
        await apiRequest<SampledgeOutcome>('POST', '/v1/auth/sampledge/confirm', {
          body: { ticket: step.ticket, slug: step.workspace.slug, password, device: deviceInfo() },
        }),
      );
    } catch (err) {
      setError(errorText(err));
      setPending(false);
    }
  };
  const sendLink = async () => {
    setError(null);
    try {
      await apiRequest('POST', '/v1/auth/password/forgot', {
        body: { tenantSlug: step.workspace.slug, email: step.email },
      });
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border border-border bg-surface-sunken p-4 text-meta">
        <dt className="text-text-subtle">Workspace</dt>
        <dd className="min-w-0 break-words font-medium text-text">{step.workspace.name}</dd>
        <dt className="text-text-subtle">Email</dt>
        <dd className="min-w-0 break-words font-medium text-text">{step.email}</dd>
      </dl>
      {sent ? (
        <p role="status" className="flex items-start gap-2 text-label text-text">
          <MailCheck className="size-5 shrink-0 text-success" aria-hidden />
          Open the link we emailed to {step.email} and choose a password. Then continue with your{' '}
          {SAMPLEDGE_ACCOUNT} again.
        </p>
      ) : step.hasPassword ? (
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
          <input type="email" autoComplete="username" value={step.email} readOnly hidden />
          <AuthField
            id="password"
            name="password"
            label="Your SampConnect password"
            icon={LockKeyhole}
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            trailing={<EyeToggle shown={show} onToggle={() => setShow((s) => !s)} />}
          />
          <FormError message={error} testId="sampledge-confirm-error" />
          <SubmitButton pending={pending} done={false}>
            Connect and sign in
          </SubmitButton>
          <button
            type="button"
            onClick={() => void sendLink()}
            className="text-label text-accent hover:underline"
          >
            Forgot password?
          </button>
        </form>
      ) : (
        <>
          <p className="text-body text-text-muted">
            This account has no password yet. We’ll email you a link to confirm that it is yours.
          </p>
          <FormError message={error} />
          <Button onClick={() => void sendLink()}>Email me the link</Button>
        </>
      )}
    </>
  );
}

function NoAccess({ step }: { step: Extract<Step, { kind: 'no_access' }> }) {
  return (
    <>
      <p className="text-body text-text-muted">
        Were you invited by your company? Then ask your administrator, or open the link in your
        invitation email.
      </p>
      {step.registerUrl ? (
        <a
          href={step.registerUrl}
          className="flex h-12 items-center justify-center rounded-xl bg-accent px-4 text-label font-semibold text-accent-fg hover:opacity-90"
          data-testid="sampledge-register"
        >
          Get SampConnect
        </a>
      ) : null}
      <Link
        href="/login"
        onClick={() => rememberClaim(step.ticket, SAMPLEDGE_ACCOUNT, true)}
        className="rounded-xl border border-border px-4 py-3 text-center text-label text-text transition-colors hover:border-accent"
        data-testid="sampledge-have-account"
      >
        I already have a SampConnect account
      </Link>
    </>
  );
}
