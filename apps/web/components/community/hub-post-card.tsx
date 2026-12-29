'use client';
import * as React from 'react';
import {
  Award,
  Ban,
  BookOpen,
  Bookmark,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  Flag,
  HeartHandshake,
  HelpCircle,
  Lightbulb,
  Link2,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  PencilLine,
  PartyPopper,
  Pin,
  PinOff,
  Repeat2,
  Rocket,
  RotateCcw,
  Siren,
  ThumbsUp,
  Trash2,
  Vote,
  FolderKanban,
  type LucideIcon,
} from 'lucide-react';
import {
  SOCIAL_PLATFORM_BY_ID,
  HUB_CHEER_KINDS,
  HUB_POST_KIND_INFO,
  HUB_REACTIONS,
  SAFETY_REPORT_REASONS,
  SAFETY_REPORT_REASON_LABELS,
  compactCount,
  hubAnnouncement,
  hubReaction,
  notificationLink,
  type HubFile,
  type HubPost,
  type HubPostAction,
  type HubPostKind,
  type HubReaction,
  type SafetyReportReason,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, PersonLink, Textarea, cn } from '@sampledge/ui';
import { useHubActions, type HubFocus } from '@/lib/community-hub';
import { toApiUrl } from '@/lib/config';
import { shortAgo } from '@/lib/posts';
import { formatBytes } from '@/lib/uploads';
import { ConfirmDialog } from '../games/confirm-dialog';
import { Clamp, MenuItem, PopMenu } from '../posts/bits';
import { MediaUnavailable } from '../posts/media';
import { PlatformMark } from '../publishing/platform-ui';
import { ImageLightbox } from '../profile/profile-cover';
import { AnnouncementFoot, AnnouncementLine, ReadersDialog, dayTime } from './hub-announcements';
import { HubComments } from './hub-comments';
import { PostEvent } from './hub-events';
import { IdeaBlock } from './hub-idea';
import { LibraryForm } from './hub-library';
import { LimitDialog, TakeAwayDialog } from './hub-moderate';
import { CARD, ChannelIcon, HubInfo, HubText, PersonFace, count, useRun } from './hub-ui';

export const KIND_ICON: Record<HubPostKind, LucideIcon> = {
  update: PencilLine,
  question: HelpCircle,
  poll: Vote,
  project: FolderKanban,
  achievement: Award,
  appreciation: HeartHandshake,
  event: CalendarDays,
  notice: Megaphone,
  idea: Lightbulb,
  launch: Rocket,
  milestone: Flag,
  celebration: PartyPopper,
};

export interface PostHandlers {
  go: (f: HubFocus) => void;
  onEdit: (p: HubPost) => void;
  onRepost: (p: HubPost) => void;
  /** The server's newest copy, or null when the post is gone. */
  onChange: (id: string, p: HubPost | null) => void;
  onSeen?: (id: string) => void;
}

const isPicture = (f: HubFile) => /^(image|video)\//.test(f.mimeType);

function Picture({
  file,
  className,
  onOpen,
}: {
  file: HubFile;
  className?: string;
  onOpen: () => void;
}) {
  const [failed, setFailed] = React.useState(false);
  const src = file.url ? toApiUrl(file.url) : null;
  React.useEffect(() => setFailed(false), [src]);
  if (!src || failed)
    return (
      <MediaUnavailable
        kind={file.mimeType.startsWith('video/') ? 'video' : 'photo'}
        href={src ?? ''}
        onRetry={() => setFailed(false)}
        className={className}
      />
    );
  if (file.mimeType.startsWith('video/'))
    return (
      <video
        src={src}
        controls
        preload="metadata"
        aria-label={file.alt || file.fileName}
        onError={() => setFailed(true)}
        className={cn('bg-black object-contain', className)}
      />
    );
  return (
    <button
      type="button"
      onClick={onOpen}
      className="contents"
      aria-label={file.alt || 'Open photo'}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={file.alt}
        loading="lazy"
        onError={() => setFailed(true)}
        className={cn('cursor-zoom-in object-cover', className)}
      />
    </button>
  );
}

