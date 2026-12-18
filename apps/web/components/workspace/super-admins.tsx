'use client';
import * as React from 'react';
import {
  Check,
  Crown,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  ShieldPlus,
  Sparkles,
  Trash2,
  UserMinus,
  UsersRound,
} from 'lucide-react';
import {
  ADMIN_ACCESS_PRESETS,
  ADMIN_PERMISSION_GROUPS,
  GROUP_COLORS,
  TENANT_PERMISSION_INFO,
  limitText,
  type AdminAccessLevel,
  type MemberGroup,
  type SuperAdminRow,
  type SuperAdminsOverview,
  type TenantPermission,
  type UserSummary,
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
  PersonLink,
} from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTenantChange } from '@/lib/engine';
import { useWorkspaceAdminApi } from '@/lib/workspace-access';
import { avatarUrl } from './helpers';

const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

function useMembers() {
  const { getAccessToken } = useAuth();
  const [users, setUsers] = React.useState<UserSummary[] | null>(null);
  const load = React.useCallback(async () => {
    const u = await apiRequest<UserSummary[]>('GET', '/v1/users', {
      token: await getAccessToken(),
    }).catch(() => [] as UserSummary[]);
    setUsers(u);
  }, [getAccessToken]);
  React.useEffect(() => void load(), [load]);
  return { users, reload: load };
}

