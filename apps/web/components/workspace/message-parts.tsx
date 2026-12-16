'use client';
import * as React from 'react';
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
  SmilePlus,
  Stamp,
  Tag,
  Trash2,
} from 'lucide-react';
import { findLinks, parseFormatting, splitLinks, type Reaction } from '@sampledge/contracts';
import { Tooltip, cn } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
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
  return (
    <div
      onMouseLeave={() => setOpen(false)}
      className={cn(
        'pointer-events-none absolute -top-4 z-10 flex items-center gap-0.5 rounded-full border border-border bg-surface p-0.5 opacity-0 shadow-md transition-opacity duration-[var(--sc-duration-fast)] group-hover/bubble:pointer-events-auto group-hover/bubble:opacity-100 group-focus-within/bubble:pointer-events-auto group-focus-within/bubble:opacity-100',
        own ? 'left-0 -translate-x-1/2' : 'right-0 translate-x-1/2',
        open && 'pointer-events-auto opacity-100',
      )}
    >
      {open ? (
        QUICK_REACTIONS.map((e) => (
          <button
            key={e}
            onClick={() => {
              onReact(e);
              setOpen(false);
            }}
            aria-label={`React ${e}`}
            className="flex size-7 items-center justify-center rounded-full text-[15px] transition-transform hover:scale-125"
          >
            {e}
          </button>
        ))
      ) : (
        <>
          <button onClick={() => setOpen(true)} aria-label="Add reaction" className={ACTION_BTN}>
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
      )}
    </div>
  );
}
