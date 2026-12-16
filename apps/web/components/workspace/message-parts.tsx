'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import {
  AlarmClock,
  Bookmark,
  BookmarkCheck,
  CheckSquare,
  CornerUpLeft,
  Flag,
  Forward,
  Languages,
  MessagesSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  SmilePlus,
  Stamp,
  Tag,
  Trash2,
  Info,
} from 'lucide-react';
import { findLinks, parseFormatting, splitLinks, type Reaction } from '@sampledge/contracts';
import { Tooltip, cn } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { EmojiPicker } from './emoji-picker';
import { nameOf, senderNameOf } from './helpers';

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '👀', '✅'];

/** Renders message text: **bold** and _italic_ formatting, and @mentions of known members. */
export function MessageText({
  text,
  mentions,
  directory,
  me,
  own,
}: {
  text: string;
  mentions: string[];
  directory: Map<string, DirectoryEntry>;
  me: string;
  own: boolean;
}) {
  const names = mentions
    .map((id) => ({ id, name: directory.get(id)?.displayName }))
    .filter((x): x is { id: string; name: string } => !!x.name)
    .sort((a, b) => b.name.length - a.name.length);
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = names.length
    ? new RegExp(`@(${names.map((n) => escape(n.name)).join('|')})`, 'g')
    : null;
  const withMentions = (chunk: string, key: string): React.ReactNode[] => {
    if (!re) return [chunk];
    const parts: React.ReactNode[] = [];
    let last = 0;
    for (const match of chunk.matchAll(re)) {
      const i = match.index ?? 0;
      if (i > last) parts.push(chunk.slice(last, i));
      const who = names.find((n) => n.name === match[1]);
      parts.push(
        <span
          key={`${key}-${i}`}
          className={cn(
            'rounded-sm px-0.5 font-semibold',
            who?.id === me
              ? 'bg-warning/25 text-text'
              : own
                ? 'bg-white/20'
                : 'bg-accent-soft text-accent',
          )}
        >
          {match[0]}
        </span>,
      );
      last = i + match[0].length;
    }
    if (last < chunk.length) parts.push(chunk.slice(last));
    return parts;
  };
  // Links open in a new tab; mentions are found in the text between them.
  const withLinks = (chunk: string, key: string): React.ReactNode[] =>
    splitLinks(chunk).flatMap((l, j): React.ReactNode[] =>
      l.href
        ? [
            <a
              key={`${key}-l${j}`}
              href={l.href}
              target="_blank"
              rel="noopener noreferrer nofollow"
              onClick={(e) => e.stopPropagation()}
              className={cn(
                'break-all underline decoration-1 underline-offset-2 hover:decoration-2',
                own ? 'text-inherit' : 'text-accent',
              )}
            >
              {l.text}
            </a>,
          ]
        : withMentions(l.text, `${key}-${j}`),
    );
  const spans = parseFormatting(text);
  if (spans.length === 1 && !spans[0]!.bold && !spans[0]!.italic && !re && !findLinks(text).length)
    return <>{text}</>;
  return (
    <>
      {spans.map((s, i) => {
        const inner = withLinks(s.text, String(i));
        if (s.bold && s.italic)
          return (
            <strong key={i} className="font-semibold">
              <em>{inner}</em>
            </strong>
          );
        if (s.bold)
          return (
            <strong key={i} className="font-semibold">
              {inner}
            </strong>
          );
        if (s.italic) return <em key={i}>{inner}</em>;
        return <React.Fragment key={i}>{inner}</React.Fragment>;
      })}
    </>
  );
}

