'use client';
import * as React from 'react';
import {
  AlarmClock,
  Archive,
  ArchiveRestore,
  BellRing,
  Bookmark,
  Download,
  FileText,
  Link2,
  Plus,
  Search,
  Tag,
  X,
} from 'lucide-react';
import {
  PERSONAL_FILTERS,
  PERSONAL_FILTER_LABEL,
  PERSONAL_SPACE_LABEL,
  PERSONAL_SPACE_NAME,
  PERSONAL_SPACE_SUBTITLE,
  SUGGESTED_LABELS,
  MAX_LABELS_PER_MESSAGE,
  MAX_LABEL_LENGTH,
  labelsOf,
  reminderCardOf,
  reminderPresets,
  type Conversation,
  type Message,
  type PersonalFilter,
  type Reminder,
} from '@sampledge/contracts';
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  Input,
  Tooltip,
  cn,
  useToast,
} from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { useAuth } from '@/lib/auth';
import { useAttachmentUrl } from '@/lib/uploads';
import {
  useArchive,
  useChatPrefs,
  usePersonalItems,
  useReminders,
  useSetLabels,
} from '@/lib/chat-spaces';
import { avatarOf, formatTime, nameOf } from './helpers';

const fmtWhen = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
export const formatWhen = (iso: string) => fmtWhen.format(new Date(iso));

/** Your own photo with a small bookmark badge: the face of My Personal Space. */
export function PersonalSpaceIcon({
  me,
  directory,
  size = 'sm',
}: {
  me: string;
  directory: Map<string, DirectoryEntry>;
  size?: 'sm' | 'md';
}) {
  return (
    <span className="relative inline-flex shrink-0">
      <Avatar name={nameOf(me, directory)} src={avatarOf(me, directory)} size={size} />
      <span
        aria-hidden
        className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-accent text-accent-fg ring-2 ring-surface"
      >
        <Bookmark className="size-2.5" fill="currentColor" />
      </span>
    </span>
  );
}

export function PersonalSpaceTitle() {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="truncate">{PERSONAL_SPACE_NAME}</span>
      <Badge tone="accent" className="shrink-0">
        {PERSONAL_SPACE_LABEL}
      </Badge>
    </span>
  );
}
export { PERSONAL_SPACE_SUBTITLE };

// ---------- Archived Chats ----------

