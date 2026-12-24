'use client';
import * as React from 'react';
import { Check, Copy, Mail, MailWarning, MailX, RotateCw } from 'lucide-react';
import type { AccountInvitation, InvitationResult } from '@sampledge/contracts';
import { Badge, Button, useToast } from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;

/** An activation link to pass on by hand. Shown only when it couldn't be emailed. */
export function InviteLink({ link }: { link: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <div className="mt-3 flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-surface px-3 py-2 text-meta text-text-muted">
        {link}
      </code>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          void navigator.clipboard?.writeText(link).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          });
        }}
      >
        {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy link'}
      </Button>
    </div>
  );
}

/** What became of an invitation that was just sent. */
export function InviteOutcome({
  result: r,
  onDone,
}: {
  result: InvitationResult;
  onDone: () => void;
}) {
  const i = r.invitation;
  return (
    <div
      role="status"
      data-testid="invite-outcome"
      className={
        r.emailed
          ? 'rounded-xl border border-success/40 bg-success/10 p-4'
          : 'rounded-xl border border-warning/40 bg-warning/10 p-4'
      }
    >
      <div className="flex items-start gap-3">
        {r.emailed ? (
          <Mail className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
        ) : (
          <MailWarning className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">
            {r.emailed
              ? `Invitation emailed to ${i.email}`
              : r.link
                ? `${i.name} was added, but the invitation wasn’t emailed`
                : `${i.name} was added. The mail server is slow, so the invitation is still being sent`}
          </p>
          <p className="mt-0.5 text-meta text-text-muted">
            {!r.emailed && i.delivery?.failureReason
              ? `${i.delivery.failureReason.replace(/\.$/, '')}. `
              : ''}
            {r.link ? 'Share this link with them yourself. ' : ''}
            They choose their own password. The link works once, until {day(r.expiresAt)}.
          </p>
          {r.link ? <InviteLink link={r.link} /> : null}
        </div>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

function StateBadge({ i }: { i: AccountInvitation }) {
  if (i.status === 'expired') return <Badge tone="danger">Expired</Badge>;
  switch (i.delivery?.status) {
    case 'sent':
      return <Badge tone="success">Email sent</Badge>;
    case 'failed':
    case 'bounced':
      return <Badge tone="danger">Email failed</Badge>;
    case 'queued':
      return <Badge tone="warning">Trying again soon</Badge>;
    case 'pending':
      return <Badge>Sending</Badge>;
    default:
      return <Badge>Not emailed</Badge>;
  }
}

/**
 * People who were invited and haven't activated their account (docs/email.md → Invitations).
 * `base` is the organization's own list or the console's for one organization; a new `version`
 * loads it again.
 */
export function OpenInvitations({
  base,
  canManage,
  version,
}: {
  base: string;
  canManage: boolean;
  version?: unknown;
}) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [rows, setRows] = React.useState<AccountInvitation[]>([]);
  const [result, setResult] = React.useState<InvitationResult | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState<string | null>(null);
  const call = React.useCallback(
    async <T,>(method: string, path = '') =>
      apiRequest<T>(method, `${base}${path}`, { token: await getAccessToken() }),
    [base, getAccessToken],
  );
  const load = React.useCallback(() => {
    call<AccountInvitation[]>('GET')
      .then(setRows)
      .catch(() => setRows([]));
  }, [call]);
  React.useEffect(load, [load, version]);

  const run = async (id: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(id);
    try {
      await fn();
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(null);
      setConfirm(null);
      load();
    }
  };

  if (!rows.length && !result) return null;
  return (
    <section
      className="rounded-xl border border-border bg-surface p-4"
      data-testid="open-invitations"
    >
      <h3 className="text-label text-text">Waiting to activate ({rows.length})</h3>
      <p className="text-meta text-text-muted">
        They were invited by email and haven’t chosen a password yet.
      </p>
      {result ? (
        <div className="mt-3">
          <InviteOutcome result={result} onDone={() => setResult(null)} />
        </div>
      ) : null}
      <ul className="mt-2 divide-y divide-border">
        {rows.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
            <span className="min-w-[180px] flex-1">
              <span className="block truncate text-label text-text">
                {i.name} <span className="font-normal text-text-subtle">· {i.roleLabel}</span>
              </span>
              <span className="block truncate text-meta text-text-subtle">
                {i.email} · {i.status === 'expired' ? 'expired' : 'link works until'}{' '}
                {day(i.expiresAt)}
              </span>
              {i.delivery?.failureReason && i.delivery.status !== 'sent' ? (
                <span className="block text-meta text-danger">{i.delivery.failureReason}</span>
              ) : null}
            </span>
            <StateBadge i={i} />
            {canManage ? (
              <span className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy === i.userId}
                  disabled={!!busy}
                  onClick={() =>
                    void run(i.userId, async () =>
                      setResult(
                        await call<InvitationResult>(
                          'POST',
                          `/${encodeURIComponent(i.userId)}/resend`,
                        ),
                      ),
                    )
                  }
                >
                  <RotateCw /> Send again
                </Button>
                <Button
                  size="sm"
                  variant={confirm === i.userId ? 'danger' : 'ghost'}
                  disabled={!!busy}
                  onBlur={() => setConfirm(null)}
                  onClick={() =>
                    confirm === i.userId
                      ? void run(i.userId, async () => {
                          await call('POST', `/${encodeURIComponent(i.userId)}/revoke`);
                          toast({ title: `${i.name}’s invitation was cancelled`, tone: 'success' });
                        })
                      : setConfirm(i.userId)
                  }
                >
                  <MailX /> {confirm === i.userId ? 'Confirm cancel' : 'Cancel invitation'}
                </Button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
