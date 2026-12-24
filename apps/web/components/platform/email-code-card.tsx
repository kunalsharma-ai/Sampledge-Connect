'use client';
import * as React from 'react';
import { MailCheck } from 'lucide-react';
import type { EmailCodeStatus, OneTimeCodeSent } from '@sampledge/contracts';
import { Badge, Button, Field, Input, Switch } from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

type Step = { kind: 'idle' } | { kind: 'verify'; sent: OneTimeCodeSent } | { kind: 'disable' };

/**
 * Email sign-in codes for console accounts (optional, off by default; docs/console-admin.md).
 * Turning it on emails a code to prove the inbox gets them; turning it off needs the password.
 */
export function EmailCodeCard() {
  const { getAccessToken } = useAuth();
  const [status, setStatus] = React.useState<EmailCodeStatus | null>(null);
  const [step, setStep] = React.useState<Step>({ kind: 'idle' });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const call = React.useCallback(
    async <T,>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body }),
    [getAccessToken],
  );
  React.useEffect(() => {
    call<EmailCodeStatus>('GET', '/v1/auth/email-code')
      .then(setStatus)
      .catch(() => undefined);
  }, [call]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiFailure ? e.error.message : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const start = () =>
    run(async () =>
      setStep({
        kind: 'verify',
        sent: await call<OneTimeCodeSent>('POST', '/v1/auth/email-code/start'),
      }),
    );
  const field = (e: React.FormEvent<HTMLFormElement>, name: string) =>
    String(new FormData(e.currentTarget).get(name) ?? '');

  const on = !!status?.enabled;
  return (
    <section className="mt-4 rounded-xl border border-border p-4" data-testid="email-code">
      <div className="flex items-start gap-3">
        <MailCheck className="mt-0.5 size-4 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-label text-text">Email sign-in code</p>
            {status ? <Badge tone={on ? 'success' : 'neutral'}>{on ? 'On' : 'Off'}</Badge> : null}
          </div>
          <p className="mt-0.5 text-meta text-text-subtle">
            {on
              ? 'Signing in to the console asks for a 6-digit code we email you. It works once, for 10 minutes.'
              : 'After your password, also ask for a 6-digit one-time code sent to your email. Off by default.'}
            {status?.authenticatorOn
              ? ' Your authenticator app is on, so sign-in asks for its code instead.'
              : ''}
            {status && !status.emailReady && !on
              ? ' Set up email in Integrations → Email first.'
              : ''}
          </p>
        </div>
        {status ? (
          <Switch
            checked={on || step.kind === 'verify'}
            label="Email sign-in code"
            disabled={busy || (!on && !status.emailReady)}
            onChange={(next) => {
              setError(null);
              if (next) void start();
              else setStep(on ? { kind: 'disable' } : { kind: 'idle' });
            }}
          />
        ) : null}
      </div>

      {step.kind === 'verify' ? (
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const code = field(e, 'code');
            void run(async () => {
              setStatus(
                await call<EmailCodeStatus>('POST', '/v1/auth/email-code/enable', { code }),
              );
              setStep({ kind: 'idle' });
            });
          }}
        >
          <p className="w-full text-meta text-text-muted">
            We emailed a 6-digit code to {step.sent.email}. Enter it to turn this on.
          </p>
          <Field label="Code from the email" htmlFor="email-code-on">
            <Input
              id="email-code-on"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              required
              placeholder="123456"
              className="max-w-[12rem] font-mono tracking-[0.3em]"
              autoFocus
            />
          </Field>
          <Button type="submit" size="sm" loading={busy}>
            Turn on
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => void start()}>
            Send a new code
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setStep({ kind: 'idle' })}>
            Cancel
          </Button>
        </form>
      ) : null}

      {step.kind === 'disable' ? (
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const password = field(e, 'password');
            void run(async () => {
              setStatus(
                await call<EmailCodeStatus>('POST', '/v1/auth/email-code/disable', { password }),
              );
              setStep({ kind: 'idle' });
            });
          }}
        >
          <Field label="Password" htmlFor="email-code-pw">
            <Input
              id="email-code-pw"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              autoFocus
            />
          </Field>
          <Button type="submit" size="sm" variant="danger" loading={busy}>
            Turn off
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setStep({ kind: 'idle' })}>
            Cancel
          </Button>
        </form>
      ) : null}

      {error ? (
        <p className="mt-3 text-meta text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