/** Archive or restore the open chat (for you only). Works offline. */
export function ArchiveButton({ conversation }: { conversation: Conversation }) {
  const archive = useArchive();
  const { toast } = useToast();
  if (conversation.myRole === null || conversation.kind === 'personal') return null;
  const on = !!conversation.myArchivedAt;
  return (
    <Tooltip content={on ? 'Unarchive chat' : 'Archive chat'} side="bottom">
      <button
        onClick={() => {
          void archive([conversation.conversationId], !on);
          toast({
            title: on ? 'Chat restored to your list' : 'Chat archived',
            description: on ? undefined : 'Only you see this. Nobody is notified.',
            tone: 'success',
          });
        }}
        aria-label={on ? 'Unarchive chat' : 'Archive chat'}
        aria-pressed={on}
        className={cn(
          'rounded-sm p-1.5 text-text-muted transition-colors hover:bg-surface-raised hover:text-text',
          on && 'text-accent',
        )}
      >
        {on ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
      </button>
    </Tooltip>
  );
}

// ---------- Archived Chats settings ----------

export function ArchiveSettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { prefs, set } = useChatPrefs();
  const options = [
    {
      keep: true,
      title: 'Keep chats archived',
      hint: 'New messages don’t move an archived chat back to your main list.',
    },
    {
      keep: false,
      title: 'Restore chats on new messages',
      hint: 'A chat returns to your main list when someone sends a new message.',
    },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Chat settings"
        description="Archived chats are private to you. Nobody is told when you archive a chat."
      >
        <div role="radiogroup" aria-label="Archived chats" className="flex flex-col gap-2">
          {options.map((o) => {
            const on = prefs.keepArchived === o.keep;
            return (
              <button
                key={o.title}
                role="radio"
                aria-checked={on}
                onClick={() => void set({ ...prefs, keepArchived: o.keep })}
                className={cn(
                  'flex items-start gap-3 rounded-md border p-3 text-left transition-colors',
                  on ? 'border-accent bg-accent-soft/50' : 'border-border hover:bg-surface-raised',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border',
                    on ? 'border-accent' : 'border-border-strong',
                  )}
                >
                  {on ? <span className="size-2 rounded-full bg-accent" /> : null}
                </span>
                <span>
                  <span className="block text-label text-text">{o.title}</span>
                  <span className="block text-meta text-text-subtle">{o.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Reminders ----------

export function RemindDialog({
  message,
  onOpenChange,
}: {
  message: Message | null;
  onOpenChange: (o: boolean) => void;
}) {
  const { create, cancel, byMessage, items } = useReminders();
  const { toast } = useToast();
  const [note, setNote] = React.useState('');
  const [custom, setCustom] = React.useState('');
  React.useEffect(() => {
    setNote('');
    setCustom('');
  }, [message]);
  const existing = message?.messageId ? byMessage.get(message.messageId) : undefined;
  const full = existing ? items?.find((r) => r.reminderId === existing.reminderId) : undefined;
  const pick = async (at: Date) => {
    if (!message) return;
    if (at.getTime() < Date.now() + 30_000)
      return toast({ title: 'Pick a time in the future', tone: 'danger' });
    await create(message, at, note.trim() || null);
    onOpenChange(false);
    toast({ title: `Reminder set for ${formatWhen(at.toISOString())}`, tone: 'success' });
  };
  return (
    <Dialog open={!!message} onOpenChange={onOpenChange}>
      <DialogContent
        title="Remind me"
        description="You’ll get a notification and a reminder card in My Personal Space."
      >
        <div className="flex flex-col gap-4">
          {existing ? (
            <div className="flex items-center gap-2 rounded-md border border-accent/40 bg-accent-soft/40 px-3 py-2 text-meta text-text">
              <BellRing className="size-4 text-accent" />
              <span className="flex-1">Reminder set for {formatWhen(existing.remindAt)}</span>
              {full ? (
                <Button size="sm" variant="ghost" onClick={() => void cancel(full)}>
                  Cancel it
                </Button>
              ) : null}
            </div>
          ) : null}
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a note (optional)"
            aria-label="Reminder note"
            maxLength={200}
          />
          <div className="grid grid-cols-2 gap-2">
            {reminderPresets().map((p) => (
              <button
                key={p.key}
                onClick={() => void pick(p.at)}
                className="flex flex-col items-start rounded-md border border-border px-3 py-2 text-left hover:border-accent hover:bg-accent-soft/40"
              >
                <span className="text-label text-text">{p.label}</span>
                <span className="text-meta text-text-subtle">{formatWhen(p.at.toISOString())}</span>
              </button>
            ))}
          </div>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (custom) void pick(new Date(custom));
            }}
          >
            <label className="flex flex-1 flex-col gap-1 text-meta text-text-muted">
              Pick a date and time
              <Input
                type="datetime-local"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                aria-label="Reminder date and time"
              />
            </label>
            <Button type="submit" disabled={!custom}>
              Set reminder
            </Button>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The card the server posts in your Personal Space when a reminder comes due. */
export function ReminderCard({
  message,
  onOpen,
}: {
  message: Message;
  onOpen?: (conversationId: string, messageId: string) => void;
}) {
  const card = reminderCardOf(message);
  if (!card) return null;
  return (
    <div className="my-3 flex justify-center">
      <div className="flex w-full max-w-md items-start gap-3 rounded-lg border border-accent/40 bg-accent-soft/40 p-3 shadow-sm">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg">
          <AlarmClock className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-overline uppercase text-accent">
            Reminder · {formatTime(message.createdAt)}
          </p>
          {card.note ? <p className="text-label text-text">{card.note}</p> : null}
          <p className="line-clamp-3 text-body text-text-muted">{card.preview}</p>
          {onOpen ? (
            <button
              onClick={() => onOpen(card.conversationId, card.messageId)}
              className="mt-1 text-meta text-accent hover:underline"
            >
              Open the message
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ---------- Labels ----------

export function MessageLabels({ message }: { message: Message }) {
  const labels = labelsOf(message);
  if (!labels.length) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1 px-1">
      {labels.map((l) => (
        <span
          key={l}
          className="inline-flex items-center gap-1 rounded-full bg-accent-2-soft px-2 py-0.5 text-meta text-accent-2"
        >
          <Tag className="size-3" aria-hidden />
          {l}
        </span>
      ))}
    </span>
  );
}

export function LabelsDialog({
  message,
  known,
  onOpenChange,
}: {
  message: Message | null;
  known: string[];
  onOpenChange: (o: boolean) => void;
}) {
  const setLabels = useSetLabels();
  const [picked, setPicked] = React.useState<string[]>([]);
  const [draft, setDraft] = React.useState('');
  React.useEffect(() => {
    setPicked(message ? labelsOf(message) : []);
    setDraft('');
  }, [message]);
  const choices = [...new Set([...known, ...picked, ...SUGGESTED_LABELS])];
  const toggle = (l: string) =>
    setPicked((p) =>
      p.includes(l) ? p.filter((x) => x !== l) : p.length >= MAX_LABELS_PER_MESSAGE ? p : [...p, l],
    );
  return (
    <Dialog open={!!message} onOpenChange={onOpenChange}>
      <DialogContent
        title="Labels"
        description={`Organise what you save. Up to ${MAX_LABELS_PER_MESSAGE} labels per message.`}
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Labels">
            {choices.map((l) => {
              const on = picked.includes(l);
              return (
                <button
                  key={l}
                  aria-pressed={on}
                  onClick={() => toggle(l)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-label',
                    on
                      ? 'border-accent-2 bg-accent-2-soft text-accent-2'
                      : 'border-border text-text-muted hover:bg-surface-raised',
                  )}
                >
                  <Tag className="size-3" />
                  {l}
                </button>
              );
            })}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const t = draft.trim();
              if (t && !picked.includes(t) && picked.length < MAX_LABELS_PER_MESSAGE)
                setPicked([...picked, t]);
              setDraft('');
            }}
          >
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="New label"
              aria-label="New label"
              maxLength={MAX_LABEL_LENGTH}
            />
            <Button type="submit" variant="secondary" disabled={!draft.trim()}>
              <Plus className="size-4" /> Add
            </Button>
          </form>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (message) void setLabels(message, picked);
                onOpenChange(false);
              }}
            >
              Save labels
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- My Personal Space panel ----------

function kindIcon(m: Message) {
  const a = m.attachments.find((x) => !x.deletedAt && !x.screen);
  if (!a) return /https?:\/\//.test(m.content.text) ? Link2 : FileText;
  return FileText;
}

/**
 * The side panel of My Personal Space: filter by kind, search, labels, sort, reminders and
 * attachment previews with download. Searches the server, so all history is covered.
 */
export function PersonalSpacePanel({
  onClose,
  onJump,
  onOpenMessage,
}: {
  onClose: () => void;
  onJump: (messageId: string) => void;
  onOpenMessage: (conversationId: string, messageId: string) => void;
}) {
  const [filter, setFilter] = React.useState<PersonalFilter>('all');
  const [q, setQ] = React.useState('');
  const [label, setLabel] = React.useState<string | null>(null);
  const [order, setOrder] = React.useState<'newest' | 'oldest'>('newest');
  const { data, loading } = usePersonalItems({ filter, q: q.trim(), label, order }, true);
  const reminders = useReminders();
  const upcoming = (reminders.items ?? [])
    .filter((r) => r.status === 'scheduled')
    .sort((a, b) => a.remindAt.localeCompare(b.remindAt));
  return (
    <aside
      aria-label="My Personal Space"
      className="absolute inset-0 z-30 flex h-full w-full flex-col border-l border-border bg-surface/95 backdrop-blur-xl sm:static sm:w-[340px] sm:shrink-0"
    >
      <div className="flex h-[52px] items-center justify-between px-4">
        <h2 className="text-h3 text-text">Saved items</h2>
        <button
          onClick={onClose}
          aria-label="Close saved items"
          className="rounded-sm p-1.5 text-text-muted hover:bg-surface-raised"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="px-4 pb-2">
        <div className="flex h-9 items-center gap-2 rounded-md border border-border bg-surface-sunken px-2.5 focus-within:border-accent">
          <Search className="size-4 text-text-subtle" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search your notes and files"
            aria-label="Search My Personal Space"
            className="h-full min-w-0 flex-1 bg-transparent text-label font-normal text-text outline-none placeholder:text-text-subtle"
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 px-4 pb-2" role="tablist" aria-label="Show">
        {PERSONAL_FILTERS.map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              'rounded-full border px-2.5 py-1 text-meta',
              filter === f
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border text-text-muted hover:bg-surface-raised',
            )}
          >
            {PERSONAL_FILTER_LABEL[f]}
          </button>
        ))}
      </div>
      {data?.labels.length ? (
        <div className="flex flex-wrap gap-1.5 px-4 pb-2" aria-label="Labels">
          {data.labels.map((l) => (
            <button
              key={l.label}
              aria-pressed={label === l.label}
              onClick={() => setLabel(label === l.label ? null : l.label)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-meta',
                label === l.label
                  ? 'bg-accent-2 text-bg'
                  : 'bg-accent-2-soft text-accent-2 hover:opacity-80',
              )}
            >
              <Tag className="size-3" /> {l.label} · {l.count}
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex items-center justify-between px-4 pb-2 text-meta text-text-subtle">
        <span>{loading ? 'Loading…' : `${data?.items.length ?? 0} items`}</span>
        <label className="flex items-center gap-1">
          Sort
          <select
            value={order}
            onChange={(e) => setOrder(e.target.value as 'newest' | 'oldest')}
            className="rounded-sm border border-border bg-surface px-1 py-0.5 text-meta text-text"
            aria-label="Sort by date"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {filter === 'reminders' || (filter === 'all' && !q && !label && upcoming.length) ? (
          <div className="mb-3">
            <p className="px-2 pb-1 text-overline uppercase text-text-subtle">Upcoming reminders</p>
            {upcoming.length === 0 ? (
              <p className="px-2 text-meta text-text-subtle">No reminders waiting.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {upcoming.map((r) => (
                  <ReminderRow
                    key={r.reminderId}
                    r={r}
                    onOpen={() => onOpenMessage(r.conversationId, r.messageId)}
                    onCancel={() => void reminders.cancel(r)}
                  />
                ))}
              </ul>
            )}
          </div>
        ) : null}
        <ul className="flex flex-col gap-1">
          {(data?.items ?? []).map((m) => (
            <SavedItem key={m.messageId} m={m} onJump={() => onJump(m.messageId)} />
          ))}
        </ul>
        {!loading && data && !data.items.length ? (
          <p className="px-3 py-6 text-center text-meta text-text-subtle">
            {q || label || filter !== 'all' ? 'Nothing matches.' : 'Nothing saved yet.'}
          </p>
        ) : null}
      </div>
    </aside>
  );
}

function ReminderRow({
  r,
  onOpen,
  onCancel,
}: {
  r: Reminder;
  onOpen: () => void;
  onCancel: () => void;
}) {
  return (
    <li className="group flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-surface-raised">
      <AlarmClock className="mt-0.5 size-4 shrink-0 text-accent" />
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className="block text-meta text-accent">{formatWhen(r.remindAt)}</span>
        <span className="block truncate text-label text-text">{r.note ?? r.preview}</span>
        {r.note ? (
          <span className="block truncate text-meta text-text-subtle">{r.preview}</span>
        ) : null}
      </button>
      <button
        onClick={onCancel}
        aria-label="Cancel reminder"
        className="rounded-sm p-1 text-text-subtle opacity-0 hover:text-danger group-hover:opacity-100"
      >
        <X className="size-3.5" />
      </button>
    </li>
  );
}

function SavedItem({ m, onJump }: { m: Message; onJump: () => void }) {
  const files = m.attachments.filter((a) => !a.deletedAt && !a.screen);
  const image = files.find((a) => a.mimeType.startsWith('image/'));
  const fwd = m.metadata?.forwarded as { text?: string } | undefined;
  const reminder = reminderCardOf(m);
  const text = reminder
    ? `⏰ ${reminder.note ?? reminder.preview}`
    : m.content.text || fwd?.text || files.map((f) => f.fileName).join(', ');
  const Icon = kindIcon(m);
  return (
    <li className="rounded-md px-2 py-1.5 hover:bg-surface-raised">
      <button onClick={onJump} className="flex w-full items-start gap-2 text-left">
        {image ? (
          <Thumb attachmentId={image.attachmentId} />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-surface-sunken text-text-muted">
            <Icon className="size-4" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-label text-text">{text || 'Message'}</span>
          <span className="block text-meta text-text-subtle">
            {formatWhen(m.createdAt)}
            {m.pinned ? ' · Pinned' : ''}
            {fwd ? ' · Forwarded' : ''}
          </span>
          <MessageLabels message={m} />
        </span>
      </button>
      {files.length ? (
        <ul className="mt-1 flex flex-col gap-0.5 pl-12">
          {files.map((f) => (
            <li key={f.attachmentId}>
              <FileLink attachmentId={f.attachmentId} fileName={f.fileName} />
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function Thumb({ attachmentId }: { attachmentId: string }) {
  const { getAccessToken } = useAuth();
  const { url } = useAttachmentUrl(attachmentId, getAccessToken);
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className="size-10 shrink-0 rounded-sm object-cover" />
  ) : (
    <span className="size-10 shrink-0 rounded-sm bg-surface-sunken" />
  );
}

function FileLink({ attachmentId, fileName }: { attachmentId: string; fileName: string }) {
  const { getAccessToken } = useAuth();
  const { url } = useAttachmentUrl(attachmentId, getAccessToken);
  return (
    <a
      href={url ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      download={fileName}
      className="inline-flex items-center gap-1 text-meta text-accent hover:underline"
    >
      <Download className="size-3" /> {fileName}
    </a>
  );
}
