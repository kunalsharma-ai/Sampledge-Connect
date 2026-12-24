'use client';
import * as React from 'react';
import { Crown } from 'lucide-react';
import {
  ORG_ROLE_INFO,
  directoryRows,
  platformCan,
  type ManagedAccounts,
  type PlatformMe,
} from '@sampledge/contracts';
import { Badge, Button, Field, Input, StateView, useToast } from '@sampledge/ui';
import { AccountActions, AccountStateBadge } from '../workspace/account-actions';
import { InviteOutcome, OpenInvitations } from '../workspace/invitations';
import { errorText, usePlatformApi, usePlatformChange } from './api';

/**
 * Console → Organization → Users (docs/account-management.md): who is in it and account safety
 * (sign out, suspend, lock, deactivate, archive). Adding people and deciding roles is up to the
 * organization's super admins; the console only names a new primary super admin when it must.
 */
export function OrgPeopleCard({
  me,
  online,
  tenantId,
}: {
  me: PlatformMe;
  online: boolean;
  tenantId: string;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [data, setData] = React.useState<ManagedAccounts | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [showArchived, setShowArchived] = React.useState(false);
  const [newOwner, setNewOwner] = React.useState('');
  const [ownerReason, setOwnerReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const canManage = platformCan(me.role, 'orgs.manage') && online;

  const load = React.useCallback(() => {
    api
      .orgAccounts(tenantId)
      .then((x) => {
        setData(x);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api, tenantId]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs'], (t) => (!t || t === tenantId ? load() : undefined));

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!data)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading accounts" />
    );
  const owner = data.accounts.find((a) => a.primary);
  const candidates = data.accounts.filter(
    (a) => !a.primary && a.role !== 'guest' && a.state === 'active',
  );
  const accountsApi = {
    act: (userId: string, body: Parameters<typeof api.accountAction>[2]) =>
      api.accountAction(tenantId, userId, body),
    remove: (userId: string, body: { confirm: string; reason: string }) =>
      api.deleteAccount(tenantId, userId, body),
  };

  return (
    <section
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4"
      data-testid="org-accounts"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-label text-text">Users</h3>
          <p className="text-meta text-text-muted">
            {data.capacity.max === null
              ? `${data.capacity.used} users`
              : `${data.capacity.used} of ${data.capacity.max} user places in use`}
            {data.capacity.archived ? ` · ${data.capacity.archived} archived` : ''}. Its super
            admins add people and give roles. From here you can only sign out, suspend, lock,
            deactivate or archive an account. Every change is in this organization’s audit log.
          </p>
        </div>
        {data.capacity.archived ? (
          <Button size="sm" variant="secondary" onClick={() => setShowArchived(!showArchived)}>
            {showArchived ? 'Show current users' : `Archived (${data.capacity.archived})`}
          </Button>
        ) : null}
      </div>

      <OpenInvitations
        base={`/v1/platform/orgs/${encodeURIComponent(tenantId)}/invitations`}
        canManage={canManage}
        version={data}
      />
      {canManage && owner ? (
        <form
          className="flex flex-wrap items-end gap-2 rounded-md border border-[#D4A017]/40 bg-[#D4A017]/5 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const to = data.accounts.find((a) => a.userId === newOwner);
            void run(async () => {
              await api.transferOwner(tenantId, newOwner, ownerReason);
              toast({
                title: `${to?.displayName ?? 'They'} is now the primary Super Admin; ${owner.displayName} stays a Super Admin`,
                tone: 'success',
              });
              setNewOwner('');
              setOwnerReason('');
            });
          }}
        >
          <Field label="New primary Super Admin" htmlFor="new-owner">
            <select
              id="new-owner"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              className="h-10 min-w-[220px] rounded-md border border-border bg-surface-sunken px-3 text-label text-text"
            >
              <option value="">Choose an active user</option>
              {candidates.map((a) => (
                <option key={a.userId} value={a.userId}>
                  {a.displayName} · {a.email}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reason" htmlFor="owner-reason">
            <Input
              id="owner-reason"
              value={ownerReason}
              maxLength={300}
              onChange={(e) => setOwnerReason(e.target.value)}
            />
          </Field>
          <Button type="submit" variant="secondary" disabled={!newOwner} loading={busy}>
            <Crown /> Change
          </Button>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      ) : null}

      <ul className="divide-y divide-border rounded-lg border border-border">
        {directoryRows(data.accounts, showArchived ? 'archived' : 'all', '', 'role').map((a) => (
          <li key={a.userId} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label text-text">{a.displayName}</span>
              <span className="block truncate text-meta text-text-subtle">
                {a.email} · {a.devices} device{a.devices === 1 ? '' : 's'}
              </span>
            </span>
            <Badge tone={a.role === 'super_admin' ? 'accent' : 'neutral'}>
              {a.primary ? <Crown className="size-3" /> : null}{' '}
              {a.primary ? 'Primary Super Admin' : ORG_ROLE_INFO[a.role].label}
            </Badge>
            <AccountStateBadge account={a} />
            {canManage ? (
              <AccountActions
                account={a}
                api={accountsApi}
                canDelete={platformCan(me.role, 'orgs.delete')}
                isOwner={a.primary}
                onDone={(m) => {
                  toast({ title: m, tone: 'success' });
                  load();
                }}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
