'use client';
import * as React from 'react';
import { Plus, Trash2, UsersRound } from 'lucide-react';
import { GROUP_COLORS, type MemberGroup, type UserSummary } from '@sampledge/contracts';
import {
  Avatar,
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
            team at once, or to let an admin manage just that team. Changes apply immediately.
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
