'use client';
import * as React from 'react';
import { useT } from '@sampledge/i18n/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SocialSignIn } from '@/components/auth/social-sign-in';
import { useAuth } from '@/lib/auth';
import { requestGreeting } from '@/lib/remember-me';
import { useWorkspaceSignupOpen } from '@/lib/signup-options';
import { AuthShell } from '@/components/auth-shell';
import { PersonalSignupForm } from '@/components/auth/personal-signup-form';

/** Free personal SampConnect Network account (not tied to an organization). */
export default function SignupPage() {
  const auth = useAuth();
  const router = useRouter();
  const [socialStep, setSocialStep] = React.useState(false);
  const t = useT();
  const signupOpen = useWorkspaceSignupOpen();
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
          <Link href="/login" className="font-semibold text-accent underline underline-offset-2">
            {t('Sign in')}
          </Link>
          <span className="mx-2 text-text-subtle">·</span>
          {t('Setting up your company?')}{' '}
          <Link href="/register" className="font-semibold text-accent underline underline-offset-2">
            {signupOpen === false
              ? t('Get SampConnect for your company')
              : t('Create an organization')}
          </Link>
        </>
      }
    >
      <SocialSignIn
        intent="signup"
        page="/signup"
        onTakeover={setSocialStep}
        onUsePassword={() => router.push('/login')}
        onMfa={() => router.push('/login')}
        onSession={async (s) => {
          await auth.adoptSession(s);
          requestGreeting('signup');
          router.replace('/app');
        }}
      />
      {socialStep ? null : (
        <div className="mt-4">
          <PersonalSignupForm />
        </div>
      )}
    </AuthShell>
  );
}
