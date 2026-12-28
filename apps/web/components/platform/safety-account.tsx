'use client';
import * as React from 'react';
import { Ban, Check, Eye, LockOpen, RotateCcw } from 'lucide-react';
import {
  SAFETY_ACCOUNT_STATUS_LABELS,
  SAFETY_APPEAL_STATUS_LABELS,
  SAFETY_SURFACE_LABELS,
  platformCan,
  type PlatformMe,
  type SafetyAccountDetail,
  type SafetyAccountRow,
  type SafetyActionRequest,
} from '@sampledge/contracts';
import { Badge, Button, Dialog, DialogContent, Input, Textarea, useToast } from '@sampledge/ui';
import { useSafetyApi } from '@/lib/safety';
import { errorText } from './api';
import { Loading, PersonLine, STATUS_TONE, cat, selectCls, useLoad, when } from './safety';

/**
 * One person in Console → Safety & Misconduct Control Center (docs/safety.md → Console): what they
 * did, what they were told, every suspension, and the buttons to act. Giving an account back and
 * resetting the count are two different things, and neither removes any history.
 */

type Who = { tenantId: string; userId: string };

/** Asks "are you sure", takes the reason, and only then does it. */
export function ConfirmAction({
  title,
  text,
  button,
  danger,
  needReason = true,
  placeholder = 'Reason (kept in the history)',
  children,
  run,
  onClose,
}: {
  title: string;
  text: string;
  button: string;
  danger?: boolean;
  needReason?: boolean;
  placeholder?: string;
  children?: React.ReactNode;
  run: (reason: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} description={text}>
        <form
          className="grid gap-3"
          data-testid="safety-confirm"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            run(reason.trim())
              .then(
                () => (toast({ title: 'Done', tone: 'success' }), onClose()),
                (err) => toast({ title: errorText(err), tone: 'danger' }),
              )
              .finally(() => setBusy(false));
          }}
        >
          <Textarea
            autoFocus
            rows={3}
            maxLength={1000}
            placeholder={placeholder}
            aria-label="Reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {children}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={danger ? 'danger' : undefined}
              disabled={busy || (needReason && reason.trim().length < 3)}
            >
              {button}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export const isBlocked = (a: SafetyAccountRow) =>
  !!a.bannedAt || !!a.lock || a.restrictions.length > 0;

/** The one-click way back in: one question, one reason, done on every device. */
export function UnblockUser({
  a,
  big,
  onDone,
}: {
  a: SafetyAccountRow;
  big?: boolean;
  onDone?: () => void;
}) {
  const api = useSafetyApi();
  const [ask, setAsk] = React.useState(false);
  const [mistake, setMistake] = React.useState(false);
  return (
    <>
      <Button
        size={big ? undefined : 'sm'}
        className={big ? 'w-full justify-center sm:w-auto' : undefined}
        data-testid="unblock-user"
        onClick={() => setAsk(true)}
      >
        <LockOpen className="size-4" /> {big ? 'UNBLOCK USER' : 'Unblock user'}
      </Button>
      {ask ? (
        <ConfirmAction
          title={`Unblock ${a.person.name}`}
          text="Are you sure you want to restore this user’s account access?"
          button="Yes, restore access"
          onClose={() => setAsk(false)}
          run={(note) =>
            api
              .actOnAccount(a.person.tenantId, a.person.userId, {
                action: a.bannedAt ? 'reactivate' : 'lift',
                note,
                clearRecord: mistake,
              })
              .then(onDone)
          }
        >
          <label className="flex items-start gap-2 text-meta text-text">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={mistake}
              onChange={(e) => setMistake(e.target.checked)}
            />
            It was a mistake: the violations behind it no longer count
          </label>
          <p className="text-meta text-text-muted">
            They can sign in again at once and are told by email and in the app. Warnings,
            violations and suspensions stay in the history.
          </p>
        </ConfirmAction>
      ) : null}
    </>
  );
}

