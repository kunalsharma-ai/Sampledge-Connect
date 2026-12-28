'use client';
import { StorageSettingsCard, openManageStorage } from './storage-screen';
import { PresencePrivacyCard, QuietHoursCard, StatusCard } from './status';
import { PlanUsageCard } from '../plans/usage';
import { ChatThemesCard } from './chat-themes';
import * as React from 'react';
import { LanguageCard } from '../language-picker';
import { useT } from '@sampledge/i18n/react';
import { ProfileCard } from './profile-card';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Hash, Lock, RotateCcw, Trash2, UserPlus, Users } from 'lucide-react';
import type { Conversation, CreateConversationRequest, UserSummary } from '@sampledge/contracts';
import {
  Avatar,
  Badge,
  Button,
  ConnectivityIndicator,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  ThemePicker,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useOrgBranding } from '@/lib/org-branding';
import { useEngine } from '@/lib/engine';
import { CallDiagnosticsCard, CallSoundsCard } from './call-settings';
import { BrowserNotificationsCard } from './browser-notifications';
import { NotificationSettingsCard } from './notification-settings';
import { TwoStepCard } from './two-step-card';
import { PasswordCard } from './password-card';
import { SignInMethodsCard } from './sign-in-methods-card';
import { MyIntegrationsCard } from './my-integrations-card';
import { avatarUrl, relativeShort } from './helpers';
import { HelpBadge, openFeatureGuide } from '../feature-help';
import { GroupIconPicker, GroupIconView, type IconDraft } from './groups/group-icon';
import { groupsApi } from '@/lib/groups';
import { StatusTag } from '../safety/account-status';

type Kind = 'dm' | 'group' | 'channel_public' | 'channel_private';

const KINDS: { id: Kind; label: string; icon: typeof Hash }[] = [
  { id: 'dm', label: 'Direct', icon: UserPlus },
  { id: 'group', label: 'Group', icon: Users },
  { id: 'channel_public', label: 'Channel', icon: Hash },
  { id: 'channel_private', label: 'Private', icon: Lock },
];

function errorMessage(e: unknown) {
  if (e instanceof ApiFailure)
    return e.status === 0
      ? 'You’re offline. Creating conversations needs a connection.'
      : e.error.message;
  return 'Something went wrong';
}