export function ReplyQuote({
  parent,
  directory,
  me,
  own,
}: {
  parent: { senderId: string; text: string; deleted: boolean } | null;
  directory: Map<string, DirectoryEntry>;
  me: string;
  own: boolean;
}) {
  return (
    <div
      className={cn(
        'mb-1 max-w-full rounded-md border-l-2 px-2.5 py-1 text-meta',
        own ? 'border-accent bg-accent-soft' : 'border-accent-2 bg-surface-raised',
      )}
    >
      {parent ? (
        <>
          <span className="font-semibold text-text">
            {parent.senderId === me ? 'You' : senderNameOf(parent, directory)}
          </span>
          <span className="line-clamp-1 text-text-muted">
            {parent.deleted ? 'Deleted message' : parent.text}
          </span>
        </>
      ) : (
        <span className="text-text-subtle">Earlier message</span>
      )}
    </div>
  );
}

export function ReactionChips({
  reactions,
  directory,
  me,
  onToggle,
  own,
}: {
  reactions: (Reaction & { mine: boolean; pending: boolean })[];
  directory: Map<string, DirectoryEntry>;
  me: string;
  onToggle: (emoji: string, add: boolean) => void;
  own: boolean;
}) {
  if (reactions.length === 0) return null;
  return (
    <div className={cn('mt-1 flex flex-wrap gap-1', own && 'justify-end')}>
      {reactions.map((r) => {
        const who = r.userIds.map((id) =>
          id === me ? 'You' : nameOf(id, directory).split(' ')[0],
        );
        const more = r.count - r.userIds.length;
        return (
          <Tooltip
            key={r.emoji}
            side="top"
            content={`${who.join(', ')}${more > 0 ? ` and ${more} more` : ''}`}
          >
            <button
              onClick={() => onToggle(r.emoji, !r.mine)}
              aria-pressed={r.mine}
              aria-label={`${r.emoji} ${r.count}${r.mine ? ', including you' : ''}`}
              className={cn(
                'flex h-7 items-center gap-1 rounded-full border px-2 text-meta transition-[transform,background-color] duration-[var(--sc-duration-fast)] hover:-translate-y-px',
                r.mine
                  ? 'border-accent bg-accent-soft text-text'
                  : 'border-border bg-surface-raised text-text-muted',
                r.pending && 'opacity-70',
              )}
            >
              <span className="text-[14px] leading-none">{r.emoji}</span>
              <span className="tabular-nums">{r.count}</span>
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** Hover toolbar: quick reactions and reply. Keyboard reachable via focus-within. */
export interface ExtraActions {
  onThread?: () => void;
  pinned?: boolean;
  onPin?: (pin: boolean) => void;
  saved?: boolean;
  onSave?: (save: boolean) => void;
  /** Your own messages: change the text or delete for everyone. */
  onEdit?: () => void;
  onDelete?: () => void;
  /** Edited messages: open their earlier versions (absent when the rules hide them). */
  onHistory?: () => void;
  /** Absent when the conversation turned forwarding off. */
  onForward?: () => void;
  /** SampConnect Network: report someone else's message to moderators. */
  onReport?: () => void;
  /** "Remind me" about this message (docs/chat-spaces.md); `reminderSet` when one is waiting. */
  onRemind?: () => void;
  reminderSet?: boolean;
  /** My Personal Space: organise the message with labels. */
  onLabels?: () => void;
  /** Your own messages: who has seen it and when (docs/groups.md → Seen by). */
  onInfo?: () => void;
}

const ACTION_BTN =
  'flex size-7 items-center justify-center rounded-full text-text-muted hover:bg-surface-raised hover:text-text';

export function MessageActions({
  own,
  onReact,
  onReply,
  onThread,
  pinned,
  onPin,
  saved,
  onSave,
  onEdit,
  onDelete,
  onForward,
  onReport,
  onRemind,
  reminderSet,
  onLabels,
  onInfo,
  onCreateTask,
  onRequestApproval,
  onTranslate,
}: {
  own: boolean;
  onReact: (emoji: string) => void;
  onReply: () => void;
  /** Chat-to-task: turn this message into a task or an approval request. */
  onCreateTask?: () => void;
  onRequestApproval?: () => void;
  /** Present when the AI assistant is available. */
  onTranslate?: () => void;
} & ExtraActions) {
  const [open, setOpen] = React.useState(false);
  const reactBtn = React.useRef<HTMLButtonElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  return (
    <div
      className={cn(
        'pointer-events-none absolute -top-7 z-10 flex items-center gap-0.5 rounded-full border border-border bg-surface p-0.5 opacity-0 shadow-md transition-opacity duration-[var(--sc-duration-fast)] group-hover/bubble:pointer-events-auto group-hover/bubble:opacity-100 group-focus-within/bubble:pointer-events-auto group-focus-within/bubble:opacity-100',
        // Kept inside the bubble's edge (towards the middle of the chat) so the hidden bar never
        // sticks out of the message list and adds a sideways scrollbar (issue #203).
        own ? 'right-0' : 'left-0',
        open && 'pointer-events-auto opacity-100',
      )}
    >
      {open ? (
        <ReactionPopover
          anchor={reactBtn}
          onReact={(e) => {
            onReact(e);
            setOpen(false);
          }}
          onClose={close}
        />
      ) : null}
      <>
        <button
          ref={reactBtn}
          onClick={() => setOpen((o) => !o)}
          aria-label="Add reaction"
          aria-expanded={open}
          data-reaction-toggle
          data-emoji-toggle
          className={cn(ACTION_BTN, open && 'bg-surface-raised text-text')}
        >
          <SmilePlus className="size-4" />
        </button>
        <button onClick={onReply} aria-label="Reply" className={ACTION_BTN}>
          <CornerUpLeft className="size-4" />
        </button>
        {onThread ? (
          <button onClick={onThread} aria-label="Reply in thread" className={ACTION_BTN}>
            <MessagesSquare className="size-4" />
          </button>
        ) : null}
        {onForward ? (
          <button onClick={onForward} aria-label="Forward" className={ACTION_BTN}>
            <Forward className="size-4" />
          </button>
        ) : null}
        {onReport ? (
          <button
            onClick={onReport}
            aria-label="Report message"
            className={cn(ACTION_BTN, 'hover:text-danger')}
          >
            <Flag className="size-4" />
          </button>
        ) : null}
        {onPin ? (
          <button
            onClick={() => onPin(!pinned)}
            aria-label={pinned ? 'Unpin' : 'Pin for everyone'}
            aria-pressed={!!pinned}
            className={cn(ACTION_BTN, pinned && 'text-accent')}
          >
            {pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </button>
        ) : null}
        {onSave ? (
          <button
            onClick={() => onSave(!saved)}
            aria-label={saved ? 'Remove from saved' : 'Save for later'}
            aria-pressed={!!saved}
            className={cn(ACTION_BTN, saved && 'text-accent')}
          >
            {saved ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
          </button>
        ) : null}
        {onRemind ? (
          <Tooltip content={reminderSet ? 'Reminder set' : 'Remind me'} side="top">
            <button
              onClick={onRemind}
              aria-label={reminderSet ? 'Reminder set' : 'Remind me'}
              aria-pressed={!!reminderSet}
              className={cn(ACTION_BTN, reminderSet && 'text-accent')}
            >
              <AlarmClock className="size-4" />
            </button>
          </Tooltip>
        ) : null}
        {onInfo ? (
          <Tooltip content="Message info: seen by" side="top">
            <button
              onClick={onInfo}
              aria-label="Message info"
              data-testid="message-info-button"
              className={ACTION_BTN}
            >
              <Info className="size-4" />
            </button>
          </Tooltip>
        ) : null}
        {onLabels ? (
          <Tooltip content="Labels" side="top">
            <button onClick={onLabels} aria-label="Labels" className={ACTION_BTN}>
              <Tag className="size-4" />
            </button>
          </Tooltip>
        ) : null}
        {onEdit ? (
          <button onClick={onEdit} aria-label="Edit message" className={ACTION_BTN}>
            <Pencil className="size-4" />
          </button>
        ) : null}
        {onDelete ? (
          <button
            onClick={onDelete}
            aria-label="Delete message"
            className={cn(ACTION_BTN, 'hover:text-danger')}
          >
            <Trash2 className="size-4" />
          </button>
        ) : null}
        {onCreateTask ? (
          <Tooltip content="Create task" side="top">
            <button
              onClick={onCreateTask}
              aria-label="Create task from message"
              className={ACTION_BTN}
            >
              <CheckSquare className="size-4" />
            </button>
          </Tooltip>
        ) : null}
        {onRequestApproval ? (
          <Tooltip content="Request approval" side="top">
            <button
              onClick={onRequestApproval}
              aria-label="Request approval for message"
              className={ACTION_BTN}
            >
              <Stamp className="size-4" />
            </button>
          </Tooltip>
        ) : null}
        {onTranslate ? (
          <button onClick={onTranslate} aria-label="Translate" className={ACTION_BTN}>
            <Languages className="size-4" />
          </button>
        ) : null}
      </>
    </div>
  );
}

/**
 * The reaction picker opened from a message's smiley (issue #201). It is drawn at the page level
 * next to the button and stays open until a pick, Escape or a click elsewhere, so moving the
 * pointer (or the hover bar changing size) can't make it vanish. "+" opens every emoji.
 */
function ReactionPopover({
  anchor,
  onReact,
  onClose,
}: {
  anchor: React.RefObject<HTMLButtonElement | null>;
  onReact: (emoji: string) => void;
  onClose: () => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [full, setFull] = React.useState(false);
  const [pos, setPos] = React.useState<{ top: number; left: number; below: boolean } | null>(null);
  React.useLayoutEffect(() => {
    const r = anchor.current?.getBoundingClientRect();
    if (!r) return;
    const h = full ? 360 : 44;
    const w = full ? Math.min(352, window.innerWidth - 16) : 300;
    const below = r.top - h - 8 < 8;
    setPos({
      top: below ? Math.min(r.bottom + 6, window.innerHeight - h - 8) : r.top - h - 6,
      left: Math.max(8, Math.min(r.left - 6, window.innerWidth - w - 8)),
      below,
    });
  }, [anchor, full]);
  React.useEffect(() => {
    const down = (e: MouseEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t) || t.closest?.('[data-reaction-toggle]')) return;
      onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !full) onClose();
    };
    const scroll = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', onClose);
    document.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('resize', onClose);
      document.removeEventListener('scroll', scroll, true);
    };
  }, [onClose, full]);
  if (!pos || typeof document === 'undefined') return null;
  return createPortal(
    <div ref={ref} data-testid="reaction-popover">
      {full ? (
        <EmojiPicker
          onPick={onReact}
          onClose={onClose}
          className=""
          style={{ position: 'fixed', zIndex: 95, top: pos.top, left: pos.left }}
        />
      ) : (
        <div
          role="menu"
          aria-label="Pick a reaction"
          style={{ position: 'fixed', zIndex: 95, top: pos.top, left: pos.left }}
          className="flex items-center gap-0.5 rounded-full border border-border bg-surface p-1 shadow-xl"
        >
          {QUICK_REACTIONS.map((e) => (
            <button
              key={e}
              type="button"
              role="menuitem"
              onClick={() => onReact(e)}
              aria-label={`React ${e}`}
              className="flex size-9 items-center justify-center rounded-full text-[20px] transition-transform hover:scale-125 hover:bg-surface-raised"
            >
              {e}
            </button>
          ))}
          <button
            type="button"
            role="menuitem"
            onClick={() => setFull(true)}
            aria-label="More reactions"
            title="More reactions"
            className="flex size-9 items-center justify-center rounded-full text-text-muted hover:bg-surface-raised hover:text-text"
          >
            <Plus className="size-4" />
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
