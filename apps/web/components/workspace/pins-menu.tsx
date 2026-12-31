'use client';
import * as React from 'react';
import { Pin, X } from 'lucide-react';
import type { LocalMessage } from '@sampledge/offline';
import { Avatar, Badge, StateView, Tooltip, cn, PersonLink } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { avatarOf, formatDay, nameOf } from './helpers';

/** Header button + popover listing the conversation's pinned messages. */
export function PinsMenu({
  messages,
  me,
  directory,
  onJump,
  canUnpin,
  onUnpin,
}: {
  messages: LocalMessage[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onJump: (m: LocalMessage) => void;
  canUnpin: boolean;
  onUnpin: (m: LocalMessage) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const pins = messages
    .filter((m) => m.pinned && !m.deletedAt)
    .sort((a, b) => b.pinned!.pinnedAt.localeCompare(a.pinned!.pinnedAt));
  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    // Nothing pinned: a narrow header (phone) leaves the button out to keep room for the rest.
    <div className={cn('relative', !pins.length && '@max-[30rem]:hidden')} ref={ref}>
      <Tooltip content="Pinned messages" side="bottom">
        <button
          onClick={() => setOpen(!open)}
          aria-label={`Pinned messages (${pins.length})`}
          aria-expanded={open}
          className={cn(
            'flex items-center gap-1 rounded-sm p-1.5 text-text-muted hover:bg-surface-raised hover:text-text',
            pins.length > 0 && 'text-accent',
          )}
        >
          <Pin className="size-4" />
          {pins.length > 0 ? <span className="text-meta font-semibold">{pins.length}</span> : null}
        </button>
      </Tooltip>
      {open ? (
        <div
          role="dialog"
          aria-label="Pinned messages"
          className="absolute right-0 top-full z-30 mt-2 w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-surface shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h3 className="text-label text-text">Pinned messages</h3>
            <Badge tone="neutral">{pins.length}</Badge>
          </div>
          {pins.length === 0 ? (
            <StateView
              state="empty"
              title="Nothing pinned yet"
              description="Hover a message and choose the pin to keep it here for everyone."
              className="py-8"
            />
          ) : (
            <ul className="max-h-[420px] overflow-y-auto p-1.5">
              {pins.map((m) => (
                <li key={m.clientMessageId} className="group/pin relative">
                  <button
                    onClick={() => {
                      onJump(m);
                      setOpen(false);
                    }}
                    className="flex w-full gap-3 rounded-lg p-2.5 text-left hover:bg-surface-raised"
                  >
                    <Avatar
                      name={nameOf(m.senderId, directory)}
                      src={avatarOf(m.senderId, directory)}
                      size="sm"
                      userId={m.senderId}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="truncate text-label text-text">
                          {m.senderId === me ? (
                            'You'
                          ) : (
                            <PersonLink userId={m.senderId} name={nameOf(m.senderId, directory)} />
                          )}
                        </span>
                        <span className="shrink-0 text-meta text-text-subtle">
                          {formatDay(m.createdAt)}
                        </span>
                      </span>
                      <span className="line-clamp-2 text-label font-normal text-text-muted">
                        {m.content.text || `${m.attachments?.length ?? 0} attachment(s)`}
                      </span>
                      <span className="mt-0.5 block text-meta text-text-subtle">
                        Pinned by{' '}
                        {m.pinned!.pinnedBy === me ? 'you' : nameOf(m.pinned!.pinnedBy, directory)}
                      </span>
                    </span>
                  </button>
                  {canUnpin ? (
                    <button
                      onClick={() => onUnpin(m)}
                      aria-label="Unpin"
                      className="absolute right-2 top-2 rounded-sm p-1 text-text-subtle opacity-0 hover:bg-surface hover:text-text group-hover/pin:opacity-100 focus-visible:opacity-100"
                    >
                      <X className="size-3.5" />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