const DURATIONS = [
  [24, '1 day'],
  [48, '2 days'],
  [168, '7 days'],
  [336, '14 days'],
  [720, '30 days'],
] as const;

type Ask = 'warn' | 'suspend' | 'publishing' | 'messaging' | 'ban' | 'reset' | 'note';

const ASKS: Record<
  Ask,
  {
    action: SafetyActionRequest['action'];
    title: string;
    text: string;
    button: string;
    danger?: boolean;
    hours?: true;
  }
> = {
  warn: {
    action: 'warn',
    title: 'Issue a warning',
    text: 'An official warning with its own number. It counts like an automatic one, and the person has to acknowledge it.',
    button: 'Send the warning',
  },
  suspend: {
    action: 'suspend',
    title: 'Suspend this account',
    text: 'They are signed out on every device and can’t get in until the time is up. They are told by email.',
    button: 'Suspend',
    danger: true,
    hours: true,
  },
  publishing: {
    action: 'restrict_publishing',
    title: 'Stop publishing',
    text: 'They can still chat, but can’t post, comment or publish.',
    button: 'Stop publishing',
    hours: true,
  },
  messaging: {
    action: 'restrict_messaging',
    title: 'Stop messaging',
    text: 'They can read, but can’t send messages or publish.',
    button: 'Stop messaging',
    hours: true,
  },
  ban: {
    action: 'ban',
    title: 'Disable this account permanently',
    text: 'The account is disabled on every device until a Console Admin brings it back. Nothing is deleted. Write down the review behind this decision.',
    button: 'Yes, disable permanently',
    danger: true,
  },
  reset: {
    action: 'reset_strikes',
    title: 'Reset the strike counter',
    text: 'The count goes back to 0, so the next violation brings the first warning again. This does not unblock the account, and the history stays.',
    button: 'Reset to 0',
  },
  note: {
    action: 'note',
    title: 'Add a case note',
    text: 'Only people who work in this section can read it.',
    button: 'Save the note',
  },
};

