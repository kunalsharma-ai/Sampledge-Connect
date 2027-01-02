'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LockKeyhole, MailCheck } from 'lucide-react';
import {
  CONSOLE_TENANT_SLUG,
  NETWORK_TENANT_SLUG,
  SAMPLEDGE_ACCOUNT,
  type InvitationPreview,
} from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { AuthShell } from '@/components/auth-shell';
import {
  AuthField,
  EyeToggle,
  FormError,
  PasswordChecklist,
  SubmitButton,
  passwordOk,
} from '@/components/auth/fields';
import { ApiFailure, apiRequest } from '@/lib/api';
import { acceptWithSampledge } from '@/lib/sampledge';

/** Opened from an invitation email: /activate#token=... (docs/email.md → Invitations). */
export default function ActivatePage() {
  const t = useT();
  const router = useRouter();
  const [token, setToken] = React.useState<string | null>(null);
  const [invite, setInvite] = React.useState<InvitationPreview | null>(null);
  const [problem, setProblem] = React.useState<string | null>(null);
  const [pw, setPw] = React.useState('');
  const [again, setAgain] = React.useState('');
  const [show, setShow] = React.useState(false);
  const [tried, setTried] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [joining, setJoining] = React.useState(false);
  const [renewed, setRenewed] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const failure = React.useCallback(
    (e: unknown) =>
      e instanceof ApiFailure
        ? e.error.message
        : t('Couldn’t reach SampConnect. Check your connection and try again.'),
    [t],
  );

  const opened = React.useRef(false);
  React.useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const key = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
    // Keep the link's token out of history and referrers.
    window.history.replaceState(null, '', window.location.pathname);
    setToken(key);
    if (!key) {
      setProblem(t('This page needs the link from your invitation email.'));
      return;
    }
    apiRequest<InvitationPreview>('POST', '/v1/auth/invitation', { body: { token: key } })
      .then(setInvite)
      .catch((e) => setProblem(failure(e)));
  }, [t, failure]);

  const match = again.length > 0 && again === pw;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!token || !passwordOk(pw) || !match || pending) return;
    setPending(true);
    setError(null);
    try {
      const r = await apiRequest<{ tenantSlug: string; email: string }>(
        'POST',
        '/v1/auth/invitation/accept',
        { body: { token, newPassword: pw } },
      );
      setDone(true);
      const isConsole = r.tenantSlug === CONSOLE_TENANT_SLUG;
      try {
        if (isConsole) localStorage.setItem('sampconnect-console.lastEmail', r.email);
        else {
          if (r.tenantSlug !== NETWORK_TENANT_SLUG)
            localStorage.setItem('sampledge.lastWorkspace', r.tenantSlug);
          localStorage.setItem('sampledge.lastEmail', r.email);
        }
      } catch {
        /* storage blocked */
      }
      router.replace(isConsole ? '/console' : '/login');
    } catch (err) {
      setError(failure(err));
      setPending(false);
    }
  }

  async function renew() {
    setPending(true);
    setError(null);
    try {
      await apiRequest('POST', '/v1/auth/invitation/renew', { body: { token } });
      setRenewed(true);
    } catch (err) {
      setError(failure(err));
    } finally {
      setPending(false);
    }
  }

  const expired = invite?.status === 'expired';
  const ready = invite?.status === 'pending';
  return (
    <AuthShell
      title={
        ready
          ? 'Activate your account'
          : expired
            ? 'This invitation has expired'
            : invite
              ? 'Your account is active'
              : 'Your invitation'
      }
      subtitle={
        ready
          ? invite.sampledge
            ? 'Use your Sampledge account, or choose a password for SampConnect.'
            : 'Choose a password. Only you will know it.'
          : expired
            ? 'We can send a new one to the same email address.'
            : invite
              ? 'You have already used this invitation. Sign in with your email and password.'
              : 'Opening your invitation.'
      }
      footer={
        <>
          {t('Already activated?')}{' '}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            {t('Sign in')}
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-testid="activate">
        <FormError message={problem} />
        {invite ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border border-border bg-surface-sunken p-4 text-meta">
            {(
              [
                [t('Name'), invite.name],
                [t('Organization'), invite.organizationName],
                [t('Your role'), t(invite.roleLabel)],
                [t('Email'), invite.email],
                [t('Invited by'), invite.invitedByName],
              ] as const
            ).map(([l, v]) => (
              <React.Fragment key={l}>
                <dt className="text-text-subtle">{l}</dt>
                <dd className="min-w-0 break-words font-medium text-text">{v}</dd>
              </React.Fragment>
            ))}
          </dl>
        ) : null}
        {ready && invite.sampledge ? (
          <>
            <Button
              loading={joining}
              onClick={() => {
                setJoining(true);
                setError(null);
                acceptWithSampledge(token!).catch((err: unknown) => {
                  setError(failure(err));
                  setJoining(false);
                });
              }}
              data-testid="activate-sampledge"
            >
              Continue with {SAMPLEDGE_ACCOUNT}
            </Button>
            <div className="flex items-center gap-3 text-meta text-text-subtle" aria-hidden>
              <span className="h-px flex-1 bg-border" />
              or choose a password
              <span className="h-px flex-1 bg-border" />
            </div>
          </>
        ) : null}
        {ready ? (
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            {/* So password managers save the password under the right account. */}
            <input
              type="email"
              autoComplete="username"
              value={invite.email}
              readOnly
              hidden
              aria-hidden
            />
            <AuthField
              id="new-password"
              label={t('New password')}
              icon={LockKeyhole}
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              state={passwordOk(pw) ? 'valid' : tried ? 'invalid' : 'idle'}
              error={t('Use at least 12 characters.')}
              trailing={<EyeToggle shown={show} onToggle={() => setShow((s) => !s)} />}
            />
            <PasswordChecklist value={pw} />
            <AuthField
              id="new-password-again"
              label={t('Confirm new password')}
              icon={LockKeyhole}
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
              state={
                match ? 'valid' : tried || (again && again.length >= pw.length) ? 'invalid' : 'idle'
              }
              error={t('The two passwords don’t match.')}
              success={t('Passwords match')}
            />
            <FormError message={error && t(error)} />
            <SubmitButton pending={pending} done={done}>
              {t('Activate account')}
            </SubmitButton>
          </form>
        ) : null}
        {expired ? (
          renewed ? (
            <p role="status" className="flex items-center gap-2 text-label text-text">
              <MailCheck className="size-5 text-success" aria-hidden />
              {t('Sent. Open the new link in your inbox.')}
            </p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void renew();
              }}
              className="flex flex-col gap-4"
            >
              <FormError message={error && t(error)} />
              <SubmitButton pending={pending} done={false}>
                {t('Email me a new invitation')}
              </SubmitButton>
            </form>
          )
        ) : null}
        {invite?.supportEmail ? (
          <p className="text-center text-meta text-text-subtle">
            {t('Need help?')}{' '}
            <a className="text-accent hover:underline" href={`mailto:${invite.supportEmail}`}>
              {invite.supportEmail}
            </a>
          </p>
        ) : null}
      </div>
    </AuthShell>
  );
}
