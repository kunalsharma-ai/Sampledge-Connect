'use client';
import * as React from 'react';
import { ReactionsDialog } from './reactions-dialog';
import { createPortal } from 'react-dom';
import {
  AlarmClock,
  Bookmark,
  BookmarkCheck,
  CheckSquare,
  Copy,
  CornerUpLeft,
  Flag,
  Forward,
  Languages,
  Link2,
  MessagesSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Share2,
  ShieldAlert,
  SmilePlus,
  Stamp,
  Trash2,
  Users,
  Info,
  Mail,
  MailOpen,
  MoreHorizontal,
} from 'lucide-react';
import {
  findLinks,
  isStyled,
  parseBlocks,
  parseFormatting,
  splitCodeBlocks,
  splitLinks,
  splitRemoved,
  avatarReactionKey,
  avatarReactionOf,
  reactionLabel,
  type Reaction,
} from '@sampledge/contracts';
import { Tooltip, cn, PersonLink, useZoneSurface } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { EmojiPicker } from './emoji-picker';
import { QuickAvatarReactions, ReactionFace } from '@/components/avatar/reaction';
import { AvatarStickerDialog } from '@/components/avatar/stickers';
import { nameOf, senderNameOf } from './helpers';
import { RemovedLinkSign } from '../security/link-safety';
import { CodeBlock } from './code-snippet';

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '👀', '✅'];

/**
 * Renders message text: ``` code snippets, lists and quotes, inline formatting (bold, italic,
 * underline, strike, highlight, code, links) and @mentions of known members.
 */
export function MessageText(props: {
  text: string;
  mentions: string[];
  directory: Map<string, DirectoryEntry>;
  me: string;
  own: boolean;
}) {
  const parts = React.useMemo(() => splitCodeBlocks(props.text), [props.text]);
  if (parts.length === 1 && parts[0]!.kind === 'text') return <BlockText {...props} />;
  return (
    <>
      {parts.map((p, i) =>
        p.kind === 'code' ? (
          <CodeBlock key={i} code={p.code} language={p.language} />
        ) : (
          <span key={i} className="block">
            <BlockText {...props} text={p.text} />
          </span>
        ),
      )}
    </>
  );
}

/** Text without snippets: formatting, links and @mentions. */
function InlineText({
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
        <PersonLink
          key={`${key}-${i}`}
          userId={who?.id}
          name={who?.name ?? match[1] ?? ''}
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
        </PersonLink>,
      );
      last = i + match[0].length;
    }
    if (last < chunk.length) parts.push(chunk.slice(last));
    return parts;
  };
  // Links open in a new tab; mentions are found in the text between them.
  const withLinks = (chunk: string, key: string): React.ReactNode[] =>
    splitRemoved(chunk).flatMap((p, k): React.ReactNode[] =>
      p.removed
        ? [<RemovedLinkSign key={`${key}-r${k}`} kind={p.removed} own={own} />]
        : linksOf(p.text, `${key}-${k}`),
    );
  const linksOf = (chunk: string, key: string): React.ReactNode[] =>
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
  if (
    spans.length === 1 &&
    !isStyled(spans[0]!) &&
    !re &&
    !findLinks(text).length &&
    !splitRemoved(text).some((p) => p.removed)
  )
    return <>{text}</>;
  return (
    <>
      {spans.map((s, i) => {
        if (s.code)
          return (
            <code
              key={i}
              className={cn(
                'rounded-sm px-1 py-px font-mono text-[0.85em]',
                own ? 'bg-black/15' : 'bg-surface-sunken text-text',
              )}
            >
              {s.text}
            </code>
          );
        let node: React.ReactNode = s.href ? (
          <a
            href={s.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            title={s.href}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'underline decoration-1 underline-offset-2 hover:decoration-2',
              own ? 'text-inherit' : 'text-accent',
            )}
          >
            {s.text}
          </a>
        ) : (
          withLinks(s.text, String(i))
        );
        if (s.highlight)
          node = <mark className="rounded-sm bg-warning/35 px-0.5 text-inherit">{node}</mark>;
        if (s.strike) node = <s className="decoration-1">{node}</s>;
        if (s.underline) node = <u className="underline-offset-2">{node}</u>;
        if (s.italic) node = <em>{node}</em>;
        if (s.bold) node = <strong className="font-semibold">{node}</strong>;
        return <React.Fragment key={i}>{node}</React.Fragment>;
      })}
    </>
  );
}