export function AccountDialog({
  who,
  me,
  online,
  onClose,
}: {
  who: Who;
  me: PlatformMe;
  online: boolean;
  onClose: () => void;
}) {
  const api = useSafetyApi();
  const { toast } = useToast();
  const {
    data: a,
    error,
    reload,
  } = useLoad<SafetyAccountDetail>(
    () => api.account(who.tenantId, who.userId),
    [api, who.tenantId, who.userId],
  );
  const [ask, setAsk] = React.useState<Ask | null>(null);
  const [hours, setHours] = React.useState(48);
  const [dismissing, setDismissing] = React.useState<string | null>(null);
  const [text, setText] = React.useState<string | null>(null);
  const canBan = platformCan(me.role, 'safety.ban');
  const act = (body: SafetyActionRequest) =>
    api.actOnAccount(who.tenantId, who.userId, body).then(reload);
  const locked = !!a?.lock;
  // The lock and the ban have their own lines above.
  const limits = (a?.restrictions ?? []).filter(
    (r) => r.kind === 'messaging' || r.kind === 'publishing',
  );
  const banned = !!a?.bannedAt;
  const button = (k: Ask, label: string, o: { danger?: boolean; icon?: React.ReactNode } = {}) => (
    <Button
      size="sm"
      variant={o.danger ? 'danger' : 'secondary'}
      disabled={!online}
      onClick={() => setAsk(k)}
    >
      {o.icon}
      {label}
    </Button>
  );
  const q = ask ? ASKS[ask] : null;
  const suspensions = a?.history.filter((h) => /suspend|lock|lift|reactivat|ban/.test(h.action));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={a ? a.person.name : 'Account'} className="max-w-3xl">
        {!a ? (
          <Loading error={error} />
        ) : (
          <div
            className="grid max-h-[72vh] gap-4 overflow-y-auto pr-1"
            data-testid="safety-account"
          >
            <div className="flex flex-wrap items-center gap-2">
              <PersonLine p={a.person} />
              <Badge tone={STATUS_TONE[a.person.status]}>
                {SAFETY_ACCOUNT_STATUS_LABELS[a.person.status]}
              </Badge>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-meta sm:grid-cols-4">
              {[
                ['Strikes that count now', a.points],
                ['Violations in all', a.violations],
                ['Suspensions', a.suspensions],
                ['Department', a.department || '—'],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg border border-border p-2.5">
                  <dt className="text-text-muted">{k}</dt>
                  <dd className="text-label font-semibold text-text">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="text-meta text-text-subtle">
              User ID <span className="select-all font-mono">{a.person.userId}</span>
            </p>

            {isBlocked(a) ? (
              <div className="grid gap-3 rounded-lg border border-danger/40 bg-danger/10 p-4 text-meta text-text sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="grid gap-1">
                  {a.bannedAt ? (
                    <p className="text-label">
                      Permanently disabled since {when(a.bannedAt)}
                      {a.bannedBy ? ` by ${a.bannedBy}` : ''}
                    </p>
                  ) : null}
                  {a.lock ? (
                    <>
                      <p className="text-label">
                        Locked since {when(a.lock.at)} for {cat(a.lock.category)}
                        {a.lock.caseNo ? ` · ${a.lock.caseNo}` : ''}
                      </p>
                      <p className="text-text-muted">
                        {!a.lock.until
                          ? 'No end date: a Console Admin decides.'
                          : Date.parse(a.lock.until) <= Date.now()
                            ? `The time ended ${when(a.lock.until)}. It stays locked until you give it back.`
                            : a.lock.needsApproval
                              ? `Until ${when(a.lock.until)}, then it waits for your approval.`
                              : `Opens by itself ${when(a.lock.until)}.`}{' '}
                        By {a.lock.by}.
                      </p>
                    </>
                  ) : null}
                  {limits.map((r, i) => (
                    <p key={i}>
                      Limited: {r.kind}
                      {r.until ? ` until ${when(r.until)}` : ''}
                    </p>
                  ))}
                </div>
                {canBan ? (
                  <UnblockUser a={a} big onDone={reload} />
                ) : (
                  <p className="text-text-muted">Only a Console Admin can unblock.</p>
                )}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {banned ? null : (
                <>
                  {button('warn', 'Issue warning')}
                  {button('suspend', locked ? 'Extend or shorten' : 'Suspend')}
                  {button('publishing', 'Stop publishing')}
                  {button('messaging', 'Stop messaging')}
                </>
              )}
              {canBan && a.points > 0
                ? button('reset', 'Reset strike counter', {
                    icon: <RotateCcw className="size-4" />,
                  })
                : null}
              {button('note', 'Add note')}
              {canBan && !banned
                ? button('ban', 'Disable permanently', {
                    danger: true,
                    icon: <Ban className="size-4" />,
                  })
                : null}
            </div>

            <Part title="Warnings and violations" empty={!a.standing.violations.length}>
              {a.standing.violations.map((v, i) => (
                <div key={v.id ?? i} className="flex flex-wrap items-center gap-2 py-1.5">
                  <span className="min-w-0 flex-1 text-meta text-text-muted">
                    <span className="text-text">
                      {v.warning ? `Warning ${v.warning} · ` : ''}
                      {cat(v.category)}
                    </span>{' '}
                    · {SAFETY_SURFACE_LABELS[v.surface]} · {when(v.at)}
                    {v.caseNo ? ` · ${v.caseNo}` : ''}
                    {v.dismissed
                      ? ' · dismissed'
                      : v.warning
                        ? v.acknowledgedAt
                          ? ` · acknowledged ${when(v.acknowledgedAt)}`
                          : ' · not acknowledged yet'
                        : ''}
                  </span>
                  {v.id ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        api.violationText(v.id!).then(
                          (r) => setText(r.text),
                          (e) => toast({ title: errorText(e), tone: 'danger' }),
                        )
                      }
                    >
                      <Eye className="size-4" /> Evidence
                    </Button>
                  ) : null}
                  {canBan && v.id && !v.dismissed ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!online}
                      onClick={() => setDismissing(v.id!)}
                    >
                      <Check className="size-4" /> Dismiss
                    </Button>
                  ) : null}
                </div>
              ))}
            </Part>
            <Part title="Suspension history" empty={!suspensions?.length}>
              {suspensions?.map((h, i) => (
                <HistoryLine key={i} h={h} />
              ))}
            </Part>
            <Part title="Appeals" empty={!a.standing.appeals.length}>
              {a.standing.appeals.map((x) => (
                <p key={x.appealId} className="py-1 text-meta text-text-muted">
                  <span className="text-text">{x.appealNo}</span> ·{' '}
                  {SAFETY_APPEAL_STATUS_LABELS[x.status]} · {when(x.createdAt)}
                </p>
              ))}
            </Part>
            <Part title="Everything, with notes" empty={!a.history.length}>
              {a.history.map((h, i) => (
                <HistoryLine key={i} h={h} />
              ))}
            </Part>
          </div>
        )}
        {q && ask ? (
          <ConfirmAction
            title={ask === 'suspend' && locked ? 'Change when the suspension ends' : q.title}
            text={
              ask === 'suspend' && locked
                ? 'The time runs from now. The person is told about the new end.'
                : q.text
            }
            button={ask === 'suspend' && locked ? 'Change the end' : q.button}
            danger={q.danger}
            onClose={() => setAsk(null)}
            run={(note) => act({ action: q.action, note, hours: q.hours ? hours : undefined })}
          >
            {q.hours ? (
              <div className="flex flex-wrap items-center gap-2 text-meta text-text-muted">
                <select
                  className={selectCls}
                  aria-label="How long"
                  value={DURATIONS.some(([h]) => h === hours) ? hours : ''}
                  onChange={(e) => e.target.value && setHours(Number(e.target.value))}
                >
                  {DURATIONS.map(([h, l]) => (
                    <option key={h} value={h}>
                      {l}
                    </option>
                  ))}
                  <option value="">Other</option>
                </select>
                or
                <Input
                  type="number"
                  min={1}
                  max={8760}
                  className="h-9 w-24"
                  aria-label="Hours"
                  value={hours}
                  onChange={(e) =>
                    setHours(Math.min(8760, Math.max(1, Math.round(Number(e.target.value)) || 1)))
                  }
                />
                hours from now
              </div>
            ) : null}
          </ConfirmAction>
        ) : null}
        {dismissing ? (
          <ConfirmAction
            title="Dismiss this violation"
            text="It was not a violation after all. It no longer counts, and a suspension it started is taken back. The entry stays in the history, marked as dismissed."
            button="Dismiss it"
            onClose={() => setDismissing(null)}
            run={(note) => act({ action: 'dismiss_violation', note, violationId: dismissing })}
          />
        ) : null}
        {text !== null ? (
          <Dialog open onOpenChange={() => setText(null)}>
            <DialogContent title="Evidence" description="Opening it was recorded in the audit log.">
              <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap rounded bg-surface-raised p-3 text-body text-text">
                {text}
              </pre>
            </DialogContent>
          </Dialog>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Part({
  title,
  empty,
  children,
}: {
  title: string;
  empty: boolean;
  children: React.ReactNode;
}) {
  return (
    <section>
      <p className="mb-1 text-label text-text">{title}</p>
      {empty ? <p className="text-meta text-text-muted">Nothing yet.</p> : children}
    </section>
  );
}

function HistoryLine({ h }: { h: SafetyAccountDetail['history'][number] }) {
  return (
    <p className="py-1 text-meta text-text-muted">
      <span className="text-text">{h.action.replace('safety.', '').replaceAll('_', ' ')}</span> ·{' '}
      {when(h.at)} · {h.by}
      {h.note ? ` · ${h.note}` : ''}
      {h.caseNo ? ` · ${h.caseNo}` : ''}
    </p>
  );
}
