'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  Copy,
  Crown,
  FileText,
  Link2,
  LogOut,
  MessageCircle,
  Pencil,
  RefreshCw,
  Search,
  Shield,
  ShieldOff,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import {
  findLinks,
  groupAllows,
  isGroupAdmin,
  type Conversation,
  type GroupSettings,
} from '@sampledge/contracts';
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  Input,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { groupsApi, inviteUrl } from '@/lib/groups';
import { useAttachmentUrl, formatBytes } from '@/lib/uploads';
import { ApiFailure } from '@/lib/api';
import { SharedFilesPanel } from '../shared-files';
import { avatarOf, conversationTitle, nameOf, relativeShort } from '../helpers';
import { ProfileButton } from '../../profile/profile-viewer';
import { GroupIconPicker, GroupIconView } from './group-icon';
import { useOnScreenEvent } from '@/lib/account-events';
import { useDeleteControlsApi } from '@/lib/delete-controls';
import { DeleteConfirm } from '../delete-confirm';
import type { DeleteForEveryonePreview } from '@sampledge/contracts';

type Tab = 'members' | 'media' | 'files' | 'links' | 'settings';

const errText = (e: unknown) =>
  e instanceof ApiFailure
    ? e.status === 0
      ? 'You’re offline. This needs a connection.'
      : e.error.message
    : 'Something went wrong';

/** Open the Group info window for a conversation from anywhere (header, details, menus). */
export function openGroupInfo(conversationId: string, tab?: Tab) {
  window.dispatchEvent(new CustomEvent('sc:group-info', { detail: { conversationId, tab } }));
}

/**
 * Group info, WhatsApp/Messenger style: icon, name and description everyone sees, the members
 * with their admin badges, media/files/links shared in the chat, and (for admins) who may edit
 * info, add people and send messages, plus the invite link. Mounted once by the workspace.
 */
export function GroupInfoHost({
  conversations,
  me,
  directory,
  onOpenChat,
  onLeft,
}: {
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpenChat: (userId: string) => void;
  onLeft: (conversationId: string) => void;
}) {
  const [open, setOpen] = React.useState<{ id: string; tab?: Tab } | null>(null);
  useOnScreenEvent<{ conversationId: string; tab?: Tab }>('sc:group-info', (d) =>
    setOpen({ id: d.conversationId, tab: d.tab }),
  );
  const c = open ? conversations.find((x) => x.conversationId === open.id) : undefined;
  return (
    <Dialog open={!!c} onOpenChange={(o) => !o && setOpen(null)}>
      {c ? (
        <GroupInfo
          key={c.conversationId}
          conversation={c}
          me={me}
          directory={directory}
          initialTab={open?.tab}
          onOpenChat={(u) => {
            setOpen(null);
            onOpenChat(u);
          }}
          onLeft={() => {
            setOpen(null);
            onLeft(c.conversationId);
          }}
        />
      ) : null}
    </Dialog>
  );
}

