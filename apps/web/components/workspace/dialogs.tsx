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
        ? picked.length >= 2
        : name.trim().length > 0;

  async function create() {
    setPending(true);
    setError(null);
    try {
      const body: CreateConversationRequest =
        kind === 'dm'
          ? { kind, memberIds: picked }
          : kind === 'group'
            ? { kind, memberIds: picked, ...(name.trim() ? { name: name.trim() } : {}) }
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
      await db.conversations.put(conv);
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
            {kind.startsWith('channel') ? (
              <Field label="Topic (optional)" htmlFor="conv-topic">
                <Input
                  id="conv-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="What this channel is for"
                />
              </Field>
            ) : null}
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
                      <span className="block truncate text-label text-text">{u.displayName}</span>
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
  const names = new Map(
    (conversations ?? []).map((c) => [c.conversationId, c.name ?? 'Direct message']),
  );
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

export function SettingsDialog({
  open,
  onOpenChange,
  callTest,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Opened from a failed call: jump to Test calls and run it. */
  callTest?: boolean;
}) {
  React.useEffect(() => {
    if (!open || !callTest) return;
    const t = setTimeout(
      () =>
        document
          .getElementById('call-test')
          ?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
      250,
    );
    return () => clearTimeout(t);
  }, [open, callTest]);
  const { branding, themeLocked } = useOrgBranding();
  const t = useT();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[min(880px,calc(100vw-2rem))]"
        title={t('Settings')}
        description={t('Your profile, appearance, language, notifications and sign-in security.')}
      >
        <ProfileCard />
        <StorageSettingsCard
          onOpen={() => {
            onOpenChange(false);
            openManageStorage();
          }}
        />
        <PlanUsageCard />
        {themeLocked ? (
          <p className="mb-3 rounded-lg border border-border bg-surface-sunken px-3 py-2 text-meta text-text-muted">
            {branding?.organizationName ?? 'Your organization'} sets the theme colours for everyone.
          </p>
        ) : null}
        <LanguageCard />
        <ChatThemesCard />
        <BrowserNotificationsCard />
        <NotificationSettingsCard />
        <CallSoundsCard />
        <CallDiagnosticsCard autoRun={open && callTest} />
        <StatusCard />
        <QuietHoursCard />
        <PresencePrivacyCard />
        <PasswordCard />
        <SignInMethodsCard />
        <TwoStepCard />
        <MyIntegrationsCard />
        <button
          type="button"
          onClick={() => openFeatureGuide()}
          className="mt-6 flex w-full items-center gap-3 rounded-xl border border-[#F5B83D]/50 bg-[linear-gradient(135deg,rgba(18,130,92,0.12),rgba(245,184,61,0.10))] p-4 text-left transition-colors hover:border-[#F5B83D]"
        >
          <HelpBadge />
          <span className="min-w-0 flex-1">
            <span className="block text-label text-text">{t('Feature guides')}</span>
            <span className="block text-meta text-text-subtle">
              {t('What each feature does, why it helps, where to find it and how to use it.')}
            </span>
          </span>
        </button>
        {branding?.supportEmail || branding?.supportUrl ? (
          <p className="mt-6 text-meta text-text-muted" data-testid="support-contact">
            Need help? Contact{' '}
            {branding.supportUrl ? (
              <a
                href={branding.supportUrl}
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline"
              >
                {branding.organizationName} support
              </a>
            ) : null}
            {branding.supportUrl && branding.supportEmail ? ' or ' : ''}
            {branding.supportEmail ? (
              <a href={`mailto:${branding.supportEmail}`} className="text-accent hover:underline">
                {branding.supportEmail}
              </a>
            ) : null}
            .
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
