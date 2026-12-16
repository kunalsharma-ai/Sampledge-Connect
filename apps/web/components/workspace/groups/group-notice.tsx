'use client';
import { Users } from 'lucide-react';
import type { LocalMessage } from '@sampledge/offline';
import { useT } from '@sampledge/i18n/react';
import type { DirectoryEntry } from '@/lib/engine';
import { nameOf } from '../helpers';

/**
 * A group event (created, renamed, icon changed, people added or removed, admins) as a small
 * centred line, like WhatsApp, instead of a chat bubble. The server writes the sentence with the
 * actor's name; your own events read "You …".
 */
export function GroupNotice({
  message,
  me,
  directory,
}: {
  message: Pick<LocalMessage, 'senderId' | 'content'>;
  me: string;
  directory: Map<string, DirectoryEntry>;
}) {
  const t = useT();
  let text = message.content.text ?? '';
  if (message.senderId === me) {
    const mine = nameOf(me, directory);
    if (mine && text.startsWith(mine + ' ')) text = t('You') + text.slice(mine.length);
  }
  return (
    <div className="my-3 flex justify-center" data-testid="group-notice">
      <span className="inline-flex max-w-md items-center gap-2 rounded-full border border-border bg-surface-raised px-3.5 py-1.5 text-center text-meta text-text-muted shadow-sm">
        <Users className="size-3.5 shrink-0 text-accent" aria-hidden />
        {text}
      </span>
    </div>
  );
}
