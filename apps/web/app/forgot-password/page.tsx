'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import { Building2, Mail, MailCheck, User } from 'lucide-react';
import { NETWORK_TENANT_SLUG } from '@sampledge/contracts';
import { AuthShell } from '@/components/auth-shell';
import {
  AuthField,
  FormError,
  SubmitButton,
  isEmail,
  type FieldState,
} from '@/components/auth/fields';
import { ApiFailure, apiRequest } from '@/lib/api';

const SLUG = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

/** Forgot password: we email a one-time link (works 30 minutes). */
export default function ForgotPasswordPage() {
  const t = useT();
  const [slug, setSlug] = React.useState('');
  const [personal, setPersonal] = React.useState(false);
  const [email, setEmail] = React.useState('');
  const [touched, setTouched] = React.useState(false);
  const [tried, setTried] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const w = q.get('w');
    if (w) setSlug(w);
    else if (!q.has('w') && q.has('email')) setPersonal(true);
    setEmail(q.get('email') ?? '');
  }, []);

  const s = slug.trim().toLowerCase();
  const slugOk = s.length >= 3 && SLUG.test(s);
  const emailState: FieldState = isEmail(email) ? 'valid' : touched || tried ? 'invalid' : 'idle';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!isEmail(email) || (!personal && !slugOk)) return;
    setPending(true);
    setError(null);
    try {
      await apiRequest('POST', '/v1/auth/password/forgot', {
        body: { tenantSlug: personal ? NETWORK_TENANT_SLUG : s, email: email.trim() },
      });
      setSent(true);
    } catch (err) {
      setError(
        err instanceof ApiFailure
          ? err.error.message
          : t('Couldn’t reach SampConnect. Check your connection and try again.'),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell
      title={sent ? t('Check your inbox') : t('Forgot your password?')}
      subtitle={
        sent
          ? personal
            ? t(
                'If {email} has a SampConnect account, a reset link is on its way. It works for 30 minutes.',
                { email: email.trim() },
              )
            : t(
                'If {email} has a SampConnect account in {workspace}, a reset link is on its way. It works for 30 minutes.',
                { email: email.trim(), workspace: s },
              )
          : t(
              'Enter the email you sign in with and we’ll send you a link to choose a new password.',
            )
      }
      footer={
        <>
          {t('Remembered it?')}{' '}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            {t('Back to sign in')}
          </Link>
        </>
      }
    >
      {sent ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex flex-col items-center gap-4 text-center"
        >
          <span className="flex size-16 items-center justify-center rounded-2xl bg-success/15 text-success">
            <MailCheck className="size-8" aria-hidden />
          </span>
          <p className="text-label font-normal text-text-muted">
            {t(
              'No email after a few minutes? Check spam, or ask your workspace admin to reset your password from Admin → Members.',
            )}
          </p>
          <button
            type="button"
            onClick={() => setSent(false)}
            className="text-label font-semibold text-accent hover:underline"
          >
            {t('Send it again')}
          </button>
        </motion.div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div
            className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-surface-sunken/70 p-1"
            role="tablist"
            aria-label={t('Account type')}
          >
            {[
              { on: !personal, label: t('Organization'), icon: Building2, set: false },
              { on: personal, label: t('Personal account'), icon: User, set: true },
            ].map((tab) => (
              <button
                key={tab.label}
                type="button"
                role="tab"
                aria-selected={tab.on}
                onClick={() => setPersonal(tab.set)}
                className={
                  'flex h-10 items-center justify-center gap-2 rounded-xl text-label transition-colors ' +
                  (tab.on ? 'bg-surface text-text shadow-md' : 'text-text-muted hover:text-text')
                }
              >
                <tab.icon className="size-4" aria-hidden />
                {tab.label}
              </button>
            ))}
          </div>
          {personal ? null : (
            <AuthField
              id="workspace"
              name="workspace"
              label={t('Workspace')}
              icon={Building2}
              placeholder="acme-research"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              state={slugOk ? 'valid' : tried ? 'invalid' : 'idle'}
              error={t('Enter your workspace, e.g. acme-research.')}
            />
          )}
          <AuthField
            id="email"
            name="email"
            type="email"
            label={t('Email')}
            icon={Mail}
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setTouched(true)}
            state={emailState}
            error={t('Enter a valid email address.')}
            success={t('Looks good')}
          />
          <FormError message={error && t(error)} />
          <SubmitButton pending={pending}>{t('Email me a reset link')}</SubmitButton>
        </form>
      )}
    </AuthShell>
  );
}
