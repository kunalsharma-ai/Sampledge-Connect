'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCheck, Check, Clock } from 'lucide-react';
import { seenSummary, type MessageSeenBy } from '@sampledge/contracts';
import { Avatar, Dialog, DialogContent, StateView, PersonLink } from '@sampledge/ui';
import type { LocalMessage } from '@sampledge/offline';
import { useAuth } from '@/lib/auth';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { groupsApi } from '@/lib/groups';
import { ApiFailure } from '@/lib/api';
import { avatarOf, nameOf } from '../helpers';

const when = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? `Today, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
    : d.toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      });
};

/**
 * Message info (WhatsApp "Read by / Delivered to"): who has seen your message and when, who
 * has it on their phone, and who hasn't got it yet. Updates live as people read it.
 */
export function MessageInfoDialog({
  message,
  directory,
  onClose,
}: {
  message: LocalMessage | null;
  directory: Map<string, DirectoryEntry>;
  onClose: () => void;
}) {
  const { getAccessToken } = useAuth();
  const { db } = useEngine();
  const [data, setData] = React.useState<MessageSeenBy | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  // Receipts for this chat change as people read: fetch again then.
  const tick = useLiveQuery(
    async () =>
      message
        ? (await db.receipts.where('conversationId').equals(message.conversationId).toArray())
            .map((r) => `${r.userId}:${r.readUpTo}:${r.deliveredUpTo}`)
            .join('|')
        : '',
    [db, message?.conversationId],
  );
  React.useEffect(() => {
    if (!message?.messageId) {
      setData(null);
      return;
    }
    let live = true;
    groupsApi
      .seenBy(getAccessToken, message.messageId)
      .then((d) => live && (setData(d), setError(null)))
      .catch(
        (e) =>
          live &&
          setError(
            e instanceof ApiFailure && e.status === 0
              ? 'You’re offline. Message info needs a connection.'
              : 'Couldn’t load message info.',
          ),
      );
    return () => {
      live = false;
    };
  }, [message?.messageId, tick, getAccessToken]);

  const Row = ({ userId, at }: { userId: string; at?: string | null }) => (
    <li className="flex items-center gap-3 py-1.5">
      <Avatar
        name={nameOf(userId, directory)}
        src={avatarOf(userId, directory)}
        size="sm"
        userId={userId}
      />
      <span className="min-w-0 flex-1 truncate text-label text-text">
        <PersonLink userId={userId} name={nameOf(userId, directory)} />
      </span>
      {at !== undefined ? <span className="text-meta text-text-subtle">{when(at)}</span> : null}
    </li>
  );

  return (
    <Dialog open={!!message} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Message info" description={data ? seenSummary(data) : undefined}>
        {message ? (
          <blockquote className="mt-3 line-clamp-3 rounded-lg border-l-4 border-accent bg-accent-soft/50 px-3 py-2 text-label font-normal text-text">
            {message.content.text || (message.attachments?.length ? '📎 Attachment' : '')}
          </blockquote>
        ) : null}
        {error ? (
          <p role="alert" className="mt-4 text-label font-normal text-danger">
            {error}
          </p>
        ) : !data ? (
          <StateView state="loading" title="Loading" className="py-8" />
        ) : (
          <div className="mt-4 grid gap-4" data-testid="message-info">
            <section>
              <h3 className="flex items-center gap-1.5 text-overline uppercase text-accent">
                <CheckCheck className="size-4" /> Read by · {data.read.length}
              </h3>
              {data.read.length ? (
                <ul>
                  {data.read.map((r) => (
                    <Row key={r.userId} userId={r.userId} at={r.at} />
                  ))}
                </ul>
              ) : (
                <p className="py-1 text-meta text-text-subtle">Nobody has opened it yet.</p>
              )}
            </section>
            {data.delivered.length ? (
              <section>
                <h3 className="flex items-center gap-1.5 text-overline uppercase text-text-subtle">
                  <CheckCheck className="size-4" /> Delivered to · {data.delivered.length}
                </h3>
                <ul>
                  {data.delivered.map((r) => (
                    <Row key={r.userId} userId={r.userId} at={r.at} />
                  ))}
                </ul>
              </section>
            ) : null}
            {data.waiting.length ? (
              <section>
                <h3 className="flex items-center gap-1.5 text-overline uppercase text-text-subtle">
                  <Clock className="size-4" /> Not delivered yet · {data.waiting.length}
                </h3>
                <ul>
                  {data.waiting.map((u) => (
                    <Row key={u} userId={u} />
                  ))}
                </ul>
              </section>
            ) : null}
            <p className="flex items-center gap-1 text-meta text-text-subtle">
              <Check className="size-3.5" /> Sent{' '}
              {new Date(message!.createdAt).toLocaleString(undefined, {
                day: 'numeric',
                month: 'short',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
