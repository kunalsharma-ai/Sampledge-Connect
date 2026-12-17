'use client';
import * as React from 'react';
import { Crown, UserPlus } from 'lucide-react';
import { platformCan, type ManagedAccounts, type PlatformMe } from '@sampledge/contracts';
import { Badge, Button, Field, Input, StateView, useToast } from '@sampledge/ui';
import { AccountActions, AccountStateBadge } from '../workspace/account-actions';
import { errorText, usePlatformApi, usePlatformChange } from './api';

/**
 * Console → Organization → Owner & members → Manage accounts (docs/account-management.md):
 * add a person, suspend / lock / deactivate / remove / delete, sign out everywhere, and hand
 * the workspace to a new owner. The workspace always keeps exactly one owner.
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
  const [adding, setAdding] = React.useState(false);
  const [created, setCreated] = React.useState<{ name: string; password: string } | null>(null);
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
  const owner = data.accounts.find((a) => a.role === 'owner');
  const candidates = data.accounts.filter(
    (a) => a.role !== 'owner' && a.role !== 'guest' && a.state === 'active',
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
          <h3 className="text-label text-text">Manage accounts</h3>
          <p className="text-meta text-text-muted">
            Suspend or lock pauses access and keeps everything. Deactivate frees the seat. Remove
            also takes away admin access and groups. Delete permanently erases personal details and
            can’t be undone. Every change is in this workspace’s audit log with before and after.
          </p>
        </div>
        {canManage ? (
          <Button size="sm" onClick={() => setAdding(!adding)}>
            <UserPlus /> {adding ? 'Close' : 'Add person'}
          </Button>
        ) : null}
      </div>

      {adding ? (
        <form
          className="grid gap-2 sm:grid-cols-[1fr_1fr_130px_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const form = e.currentTarget;
            void run(async () => {
              const r = await api.addAccount(tenantId, {
                displayName: String(f.get('displayName')),
                email: String(f.get('email')),
                role: String(f.get('role')),
              });
              setCreated({ name: r.account.displayName, password: r.temporaryPassword });
              form.reset();
            });
          }}
        >
          <Input name="displayName" placeholder="Full name" required aria-label="Full name" />
          <Input name="email" type="email" placeholder="Email" required aria-label="Email" />
          <select
            name="role"
            defaultValue="member"
            aria-label="Role"
            className="h-10 rounded-md border border-border bg-surface-sunken px-3 text-label text-text"
          >
            <option value="member">Member</option>
            <option value="admin">Admin</option>
            <option value="guest">Guest</option>
          </select>
          <Button type="submit" loading={busy}>
            Add
          </Button>
        </form>
      ) : null}
      {created ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-md border border-success/40 bg-success/10 p-3 text-meta text-text"
        >
          <span>
            {created.name} was added. Temporary password, shown once (they choose their own at first
            sign-in):
          </span>
          <code className="rounded bg-surface-sunken px-2 py-0.5 font-mono" data-testid="temp-pw">
            {created.password}
          </code>
          <Button size="sm" variant="ghost" onClick={() => setCreated(null)}>
            Done
          </Button>
        </div>
      ) : null}

      {canManage && owner ? (
        <form
          className="flex flex-wrap items-end gap-2 rounded-md border border-[#D4A017]/40 bg-[#D4A017]/5 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const to = data.accounts.find((a) => a.userId === newOwner);
            void run(async () => {
              await api.transferOwner(tenantId, newOwner, ownerReason);
              toast({
                title: `${to?.displayName ?? 'They'} now own the workspace; ${owner.displayName} stays a full super admin`,
                tone: 'success',
              });
              setNewOwner('');
              setOwnerReason('');
            });
          }}
        >
          <Field label="Transfer ownership to" htmlFor="new-owner">
            <select
              id="new-owner"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              className="h-10 min-w-[220px] rounded-md border border-border bg-surface-sunken px-3 text-label text-text"
            >
              <option value="">Choose an active member or admin</option>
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
            <Crown /> Transfer
          </Button>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      ) : null}

      <ul className="divide-y divide-border rounded-lg border border-border">
        {data.accounts.map((a) => (
          <li key={a.userId} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label text-text">{a.displayName}</span>
              <span className="block truncate text-meta text-text-subtle">
                {a.email} · {a.devices} device{a.devices === 1 ? '' : 's'}
              </span>
            </span>
            {a.role === 'owner' ? (
              <Badge tone="accent">
                <Crown className="size-3" /> Owner
              </Badge>
            ) : a.superAdmin ? (
              <Badge tone="success">
                Super admin · {a.superAdmin === 'full' ? 'full' : 'custom'}
              </Badge>
            ) : (
              <Badge className="capitalize">{a.role}</Badge>
            )}
            <AccountStateBadge account={a} />
            {canManage ? (
              <AccountActions
                account={a}
                api={accountsApi}
                canDelete={platformCan(me.role, 'orgs.delete')}
                isOwner={a.role === 'owner'}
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
