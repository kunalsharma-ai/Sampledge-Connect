'use client';
import * as React from 'react';
import { Button, Input, Textarea } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { publicAppeal } from '@/lib/safety';

/** A sign-in refused because the account is banned or suspended (docs/safety.md). */
export function safetyBlock(err: unknown): { caseNo: string | null } | null {
  if (!(err instanceof ApiFailure)) return null;
  const d = err.error.details as { reason?: string; caseNo?: string | null } | undefined;
  return d?.reason === 'account_banned' || d?.reason === 'account_suspended'
    ? { caseNo: d.caseNo ?? null }
    : null;
}

/**
 * Appeal without signing in: email + case number + why. The answer is the same whether or not
 * they match an account, so the form can't be used to probe who is banned.
 */
export function PublicAppeal({ email, caseNo }: { email: string; caseNo: string | null }) {
  const [open, setOpen] = React.useState(false);
  const [mail, setMail] = React.useState(email);
  const [ref, setRef] = React.useState(caseNo ?? '');
  const [message, setMessage] = React.useState('');
  const [state, setState] = React.useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  if (!open)
    return (
      <Button
        type="button"
        variant="secondary"
        onClick={() => setOpen(true)}
        data-testid="appeal-open"
      >
        Appeal this decision
      </Button>
    );
  if (state === 'sent')
    return (
      <p
        className="rounded-lg border border-border bg-surface p-3 text-meta text-text"
        data-testid="appeal-sent"
      >
        Thanks. If the details match an account, a SampConnect reviewer will read your appeal and
        reply by email.
      </p>
    );
  return (
    <div
      className="grid gap-2 rounded-lg border border-border bg-surface p-3"
      data-testid="appeal-form"
    >
      <p className="text-label text-text">Appeal to SampConnect</p>
      <Input
        value={mail}
        onChange={(e) => setMail(e.target.value)}
        placeholder="Your email"
        type="email"
      />
      <Input
        value={ref}
        onChange={(e) => setRef(e.target.value)}
        placeholder="Case number (SC-…)"
      />
      <Textarea
        rows={4}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Why should we look again?"
      />
      {state === 'error' ? (
        <p className="text-meta text-danger">Couldn’t send it. Try again in a moment.</p>
      ) : null}
      <Button
        type="button"
        disabled={
          state === 'sending' ||
          !mail.includes('@') ||
          ref.trim().length < 4 ||
          message.trim().length < 10
        }
        onClick={() => {
          setState('sending');
          publicAppeal(mail, ref, message).then(
            () => setState('sent'),
            () => setState('error'),
          );
        }}
      >
        Send appeal
      </Button>
    </div>
  );
}
