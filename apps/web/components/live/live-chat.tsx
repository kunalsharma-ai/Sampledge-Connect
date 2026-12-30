'use client';
import * as React from 'react';
import { isConnect } from '@/lib/connect-mode';
import {
  AtSign,
  Clock,
  ImagePlus,
  MoreVertical,
  Pin,
  PinOff,
  Plus,
  Reply,
  Send,
  Smile,
  SmilePlus,
  Sticker,
  X,
} from 'lucide-react';
import {
  LIVE_COMMENT_FILTERS,
  LIVE_COMMENT_MAX,
  LIVE_QUICK_REACTIONS,
  gifMessageFor,
  liveCommentAboutMe,
  liveCommentParts,
  liveCommentShown,
  liveCommentText,
  liveReactionLabel,
  liveTopReactions,
  type LiveComment,
  type LiveCommentFilter,
  type LiveCommentMedia,
  type LiveReaction,
  type NetworkPerson,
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
import { useGifConfig } from '@/lib/gifs';
import { liveError, useCommentPicture, useLiveApi, type LiveRoom } from '@/lib/live';
import { useNetwork } from '@/lib/network';
import { StickerArt } from '../creative/sticker';
import { withReadyLine } from '@sampledge/contracts';
import { ReadyButton, ReadyStrip } from '../ready-lines/ready-lines';
import { EmojiPicker } from '../workspace/emoji-picker';
import { GifMessageView } from '../workspace/gif-message';
import { GifPicker } from '../workspace/gif-picker';
import { smallCover } from './go-live';
import { ReactionTray, StickerTray } from './live-tray';
import { ReactionArt, useDismiss } from './live-ui';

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
      <DialogContent
        title={name}
        description={liveCommentText(c)}
        className="w-[min(380px,calc(100vw-2rem))]"
      >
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

function Picture({ liveId, m }: { liveId: string; m: LiveCommentMedia & { kind: 'picture' } }) {
  const { url, failed } = useCommentPicture(liveId, m.pictureId);
  const [large, setLarge] = React.useState(false);
  const ratio = Math.min(2, Math.max(0.6, m.width / m.height));
  return (
    <>
      <button
        type="button"
        onClick={() => setLarge(true)}
        disabled={!url}
        aria-label="Open the picture"
        className="block w-[min(210px,100%)] overflow-hidden rounded-xl bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
        style={{ aspectRatio: ratio }}
        data-testid="live-comment-picture"
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="Picture in the comment" className="size-full object-cover" />
        ) : failed ? (
          <span className="text-[12px] text-white/75">This picture isn’t available</span>
        ) : null}
      </button>
      {large && url ? (
        <Dialog open onOpenChange={(o) => !o && setLarge(false)}>
          <DialogContent title="Picture" className="w-[min(900px,calc(100vw-2rem))]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" className="mx-auto max-h-[72vh] max-w-full rounded-lg" />
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

function Media({ liveId, media: m }: { liveId: string; media: LiveCommentMedia }) {
  return (
    <div className="mt-1 max-w-[220px]">
      {m.kind === 'sticker' ? (
        <StickerArt spec={m.spec} size={104} />
      ) : m.kind === 'gif' ? (
        <GifMessageView gif={m.gif} attachments={[]} own={false} />
      ) : (
        <Picture liveId={liveId} m={m} />
      )}
    </div>
  );
}

/** The words, with the people named in them standing out. */
function Words({ text, mine }: { text: string; mine: string }) {
  return (
    <p className="whitespace-pre-wrap break-words text-[14px] leading-snug">
      {liveCommentParts(text).map((p, i) =>
        p.handle ? (
          <b
            key={i}
            className={cn(
              'font-semibold text-[#9CC9FF]',
              p.handle === mine && 'rounded bg-[#F9A825] px-1 text-[#1b1200] [text-shadow:none]',
            )}
          >
            {p.text}
          </b>
        ) : (
          p.text
        ),
      )}
    </p>
  );
}

const small =
  'grid size-8 shrink-0 place-items-center rounded-full text-white/75 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white';

/**
 * Comments over the video on small screens and beside it on wide ones. New ones scroll in only
 * while you are at the end, so reading older ones is never interrupted.
 */
export function LiveComments({
  room,
  me,
  actions,
  onReply,
  onAllEmoji,
  className,
}: {
  room: LiveRoom;
  me: { userId: string; handle: string };
  actions: CommentActions;
  onReply: (c: LiveComment) => void;
  /** Picks from the whole library for this comment. */
  onAllEmoji: (c: LiveComment) => void;
  className?: string;
}) {
  const { live, comments: all } = room;
  const { toast } = useToast();
  const [filter, setFilter] = React.useState<LiveCommentFilter>('all');
  const [reacting, setReacting] = React.useState<string | null>(null);
  const picks = React.useRef<HTMLParagraphElement>(null);
  useDismiss(!!reacting, picks, () => setReacting(null));
  const moderatorIds = live?.moderatorIds;
  const comments = React.useMemo(
    () =>
      filter === 'all'
        ? all
        : all.filter((c) => liveCommentShown(c, filter, { me, moderatorIds: moderatorIds ?? [] })),
    [all, filter, me, moderatorIds],
  );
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
  React.useLayoutEffect(() => {
    atEnd.current = true;
    setUnseen(0);
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [filter]);
  // A picture that has just loaded, or a turned phone: the newest stays in sight.
  const shown = !!live;
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new ResizeObserver(() => {
      if (atEnd.current) el.scrollTop = el.scrollHeight;
    });
    seen.observe(el);
    if (el.lastElementChild) seen.observe(el.lastElementChild);
    return () => seen.disconnect();
  }, [shown]);
  const open = useProfileOpener();
  const [menu, setMenu] = React.useState<LiveComment | null>(null);
  if (!live) return null;
  const mayReact = live.allow.reactions || live.isHost;
  const react = (c: LiveComment, k: LiveReaction) => {
    setReacting(null);
    void room.reactTo(c, k).catch((e) => toast({ title: liveError(e), tone: 'danger' }));
  };
  return (
    <div className={cn('relative flex min-h-0 flex-col', className)}>
      <div className="mb-2 hidden gap-1 lg:flex" role="group" aria-label="Show comments">
        {LIVE_COMMENT_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              'rounded-full px-2.5 py-1 text-[12px] font-medium focus-visible:outline-2 focus-visible:outline-white',
              filter === f.id
                ? 'bg-white/90 text-[#0b1220]'
                : 'text-white/75 hover:bg-white/15 hover:text-white',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      {live.pinned ? (
        <div
          className="mb-2 flex items-start gap-2 rounded-xl bg-[#3a2a08]/85 px-3 py-2 text-[13px] text-white ring-1 ring-[#F9A825]/50 backdrop-blur-sm"
          data-testid="live-pinned"
        >
          <Pin className="mt-0.5 size-3.5 shrink-0 text-[#F9C04A]" aria-label="Pinned" />
          <span className="line-clamp-3 min-w-0 flex-1 break-words">
            <b>{live.pinned.author.displayName}</b> {liveCommentText(live.pinned)}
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
        <ul className="flex min-h-full flex-col justify-end gap-1">
          {!comments.length && !room.waiting.length ? (
            <li className="m-auto max-w-56 py-6 text-center text-[13px] text-white/75 max-lg:hidden">
              {filter === 'all'
                ? live.allow.comments
                  ? 'No comments yet. Say hello and start the conversation.'
                  : 'Comments are off for this broadcast.'
                : 'Nothing here yet.'}
            </li>
          ) : null}
          {comments.map((c) => {
            const reacts = liveTopReactions(c.reacts ?? {}, 5);
            const about = liveCommentAboutMe(c, me);
            return (
              <li
                key={c.commentId}
                className={cn(
                  'sc-live-in group/comment flex items-start gap-2 rounded-xl px-1.5 py-1 text-white lg:hover:bg-white/5',
                  about && 'bg-[#F9A825]/15 ring-1 ring-[#F9A825]/40',
                )}
                data-testid="live-comment"
              >
                <button
                  type="button"
                  className="mt-0.5 shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-white"
                  aria-label={`Open ${c.author.displayName}'s profile`}
                  onClick={() => open?.(c.author.userId)}
                >
                  <Avatar
                    name={c.author.displayName}
                    who={c.author.userId}
                    src={c.author.avatarUrl}
                    size="xs"
                    profile={false}
                  />
                </button>
                <div className="min-w-0 flex-1 [text-shadow:0_1px_2px_rgb(0_0_0/0.7)]">
                  <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-white/75">
                    <span className="font-semibold text-white">{c.author.displayName}</span>
                    {c.isHost ? (
                      <span className="rounded bg-[#D81B4A] px-1 text-[10px] font-bold uppercase text-white">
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
                    <p className="truncate border-s-2 border-white/50 ps-2 text-[12px] text-white/75">
                      {c.replyTo.name}: {c.replyTo.text}
                    </p>
                  ) : null}
                  {c.text ? <Words text={c.text} mine={me.handle.toLowerCase()} /> : null}
                  {c.media ? <Media liveId={live.liveId} media={c.media} /> : null}
                  {reacts.length ? (
                    <p className="mt-1 flex flex-wrap gap-1">
                      {reacts.map(([k, n]) => (
                        <button
                          key={k}
                          type="button"
                          disabled={!mayReact}
                          aria-pressed={c.myReact === k}
                          aria-label={`${liveReactionLabel(k)}, ${n}`}
                          onClick={() => react(c, k)}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[12px] font-semibold tabular-nums ring-1 focus-visible:outline-2 focus-visible:outline-white',
                            c.myReact === k
                              ? 'bg-[#D81B4A]/45 ring-[#ff8aa8]'
                              : 'bg-white/15 ring-transparent hover:bg-white/25',
                          )}
                        >
                          <ReactionArt kind={k} size={14} /> {n}
                        </button>
                      ))}
                    </p>
                  ) : null}
                  {reacting === c.commentId ? (
                    <p
                      ref={picks}
                      className="mt-1 flex w-fit items-center gap-0.5 rounded-full bg-[#1a2238] p-1 shadow-lg ring-1 ring-white/15"
                      role="group"
                      aria-label="Your reaction"
                    >
                      {LIVE_QUICK_REACTIONS.map((k) => (
                        <button
                          key={k}
                          type="button"
                          aria-label={liveReactionLabel(k)}
                          onClick={() => react(c, k)}
                          className="grid size-8 place-items-center rounded-full transition-transform hover:scale-125 focus-visible:outline-2 focus-visible:outline-white motion-reduce:transition-none"
                        >
                          <ReactionArt kind={k} size={22} />
                        </button>
                      ))}
                      <button
                        type="button"
                        aria-label="Another emoji"
                        data-live-tray=""
                        onClick={() => {
                          setReacting(null);
                          onAllEmoji(c);
                        }}
                        className="grid size-8 place-items-center rounded-full bg-white/15 hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white"
                      >
                        <Plus className="size-4" aria-hidden />
                      </button>
                    </p>
                  ) : null}
                </div>
                <span className="flex shrink-0 transition-opacity lg:pointer-fine:opacity-0 lg:pointer-fine:group-focus-within/comment:opacity-100 lg:pointer-fine:group-hover/comment:opacity-100">
                  {mayReact ? (
                    <button
                      type="button"
                      onClick={() => setReacting((v) => (v === c.commentId ? null : c.commentId))}
                      data-live-tray=""
                      aria-expanded={reacting === c.commentId}
                      aria-label={`React to ${c.author.displayName}'s comment`}
                      className={small}
                      data-testid="live-comment-react"
                    >
                      <SmilePlus className="size-4" aria-hidden />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onReply(c)}
                    aria-label={`Reply to ${c.author.displayName}`}
                    className={cn(small, 'hidden lg:grid')}
                  >
                    <Reply className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMenu(c)}
                    className={small}
                    aria-label={`More about ${c.author.displayName}'s comment`}
                  >
                    <MoreVertical className="size-4" aria-hidden />
                  </button>
                </span>
              </li>
            );
          })}
          {room.waiting.map((w) => (
            <li
              key={w.clientCommentId}
              className="flex items-start gap-2 px-1.5 text-white"
              data-testid="live-waiting"
            >
              <Clock className="mx-1 mt-0.5 size-4 shrink-0 text-white/75" aria-hidden />
              <div className="min-w-0 flex-1 [text-shadow:0_1px_2px_rgb(0_0_0/0.7)]">
                <p className="whitespace-pre-wrap break-words text-[14px] leading-snug text-white/75">
                  {liveCommentText(w)}
                </p>
                <p className={cn('text-[12px]', w.refused ? 'text-[#FFC2CF]' : 'text-white/75')}>
                  {w.refused ? `Not sent. ${w.refused}` : 'Sent when you are connected again'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => room.unwait(w.clientCommentId)}
                className={small}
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
          me={me.userId}
          room={room}
          actions={actions}
          onReply={onReply}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </div>
  );
}

/** "@pri" just before the cursor. */
const NAMING = /(^|\s)@([\p{L}\p{N}._-]{0,40})$/u;

export function LiveComposer({
  room,
  people,
  replyTo,
  onReplyDone,
  emojiFor,
  onEmojiFor,
}: {
  room: LiveRoom;
  /** Who can be named with @: the people in the conversation. */
  people: NetworkPerson[];
  replyTo: LiveComment | null;
  onReplyDone: () => void;
  /** The library is open to react to this comment. */
  emojiFor: LiveComment | null;
  onEmojiFor: (c: LiveComment | null) => void;
}) {
  const { live } = room;
  const { toast } = useToast();
  const api = useLiveApi();
  const offline = !useNetwork().online;
  const gifs = useGifConfig();
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [open, setOpen] = React.useState<'emoji' | 'react' | 'reactAll' | 'sticker' | 'gif' | null>(
    null,
  );
  const [ideas, setIdeas] = React.useState(false);
  const [picture, setPicture] = React.useState<{ blob: Blob; url: string } | null>(null);
  const [naming, setNaming] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const file = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (replyTo) input.current?.focus();
  }, [replyTo]);
  const url = picture?.url;
  React.useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const close = React.useCallback(() => {
    setOpen(null);
    onEmojiFor(null);
  }, [onEmojiFor]);
  if (!live) return null;
  const off = !live.isHost && !live.allow.comments;
  const muted = !live.isHost && !!live.mutedUntil;
  const blocked = off || muted;
  // SampConnect in a panel: words, emoji and reactions. Its chats have no stickers, GIFs or pictures from here either.
  const media = !isConnect() && (live.isHost || live.allow.media);
  const tell = (e: unknown) =>
    toast({
      title: e instanceof Error && !('error' in e) ? e.message : liveError(e),
      tone: 'danger',
    });
  const post = async (t: string, m: LiveCommentMedia | null) => {
    setBusy(true);
    try {
      await room.say(t, replyTo, m);
      onReplyDone();
      return true;
    } catch (err) {
      tell(err);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if ((!t && !picture) || busy) return;
    let m: LiveCommentMedia | null = null;
    if (picture) {
      setBusy(true);
      try {
        const bmp = await createImageBitmap(picture.blob);
        const { pictureId } = await api.upload<{ pictureId: string }>(
          `/${live.liveId}/pictures`,
          picture.blob,
        );
        m = { kind: 'picture', pictureId, width: bmp.width, height: bmp.height };
      } catch (err) {
        tell(err);
        setBusy(false);
        return;
      }
    }
    if (await post(t, m)) {
      setText('');
      setNaming(null);
      setPicture(null);
    }
    input.current?.focus();
  };
  const take = (f: File | undefined | null) => {
    if (f)
      void smallCover(f)
        .then((blob) => setPicture({ blob, url: URL.createObjectURL(blob) }))
        .catch(tell);
  };
  const write = (v: string) => {
    setText(v);
    const at = input.current?.selectionStart ?? v.length;
    setNaming(NAMING.exec(v.slice(0, at))?.[2]?.toLowerCase() ?? null);
  };
  const insert = (what: string, instead?: RegExp) => {
    const el = input.current;
    const at = el?.selectionStart ?? text.length;
    const before = instead ? text.slice(0, at).replace(instead, '$1') : text.slice(0, at);
    const next = (before + what + text.slice(el?.selectionEnd ?? at)).slice(0, LIVE_COMMENT_MAX);
    setText(next);
    requestAnimationFrame(() => {
      el?.focus();
      const to = Math.min(next.length, before.length + what.length);
      el?.setSelectionRange(to, to);
    });
  };
  const named =
    naming === null
      ? []
      : people
          .filter((p) => `${p.displayName} ${p.handle}`.toLowerCase().includes(naming))
          .slice(0, 5);
  const name = (p: NetworkPerson) => {
    insert(`@${p.handle} `, NAMING);
    setNaming(null);
  };
  const toggle = (what: NonNullable<typeof open>) => {
    onEmojiFor(null);
    setOpen((v) => (v === what ? null : what));
  };
  const tool =
    'grid size-9 shrink-0 place-items-center rounded-full text-white/85 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40 [&_svg]:size-[19px]';
  const picker = 'bottom-full left-0 mb-2 w-full max-w-none';
  return (
    <div className="relative space-y-2">
      {emojiFor || open === 'emoji' || open === 'reactAll' ? (
        <EmojiPicker
          key={emojiFor ? 'for' : open}
          className={picker}
          onClose={close}
          onPick={(e) => {
            if (emojiFor) {
              void room.reactTo(emojiFor, e).catch(tell);
              close();
            } else if (open === 'reactAll') room.react(e);
            else insert(e);
          }}
        />
      ) : open === 'react' ? (
        <ReactionTray onPick={room.react} onAll={() => setOpen('reactAll')} onClose={close} />
      ) : open === 'sticker' ? (
        <StickerTray
          onClose={close}
          onPick={(spec) => {
            close();
            void post('', { kind: 'sticker', spec });
          }}
        />
      ) : open === 'gif' && gifs ? (
        <div className="[&>div]:!w-full [&>div]:max-lg:!z-[60]">
          <GifPicker
            config={gifs}
            offline={offline}
            onClose={close}
            onSend={(item, caption) =>
              void post(caption.slice(0, LIVE_COMMENT_MAX), {
                kind: 'gif',
                gif: gifMessageFor(item) as Extract<LiveCommentMedia, { kind: 'gif' }>['gif'],
              })
            }
          />
        </div>
      ) : null}
      {named.length ? (
        <ul
          className="absolute inset-x-0 bottom-full z-20 mb-2 overflow-hidden rounded-xl border border-border bg-surface shadow-2xl"
          aria-label="People to name"
          data-testid="live-mentions"
        >
          {named.map((p) => (
            <li key={p.userId}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => name(p)}
                className="flex w-full items-center gap-2 px-3 py-2 text-start hover:bg-surface-raised focus-visible:bg-surface-raised"
              >
                <Avatar
                  name={p.displayName}
                  who={p.userId}
                  src={p.avatarUrl}
                  size="xs"
                  profile={false}
                />
                <span className="min-w-0 flex-1 truncate text-[13px] text-text">
                  {p.displayName} <span className="text-text-muted">@{p.handle}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {replyTo ? (
        <p className="flex items-center gap-2 rounded-lg bg-white/10 px-2.5 py-1.5 text-[12px] text-white/85">
          <Reply className="size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            Replying to {replyTo.author.displayName}: {liveCommentText(replyTo)}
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
      {picture ? (
        <div className="relative w-fit" data-testid="live-picture-draft">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={picture.url}
            alt="Your picture"
            className="h-20 max-w-48 rounded-lg object-cover"
          />
          <button
            type="button"
            aria-label="Remove the picture"
            onClick={() => setPicture(null)}
            className="absolute -end-2 -top-2 rounded-full bg-white p-1 text-[#0b1220] shadow"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      ) : null}
      {ideas && !blocked ? (
        <ReadyStrip
          dark
          place="group"
          onPick={(line, lines) => {
            setText((now) => withReadyLine(now, line, lines).slice(0, LIVE_COMMENT_MAX));
            input.current?.focus();
          }}
          onSend={async (line) => {
            if (await post(line, null)) setIdeas(false);
          }}
          onClose={() => setIdeas(false)}
        />
      ) : null}
      <div className="flex items-center gap-0.5">
        {blocked ? null : (
          <ReadyButton open={ideas} onToggle={() => setIdeas((o) => !o)} className={tool} />
        )}
        {media && !blocked ? (
          <>
            <button
              type="button"
              aria-label="Stickers"
              title="Stickers"
              aria-expanded={open === 'sticker'}
              data-live-tray=""
              onClick={() => toggle('sticker')}
              className={tool}
              data-testid="live-sticker"
            >
              <Sticker aria-hidden />
            </button>
            {gifs?.enabled && gifs.provider ? (
              <button
                type="button"
                aria-label="GIFs"
                title="GIFs"
                aria-expanded={open === 'gif'}
                data-gif-toggle=""
                onClick={() => toggle('gif')}
                className={tool}
                data-testid="live-gif"
              >
                <span className="rounded border-[1.5px] border-current px-0.5 text-[10px] font-extrabold leading-tight">
                  GIF
                </span>
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Add a picture"
              title="Add a picture"
              onClick={() => file.current?.click()}
              className={tool}
              data-testid="live-picture"
            >
              <ImagePlus aria-hidden />
            </button>
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                take(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </>
        ) : null}
        {!blocked && live.isHost ? (
          <button
            type="button"
            aria-label="Name somebody"
            title="Name somebody"
            onClick={() => {
              insert('@');
              setNaming('');
            }}
            className={tool}
          >
            <AtSign aria-hidden />
          </button>
        ) : null}
        {live.allow.reactions && !live.isHost ? (
          <span
            className="ms-auto flex items-center rounded-full bg-white/10 p-0.5"
            role="group"
            aria-label="Send a reaction"
          >
            {LIVE_QUICK_REACTIONS.slice(0, 5).map((k) => (
              <button
                key={k}
                type="button"
                aria-label={liveReactionLabel(k)}
                title={liveReactionLabel(k)}
                onClick={() => room.react(k)}
                className="grid size-8 place-items-center rounded-full transition-transform hover:scale-125 focus-visible:outline-2 focus-visible:outline-white active:scale-90 motion-reduce:transition-none"
                data-testid={`live-react-${k}`}
              >
                <ReactionArt kind={k} size={23} />
              </button>
            ))}
            <button
              type="button"
              aria-label="More reactions"
              title="More reactions"
              aria-expanded={open === 'react'}
              data-live-tray=""
              onClick={() => toggle('react')}
              className="grid size-8 place-items-center rounded-full text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
              data-testid="live-more-reactions"
            >
              <Plus className="size-[18px]" aria-hidden />
            </button>
          </span>
        ) : null}
      </div>
      <form onSubmit={(e) => void send(e)} className="relative">
        <button
          type="button"
          aria-label="Emoji"
          aria-expanded={open === 'emoji'}
          disabled={blocked}
          data-emoji-toggle=""
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => toggle('emoji')}
          className="absolute start-1 top-1 grid size-9 place-items-center rounded-full text-white/85 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40"
          data-testid="live-emoji"
        >
          <Smile className="size-5" aria-hidden />
        </button>
        <input
          ref={input}
          value={text}
          onChange={(e) => write(e.target.value)}
          onPaste={(e) => {
            const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/'));
            if (!f || !media) return;
            e.preventDefault();
            take(f);
          }}
          onKeyDown={(e) => {
            if (!named.length) return;
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              name(named[0]!);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setNaming(null);
            }
          }}
          maxLength={LIVE_COMMENT_MAX}
          disabled={blocked}
          aria-label="Write a comment"
          autoComplete="off"
          placeholder={
            off
              ? 'The host turned comments off'
              : muted
                ? 'The host stopped your comments'
                : live.slowModeSeconds && !live.isHost
                  ? `Comment (slow mode, every ${live.slowModeSeconds} s)`
                  : live.isHost
                    ? 'Talk to your viewers'
                    : 'Say something nice'
          }
          className="h-11 w-full rounded-full border border-white/25 bg-black/45 pe-12 ps-11 text-[14px] text-white placeholder:text-white/65 focus-visible:border-white focus-visible:outline-none disabled:opacity-60"
          data-testid="live-comment-input"
        />
        <button
          type="submit"
          aria-label="Send comment"
          disabled={(!text.trim() && !picture) || busy}
          className="absolute end-1 top-1 grid size-9 place-items-center rounded-full bg-[#D81B4A] text-white disabled:bg-white/15 disabled:text-white/60"
        >
          <Send className="size-4 rtl:-scale-x-100" aria-hidden />
        </button>
      </form>
    </div>
  );
}
