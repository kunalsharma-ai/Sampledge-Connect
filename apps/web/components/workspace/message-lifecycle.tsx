'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  CalendarPlus,
  FileDown,
  FolderOpen,
  Paintbrush,
  Check,
  FileText,
  Image as ImageIcon,
  Link2,
  MessageSquare,
  MessagesSquare,
  Mic,
  MoreVertical,
  Palette,
  RotateCcw,
  Timer,
  Trash2,
  Video,
} from 'lucide-react';
import {
  DISAPPEARING_MAX_SECONDS,
  DISAPPEARING_MIN_SECONDS,
  DISAPPEARING_PRESETS,
  RECENTLY_DELETED_KIND_LABEL,
  deleteForEveryoneBlockedReason,
  disappearingLabel,
  type Conversation,
  type DeleteScope,
  type RecentlyDeletedItem,
  type RecentlyDeletedKind,
} from '@sampledge/contracts';
import type { LocalMessage } from '@sampledge/offline';
import { useT } from '@sampledge/i18n/react';
import { Button, Dialog, DialogContent, StateView, Tooltip, cn, useToast } from '@sampledge/ui';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { useMessageEditing } from '@/lib/message-editing';
import {
  LIFECYCLE_EVENT,
  openLifecycle,
  useRecentlyDeletedApi,
  type LifecycleRequest,
  type LifecycleSide,
} from '@/lib/message-lifecycle';
import { sideName } from '@/lib/app-chats';
import { conversationTitle, nameOf, relativeShort } from './helpers';
import { useOnScreenEvent } from '@/lib/account-events';

const KIND_ICON: Record<RecentlyDeletedKind, typeof MessageSquare> = {
  text: MessageSquare,
  image: ImageIcon,
  video: Video,
  voice: Mic,
  document: FileText,
  link: Link2,
  poll: BarChart3,
  chat: MessagesSquare,
};

// ---------- Delete message: for me / for everyone ----------

/**
 * Asks how to delete: for me (always possible) or for everyone (senders within the
 * organization's time limit, moderators any time). Both can be undone for a few seconds.
 */
