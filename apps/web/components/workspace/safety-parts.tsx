'use client';
import * as React from 'react';
import { HeartHandshake, ShieldCheck } from 'lucide-react';
import {
  SAFETY_ACCOUNT_STATUS_LABELS,
  SAFETY_APPEAL_STATUS_LABELS,
  SAFETY_CATEGORY_INFO,
  SAFETY_REPORT_REASONS,
  SAFETY_REPORT_REASON_LABELS,
  SAFETY_SURFACE_LABELS,
  safetyRestrictionMessage,
  uuidv7,
  type SafetyReportReason,
  type SafetyReportRequest,
} from '@sampledge/contracts';
import { Badge, Button, Dialog, DialogContent, Textarea, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useEngineChange } from '@/lib/engine';
import { useSafetyApi, useSafetyStanding } from '@/lib/safety';
import { showSecurityNotice } from '@/lib/security-gate';
import { noticeSafety } from '@/lib/safety-lock';

const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;
const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';

/** Settings → Security: your account standing, what was blocked and why, and appeals (docs/safety.md). */
export function AccountStandingCard() {
  const { standing: s, error, reload } = useSafetyStanding();
  const api = useSafetyApi();
  const { toast } = useToast();
  const [appealing, setAppealing] = React.useState(false);
  const [message, setMessage] = React.useState('');
  if (!s) return error ? null : null;
  const good = s.status === 'active' || s.status === 'reactivated';
  const send = () =>
    api.appeal(message).then(
      () => (
        toast({
          title: 'Appeal sent',
          description: 'A SampConnect reviewer will decide; you’ll see it here.',
          tone: 'success',
        }),
        setAppealing(false),
        setMessage(''),
        reload()
      ),
      (e) => toast({ title: errorText(e), tone: 'danger' }),
    );
  return (
    <section className="mt-6 rounded-xl border border-border p-4" data-testid="account-standing">
      <div className="flex items-start gap-3">
        <ShieldCheck
          className={good ? 'mt-0.5 size-4 text-success' : 'mt-0.5 size-4 text-warning'}
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-label text-text">
            Account standing
            <Badge tone={good ? 'success' : s.status === 'warned' ? 'warning' : 'danger'}>
              {SAFETY_ACCOUNT_STATUS_LABELS[s.status]}
            </Badge>
          </p>
          <p className="text-meta text-text-muted">
            {good
              ? 'Nothing against your account. SampConnect blocks abusive, sexual, hateful, violent and scam content everywhere. After the official warnings, the next violation suspends the account.'
              : s.warningsLeft > 0
                ? `Warnings left before a suspension: ${s.warningsLeft}. Older violations stop counting after a while.`
                : 'You have used your warnings. The next violation suspends your account on every device.'}
          </p>
          {s.restrictions.map((r, i) => (
            <p key={i} className="mt-1 text-meta text-warning">
              {safetyRestrictionMessage(r)}
            </p>
          ))}
        </div>
        {s.canAppeal ? (
          <Button size="sm" variant="secondary" onClick={() => setAppealing(true)}>
            Appeal
          </Button>
        ) : null}
      </div>
      {s.violations.length ? (
        <ul className="mt-3 grid gap-1 border-t border-border pt-3">
          {s.violations.slice(0, 8).map((v, i) => (
            <li key={i} className="text-meta text-text-muted">
              {when(v.at)} · {SAFETY_CATEGORY_INFO[v.category].label} ·{' '}
              {SAFETY_SURFACE_LABELS[v.surface]}
              {v.caseNo ? ` · ${v.caseNo}` : ''}
              {v.warning ? ` · Warning ${v.warning}` : ''}
              {v.dismissed ? ' · Taken back, it doesn’t count' : ''}
              {v.warning && !v.dismissed ? (
                v.acknowledgedAt ? (
                  ` · Acknowledged ${when(v.acknowledgedAt)}`
                ) : (
                  <button
                    type="button"
                    className="ml-2 font-medium text-accent underline"
                    onClick={() => void api.acknowledge(v.id!).then(reload)}
                  >
                    Acknowledge
                  </button>
                )
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {s.appeals.length ? (
        <ul className="mt-3 grid gap-1 border-t border-border pt-3">
          {s.appeals.map((a) => (
            <li key={a.appealId} className="text-meta text-text-muted">
              Appeal {a.appealNo} · {SAFETY_APPEAL_STATUS_LABELS[a.status]}
              {a.decisionNote ? `: ${a.decisionNote}` : ''}
            </li>
          ))}
        </ul>
      ) : null}
      {appealing ? (
        <Dialog open onOpenChange={setAppealing}>
          <DialogContent
            title="Appeal"
            description="Tell us why this was a mistake. A SampConnect reviewer reads every appeal."
          >
            <div className="grid gap-3">
              <Textarea
                rows={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="What happened?"
              />
              <Button disabled={message.trim().length < 10} onClick={send}>
                Send appeal
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  );
}

/** Report a message, a file, a person or a link in a work chat (network reports have their own). */
export function SafetyReportDialog({
  targetType,
  targetId,
  name,
  open,
  onOpenChange,
}: {
  targetType: SafetyReportRequest['targetType'];
  targetId: string;
  name: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const api = useSafetyApi();
  const { toast } = useToast();
  const [reason, setReason] = React.useState<SafetyReportReason>('harassment');
  const [details, setDetails] = React.useState('');
  const send = () =>
    api.report({ targetType, targetId, reason, details, clientActionId: uuidv7() }).then(
      (r) => (
        toast({
          title: 'Thanks, we’ve got your report',
          description: `Case ${r.caseNo}. A SampConnect reviewer will look at it.`,
          tone: 'success',
        }),
        onOpenChange(false)
      ),
      (e) =>
        toast({ title: 'Couldn’t send the report', description: errorText(e), tone: 'danger' }),
    );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Report ${name}`}
        description="Reports go to SampConnect’s safety team, not to the person."
      >
        <div className="grid gap-3" data-testid="safety-report">
          <div className="grid gap-1">
            {SAFETY_REPORT_REASONS.map((r) => (
              <label key={r} className="flex items-center gap-2 text-label text-text">
                <input
                  type="radio"
                  name="reason"
                  checked={reason === r}
                  onChange={() => setReason(r)}
                />
                {SAFETY_REPORT_REASON_LABELS[r]}
              </label>
            ))}
          </div>
          <Textarea
            rows={3}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Anything else we should know (optional)"
          />
          <Button onClick={send}>Send report</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Someone wrote that they are struggling: show support (never a punishment). */
export function SafetySupportListener() {
  const [message, setMessage] = React.useState<string | null>(null);
  const { toast } = useToast();
  useEngineChange(['safety', 'security'], (e) => {
    // Sent, but without its dangerous link (docs/security.md → Links).
    if (e.type === 'security' && e.event.kind === 'link_removed' && e.event.details)
      return showSecurityNotice(e.event.details.security);
    if (e.type !== 'safety') return;
    if (e.kind === 'support' && e.message) setMessage(e.message);
    // A file's check ended after it was sent.
    if (e.kind === 'blocked') noticeSafety(e.details, true);
    if (e.kind === 'released' && e.message) toast({ title: e.message, tone: 'success' });
  });
  if (!message) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && setMessage(null)}>
      <DialogContent title="You’re not alone" data-testid="safety-support">
        <div className="grid gap-3">
          <HeartHandshake className="size-8 text-accent" aria-hidden />
          <p className="whitespace-pre-wrap text-body text-text">{message}</p>
          <Button onClick={() => setMessage(null)}>OK</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
