'use client';
import * as React from 'react';
import { Copy, Forward, Link2, Mail, Share2 } from 'lucide-react';
import { Button, Dialog, DialogContent, Field, Textarea, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useConversations, useEngine } from '@/lib/engine';
import { liveLink } from '@/lib/live';
import { ConversationPicker } from '../workspace/forward';

/**
 * Shares a broadcast, a plan, a room or a replay as its link: in chats and groups, copied, or
 * with another app. Whoever may not watch it only sees a link that doesn't open for them.
 */
export function ShareLiveDialog({
  id,
  title,
  limited,
  onClose,
}: {
  id: string;
  title: string;
  /** Not for everybody. */
  limited: boolean;
  onClose: () => void;
}) {
  const { engine, state, directory } = useEngine();
  const conversations = useConversations() ?? [];
  const me = useAuth().session!.user.userId;
  const { toast } = useToast();
  const [picked, setPicked] = React.useState<string[]>([]);
  const [text, setText] = React.useState('');
  const link = liveLink(id);
  const send = async () => {
    for (const c of picked)
      await engine.compose(c, [text.trim() || title, link].join('\n'), { mentions: [] });
    toast({
      title: picked.length === 1 ? 'Shared' : `Shared in ${picked.length} conversations`,
      description: state.online ? undefined : 'It goes when you are back online.',
      tone: 'success',
    });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Share" description={title} data-testid="live-share-dialog">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (picked.length) void send();
          }}
        >
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                void navigator.clipboard
                  .writeText(link)
                  .then(() => toast({ title: 'Link copied', tone: 'success' }))
              }
              data-testid="live-copy-link"
            >
              <Copy /> Copy link
            </Button>
            {'share' in navigator ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void navigator.share({ title, url: link }).catch(() => undefined)}
              >
                <Share2 /> Other apps
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                window.location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`${title}\n${link}`)}`;
              }}
            >
              <Mail /> Email
            </Button>
          </div>
          {limited ? (
            <p className="flex items-start gap-2 rounded-lg bg-surface-raised px-3 py-2 text-meta text-text-muted">
              <Link2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Only the people it is for can open the link.
            </p>
          ) : null}
          <ConversationPicker {...{ conversations, me, directory, picked }} onChange={setPicked} />
          <Field label="Message (optional)" htmlFor="live-share-text">
            <Textarea
              id="live-share-text"
              rows={2}
              maxLength={1000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" disabled={!picked.length} data-testid="live-share-send">
              <Forward /> Share{picked.length > 1 ? ` in ${picked.length}` : ''}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
