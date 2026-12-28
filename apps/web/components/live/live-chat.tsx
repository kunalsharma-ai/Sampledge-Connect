'use client';
import * as React from 'react';
import { Clock, MoreVertical, Pin, PinOff, Reply, Send, Smile, X } from 'lucide-react';
import {
  LIVE_COMMENT_MAX,
  LIVE_REACTIONS,
  type LiveComment,
  type LiveReaction,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  cn,
  useProfileOpener,
  useToast,
} from '@sampledge/ui';
import { liveError, type LiveRoom } from '@/lib/live';

export interface CommentActions {
  /** The host, and moderators with that right. */
  pin?(c: LiveComment | null): void;
  mute?(c: LiveComment): void;
  remove?(c: LiveComment): void;
  block(c: LiveComment): void;
  report(c: LiveComment): void;
}

/** What can be done about one comment, in a dialog so it works the same by touch and keyboard. */
function CommentMenu({
  c,
  me,
  room,
  actions,
  onReply,
  onClose,
}: {
  c: LiveComment;
  me: string;
  room: LiveRoom;
  actions: CommentActions;
  onReply: (c: LiveComment) => void;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const manages = !!room.live?.me.rights.includes('comments');
  const pinned = room.live?.pinned?.commentId === c.commentId;
  const mine = c.author.userId === me;
  const name = c.author.displayName;
  const items: [string, () => void, boolean?][] = [
    ['Reply', () => onReply(c)],
    ...(actions.pin
      ? ([[pinned ? 'Unpin' : 'Pin for everyone', () => actions.pin!(pinned ? null : c)]] as [
          string,
          () => void,
        ][])
      : []),
    ...(mine || manages
      ? ([
          [
            'Delete',
            () =>
              void room
                .unsay(c.commentId)
                .catch((e) => toast({ title: liveError(e), tone: 'danger' })),
          ],
        ] as [string, () => void][])
      : []),
  ];
  if (!mine && !c.isHost) {
    if (actions.mute) items.push(['Stop their comments', () => actions.mute!(c)]);
    if (actions.remove) items.push(['Remove from broadcast', () => actions.remove!(c)]);
  }
  if (!mine) {
    items.push(['Report comment', () => actions.report(c)]);
    if (!c.isHost) items.push([`Block ${name}`, () => actions.block(c), true]);
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={name} description={c.text} className="w-[min(380px,calc(100vw-2rem))]">
        <div className="flex flex-col gap-1.5">
          {items.map(([label, run, danger]) => (
            <Button
              key={label}
              variant="secondary"
              className={cn('justify-start', danger && 'text-danger')}
              onClick={() => {
                onClose();
                run();
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Comments over the video on small screens and beside it on wide ones. New ones scroll in only
 * while you are at the end, so reading older ones is never interrupted.
 */
export function LiveComments({
  room,
  me,
  actions,
  onReply,
  className,
}: {
  room: LiveRoom;
  me: string;
  actions: CommentActions;
  onReply: (c: LiveComment) => void;
  className?: string;
}) {
  const { live, comments } = room;
  const box = React.useRef<HTMLDivElement>(null);
  const atEnd = React.useRef(true);
  const [unseen, setUnseen] = React.useState(0);
  const last = room.waiting.at(-1)?.clientCommentId ?? comments.at(-1)?.commentId;
  const count = React.useRef(0);
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (atEnd.current) el.scrollTop = el.scrollHeight;
    else setUnseen((n) => n + Math.max(1, comments.length - count.current));
    count.current = comments.length;
    // Only something new at the end moves the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last]);
  const open = useProfileOpener();
  const [menu, setMenu] = React.useState<LiveComment | null>(null);
  if (!live) return null;
  return (
    <div className={cn('relative flex min-h-0 flex-col', className)}>
      {live.pinned ? (
        <div className="mb-2 flex items-start gap-2 rounded-xl bg-white/15 px-3 py-2 text-[13px] text-white backdrop-blur-sm">
          <Pin className="mt-0.5 size-3.5 shrink-0" aria-label="Pinned" />
          <span className="min-w-0 flex-1 break-words">
            <b>{live.pinned.author.displayName}</b> {live.pinned.text}
          </span>
          {actions.pin ? (
            <button
              type="button"
              aria-label="Unpin"
              onClick={() => actions.pin!(null)}
              className="rounded p-0.5 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
            >
              <PinOff className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
      ) : null}
      <div
        ref={box}
        role="log"
        aria-label="Comments"
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          if (atEnd.current) setUnseen(0);
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:outline-none [scrollbar-width:thin]"
      >
        {room.more ? (
          <button
            type="button"
            onClick={() => void room.loadMore().catch(() => undefined)}
            className="mx-auto mb-2 block rounded-full bg-white/10 px-3 py-1 text-[12px] text-white hover:bg-white/20"
          >
            Earlier comments
          </button>
        ) : null}
        <ul className="flex min-h-full flex-col justify-end gap-2">
          {comments.map((c) => (
            <li key={c.commentId} className="sc-live-in flex items-start gap-2 text-white">
              <button
                type="button"
                className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-white"
                aria-label={`Open ${c.author.displayName}'s profile`}
                onClick={() => open?.(c.author.userId)}
              >
                <Avatar
                  name={c.author.displayName}
                  src={c.author.avatarUrl}
                  size="xs"
                  profile={false}
                />
              </button>
              <div className="min-w-0 flex-1 [text-shadow:0_1px_2px_rgb(0_0_0/0.7)]">
                <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-white/75">
                  <span className="font-semibold text-white">{c.author.displayName}</span>
                  {c.isHost ? (
                    <span className="rounded bg-[#E0245E] px-1 text-[10px] font-bold uppercase text-white">
                      Host
                    </span>
                  ) : null}
                  {live.moderatorIds.includes(c.author.userId) ? (
                    <span className="rounded bg-[#15803D] px-1 text-[10px] font-bold uppercase text-white">
                      Moderator
                    </span>
                  ) : null}
                  <time dateTime={c.createdAt}>
                    {new Date(c.createdAt).toLocaleTimeString(undefined, { timeStyle: 'short' })}
                  </time>
                </p>
                {c.replyTo ? (
                  <p className="truncate border-s-2 border-white/50 ps-2 text-[12px] text-white/70">
                    {c.replyTo.name}: {c.replyTo.text}
                  </p>
                ) : null}
                <p className="whitespace-pre-wrap break-words text-[14px] leading-snug">{c.text}</p>
              </div>
              <button
                type="button"
                onClick={() => setMenu(c)}
                className="grid size-8 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
                aria-label={`More about ${c.author.displayName}'s comment`}
              >
                <MoreVertical className="size-4" aria-hidden />
              </button>
            </li>
          ))}
          {room.waiting.map((w) => (
            <li
              key={w.clientCommentId}
              className="flex items-start gap-2 text-white"
              data-testid="live-waiting"
            >
              <Clock className="mx-1 mt-0.5 size-4 shrink-0 text-white/75" aria-hidden />
              <div className="min-w-0 flex-1 [text-shadow:0_1px_2px_rgb(0_0_0/0.7)]">
                <p className="whitespace-pre-wrap break-words text-[14px] leading-snug text-white/75">
                  {w.text}
                </p>
                <p className={cn('text-[12px]', w.refused ? 'text-[#FFC2CF]' : 'text-white/75')}>
                  {w.refused ? `Not sent. ${w.refused}` : 'Sent when you are connected again'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => room.unwait(w.clientCommentId)}
                className="grid size-8 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
                aria-label="Don't send this comment"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </div>
      {unseen ? (
        <button
          type="button"
          onClick={() => {
            const el = box.current;
            if (el) el.scrollTop = el.scrollHeight;
          }}
          className="absolute bottom-2 start-1/2 -translate-x-1/2 rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-[#0b1220] shadow-lg rtl:translate-x-1/2"
        >
          {unseen} new
        </button>
      ) : null}
      {menu ? (
        <CommentMenu
          c={menu}
          me={me}
          room={room}
          actions={actions}
          onReply={onReply}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </div>
  );
}

export function LiveComposer({
  room,
  replyTo,
  onReplyDone,
}: {
  room: LiveRoom;
  replyTo: LiveComment | null;
  onReplyDone: () => void;
}) {
  const { live } = room;
  const { toast } = useToast();
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [tray, setTray] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (replyTo) input.current?.focus();
  }, [replyTo]);
  if (!live) return null;
  const off = !live.isHost && !live.allow.comments;
  const muted = !live.isHost && !!live.mutedUntil;
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try {
      await room.say(t, replyTo);
      setText('');
      onReplyDone();
    } catch (err) {
      toast({ title: liveError(err), tone: 'danger' });
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  };
  return (
    <div className="space-y-2">
      {replyTo ? (
        <p className="flex items-center gap-2 text-[12px] text-white/80">
          <Reply className="size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            Replying to {replyTo.author.displayName}: {replyTo.text}
          </span>
          <button
            type="button"
            aria-label="Don't reply"
            onClick={onReplyDone}
            className="rounded p-1 hover:bg-white/15"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <form onSubmit={(e) => void send(e)} className="relative min-w-0 flex-1">
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={LIVE_COMMENT_MAX}
            disabled={off || muted}
            aria-label="Write a comment"
            placeholder={
              off
                ? 'The host turned comments off'
                : muted
                  ? 'The host stopped your comments'
                  : live.slowModeSeconds && !live.isHost
                    ? `Comment (slow mode, every ${live.slowModeSeconds} s)`
                    : 'Say something nice'
            }
            className="h-11 w-full rounded-full border border-white/25 bg-black/40 ps-4 pe-12 text-[14px] text-white placeholder:text-white/60 focus-visible:border-white focus-visible:outline-none disabled:opacity-60"
            data-testid="live-comment-input"
          />
          <button
            type="submit"
            aria-label="Send comment"
            disabled={!text.trim() || busy}
            className="absolute end-1 top-1 grid size-9 place-items-center rounded-full bg-[#E0245E] text-white disabled:bg-white/15 disabled:text-white/50"
          >
            <Send className="size-4 rtl:-scale-x-100" aria-hidden />
          </button>
        </form>
        {live.allow.reactions && !live.isHost ? (
          <div className="relative flex items-center gap-1">
            <button
              type="button"
              aria-label="Send a heart"
              onClick={() => room.react('heart')}
              className="grid size-11 place-items-center rounded-full bg-white/15 text-[20px] transition-transform hover:bg-white/25 active:scale-90"
              data-testid="live-heart"
            >
              ❤️
            </button>
            <button
              type="button"
              aria-label="More reactions"
              aria-expanded={tray}
              onClick={() => setTray((v) => !v)}
              className="grid size-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25"
            >
              <Smile className="size-5" aria-hidden />
            </button>
            {tray ? (
              <div className="sc-live-in absolute bottom-14 end-0 grid grid-cols-4 gap-1 rounded-2xl border border-white/15 bg-[#141a2a] p-2 shadow-2xl">
                {LIVE_REACTIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    aria-label={r.label}
                    title={r.label}
                    onClick={() => room.react(r.id as LiveReaction)}
                    className="grid size-11 place-items-center rounded-xl text-[22px] transition-transform hover:bg-white/15 active:scale-90"
                  >
                    {r.emoji}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
