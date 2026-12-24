'use client';
import * as React from 'react';
import { Ban, LockKeyhole, LogOut, OctagonX, Power, RotateCcw, Trash2 } from 'lucide-react';
import {
  ACCOUNT_STATE_INFO,
  type AccountAction,
  type AccountState,
  type ManagedAccount,
} from '@sampledge/contracts';
import { Badge, Button, Dialog, DialogContent, Field, Input, cn } from '@sampledge/ui';

/**
 * Account actions shared by the console (Organization → Users) and the
 * organization's own user directory (Administration → Users). The server decides what is allowed
 * (docs/account-management.md); this only offers what makes sense for the account's state.
 */
export interface AccountsApi {
  act: (userId: string, body: AccountAction) => Promise<ManagedAccount>;
  remove: (userId: string, body: { confirm: string; reason: string }) => Promise<unknown>;
}

const STATE_TONE: Record<AccountState, 'success' | 'warning' | 'danger' | 'neutral'> = {
  active: 'success',
  invited: 'warning',
  suspended: 'warning',
  locked: 'danger',
  deactivated: 'neutral',
  archived: 'neutral',
  terminated: 'danger',
};

export function AccountStateBadge({
  account,
}: {
  account: Pick<ManagedAccount, 'state' | 'hold'>;
}) {
  const info = ACCOUNT_STATE_INFO[account.state];
  const until = account.hold?.until
    ? ` until ${new Date(account.hold.until).toLocaleString()}`
    : '';
  return (
    <Badge
      tone={STATE_TONE[account.state]}
      title={`${info.hint}${until}${account.hold?.reason ? ` · ${account.hold.reason}` : ''}`}
      data-testid="account-state"
    >
      {info.label}
    </Badge>
  );
}

/** SampConnect fixed this account or its role: the organization sees that it can't change it. */
export function ConsoleDecision({ account: a }: { account: ManagedAccount }) {
  if (!a.console.account && !a.console.role && !a.console.denied.length) return null;
  const what = a.console.account
    ? 'Only SampConnect can bring this account back'
    : a.console.role
      ? 'Only SampConnect can change this role'
      : 'SampConnect took some permissions away';
  return (
    <Badge
      tone="accent"
      title={`${what}${a.console.reason ? `: “${a.console.reason}”` : ''}. Contact SampConnect support.`}
      data-testid="console-decision"
    >
      <LockKeyhole className="size-3" aria-hidden /> Set by SampConnect
    </Badge>
  );
}

type Step = 'suspend' | 'lock' | 'deactivate' | 'terminate' | 'archive' | 'delete';

const STEPS: Record<
  Step,
  { label: string; icon: React.ElementType; what: string; danger?: boolean }
> = {
  suspend: {
    label: 'Suspend',
    icon: Ban,
    what: 'Signs them out everywhere and stops sign-in. Role, teams, place and data are kept. Reactivate to undo.',
  },
  lock: {
    label: 'Lock',
    icon: LockKeyhole,
    what: 'A security block: signed out everywhere until unlocked, or until the time you pick.',
  },
  deactivate: {
    label: 'Deactivate',
    icon: Power,
    what: 'Switches the account off and frees their place. Everything is kept and it can be reactivated.',
  },
  terminate: {
    label: 'Terminate access',
    icon: OctagonX,
    danger: true,
    what: 'Ends their access and frees their place. Their records are kept, and only SampConnect can bring them back.',
  },
  archive: {
    label: 'Delete',
    icon: Trash2,
    what: 'Moves them to Archived: signed out, can’t sign in, and their place is free again. Role, teams, messages and history are all kept, and Restore brings everything back.',
  },
  delete: {
    label: 'Delete permanently',
    icon: Trash2,
    danger: true,
    what: 'Erases their personal details and removes them for good. Messages and audit records stay, shown as “Deleted user”. This can’t be undone.',
  },
};

