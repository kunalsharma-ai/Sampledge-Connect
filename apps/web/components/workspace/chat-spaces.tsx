'use client';
import * as React from 'react';
import { Archive, ArchiveRestore, BellRing } from 'lucide-react';
import { reminderPresets, type Conversation, type Message } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, Tooltip, cn, useToast } from '@sampledge/ui';
import { useArchive, useChatPrefs, useReminders } from '@/lib/chat-spaces';

const fmtWhen = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
export const formatWhen = (iso: string) => fmtWhen.format(new Date(iso));

// ---------- Archived Chats ----------

/** Archive or restore the open chat (for you only). Works offline. */
export function ArchiveButton({ conversation }: { conversation: Conversation }) {
  const archive = useArchive();
  const { toast } = useToast();
  if (conversation.myRole === null) return null;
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
        description="You’ll get a notification that opens the message."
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
