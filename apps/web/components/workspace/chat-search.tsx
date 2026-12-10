'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { stripFormatting } from '@sampledge/contracts';
import type { LocalMessage } from '@sampledge/offline';
import { cn } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { formatDay, formatTime, nameOf } from './helpers';

/**
 * Search inside this chat (WhatsApp/Telegram style): matches as you type, newest first, with
 * up/down to step through them; the timeline jumps to and highlights each one. Works offline
 * (it reads the messages on this device). Captions and file names count too.
 */
export function ChatSearchBar({
  messages,
  directory,
  me,
  onJump,
  onClose,
}: {
  messages: LocalMessage[];
  directory: Map<string, DirectoryEntry>;
  me: string;
  onJump: (messageId: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = React.useState('');
  const [i, setI] = React.useState(0);
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => input.current?.focus(), []);
  const hits = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle.length < 2) return [];
    return messages
      .filter(
        (m) =>
          m.messageId &&
          !m.deletedAt &&
          m.messageType !== 'system' &&
          (stripFormatting(m.content.text ?? '')
            .toLowerCase()
            .includes(needle) ||
            m.attachments?.some((a) => a.fileName.toLowerCase().includes(needle))),
      )
      .reverse();
  }, [messages, q]);
  React.useEffect(() => setI(0), [q]);
  const cur = hits[i];
  React.useEffect(() => {
    if (cur?.messageId) onJump(cur.messageId);
  }, [cur?.messageId, onJump]);
  const step = (d: number) => hits.length && setI((x) => (x + d + hits.length) % hits.length);
  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative z-10 border-b border-border bg-surface/80 px-4 py-2 backdrop-blur-xl sm:px-6"
      data-testid="chat-search"
    >
      <div className="flex items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-bg px-3 py-1.5 focus-within:ring-2 focus-within:ring-accent">
          <Search className="size-4 shrink-0 text-text-subtle" aria-hidden />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter') step(e.shiftKey ? -1 : 1);
            }}
            placeholder="Search in this chat"
            aria-label="Search in this chat"
            className="min-w-0 flex-1 bg-transparent text-label text-text outline-none placeholder:text-text-subtle"
          />
          <span className="shrink-0 text-meta text-text-subtle" aria-live="polite">
            {q.trim().length < 2 ? '' : hits.length ? `${i + 1} of ${hits.length}` : 'No matches'}
          </span>
        </label>
        <button
          type="button"
          aria-label="Newer match"
          onClick={() => step(-1)}
          disabled={!hits.length}
          className="rounded-full p-1.5 text-text-muted hover:bg-surface-raised disabled:opacity-40"
        >
          <ChevronDown className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Older match"
          onClick={() => step(1)}
          disabled={!hits.length}
          className="rounded-full p-1.5 text-text-muted hover:bg-surface-raised disabled:opacity-40"
        >
          <ChevronUp className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Close search"
          onClick={onClose}
          className="rounded-full p-1.5 text-text-muted hover:bg-surface-raised"
        >
          <X className="size-4" />
        </button>
      </div>
      {hits.length ? (
        <ul className="mt-2 max-h-48 space-y-0.5 overflow-y-auto">
          {hits.slice(0, 30).map((m, k) => (
            <li key={m.messageId}>
              <button
                type="button"
                onClick={() => setI(k)}
                className={cn(
                  'flex w-full items-baseline gap-2 rounded-lg px-2 py-1 text-left text-meta hover:bg-surface-raised',
                  k === i && 'bg-accent-soft',
                )}
              >
                <span className="shrink-0 font-semibold text-text">
                  {m.senderId === me ? 'You' : nameOf(m.senderId ?? '', directory)}
                </span>
                <span className="min-w-0 flex-1 truncate text-text-muted">
                  {highlight(
                    stripFormatting(m.content.text || m.attachments?.[0]?.fileName || ''),
                    q,
                  )}
                </span>
                <span className="shrink-0 text-text-subtle">
                  {formatDay(m.createdAt)} {formatTime(m.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </motion.div>
  );
}

function highlight(text: string, q: string): React.ReactNode {
  const needle = q.trim();
  const at = text.toLowerCase().indexOf(needle.toLowerCase());
  if (!needle || at < 0) return text;
  const start = Math.max(0, at - 30);
  return (
    <>
      {start ? '…' : ''}
      {text.slice(start, at)}
      <mark className="rounded bg-warning/40 px-0.5 text-text">
        {text.slice(at, at + needle.length)}
      </mark>
      {text.slice(at + needle.length)}
    </>
  );
}
