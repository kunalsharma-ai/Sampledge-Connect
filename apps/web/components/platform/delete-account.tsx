'use client';
import * as React from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { ORG_ROLE_INFO, type ConsoleAccountDetail } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Field, StateView } from '@sampledge/ui';
import { errorText, usePlatformApi } from './api';
import { ConfirmDialog } from './confirm-dialog';

/**
 * Delete any account from the console (docs/account-management.md): someone in an organization,
 * whatever their role, or a personal account. Delete moves it to Archived; from there it is
 * restored, or erased for good as a separate step.
 */
export function DeleteAccountDialog({
  tenantId,
  userId,
  name,
  orgName,
  onClose,
  onDone,
}: {
  tenantId: string;
  userId: string;
  name: string;
  orgName?: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const api = usePlatformApi();
  const [d, setD] = React.useState<ConsoleAccountDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [next, setNext] = React.useState('');
  const [erasing, setErasing] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    api.accountDetail(tenantId, userId).then(setD, (e) => setError(errorText(e)));
  }, [api, tenantId, userId]);

  if (!d)
    return (
      <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
        <DialogContent title={`Delete ${name}`}>
          {error ? (
            <StateView state="error" description={error} />
          ) : (
            <StateView state="loading" title="Loading the account" />
          )}
        </DialogContent>
      </Dialog>
    );

  const { account: a, personal, socialSideOf: side } = d;
  const where = personal ? 'personal account' : orgName ? `account at ${orgName}` : 'account';

  if (a.state !== 'archived') {
    const stuck = a.primary && !d.replacements.length;
    return (
      <ConfirmDialog
        title={side ? `Delete ${a.displayName}’s Connect side?` : `Delete ${a.displayName}?`}
        what={
          side
            ? `This is not a second account. It is the Connect side of ${a.displayName}’s work account at ${side.orgName} (${side.email}). Their work account keeps working, but they can’t open Connect and their profile, posts and statuses are hidden from everyone. Nothing is erased, and you can restore it.`
            : `Their ${where} (${a.email}) moves to Archived: they are signed out everywhere and can’t sign in. ${
                personal
                  ? 'Their profile, posts and statuses are hidden from everyone.'
                  : 'Their user place is free again.'
              } Nothing is erased, and you can restore it.`
        }
        action="Delete"
        ready={!a.primary || !!next}
        onClose={onClose}
        onConfirm={async (reason) => {
          await api.accountAction(tenantId, userId, {
            action: 'archive',
            reason,
            ...(a.primary ? { replacementId: next } : {}),
          });
          onDone(
            side
              ? `${a.displayName}’s Connect side was moved to Archived`
              : `${a.displayName} was moved to Archived`,
          );
        }}
      >
        {stuck ? (
          <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-meta text-text">
            This is the primary Super Admin and nobody else here can take over yet. It has to be
            someone active who has signed in at least once. Otherwise, delete the whole organization
            in Organizations.
          </p>
        ) : a.primary ? (
          <Field
            label="Who takes over as primary Super Admin?"
            htmlFor="da-next"
            hint="The organization is never left without one."
          >
            <select
              id="da-next"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              className="h-10 w-full rounded-md border border-border bg-surface-sunken px-3 text-label text-text"
            >
              <option value="">Choose a person</option>
              {d.replacements.map((r) => (
                <option key={r.userId} value={r.userId}>
                  {r.displayName} · {ORG_ROLE_INFO[r.role].label} · {r.email}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </ConfirmDialog>
    );
  }

  if (erasing)
    return (
      <ConfirmDialog
        title={`Delete ${a.displayName} permanently?`}
        what={
          personal
            ? 'Erases their profile, posts, comments, statuses, files, connections and settings. Messages they sent stay for the people who got them, shown as “Deleted user”. This can’t be undone.'
            : 'Erases their personal details and their Social profile. Messages and records stay with the organization, shown as “Deleted user”. This can’t be undone.'
        }
        action="Delete permanently"
        typed={a.displayName}
        onClose={onClose}
        onConfirm={async (reason, confirm) => {
          await api.deleteAccount(tenantId, userId, { confirm, reason });
          onDone(`${a.displayName} was deleted permanently`);
        }}
      />
    );

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={
          side ? `${a.displayName}’s Connect side is archived` : `${a.displayName} is archived`
        }
        description={`Deleted ${a.archived ? new Date(a.archived.at).toLocaleDateString() : ''}${
          a.archived?.reason ? `: “${a.archived.reason}”` : ''
        }. Everything is kept until you delete it permanently.`}
      >
        <div className="flex flex-col gap-3">
          {d.onHold ? (
            <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-meta text-text">
              A legal hold covers this person, so the account stays in the archive until the hold is
              released.
            </p>
          ) : !d.canErase ? (
            <p className="text-meta text-text-subtle">
              Your console role can restore this account but not delete it permanently.
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              loading={busy}
              data-testid="restore-account"
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await api.accountAction(tenantId, userId, { action: 'reactivate' });
                  onDone(
                    side
                      ? `${a.displayName} can open Connect again`
                      : `${a.displayName} is restored and can sign in again`,
                  );
                  onClose();
                } catch (e) {
                  setError(errorText(e));
                  setBusy(false);
                }
              }}
            >
              <RotateCcw /> Restore
            </Button>
            <Button
              variant="danger"
              disabled={!d.canErase || d.onHold}
              data-testid="erase-account"
              onClick={() => setErasing(true)}
            >
              <Trash2 /> Delete permanently
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
