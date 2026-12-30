'use client';
import * as React from 'react';
import { Headset, Link2, MailCheck, ShieldCheck } from 'lucide-react';
import type { PanelLaunchTicket, SamePersonSent } from '@sampledge/contracts';
import { Button, Field, Input } from '@sampledge/ui';
import { AnimatedLogo } from '@/components/brand';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const FACTS = [
  [Link2, 'You keep one account. Your chats, connections, posts and points all stay in it.'],
  [ShieldCheck, 'Nobody sees which site you use, and your dashboard does not change.'],
] as const;

/**
 * They already have a SampConnect account of their own with the same e-mail: no second one is made. A
 * code to that address shows that it is theirs, and from then on this dashboard opens the same account.
 */
export function SamePerson({ onSupport }: { onSupport?: () => void }) {
  const { getAccessToken } = useAuth();
  const [sent, setSent] = React.useState<SamePersonSent | null>(null);
  const [code, setCode] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await what();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const post = async <T,>(path: string, body?: unknown) =>
    apiRequest<T>('POST', `/v1/panel-network/me/same-person${path}`, {
      token: await getAccessToken(),
      body,
    });
  const send = () =>
    run(async () => {
      setCode('');
      setSent(await post<SamePersonSent>('/code'));
    });
  const join = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const ticket = await post<PanelLaunchTicket>('', { code });
      // The kept account opens the way the dashboard opens it, on this same address.
      const to = new URL(ticket.url);
      window.location.replace(to.pathname + to.hash);
    });
  };
  return (
    <section
      data-testid="connect-same-person"
      className="w-full max-w-lg rounded-3xl border border-border bg-surface p-6 shadow-lg sm:p-8"
    >
      <AnimatedLogo mode="intro" className="size-20" />
      <h1 className="mt-4 font-display text-h1 text-text">You already have an account</h1>
      <p className="mt-1 text-body text-text-muted">
        There is a SampConnect account with your e-mail address. Use it here too, so you have one
        account and not two.
      </p>
      {sent ? (
        <form className="mt-5 flex flex-col gap-4" onSubmit={join}>
          <p className="flex items-center gap-3 rounded-2xl bg-accent-soft p-4 text-label font-normal text-text">
            <MailCheck className="size-5 shrink-0 text-accent" aria-hidden />
            <span role="status">
              We sent a code to {sent.email}. It works for {sent.minutes} minutes.
            </span>
          </p>
          <Field label="6-digit code" htmlFor="same-person-code">
            <Input
              id="same-person-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="h-12 text-center text-h3 tracking-[0.3em]"
              autoFocus
            />
          </Field>
          <Button type="submit" className="h-12 w-full" disabled={busy || code.length !== 6}>
            {busy ? 'One moment…' : 'Use my account here'}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void send()}>
            Send a new code
          </Button>
        </form>
      ) : (
        <>
          <ul className="mt-5 flex flex-col gap-3">
            {FACTS.map(([Icon, text]) => (
              <li key={text} className="flex gap-3 text-label font-normal text-text">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <span className="self-center">{text}</span>
              </li>
            ))}
          </ul>
          <Button className="mt-6 h-12 w-full" disabled={busy} onClick={() => void send()}>
            {busy ? 'One moment…' : 'Send me a code'}
          </Button>
        </>
      )}
      {error ? (
        <p role="alert" className="mt-3 text-label font-normal text-danger">
          {error}
        </p>
      ) : null}
      <p className="mt-3 text-center text-meta text-text-subtle">
        Not now? Just go back to your dashboard. Nothing changes there.
      </p>
      {onSupport ? (
        <Button
          variant="secondary"
          className="mt-4 h-auto min-h-10 w-full whitespace-normal px-4 py-2"
          onClick={onSupport}
        >
          <Headset /> Can’t read that e-mail? Ask the support team
        </Button>
      ) : null}
    </section>
  );
}
