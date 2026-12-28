'use client';
import * as React from 'react';
import {
  Crown,
  KeyRound,
  MessageSquareX,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import {
  ADMIN_ACCESS_PRESETS,
  ADMIN_PERMISSION_GROUPS,
  DIRECTORY_SORTS,
  DIRECTORY_SORT_LABELS,
  DIRECTORY_VIEWS,
  DIRECTORY_VIEW_LABELS,
  ORG_ROLES,
  ORG_ROLE_INFO,
  PEOPLE_PERMISSIONS,
  TENANT_PERMISSIONS,
  TENANT_PERMISSION_INFO,
  directoryRows,
  inDirectoryView,
  isOwnerOnlyPermission,
  type AuditEntry,
  type DirectorySort,
  type DirectoryView,
  type InvitationResult,
  type InvitedMember,
  type ManagedAccount,
  type ManagedAccounts,
  type MemberGroup,
  type OrgRole,
  type RoleAssignment,
  type RolePermissions,
  type TenantPermission,
  type UserCapacity,
} from '@sampledge/contracts';
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  cn,
  useToast,
} from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useEngine, useTenantChange } from '@/lib/engine';
import { useWorkspaceAccess, useWorkspaceAdminApi } from '@/lib/workspace-access';
import {
  AccountActions,
  AccountStateBadge,
  ConsoleDecision,
  type AccountsApi,
} from './account-actions';
import { InviteOutcome, OpenInvitations } from './invitations';
import { PersonChatsDialog } from './person-chats';
import { avatarUrl, relativeShort } from './helpers';
import { StatusTag } from '../safety/account-status';

const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const selectCls =
  'h-10 rounded-md border border-border bg-surface-sunken px-3 text-label text-text';

export interface UserDirectoryApi extends AccountsApi {
  people: () => Promise<ManagedAccounts>;
  invite: (body: unknown) => Promise<InvitedMember>;
  resetTwoStep: (id: string) => Promise<unknown>;
  resetPassword: (id: string, temporaryPassword: string) => Promise<unknown>;
  personChats: React.ComponentProps<typeof PersonChatsDialog>['api']['personChats'];
  deletePersonChats: React.ComponentProps<typeof PersonChatsDialog>['api']['deletePersonChats'];
}

/**
 * Administration → Users: everyone in the organization in one place (docs/hierarchy.md). Super
 * admins give any role here; an admin sees and changes only what they were given. The server
 * decides every action again.
 */