/** Photos and videos side by side, a slider from five on; other files as rows. */
export function HubMedia({ files }: { files: HubFile[] }) {
  const [open, setOpen] = React.useState<HubFile | null>(null);
  const [at, setAt] = React.useState(0);
  const pictures = files.filter(isPicture);
  const rest = files.filter((f) => !isPicture(f));
  const n = pictures.length;
  const shown = pictures[Math.min(at, n - 1)];
  return (
    <>
      {n === 1 ? (
        <Picture
          file={pictures[0]!}
          className="max-h-[560px] w-full rounded-xl"
          onOpen={() => setOpen(pictures[0]!)}
        />
      ) : n > 1 && n < 5 ? (
        <div className="grid grid-cols-2 gap-1 overflow-hidden rounded-xl">
          {pictures.map((f, i) => (
            <Picture
              key={f.attachmentId}
              file={f}
              className={cn('h-52 w-full sm:h-64', n === 3 && i === 0 && 'col-span-2')}
              onOpen={() => setOpen(f)}
            />
          ))}
        </div>
      ) : shown ? (
        <div className="relative overflow-hidden rounded-xl bg-black">
          <Picture
            key={shown.attachmentId}
            file={shown}
            className="h-[420px] w-full !object-contain"
            onOpen={() => setOpen(shown)}
          />
          <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-meta text-white">
            {at + 1}/{n}
          </span>
          {(
            [
              [-1, 'Previous', ChevronLeft, 'left-2'],
              [1, 'Next', ChevronRight, 'right-2'],
            ] as const
          ).map(([step, label, Icon, side]) =>
            pictures[at + step] ? (
              <button
                key={label}
                type="button"
                aria-label={label}
                onClick={() => setAt(at + step)}
                className={cn(
                  'absolute top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 text-black shadow',
                  side,
                )}
              >
                <Icon className="size-4" />
              </button>
            ) : null,
          )}
        </div>
      ) : null}
      {rest.map((f) => (
        <a
          key={f.attachmentId}
          href={f.url ? `${toApiUrl(f.url)}&download=1` : undefined}
          aria-disabled={!f.url}
          className="flex items-center gap-3 rounded-xl border border-border bg-surface-raised px-3 py-2.5 hover:border-border-strong"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <FileText className="size-5" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-label text-text">{f.fileName}</span>
            <span className="block text-meta text-text-subtle">
              {f.url ? formatBytes(f.sizeBytes) : 'This file is no longer available'}
            </span>
          </span>
        </a>
      ))}
      <ImageLightbox
        src={open?.url ? toApiUrl(open.url) : null}
        title={open?.alt || open?.fileName || 'Photo'}
        open={!!open}
        onOpenChange={(o) => !o && setOpen(null)}
      />
    </>
  );
}