export function NewConversationDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: (id: string) => void;
}) {
  const { getAccessToken, session } = useAuth();
  const { directory, db, engine } = useEngine();
  const [kind, setKind] = React.useState<Kind>('dm');
  const [picked, setPicked] = React.useState<string[]>([]);
  const [name, setName] = React.useState('');
  const [topic, setTopic] = React.useState('');
  const [icon, setIcon] = React.useState<IconDraft>(null);
  const [iconOpen, setIconOpen] = React.useState(false);
  const [q, setQ] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const me = session!.user.userId;
  const people = [...directory.values()].filter(
    (u) =>
      u.userId !== me &&
      u.status === 'active' &&
      (!q || u.displayName.toLowerCase().includes(q.toLowerCase())),
  );

  React.useEffect(() => {
    if (!open) {
      setPicked([]);
      setName('');
      setTopic('');
      setIcon(null);
      setError(null);
      setQ('');
    }
  }, [open]);

  const toggle = (id: string) =>
    setPicked((p) =>
      kind === 'dm' ? [id] : p.includes(id) ? p.filter((x) => x !== id) : [...p, id],
    );
  const valid =
    kind === 'dm'
      ? picked.length === 1
      : kind === 'group'
        ? picked.length >= 1
        : name.trim().length > 0;

  async function create() {
    setPending(true);
    setError(null);
    try {
      const body: CreateConversationRequest =
        kind === 'dm'
          ? { kind, memberIds: picked }
          : kind === 'group'
            ? {
                kind,
                memberIds: picked,
                ...(name.trim() ? { name: name.trim() } : {}),
                ...(topic.trim() ? { topic: topic.trim() } : {}),
              }
            : {
                kind,
                name: name.trim(),
                memberIds: picked,
                ...(topic.trim() ? { topic: topic.trim() } : {}),
              };
      const conv = await apiRequest<Conversation>('POST', '/v1/conversations', {
        token: await getAccessToken(),
        body,
      });
      // The icon goes up right after (a photo needs the group to exist first).
      const withIcon =
        icon && kind !== 'dm'
          ? await groupsApi.setIcon(getAccessToken, conv.conversationId, icon).catch(() => null)
          : null;
      await db.conversations.put(withIcon ?? conv);
      void engine.syncNow();
      onCreated(conv.conversationId);
      onOpenChange(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="New conversation"
        description="Message a colleague, start a group, or open a channel for a team."
      >
        <div
          role="tablist"
          aria-label="Conversation type"
          className="grid grid-cols-4 gap-1 rounded-lg border border-border bg-surface-sunken p-1"
        >
          {KINDS.map((k) => (
            <button
              key={k.id}
              role="tab"
              aria-selected={kind === k.id}
              onClick={() => {
                setKind(k.id);
                setPicked((p) => (k.id === 'dm' ? p.slice(0, 1) : p));
              }}
              className={cn(
                'flex h-9 items-center justify-center gap-1.5 rounded-md text-label transition-colors',
                kind === k.id
                  ? 'bg-surface-raised text-text shadow-sm'
                  : 'text-text-muted hover:text-text',
              )}
            >
              <k.icon className="size-3.5" /> {k.label}
            </button>
          ))}
        </div>
        {kind !== 'dm' ? (
          <div className="mt-4 grid gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIconOpen(true)}
                aria-label="Choose group icon"
                data-testid="new-group-icon"
                className="group relative shrink-0 rounded-full ring-accent transition hover:ring-2"
              >
                <GroupIconView icon={icon} kind={kind} size={56} />
                <span className="absolute -bottom-1 -right-1 rounded-full border border-border bg-surface-raised px-1.5 text-[10px] text-text-muted group-hover:text-accent">
                  {icon ? 'Edit' : 'Add'}
                </span>
              </button>
              <p className="text-meta text-text-subtle">
                Add a photo, one of our pictures, or an emoji as the{' '}
                {kind === 'group' ? 'group' : 'channel'} icon.
              </p>
            </div>
            <GroupIconPicker
              open={iconOpen}
              onOpenChange={setIconOpen}
              current={icon}
              onPick={setIcon}
            />
            <Field
              label={kind === 'group' ? 'Group name (optional)' : 'Channel name'}
              htmlFor="conv-name"
            >
              <Input
                id="conv-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={kind === 'group' ? 'Bid review crew' : 'field-operations'}
              />
            </Field>
            <Field
              label={kind === 'group' ? 'Description (optional)' : 'Topic (optional)'}
              htmlFor="conv-topic"
            >
              <Input
                id="conv-topic"
                value={topic}
                maxLength={250}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={
                  kind === 'group' ? 'What this group is about' : 'What this channel is for'
                }
              />
            </Field>
          </div>
        ) : null}
        <div className="mt-4">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search people"
            aria-label="Search people"
          />
          <ul className="mt-2 max-h-56 space-y-0.5 overflow-y-auto">
            {people.length === 0 ? (
              <li className="py-6 text-center text-label font-normal text-text-subtle">
                No one else here yet. Invite people from Administration.
              </li>
            ) : null}
            {people.map((u) => {
              const on = picked.includes(u.userId);
              return (
                <li key={u.userId}>
                  <button
                    onClick={() => toggle(u.userId)}
                    aria-pressed={on}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-md px-2 py-2 text-left',
                      on ? 'bg-accent-soft' : 'hover:bg-surface-raised',
                    )}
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
                      <span className="block truncate text-meta text-text-subtle">
                        {u.title ?? u.email}
                      </span>
                    </span>
                    <StatusTag userId={u.userId} />
                    {on ? <Check className="size-4 text-accent" /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-label font-normal text-danger">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void create()} disabled={!valid || pending}>
            {pending ? 'Creating…' : 'Create'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function SyncCenterDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { db, engine, state } = useEngine();
  const outbox = useLiveQuery(() => db.outbox.orderBy('createdAt').toArray(), [db]);
  const actions = useLiveQuery(() => db.actions.orderBy('createdAt').toArray(), [db]);
  const conversations = useLiveQuery(() => db.conversations.toArray(), [db]);
  const names = new Map((conversations ?? []).map((c) => [c.conversationId, c.name ?? 'Chat']));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Sync Center"
        description="Everything saved on this device that hasn’t reached the server yet."
      >
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-sunken px-4 py-3">
          <ConnectivityIndicator
            state={state.connectivity}
            queued={state.queued + state.pendingActions}
          />
          <span className="text-meta text-text-subtle">
            Last sync{' '}
            {state.lastSyncAt
              ? `${relativeShort(new Date(state.lastSyncAt).toISOString())} ago`.replace(
                  'now ago',
                  'just now',
                )
              : 'not yet'}
          </span>
        </div>
        <div className="mt-4 max-h-72 overflow-y-auto">
          {outbox === undefined || actions === undefined ? null : outbox.length === 0 &&
            actions.length === 0 ? (
            <StateView
              state="success"
              title="All caught up"
              description="Every message and change on this device has reached the server."
            />
          ) : (
            <ul className="space-y-2">
              {outbox.map((o) => (
                <li
                  key={o.clientMessageId}
                  className={cn(
                    'rounded-lg border p-3',
                    o.state === 'failed' ? 'border-danger/50' : 'border-border',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-meta text-text-subtle">
                      {names.get(o.conversationId) ?? 'Conversation'}
                    </span>
                    <Badge
                      tone={
                        o.state === 'failed'
                          ? 'danger'
                          : o.state === 'sending'
                            ? 'accent'
                            : 'warning'
                      }
                    >
                      {o.state === 'failed'
                        ? 'Failed'
                        : o.state === 'sending'
                          ? 'Sending'
                          : 'Queued'}
                    </Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-label font-normal text-text">
                    {o.payload.text}
                  </p>
                  {o.state === 'failed' ? (
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-meta text-danger">
                        {o.lastError?.message ?? 'Not sent'}
                      </span>
                      <span className="flex gap-1">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void engine.retry(o.clientMessageId)}
                        >
                          <RotateCcw /> Retry
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Discard"
                          onClick={() => void engine.discard(o.clientMessageId)}
                        >
                          <Trash2 />
                        </Button>
                      </span>
                    </div>
                  ) : o.attempts > 0 ? (
                    <p className="mt-1 text-meta text-text-subtle">
                      Attempt {o.attempts}. Retrying automatically.
                    </p>
                  ) : null}
                </li>
              ))}
              {actions.map((a) => (
                <li
                  key={a.key}
                  className={cn(
                    'rounded-lg border p-3',
                    a.state === 'failed' ? 'border-danger/50' : 'border-border',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-label font-normal text-text">{a.label}</span>
                    <Badge tone={a.state === 'failed' ? 'danger' : 'warning'}>
                      {a.state === 'failed' ? 'Failed' : 'Queued'}
                    </Badge>
                  </div>
                  {a.conversationId ? (
                    <p className="mt-1 truncate text-meta text-text-subtle">
                      {names.get(a.conversationId) ?? 'Conversation'}
                    </p>
                  ) : null}
                  {a.state === 'failed' ? (
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-meta text-danger">
                        {a.lastError?.message ?? 'Not saved'}
                      </span>
                      <span className="flex gap-1">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void engine.retryAction(a.key)}
                        >
                          <RotateCcw /> Retry
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Discard: ${a.label}`}
                          onClick={() => void engine.discardAction(a.key)}
                        >
                          <Trash2 />
                        </Button>
                      </span>
                    </div>
                  ) : a.attempts > 0 ? (
                    <p className="mt-1 text-meta text-text-subtle">
                      Attempt {a.attempts}. Retrying automatically.
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => void engine.syncNow()}
            disabled={state.connectivity === 'offline'}
          >
            Sync now
          </Button>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