function GroupInfo({
  conversation: c,
  me,
  directory,
  initialTab,
  onOpenChat,
  onLeft,
}: {
  conversation: Conversation;
  me: string;
  directory: Map<string, DirectoryEntry>;
  initialTab?: Tab;
  onOpenChat: (userId: string) => void;
  onLeft: () => void;
}) {
  const { getAccessToken, session } = useAuth();
  const { db } = useEngine();
  const deletes = useDeleteControlsApi();
  const [deletePreview, setDeletePreview] = React.useState<DeleteForEveryonePreview | null>(null);
  // The server decides (docs/delete-controls.md); this only hides a button that would be refused.
  const tenantAdmin = session?.user.role === 'owner' || session?.user.role === 'admin';
  const canDeleteForEveryone =
    !c.gameId &&
    (c.myRole === 'owner' || (tenantAdmin && (!!c.myRole || c.kind === 'channel_public')));
  const { toast } = useToast();
  const isGroup = c.kind === 'group';
  const admins = new Set(c.adminIds ?? []);
  const iAmAdmin = isGroupAdmin(c.myRole);
  const archived = !!c.archivedAt;
  const canEdit =
    !archived && (isGroup ? groupAllows(c.groupSettings, c.myRole, 'editInfo') : iAmAdmin);
  const canAdd =
    !archived && (isGroup ? groupAllows(c.groupSettings, c.myRole, 'addMembers') : iAmAdmin);
  const [tab, setTab] = React.useState<Tab>(initialTab ?? 'members');
  const [editing, setEditing] = React.useState<'name' | 'topic' | null>(null);
  const [draft, setDraft] = React.useState('');
  const [iconOpen, setIconOpen] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const title = conversationTitle(c, me, directory);
  const owner = c.ownerId ?? null;

  const run = async (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try {
      const r = await fn();
      if (r && typeof r === 'object' && 'conversationId' in r)
        await db.conversations.put(r as Conversation);
      if (done) toast({ title: done, tone: 'success' });
      return true;
    } catch (e) {
      toast({ title: 'Couldn’t do that', description: errText(e), tone: 'danger' });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    const value = draft.trim();
    const ok = await run('edit', () =>
      groupsApi.update(
        getAccessToken,
        c.conversationId,
        editing === 'name' ? { name: value } : { topic: value || null },
      ),
    );
    if (ok) setEditing(null);
  };

  const leave = async () => {
    if (!window.confirm(`Exit “${title}”? Someone in it will need to add you back.`)) return;
    const ok = await run('leave', () =>
      groupsApi.removeMember(getAccessToken, c.conversationId, me),
    );
    if (ok) onLeft();
  };

  const askDelete = async () => {
    setBusy('delete');
    try {
      setDeletePreview(await deletes.preview(c.conversationId));
    } catch (e) {
      toast({ title: 'Can’t delete this', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const deleteForEveryone = async () => {
    const ok = await run(
      'delete',
      () => deletes.deleteForEveryone(c.conversationId),
      `${isGroup ? 'Group' : 'Channel'} deleted for everyone`,
    );
    setDeletePreview(null);
    if (ok) {
      await db.conversations.delete(c.conversationId);
      onLeft();
    }
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: 'members', label: `Members · ${c.memberIds.length}` },
    { id: 'media', label: 'Media' },
    { id: 'files', label: 'Files' },
    { id: 'links', label: 'Links' },
    ...(isGroup ? [{ id: 'settings' as const, label: 'Settings' }] : []),
  ];

  return (
    <DialogContent
      title={isGroup ? 'Group info' : 'Channel info'}
      className="flex h-[min(760px,calc(100dvh-2rem))] w-[min(720px,calc(100vw-2rem))] flex-col overflow-hidden p-0"
      bodyClassName="mt-3 flex min-h-0 flex-1 flex-col"
      titleClassName="px-6 pt-5"
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Hero: icon, name, description */}
        <section className="flex flex-col items-center gap-2 px-6 pb-4 pt-2 text-center">
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => setIconOpen(true)}
            aria-label={canEdit ? 'Change group icon' : undefined}
            data-testid="group-info-icon"
            className={cn(
              'group relative rounded-full',
              canEdit && 'ring-accent transition hover:ring-4',
            )}
          >
            <GroupIconView icon={c.icon} kind={c.kind} size={112} />
            {canEdit ? (
              <span className="absolute bottom-1 right-1 flex size-8 items-center justify-center rounded-full border border-border bg-surface-raised text-text-muted shadow group-hover:text-accent">
                <Pencil className="size-3.5" />
              </span>
            ) : null}
          </button>
          <GroupIconPicker
            open={iconOpen}
            onOpenChange={setIconOpen}
            current={c.icon}
            onPick={(icon) =>
              void run(
                'icon',
                () => groupsApi.setIcon(getAccessToken, c.conversationId, icon),
                icon ? 'Group icon updated' : 'Group icon removed',
              )
            }
          />
          {editing === 'name' ? (
            <InlineEdit
              value={draft}
              onChange={setDraft}
              onSave={() => void saveEdit()}
              onCancel={() => setEditing(null)}
              placeholder={isGroup ? 'Group name (empty: members’ names)' : 'Channel name'}
              max={80}
              busy={busy === 'edit'}
            />
          ) : (
            <h2 className="flex items-center gap-2 font-display text-h2 text-text">
              <span data-testid="group-info-name">{title}</span>
              {canEdit ? (
                <button
                  type="button"
                  aria-label="Rename"
                  onClick={() => {
                    setDraft(c.name ?? '');
                    setEditing('name');
                  }}
                  className="rounded-sm p-1 text-text-subtle hover:text-accent"
                >
                  <Pencil className="size-4" />
                </button>
              ) : null}
            </h2>
          )}
          <p className="text-meta text-text-subtle">
            {isGroup ? 'Group' : 'Channel'} · {c.memberIds.length} member
            {c.memberIds.length === 1 ? '' : 's'}
            {archived ? ' · Archived' : ''}
          </p>
          {editing === 'topic' ? (
            <InlineEdit
              value={draft}
              onChange={setDraft}
              onSave={() => void saveEdit()}
              onCancel={() => setEditing(null)}
              placeholder="Add a group description"
              max={250}
              multiline
              busy={busy === 'edit'}
            />
          ) : c.topic ? (
            <p className="max-w-md whitespace-pre-wrap text-label font-normal text-text-muted">
              {c.topic}
              {canEdit ? (
                <button
                  type="button"
                  aria-label="Edit description"
                  onClick={() => {
                    setDraft(c.topic ?? '');
                    setEditing('topic');
                  }}
                  className="ml-1 inline rounded-sm p-0.5 align-middle text-text-subtle hover:text-accent"
                >
                  <Pencil className="size-3.5" />
                </button>
              ) : null}
            </p>
          ) : canEdit ? (
            <button
              type="button"
              onClick={() => {
                setDraft('');
                setEditing('topic');
              }}
              className="text-label text-accent hover:underline"
            >
              Add group description
            </button>
          ) : null}
          <p className="text-meta text-text-subtle">
            Created by{' '}
            {c.createdBy === me ? (
              'you'
            ) : (
              <PersonLink userId={c.createdBy} name={nameOf(c.createdBy, directory)} />
            )}
            ,{' '}
            {new Date(c.createdAt).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </p>
          {/* No quick-action row here: Add people and the invite link are in Members and
          Settings below, pin and mute are on the chat list and the chat header (one place
          each). */}
        </section>

        <div
          role="tablist"
          aria-label="Group info"
          className="sticky top-0 z-10 flex gap-1 overflow-x-auto border-y border-border bg-surface px-4 py-1.5"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'shrink-0 rounded-md px-3 py-1.5 text-label',
                tab === t.id
                  ? 'bg-accent-soft text-accent'
                  : 'text-text-muted hover:bg-surface-raised hover:text-text',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="px-4 py-4 sm:px-6">
          {tab === 'members' ? (
            <MembersTab
              c={c}
              me={me}
              directory={directory}
              owner={owner}
              iAmAdmin={iAmAdmin && !archived}
              busy={busy}
              onAdd={canAdd ? () => setAdding(true) : undefined}
              onOpenChat={onOpenChat}
              onRole={(u, admin) =>
                void run(
                  `role:${u}`,
                  () => groupsApi.setRole(getAccessToken, c.conversationId, u, admin),
                  admin
                    ? `${nameOf(u, directory)} is now an admin`
                    : `${nameOf(u, directory)} is no longer an admin`,
                )
              }
              onRemove={(u) => {
                if (!window.confirm(`Remove ${nameOf(u, directory)} from “${title}”?`)) return;
                void run(
                  `rm:${u}`,
                  () => groupsApi.removeMember(getAccessToken, c.conversationId, u),
                  `${nameOf(u, directory)} was removed`,
                );
              }}
            />
          ) : null}
          {tab === 'media' || tab === 'links' ? (
            <SharedTab conversationId={c.conversationId} kind={tab} directory={directory} />
          ) : null}
          {tab === 'files' ? (
            <SharedFilesPanel
              conversationId={c.conversationId}
              title={title}
              directory={directory}
            />
          ) : null}
          {tab === 'settings' && isGroup ? (
            <SettingsTab
              c={c}
              iAmAdmin={iAmAdmin && !archived}
              canInvite={canAdd}
              busy={busy}
              onSettings={(s) =>
                void run(
                  'settings',
                  () => groupsApi.setSettings(getAccessToken, c.conversationId, s),
                  'Saved',
                )
              }
              onInvite={(reset) =>
                void run(
                  'invite',
                  () => groupsApi.createInvite(getAccessToken, c.conversationId, reset),
                  reset ? 'New link made. The old link stopped working.' : undefined,
                )
              }
              onRevoke={() =>
                void run(
                  'invite',
                  () => groupsApi.revokeInvite(getAccessToken, c.conversationId),
                  'Invite link turned off',
                )
              }
            />
          ) : null}
        </div>
      </div>
      {c.myRole || canDeleteForEveryone ? (
        <footer className="flex flex-wrap justify-end gap-2 border-t border-border px-6 py-3">
          {c.myRole ? (
            <Button
              variant="ghost"
              className="text-danger"
              onClick={() => void leave()}
              data-testid="group-exit"
            >
              <LogOut className="size-4" /> {isGroup ? 'Exit group' : 'Leave channel'}
            </Button>
          ) : null}
          {canDeleteForEveryone ? (
            <Button
              variant="danger"
              loading={busy === 'delete'}
              onClick={() => void askDelete()}
              data-testid="group-delete-everyone"
            >
              <Trash2 className="size-4" /> Delete for everyone
            </Button>
          ) : null}
        </footer>
      ) : null}
      <DeleteConfirm
        open={!!deletePreview}
        count={1}
        singular={isGroup ? 'group' : 'channel'}
        confirmLabel="Delete for everyone"
        title={`Delete “${title}” for everyone?`}
        details={
          deletePreview
            ? [
                `“${title}” disappears for all ${deletePreview.members} members, with its ${deletePreview.messages} messages and ${deletePreview.files} files.`,
                `The workspace owner, admins and you can restore it for ${deletePreview.restoreDays} days in Chat management → Deleted groups and channels. Then it is erased for good.`,
                ...(deletePreview.held
                  ? ['A legal hold covers it: it is kept, and never erased while the hold lasts.']
                  : []),
              ]
            : []
        }
        busy={busy === 'delete'}
        onCancel={() => setDeletePreview(null)}
        onConfirm={() => void deleteForEveryone()}
        testId="group-delete-confirm"
      />
      {adding ? (
        <AddPeopleDialog
          c={c}
          me={me}
          directory={directory}
          onClose={() => setAdding(false)}
          onAdd={async (ids) => {
            const ok = await run(
              'add',
              () => groupsApi.addMembers(getAccessToken, c.conversationId, ids),
              ids.length === 1
                ? `${nameOf(ids[0]!, directory)} was added`
                : `${ids.length} people added`,
            );
            if (ok) setAdding(false);
          }}
          busy={busy === 'add'}
        />
      ) : null}
    </DialogContent>
  );
}

function InlineEdit({
  value,
  onChange,
  onSave,
  onCancel,
  placeholder,
  max,
  multiline,
  busy,
}: {
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  onCancel: () => void;
  placeholder: string;
  max: number;
  multiline?: boolean;
  busy: boolean;
}) {
  const props = {
    value,
    autoFocus: true,
    maxLength: max,
    placeholder,
    'aria-label': placeholder,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        onSave();
      }
    },
  };
  return (
    <div className="flex w-full max-w-md items-start gap-2">
      {multiline ? (
        <textarea
          {...props}
          rows={3}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-[72px] flex-1 rounded-md border border-border bg-surface-sunken px-3 py-2 text-label text-text"
        />
      ) : (
        <Input {...props} onChange={(e) => onChange(e.target.value)} className="flex-1" />
      )}
      <Button size="sm" onClick={onSave} disabled={busy} aria-label="Save">
        <Check className="size-4" />
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel} aria-label="Cancel">
        <X className="size-4" />
      </Button>
      <span className="sr-only">{`${value.length} of ${max}`}</span>
    </div>
  );
}