/** "Manage" button that opens the account's actions. */
export function AccountActions({
  account,
  api,
  canDelete,
  isOwner,
  console: byConsole,
  onDone,
  extra = [],
}: {
  /** Other per-person tools shown at the end of the dialog (reset password, 2-step...). */
  extra?: { label: string; what: string; icon: React.ElementType; run: () => void }[];
  account: ManagedAccount;
  api: AccountsApi;
  /** A Super Admin in an organization, orgs.delete in the console. */
  canDelete: boolean;
  /** The primary super admin: only signing out, suspending and locking apply until it moves. */
  isOwner?: boolean;
  /** Used from the console, which also ends access for good (docs/console-control.md). */
  console?: boolean;
  onDone: (message: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [step, setStep] = React.useState<Step | null>(null);
  const [reason, setReason] = React.useState('');
  const [minutes, setMinutes] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (!account.manageable)
    return account.blockedReason ? (
      <span className="text-meta text-text-subtle" title={account.blockedReason}>
        Protected
      </span>
    ) : null;

  const close = () => {
    setOpen(false);
    setStep(null);
    setReason('');
    setMinutes('');
    setConfirm('');
    setError(null);
  };
  const run = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onDone(message);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const name = account.displayName;
  const held = account.state === 'suspended' || account.state === 'locked';
  const off = ['deactivated', 'terminated', 'archived'].includes(account.state);
  const offered: Step[] =
    account.state === 'archived'
      ? ['delete']
      : off
        ? [
            ...(byConsole && account.state !== 'terminated' ? (['terminate'] as const) : []),
            'archive',
          ]
        : [
            ...(held ? [] : (['suspend', 'lock'] as const)),
            ...(isOwner ? [] : (['deactivate'] as const)),
            ...(isOwner || !byConsole ? [] : (['terminate'] as const)),
            ...(isOwner ? [] : (['archive'] as const)),
          ];
  const steps = offered.filter((s) => s !== 'delete' || (canDelete && !isOwner));

  const submit = () => {
    if (!step) return;
    if (step === 'delete')
      return run(
        () => api.remove(account.userId, { confirm, reason }),
        `${name} was deleted permanently`,
      );
    const body: AccountAction =
      step === 'lock'
        ? { action: 'lock', reason, minutes: minutes ? Number(minutes) : null }
        : { action: step, reason };
    return run(
      () => api.act(account.userId, body),
      {
        suspend: `${name} is suspended and signed out everywhere`,
        lock: `${name} is locked and signed out everywhere`,
        deactivate: `${name} was deactivated`,
        terminate: `${name}’s access is ended`,
        archive: `${name} was moved to Archived`,
      }[step],
    );
  };
  const confirmOk =
    (reason.trim().length >= 3 ||
      !(step === 'terminate' || (byConsole && (step === 'archive' || step === 'delete')))) &&
    (step !== 'delete' ||
      [account.displayName.toLowerCase(), account.email.toLowerCase()].includes(
        confirm.trim().toLowerCase(),
      ));

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => setOpen(true)}
        data-testid={`manage-${account.userId}`}
      >
        Manage
      </Button>
      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <DialogContent
          title={step ? `${STEPS[step].label}: ${name}` : `Manage ${name}`}
          description={
            step
              ? STEPS[step].what
              : `${ACCOUNT_STATE_INFO[account.state].label}: ${ACCOUNT_STATE_INFO[account.state].hint}.`
          }
        >
          {!step ? (
            <div className="flex flex-col gap-2">
              {account.hold ? (
                <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-meta text-text">
                  {account.hold.kind === 'locked' ? 'Locked' : 'Suspended'} by {account.hold.byName}
                  {account.hold.reason ? `: “${account.hold.reason}”` : ''}
                  {account.hold.until
                    ? ` · lifts ${new Date(account.hold.until).toLocaleString()}`
                    : ''}
                </p>
              ) : null}
              {byConsole ? (
                <p className="text-meta text-text-subtle">
                  What you do here stays: nobody in the organization can undo it.
                </p>
              ) : null}
              {isOwner ? (
                <p className="text-meta text-text-muted">
                  {byConsole
                    ? 'This is the primary Super Admin. To delete them, choose who takes over.'
                    : 'This is the primary Super Admin. To deactivate or delete them, make another super admin the primary one first.'}
                </p>
              ) : null}
              {held || off ? (
                <ActionRow
                  icon={RotateCcw}
                  label={
                    account.state === 'locked'
                      ? 'Unlock'
                      : account.state === 'suspended'
                        ? 'Lift suspension'
                        : account.state === 'archived'
                          ? 'Restore'
                          : 'Reactivate'
                  }
                  what={
                    off
                      ? 'They can sign in again with the role, teams and everything else they had. Takes one user place.'
                      : 'They can sign in again with everything they had.'
                  }
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => api.act(account.userId, { action: 'reactivate' }),
                      `${name} can sign in again`,
                    )
                  }
                />
              ) : null}
              {!off ? (
                <ActionRow
                  icon={LogOut}
                  label="Sign out everywhere"
                  what={`Ends every session on ${account.devices} device${account.devices === 1 ? '' : 's'}. Nothing else changes.`}
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => api.act(account.userId, { action: 'sign_out' }),
                      `${name} was signed out everywhere`,
                    )
                  }
                />
              ) : null}
              {extra.map((x) => (
                <ActionRow
                  key={x.label}
                  icon={x.icon}
                  label={x.label}
                  what={x.what}
                  disabled={busy}
                  onClick={() => {
                    close();
                    x.run();
                  }}
                />
              ))}
              {steps.map((s) => (
                <ActionRow
                  key={s}
                  icon={STEPS[s].icon}
                  label={STEPS[s].label}
                  what={STEPS[s].what}
                  danger={STEPS[s].danger}
                  onClick={() => setStep(s)}
                />
              ))}
              {error ? (
                <p role="alert" className="text-meta text-danger">
                  {error}
                </p>
              ) : null}
            </div>
          ) : (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <Field label="Reason (kept in the audit log)" htmlFor="acct-reason">
                <Input
                  id="acct-reason"
                  value={reason}
                  maxLength={300}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
              {step === 'lock' ? (
                <Field label="Lift by itself after" htmlFor="acct-minutes">
                  <select
                    id="acct-minutes"
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    className="h-10 rounded-md border border-border bg-surface-sunken px-3 text-label text-text"
                  >
                    <option value="">Never, until someone unlocks</option>
                    <option value="60">1 hour</option>
                    <option value="1440">1 day</option>
                    <option value="10080">7 days</option>
                  </select>
                </Field>
              ) : null}
              {step === 'delete' ? (
                <Field
                  label={`Type “${account.displayName}” or their email to confirm`}
                  htmlFor="acct-confirm"
                >
                  <Input
                    id="acct-confirm"
                    value={confirm}
                    autoComplete="off"
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </Field>
              ) : null}
              {error ? (
                <p role="alert" className="text-meta text-danger">
                  {error}
                </p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setStep(null)}>
                  Back
                </Button>
                <Button
                  type="submit"
                  variant={['delete', 'archive', 'terminate'].includes(step) ? 'danger' : 'primary'}
                  disabled={!confirmOk}
                  loading={busy}
                >
                  {STEPS[step].label}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ActionRow({
  icon: Icon,
  label,
  what,
  danger,
  disabled,
  onClick,
}: {
  icon: React.ElementType;
  label: string;
  what: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex items-start gap-3 rounded-md border border-border p-3 text-left transition-colors hover:bg-surface-raised disabled:opacity-60',
        danger && 'border-danger/40',
      )}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', danger ? 'text-danger' : 'text-text-muted')} />
      <span>
        <span className={cn('block text-label', danger ? 'text-danger' : 'text-text')}>
          {label}
        </span>
        <span className="block text-meta text-text-subtle">{what}</span>
      </span>
    </button>
  );
}