/** "3 of 5 super admins" with a bar, red when the limit is reached. */
export function LimitMeter({
  label,
  used,
  max,
  hint,
}: {
  label: string;
  used: number;
  max: number | null;
  hint?: string;
}) {
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const full = max !== null && used >= max;
  return (
    <div className="rounded-xl border border-border bg-surface p-4" data-testid={`limit-${label}`}>
      <p className="text-meta uppercase tracking-wide text-text-subtle">{label}</p>
      <p className="mt-1 font-display text-h3 text-text">{limitText(used, max)}</p>
      {max !== null ? (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-raised">
          <div
            className={cn('h-full rounded-full', full ? 'bg-danger' : 'bg-accent')}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}
      {hint ? <p className="mt-2 text-meta text-text-subtle">{hint}</p> : null}
    </div>
  );
}

/** Administration → Super admins: who helps run the workspace, and what each one may do. */
export function SuperAdminsTab() {
  const api = useWorkspaceAdminApi();
  const { toast } = useToast();
  const [data, setData] = React.useState<SuperAdminsOverview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<{
    user: UserSummary | SuperAdminRow;
    row: SuperAdminRow | null;
  } | null>(null);
  const [picking, setPicking] = React.useState(false);
  const [confirm, setConfirm] = React.useState<string | null>(null);
  const { users, reload } = useMembers();

  const load = React.useCallback(
    () =>
      api
        .superAdmins()
        .then((d) => (setData(d), setError(null)))
        .catch((e) => setError(errorText(e))),
    [api],
  );
  React.useEffect(() => void load(), [load]);
  useTenantChange('access', () => {
    void load();
    void reload();
  });

  const act = async (fn: () => Promise<SuperAdminsOverview>, done: string) => {
    setError(null);
    try {
      setData(await fn());
      toast({ title: done, tone: 'success' });
    } catch (e) {
      setError(errorText(e));
    }
  };

  if (!data && error) return <StateView state="permission-denied" description={error} />;
  if (!data) return <StateView state="loading" title="Loading super admins" />;
  const { limits, usage } = data;
  const canDelegate = data.myPermissions.includes('admins.delegate');

  return (
    <div className="grid gap-5" data-testid="super-admins-tab">
      <section className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-accent/15 via-surface to-surface p-5">
        <div className="flex flex-wrap items-start gap-4">
          <span className="grid size-12 place-items-center rounded-2xl bg-accent text-accent-fg shadow-md">
            <ShieldCheck className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-h3 text-text">Super admins</h2>
            <p className="mt-1 max-w-2xl text-label font-normal text-text-muted">
              Share the running of this workspace. Give someone <b>full access</b> (everything the
              primary super admin can do) or <b>custom access</b> (only the areas you choose).
              SampConnect sets how many super admins this workspace can have.
            </p>
          </div>
          {canDelegate ? (
            <Button
              onClick={() => setPicking(true)}
              disabled={!data.canPromote}
              title={data.blockedReason ?? undefined}
            >
              <ShieldPlus /> Add super admin
            </Button>
          ) : null}
        </div>
        {!data.canPromote && canDelegate && data.blockedReason ? (
          <p
            role="status"
            className="mt-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-label font-normal text-text"
            data-testid="limit-reached"
          >
            <KeyRound className="mt-0.5 size-4 shrink-0 text-warning" />
            {data.blockedReason}
          </p>
        ) : null}
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <LimitMeter
          label="Super admins"
          used={usage.superAdmins}
          max={limits.allowDelegation ? limits.maxSuperAdmins : 1}
          hint="Includes the primary super admin."
        />
        <LimitMeter
          label="Admins"
          used={usage.admins}
          max={limits.maxAdmins}
          hint="Moderation only."
        />
        <LimitMeter
          label="Members"
          used={usage.members}
          max={limits.maxMembers}
          hint="Guests not counted."
        />
      </div>

      {error ? (
        <p role="alert" className="text-label font-normal text-danger">
          {error}
        </p>
      ) : null}

      <ul className="grid gap-3" data-testid="super-admin-list">
        {data.admins.map((a) => (
          <li
            key={a.userId}
            className={cn(
              'flex flex-wrap items-center gap-4 rounded-2xl border bg-surface p-4 transition-shadow hover:shadow-md',
              a.primary ? 'border-accent/50' : 'border-border',
            )}
          >
            <Avatar name={a.displayName} src={avatarUrl(a.avatarUrl)} size="md" userId={a.userId} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-label text-text">
                <PersonLink userId={a.userId} name={a.displayName} />
                {a.primary ? (
                  <Badge tone="accent">
                    <Crown className="mr-1 inline size-3" />
                    Primary super admin
                  </Badge>
                ) : a.level === 'full' ? (
                  <Badge tone="success">Full access</Badge>
                ) : (
                  <Badge tone="accent2">Custom access</Badge>
                )}
                {a.status !== 'active' ? <Badge tone="warning">Deactivated</Badge> : null}
                {!a.primary && a.level === 'full' && data.limits.allowFullDelegation === false ? (
                  <Badge
                    tone="warning"
                    title="SampConnect switched full access off for this workspace"
                  >
                    Paused
                  </Badge>
                ) : null}
              </p>
              <p className="truncate text-meta text-text-subtle">
                {a.email}
                {a.grantedByName && a.grantedAt
                  ? ` · added by ${a.grantedByName} on ${when(a.grantedAt)}`
                  : ''}
              </p>
              {!a.primary && a.level === 'custom' ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ADMIN_PERMISSION_GROUPS.filter((g) =>
                    g.permissions.some((p) => a.permissions.includes(p)),
                  ).map((g) => (
                    <span
                      key={g.id}
                      className="rounded-full border border-border bg-surface-raised px-2 py-0.5 text-meta text-text-muted"
                    >
                      {g.label}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
            {a.editable ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditing({ user: a, row: a })}
                >
                  Change access
                </Button>
                {data.isPrimary && a.level === 'full' && a.status === 'active' ? (
                  <Button
                    size="sm"
                    variant={confirm === `primary:${a.userId}` ? 'danger' : 'ghost'}
                    onBlur={() => setConfirm(null)}
                    onClick={() =>
                      confirm === `primary:${a.userId}`
                        ? void act(
                            () => api.makePrimary(a.userId),
                            `${a.displayName} is now the primary super admin`,
                          )
                        : setConfirm(`primary:${a.userId}`)
                    }
                  >
                    <Crown />{' '}
                    {confirm === `primary:${a.userId}` ? 'Confirm hand-over' : 'Make primary'}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant={confirm === `rm:${a.userId}` ? 'danger' : 'ghost'}
                  onBlur={() => setConfirm(null)}
                  onClick={() =>
                    confirm === `rm:${a.userId}`
                      ? void act(
                          () => api.removeSuperAdmin(a.userId),
                          `${a.displayName} is a member again`,
                        )
                      : setConfirm(`rm:${a.userId}`)
                  }
                >
                  <UserMinus /> {confirm === `rm:${a.userId}` ? 'Confirm' : 'Remove'}
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      <PickMemberDialog
        open={picking}
        users={(users ?? []).filter(
          (u) =>
            u.status === 'active' &&
            u.role !== 'owner' &&
            u.role !== 'guest' &&
            !data.admins.some((a) => a.userId === u.userId),
        )}
        onClose={() => setPicking(false)}
        onPick={(u) => {
          setPicking(false);
          setEditing({ user: u, row: null });
        }}
      />
      {editing ? (
        <AdminAccessDialog
          user={editing.user}
          current={editing.row}
          mine={data.myPermissions}
          isPrimary={data.isPrimary}
          fullAllowed={data.limits.allowFullDelegation !== false}
          onClose={() => setEditing(null)}
          onSave={async (level, permissions) => {
            const who = editing.user;
            await act(
              () => api.setSuperAdmin(who.userId, { level, permissions }),
              editing.row
                ? `${who.displayName}’s access was changed`
                : `${who.displayName} is now a super admin`,
            );
            setEditing(null);
          }}
        />
      ) : null}
    </div>
  );
}

function PickMemberDialog({
  open,
  users,
  onClose,
  onPick,
}: {
  open: boolean;
  users: UserSummary[];
  onClose: () => void;
  onPick: (u: UserSummary) => void;
}) {
  const [q, setQ] = React.useState('');
  const shown = users.filter((u) =>
    `${u.displayName} ${u.email} ${u.title ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Choose a member"
        description="Pick who will help run this workspace. Next you choose what they can do."
      >
        <label className="relative block">
          <span className="sr-only">Search members</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name or email"
            className="pl-9"
            autoFocus
          />
        </label>
        <ul className="mt-3 max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {shown.map((u) => (
            <li key={u.userId}>
              <button
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-raised"
                onClick={() => onPick(u)}
              >
                <Avatar
                  name={u.displayName}
                  src={avatarUrl(u.avatarUrl)}
                  size="sm"
                  userId={u.userId}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">
                    <PersonLink userId={u.userId} name={u.displayName} />
                  </span>
                  <span className="block truncate text-meta text-text-subtle">{u.email}</span>
                </span>
                {u.role === 'admin' ? <Badge>Admin</Badge> : null}
              </button>
            </li>
          ))}
          {!shown.length ? (
            <li className="p-4 text-meta text-text-subtle">Nobody matches.</li>
          ) : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** Full or custom access, with clear toggles per area. You can only give what you have. */
export function AdminAccessDialog({
  user,
  current,
  mine,
  isPrimary,
  fullAllowed = true,
  onClose,
  onSave,
}: {
  user: { userId: string; displayName: string };
  current: SuperAdminRow | null;
  mine: TenantPermission[];
  isPrimary: boolean;
  /** SampConnect's console decides whether full access can be given at all. */
  fullAllowed?: boolean;
  onClose: () => void;
  onSave: (level: AdminAccessLevel, permissions: TenantPermission[]) => Promise<void>;
}) {
  const allMine = ADMIN_PERMISSION_GROUPS.every((g) =>
    g.permissions.every((p) => mine.includes(p)),
  );
  const canFull = fullAllowed && (isPrimary || allMine);
  const [level, setLevel] = React.useState<AdminAccessLevel>(
    current?.level ?? (canFull ? 'full' : 'custom'),
  );
  const [perms, setPerms] = React.useState<Set<TenantPermission>>(
    new Set(current?.level === 'custom' ? current.permissions : []),
  );
  const [busy, setBusy] = React.useState(false);
  const toggle = (p: TenantPermission, on: boolean) =>
    setPerms((s) => {
      const n = new Set(s);
      if (on) n.add(p);
      else n.delete(p);
      return n;
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={
          current ? `${user.displayName}’s admin access` : `Make ${user.displayName} a super admin`
        }
        description="They see only the admin areas you give them. The server checks every action."
        className="max-w-2xl"
        bodyClassName="flex max-h-[70vh] flex-col gap-4 overflow-y-auto"
      >
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Access level">
          {(
            [
              {
                id: 'full' as const,
                icon: Sparkles,
                title: 'Full access',
                body: fullAllowed
                  ? 'Everything the primary super admin can manage: members, other admins, integrations, settings and reports.'
                  : 'SampConnect allows only custom access in this workspace.',
                disabled: !canFull,
              },
              {
                id: 'custom' as const,
                icon: ShieldCheck,
                title: 'Custom access',
                body: 'Only the areas you tick below, for example just integrations or just members.',
                disabled: false,
              },
            ] as const
          ).map((o) => (
            <button
              key={o.id}
              role="radio"
              aria-checked={level === o.id}
              disabled={o.disabled}
              onClick={() => setLevel(o.id)}
              className={cn(
                'flex flex-col gap-1 rounded-xl border p-4 text-left transition',
                level === o.id
                  ? 'border-accent bg-accent-soft shadow-sm'
                  : 'border-border bg-surface hover:border-border-strong',
                o.disabled && 'cursor-not-allowed opacity-50',
              )}
            >
              <span className="flex items-center gap-2 text-label text-text">
                <o.icon className="size-4 text-accent" /> {o.title}
                {level === o.id ? <Check className="ml-auto size-4 text-accent" /> : null}
              </span>
              <span className="text-meta text-text-muted">{o.body}</span>
              {o.disabled ? (
                <span className="text-meta text-text-subtle">
                  Only someone with full access can give it.
                </span>
              ) : null}
            </button>
          ))}
        </div>

        {level === 'custom' ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-meta text-text-subtle">Quick picks:</span>
              {ADMIN_ACCESS_PRESETS.map((p) => {
                const ok = p.permissions.every((x) => mine.includes(x) || isPrimary);
                return (
                  <Button
                    key={p.id}
                    size="sm"
                    variant="outline"
                    disabled={!ok}
                    onClick={() => setPerms(new Set(p.permissions))}
                  >
                    {p.label}
                  </Button>
                );
              })}
            </div>
            <div className="grid gap-3" data-testid="admin-permission-groups">
              {ADMIN_PERMISSION_GROUPS.map((g) => {
                const all = g.permissions.every((p) => perms.has(p));
                const own = g.permissions.filter((p) => isPrimary || mine.includes(p));
                return (
                  <fieldset key={g.id} className="rounded-xl border border-border bg-surface p-3">
                    <legend className="sr-only">{g.label}</legend>
                    <label className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-[var(--sc-accent)]"
                        checked={all}
                        disabled={!own.length}
                        onChange={(e) => own.forEach((p) => toggle(p, e.target.checked))}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-label text-text">{g.label}</span>
                        <span className="block text-meta text-text-subtle">{g.description}</span>
                      </span>
                    </label>
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 pl-7">
                      {g.permissions.map((p) => {
                        const allowed = isPrimary || mine.includes(p);
                        return (
                          <label
                            key={p}
                            className={cn(
                              'flex items-center gap-2 text-meta text-text-muted',
                              !allowed && 'opacity-50',
                            )}
                            title={allowed ? undefined : 'You don’t have this power yourself'}
                          >
                            <input
                              type="checkbox"
                              className="size-3.5"
                              checked={perms.has(p)}
                              disabled={!allowed}
                              onChange={(e) => toggle(p, e.target.checked)}
                            />
                            {TENANT_PERMISSION_INFO[p].label}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
            </div>
          </>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            disabled={level === 'custom' && perms.size === 0}
            onClick={() => {
              setBusy(true);
              void onSave(level, [...perms]).finally(() => setBusy(false));
            }}
          >
            {current ? 'Save access' : 'Make super admin'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Administration → Groups & teams: give integrations to whole teams at once. */
export function GroupsTab() {
  const api = useWorkspaceAdminApi();
  const { toast } = useToast();
  const [groups, setGroups] = React.useState<MemberGroup[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [edit, setEdit] = React.useState<MemberGroup | 'new' | null>(null);
  const { users } = useMembers();
  const load = React.useCallback(
    () =>
      api
        .groups()
        .then(setGroups)
        .catch((e) => setError(errorText(e))),
    [api],
  );
  React.useEffect(() => void load(), [load]);
  useTenantChange('access', () => void load());
  if (!groups && error) return <StateView state="permission-denied" description={error} />;
  if (!groups) return <StateView state="loading" title="Loading groups" />;
  const byId = new Map((users ?? []).map((u) => [u.userId, u]));
  return (
    <div className="grid gap-4" data-testid="groups-tab">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-h3 text-text">Groups & teams</h2>
          <p className="text-label font-normal text-text-muted">
            Put people in groups (Sales, Support, Leadership…) to give an integration to a whole
            team at once. Changes apply immediately.
          </p>
        </div>
        <Button onClick={() => setEdit('new')}>
          <Plus /> New group
        </Button>
      </div>
      {error ? <p className="text-label text-danger">{error}</p> : null}
      {!groups.length ? (
        <StateView
          state="empty"
          title="No groups yet"
          description="Create one to assign integrations to a team."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <li key={g.id} className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-center gap-3">
                <span
                  className="grid size-10 place-items-center rounded-xl text-white"
                  style={{ background: g.color }}
                >
                  <UsersRound className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-label text-text">{g.name}</p>
                  <p className="text-meta text-text-subtle">
                    {g.memberIds.length} {g.memberIds.length === 1 ? 'person' : 'people'}
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setEdit(g)}>
                  Edit
                </Button>
              </div>
              {g.description ? (
                <p className="mt-2 text-meta text-text-muted">{g.description}</p>
              ) : null}
              <div className="mt-3 flex -space-x-2">
                {g.memberIds.slice(0, 8).map((id) => {
                  const u = byId.get(id);
                  return u ? (
                    <Avatar
                      key={id}
                      name={u.displayName}
                      src={avatarUrl(u.avatarUrl)}
                      size="sm"
                      userId={id}
                      className="ring-2 ring-surface"
                    />
                  ) : null;
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
      {edit ? (
        <GroupDialog
          group={edit === 'new' ? null : edit}
          users={(users ?? []).filter((u) => u.status === 'active')}
          onClose={() => setEdit(null)}
          onSave={async (body) => {
            try {
              if (edit === 'new') await api.createGroup(body);
              else await api.updateGroup(edit.id, body);
              toast({ title: 'Group saved', tone: 'success' });
              setEdit(null);
              await load();
            } catch (e) {
              setError(errorText(e));
            }
          }}
          onDelete={
            edit === 'new'
              ? undefined
              : async () => {
                  await api.deleteGroup(edit.id).catch((e) => setError(errorText(e)));
                  setEdit(null);
                  await load();
                }
          }
        />
      ) : null}
    </div>
  );
}

function GroupDialog({
  group,
  users,
  onClose,
  onSave,
  onDelete,
}: {
  group: MemberGroup | null;
  users: UserSummary[];
  onClose: () => void;
  onSave: (b: {
    name: string;
    description: string;
    color: string;
    memberIds: string[];
  }) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [name, setName] = React.useState(group?.name ?? '');
  const [description, setDescription] = React.useState(group?.description ?? '');
  const [color, setColor] = React.useState<string>(group?.color ?? GROUP_COLORS[0]);
  const [ids, setIds] = React.useState<Set<string>>(new Set(group?.memberIds ?? []));
  const [q, setQ] = React.useState('');
  const [confirm, setConfirm] = React.useState(false);
  const shown = users.filter((u) =>
    `${u.displayName} ${u.email}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={group ? `Edit ${group.name}` : 'New group'}
        bodyClassName="flex flex-col gap-3"
      >
        <Field label="Name" htmlFor="g-name">
          <Input
            id="g-name"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            placeholder="Sales team"
          />
        </Field>
        <Field label="Description" htmlFor="g-desc">
          <Input
            id="g-desc"
            value={description}
            maxLength={200}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <div className="flex items-center gap-2" role="radiogroup" aria-label="Colour">
          {GROUP_COLORS.map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={color === c}
              aria-label={c}
              onClick={() => setColor(c)}
              className={cn(
                'size-7 rounded-full ring-offset-2 ring-offset-surface',
                color === c && 'ring-2 ring-text',
              )}
              style={{ background: c }}
            />
          ))}
        </div>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search people to add"
          aria-label="Search people"
        />
        <ul className="max-h-60 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {shown.map((u) => (
            <li key={u.userId}>
              <label className="flex items-center gap-3 px-3 py-2 hover:bg-surface-raised">
                <input
                  type="checkbox"
                  checked={ids.has(u.userId)}
                  onChange={(e) =>
                    setIds((s) => {
                      const n = new Set(s);
                      if (e.target.checked) n.add(u.userId);
                      else n.delete(u.userId);
                      return n;
                    })
                  }
                />
                <Avatar
                  name={u.displayName}
                  src={avatarUrl(u.avatarUrl)}
                  size="sm"
                  userId={u.userId}
                />
                <span className="min-w-0 flex-1 truncate text-label text-text">
                  <PersonLink userId={u.userId} name={u.displayName} />
                </span>
              </label>
            </li>
          ))}
        </ul>
        <p className="text-meta text-text-subtle">{ids.size} selected</p>
        <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
          {onDelete ? (
            <Button
              variant={confirm ? 'danger' : 'ghost'}
              className="mr-auto"
              onClick={() => (confirm ? void onDelete() : setConfirm(true))}
            >
              <Trash2 /> {confirm ? 'Confirm delete' : 'Delete group'}
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!name.trim()}
            onClick={() =>
              void onSave({ name: name.trim(), description, color, memberIds: [...ids] })
            }
          >
            Save group
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
