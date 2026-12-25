'use client';
import * as React from 'react';
import { Forward, Mail, Share2 } from 'lucide-react';
import type { Conversation, WorldEvent } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Field, Textarea, useToast } from '@sampledge/ui';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { eventLink } from '@/lib/world';
import { ConversationPicker } from '../workspace/forward';
import { CountdownPill, Cover, whenText } from './world-card';

/**
 * Share an event in chats, groups and channels. What is sent is its link: everyone who may see
 * the event gets a live card (docs/global-calendar.md → Sharing), so a change shows in every
 * chat and nobody learns about an event that isn't for them.
 */
export function ShareEventDialog({
  event: e,
  onClose,
  conversations,
  me,
  directory,
}: {
  event: WorldEvent | null;
  onClose: () => void;
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
}) {
  const { engine, state } = useEngine();
  const { toast } = useToast();
  const [picked, setPicked] = React.useState<string[]>([]);
  const [text, setText] = React.useState('');
  React.useEffect(() => {
    setPicked([]);
    setText('');
  }, [e?.eventId]);
  if (!e) return null;
  const link = eventLink(e.eventId);
  const limited = e.audience.kind !== 'public';
  const send = async () => {
    for (const id of picked)
      await engine.compose(id, [text.trim(), link].filter(Boolean).join('\n'), { mentions: [] });
    toast({
      title: picked.length === 1 ? 'Shared' : `Shared in ${picked.length} conversations`,
      description: state.online ? undefined : 'It goes when you are back online.',
      tone: 'success',
    });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Share this event" data-testid="world-share-dialog">
        <form
          className="flex flex-col gap-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (picked.length) void send();
          }}
        >
          <Cover cover={e.cover} coverUrl={e.coverUrl} className="h-28 rounded-xl">
            <div className="flex h-full flex-col justify-end p-3">
              <CountdownPill e={e} className="absolute right-3 top-3" />
              <p className="line-clamp-1 font-display text-title font-bold">{e.title}</p>
              <p className="text-meta">{whenText(e)}</p>
            </div>
          </Cover>
          {limited ? (
            <p className="rounded-lg bg-surface-raised px-3 py-2 text-meta text-text-muted">
              Only people it was published to can open it. Others see a plain link.
            </p>
          ) : null}
          <ConversationPicker {...{ conversations, me, directory, picked }} onChange={setPicked} />
          <Field label="Add a message (optional)" htmlFor="share-event-text">
            <Textarea
              id="share-event-text"
              rows={2}
              maxLength={2000}
              value={text}
              onChange={(ev) => setText(ev.target.value)}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            {!limited && typeof navigator !== 'undefined' && 'share' in navigator ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  void navigator.share({ title: e.title, url: link }).catch(() => undefined)
                }
              >
                <Share2 /> Other apps
              </Button>
            ) : null}
            {!limited ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  window.location.href = `mailto:?subject=${encodeURIComponent(e.title)}&body=${encodeURIComponent(`${e.title}\n${whenText(e, true)}\n${link}`)}`;
                }}
              >
                <Mail /> Email
              </Button>
            ) : null}
            <span className="ms-auto text-meta text-text-muted" aria-live="polite">
              {picked.length ? `${picked.length} selected` : ''}
            </span>
            <Button type="submit" disabled={!picked.length} data-testid="world-share-send">
              <Forward /> Share
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
