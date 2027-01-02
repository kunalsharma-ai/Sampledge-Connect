'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Building2, Link2, Mail, Users } from 'lucide-react';
import { AuthShell } from '@/components/auth-shell';
import { AuthField, FormError, SubmitButton, type FieldState } from '@/components/auth/fields';
import { phoneE164 } from '@/components/auth/country';
import { useLegal } from '@/lib/legal';
import { PersonFields, personProblem, usePersonDraft } from '@/components/auth/signup-parts';
import { ApiFailure, apiRequest } from '@/lib/api';
import type { SignupOptions } from '@sampledge/contracts';
import { useAuth } from '@/lib/auth';
import { requestGreeting, setRememberChoice } from '@/lib/remember-me';
import { LogoSpinner } from '@sampledge/ui';

const SLUG = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

export default function RegisterPage() {
  const t = useT();
  const auth = useAuth();
  const router = useRouter();
  const [org, setOrg] = React.useState('');
  const [slug, setSlug] = React.useState('');
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [d, set] = usePersonDraft();
  const [tried, setTried] = React.useState(false);
  /** False when the SampConnect team sets up new workspaces (Console → Sign-up). */
  const [open, setOpen] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    apiRequest<SignupOptions>('GET', '/v1/auth/signup-options')
      .then((o) => setOpen(o.workspaceSignup))
      .catch(() => setOpen(true));
  }, []);
  const legal = useLegal();
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});
  const [pending, setPending] = React.useState(false);
  const [done, setDone] = React.useState(false);

  const fe = (k: string) => fieldErrors[k]?.[0];
  const orgState: FieldState = fe('organizationName')
    ? 'invalid'
    : org.trim().length >= 2
      ? 'valid'
      : tried
        ? 'invalid'
        : 'idle';
  const slugOk = slug.length >= 3 && SLUG.test(slug);
  const slugState: FieldState = fe('tenantSlug')
    ? 'invalid'
    : slugOk
      ? 'valid'
      : tried || slug.length > 0
        ? 'invalid'
        : 'idle';

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTried(true);
    const problem =
      org.trim().length < 2
        ? t('Enter your organization’s name.')
        : !slugOk
          ? t('Choose a workspace URL of at least 3 characters.')
          : personProblem(d);
    if (problem) return setError(problem);
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      await auth.register({
        organizationName: org.trim(),
        tenantSlug: slug,
        ownerName: d.name.trim(),
        ownerEmail: d.email.trim(),
        password: d.password,
        ownerPhone: phoneE164(d.phone)!,
        ownerCountry: d.country,
        legalVersion: legal?.version,
      });
      setDone(true);
      setRememberChoice(true, d.email.trim());
      try {
        localStorage.setItem('sampledge.lastWorkspace', slug);
      } catch {
        /* storage blocked */
      }
      requestGreeting('signup');
      router.replace('/app');
    } catch (err) {
      if (err instanceof ApiFailure) {
        setError(err.error.message);
        const details = err.error.details as { fieldErrors?: Record<string, string[]> } | undefined;
        if (details?.fieldErrors) setFieldErrors(details.fieldErrors);
      } else setError(t('Couldn’t reach SampConnect. Check your connection and try again.'));
      setPending(false);
    }
  }

  // Don't flash the sign-up form while checking whether sign-up is open.
  if (open === null)
    return (
      <AuthShell title={t('Create your organization')} subtitle="" footer={null}>
        <div className="flex justify-center py-8" aria-busy="true">
          <LogoSpinner className="size-6" />
        </div>
      </AuthShell>
    );

  if (open === false)
    return (
      <AuthShell
        title={t('Workspaces are set up by the SampConnect team')}
        subtitle={t(
          'Company workspaces can’t be created from this page. Contact the SampConnect team: we create your organization’s workspace and email its owner an invitation.',
        )}
        footer={
          <>
            {t('Already invited?')}{' '}
            <Link href="/login" className="font-semibold text-accent underline underline-offset-2">
              {t('Sign in')}
            </Link>
            <span className="mx-2 text-text-subtle">·</span>
            {t('Just for you?')}{' '}
            <Link href="/signup" className="font-semibold text-accent underline underline-offset-2">
              {t('Free personal account')}
            </Link>
          </>
        }
      >
        <ol className="flex flex-col gap-3" data-testid="register-closed">
          {[
            {
              icon: Building2,
              title: t('1. The SampConnect team creates your workspace'),
              text: t(
                'Tell us your company name, the owner’s name and email, and the plan you want.',
              ),
            },
            {
              icon: Mail,
              title: t('2. The owner gets an invitation'),
              text: t(
                'An email (or a link from the SampConnect team) to choose a password. The link works for 7 days.',
              ),
            },
            {
              icon: Users,
              title: t('3. The owner adds members'),
              text: t('Members get their own sign-in. Nobody else can create a workspace.'),
            },
          ].map((s) => (
            <li
              key={s.title}
              className="flex items-start gap-3 rounded-xl border border-border bg-surface-sunken/60 p-4"
            >
              <s.icon className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
              <span>
                <span className="block text-label font-semibold text-text">{s.title}</span>
                <span className="block text-meta text-text-muted">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </AuthShell>
    );

  return (
    <AuthShell
      wide
      title={t('Create your organization')}
      subtitle={t('A private, isolated workspace for your team. Free trial, no card required.')}
      footer={
        <>
          {t('Already have a workspace?')}{' '}
          <Link href="/login" className="font-semibold text-accent underline underline-offset-2">
            {t('Sign in')}
          </Link>
          <span className="mx-2 text-text-subtle">·</span>
          {t('Just for you?')}{' '}
          <Link href="/signup" className="font-semibold text-accent underline underline-offset-2">
            {t('Free personal account')}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <AuthField
            id="org"
            label={t('Organization name')}
            icon={Building2}
            value={org}
            onChange={(e) => {
              setOrg(e.target.value);
              if (!slugTouched) setSlug(slugify(e.target.value));
            }}
            placeholder="Acme Research"
            autoComplete="organization"
            state={orgState}
            error={fe('organizationName') ?? t('Enter your organization’s name.')}
          />
          <AuthField
            id="slug"
            label={t('Workspace URL')}
            icon={Link2}
            value={slug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(slugify(e.target.value));
            }}
            placeholder="acme-research"
            state={slugState}
            hint={t('Teammates use this to sign in')}
            error={fe('tenantSlug') ?? t('At least 3 letters, numbers or dashes.')}
            success={`connect/${slug}`}
          />
        </div>
        <PersonFields
          d={d}
          set={set}
          tried={tried}
          emailLabel={t('Work email')}
          emailError={fe('ownerEmail')}
        />
        <FormError message={error && t(error)} />
        <SubmitButton pending={pending} done={done}>
          {t('Create organization')}
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
