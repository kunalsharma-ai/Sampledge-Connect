'use client';
import * as React from 'react';
import { ShieldCheck, UserRound } from 'lucide-react';
import type { MfaStatus, PlatformMe } from '@sampledge/contracts';
import { PLATFORM_ROLE_INFO } from '@sampledge/contracts';
import { Badge } from '@sampledge/ui';
import { PasswordCard } from '../workspace/password-card';
import { TwoStepCard } from '../workspace/two-step-card';
import { EmailCodeCard } from './email-code-card';

/**
 * My account (console): your console login, password and two-step verification. Two-step is
 * optional for console accounts (Kunal, 2026-12-21); it is suggested here, never forced.
 */
export function ConsoleAccountTab({
  me,
  account,
  online,
}: {
  me: PlatformMe;
  account: { name: string; email: string };
  online: boolean;
}) {
  const [mfa, setMfa] = React.useState<MfaStatus | null>(null);
  const on = mfa ? mfa.enabled : !!me.twoStep;
  return (
    <div className="flex flex-col gap-5" data-testid="console-account">
      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="flex items-center gap-2 font-display text-h3 text-text">
          <UserRound className="size-5 text-accent" aria-hidden /> Your console login
        </h2>
        <dl className="mt-3 grid gap-2 text-label sm:grid-cols-[140px_1fr]">
          <dt className="text-text-muted">Name</dt>
          <dd className="text-text">{account.name}</dd>
          <dt className="text-text-muted">Email</dt>
          <dd className="text-text">{account.email}</dd>
          <dt className="text-text-muted">Role</dt>
          <dd className="text-text">{PLATFORM_ROLE_INFO[me.role].label}</dd>
          <dt className="text-text-muted">Two-step</dt>
          <dd>
            {on ? <Badge tone="success">On</Badge> : <Badge tone="warning">Off (optional)</Badge>}
          </dd>
        </dl>
      </section>

      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="flex items-center gap-2 font-display text-h3 text-text">
          <ShieldCheck className="size-5 text-accent" aria-hidden /> Security
        </h2>
        <p className="mt-1 text-label font-normal text-text-muted">
          Two-step verification is optional. When it is on, signing in to the console also asks for
          a code from an authenticator app (or one of your recovery codes). The console controls
          every client workspace, so we suggest turning it on. Turning it off again needs your
          password and a current code. You can also ask for a one-time code by email at every
          sign-in (off by default). Forgot your password? Use “Forgot password?” on the console
          sign-in page.
        </p>
        {online ? (
          <>
            <TwoStepCard onStatus={setMfa} />
            <EmailCodeCard />
          </>
        ) : (
          <p className="mt-3 text-meta text-text-muted">Needs a connection.</p>
        )}
        <PasswordCard />
      </section>
    </div>
  );
}