export function UserDirectory({ api }: { api: UserDirectoryApi }) {
  const adminApi = useWorkspaceAdminApi();
  const { session } = useAuth();
  const { directory } = useEngine();
  const { toast } = useToast();
  const [data, setData] = React.useState<ManagedAccounts | null>(null);
  const [groups, setGroups] = React.useState<MemberGroup[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [view, setView] = React.useState<DirectoryView>('all');
  const [sort, setSort] = React.useState<DirectorySort>('name');
  const [q, setQ] = React.useState('');
  const [adding, setAdding] = React.useState(false);
  const [rules, setRules] = React.useState(false);
  const [invited, setInvited] = React.useState<InvitationResult | null>(null);
  const [roleFor, setRoleFor] = React.useState<ManagedAccount | null>(null);
  const [historyOf, setHistoryOf] = React.useState<ManagedAccount | null>(null);
  const [pwFor, setPwFor] = React.useState<ManagedAccount | null>(null);
  const [chatsFor, setChatsFor] = React.useState<ManagedAccount | null>(null);
  const me = session?.user.userId;
  const isPrimary = session?.user.role === 'owner';

  const load = React.useCallback(async () => {
    try {
      const d = await api.people();
      setData(d);
      setError(null);
      if (d.can.assignRoles) setGroups(await adminApi.groups().catch(() => []));
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, adminApi]);
  React.useEffect(() => void load(), [load]);
  useTenantChange('access', () => void load());

  const done = (title: string) => {
    toast({ title, tone: 'success' });
    void load();
  };
  const act = async (fn: () => Promise<unknown>, title: string) => {
    setError(null);
    try {
      await fn();
      done(title);
    } catch (e) {
      setError(errorText(e));
    }
  };

  if (!data)
    return error ? (
      <StateView state="permission-denied" description={error} />
    ) : (
      <StateView state="loading" title="Loading users" />
    );
  const rows = directoryRows(data.accounts, view, q, sort);
  const { can, capacity } = data;
  const full = capacity.available === 0;

  return (
    <div className="grid gap-4" data-testid="user-directory">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-h3 text-text">Users</h2>
          <CapacityLine c={capacity} />
        </div>
        {can.deleteForGood ? (
          <Button size="sm" variant="secondary" onClick={() => setRules(true)}>
            <SlidersHorizontal /> What each role can do
          </Button>
        ) : null}
        {can.add ? (
          <Button
            size="sm"
            onClick={() => setAdding(true)}
            disabled={full}
            title={full ? 'Every user place is in use' : undefined}
          >
            <UserPlus /> Add user
          </Button>
        ) : null}
      </div>
      {full && can.add ? (
        <p
          role="status"
          className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-meta text-text"
          data-testid="capacity-full"
        >
          All {capacity.max} user places are in use. Deactivate or delete someone to free one, or
          ask SampConnect for more.
        </p>
      ) : null}

      <div
        className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none scroll-fade-x"
        role="tablist"
        aria-label="Show"
      >
        {DIRECTORY_VIEWS.map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            data-testid={`view-${v}`}
            className={cn(
              'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta transition-colors',
              view === v
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border text-text-muted hover:text-text',
            )}
          >
            {DIRECTORY_VIEW_LABELS[v]}
            <span className="tabular-nums opacity-80">
              {data.accounts.filter((a) => inDirectoryView(a, v)).length}
            </span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, email, job title, department or team"
            aria-label="Search users"
            className="pl-9"
          />
        </div>
        <select
          aria-label="Sort by"
          value={sort}
          onChange={(e) => setSort(e.target.value as DirectorySort)}
          className={selectCls}
        >
          {DIRECTORY_SORTS.map((s) => (
            <option key={s} value={s}>
              {DIRECTORY_SORT_LABELS[s]}
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <p role="alert" className="text-label font-normal text-danger">
          {error}
        </p>
      ) : null}

      {invited ? <InviteOutcome result={invited} onDone={() => setInvited(null)} /> : null}
      <OpenInvitations base="/v1/admin/invitations" canManage={can.add} version={data} />

      {!rows.length ? (
        <StateView
          state="empty"
          title={q ? 'Nobody matches' : 'Nobody here'}
          description={
            q
              ? 'Try another name, email or team.'
              : `No one is under ${DIRECTORY_VIEW_LABELS[view]}.`
          }
        />
      ) : (
        <ul
          className="divide-y divide-border rounded-xl border border-border bg-surface"
          data-testid="members-list"
        >
          {rows.map((a) => {
            const off = ['archived', 'deactivated', 'terminated'].includes(a.state);
            const teams = a.manages?.map((id) => groups.find((g) => g.id === id)?.name ?? 'a team');
            const detail = [
              a.title,
              a.department,
              a.groups.map((g) => g.name).join(', '),
              a.state === 'archived' && a.archived
                ? `archived ${when(a.archived.at)}${a.archived.byName ? ` by ${a.archived.byName}` : ''}`
                : a.lastSeenAt
                  ? `seen ${relativeShort(a.lastSeenAt)}`
                  : null,
            ].filter(Boolean);
            return (
              <li
                key={a.userId}
                data-testid={`user-${a.userId}`}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <Avatar
                  name={a.displayName}
                  src={avatarUrl(directory.get(a.userId)?.avatarUrl)}
                  size="sm"
                  userId={a.userId}
                />
                <span className={cn('min-w-[180px] flex-1', off && 'opacity-70')}>
                  <span className="block truncate text-label text-text">
                    {a.displayName}{' '}
                    {a.userId === me ? <span className="text-text-subtle">(you)</span> : null}
                  </span>
                  <span className="block truncate text-meta text-text-subtle">{a.email}</span>
                  {detail.length ? (
                    <span className="block truncate text-meta text-text-subtle">
                      {detail.join(' · ')}
                    </span>
                  ) : null}
                </span>
                <StatusTag userId={a.userId} />
                {a.state !== 'active' ? <AccountStateBadge account={a} /> : null}
                <ConsoleDecision account={a} />
                <Badge
                  tone={
                    a.role === 'super_admin' ? 'accent' : a.role === 'admin' ? 'success' : 'neutral'
                  }
                  title={
                    a.role === 'admin'
                      ? `${powerText(a.powers)}${teams ? ` for ${teams.join(', ')}` : ''}`
                      : ORG_ROLE_INFO[a.role].hint
                  }
                >
                  {a.primary ? <Crown className="mr-1 inline size-3" /> : null}
                  {a.primary ? 'Primary Super Admin' : ORG_ROLE_INFO[a.role].label}
                </Badge>
                {can.assignRoles && a.manageable && !off && !a.console.role ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setRoleFor(a)}
                    data-testid={`role-${a.userId}`}
                  >
                    <ShieldCheck /> Role
                  </Button>
                ) : null}
                {a.manageable || a.userId === me ? (
                  <Button size="sm" variant="ghost" onClick={() => setHistoryOf(a)}>
                    Activity
                  </Button>
                ) : null}
                {a.userId !== me ? (
                  <AccountActions
                    account={a}
                    api={api}
                    canDelete={can.deleteForGood}
                    isOwner={a.primary}
                    onDone={done}
                    extra={
                      off
                        ? []
                        : [
                            {
                              label: 'Reset password',
                              what: 'Signs them out and gives them a temporary password to change at next sign-in.',
                              icon: KeyRound,
                              run: () => setPwFor(a),
                            },
                            {
                              label: 'Reset 2-step verification',
                              what: 'For someone who lost their authenticator app and recovery codes.',
                              icon: ShieldCheck,
                              run: () =>
                                void act(
                                  () => api.resetTwoStep(a.userId),
                                  `Two-step verification reset for ${a.displayName}`,
                                ),
                            },
                            // Delete chats keeps the account (docs/account-management.md).
                            ...(can.deleteForGood
                              ? [
                                  {
                                    label: 'Delete chats',
                                    what: 'Deletes their one-to-one chats for both people. The account stays as it is. Restorable for 30 days.',
                                    icon: MessageSquareX,
                                    run: () => setChatsFor(a),
                                  },
                                ]
                              : []),
                          ]
                    }
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {adding ? (
        <AddUserDialog
          canAssign={can.assignRoles}
          groups={groups}
          onClose={() => setAdding(false)}
          onAdd={async (body) => {
            const r = await api.invite(body);
            setInvited(r.invite);
            done(`${body.displayName} was added`);
          }}
        />
      ) : null}
      {roleFor ? (
        <RoleDialog
          account={roleFor}
          groups={groups}
          canMakePrimary={isPrimary && roleFor.role === 'super_admin' && !roleFor.primary}
          onMakePrimary={async () => {
            await adminApi.makePrimary(roleFor.userId);
            done(`${roleFor.displayName} is now the primary Super Admin`);
          }}
          onClose={() => setRoleFor(null)}
          onSave={async (assign) => {
            await api.act(roleFor.userId, { action: 'set_role', assign });
            done(
              `${roleFor.displayName} is now ${assign.role === 'member' ? 'a' : 'an'} ${ORG_ROLE_INFO[assign.role].label.toLowerCase()}`.replace(
                'an super',
                'a super',
              ),
            );
          }}
        />
      ) : null}
      {historyOf ? (
        <HistoryDialog
          person={historyOf}
          load={adminApi.personActivity}
          onClose={() => setHistoryOf(null)}
        />
      ) : null}
      {rules ? <RoleRulesDialog onClose={() => setRules(false)} /> : null}
      <PersonChatsDialog
        person={chatsFor}
        api={api}
        onOpenChange={(o) => !o && setChatsFor(null)}
        onDone={(m) => toast({ title: m, tone: 'success' })}
      />
      <Dialog open={!!pwFor} onOpenChange={(o) => !o && setPwFor(null)}>
        <DialogContent
          title={`Reset ${pwFor?.displayName ?? ''}’s password`}
          description="Give them this temporary password. They are signed out everywhere now and choose their own password at their next sign-in."
        >
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const pw = String(new FormData(e.currentTarget).get('temp') ?? '');
              const who = pwFor!;
              void act(
                () => api.resetPassword(who.userId, pw),
                `${who.displayName} must choose a new password at their next sign-in`,
              ).then(() => setPwFor(null));
            }}
          >
            <Field label="Temporary password" htmlFor="temp-pw" hint="At least 12 characters.">
              <Input
                id="temp-pw"
                name="temp"
                type="text"
                minLength={12}
                required
                autoComplete="off"
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setPwFor(null)}>
                Cancel
              </Button>
              <Button type="submit">Reset password</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function powerText(powers: readonly TenantPermission[]) {
  const areas = ADMIN_PERMISSION_GROUPS.filter((g) =>
    g.permissions.some((p) => powers.includes(p)),
  ).map((g) => g.label);
  return areas.length ? areas.join(', ') : 'Day-to-day moderation only';
}

/** "12 of 20 user places in use · 2 invited · 1 inactive · 3 archived", with a bar. */
function CapacityLine({ c }: { c: UserCapacity }) {
  const extra = [
    c.invited ? `${c.invited} invited` : null,
    c.inactive ? `${c.inactive} inactive` : null,
    c.archived ? `${c.archived} archived` : null,
  ].filter(Boolean);
  return (
    <div data-testid="user-capacity">
      <p className="text-label font-normal text-text-muted">
        {c.max === null
          ? `${c.used} ${c.used === 1 ? 'user' : 'users'}`
          : `${c.used} of ${c.max} user places in use`}
        {extra.length ? ` · ${extra.join(' · ')}` : ''}
      </p>
      {c.max !== null ? (
        <div className="mt-1.5 h-1.5 max-w-sm overflow-hidden rounded-full bg-surface-raised">
          <div
            className={cn('h-full rounded-full', c.available === 0 ? 'bg-danger' : 'bg-accent')}
            style={{ width: `${Math.min(100, Math.round((c.used / c.max) * 100))}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

/** Role, an admin's powers and their teams. You can only give what you have yourself. */
function RoleFields({
  value,
  onChange,
  groups,
  full,
}: {
  value: Required<RoleAssignment>;
  onChange: (v: Required<RoleAssignment>) => void;
  groups: Pick<MemberGroup, 'id' | 'name'>[];
  full?: boolean;
}) {
  const access = useWorkspaceAccess();
  const isFull = full || access?.orgRole === 'super_admin';
  const mine = (p: TenantPermission) => isFull || !!access?.permissions.includes(p);
  const perms = value.permissions;
  const set = (list: TenantPermission[]) =>
    onChange({
      ...value,
      permissions: list,
      // Creating admins is for everyone or not at all, never for some teams.
      groupIds: list.includes('admins.delegate') ? null : value.groupIds,
    });
  const toggle = (ps: TenantPermission[], on: boolean) =>
    set(on ? [...new Set([...perms, ...ps])] : perms.filter((p) => !ps.includes(p)));
  const overPeople = perms.some((p) => PEOPLE_PERMISSIONS.includes(p));
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Role">
        {ORG_ROLES.map((r) => {
          const locked = r === 'super_admin' && !isFull;
          return (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={value.role === r}
              disabled={locked}
              title={locked ? 'Only a Super Admin can make a Super Admin' : undefined}
              onClick={() => onChange({ ...value, role: r })}
              data-testid={`pick-${r}`}
              className={cn(
                'flex flex-col gap-1 rounded-xl border p-3 text-left transition',
                value.role === r
                  ? 'border-accent bg-accent-soft shadow-sm'
                  : 'border-border bg-surface hover:border-border-strong',
                locked && 'cursor-not-allowed opacity-50',
              )}
            >
              <span className="text-label text-text">{ORG_ROLE_INFO[r].label}</span>
              <span className="text-meta text-text-muted">{ORG_ROLE_INFO[r].hint}</span>
            </button>
          );
        })}
      </div>
      {value.role === 'admin' ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-meta text-text-subtle">Quick picks:</span>
            {ADMIN_ACCESS_PRESETS.map((p) => (
              <Button
                key={p.id}
                type="button"
                size="sm"
                variant="outline"
                disabled={!p.permissions.every(mine)}
                onClick={() => set([...p.permissions])}
              >
                {p.label}
              </Button>
            ))}
          </div>
          <div className="grid gap-2" data-testid="admin-permission-groups">
            {ADMIN_PERMISSION_GROUPS.map((g) => {
              const own = g.permissions.filter(mine);
              return (
                <fieldset key={g.id} className="rounded-xl border border-border bg-surface p-3">
                  <legend className="sr-only">{g.label}</legend>
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 accent-[var(--sc-accent)]"
                      checked={g.permissions.every((p) => perms.includes(p))}
                      disabled={!own.length}
                      onChange={(e) => toggle(own, e.target.checked)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-label text-text">{g.label}</span>
                      <span className="block text-meta text-text-subtle">{g.description}</span>
                    </span>
                  </label>
                  {g.permissions.length > 1 ? (
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 pl-7">
                      {g.permissions.map((p) => (
                        <label
                          key={p}
                          className={cn(
                            'flex items-center gap-2 text-meta text-text-muted',
                            !mine(p) && 'opacity-50',
                          )}
                          title={mine(p) ? undefined : 'You don’t have this power yourself'}
                        >
                          <input
                            type="checkbox"
                            className="size-3.5"
                            checked={perms.includes(p)}
                            disabled={!mine(p)}
                            onChange={(e) => toggle([p], e.target.checked)}
                          />
                          {TENANT_PERMISSION_INFO[p].label}
                        </label>
                      ))}
                    </div>
                  ) : null}
                </fieldset>
              );
            })}
          </div>
          {overPeople && !perms.includes('admins.delegate') ? (
            <fieldset className="rounded-xl border border-border bg-surface p-3">
              <legend className="sr-only">Who they manage</legend>
              <p className="text-label text-text">Who they manage</p>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-meta text-text">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="scope"
                    checked={value.groupIds === null}
                    onChange={() => onChange({ ...value, groupIds: null })}
                  />
                  Everyone
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="scope"
                    checked={value.groupIds !== null}
                    disabled={!groups.length}
                    onChange={() => onChange({ ...value, groupIds: [] })}
                  />
                  Only people in chosen teams
                  {!groups.length ? ' (make a team under Groups & teams first)' : ''}
                </label>
              </div>
              {value.groupIds !== null ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {groups.map((g) => {
                    const on = value.groupIds!.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          onChange({
                            ...value,
                            groupIds: on
                              ? value.groupIds!.filter((x) => x !== g.id)
                              : [...value.groupIds!, g.id],
                          })
                        }
                        className={cn(
                          'h-8 rounded-full border px-3 text-meta',
                          on
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-border text-text-muted',
                        )}
                      >
                        {g.name}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </fieldset>
          ) : null}
          {!perms.length ? (
            <p className="text-meta text-text-subtle">
              With nothing ticked, this admin only does day-to-day moderation of channels and
              messages.
            </p>
          ) : null}
        </>
      ) : null}
    </>
  );
}

const blank: Required<RoleAssignment> = { role: 'member', permissions: [], groupIds: null };
const incomplete = (v: Required<RoleAssignment>) => v.role === 'admin' && v.groupIds?.length === 0;
/** Only an admin carries powers. */
const clean = (v: Required<RoleAssignment>): Required<RoleAssignment> =>
  v.role === 'admin' ? v : { ...blank, role: v.role };

export function RoleDialog({
  account,
  groups,
  full,
  canMakePrimary,
  onMakePrimary,
  onClose,
  onSave,
  children,
}: {
  account: ManagedAccount;
  groups: Pick<MemberGroup, 'id' | 'name'>[];
  /** The console: every role and power, whatever the person asking has in the organization. */
  full?: boolean;
  canMakePrimary: boolean;
  onMakePrimary: () => Promise<void>;
  onClose: () => void;
  onSave: (v: Required<RoleAssignment>) => Promise<void>;
  children?: React.ReactNode;
}) {
  const [v, setV] = React.useState<Required<RoleAssignment>>({
    role: account.role === 'guest' ? 'member' : (account.role as OrgRole),
    permissions: [...account.powers],
    groupIds: account.manages ? [...account.manages] : null,
  });
  const [confirm, setConfirm] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`${account.displayName}’s role`}
        description="It applies on all their devices straight away."
        className="max-w-2xl"
        bodyClassName="flex max-h-[70vh] flex-col gap-4 overflow-y-auto"
      >
        <RoleFields value={v} onChange={setV} groups={groups} full={full} />
        {children}
        {error ? (
          <p role="alert" className="text-meta text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          {canMakePrimary ? (
            <Button
              variant={confirm ? 'danger' : 'ghost'}
              className="mr-auto"
              disabled={busy}
              onClick={() => (confirm ? void run(onMakePrimary) : setConfirm(true))}
            >
              <Crown /> {confirm ? 'Confirm: they become primary' : 'Make primary'}
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            disabled={incomplete(v)}
            onClick={() => void run(() => onSave(clean(v)))}
          >
            Save role
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AddUserDialog({
  canAssign,
  groups,
  full,
  children,
  onClose,
  onAdd,
}: {
  canAssign: boolean;
  groups: Pick<MemberGroup, 'id' | 'name'>[];
  full?: boolean;
  children?: React.ReactNode;
  onClose: () => void;
  onAdd: (body: { displayName: string; [k: string]: unknown }) => Promise<void>;
}) {
  const [v, setV] = React.useState(blank);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Add user"
        description="They get an email to activate the account and choose their own password. Everyone takes one user place."
        className="max-w-2xl"
        bodyClassName="max-h-[70vh] overflow-y-auto"
      >
        <form
          className="flex flex-col gap-4"
          data-testid="add-user"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true);
            setError(null);
            onAdd({
              displayName: String(f.get('displayName')),
              email: String(f.get('email')),
              title: String(f.get('title') ?? ''),
              department: String(f.get('department') ?? ''),
              ...clean(v),
            }).then(onClose, (err) => {
              setError(errorText(err));
              setBusy(false);
            });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name" htmlFor="au-name">
              <Input id="au-name" name="displayName" required maxLength={120} />
            </Field>
            <Field label="Work email" htmlFor="au-email">
              <Input id="au-email" name="email" type="email" required />
            </Field>
            <Field label="Job title (optional)" htmlFor="au-title">
              <Input id="au-title" name="title" maxLength={120} />
            </Field>
            <Field label="Department (optional)" htmlFor="au-dept">
              <Input id="au-dept" name="department" maxLength={120} />
            </Field>
          </div>
          {canAssign ? (
            <RoleFields value={v} onChange={setV} groups={groups} full={full} />
          ) : (
            <p className="text-meta text-text-subtle">
              They join as a member. A Super Admin can give them another role later.
            </p>
          )}
          {children}
          {error ? (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={incomplete(v)}>
              Add {ORG_ROLE_INFO[v.role].label.toLowerCase()}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface FieldChange {
  label?: string;
  before?: unknown;
  after?: unknown;
}
const shown = (x: unknown) => (x === null || x === undefined || x === '' ? 'nothing' : String(x));

export function HistoryDialog({
  person,
  load,
  onClose,
}: {
  person: ManagedAccount;
  load: (userId: string) => Promise<{ items: AuditEntry[] }>;
  onClose: () => void;
}) {
  const [items, setItems] = React.useState<AuditEntry[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    load(person.userId).then(
      (r) => setItems(r.items),
      (e) => setError(errorText(e)),
    );
  }, [load, person.userId]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`${person.displayName}’s activity`}
        description="What they did and what was changed on their account, newest first."
        className="max-w-2xl"
        bodyClassName="max-h-[70vh] overflow-y-auto"
      >
        {error ? (
          <StateView state="error" description={error} />
        ) : !items ? (
          <StateView state="loading" title="Loading activity" />
        ) : !items.length ? (
          <StateView state="empty" title="Nothing yet" description="No recorded activity." />
        ) : (
          <ol className="divide-y divide-border" data-testid="person-activity">
            {items.map((e) => (
              <li key={e.id} className="py-2.5">
                <p className="flex flex-wrap justify-between gap-x-3 text-label text-text">
                  <span>{e.label}</span>
                  <span className="text-meta tabular-nums text-text-subtle">{when(e.at)}</span>
                </p>
                <p className="text-meta text-text-subtle">
                  {e.actor?.name ?? 'SampConnect'}
                  {e.target?.name && e.target.id !== person.userId ? ` · ${e.target.name}` : ''}
                </p>
                {(Array.isArray(e.metadata.fields) ? (e.metadata.fields as FieldChange[]) : []).map(
                  (f, i) => (
                    <p key={i} className="text-meta text-text-muted">
                      {f.label}: {shown(f.before)} → {shown(f.after)}
                    </p>
                  ),
                )}
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

const RULES = TENANT_PERMISSIONS.filter((p) => !isOwnerOnlyPermission(p));
const RULE_GROUPS = [...new Set(RULES.map((p) => TENANT_PERMISSION_INFO[p].group))];

/** What admins and members may do day to day, chosen by the organization itself. */
function RoleRulesDialog({ onClose }: { onClose: () => void }) {
  const api = useWorkspaceAdminApi();
  const { toast } = useToast();
  const [saved, setSaved] = React.useState<RolePermissions | null>(null);
  const [draft, setDraft] = React.useState<Pick<RolePermissions, 'admin' | 'member'> | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const show = React.useCallback((r: RolePermissions) => {
    setSaved(r);
    setDraft({ admin: r.admin, member: r.member });
  }, []);
  React.useEffect(() => {
    api.rolePermissions().then(show, (e) => setError(errorText(e)));
  }, [api, show]);
  const save = async (rules: Pick<RolePermissions, 'admin' | 'member'> | null) => {
    setBusy(true);
    setError(null);
    try {
      show(await api.setRolePermissions(rules));
      toast({ title: 'Saved. It applies to everyone now', tone: 'success' });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="What each role can do"
        description="Day-to-day rules for this organization. Super Admins can always do everything. Powers like managing users are given to each admin under Role."
        className="max-w-2xl"
        bodyClassName="flex max-h-[70vh] flex-col gap-3 overflow-y-auto"
      >
        {!draft || !saved ? (
          error ? (
            <StateView state="error" description={error} />
          ) : (
            <StateView state="loading" title="Loading rules" />
          )
        ) : (
          <>
            <table className="w-full text-left text-meta" data-testid="role-rules">
              <thead className="text-text-subtle">
                <tr>
                  <th className="py-2 font-medium">People may</th>
                  {(['admin', 'member'] as const).map((r) => (
                    <th key={r} className="w-20 py-2 text-center font-medium">
                      {ORG_ROLE_INFO[r].label}
                    </th>
                  ))}
                </tr>
              </thead>
              {RULE_GROUPS.map((g) => (
                <tbody key={g} className="border-t border-border">
                  <tr>
                    <th colSpan={3} className="pb-1 pt-3 text-meta font-semibold text-text-subtle">
                      {g}
                    </th>
                  </tr>
                  {RULES.filter((p) => TENANT_PERMISSION_INFO[p].group === g).map((p) => (
                    <tr key={p}>
                      <td className="py-1.5 text-text">{TENANT_PERMISSION_INFO[p].label}</td>
                      {(['admin', 'member'] as const).map((r) => (
                        <td key={r} className="py-1.5 text-center">
                          <input
                            type="checkbox"
                            className="size-4 accent-[var(--sc-color-accent)]"
                            aria-label={`${ORG_ROLE_INFO[r].label}: ${TENANT_PERMISSION_INFO[p].label}`}
                            checked={draft[r].includes(p)}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                [r]: e.target.checked
                                  ? [...draft[r], p]
                                  : draft[r].filter((x) => x !== p),
                              })
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
            {error ? (
              <p role="alert" className="text-meta text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
              {saved.customized ? (
                <Button
                  variant="ghost"
                  className="mr-auto"
                  disabled={busy}
                  onClick={() => void save(null)}
                >
                  Back to standard
                </Button>
              ) : null}
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
              <Button loading={busy} onClick={() => void save(draft)}>
                Save
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
