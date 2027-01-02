'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useT } from '@sampledge/i18n/react';
import { ApiFailure } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLegal } from '@/lib/legal';
import { requestGreeting, setRememberChoice } from '@/lib/remember-me';
import { FormError, SubmitButton } from './fields';
import { phoneE164 } from './country';
import { PersonFields, personProblem, usePersonDraft } from './signup-parts';

/** Free personal SampConnect account (not tied to an organization). */
export function PersonalSignupForm({
  inviteToken,
  follow,
  cta,
  onDone,
}: {
  inviteToken?: string;
  follow?: { type: 'user' | 'community'; id: string };
  cta?: string;
  onDone?: () => void;
}) {
  const t = useT();
  const auth = useAuth();
  const legal = useLegal();
  const router = useRouter();
  const [d, set] = usePersonDraft();
  const [tried, setTried] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [emailError, setEmailError] = React.useState<string | undefined>();
  const [pending, setPending] = React.useState(false);
  const [done, setDone] = React.useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    const problem = personProblem(d);
    if (problem) return setError(problem);
    setPending(true);
    setError(null);
    setEmailError(undefined);
    try {
      await auth.signupPersonal({
        displayName: d.name.trim(),
        email: d.email.trim(),
        password: d.password,
        phone: phoneE164(d.phone)!,
        country: d.country,
        legalVersion: legal?.version,
        ...(inviteToken ? { inviteToken } : {}),
        ...(follow ? { follow } : {}),
      });
      setDone(true);
      setRememberChoice(true, d.email.trim());
      requestGreeting('signup');
      if (onDone) onDone();
      else router.push('/app');
    } catch (err) {
      const msg =
        err instanceof ApiFailure
          ? err.error.message
          : t('Couldn’t reach SampConnect. Check your connection and try again.');
      if (err instanceof ApiFailure && err.status === 409) setEmailError(msg);
      setError(msg);
      setPending(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
      <PersonFields d={d} set={set} tried={tried} emailError={emailError} />
      <FormError message={error && t(error)} />
      <SubmitButton pending={pending} done={done}>
        {cta ?? t('Create free account')}
      </SubmitButton>
      <p className="text-center text-meta text-text-subtle">
        {t('Free forever for personal use. Your company uses SampConnect?')}{' '}
        <Link href="/login" className="text-accent underline underline-offset-2">
          {t('Sign in with your work account')}
        </Link>
      </p>
    </form>
  );
}