function Poll({ post, onVote }: { post: HubPost; onVote: (choices: number[]) => Promise<void> }) {
  const poll = post.poll!;
  const [pick, setPick] = React.useState(poll.mine);
  const [busy, setBusy] = React.useState(false);
  const mine = poll.mine.join();
  React.useEffect(() => setPick(mine ? mine.split(',').map(Number) : []), [mine]);
  const results = poll.options[0]?.votes !== null && poll.options.length > 0;
  const [again, setAgain] = React.useState(false);
  const choosing = !poll.closed && post.can.react && (!results || again);
  const left = poll.closesAt ? new Date(poll.closesAt) : null;
  const send = async (choices: number[]) => {
    setBusy(true);
    await onVote(choices);
    setBusy(false);
    setAgain(false);
  };
  return (
    <div className="space-y-2" data-testid="hub-poll">
      {poll.options.map((o, i) => {
        const share =
          o.votes !== null && poll.voters ? Math.round((o.votes / poll.voters) * 100) : 0;
        const on = pick.includes(i);
        return choosing ? (
          <button
            key={i}
            type="button"
            role={poll.multiple ? 'checkbox' : 'radio'}
            aria-checked={on}
            disabled={busy}
            onClick={() => {
              if (!poll.multiple) return void send([i]);
              setPick(on ? pick.filter((x) => x !== i) : [...pick, i]);
            }}
            className={cn(
              'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-label text-text transition-colors hover:border-accent',
              on ? 'border-accent bg-accent-soft' : 'border-border',
            )}
          >
            <span
              className={cn(
                'size-4 shrink-0 border-2',
                poll.multiple ? 'rounded-[5px]' : 'rounded-full',
                on ? 'border-accent bg-accent' : 'border-border-strong',
              )}
            />
            {o.text}
          </button>
        ) : (
          <div
            key={i}
            className="relative overflow-hidden rounded-xl border border-border px-3 py-2.5"
          >
            <span
              aria-hidden
              className={cn(
                'absolute inset-y-0 left-0 transition-[width] duration-500',
                poll.mine.includes(i) ? 'bg-accent/25' : 'bg-surface-raised',
              )}
              style={{ width: `${share}%` }}
            />
            <span className="relative flex justify-between gap-3 text-label text-text">
              <span className="min-w-0 break-words">
                {o.text}
                {poll.mine.includes(i) ? (
                  <span className="ml-2 text-meta text-accent">Your vote</span>
                ) : null}
              </span>
              <span className="shrink-0 font-semibold">{o.votes === null ? '' : `${share}%`}</span>
            </span>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-text-subtle">
        <span>{count(poll.voters, 'person voted', 'people voted')}</span>
        <span>
          {poll.closed
            ? 'Closed'
            : left
              ? `Open until ${left.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
              : 'Open'}
        </span>
        {choosing && poll.multiple ? (
          <Button size="sm" disabled={!pick.length || busy} onClick={() => void send(pick)}>
            Vote
          </Button>
        ) : null}
        {!poll.closed && results && !again && post.can.react ? (
          <button
            type="button"
            className="text-accent hover:underline"
            onClick={() => setAgain(true)}
          >
            Change vote
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ReactButton({
  post,
  mine,
  onReact,
}: {
  post: HubPost;
  mine: HubReaction | null;
  onReact: (r: HubReaction | null) => void;
}) {
  const now = hubReaction(mine);
  const [open, setOpen] = React.useState(false);
  const wait = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const later = (o: boolean) => {
    if (wait.current) clearTimeout(wait.current);
    wait.current = setTimeout(() => setOpen(o), o ? 350 : 250);
  };
  React.useEffect(() => () => void (wait.current && clearTimeout(wait.current)), []);
  return (
    <div
      className="relative flex-1"
      onPointerEnter={(e) => e.pointerType === 'mouse' && later(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && later(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setOpen(true);
        }
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <ActionButton
        disabled={!post.can.react}
        pressed={!!mine}
        label={now ? now.label : 'Like'}
        onClick={() => onReact(mine ? null : 'like')}
        onLongPress={() => setOpen(true)}
        icon={
          now ? (
            <span key={now.id} className="sc-hub-pop text-[17px] leading-none" aria-hidden>
              {now.emoji}
            </span>
          ) : (
            <ThumbsUp className="size-[18px]" aria-hidden />
          )
        }
      />
      {open && post.can.react ? (
        <ReactionBar
          mine={mine}
          onPick={(r) => {
            setOpen(false);
            onReact(r);
          }}
        />
      ) : null}
    </div>
  );
}

/** Every reaction in one row above what is reacted to; it fits the narrowest phone. */
export function ReactionBar({
  mine,
  onPick,
}: {
  mine: HubReaction | null;
  onPick: (r: HubReaction | null) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Reactions"
      className="sc-hub-in absolute bottom-full left-0 z-30 mb-1 flex rounded-full border border-border bg-surface p-1.5 shadow-lg"
    >
      {HUB_REACTIONS.map((r) => (
        <button
          key={r.id}
          type="button"
          title={r.label}
          aria-label={r.label}
          aria-pressed={mine === r.id}
          onClick={() => onPick(mine === r.id ? null : r.id)}
          className={cn(
            'flex size-8 items-center justify-center rounded-full text-[19px] transition-transform hover:-translate-y-1 hover:scale-125 focus-visible:ring-2 focus-visible:ring-accent min-[440px]:size-10 min-[440px]:text-[22px]',
            mine === r.id && 'bg-accent-soft',
          )}
        >
          {r.emoji}
        </button>
      ))}
    </div>
  );
}

function ActionButton({
  icon,
  label,
  pressed,
  onClick,
  onLongPress,
  ...rest
}: {
  icon: React.ReactNode;
  label: string;
  pressed?: boolean;
  onLongPress?: () => void;
  onClick: () => void;
} & Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, 'disabled' | 'aria-expanded'>) {
  const hold = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = React.useRef(false);
  const stop = () => void (hold.current && clearTimeout(hold.current));
  return (
    <button
      type="button"
      {...rest}
      aria-pressed={pressed}
      onPointerDown={(e) => {
        held.current = false;
        if (onLongPress && e.pointerType !== 'mouse')
          hold.current = setTimeout(() => {
            held.current = true;
            onLongPress();
          }, 400);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => held.current && e.preventDefault()}
      onClick={() => !held.current && onClick()}
      className={cn(
        'flex h-10 w-full flex-1 select-none items-center justify-center gap-2 rounded-lg text-label transition-colors hover:bg-surface-raised disabled:opacity-45',
        pressed ? 'text-accent' : 'text-text-muted',
      )}
    >
      {icon}
      <span className="max-[420px]:sr-only">{label}</span>
    </button>
  );
}

/** The post another one shares, without its own buttons. */
export function QuotedPost({ post, go }: { post: HubPost; go: (f: HubFocus) => void }) {
  return (
    <div className="space-y-2 rounded-xl border border-border p-3">
      <div className="flex items-center gap-2 text-meta text-text-subtle">
        <PersonFace person={post.author} size="xs" />
        <PersonLink
          userId={post.author.userId}
          name={post.author.name}
          className="truncate font-medium text-text"
        />
        <span className="shrink-0">· {shortAgo(post.publishedAt ?? post.createdAt)}</span>
      </div>
      {post.title ? <p className="text-label text-text">{post.title}</p> : null}
      {post.text ? (
        <Clamp lines={4}>
          <HubText
            text={post.text}
            mentions={post.mentions}
            channels={post.channels}
            go={go}
            className="text-label font-normal text-text"
          />
        </Clamp>
      ) : null}
      <HubMedia files={post.media} />
      <button
        type="button"
        onClick={() => go({ view: 'post', postId: post.postId })}
        className="text-meta font-medium text-accent hover:underline"
      >
        Open the original in {post.channel.name}
      </button>
    </div>
  );
}

/** One post in a feed, on its own page or in the reported list (then without buttons). */
export function HubPostCard({
  post,
  handlers,
  inChannel,
  openComments,
  commentId,
  readOnly,
}: {
  post: HubPost;
  handlers: PostHandlers;
  /** Already on the channel's page: its name would only repeat. */
  inChannel?: boolean;
  openComments?: boolean;
  commentId?: string | null;
  readOnly?: boolean;
}) {
  const act = useHubActions();
  const run = useRun();
  const { go, onChange, onSeen } = handlers;
  const [comments, setComments] = React.useState(!!openComments);
  const canKeep = React.useContext(HubInfo).library && post.can.keep;
  const [ask, setAsk] = React.useState<
    'delete' | 'report' | 'readers' | 'hide' | 'remove' | 'limit' | 'keep' | null
  >(null);
  const [draft, setDraft] = React.useState<{ reaction: HubReaction | null; saved: boolean } | null>(
    null,
  );
  React.useEffect(() => setDraft(null), [post]);
  const me = draft ?? post.me;

  const ref = React.useRef<HTMLElement>(null);
  const track = !!onSeen && !post.me.mine && post.status === 'published';
  React.useEffect(() => {
    if (!track || !ref.current) return;
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        onSeen!(post.postId);
        io.disconnect();
      },
      { threshold: 0.5 },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [track, onSeen, post.postId]);

  const engage = async (
    b: Parameters<typeof act.engage>[1],
    next: Partial<NonNullable<typeof draft>>,
    fail: string,
    ok?: string,
  ) => {
    setDraft({ reaction: me.reaction, saved: me.saved, ...next });
    const done = await run(
      act.engage(post.postId, b).then((p) => p && onChange(p.postId, p)),
      fail,
      ok,
    );
    if (!done) setDraft(null);
  };
  const react = (r: HubReaction | null) =>
    void engage({ reaction: r }, { reaction: r }, 'Couldn’t react');

  const moderate = (b: HubPostAction, ok: string) =>
    run(
      act.moderatePost(post.postId, b).then((p) => onChange(p.postId, p)),
      'Couldn’t do that',
      ok,
    );

  const Kind = KIND_ICON[post.kind];
  const cheer = HUB_CHEER_KINDS.includes(post.kind);
  const tone = post.announcement && hubAnnouncement(post.announcement.category).tone;
  const shift = Number(!!me.reaction) - Number(!!post.me.reaction);
  const reactions = post.counts.reactions + shift;
  const top = Object.entries(post.counts.byReaction)
    .filter(([, n]) => n)
    .sort((a, b) => b[1]! - a[1]!)
    .map(([k]) => k as HubReaction);
  if (me.reaction && !top.includes(me.reaction)) top.unshift(me.reaction);
  const link = async () =>
    navigator.clipboard.writeText(
      window.location.origin + notificationLink({ type: 'work', hubPostId: post.postId }),
    );

  return (
    <article
      ref={ref}
      data-testid="hub-post"
      aria-label={`${HUB_POST_KIND_INFO[post.kind].label} by ${post.author.name}`}
      className={cn(
        CARD,
        'sc-hub-in',
        cheer && 'sc-hub-cheer',
        tone === 'urgent' && 'border-danger ring-1 ring-danger',
        tone === 'strong' && 'border-warning',
        post.status === 'removed' && 'border-dashed',
      )}
    >
      {tone === 'urgent' ? (
        <p className="flex items-center gap-2 rounded-t-[15px] bg-[#B91C1C] px-4 py-2 text-label font-semibold text-white">
          <Siren className="size-4 shrink-0" aria-hidden />
          Urgent notice
        </p>
      ) : cheer ? (
        <p
          data-kind={post.kind}
          className="sc-hub-ribbon relative flex items-center gap-2.5 overflow-hidden rounded-t-[15px] px-4 py-2.5 text-label font-semibold text-white"
        >
          <Kind className="size-5 shrink-0" aria-hidden />
          {HUB_POST_KIND_INFO[post.kind].label}
        </p>
      ) : null}
      {post.pinned ? (
        <p className="flex items-center gap-1.5 px-4 pt-3 text-meta text-text-subtle">
          <Pin className="size-3.5" aria-hidden /> Pinned
        </p>
      ) : null}
      <header className="flex items-start gap-3 px-4 pt-4">
        <PersonFace person={post.author} />
        <div className="min-w-0 flex-1">
          <PersonLink
            userId={post.author.userId}
            name={post.author.name}
            className="block truncate text-label font-semibold text-text"
          />
          <p className="flex flex-wrap items-center gap-x-1.5 text-meta text-text-subtle">
            {inChannel ? null : (
              <>
                <button
                  type="button"
                  onClick={() => go({ view: 'channel', channelId: post.channel.channelId })}
                  className="inline-flex min-h-6 max-w-48 items-center gap-1 font-medium text-text-muted hover:underline"
                >
                  <ChannelIcon channel={post.channel} size={16} />
                  <span className="truncate">{post.channel.name}</span>
                </button>
                <span aria-hidden>·</span>
              </>
            )}
            {cheer || tone === 'urgent' ? null : (
              <>
                <span className="inline-flex items-center gap-1">
                  <Kind className="size-3.5" aria-hidden /> {HUB_POST_KIND_INFO[post.kind].label}
                </span>
                <span aria-hidden>·</span>
              </>
            )}
            <time
              dateTime={post.publishedAt ?? post.createdAt}
              title={new Date(post.publishedAt ?? post.createdAt).toLocaleString()}
            >
              {post.status === 'draft'
                ? 'Draft'
                : post.status === 'scheduled' && post.publishAt
                  ? `Goes out ${dayTime(post.publishAt)}`
                  : shortAgo(post.publishedAt ?? post.createdAt)}
            </time>
            {post.editedAt ? <span>· edited</span> : null}
          </p>
        </div>
        {readOnly ? null : (
          <PopMenu
            trigger={({ open, toggle }) => (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="More about this post"
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={toggle}
              >
                <MoreHorizontal />
              </Button>
            )}
          >
            {(close) => {
              const item = (fn: () => void) => () => {
                close();
                fn();
              };
              const change = (b: Parameters<typeof act.updatePost>[1], fail: string, ok: string) =>
                void run(
                  act.updatePost(post.postId, b).then((p) => onChange(p.postId, p)),
                  fail,
                  ok,
                );
              return (
                <>
                  {post.status === 'published' ? (
                    <MenuItem
                      icon={Link2}
                      onClick={item(
                        () => void run(link(), 'Couldn’t copy the link', 'Link copied'),
                      )}
                    >
                      Copy link
                    </MenuItem>
                  ) : null}
                  {canKeep ? (
                    <MenuItem icon={BookOpen} onClick={item(() => setAsk('keep'))}>
                      Keep in the library
                    </MenuItem>
                  ) : null}
                  {post.can.edit ? (
                    <MenuItem icon={PencilLine} onClick={item(() => handlers.onEdit(post))}>
                      Edit
                    </MenuItem>
                  ) : null}
                  {(post.can.edit || post.can.moderate) && post.status === 'published' ? (
                    <MenuItem
                      icon={MessageCircle}
                      onClick={item(() =>
                        post.can.edit
                          ? change(
                              { comments: !post.commentsOn },
                              'Couldn’t change that',
                              post.commentsOn ? 'Comments are off' : 'Comments are on',
                            )
                          : void moderate(
                              { action: post.commentsOn ? 'comments_off' : 'comments_on' },
                              post.commentsOn ? 'Comments are off' : 'Comments are on',
                            ),
                      )}
                    >
                      Turn comments {post.commentsOn ? 'off' : 'on'}
                    </MenuItem>
                  ) : null}
                  {post.poll && !post.poll.closed && (post.me.mine || post.can.pin) ? (
                    <MenuItem
                      icon={Vote}
                      onClick={item(() =>
                        change({ closePoll: true }, 'Couldn’t close the poll', 'Poll closed'),
                      )}
                    >
                      Close the poll
                    </MenuItem>
                  ) : null}
                  {post.can.pin ? (
                    <MenuItem
                      icon={post.pinned ? PinOff : Pin}
                      onClick={item(() =>
                        change(
                          { pinned: !post.pinned },
                          'Couldn’t pin it',
                          post.pinned ? 'Unpinned' : 'Pinned to the top of the channel',
                        ),
                      )}
                    >
                      {post.pinned ? 'Unpin' : 'Pin to the channel'}
                    </MenuItem>
                  ) : null}
                  {!post.me.mine && post.status === 'published' ? (
                    <MenuItem
                      icon={Flag}
                      disabled={post.me.reported}
                      onClick={item(() => setAsk('report'))}
                    >
                      {post.me.reported ? 'Reported' : 'Report'}
                    </MenuItem>
                  ) : null}
                  {post.can.moderate && post.removed ? (
                    <MenuItem
                      icon={RotateCcw}
                      onClick={item(() => void moderate({ action: 'restore' }, 'It is back'))}
                    >
                      Bring it back
                    </MenuItem>
                  ) : null}
                  {post.can.moderate && !post.me.mine ? (
                    <>
                      <hr className="my-1 border-border" />
                      {post.author.userId ? (
                        <MenuItem icon={Ban} onClick={item(() => setAsk('limit'))}>
                          Limit {post.author.name}
                        </MenuItem>
                      ) : null}
                      {post.status === 'published' ? (
                        <MenuItem
                          icon={EyeOff}
                          hint="Out of sight until you decide"
                          onClick={item(() => setAsk('hide'))}
                        >
                          Hide
                        </MenuItem>
                      ) : null}
                      {post.status === 'published' || post.removed?.hidden ? (
                        <MenuItem icon={Trash2} danger onClick={item(() => setAsk('remove'))}>
                          Remove
                        </MenuItem>
                      ) : null}
                    </>
                  ) : post.can.delete ? (
                    <MenuItem icon={Trash2} danger onClick={item(() => setAsk('delete'))}>
                      Delete
                    </MenuItem>
                  ) : null}
                </>
              );
            }}
          </PopMenu>
        )}
      </header>

      <div className="space-y-3 px-4 pb-3 pt-3">
        {post.removed ? (
          <p className="rounded-lg bg-danger/10 px-3 py-2 text-label font-normal text-text">
            {post.removed.hidden
              ? `Hidden by ${post.removed.byName} until a moderator decides`
              : `Removed by ${post.removed.byName}`}
            {post.removed.reason ? `: ${post.removed.reason}` : ''}. Only you and the people who run
            this channel can see it.
          </p>
        ) : null}
        {post.failed ? (
          <p className="rounded-lg bg-danger/10 px-3 py-2 text-label font-normal text-text">
            It didn’t go out: {post.failed}
          </p>
        ) : null}
        <AnnouncementLine post={post} />
        {post.title ? <h3 className="break-words text-h3 text-text">{post.title}</h3> : null}
        {post.text ? (
          <Clamp lines={8}>
            <HubText
              text={post.text}
              mentions={post.mentions}
              channels={post.channels}
              go={go}
              className="text-body text-text"
            />
          </Clamp>
        ) : null}
        {post.people.length ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-accent-soft p-3">
            <HeartHandshake className="size-5 text-accent" aria-hidden />
            {post.people.map((p) => (
              <span
                key={p.userId}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface py-0.5 pl-0.5 pr-2.5 text-label text-text"
              >
                <PersonFace person={p} size="xs" />
                <PersonLink userId={p.userId} name={p.name} />
              </span>
            ))}
          </div>
        ) : null}
        <HubMedia files={post.media} />
        {post.idea ? <IdeaBlock post={post} go={go} onChange={onChange} /> : null}
        {post.poll ? (
          <Poll
            post={post}
            onVote={async (vote) => {
              await run(
                act.engage(post.postId, { vote }).then((p) => p && onChange(p.postId, p)),
                'Couldn’t vote',
              );
            }}
          />
        ) : null}
        {post.social?.length ? (
          <p className="flex flex-wrap items-center gap-2 text-meta text-text-muted">
            Also on
            {post.social.map((l) => {
              const mark = (
                <>
                  <PlatformMark platform={l.platform} size="sm" className="!size-4 !rounded" />
                  {SOCIAL_PLATFORM_BY_ID[l.platform].name}
                </>
              );
              const look =
                'inline-flex items-center gap-1.5 rounded-full bg-surface-raised px-2.5 py-1 text-text';
              return l.url ? (
                <a
                  key={l.platform + l.account}
                  href={l.url}
                  target="_blank"
                  rel="noreferrer"
                  title={l.account}
                  className={cn(look, 'hover:bg-accent-soft')}
                >
                  {mark}
                </a>
              ) : (
                <span key={l.platform + l.account} title={l.account} className={look}>
                  {mark}
                </span>
              );
            })}
          </p>
        ) : null}
        {post.event ? <PostEvent event={post.event} /> : null}
        {post.eventGone ? (
          <p className="rounded-xl border border-dashed border-border p-3 text-label font-normal text-text-subtle">
            This event isn’t shared with you, or it was deleted.
          </p>
        ) : null}
        {post.repost ? <QuotedPost post={post.repost} go={go} /> : null}
        {post.repostGone ? (
          <p className="rounded-xl border border-dashed border-border p-3 text-label font-normal text-text-subtle">
            The shared post isn’t available to you, or it was deleted.
          </p>
        ) : null}
        {readOnly ? null : (
          <AnnouncementFoot
            post={post}
            onReaders={() => setAsk('readers')}
            onAck={async () => {
              await run(
                act.engage(post.postId, { ack: true }).then((p) => p && onChange(p.postId, p)),
                'Couldn’t confirm it',
                'Confirmed',
              );
            }}
          />
        )}
      </div>

      {post.status === 'published' && !readOnly ? (
        <>
          <div className="flex items-center gap-3 px-4 pb-1.5 empty:hidden text-meta text-text-subtle">
            {reactions > 0 ? (
              <span
                className="flex items-center gap-1"
                title={HUB_REACTIONS.filter((r) => post.counts.byReaction[r.id])
                  .map((r) => `${r.label}: ${post.counts.byReaction[r.id]}`)
                  .join(', ')}
              >
                <span className="flex -space-x-1" aria-hidden>
                  {top.slice(0, 3).map((k) => (
                    <span
                      key={k}
                      className="flex size-5 items-center justify-center rounded-full border border-surface bg-surface-raised text-[11px]"
                    >
                      {hubReaction(k)!.emoji}
                    </span>
                  ))}
                </span>
                <span aria-label={count(reactions, 'reaction')}>{compactCount(reactions)}</span>
              </span>
            ) : null}
            <span className="ml-auto flex items-center gap-3">
              {post.counts.comments ? (
                <button
                  type="button"
                  className="hover:underline"
                  onClick={() => setComments((o) => !o)}
                >
                  {count(post.counts.comments, 'comment')}
                </button>
              ) : null}
              {post.counts.reposts ? <span>{count(post.counts.reposts, 'share')}</span> : null}
              {post.counts.views ? (
                <span className="flex items-center gap-1" title="People who saw it">
                  <Eye className="size-3.5" aria-hidden />
                  {count(post.counts.views, 'view')}
                </span>
              ) : null}
            </span>
          </div>
          <div className="mx-2 flex border-t border-border py-1">
            <ReactButton post={post} mine={me.reaction} onReact={react} />
            <ActionButton
              icon={<MessageCircle className="size-[18px]" aria-hidden />}
              label="Comment"
              aria-expanded={comments}
              onClick={() => setComments((o) => !o)}
            />
            {post.can.repost ? (
              <ActionButton
                icon={<Repeat2 className="size-[18px]" aria-hidden />}
                label="Share"
                onClick={() => handlers.onRepost(post)}
              />
            ) : null}
            <ActionButton
              icon={
                <Bookmark className={cn('size-[18px]', me.saved && 'fill-current')} aria-hidden />
              }
              label={me.saved ? 'Saved' : 'Save'}
              pressed={me.saved}
              onClick={() =>
                void engage(
                  { saved: !me.saved },
                  { saved: !me.saved },
                  'Couldn’t save it',
                  me.saved ? 'Removed from saved' : 'Saved for later',
                )
              }
            />
          </div>
          {comments ? <HubComments post={post} go={go} focusId={commentId ?? null} /> : null}
        </>
      ) : null}

      {ask === 'keep' ? (
        <LibraryForm channelId={post.channel.channelId} post={post} onClose={() => setAsk(null)} />
      ) : null}
      {ask === 'readers' ? <ReadersDialog post={post} onClose={() => setAsk(null)} /> : null}
      <ConfirmDialog
        open={ask === 'delete'}
        title="Delete this post?"
        description="Its comments, reactions and files go with it. This can’t be undone."
        confirm="Delete"
        tone="danger"
        onClose={() => setAsk(null)}
        onConfirm={async () => {
          if (await run(act.deletePost(post.postId), 'Couldn’t delete it', 'Deleted'))
            onChange(post.postId, null);
          setAsk(null);
        }}
      />
      {ask === 'hide' || ask === 'remove' ? (
        <TakeAwayDialog
          what="post"
          how={ask}
          onConfirm={(reason) =>
            moderate({ action: ask, reason }, ask === 'hide' ? 'Hidden' : 'Removed')
          }
          onClose={() => setAsk(null)}
        />
      ) : null}
      {ask === 'limit' ? (
        <LimitDialog person={post.author} channel={post.channel} onClose={() => setAsk(null)} />
      ) : null}
      {ask === 'report' ? (
        <HubReportDialog postId={post.postId} commentId={null} onClose={() => setAsk(null)} />
      ) : null}
    </article>
  );
}

/** Goes to the people who run the channel. */
export function HubReportDialog({
  postId,
  commentId,
  onClose,
}: {
  postId: string;
  commentId: string | null;
  onClose: () => void;
}) {
  const act = useHubActions();
  const run = useRun();
  const { rules } = React.useContext(HubInfo);
  /** A kind of problem, or one of the community's own rules (`rule:<id>`). */
  const [picked, setPicked] = React.useState<string | null>(null);
  const choices = [
    ...rules.map((r) => ({ id: `rule:${r.id}`, label: r.title, hint: r.about })),
    ...SAFETY_REPORT_REASONS.map((r) => ({
      id: r as string,
      label: SAFETY_REPORT_REASON_LABELS[r],
      hint: '',
    })),
  ];
  const [details, setDetails] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={commentId ? 'Report this comment' : 'Report this post'}
        description="The people who run this channel look at it. Its author isn’t told who reported it."
      >
        <fieldset className="grid gap-2">
          <legend className="sr-only">Reason</legend>
          {choices.map((c) => (
            <label key={c.id} className="flex items-start gap-2.5 text-label font-normal text-text">
              <input
                type="radio"
                name="hub-reason"
                className="mt-1"
                checked={picked === c.id}
                onChange={() => setPicked(c.id)}
              />
              <span>
                {c.label}
                {c.hint ? <span className="block text-meta text-text-subtle">{c.hint}</span> : null}
              </span>
            </label>
          ))}
        </fieldset>
        <Textarea
          rows={3}
          className="mt-4"
          maxLength={1000}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          aria-label="More details"
          placeholder="Anything else they should know (optional)"
        />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!picked}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              const rule = picked!.startsWith('rule:') ? picked!.slice(5) : null;
              const ok = await run(
                act.report({
                  postId,
                  commentId,
                  reason: rule ? 'other' : (picked as SafetyReportReason),
                  ruleId: rule,
                  details,
                }),
                'Couldn’t send the report',
                'Thanks. The people who run this channel will look at it.',
              );
              setBusy(false);
              if (ok) onClose();
            }}
          >
            Send report
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
