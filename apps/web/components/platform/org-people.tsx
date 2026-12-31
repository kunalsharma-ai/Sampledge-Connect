'use client';
import * as React from 'react';
import {
  Activity,
  Crown,
  Eye,
  KeyRound,
  MonitorSmartphone,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserPen,
  UserPlus,
} from 'lucide-react';
import {
  DIRECTORY_VIEWS,
  DIRECTORY_VIEW_LABELS,
  ORG_ROLE_INFO,
  directoryRows,
  platformCan,
  type AccountAction,
  type ConsoleSession,
  type DirectoryView,
  type InvitationResult,
  type ManagedAccount,
  type ManagedAccounts,
  type OrgStructure,
  type PlatformMe,
  type TenantPermission,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  useToast,
} from '@sampledge/ui';
import { AccountActions, AccountStateBadge, ConsoleDecision } from '../workspace/account-actions';
import { InviteOutcome, OpenInvitations } from '../workspace/invitations';
import { AddUserDialog, HistoryDialog, RoleDialog } from '../workspace/user-directory';
import { errorText, usePlatformApi, usePlatformChange } from './api';
import { ConfirmDialog } from './confirm-dialog';
import { when } from './console';
import { DeleteAccountDialog } from './delete-account';
import { DeniedPicker } from './org-control';

type Tool =
  | 'delete'
  | 'role'
  | 'edit'
  | 'sessions'
  | 'activity'
  | 'rules'
  | 'preview'
  | 'password'
  | 'twoStep';

