'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LockKeyhole } from 'lucide-react';
import { CONSOLE_TENANT_SLUG, NETWORK_TENANT_SLUG } from '@sampledge/contracts';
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

/** Opened from the reset email: /reset-password#token=...&w=<workspace>. */
export default function ResetPasswordPage() {
  const t = useT();
  const router = useRouter();
  const [token, setToken] = React.useState<string | null>(null);
  const [pw, setPw] = React.useState('');
  const [again, setAgain] = React.useState('');
  const [show, setShow] = React.useState(false);
  const [tried, setTried] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  /** Opened from a welcome invite (new workspace owner or console colleague). */
  const [welcome, setWelcome] = React.useState(false);

  React.useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    setToken(h.get('token'));
    setWelcome(h.get('welcome') === '1');
    // Keep the token out of history and referrers.
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const match = again.length > 0 && again === pw;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!token || !passwordOk(pw) || !match) return;
    setPending(true);
    setError(null);
    try {
      const r = await apiRequest<{ tenantSlug: string; email: string }>(
        'POST',
        '/v1/auth/password/reset',
        {
          body: { token, newPassword: pw },
        },
      );
      setDone(true);
      // SampConnect Console accounts sign in at /console, never at the workspace sign-in.
      if (r.tenantSlug === CONSOLE_TENANT_SLUG) {
        try {
          localStorage.setItem('sampconnect-console.lastEmail', r.email);
        } catch {
          /* storage blocked */
        }
        router.replace('/console');
        return;
      }
      try {
        if (r.tenantSlug !== NETWORK_TENANT_SLUG)
          localStorage.setItem('sampledge.lastWorkspace', r.tenantSlug);
        localStorage.setItem('sampledge.lastEmail', r.email);
      } catch {
        /* storage blocked */
      }
      router.replace('/login');
    } catch (err) {
      setError(
        err instanceof ApiFailure
          ? err.error.message
          : t('Couldn’t reach SampConnect. Check your connection and try again.'),
      );
      setPending(false);
    }
  }

  return (
    <AuthShell
      title={welcome ? 'Welcome to SampConnect' : 'Choose a new password'}
      subtitle={
        welcome
          ? 'Choose a password for your account, then sign in.'
          : 'Every device signed in to your account will be signed out, then you can sign in with the new password.'
      }
      footer={
        <>
          {t('Link expired?')}{' '}
          <Link href="/forgot-password" className="font-semibold text-accent hover:underline">
            {t('Send a new one')}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {token === null ? null : !token ? (
          <FormError
            message={t('This page needs the link from your reset email. Ask for a new one.')}
          />
        ) : null}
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
            match
              ? 'valid'
              : (tried || again.length >= pw.length) && again
                ? 'invalid'
                : tried
                  ? 'invalid'
                  : 'idle'
          }
          error={t('The two passwords don’t match.')}
          success={t('Passwords match')}
        />
        <FormError message={error && t(error)} />
        <SubmitButton pending={pending} done={done}>
          {t('Save new password')}
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
