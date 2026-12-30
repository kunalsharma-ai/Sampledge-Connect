'use client';
import * as React from 'react';
import Link from 'next/link';
import { LockKeyhole, Mail, UserRound } from 'lucide-react';
import { countryByCode } from '@sampledge/contracts';
import { msg } from '@sampledge/i18n';
import { rich, useT } from '@sampledge/i18n/react';
import {
  AuthField,
  CheckRow,
  EyeToggle,
  PasswordChecklist,
  isEmail,
  passwordOk,
  type FieldState,
} from './fields';
import {
  CountrySelect,
  PhoneField,
  phoneE164,
  useDefaultCountry,
  type PhoneValue,
} from './country';

/**
 * The person-related part of both sign-up forms (organization owner and personal account):
 * full name, email, country, mobile number, password, confirm password and terms, each with
 * live validation.
 */
export interface PersonDraft {
  name: string;
  email: string;
  country: string;
  phone: PhoneValue;
  password: string;
  confirm: string;
  terms: boolean;
}

export function usePersonDraft() {
  const guess = useDefaultCountry();
  const [d, setD] = React.useState<PersonDraft>({
    name: '',
    email: '',
    country: guess,
    phone: { country: guess, national: '' },
    password: '',
    confirm: '',
    terms: false,
  });
  // Follow the browser's country until the person picks one.
  const picked = React.useRef(false);
  React.useEffect(() => {
    if (!picked.current)
      setD((x) => ({ ...x, country: guess, phone: { ...x.phone, country: guess } }));
  }, [guess]);
  const set = React.useCallback(<K extends keyof PersonDraft>(k: K, v: PersonDraft[K]) => {
    if (k === 'country' || k === 'phone') picked.current = true;
    setD((x) => ({ ...x, [k]: v }));
  }, []);
  return [d, set] as const;
}

/** First problem to fix, or null when everything is valid. */
export function personProblem(d: PersonDraft): string | null {
  // msg() marks the text for translation; the form translates it where it shows the error.
  if (!d.name.trim()) return msg('Enter your full name.');
  if (!isEmail(d.email)) return msg('Enter a valid email address.');
  if (!countryByCode(d.country)) return msg('Choose your country.');
  if (!phoneE164(d.phone)) return msg('Enter a valid mobile number for the country you picked.');
  if (!passwordOk(d.password)) return msg('Choose a password of at least 12 characters.');
  if (d.password !== d.confirm) return msg('The two passwords don’t match.');
  if (!d.terms) return msg('Please accept the Terms of Service and Privacy Policy.');
  return null;
}

export function PersonFields({
  d,
  set,
  tried,
  emailLabel,
  emailError,
}: {
  d: PersonDraft;
  set: <K extends keyof PersonDraft>(k: K, v: PersonDraft[K]) => void;
  tried: boolean;
  emailLabel?: string;
  /** From the server (e.g. already registered). */
  emailError?: string;
}) {
  const t = useT();
  const [touched, setTouched] = React.useState<Record<string, boolean>>({});
  const [show, setShow] = React.useState(false);
  const seen = (k: string) => tried || touched[k];
  const blur = (k: string) => () => setTouched((x) => ({ ...x, [k]: true }));

  const nameState: FieldState =
    d.name.trim().length >= 2 ? 'valid' : seen('name') ? 'invalid' : 'idle';
  const emailState: FieldState = emailError
    ? 'invalid'
    : isEmail(d.email)
      ? 'valid'
      : seen('email') && (d.email || tried)
        ? 'invalid'
        : 'idle';
  const pwState: FieldState = passwordOk(d.password)
    ? 'valid'
    : seen('password') && (d.password || tried)
      ? 'invalid'
      : 'idle';
  const confirmState: FieldState =
    d.confirm && d.confirm === d.password
      ? 'valid'
      : (seen('confirm') && d.confirm) || (tried && d.confirm !== d.password)
        ? 'invalid'
        : 'idle';

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AuthField
          id="name"
          name="name"
          label={t('Full name')}
          icon={UserRound}
          autoComplete="name"
          placeholder={t('Your full name')}
          value={d.name}
          onChange={(e) => set('name', e.target.value)}
          onBlur={blur('name')}
          state={nameState}
          error={t('Enter your full name.')}
        />
        <AuthField
          id="email"
          name="email"
          type="email"
          label={emailLabel ?? t('Email')}
          icon={Mail}
          autoComplete="email"
          placeholder="you@company.com"
          value={d.email}
          onChange={(e) => set('email', e.target.value)}
          onBlur={blur('email')}
          state={emailState}
          error={
            emailError ??
            (d.email
              ? t('That doesn’t look like an email address.')
              : t('Enter your email address.'))
          }
          success={t('Looks good')}
        />
      </div>
      <CountrySelect
        id="country"
        value={d.country}
        onChange={(c) => {
          set('country', c);
          // The phone's calling code follows the country unless they typed a number for another.
          if (!d.phone.national.trim() || d.phone.country === d.country)
            set('phone', { ...d.phone, country: c });
        }}
      />
      <PhoneField
        id="phone"
        value={d.phone}
        onChange={(v) => set('phone', v)}
        required
        showErrors={tried}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AuthField
          id="password"
          name="password"
          label={t('Password')}
          icon={LockKeyhole}
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          value={d.password}
          onChange={(e) => set('password', e.target.value)}
          onBlur={blur('password')}
          state={pwState}
          error={t('At least 12 characters.')}
          trailing={<EyeToggle shown={show} onToggle={() => setShow((s) => !s)} />}
        />
        <AuthField
          id="confirm"
          name="confirm"
          label={t('Confirm password')}
          icon={LockKeyhole}
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          value={d.confirm}
          onChange={(e) => set('confirm', e.target.value)}
          onBlur={blur('confirm')}
          state={confirmState}
          error={t('Passwords don’t match.')}
          success={t('Passwords match')}
        />
      </div>
      <PasswordChecklist value={d.password} />
      <CheckRow
        id="terms"
        checked={d.terms}
        onChange={(v) => set('terms', v)}
        invalid={tried && !d.terms}
      >
        {rich(t('I agree to the {terms} and {privacy}.'), {
          terms: (
            <Link
              href="/terms"
              target="_blank"
              className="font-semibold text-accent hover:underline"
            >
              {t('Terms of Service')}
            </Link>
          ),
          privacy: (
            <Link
              href="/terms#privacy"
              target="_blank"
              className="font-semibold text-accent hover:underline"
            >
              {t('Privacy Policy')}
            </Link>
          ),
        })}
      </CheckRow>
    </>
  );
}
