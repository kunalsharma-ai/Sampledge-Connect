'use client';
import * as React from 'react';
import type { MessageReactors, Reaction } from '@sampledge/contracts';
import { Avatar, Dialog, DialogContent, PersonLink, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { apiRequest } from '@/lib/api';
import type { DirectoryEntry } from '@/lib/engine';
import { avatarOf, nameOf } from './helpers';
import { ReactionFace } from '@/components/avatar/reaction';
import { avatarReactionOf, reactionLabel } from '@sampledge/contracts';

/**
 * Who reacted (Teams style): an "All" tab and one per emoji, each person with what they picked.
 * Message lists carry only the first reactors, so this asks the server for everyone; offline it
 * shows what the device has.
 */
export function ReactionsDialog({
  messageId,
  reactions,
  directory,
  me,
  onClose,
}: {
  messageId: string | null;
  reactions: Reaction[];
  directory: Map<string, DirectoryEntry>;
  me: string;
  onClose: () => void;
}) {
  const { getAccessToken } = useAuth();
  const [full, setFull] = React.useState<MessageReactors | null>(null);
  const [tab, setTab] = React.useState<string>('all');
  // Live: the chips change as people react, so the list is fetched again.
  const signature = reactions.map((r) => `${r.emoji}${r.count}`).join('|');
  React.useEffect(() => {
    if (!messageId) return;
    let live = true;
    void getAccessToken()
      .then((token) =>
        apiRequest<MessageReactors>('GET', `/v1/messages/${messageId}/reactions`, { token }),
      )
      .then((d) => live && setFull(d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [messageId, signature, getAccessToken]);
  React.useEffect(() => {
    if (!messageId) {
      setFull(null);
      setTab('all');
    }
  }, [messageId]);

  const lists = full?.reactions ?? reactions.map((r) => ({ emoji: r.emoji, userIds: r.userIds }));
  const count = (emoji: string) =>
    full
      ? (full.reactions.find((r) => r.emoji === emoji)?.userIds.length ?? 0)
      : (reactions.find((r) => r.emoji === emoji)?.count ?? 0);
  const total = lists.reduce((a, r) => a + count(r.emoji), 0);
  const rows = lists
    .filter((r) => tab === 'all' || r.emoji === tab)
    .flatMap((r) => r.userIds.map((userId) => ({ userId, emoji: r.emoji })));
  const missing = full ? 0 : reactions.reduce((a, r) => a + r.count - r.userIds.length, 0);

  return (
    <Dialog open={!!messageId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Reactions"
        description={`${total} ${total === 1 ? 'reaction' : 'reactions'}`}
      >
        <div
          role="tablist"
          aria-label="Reactions by emoji"
          className="mt-3 flex flex-wrap gap-1.5 border-b border-border pb-2"
        >
          {[{ emoji: 'all' }, ...lists].map((r) => (
            <button
              key={r.emoji}
              role="tab"
              aria-selected={tab === r.emoji}
              onClick={() => setTab(r.emoji)}
              className={cn(
                'flex h-8 items-center gap-1.5 rounded-full border px-3 text-label',
                tab === r.emoji
                  ? 'border-accent bg-accent-soft text-text'
                  : 'border-border text-text-muted hover:bg-surface-raised',
              )}
            >
              {r.emoji === 'all' ? (
                'All'
              ) : avatarReactionOf(r.emoji) ? (
                // Avatar reactions: its emoji and name ("👍 Thumbs up").
                <span className="leading-none">{reactionLabel(r.emoji)}</span>
              ) : (
                <span className="text-[15px] leading-none">{r.emoji}</span>
              )}
              <span className="tabular-nums">{r.emoji === 'all' ? total : count(r.emoji)}</span>
            </button>
          ))}
        </div>
        <ul data-testid="reactions-list" className="mt-2 max-h-[50vh] overflow-y-auto">
          {rows.map((r) => (
            <li key={`${r.emoji}-${r.userId}`} className="flex items-center gap-3 py-1.5">
              <Avatar
                name={nameOf(r.userId, directory)}
                src={avatarOf(r.userId, directory)}
                size="sm"
                userId={r.userId}
              />
              <span className="min-w-0 flex-1 truncate text-label text-text">
                {r.userId === me ? (
                  'You'
                ) : (
                  <PersonLink userId={r.userId} name={nameOf(r.userId, directory)} />
                )}
              </span>
              <span className="flex items-center" aria-label={`reacted ${reactionLabel(r.emoji)}`}>
                <ReactionFace
                  reaction={r.emoji}
                  userId={r.userId}
                  size={avatarReactionOf(r.emoji) ? 48 : 25}
                  animate
                />
              </span>
            </li>
          ))}
        </ul>
        {missing > 0 ? (
          <p className="mt-2 text-meta text-text-subtle">
            And {missing} more. Connect to see everyone.
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