/**
 * Console → Organization → Users (docs/console-control.md): full control over every account.
 * Add people with any role, change roles, end access, reset sign-in and see what someone did.
 * What the console decides, nobody in the organization can undo.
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
  const [teams, setTeams] = React.useState<OrgStructure['teams']>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [view, setView] = React.useState<DirectoryView>('all');
  const [q, setQ] = React.useState('');
  const [adding, setAdding] = React.useState(false);
  const [lockNew, setLockNew] = React.useState(false);
  const [invited, setInvited] = React.useState<InvitationResult | null>(null);
  const [tool, setTool] = React.useState<{ kind: Tool; who: ManagedAccount } | null>(null);
  const [newOwner, setNewOwner] = React.useState('');
  const [confirmOwner, setConfirmOwner] = React.useState(false);
  const [lockRole, setLockRole] = React.useState(true);
  const [why, setWhy] = React.useState('');
  const canManage = platformCan(me.role, 'orgs.manage') && online;
  const canPreview = platformCan(me.role, 'orgs.preview') && online;

  const load = React.useCallback(() => {
    api.orgAccounts(tenantId).then(
      (x) => (setData(x), setError(null)),
      (e) => setError(errorText(e)),
    );
    if (canManage)
      api.structure(tenantId).then(
        (s) => setTeams(s.teams),
        () => undefined,
      );
  }, [api, tenantId, canManage]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs'], (t) => (!t || t === tenantId ? load() : undefined));

  if (!data)
    return error ? (
      <StateView
        state="error"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    ) : (
      <StateView state="loading" title="Loading accounts" />
    );
  const done = (title: string) => {
    toast({ title, tone: 'success' });
    load();
  };
  const owner = data.accounts.find((a) => a.primary);
  const candidates = data.accounts.filter(
    (a) => !a.primary && a.role !== 'guest' && a.state === 'active',
  );
  const next = candidates.find((a) => a.userId === newOwner);
  const act = (userId: string, body: AccountAction) => api.accountAction(tenantId, userId, body);
  const accountsApi = {
    act,
    remove: (userId: string, body: { confirm: string; reason: string }) =>
      api.deleteAccount(tenantId, userId, body),
  };
  const rows = directoryRows(data.accounts, view, q, 'role');
  const close = () => setTool(null);
  const open = (kind: Tool, who: ManagedAccount) => {
    setLockRole(true);
    setWhy('');
    setTool({ kind, who });
  };
  const who = tool?.who;
  const first = who?.displayName ?? '';

  return (
    <section
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4"
      data-testid="org-accounts"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-label text-text">Users</h3>
          <p className="text-meta text-text-muted">
            {data.capacity.max === null
              ? `${data.capacity.used} users`
              : `${data.capacity.used} of ${data.capacity.max} user places in use`}
            {data.capacity.archived ? ` · ${data.capacity.archived} archived` : ''}. What you decide
            here needs no approval from the organization, and nobody in it can undo it. Every change
            is recorded.
          </p>
        </div>
        {canManage ? (
          <>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void api.exportUsers(tenantId).catch((e) => setError(errorText(e)))}
            >
              Export
            </Button>
            <Button
              size="sm"
              data-testid="console-add-user"
              onClick={() => (setLockNew(false), setAdding(true))}
            >
              <UserPlus /> Add user
            </Button>
          </>
        ) : null}
      </div>

      {invited ? <InviteOutcome result={invited} onDone={() => setInvited(null)} /> : null}
      <OpenInvitations
        base={`/v1/platform/orgs/${encodeURIComponent(tenantId)}/invitations`}
        canManage={canManage}
        version={data}
      />
      {canManage && owner ? (
        <div className="flex flex-wrap items-end gap-2 rounded-md border border-[#D4A017]/40 bg-[#D4A017]/5 p-3">
          <Field
            label="Primary Super Admin"
            htmlFor="new-owner"
            hint={`Now ${owner.displayName}. They stay a Super Admin after the change.`}
          >
            <select
              id="new-owner"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              className="h-10 min-w-[220px] rounded-md border border-border bg-surface-sunken px-3 text-label text-text"
            >
              <option value="">Choose a new one</option>
              {candidates.map((a) => (
                <option key={a.userId} value={a.userId}>
                  {a.displayName} · {a.email}
                </option>
              ))}
            </select>
          </Field>
          <Button
            variant="secondary"
            disabled={!next}
            onClick={() => (setLockRole(true), setConfirmOwner(true))}
          >
            <Crown /> Change
          </Button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <span className="sr-only">Search users</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, email, title or team"
            className="pl-9"
          />
        </label>
        <select
          aria-label="Show"
          value={view}
          onChange={(e) => setView(e.target.value as DirectoryView)}
          className="h-10 rounded-md border border-border bg-surface-sunken px-3 text-label text-text"
        >
          {DIRECTORY_VIEWS.map((v) => (
            <option key={v} value={v}>
              {DIRECTORY_VIEW_LABELS[v]}
            </option>
          ))}
        </select>
      </div>

      <ul className="divide-y divide-border rounded-lg border border-border">
        {rows.map((a) => {
          const off = ['archived', 'deactivated', 'terminated'].includes(a.state);
          const tools: {
            kind: Tool;
            label: string;
            what: string;
            icon: React.ElementType;
          }[] = [
            ...(off || a.primary || a.role === 'guest'
              ? []
              : [
                  {
                    kind: 'role' as const,
                    label: 'Change role',
                    what: 'Super Admin, Admin with chosen powers and teams, or Member.',
                    icon: ShieldCheck,
                  },
                ]),
            {
              kind: 'rules',
              label: 'Permissions and role lock',
              what: 'Take single permissions away from this person, or fix their role.',
              icon: SlidersHorizontal,
            },
            {
              kind: 'edit',
              label: 'Edit details',
              what: 'Name, email, job title and department.',
              icon: UserPen,
            },
            ...(off
              ? []
              : [
                  {
                    kind: 'sessions' as const,
                    label: 'Where they are signed in',
                    what: 'See each device and sign it out on its own.',
                    icon: MonitorSmartphone,
                  },
                  {
                    kind: 'password' as const,
                    label: 'Require a new password',
                    what: 'Signs them out and asks for a new password. Nobody ever sees it.',
                    icon: KeyRound,
                  },
                  {
                    kind: 'twoStep' as const,
                    label: 'Reset 2-step verification',
                    what: 'For someone who lost their phone and recovery codes.',
                    icon: ShieldCheck,
                  },
                ]),
            // Everyone else's Delete is in the list of account actions.
            ...(a.primary
              ? [
                  {
                    kind: 'delete' as const,
                    label: 'Delete',
                    what: 'Choose who takes over as primary Super Admin; this account moves to Archived.',
                    icon: Trash2,
                  },
                ]
              : []),
          ];
          return (
            <li
              key={a.userId}
              data-testid={`account-${a.userId}`}
              className="flex flex-wrap items-center gap-2 px-3 py-2"
            >
              <span className="min-w-[180px] flex-1">
                <span className="block truncate text-label text-text">{a.displayName}</span>
                <span className="block truncate text-meta text-text-subtle">
                  {[a.email, a.title, a.lastSeenAt ? `seen ${when(a.lastSeenAt)}` : null]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <Badge tone={a.role === 'super_admin' ? 'accent' : 'neutral'}>
                {a.primary ? <Crown className="size-3" /> : null}{' '}
                {a.primary ? 'Primary Super Admin' : ORG_ROLE_INFO[a.role].label}
              </Badge>
              <AccountStateBadge account={a} />
              <ConsoleDecision account={a} />
              {canPreview && a.state === 'active' ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => open('preview', a)}
                  data-testid={`preview-${a.userId}`}
                >
                  <Eye /> Preview
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" onClick={() => open('activity', a)}>
                <Activity /> Activity
              </Button>
              {canManage ? (
                <AccountActions
                  account={a}
                  api={accountsApi}
                  canDelete={platformCan(me.role, 'orgs.delete')}
                  isOwner={a.primary}
                  console
                  onDone={done}
                  extra={tools.map((t) => ({ ...t, run: () => open(t.kind, a) }))}
                />
              ) : null}
            </li>
          );
        })}
        {!rows.length ? (
          <li className="px-3 py-3 text-meta text-text-subtle">Nobody matches.</li>
        ) : null}
      </ul>

      {adding ? (
        <AddUserDialog
          canAssign
          full
          groups={teams}
          onClose={() => setAdding(false)}
          onAdd={async ({ displayName, email, title, department, ...assign }) => {
            const r = await api.createAccount(tenantId, {
              displayName,
              email: String(email),
              title: String(title ?? ''),
              department: String(department ?? ''),
              assign: assign as never,
              lockRole: lockNew,
            });
            setInvited(r.invite);
            done(`${displayName} was added`);
          }}
        >
          <Lock on={lockNew} onChange={setLockNew} />
        </AddUserDialog>
      ) : null}
      {confirmOwner && next && owner ? (
        <ConfirmDialog
          title={`Make ${next.displayName} the primary Super Admin?`}
          what={`They get the organization’s highest role. ${owner.displayName} stays a Super Admin.`}
          action="Change primary Super Admin"
          danger={false}
          needsReason={false}
          onClose={() => setConfirmOwner(false)}
          onConfirm={async (reason) => {
            await api.transferOwner(tenantId, next.userId, reason, lockRole);
            setNewOwner('');
            done(`${next.displayName} is now the primary Super Admin`);
          }}
        >
          <Lock
            on={lockRole}
            onChange={setLockRole}
            label="The organization can’t hand this role on"
          />
        </ConfirmDialog>
      ) : null}
      {who && tool?.kind === 'delete' ? (
        <DeleteAccountDialog
          tenantId={tenantId}
          userId={who.userId}
          name={who.displayName}
          onClose={close}
          onDone={done}
        />
      ) : null}
      {who && tool?.kind === 'role' ? (
        <RoleDialog
          account={who}
          groups={teams}
          full
          canMakePrimary={false}
          onMakePrimary={async () => undefined}
          onClose={close}
          onSave={async (assign) => {
            await act(who.userId, { action: 'set_role', assign, lock: lockRole, reason: why });
            done(`${first} is now ${ORG_ROLE_INFO[assign.role].label}`);
          }}
        >
          <Lock on={lockRole} onChange={setLockRole} />
          <Why value={why} onChange={setWhy} />
        </RoleDialog>
      ) : null}
      {who && tool?.kind === 'activity' ? (
        <HistoryDialog
          person={who}
          load={(userId) => api.personActivity(tenantId, userId)}
          onClose={close}
        />
      ) : null}
      {who && tool?.kind === 'sessions' ? (
        <SessionsDialog tenantId={tenantId} who={who} onClose={close} onDone={done} />
      ) : null}
      {who && tool?.kind === 'rules' ? (
        <PersonRulesDialog
          who={who}
          onClose={close}
          onSave={async (body) => {
            await api.setPersonRules(tenantId, who.userId, body);
            done(`Saved for ${first}`);
          }}
        />
      ) : null}
      {who && tool?.kind === 'edit' ? (
        <EditPersonDialog
          who={who}
          onClose={close}
          onSave={async (body) => {
            await act(who.userId, { action: 'edit', ...body });
            done(`${body.displayName} is saved`);
          }}
        />
      ) : null}
      {who && tool?.kind === 'password' ? (
        <ConfirmDialog
          title={`Require a new password from ${first}?`}
          what="They are signed out of every device now and choose a new password the next time they sign in. Nobody, including you, ever sees it."
          action="Require a new password"
          needsReason={false}
          onClose={close}
          onConfirm={async () => {
            await api.forcePasswordReset(tenantId, who.userId);
            done(`${first} must choose a new password`);
          }}
        />
      ) : null}
      {who && tool?.kind === 'twoStep' ? (
        <ConfirmDialog
          title={`Reset 2-step verification for ${first}?`}
          what="Make sure it is really them first. They sign in with their password alone and set it up again."
          action="Reset 2-step verification"
          needsReason={false}
          onClose={close}
          onConfirm={async (reason) => {
            await act(who.userId, { action: 'reset_two_step', reason });
            done(`2-step verification is reset for ${first}`);
          }}
        />
      ) : null}
      {who && tool?.kind === 'preview' ? (
        <ConfirmDialog
          title={`See SampConnect as ${first} does?`}
          what="Opens a read-only window for 30 minutes, without their password and without signing them out. You see their menu, features, people and settings. Messages, files, calls and calendars stay private. It is recorded in both audit logs."
          action="Open the preview"
          danger={false}
          onClose={close}
          onConfirm={async (reason) => {
            // Opened now, while the click still counts, so the browser doesn't block it.
            const w = window.open('', '_blank');
            try {
              const p = await api.startPreview(tenantId, who.userId, reason);
              const url = `/preview#${p.code}`;
              if (w) w.location.href = url;
              else window.location.href = url;
            } catch (e) {
              w?.close();
              throw e;
            }
          }}
        />
      ) : null}
    </section>
  );
}

function Lock({
  on,
  onChange,
  label = 'Only SampConnect can change this role afterwards',
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label?: string;
}) {
  return (
    <label className="flex items-center gap-2 text-label font-normal text-text">
      <input
        type="checkbox"
        className="size-4"
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

function Why({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Reason (optional, kept in the audit log)" htmlFor="op-why">
      <Input id="op-why" maxLength={300} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

function SessionsDialog({
  tenantId,
  who,
  onClose,
  onDone,
}: {
  tenantId: string;
  who: ManagedAccount;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const api = usePlatformApi();
  const [rows, setRows] = React.useState<ConsoleSession[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api.personSessions(tenantId, who.userId).then(setRows, (e) => setError(errorText(e)));
  }, [api, tenantId, who.userId]);
  React.useEffect(load, [load]);
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent title={`Where ${who.displayName} is signed in`}>
        {error ? (
          <StateView
            state="error"
            description={error}
            action={
              <Button size="sm" variant="secondary" onClick={() => void load()}>
                Try again
              </Button>
            }
          />
        ) : null}
        {!rows && !error ? <StateView state="loading" title="Loading sessions" /> : null}
        {rows && !rows.length ? (
          <p className="text-meta text-text-subtle">They are not signed in anywhere.</p>
        ) : null}
        <ul className="divide-y divide-border">
          {rows?.map((s) => (
            <li key={s.sessionId} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-label text-text">
                  {s.device} · {s.platform}
                </span>
                <span className="block text-meta text-text-subtle">
                  Since {when(s.createdAt)} · seen {when(s.lastSeenAt)}
                </span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  void api.endSession(tenantId, s.sessionId).then(
                    () => (onDone(`Signed out of ${s.device}`), load()),
                    (e) => setError(errorText(e)),
                  )
                }
              >
                Sign out
              </Button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function PersonRulesDialog({
  who,
  onClose,
  onSave,
}: {
  who: ManagedAccount;
  onClose: () => void;
  onSave: (b: { denied: TenantPermission[]; lockRole: boolean; reason: string }) => Promise<void>;
}) {
  const [denied, setDenied] = React.useState<TenantPermission[]>(who.console.denied);
  const [lockRole, setLockRole] = React.useState(who.console.role);
  const [reason, setReason] = React.useState('');
  return (
    <FormDialog
      title={`What ${who.displayName} may do`}
      description="Ticked permissions are taken away, whatever their role gives them. It applies on their next click."
      wide
      onClose={onClose}
      onSave={() => onSave({ denied, lockRole, reason })}
    >
      <Lock on={lockRole} onChange={setLockRole} label="Only SampConnect can change their role" />
      <DeniedPicker value={denied} onChange={setDenied} />
      <Why value={reason} onChange={setReason} />
    </FormDialog>
  );
}

function EditPersonDialog({
  who,
  onClose,
  onSave,
}: {
  who: ManagedAccount;
  onClose: () => void;
  onSave: (b: {
    displayName: string;
    email: string;
    title: string | null;
    department: string | null;
    reason: string;
  }) => Promise<void>;
}) {
  const [v, setV] = React.useState({
    displayName: who.displayName,
    email: who.email,
    title: who.title ?? '',
    department: who.department ?? '',
  });
  const [reason, setReason] = React.useState('');
  const field = (k: keyof typeof v, label: string, type = 'text') => (
    <Field label={label} htmlFor={`ep-${k}`}>
      <Input
        id={`ep-${k}`}
        type={type}
        required={k === 'displayName' || k === 'email'}
        value={v[k]}
        onChange={(e) => setV({ ...v, [k]: e.target.value })}
      />
    </Field>
  );
  return (
    <FormDialog
      title={`Edit ${who.displayName}`}
      onClose={onClose}
      onSave={() =>
        onSave({ ...v, title: v.title || null, department: v.department || null, reason })
      }
    >
      {field('displayName', 'Name')}
      {field('email', 'Email', 'email')}
      {field('title', 'Job title')}
      {field('department', 'Department')}
      <Why value={reason} onChange={setReason} />
    </FormDialog>
  );
}

function FormDialog({
  title,
  description,
  wide,
  children,
  onClose,
  onSave,
}: {
  title: string;
  description?: string;
  wide?: boolean;
  children: React.ReactNode;
  onClose: () => void;
  onSave: () => Promise<void>;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={title}
        description={description}
        className={wide ? 'max-w-2xl' : undefined}
        bodyClassName="max-h-[70vh] overflow-y-auto"
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await onSave();
              onClose();
            } catch (err) {
              setError(errorText(err));
              setBusy(false);
            }
          }}
        >
          {children}
          {error ? (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
