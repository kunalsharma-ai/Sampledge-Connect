'use client';
import { useT } from '@sampledge/i18n/react';
import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { PersonalSignupForm } from '@/components/auth/personal-signup-form';

/** Free personal SampConnect Network account (not tied to an organization). */
export default function SignupPage() {
  const t = useT();
  return (
    <AuthShell
      wide
      identity="personal"
      title={t('Create your free account')}
      subtitle={t(
        'Connect, message and call people in any organization on SampConnect. Share status updates and join communities.',
      )}
      footer={
        <>
          {t('Already have an account?')}{' '}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            {t('Sign in')}
          </Link>
          <span className="mx-2 text-text-subtle">·</span>
          {t('Setting up your company?')}{' '}
          <Link href="/register" className="font-semibold text-accent hover:underline">
            {t('Create an organization')}
          </Link>
        </>
      }
    >
      <PersonalSignupForm />
    </AuthShell>
  );
}
