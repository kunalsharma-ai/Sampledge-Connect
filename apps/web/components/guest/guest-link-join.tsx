'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  DoorOpen,
  KeyRound,
  Lock,
  Mail,
  Mic,
  Repeat,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react';
import {
  GUEST_CODE_LENGTH,
  type OpenInviteCodeResponse,
  type OpenInviteJoinResponse,
  type OpenInviteView,
} from '@sampledge/contracts';
import { Button, Input, StateView, cn } from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { CompanyLogo } from '../company-logo';
import { Shell } from './guest-join';

const dateFmt = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const errText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : 'Something went wrong. Try again.';

type Step = 'details' | 'code';

/**
 * `/join/m/<token>`: a meeting's guest link, for people with no account. Name and email,
 * then the one-time code from their inbox (when the organizer asks for one), then on to
 * their own guest page (`/join/<their token>`): camera check, lobby, the call.
 */
export function GuestLinkJoin({ token }: { token: string }) {
  const reduce = useReducedMotion();
  const base = `/v1/guest-link/${encodeURIComponent(token)}`;
  const [view, setView] = React.useState<OpenInviteView | null>(null);
  const [loadError, setLoadError] = React.useState<'missing' | 'offline' | null>(null);
  const [step, setStep] = React.useState<Step>('details');
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [code, setCode] = React.useState('');
  const [passcode, setPasscode] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [sentTo, setSentTo] = React.useState<{ email: string; minutes: number } | null>(null);

  React.useEffect(() => {
    apiRequest<OpenInviteView>('GET', base).then(setView, (e) =>
      setLoadError(e instanceof ApiFailure && e.status === 404 ? 'missing' : 'offline'),
    );
  }, [base]);

  const go = (r: OpenInviteJoinResponse) => window.location.assign(`/join/${r.token}`);

  const submitDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!view) return;
    setBusy(true);
    setError(null);
    try {
      if (view.verifyEmail) {
        const r = await apiRequest<OpenInviteCodeResponse>('POST', `${base}/code`, {
          body: { name, email, ...(view.passcodeRequired ? { passcode } : {}) },
        });
        setSentTo({ email: email.trim().toLowerCase(), minutes: r.expiresInMinutes });
        setCode('');
        setStep('code');
      } else {
        go(
          await apiRequest<OpenInviteJoinResponse>('POST', `${base}/join`, {
            body: { name, email, ...(view.passcodeRequired ? { passcode } : {}) },
          }),
        );
      }
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      go(
        await apiRequest<OpenInviteJoinResponse>('POST', `${base}/join`, {
          body: { name, email, code, ...(view?.passcodeRequired ? { passcode } : {}) },
        }),
      );
    } catch (err) {
      setError(errText(err));
      setBusy(false);
    }
  };

  if (loadError)
    return (
      <Shell>
        <div className="mx-auto mt-16 max-w-md">
          <StateView
            state={loadError === 'missing' ? 'empty' : 'error'}
            title={
              loadError === 'missing' ? "This meeting link doesn't work" : "Can't reach the meeting"
            }
            description={
              loadError === 'missing'
                ? 'The organizer may have turned it off or made a new one. Ask them for the current link.'
                : 'Check your connection and reload the page.'
            }
          />
        </div>
      </Shell>
    );
  if (!view)
    return (
      <Shell>
        <div className="mx-auto mt-16 h-64 w-full max-w-lg animate-pulse rounded-2xl bg-surface/60" />
      </Shell>
    );

  const start = new Date(view.startsAt);
  const end = new Date(view.endsAt);
  const cancelled = view.status === 'cancelled';
  const ended = Date.now() > Date.parse(view.joinClosesAt);

  return (
    <Shell>
      <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
        <motion.section
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-2xl border border-border bg-surface/80 p-6 shadow-sm backdrop-blur"
          data-testid="guest-link-meeting"
        >
          <div className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-accent/20 blur-3xl" />
          <p className="flex items-center gap-2 text-meta uppercase tracking-wide text-text-subtle">
            <CompanyLogo path={view.organizationLogo} name={view.organizationName} />
            {view.organizationName} invites you to a meeting
          </p>
          <h1
            className={cn(
              'mt-2 font-display text-h2 text-text',
              cancelled && 'line-through opacity-60',
            )}
          >
            {view.title}
          </h1>
          <dl className="mt-4 space-y-2.5 text-label font-normal text-text-muted">
            <div className="flex items-start gap-2">
              <Clock className="mt-0.5 size-4 shrink-0 text-text-subtle" />
              <div>
                <dt className="sr-only">When</dt>
                <dd className="text-text">
                  {dateFmt.format(start)} · {timeFmt.format(start)} – {timeFmt.format(end)}
                </dd>
                <dd className="text-meta text-text-subtle">
                  Your time ({LOCAL_TZ})
                  {view.timeZone !== LOCAL_TZ ? ` · organizer is in ${view.timeZone}` : ''}
                </dd>
              </div>
            </div>
            {view.recurrence ? (
              <div className="flex items-center gap-2">
                <Repeat className="size-4 shrink-0 text-text-subtle" />
                <dd>{view.recurrence}</dd>
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <Users className="size-4 shrink-0 text-text-subtle" />
              <dd>Organized by {view.organizerName}</dd>
            </div>
            <div className="flex items-center gap-2">
              {view.media === 'video' ? (
                <Video className="size-4 shrink-0 text-text-subtle" />
              ) : (
                <Mic className="size-4 shrink-0 text-text-subtle" />
              )}
              <dd>
                {view.media === 'video' ? 'Video call' : 'Voice call'} in your browser, no app or
                account needed
              </dd>
            </div>
          </dl>
          {view.agenda ? (
            <div className="mt-4 border-t border-border pt-4">
              <p className="mb-1 text-label text-text">Agenda</p>
              <p className="whitespace-pre-wrap text-label font-normal text-text-muted">
                {view.agenda}
              </p>
            </div>
          ) : null}
          <ol className="mt-5 grid gap-2 border-t border-border pt-4 text-meta text-text-muted sm:grid-cols-3">
            {[
              ['1', 'Your name and email'],
              ['2', view.verifyEmail ? 'Code from your inbox' : 'Check camera and mic'],
              ['3', view.admission === 'auto' ? 'Join the call' : 'Wait to be let in'],
            ].map(([n, t]) => (
              <li
                key={n}
                className="flex items-center gap-2 rounded-lg bg-surface-sunken/70 px-2.5 py-2"
              >
                <span className="flex size-5 items-center justify-center rounded-full bg-accent/15 text-[11px] font-semibold text-accent">
                  {n}
                </span>
                {t}
              </li>
            ))}
          </ol>
        </motion.section>

        <motion.section
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.06 }}
          className="rounded-2xl border border-border bg-surface/90 p-6 shadow-sm backdrop-blur"
          data-testid="guest-link-form"
        >
          {cancelled || ended ? (
            <StateView
              state="empty"
              title={cancelled ? 'This meeting was cancelled' : 'This meeting has ended'}
              description="Contact the organizer if you think this is a mistake."
            />
          ) : view.locked ? (
            <div
              className="flex flex-col items-center gap-3 py-8 text-center"
              data-testid="guest-link-locked"
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-warning/15 text-warning">
                <Lock className="size-6" />
              </span>
              <p className="font-display text-h3 text-text">The meeting is locked</p>
              <p className="text-label font-normal text-text-muted">
                {view.organizerName} locked it, so nobody new can join right now. Ask them to unlock
                it, then reload this page.
              </p>
              <Button variant="secondary" onClick={() => location.reload()}>
                Reload
              </Button>
            </div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              {step === 'details' ? (
                <motion.form
                  key="details"
                  initial={reduce ? false : { opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, x: -12 }}
                  onSubmit={submitDetails}
                  className="space-y-4"
                >
                  <div>
                    <h2 className="flex items-center gap-2 font-display text-h3 text-text">
                      <DoorOpen className="size-5 text-accent" /> Join as a guest
                    </h2>
                    <p className="mt-1 text-meta text-text-subtle">
                      {view.organizerName} will see your name and email in the lobby.
                    </p>
                  </div>
                  <label className="block space-y-1.5">
                    <span className="text-label text-text">Your name</span>
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={80}
                      autoComplete="name"
                      required
                      placeholder="Full name"
                      data-testid="guest-link-name"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-label text-text">Email</span>
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      required
                      placeholder="you@company.com"
                      data-testid="guest-link-email"
                    />
                  </label>
                  {view.passcodeRequired ? (
                    <label className="block space-y-1.5">
                      <span className="flex items-center gap-1.5 text-label text-text">
                        <KeyRound className="size-3.5 text-accent" /> Meeting passcode
                      </span>
                      <Input
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        maxLength={12}
                        autoComplete="off"
                        required
                        placeholder="From your invitation"
                        className="font-mono tracking-widest"
                        data-testid="guest-link-passcode"
                      />
                    </label>
                  ) : null}
                  {error ? (
                    <p className="text-meta text-danger" role="alert">
                      {error}
                    </p>
                  ) : null}
                  <Button
                    type="submit"
                    className="w-full"
                    loading={busy}
                    disabled={
                      !name.trim() || !email.trim() || (!!view.passcodeRequired && !passcode.trim())
                    }
                    data-testid="guest-link-continue"
                  >
                    {view.verifyEmail ? <Mail /> : <ArrowRight />}
                    {view.verifyEmail ? 'Email me a code' : 'Continue'}
                  </Button>
                  <p className="flex items-start gap-1.5 text-meta text-text-subtle">
                    <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
                    {view.verifyEmail
                      ? 'We send a one-time code to confirm the email is yours.'
                      : view.admission === 'auto'
                        ? 'Any email works (Gmail, Outlook, Zoho or your company’s). You go straight in once the meeting starts.'
                        : 'Any email works (Gmail, Outlook, Zoho or your company’s). Someone in the meeting lets you in from the lobby.'}{' '}
                    Have an account at {view.organizationName}?{' '}
                    <a href="/login" className="text-accent hover:underline">
                      Sign in instead
                    </a>
                  </p>
                </motion.form>
              ) : (
                <motion.form
                  key="code"
                  initial={reduce ? false : { opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, x: 12 }}
                  onSubmit={submitCode}
                  className="space-y-4"
                >
                  <div>
                    <h2 className="flex items-center gap-2 font-display text-h3 text-text">
                      <Mail className="size-5 text-accent" /> Check your email
                    </h2>
                    <p className="mt-1 text-meta text-text-subtle">
                      We sent a {GUEST_CODE_LENGTH}-digit code to{' '}
                      <span className="text-text">{sentTo?.email}</span>. It works for{' '}
                      {sentTo?.minutes ?? 10} minutes. Not there? Check Spam or Promotions.
                    </p>
                  </div>
                  <Input
                    value={code}
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, '').slice(0, GUEST_CODE_LENGTH);
                      setCode(v);
                    }}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    placeholder="••••••"
                    className="h-14 text-center font-mono text-2xl tracking-[0.5em]"
                    aria-label="Code"
                    data-testid="guest-link-code"
                  />
                  {error ? (
                    <p className="text-meta text-danger" role="alert">
                      {error}
                    </p>
                  ) : null}
                  <Button
                    type="submit"
                    className="w-full"
                    loading={busy}
                    disabled={code.length !== GUEST_CODE_LENGTH}
                    data-testid="guest-link-verify"
                  >
                    <ShieldCheck /> Verify and continue
                  </Button>
                  <div className="flex items-center justify-between text-meta">
                    <button
                      type="button"
                      className="flex items-center gap-1 text-text-subtle hover:text-text"
                      onClick={() => (setStep('details'), setError(null))}
                    >
                      <ArrowLeft className="size-3.5" /> Change email
                    </button>
                    <button
                      type="button"
                      className="text-accent hover:underline disabled:opacity-50"
                      disabled={busy}
                      onClick={(e) => void submitDetails(e as unknown as React.FormEvent)}
                    >
                      Send a new code
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          )}
        </motion.section>
      </div>
    </Shell>
  );
}