export function DeleteMessageDialog({
  messages,
  me,
  canModerate,
  onOpenChange,
  onConfirm,
}: {
  messages: LocalMessage[] | null;
  me: string;
  canModerate: boolean;
  onOpenChange: (o: boolean) => void;
  onConfirm: (m: LocalMessage[], scope: DeleteScope) => void;
}) {
  const t = useT();
  const rules = useMessageEditing();
  const list = messages ?? [];
  const n = list.length;
  const alreadyGone = list.every((m) => !!m.deletedAt);
  // Everyone: every one must be yours (or you moderate), not a system notice, not yet deleted.
  const everyoneBlocked = (() => {
    if (alreadyGone) return t('Already deleted for everyone.');
    for (const m of list) {
      if (m.messageType === 'system') return t('Notices can only be deleted for you.');
      const own = m.senderId === me;
      if (!own && !canModerate) return t('Only the sender can delete this for everyone.');
      if (own && !canModerate) {
        const r = deleteForEveryoneBlockedReason(m.createdAt, rules.policy);
        if (r) return t(r);
      }
    }
    return null;
  })();
  const first = list[0];
  const done = (scope: DeleteScope) => {
    onConfirm(list, scope);
    onOpenChange(false);
  };
  return (
    <Dialog open={n > 0} onOpenChange={onOpenChange}>
      <DialogContent
        title={n > 1 ? t('Delete {n} messages?', { n }) : t('Delete message?')}
        description={t('You can undo for {s} seconds.', { s: rules.policy.undoSeconds })}
      >
        {n === 1 && first?.content.text ? (
          <p className="line-clamp-3 rounded-lg border border-border bg-surface-sunken px-3 py-2 text-label font-normal text-text">
            {first.content.text}
          </p>
        ) : null}
        <div className="mt-4 flex flex-col gap-2" data-testid="delete-options">
          <button
            type="button"
            data-testid="delete-for-me"
            onClick={() => done('me')}
            className="flex items-start gap-3 rounded-lg border border-border px-3.5 py-3 text-left transition hover:border-border-strong hover:bg-surface-raised"
          >
            <Trash2 className="mt-0.5 size-4 shrink-0 text-text-muted" />
            <span>
              <span className="block text-label text-text">{t('Delete for me')}</span>
              <span className="block text-meta text-text-subtle">
                {t(
                  'Gone from your devices only. Others still see it. Restore it from Recently Deleted for {days} days.',
                  { days: rules.policy.recentlyDeletedDays },
                )}
              </span>
            </span>
          </button>
          <button
            type="button"
            data-testid="delete-for-everyone"
            disabled={!!everyoneBlocked}
            onClick={() => done('everyone')}
            className="flex items-start gap-3 rounded-lg border border-danger/40 px-3.5 py-3 text-left transition hover:bg-danger/10 disabled:cursor-not-allowed disabled:border-border disabled:opacity-60 disabled:hover:bg-transparent"
          >
            <Trash2 className="mt-0.5 size-4 shrink-0 text-danger" />
            <span>
              <span className="block text-label text-danger">{t('Delete for everyone')}</span>
              <span className="block text-meta text-text-subtle">
                {everyoneBlocked ??
                  t(
                    'Everyone sees “This message was deleted”. After the Undo seconds it can’t be brought back.',
                  )}
              </span>
            </span>
          </button>
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- the header "More" menu ----------

/**
 * The open chat's ⋮ menu: the one place for actions about this chat (scheduling, its look,
 * exporting, disappearing messages); its info opens from the name in the header. Organising chats (pin, favourite, archive, delete)
 * stays on the chat list's row menu, Recently Deleted on the list header, and search, calls and
 * notifications on the chat header, so no action is offered twice.
 */
export function ChatMoreMenu({
  conversation,
  onSchedule,
  scheduleBlocked,
  onTheme,
  onExport,
  exportBlocked,
  onSharedFiles,
}: {
  conversation: Conversation;
  onSchedule?: () => void;
  /** Why scheduling can't be used right now (offline, read-only), or null. */
  scheduleBlocked?: string | null;
  onTheme?: () => void;
  onExport?: () => void;
  exportBlocked?: string | null;
  /** One-to-one chats and Personal Space (groups and channels have Files in their info). */
  onSharedFiles?: () => void;
}) {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const item = (
    label: string,
    Icon: typeof Timer,
    onClick: () => void,
    id?: string,
    blocked?: string | null,
  ) => (
    <button
      key={id ?? label}
      role="menuitem"
      data-testid={id}
      disabled={!!blocked}
      title={blocked ?? undefined}
      onClick={() => {
        setOpen(false);
        onClick();
      }}
      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-label text-text hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Icon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{label}</span>
        {blocked ? <span className="block text-meta text-text-subtle">{blocked}</span> : null}
      </span>
    </button>
  );
  const joined = conversation.myRole !== null;
  const personal = conversation.kind === 'personal';
  const groups = [
    [
      onSchedule && !personal
        ? item(
            t('Schedule a meeting here'),
            CalendarPlus,
            onSchedule,
            'menu-schedule',
            scheduleBlocked,
          )
        : null,
      onSharedFiles && (conversation.kind === 'dm' || personal)
        ? item(t('Shared files'), FolderOpen, onSharedFiles, 'menu-files')
        : null,
      onTheme ? item(t('Chat theme'), Paintbrush, onTheme, 'menu-theme') : null,
      onExport && joined
        ? item(t('Export chat'), FileDown, onExport, 'menu-export', exportBlocked)
        : null,
    ],
    [
      joined && !personal
        ? item(
            conversation.disappearingSeconds
              ? t('Disappearing messages: {d}', {
                  d: t(disappearingLabel(conversation.disappearingSeconds)),
                })
              : t('Disappearing messages'),
            Timer,
            () => openLifecycle({ kind: 'disappearing', conversation }),
            'menu-disappearing',
          )
        : null,
    ],
  ]
    .map((g) => g.filter(Boolean))
    .filter((g) => g.length);
  if (!groups.length) return null;
  return (
    <div ref={ref} className="relative">
      <Tooltip content={t('More')} side="bottom">
        <button
          type="button"
          aria-label={t('More for this chat')}
          aria-haspopup="menu"
          aria-expanded={open}
          data-testid="chat-more"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'rounded-sm p-1.5 text-text-muted hover:bg-surface-raised hover:text-text',
            open && 'bg-surface-raised text-text',
          )}
        >
          <MoreVertical className="size-4" />
        </button>
      </Tooltip>
      <AnimatePresence>
        {open ? (
          <motion.div
            role="menu"
            aria-label={t('More for this chat')}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            className="absolute end-0 top-full z-40 mt-2 w-64 max-w-[calc(100vw-1rem)] rounded-lg border border-border bg-surface p-1 shadow-lg"
          >
            {groups.map((g, i) => (
              <div key={i} className={cn(i > 0 && 'mt-1 border-t border-border pt-1')}>
                {g}
              </div>
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Shown next to the chat name while disappearing messages are on. */
export function DisappearingBadge({ conversation }: { conversation: Conversation }) {
  const t = useT();
  if (!conversation.disappearingSeconds) return null;
  const label = t(disappearingLabel(conversation.disappearingSeconds));
  return (
    <Tooltip content={t('Disappearing messages: {d}', { d: label })} side="bottom">
      <button
        type="button"
        data-testid="disappearing-badge"
        onClick={() => openLifecycle({ kind: 'disappearing', conversation })}
        aria-label={t('Disappearing messages: {d}', { d: label })}
        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent"
      >
        <Timer className="size-3" />
        {shortLabel(conversation.disappearingSeconds)}
      </button>
    </Tooltip>
  );
}

function shortLabel(s: number): string {
  if (s % 86_400 === 0) return `${s / 86_400}d`;
  if (s % 3600 === 0) return `${s / 3600}h`;
  return `${Math.round(s / 60)}m`;
}

/** A small timer on messages that will disappear. */
export function ExpiresMark({ expiresAt }: { expiresAt: unknown }) {
  const t = useT();
  if (typeof expiresAt !== 'string') return null;
  const ms = Date.parse(expiresAt) - Date.now();
  const left =
    ms > 86_400_000
      ? t('{n, plural, one {# day} other {# days}}', { n: Math.ceil(ms / 86_400_000) })
      : ms > 3_600_000
        ? t('{n, plural, one {# hour} other {# hours}}', { n: Math.ceil(ms / 3_600_000) })
        : t('{n, plural, one {# minute} other {# minutes}}', {
            n: Math.max(1, Math.ceil(ms / 60_000)),
          });
  return (
    <span
      className="inline-flex items-center gap-0.5 text-meta text-text-subtle"
      title={t('Disappears in {left}', { left })}
      aria-label={t('Disappears in {left}', { left })}
    >
      <Timer className="size-3" />
    </span>
  );
}

/** The centred notice everyone sees when the timer changes. */
export function DisappearingNotice({
  message,
  me,
  directory,
  dm = false,
}: {
  message: Pick<LocalMessage, 'senderId' | 'metadata' | 'createdAt'>;
  me: string;
  directory: Map<string, DirectoryEntry>;
  /** A one-to-one chat ("for both of you" rather than "for everyone here"). */
  dm?: boolean;
}) {
  const t = useT();
  const d = message.metadata?.disappearing as { seconds: number | null } | undefined;
  const theme = message.metadata?.sharedTheme as { name: string | null } | undefined;
  const who = message.senderId === me ? t('You') : nameOf(message.senderId, directory);
  const text = theme
    ? theme.name
      ? dm
        ? t('{who} changed the chat theme to “{name}” for both of you.', { who, name: theme.name })
        : t('{who} changed the chat theme to “{name}” for everyone here.', {
            who,
            name: theme.name,
          })
      : t('{who} removed the shared chat theme.', { who })
    : d?.seconds
      ? t('{who} turned on disappearing messages. New messages will disappear after {d}.', {
          who,
          d: t(disappearingLabel(d.seconds)).toLowerCase(),
        })
      : t('{who} turned off disappearing messages.', { who });
  const Icon = theme ? Palette : Timer;
  return (
    <div
      className="my-4 flex justify-center"
      data-testid={theme ? 'theme-notice' : 'disappearing-notice'}
    >
      <span className="inline-flex max-w-md items-center gap-2 rounded-full border border-border bg-surface-raised px-3.5 py-1.5 text-center text-meta text-text-muted shadow-sm">
        <Icon className="size-3.5 shrink-0 text-accent" />
        {text}
      </span>
    </div>
  );
}

// ---------- the dialogs, opened from anywhere ----------

export function MessageLifecycleDialogs({ me }: { me: string }) {
  const [req, setReq] = React.useState<LifecycleRequest | null>(null);
  useOnScreenEvent<LifecycleRequest>(LIFECYCLE_EVENT, setReq);
  const close = (o: boolean) => !o && setReq(null);
  return (
    <>
      <RecentlyDeletedDialog open={req?.kind === 'recently-deleted'} onOpenChange={close} me={me} />
      <RemoveChatDialog
        req={req?.kind === 'delete-chat' || req?.kind === 'clear-chat' ? req : null}
        onOpenChange={close}
      />
      <DisappearingDialog
        conversation={req?.kind === 'disappearing' ? req.conversation : null}
        onOpenChange={close}
      />
    </>
  );
}

/**
 * Clear chat and Delete chat, for me only (docs/messaging.md). Both say what happens to whom, so
 * neither is mistaken for deleting messages for everyone. With a Social side, each side is ticked
 * on its own.
 */
function RemoveChatDialog({
  req,
  onOpenChange,
}: {
  req: Extract<LifecycleRequest, { kind: 'delete-chat' | 'clear-chat' }> | null;
  onOpenChange: (o: boolean) => void;
}) {
  const t = useT();
  const { toast } = useToast();
  const { engine } = useEngine();
  const rules = useMessageEditing();
  const api = useRecentlyDeletedApi();
  const [busy, setBusy] = React.useState(false);
  const [off, setOff] = React.useState<LifecycleSide['mode'][]>([]);
  // The text stays while the dialog closes.
  const last = React.useRef(req);
  if (req) last.current = req;
  React.useEffect(() => {
    if (req) setOff([]);
  }, [req]);
  const r = req ?? last.current;
  const clear = r?.kind === 'clear-chat';
  const name = r?.name ?? '';
  const chosen = (r?.sides ?? []).filter((x) => !off.includes(x.mode));
  const days = rules.policy.recentlyDeletedDays;
  const run = async () => {
    if (!r || !chosen.length) return;
    setBusy(true);
    try {
      for (const x of chosen) await (clear ? x.clear() : x.remove());
      void engine.syncNow();
      onOpenChange(false);
      const own = chosen.length === 1 ? chosen[0]!.ownId : undefined;
      toast({
        title: clear ? t('Chat cleared') : t('Chat deleted'),
        description: t('Only for you. Restore it from Recently Deleted for {days} days.', {
          days,
        }),
        tone: 'success',
        ...(own
          ? {
              durationMs: rules.policy.undoSeconds * 1000,
              action: {
                label: t('Undo'),
                onClick: () =>
                  void api
                    .restore([{ id: own, type: 'chat' }])
                    .then((x) => {
                      if (!x.done.length) throw new Error(x.failed[0]?.reason);
                      toast({ title: t('Chat restored'), tone: 'success' });
                    })
                    .catch((e: Error) =>
                      toast({
                        title: t('Couldn’t undo'),
                        description: e.message,
                        tone: 'danger',
                      }),
                    ),
              },
            }
          : {}),
      });
    } catch (e) {
      toast({
        title: clear ? t('Couldn’t clear the chat') : t('Couldn’t delete the chat'),
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };
  const personal = r?.conversation.kind === 'personal';
  const points = clear
    ? [
        t('The messages so far are removed from all your devices.'),
        t('The chat stays in your list, with its settings.'),
      ]
    : [
        t('The chat and its messages are removed from all your devices.'),
        t('A new message brings the chat back, without the old messages.'),
      ];
  if (!personal) points.push(t('Others keep their messages and aren’t told.'));
  points.push(t('You can restore it from Recently Deleted for {days} days.', { days }));
  return (
    <Dialog open={!!req} onOpenChange={onOpenChange}>
      <DialogContent
        title={
          clear ? t('Clear chat with {name}?', { name }) : t('Delete chat with {name}?', { name })
        }
        description={t('Only for you, not for everyone.')}
      >
        <ul className="mt-3 flex flex-col gap-2" data-testid="remove-chat-points">
          {points.map((p) => (
            <li key={p} className="flex items-start gap-2 text-label font-normal text-text-muted">
              <Check className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
              {p}
            </li>
          ))}
        </ul>
        {(r?.sides.length ?? 0) > 1 ? (
          <fieldset className="mt-4 flex flex-col gap-2 rounded-lg border border-border p-3">
            <legend className="px-1 text-meta text-text-subtle">
              {clear ? t('What to clear') : t('What to delete')}
            </legend>
            {r!.sides.map((x) => (
              <label key={x.mode} className="flex items-center gap-2 text-label text-text">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--sc-color-accent)]"
                  data-testid={`remove-side-${x.mode}`}
                  checked={!off.includes(x.mode)}
                  onChange={(e) =>
                    setOff((o) =>
                      e.target.checked ? o.filter((m) => m !== x.mode) : [...o, x.mode],
                    )
                  }
                />
                {x.mode === 'work'
                  ? t('Work messages')
                  : x.mode === 'social'
                    ? t('Social messages')
                    : t('{app} messages', { app: sideName(x.mode) })}
              </label>
            ))}
          </fieldset>
        ) : null}
        {personal ? null : (
          <p className="mt-4 text-meta text-text-subtle">
            {t(
              'To take back a message for everyone, open its menu and choose Delete, then Delete for everyone.',
            )}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={!chosen.length}
            onClick={() => void run()}
            data-testid={clear ? 'confirm-clear-chat' : 'confirm-delete-chat'}
          >
            {clear ? t('Clear for me') : t('Delete for me')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const UNITS = [
  { key: 'minutes', seconds: 60 },
  { key: 'hours', seconds: 3600 },
  { key: 'days', seconds: 86_400 },
] as const;

function DisappearingDialog({
  conversation,
  onOpenChange,
}: {
  conversation: Conversation | null;
  onOpenChange: (o: boolean) => void;
}) {
  const t = useT();
  const { db } = useEngine();
  const { toast } = useToast();
  const api = useRecentlyDeletedApi();
  const current = conversation?.disappearingSeconds ?? null;
  const isPreset = DISAPPEARING_PRESETS.some((p) => p.seconds === current);
  const [choice, setChoice] = React.useState<number | null | 'custom'>(current);
  const [amount, setAmount] = React.useState(2);
  const [unit, setUnit] = React.useState<(typeof UNITS)[number]['key']>('days');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!conversation) return;
    setChoice(isPreset ? current : 'custom');
    if (!isPreset && current) {
      const u = [...UNITS].reverse().find((x) => current % x.seconds === 0) ?? UNITS[0];
      setUnit(u.key);
      setAmount(current / u.seconds);
    }
  }, [conversation, current, isPreset]);
  const seconds =
    choice === 'custom' ? amount * UNITS.find((u) => u.key === unit)!.seconds : choice;
  const invalid =
    choice === 'custom' &&
    (!Number.isFinite(seconds!) ||
      seconds! < DISAPPEARING_MIN_SECONDS ||
      seconds! > DISAPPEARING_MAX_SECONDS);
  const save = async () => {
    if (!conversation || invalid) return;
    setBusy(true);
    try {
      const c = await api.setDisappearing(conversation.conversationId, seconds ?? null);
      await db.conversations.put(c);
      toast({
        title: seconds
          ? t('Disappearing messages: {d}', { d: t(disappearingLabel(seconds)) })
          : t('Disappearing messages are off'),
        description: t('Everyone in the chat sees this change.'),
        tone: 'success',
      });
      onOpenChange(false);
    } catch (e) {
      toast({ title: t('Couldn’t change it'), description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!conversation} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('Disappearing messages')}
        description={t(
          'New messages, photos, videos, voice notes and files vanish for everyone after the time you pick. The server removes them, even from phones that are offline. Messages already sent stay.',
        )}
      >
        <div
          role="radiogroup"
          className="grid grid-cols-2 gap-2"
          data-testid="disappearing-options"
        >
          {[...DISAPPEARING_PRESETS, { seconds: 'custom' as const, label: 'Custom' }].map((p) => {
            const on = choice === p.seconds;
            return (
              <button
                key={String(p.seconds)}
                role="radio"
                aria-checked={on}
                onClick={() => setChoice(p.seconds)}
                className={cn(
                  'flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-label transition',
                  on
                    ? 'border-accent bg-accent-soft text-text'
                    : 'border-border text-text-muted hover:border-border-strong',
                )}
              >
                {t(p.label)}
                {on ? <Check className="size-4 text-accent" /> : null}
              </button>
            );
          })}
        </div>
        {choice === 'custom' ? (
          <div className="mt-3 flex items-center gap-2">
            <input
              type="number"
              min={1}
              value={amount}
              aria-label={t('Amount')}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="h-10 w-24 rounded-md border border-border bg-surface px-3 text-label"
            />
            <select
              value={unit}
              aria-label={t('Unit')}
              onChange={(e) => setUnit(e.target.value as typeof unit)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-label"
            >
              <option value="minutes">{t('minutes')}</option>
              <option value="hours">{t('hours')}</option>
              <option value="days">{t('days')}</option>
            </select>
            {invalid ? (
              <span className="text-meta text-danger">{t('Between 5 minutes and 365 days')}</span>
            ) : null}
          </div>
        ) : null}
        <p className="mt-3 text-meta text-text-subtle">
          {conversation?.kind === 'dm'
            ? t('Either of you can change this.')
            : t('In groups and channels, only admins can change this.')}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button
            loading={busy}
            disabled={invalid}
            onClick={() => void save()}
            data-testid="save-disappearing"
          >
            {t('Save')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Recently Deleted ----------

type KindFilter = 'all' | 'messages' | 'media' | 'voice' | 'documents' | 'links' | 'chats';
const FILTERS: { key: KindFilter; label: string; kinds: RecentlyDeletedKind[] | null }[] = [
  { key: 'all', label: 'All', kinds: null },
  { key: 'messages', label: 'Messages', kinds: ['text', 'poll'] },
  { key: 'media', label: 'Photos & videos', kinds: ['image', 'video'] },
  { key: 'voice', label: 'Voice', kinds: ['voice'] },
  { key: 'documents', label: 'Documents', kinds: ['document'] },
  { key: 'links', label: 'Links', kinds: ['link'] },
  { key: 'chats', label: 'Chats', kinds: ['chat'] },
];

export function RecentlyDeletedDialog({
  open,
  onOpenChange,
  me,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  me: string;
}) {
  const t = useT();
  const { db, directory } = useEngine();
  const { toast } = useToast();
  const api = useRecentlyDeletedApi();
  const [items, setItems] = React.useState<RecentlyDeletedItem[] | null>(null);
  const [days, setDays] = React.useState(30);
  const [error, setError] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<KindFilter>('all');
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const [confirmPurge, setConfirmPurge] = React.useState(false);
  const [convs, setConvs] = React.useState<Map<string, Conversation>>(new Map());

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const r = await api.list();
      setItems(r.items);
      setDays(r.days);
      const all = await db.conversations.toArray();
      setConvs(new Map(all.map((c) => [c.conversationId, c])));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, db]);
  React.useEffect(() => {
    if (!open) return;
    setItems(null);
    setPicked(new Set());
    void load();
  }, [open, load]);

  const shown = (items ?? []).filter((i) => {
    const f = FILTERS.find((x) => x.key === filter)!;
    return !f.kinds || f.kinds.includes(i.kind);
  });
  const key = (i: RecentlyDeletedItem) => `${i.type}:${i.id}`;
  const chosen = shown.filter((i) => picked.has(key(i)));
  const target = chosen.length ? chosen : shown;
  const where = (i: RecentlyDeletedItem) => {
    if (i.conversationName) return i.conversationName;
    const c = convs.get(i.conversationId);
    return c ? conversationTitle(c, me, directory) : t('Chat');
  };

  const act = async (kind: 'restore' | 'purge', list: RecentlyDeletedItem[]) => {
    if (!list.length) return;
    setBusy(true);
    try {
      const body = list.map((i) => ({ id: i.id, type: i.type }));
      const r = kind === 'restore' ? await api.restore(body) : await api.purge(body);
      const n = r.done.length;
      if (n)
        toast({
          title:
            kind === 'restore'
              ? t('{n, plural, one {# item restored} other {# items restored}}', { n })
              : t('{n, plural, one {# item deleted for good} other {# items deleted for good}}', {
                  n,
                }),
          tone: 'success',
        });
      if (r.failed.length)
        toast({
          title: t('Some items couldn’t be changed'),
          description: r.failed[0]!.reason,
          tone: 'danger',
        });
      setPicked(new Set());
      await load();
    } catch (e) {
      toast({
        title: t('Something went wrong'),
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
      setConfirmPurge(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('Recently Deleted')}
        description={t(
          'Messages and chats you deleted for yourself stay here for {days} days. Only you see this list. Things deleted for everyone can only be undone for a few seconds.',
          { days },
        )}
        className="w-[min(680px,calc(100vw-2rem))]"
      >
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {FILTERS.map((f) => {
            const count = (items ?? []).filter((i) => !f.kinds || f.kinds.includes(i.kind)).length;
            return (
              <button
                key={f.key}
                role="tab"
                aria-selected={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={cn(
                  'rounded-full border px-3 py-1 text-meta font-semibold transition',
                  filter === f.key
                    ? 'border-accent bg-accent text-accent-fg'
                    : 'border-border text-text-muted hover:border-border-strong',
                )}
              >
                {t(f.label)}
                {count ? <span className="ms-1 opacity-75">{count}</span> : null}
              </button>
            );
          })}
        </div>
        <div className="mt-3 max-h-[52vh] overflow-y-auto" data-testid="recently-deleted-list">
          {error ? (
            <StateView
              state="error"
              title={t('Couldn’t load Recently Deleted')}
              description={error}
            />
          ) : items === null ? (
            <p className="py-10 text-center text-label text-text-subtle">{t('Loading…')}</p>
          ) : shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-surface-sunken text-text-muted">
                <RotateCcw className="size-5" />
              </span>
              <p className="text-label text-text">{t('Nothing here')}</p>
              <p className="max-w-xs text-meta text-text-subtle">
                {t(
                  'When you delete a message or a chat for yourself, it waits here so you can bring it back.',
                )}
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {shown.map((i) => {
                const Icon = KIND_ICON[i.kind];
                const on = picked.has(key(i));
                const leftDays = Math.max(
                  0,
                  Math.ceil((Date.parse(i.restoreUntil) - Date.now()) / 86_400_000),
                );
                return (
                  <li
                    key={key(i)}
                    data-testid="recently-deleted-item"
                    className={cn(
                      'flex items-center gap-3 rounded-lg border px-3 py-2.5 transition',
                      on ? 'border-accent bg-accent-soft/50' : 'border-border',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      aria-label={t('Select')}
                      onChange={() =>
                        setPicked((p) => {
                          const n = new Set(p);
                          if (n.has(key(i))) n.delete(key(i));
                          else n.add(key(i));
                          return n;
                        })
                      }
                      className="size-4 accent-[var(--sc-color-accent)]"
                    />
                    <span
                      className={cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-lg',
                        i.type === 'chat'
                          ? 'bg-accent-soft text-accent'
                          : 'bg-surface-sunken text-text-muted',
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-1.5">
                        <span className="truncate text-label text-text">
                          {i.type === 'chat'
                            ? where(i)
                            : i.preview || t(RECENTLY_DELETED_KIND_LABEL[i.kind])}
                        </span>
                      </span>
                      <span className="block truncate text-meta text-text-subtle">
                        {i.type === 'chat'
                          ? t('Chat · {preview}', { preview: i.preview })
                          : t('{kind} from {sender} in {chat}', {
                              kind: t(RECENTLY_DELETED_KIND_LABEL[i.kind]),
                              sender:
                                i.senderId === me ? t('you') : nameOf(i.senderId ?? '', directory),
                              chat: where(i),
                            })}
                        {' · '}
                        {i.scope === 'everyone'
                          ? t('deleted for everyone, undo ends soon')
                          : t('{when} · {n, plural, one {# day} other {# days}} left', {
                              when:
                                relativeShort(i.deletedAt) === 'now'
                                  ? t('deleted just now')
                                  : t('deleted {ago} ago', { ago: relativeShort(i.deletedAt) }),
                              n: leftDays,
                            })}
                      </span>
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void act('restore', [i])}
                      data-testid="restore-item"
                    >
                      <RotateCcw className="size-3.5" /> {t('Restore')}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {shown.length ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            <span className="text-meta text-text-subtle">
              {chosen.length
                ? t('{n} selected', { n: chosen.length })
                : t('{n, plural, one {# item} other {# items}}', { n: shown.length })}
            </span>
            <div className="flex gap-2">
              {confirmPurge ? (
                <>
                  <span className="self-center text-meta text-danger">
                    {t('This can’t be undone.')}
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmPurge(false)}>
                    {t('Cancel')}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    loading={busy}
                    onClick={() => void act('purge', target)}
                  >
                    {t('Delete for good')}
                  </Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmPurge(true)}>
                    <Trash2 className="size-3.5" />
                    {chosen.length ? t('Delete selected now') : t('Empty')}
                  </Button>
                  <Button size="sm" loading={busy} onClick={() => void act('restore', target)}>
                    <RotateCcw className="size-3.5" />
                    {chosen.length ? t('Restore selected') : t('Restore all')}
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