function MembersTab({
  c,
  me,
  directory,
  owner,
  iAmAdmin,
  busy,
  onAdd,
  onOpenChat,
  onRole,
  onRemove,
}: {
  c: Conversation;
  me: string;
  directory: Map<string, DirectoryEntry>;
  owner: string | null;
  iAmAdmin: boolean;
  busy: string | null;
  onAdd?: () => void;
  onOpenChat: (userId: string) => void;
  onRole: (userId: string, admin: boolean) => void;
  onRemove: (userId: string) => void;
}) {
  const [q, setQ] = React.useState('');
  const admins = new Set(c.adminIds ?? []);
  // You first, then admins, then everyone by name.
  const rank = (id: string) => (id === me ? 0 : admins.has(id) ? 1 : 2);
  const members = [...c.memberIds]
    .filter((id) => !q || nameOf(id, directory).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => rank(a) - rank(b) || nameOf(a, directory).localeCompare(nameOf(b, directory)));
  return (
    <div className="grid gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search members"
          aria-label="Search members"
          className="pl-9"
        />
      </div>
      <ul className="grid gap-0.5" data-testid="group-members">
        {onAdd && !q ? (
          <li>
            <button
              type="button"
              onClick={onAdd}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface-raised"
            >
              <span className="flex size-9 items-center justify-center rounded-full bg-accent-soft text-accent">
                <UserPlus className="size-4" />
              </span>
              <span className="text-label text-accent">Add people</span>
            </button>
          </li>
        ) : null}
        {members.map((id) => {
          const u = directory.get(id);
          const isOwner = id === owner;
          const admin = admins.has(id);
          return (
            <li
              key={id}
              className="group flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-surface-raised"
            >
              <ProfileButton userId={id}>
                <Avatar
                  name={nameOf(id, directory)}
                  src={avatarOf(id, directory)}
                  size="sm"
                  userId={id}
                />
              </ProfileButton>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label text-text">
                  {id === me ? 'You' : <PersonLink userId={id} name={nameOf(id, directory)} />}
                </span>
                <span className="block truncate text-meta text-text-subtle">
                  {u?.userStatus?.text ?? u?.title ?? ''}
                </span>
              </span>
              {isOwner ? (
                <Badge tone="accent" className="gap-1">
                  <Crown className="size-3" /> Owner
                </Badge>
              ) : admin ? (
                <Badge tone="accent">Group admin</Badge>
              ) : null}
              {id !== me ? (
                <span className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                  <IconAction
                    label={`Message ${nameOf(id, directory)}`}
                    onClick={() => onOpenChat(id)}
                  >
                    <MessageCircle className="size-4" />
                  </IconAction>
                  {iAmAdmin && !isOwner ? (
                    <>
                      <IconAction
                        label={
                          admin
                            ? `Dismiss ${nameOf(id, directory)} as admin`
                            : `Make ${nameOf(id, directory)} a group admin`
                        }
                        onClick={() => onRole(id, !admin)}
                        disabled={busy === `role:${id}`}
                      >
                        {admin ? <ShieldOff className="size-4" /> : <Shield className="size-4" />}
                      </IconAction>
                      <IconAction
                        label={`Remove ${nameOf(id, directory)}`}
                        onClick={() => onRemove(id)}
                        disabled={busy === `rm:${id}`}
                        danger
                      >
                        <UserMinus className="size-4" />
                      </IconAction>
                    </>
                  ) : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function IconAction({
  label,
  onClick,
  children,
  disabled,
  danger,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'rounded-full p-1.5 text-text-subtle hover:bg-surface disabled:opacity-40',
        danger ? 'hover:text-danger' : 'hover:text-accent',
      )}
    >
      {children}
    </button>
  );
}

function AddPeopleDialog({
  c,
  me,
  directory,
  onClose,
  onAdd,
  busy,
}: {
  c: Conversation;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onClose: () => void;
  onAdd: (ids: string[]) => void;
  busy: boolean;
}) {
  const [q, setQ] = React.useState('');
  const [picked, setPicked] = React.useState<string[]>([]);
  const inGroup = new Set(c.memberIds);
  const people = [...directory.values()].filter(
    (u) =>
      u.userId !== me &&
      u.status === 'active' &&
      !inGroup.has(u.userId) &&
      (!q || u.displayName.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <div className="absolute inset-0 z-20 flex flex-col rounded-xl bg-surface p-6">
      <div className="flex items-center justify-between">
        <h3 className="text-h3 text-text">Add people</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-full p-1.5 text-text-subtle hover:bg-surface-raised"
        >
          <X className="size-5" />
        </button>
      </div>
      <Input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search people"
        aria-label="Search people to add"
        className="mt-3"
      />
      {picked.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {picked.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setPicked((p) => p.filter((x) => x !== id))}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-1 text-meta text-accent"
            >
              <PersonLink userId={id} name={nameOf(id, directory)} /> <X className="size-3" />
            </button>
          ))}
        </div>
      ) : null}
      <ul className="mt-3 min-h-0 flex-1 space-y-0.5 overflow-y-auto">
        {people.length === 0 ? (
          <li className="py-8 text-center text-label font-normal text-text-subtle">
            Everyone you can add is already here.
          </li>
        ) : null}
        {people.map((u) => {
          const on = picked.includes(u.userId);
          return (
            <li key={u.userId}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setPicked((p) => (on ? p.filter((x) => x !== u.userId) : [...p, u.userId]))
                }
                className={cn(
                  'flex w-full items-center gap-3 rounded-md px-2 py-2 text-left',
                  on ? 'bg-accent-soft' : 'hover:bg-surface-raised',
                )}
              >
                <Avatar
                  name={u.displayName}
                  src={avatarOf(u.userId, directory)}
                  size="sm"
                  userId={u.userId}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">
                    <PersonLink userId={u.userId} name={u.displayName} />
                  </span>
                  <span className="block truncate text-meta text-text-subtle">
                    {u.title ?? u.email}
                  </span>
                </span>
                {on ? <Check className="size-4 text-accent" /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!picked.length || busy} onClick={() => onAdd(picked)}>
          {busy ? 'Adding…' : picked.length ? `Add ${picked.length}` : 'Add'}
        </Button>
      </div>
    </div>
  );
}

function SettingsTab({
  c,
  iAmAdmin,
  canInvite,
  busy,
  onSettings,
  onInvite,
  onRevoke,
}: {
  c: Conversation;
  iAmAdmin: boolean;
  canInvite: boolean;
  busy: string | null;
  onSettings: (s: Partial<GroupSettings>) => void;
  onInvite: (reset: boolean) => void;
  onRevoke: () => void;
}) {
  const { toast } = useToast();
  const s = c.groupSettings ?? {
    editInfo: 'admins',
    addMembers: 'admins',
    sendMessages: 'everyone',
  };
  const rows: { key: keyof GroupSettings; title: string; hint: string }[] = [
    {
      key: 'editInfo',
      title: 'Edit group info',
      hint: 'Name, icon, description and the picture for everyone',
    },
    { key: 'sendMessages', title: 'Send messages', hint: 'Only admins: an announcement group' },
    { key: 'addMembers', title: 'Add people', hint: 'Also who can share the invite link' },
  ];
  const link = c.invite ? inviteUrl(c.invite.code) : null;
  return (
    <div className="grid gap-5">
      <section className="rounded-xl border border-border p-4">
        <h3 className="text-label text-text">Group permissions</h3>
        <p className="mt-0.5 text-meta text-text-subtle">
          {iAmAdmin ? 'Admins can always do all of these.' : 'Only group admins can change these.'}
        </p>
        <ul className="mt-3 grid gap-3">
          {rows.map((r) => (
            <li key={r.key} className="flex flex-wrap items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-label text-text">{r.title}</span>
                <span className="block text-meta text-text-subtle">{r.hint}</span>
              </span>
              <span
                role="radiogroup"
                aria-label={r.title}
                className="inline-flex rounded-lg border border-border bg-surface-sunken p-0.5"
              >
                {(['everyone', 'admins'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={s[r.key] === v}
                    disabled={!iAmAdmin || busy === 'settings'}
                    onClick={() => s[r.key] !== v && onSettings({ [r.key]: v })}
                    className={cn(
                      'rounded-md px-3 py-1 text-meta',
                      s[r.key] === v ? 'bg-surface-raised text-text shadow-sm' : 'text-text-muted',
                      iAmAdmin && s[r.key] !== v && 'hover:text-text',
                    )}
                  >
                    {v === 'everyone' ? 'All members' : 'Only admins'}
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-xl border border-border p-4" data-testid="group-invite">
        <h3 className="flex items-center gap-2 text-label text-text">
          <Link2 className="size-4 text-accent" /> Invite link
        </h3>
        <p className="mt-0.5 text-meta text-text-subtle">
          Anyone in your workspace with the link can see the group and join it.
        </p>
        {!canInvite ? (
          <p className="mt-3 text-meta text-text-subtle">Only admins can share the invite link.</p>
        ) : link ? (
          <div className="mt-3 grid gap-2">
            <div className="flex items-center gap-2 rounded-md border border-border bg-surface-sunken px-3 py-2">
              <span
                className="min-w-0 flex-1 truncate font-mono text-meta text-text"
                data-testid="group-invite-url"
              >
                {link}
              </span>
              <Button
                size="sm"
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(link)
                    .then(() => toast({ title: 'Link copied', tone: 'success' }))
                }
              >
                <Copy className="size-4" /> Copy
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={busy === 'invite'}
                onClick={() => onInvite(true)}
              >
                <RefreshCw className="size-4" /> Reset link
              </Button>
              <Button size="sm" variant="ghost" disabled={busy === 'invite'} onClick={onRevoke}>
                <Trash2 className="size-4" /> Turn off link
              </Button>
            </div>
          </div>
        ) : (
          <Button
            size="sm"
            className="mt-3"
            disabled={busy === 'invite'}
            onClick={() => onInvite(false)}
          >
            <Link2 className="size-4" /> Create invite link
          </Button>
        )}
      </section>
    </div>
  );
}

/** Photos and videos, other files, or links shared in this chat (from this device's copy). */
function SharedTab({
  conversationId,
  kind,
  directory,
}: {
  conversationId: string;
  kind: 'media' | 'files' | 'links';
  directory: Map<string, DirectoryEntry>;
}) {
  const { db } = useEngine();
  const messages =
    useLiveQuery(
      () =>
        db.messages
          .where('[conversationId+serverSequence]')
          .between([conversationId, 0], [conversationId, Infinity])
          .reverse()
          .limit(2000)
          .toArray(),
      [db, conversationId],
    ) ?? [];
  const live = messages.filter((m) => !m.deletedAt);
  const atts = live.flatMap((m) => (m.attachments ?? []).filter((a) => !a.deletedAt));
  const isMedia = (t: string) => t.startsWith('image/') || t.startsWith('video/');
  if (kind === 'links') {
    const links = live.flatMap((m) => findLinks(m.content.text ?? '').map((url) => ({ url, m })));
    if (!links.length) return <Empty text="No links shared here yet." />;
    return (
      <ul className="grid gap-1">
        {links.map(({ url, m }, i) => (
          <li
            key={`${m.clientMessageId}:${i}`}
            className="rounded-lg px-2 py-2 hover:bg-surface-raised"
          >
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="block truncate text-label text-accent hover:underline"
            >
              {url}
            </a>
            <span className="text-meta text-text-subtle">
              <PersonLink userId={m.senderId} name={nameOf(m.senderId, directory)} /> ·{' '}
              {relativeShort(m.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    );
  }
  const list = atts.filter((a) => (kind === 'media' ? isMedia(a.mimeType) : !isMedia(a.mimeType)));
  if (!list.length)
    return <Empty text={kind === 'media' ? 'No photos or videos yet.' : 'No files yet.'} />;
  if (kind === 'media')
    return (
      <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {list.map((a) => (
          <MediaTile
            key={a.attachmentId}
            attachmentId={a.attachmentId}
            video={a.mimeType.startsWith('video/')}
          />
        ))}
      </ul>
    );
  return (
    <ul className="grid gap-1">
      {list.map((a) => (
        <FileRow
          key={a.attachmentId}
          attachmentId={a.attachmentId}
          name={a.fileName}
          size={a.sizeBytes}
          at={a.createdAt}
        />
      ))}
    </ul>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-10 text-center text-label font-normal text-text-subtle">{text}</p>;
}

function MediaTile({ attachmentId, video }: { attachmentId: string; video: boolean }) {
  const { getAccessToken } = useAuth();
  const { url } = useAttachmentUrl(attachmentId, getAccessToken);
  return (
    <li className="aspect-square overflow-hidden rounded-lg bg-surface-sunken">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="block size-full">
          {video ? (
            <video src={url} muted className="size-full object-cover" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="" className="size-full object-cover" />
          )}
        </a>
      ) : null}
    </li>
  );
}

function FileRow({
  attachmentId,
  name,
  size,
  at,
}: {
  attachmentId: string;
  name: string;
  size: number;
  at: string;
}) {
  const { getAccessToken } = useAuth();
  const { url } = useAttachmentUrl(attachmentId, getAccessToken);
  return (
    <li>
      <a
        href={url ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        download={name}
        className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-surface-raised"
      >
        <span className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <FileText className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-label text-text">{name}</span>
          <span className="block text-meta text-text-subtle">
            {formatBytes(size)} · {relativeShort(at)}
          </span>
        </span>
      </a>
    </li>
  );
}