/** Text with lists and quotes (docs/messaging.md → Formatting); each line's words go to InlineText. */
function BlockText(props: {
  text: string;
  mentions: string[];
  directory: Map<string, DirectoryEntry>;
  me: string;
  own: boolean;
}) {
  const blocks = React.useMemo(() => parseBlocks(props.text), [props.text]);
  if (blocks.length === 1 && blocks[0]!.kind === 'text') return <InlineText {...props} />;
  return (
    <>
      {blocks.map((b, i) =>
        b.kind === 'text' ? (
          <span key={i} className="block">
            <InlineText {...props} text={b.text} />
          </span>
        ) : b.kind === 'quote' ? (
          <blockquote
            key={i}
            className={cn(
              'my-1 block border-l-[3px] py-0.5 pl-2.5',
              props.own ? 'border-white/50 opacity-90' : 'border-accent-2 text-text-muted',
            )}
          >
            <InlineText {...props} text={b.text} />
          </blockquote>
        ) : (
          React.createElement(
            b.kind === 'bullets' ? 'ul' : 'ol',
            {
              key: i,
              start: b.kind === 'numbers' ? b.start : undefined,
              className: cn(
                'my-1 block space-y-0.5 pl-5',
                b.kind === 'bullets' ? 'list-disc' : 'list-decimal',
              ),
            },
            b.items.map((item, j) => (
              <li key={j} className="pl-0.5">
                <InlineText {...props} text={item} />
              </li>
            )),
          )
        ),
      )}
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
  messageId,
}: {
  /** Offers "See who reacted" (ReactionsDialog). */
  messageId?: string;
  reactions: (Reaction & { mine: boolean; pending: boolean })[];
  directory: Map<string, DirectoryEntry>;
  me: string;
  onToggle: (emoji: string, add: boolean) => void;
  own: boolean;
}) {
  const [showAll, setShowAll] = React.useState(false);
  if (reactions.length === 0) return null;
  return (
    <div className={cn('mt-1 flex flex-wrap gap-1', own && 'justify-end')}>
      {messageId ? (
        <ReactionsDialog
          messageId={showAll ? messageId : null}
          reactions={reactions}
          directory={directory}
          me={me}
          onClose={() => setShowAll(false)}
        />
      ) : null}
      {reactions.map((r) => {
        const who = r.userIds.map((id) =>
          id === me ? 'You' : nameOf(id, directory).split(' ')[0],
        );
        const more = r.count - r.userIds.length;
        const avatarRx = avatarReactionOf(r.emoji);
        // An avatar reaction shows the people who did it, each as their own avatar (you first).
        const faces = avatarRx
          ? [...(r.mine ? [me] : []), ...r.userIds.filter((id) => id !== me)].slice(0, 3)
          : [];
        return (
          <Tooltip
            key={r.emoji}
            side="top"
            content={`${avatarRx ? `${avatarRx.caption}: ` : ''}${who.join(', ')}${more > 0 ? ` and ${more} more` : ''}`}
          >
            <button
              onClick={() => onToggle(r.emoji, !r.mine)}
              aria-pressed={r.mine}
              aria-label={`${reactionLabel(r.emoji)} ${r.count}${r.mine ? ', including you' : ''}`}
              data-testid={avatarRx ? `avatar-reaction-${avatarRx.id}` : undefined}
              className={cn(
                'flex h-7 items-center gap-1 rounded-full border px-2 text-meta transition-[transform,background-color] duration-[var(--sc-duration-fast)] hover:-translate-y-px',
                r.mine
                  ? 'border-accent bg-accent-soft text-text'
                  : 'border-border bg-surface-raised text-text-muted',
                r.pending && 'opacity-70',
              )}
            >
              {avatarRx ? (
                <span className="flex -space-x-1.5">
                  {faces.map((id) => (
                    <ReactionFace
                      key={id}
                      reaction={r.emoji}
                      userId={id}
                      size={26}
                      className="rounded-full"
                    />
                  ))}
                </span>
              ) : (
                <span className="text-[14px] leading-none">{r.emoji}</span>
              )}
              <span className="tabular-nums">{r.count}</span>
            </button>
          </Tooltip>
        );
      })}
      {messageId ? (
        <Tooltip side="top" content="See who reacted">
          <button
            onClick={() => setShowAll(true)}
            aria-label="See who reacted"
            data-testid="reactions-who"
            className="flex h-7 items-center rounded-full border border-border bg-surface-raised px-2 text-text-muted transition-colors hover:text-text"
          >
            <Users className="size-3.5" />
          </button>
        </Tooltip>
      ) : null}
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
  /** Its files or link look dangerous (docs/security.md). */
  onReportThreat?: () => void;
  /** "Remind me" about this message (docs/chat-spaces.md); `reminderSet` when one is waiting. */
  onRemind?: () => void;
  reminderSet?: boolean;
  /** Your own messages: who has seen it and when (docs/groups.md → Seen by). */
  onInfo?: () => void;
  /** Copy the words, a link that opens this message (members only), or share it. */
  onCopy?: () => void;
  onCopyLink?: () => void;
  onShare?: () => void;
  /** Read / unread for you only (docs/read-unread.md): the sender's ticks never change. */
  onMarkUnread?: () => void;
  onMarkRead?: () => void;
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
  onReportThreat,
  onRemind,
  reminderSet,
  onInfo,
  onCopy,
  onCopyLink,
  onShare,
  onMarkUnread,
  onMarkRead,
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
  const [menu, setMenu] = React.useState(false);
  const [avatarPicker, setAvatarPicker] = React.useState(false);
  const reactBtn = React.useRef<HTMLButtonElement>(null);
  const moreBtn = React.useRef<HTMLButtonElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  const closeMenu = React.useCallback(() => setMenu(false), []);
  // Every other action lives once, with its name, in the "More" menu (grouped), so the hover
  // bar stays small: react, reply, more. Nothing is offered twice.
  const groups: MenuAction[][] = [
    [
      onThread && { label: 'Reply in thread', icon: MessagesSquare, run: onThread },
      onForward && { label: 'Forward', icon: Forward, run: onForward },
      onShare && { label: 'Share', icon: Share2, run: onShare },
    ],
    [
      onCopy && { label: 'Copy', aria: 'Copy message text', icon: Copy, run: onCopy },
      onCopyLink && {
        label: 'Copy link',
        aria: 'Copy link to message',
        icon: Link2,
        run: onCopyLink,
      },
    ],
    [
      onMarkUnread && {
        label: 'Mark as unread',
        aria: 'Mark as unread from this message',
        icon: Mail,
        run: onMarkUnread,
        testId: 'message-mark-unread',
      },
      onMarkRead && {
        label: 'Mark as read',
        icon: MailOpen,
        run: onMarkRead,
        testId: 'message-mark-read',
      },
    ],
    [
      onPin && {
        label: pinned ? 'Unpin' : 'Pin for everyone',
        icon: pinned ? PinOff : Pin,
        run: () => onPin(!pinned),
      },
      onSave && {
        label: saved ? 'Remove from saved' : 'Save for later',
        icon: saved ? BookmarkCheck : Bookmark,
        run: () => onSave(!saved),
      },
      onRemind && {
        label: reminderSet ? 'Reminder set' : 'Remind me',
        icon: AlarmClock,
        run: onRemind,
      },
    ],
    [
      onCreateTask && {
        label: 'Create task',
        aria: 'Create task from message',
        icon: CheckSquare,
        run: onCreateTask,
      },
      onRequestApproval && {
        label: 'Request approval',
        aria: 'Request approval for message',
        icon: Stamp,
        run: onRequestApproval,
      },
      onTranslate && { label: 'Translate', icon: Languages, run: onTranslate },
    ],
    [
      onInfo && {
        label: 'Message info',
        icon: Info,
        run: onInfo,
        testId: 'message-info-button',
      },
      onEdit && { label: 'Edit message', icon: Pencil, run: onEdit },
    ],
    [
      onReportThreat && {
        label: 'Report as dangerous',
        aria: 'Report the file or link in this message as dangerous',
        icon: ShieldAlert,
        run: onReportThreat,
        testId: 'message-report-threat',
      },
      onReport && { label: 'Report message', icon: Flag, run: onReport, danger: true },
      onDelete && { label: 'Delete message', icon: Trash2, run: onDelete, danger: true },
    ],
  ]
    .map((g) => g.filter(Boolean) as MenuAction[])
    .filter((g) => g.length);
  return (
    <div
      className={cn(
        'pointer-events-none absolute -top-7 z-10 flex items-center gap-0.5 rounded-full border border-border bg-surface p-0.5 opacity-0 shadow-md transition-opacity duration-[var(--sc-duration-fast)] group-hover/bubble:pointer-events-auto group-hover/bubble:opacity-100 group-focus-within/bubble:pointer-events-auto group-focus-within/bubble:opacity-100',
        // Kept inside the bubble's edge (towards the middle of the chat) so the hidden bar never
        // sticks out of the message list and adds a sideways scrollbar (issue #203).
        own ? 'right-0' : 'left-0',
        (open || menu) && 'pointer-events-auto opacity-100',
      )}
    >
      {open ? (
        <ReactionPopover
          anchor={reactBtn}
          onReact={(e) => {
            onReact(e);
            setOpen(false);
          }}
          onMoreAvatar={() => {
            setOpen(false);
            setAvatarPicker(true);
          }}
          onClose={close}
        />
      ) : null}
      {avatarPicker ? (
        <AvatarStickerDialog
          open
          ownWords={false}
          onOpenChange={setAvatarPicker}
          onSend={(_text, s) => onReact(avatarReactionKey(s.sticker))}
        />
      ) : null}
      {menu ? <MessageMenu anchor={moreBtn} groups={groups} onClose={closeMenu} /> : null}
      <Tooltip content="React" side="top">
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
      </Tooltip>
      <Tooltip content="Reply" side="top">
        <button onClick={onReply} aria-label="Reply" className={ACTION_BTN}>
          <CornerUpLeft className="size-4" />
        </button>
      </Tooltip>
      {groups.length ? (
        <Tooltip content="More" side="top">
          <button
            ref={moreBtn}
            onClick={() => setMenu((o) => !o)}
            aria-label="More message actions"
            aria-haspopup="menu"
            aria-expanded={menu}
            data-message-menu-toggle
            data-testid="message-more"
            className={cn(ACTION_BTN, menu && 'bg-surface-raised text-text')}
          >
            <MoreHorizontal className="size-4" />
          </button>
        </Tooltip>
      ) : null}
    </div>
  );
}

type MenuAction = {
  label: string;
  /** Spoken name when it differs from the visible label. */
  aria?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
  danger?: boolean;
  testId?: string;
};

/**
 * A message's "More" menu: drawn at the page level next to the button (like the reaction picker)
 * so it is never cut off by the message list, flips above/below to stay on screen, and closes
 * on a pick, Escape, scrolling or a click elsewhere.
 */
function MessageMenu({
  anchor,
  groups,
  onClose,
}: {
  anchor: React.RefObject<HTMLButtonElement | null>;
  groups: MenuAction[][];
  onClose: () => void;
}) {
  const zone = useZoneSurface();
  const ref = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState<{ top: number; left: number } | null>(null);
  const count = groups.reduce((n, g) => n + g.length, 0);
  React.useLayoutEffect(() => {
    const r = anchor.current?.getBoundingClientRect();
    if (!r) return;
    const w = 224;
    const h = count * 36 + (groups.length - 1) * 9 + 8;
    const below = r.bottom + h + 8 < window.innerHeight;
    setPos({
      top: below ? r.bottom + 6 : Math.max(8, r.top - h - 6),
      left: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)),
    });
  }, [anchor, count, groups.length]);
  React.useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const down = (e: MouseEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t) || t.closest?.('[data-message-menu-toggle]')) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        anchor.current?.focus();
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = [
          ...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []),
        ];
        const i = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
        next?.focus();
        e.preventDefault();
      }
    };
    const scroll = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', onClose);
    document.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', onClose);
      document.removeEventListener('scroll', scroll, true);
    };
  }, [anchor, onClose]);
  if (!pos || typeof document === 'undefined') return null;
  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label="Message actions"
      data-testid="message-menu"
      {...zone}
      style={{
        ...zone.style,
        position: 'fixed',
        zIndex: 95,
        top: pos.top,
        left: pos.left,
        width: 224,
      }}
      className="rounded-lg border border-border bg-surface p-1 shadow-xl"
    >
      {groups.map((g, gi) => (
        <div key={gi} className={cn(gi > 0 && 'mt-1 border-t border-border pt-1')}>
          {g.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              aria-label={a.aria ?? a.label}
              data-testid={a.testId}
              onClick={() => {
                onClose();
                a.run();
              }}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-label hover:bg-surface-raised focus-visible:bg-surface-raised focus-visible:outline-none',
                a.danger ? 'text-danger' : 'text-text',
              )}
            >
              <a.icon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{a.label}</span>
            </button>
          ))}
        </div>
      ))}
    </div>,
    document.body,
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
  onMoreAvatar,
  onClose,
}: {
  anchor: React.RefObject<HTMLButtonElement | null>;
  onReact: (emoji: string) => void;
  /** Opens the full avatar reaction picker. */
  onMoreAvatar: () => void;
  onClose: () => void;
}) {
  const zone = useZoneSurface();
  const ref = React.useRef<HTMLDivElement>(null);
  const [full, setFull] = React.useState(false);
  const [pos, setPos] = React.useState<{ top: number; left: number; below: boolean } | null>(null);
  React.useLayoutEffect(() => {
    const r = anchor.current?.getBoundingClientRect();
    if (!r) return;
    // Two rows: emoji, then your avatar's quick reactions.
    const h = full ? 360 : 88;
    const w = full ? Math.min(352, window.innerWidth - 16) : 360;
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
    <div ref={ref} data-testid="reaction-popover" {...zone}>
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
          className="flex flex-col gap-0.5 rounded-3xl border border-border bg-surface p-1 shadow-xl"
        >
          <div className="flex items-center gap-0.5">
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
          <div className="flex items-center gap-0.5 border-t border-border pt-0.5 empty:hidden">
            <QuickAvatarReactions onReact={onReact} onMore={onMoreAvatar} />
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
