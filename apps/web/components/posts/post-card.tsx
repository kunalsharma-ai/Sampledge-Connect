'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  Bookmark,
  Building2,
  CalendarClock,
  Copy,
  CopyPlus,
  EyeOff,
  Flag,
  Globe,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Quote,
  Repeat2,
  Send,
  Share2,
  ThumbsUp,
  Trash2,
  Users,
  UserCheck,
} from 'lucide-react';
import {
  POST_AUDIENCE_LABEL,
  POST_REACTIONS,
  POST_REACTION_META,
  compactCount,
  type CommentPage,
  type FeedItem,
  type NetworkPerson,
  type Post,
  type PostComment,
  type PostMedia,
  type PostReaction,
  type PostReactionEntry,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Textarea,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useNet } from '@/lib/network';
import { POSTS, postLink, shortAgo, usePostActions } from '@/lib/posts';
import { trackPostImpression, trackShare } from '@/lib/insights';
import { errorText } from '../network/ui';
import { ReportDialog } from '../network/people';
import { Clamp, MenuItem, PopMenu, RichText } from './bits';
import { PostBody } from './media';
import { EmojiButton } from '../workspace/emoji-picker';
import { AvatarStickerButton, AvatarStickerDialog, AvatarStickerView } from '../avatar/stickers';

export interface PostCardHandlers {
  onTag?: (tag: string) => void;
  onPerson?: (userId: string) => void;
  /** Open the studio to edit this post, or to quote it. */
  onEdit?: (post: Post) => void;
  onQuote?: (post: Post) => void;
}

const AUDIENCE_ICON = {
  public: Globe,
  followers: Users,
  connections: UserCheck,
  selected: Users,
  only_me: Lock,
} as const;

function Author({ person, onPerson }: { person: NetworkPerson; onPerson?: (id: string) => void }) {
  return (
    <button
      onClick={() => onPerson?.(person.userId)}
      className="flex min-w-0 items-center gap-2.5 text-left"
    >
      <Avatar
        name={person.displayName}
        src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
        size="md"
      />
      <span className="min-w-0">
        <span className="flex items-center gap-1 truncate text-label text-text hover:underline">
          <PersonLink userId={person.userId} name={person.displayName} />
          {person.kind === 'work' ? (
            <Building2 className="size-3.5 shrink-0 text-accent" aria-label="Work account" />
          ) : null}
        </span>
        <span className="block truncate text-meta text-text-subtle">
          {person.headline || `@${person.handle}`}
        </span>
      </span>
    </button>
  );
}

/** One post in a feed, a profile or the Content manager. */
export function PostCard({
  item,
  handlers = {},
  className,
  defaultComments = false,
}: {
  item: FeedItem;
  handlers?: PostCardHandlers;
  className?: string;
  defaultComments?: boolean;
}) {
  const post = item.post;
  const actions = usePostActions();
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [showComments, setShowComments] = React.useState(defaultComments);
  const [reportOpen, setReportOpen] = React.useState(false);
  const [reactionsOpen, setReactionsOpen] = React.useState(false);
  // Optimistic state, replaced by the server's when the post refreshes.
  const [mine, setMine] = React.useState({
    reaction: post.myReaction,
    saved: post.savedByMe,
    reposted: post.repostedByMe,
  });
  React.useEffect(
    () =>
      setMine({ reaction: post.myReaction, saved: post.savedByMe, reposted: post.repostedByMe }),
    [post.myReaction, post.savedByMe, post.repostedByMe],
  );

  // One impression per card on screen (the server dedupes per viewer).
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || post.mine || post.status !== 'published') return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting && e.intersectionRatio >= 0.5)) {
          trackPostImpression(post.postId);
          io.disconnect();
        }
      },
      { threshold: [0.5] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [post.postId, post.mine, post.status]);

  const run = async (p: Promise<unknown>, fail: string, ok?: string) => {
    try {
      await p;
      if (ok) toast({ title: ok, tone: 'success' });
    } catch (e) {
      toast({ title: fail, description: errorText(e), tone: 'danger' });
    }
  };

  const react = (r: PostReaction | null) => {
    const prev = mine.reaction;
    setMine((m) => ({ ...m, reaction: r }));
    void (r ? actions.react(post.postId, r) : actions.unreact(post.postId)).catch((e) => {
      setMine((m) => ({ ...m, reaction: prev }));
      toast({ title: 'Couldn’t react', description: errorText(e), tone: 'danger' });
    });
  };
  const toggleSave = () => {
    const on = !mine.saved;
    setMine((m) => ({ ...m, saved: on }));
    void actions.save(post.postId, on).then(
      () => toast({ title: on ? 'Saved' : 'Removed from saved', tone: 'success' }),
      (e) => {
        setMine((m) => ({ ...m, saved: !on }));
        toast({ title: 'Couldn’t save', description: errorText(e), tone: 'danger' });
      },
    );
  };
  const toggleRepost = () => {
    const on = !mine.reposted;
    setMine((m) => ({ ...m, reposted: on }));
    void (on ? actions.repost(post.postId) : actions.unrepost(post.postId)).then(
      () => toast({ title: on ? 'Reposted to your followers' : 'Repost removed', tone: 'success' }),
      (e) => {
        setMine((m) => ({ ...m, reposted: !on }));
        toast({ title: 'Couldn’t repost', description: errorText(e), tone: 'danger' });
      },
    );
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(postLink(post.postId));
      trackShare('post', post.postId);
      void actions.shared(post.postId, 'link').catch(() => undefined);
      toast({ title: 'Link copied', tone: 'success' });
    } catch {
      toast({ title: 'Couldn’t copy the link', tone: 'danger' });
    }
  };
  const share = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: post.title || `${post.author.displayName} on SampConnect`,
          url: postLink(post.postId),
        });
        trackShare('post', post.postId);
        void actions.shared(post.postId, 'device').catch(() => undefined);
        return;
      } catch {
        /* cancelled: fall back to copy */
      }
    }
    await copyLink();
  };
  const download = async (m: PostMedia) => {
    try {
      const r = await apiRequest<{ url: string }>(
        'GET',
        `${POSTS}/${post.postId}/media/${m.attachmentId}/download`,
        { token: await getAccessToken() },
      );
      window.open(toApiUrl(r.url), '_blank', 'noopener');
    } catch (e) {
      toast({ title: 'Couldn’t download', description: errorText(e), tone: 'danger' });
    }
  };

  const hidden = post.counts.reactions === null;
  const reactionTotal = post.counts.reactions ?? 0;
  const delta = (mine.reaction ? 1 : 0) - (post.myReaction ? 1 : 0); /* optimistic count change */
  const shownReactions = Math.max(0, reactionTotal + delta);
  const topKinds = (Object.entries(post.counts.byReaction) as [PostReaction, number][])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => k);
  if (mine.reaction && !topKinds.includes(mine.reaction)) topKinds.unshift(mine.reaction);
  const AudienceIcon = AUDIENCE_ICON[post.audience];
  const reactMeta = mine.reaction ? POST_REACTION_META[mine.reaction] : null;

  return (
    <article
      ref={ref}
      className={cn(
        'rounded-xl border border-border bg-surface shadow-sm transition-shadow hover:shadow-md',
        className,
      )}
    >
      {item.repostedBy ? (
        <p className="flex items-center gap-1.5 border-b border-border px-4 py-2 text-meta text-text-muted">
          <Repeat2 className="size-3.5" />
          <button
            className="font-medium text-text hover:underline"
            onClick={() => handlers.onPerson?.(item.repostedBy!.userId)}
          >
            <PersonLink userId={item.repostedBy.userId} name={item.repostedBy.displayName} />
          </button>{' '}
          reposted
        </p>
      ) : null}
      {post.pinned ? (
        <p className="flex items-center gap-1.5 px-4 pt-3 text-meta text-text-subtle">
          <Pin className="size-3.5" /> Pinned
        </p>
      ) : null}
      <header className="flex items-start gap-2 px-4 pt-3">
        <Author person={post.author} onPerson={handlers.onPerson} />
        <div className="ml-auto flex shrink-0 items-center gap-1 text-meta text-text-subtle">
          {post.status === 'scheduled' && post.publishAt ? (
            <span className="flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-warning">
              <CalendarClock className="size-3.5" />
              {new Date(post.publishAt).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </span>
          ) : post.status === 'draft' ? (
            <span className="rounded-full bg-surface-raised px-2 py-0.5">Draft</span>
          ) : post.status === 'failed' ? (
            <span className="rounded-full bg-danger/15 px-2 py-0.5 text-danger">Not posted</span>
          ) : (
            <time dateTime={post.publishAt ?? post.createdAt}>
              {shortAgo(post.publishAt ?? post.createdAt)}
              {post.editedAt ? ' · edited' : ''}
            </time>
          )}
          <span title={POST_AUDIENCE_LABEL[post.audience].label}>
            <AudienceIcon
              className="size-3.5"
              aria-label={POST_AUDIENCE_LABEL[post.audience].label}
            />
          </span>
          {post.archived ? <Archive className="size-3.5" aria-label="Archived" /> : null}
          <PostMenu
            post={post}
            handlers={handlers}
            onCopy={copyLink}
            onReport={() => setReportOpen(true)}
            run={run}
          />
        </div>
      </header>

      <div className="flex flex-col gap-3 px-4 pb-2 pt-3">
        {post.format === 'article' && post.title ? (
          <h2 className="font-display text-h2 text-text">{post.title}</h2>
        ) : null}
        {post.text ? (
          <Clamp lines={post.format === 'article' ? 8 : 5}>
            <RichText
              text={post.text}
              className="text-body text-text"
              onTag={handlers.onTag}
              onMention={(h) => {
                const p = post.mentions.find((x) => x.handle === h);
                if (p) handlers.onPerson?.(p.userId);
              }}
            />
          </Clamp>
        ) : null}
        {post.hashtags.filter((t) => !post.text.toLowerCase().includes(`#${t}`)).length ? (
          <p className="flex flex-wrap gap-x-2 text-label">
            {post.hashtags
              .filter((t) => !post.text.toLowerCase().includes(`#${t}`))
              .map((t) => (
                <button
                  key={t}
                  onClick={() => handlers.onTag?.(t)}
                  className="font-medium text-accent hover:underline"
                >
                  #{t}
                </button>
              ))}
          </p>
        ) : null}
        <PostBody
          post={post}
          onDownload={download}
          onVote={(o) =>
            void run(actions.vote(post.postId, o), 'Couldn’t vote', 'Thanks for voting')
          }
        />
        {post.quote ? (
          <div className="rounded-lg border border-border p-3">
            <div className="mb-2 flex items-center gap-2 text-meta text-text-subtle">
              <Avatar
                profileId={post.quote.author.userId}
                name={post.quote.author.displayName}
                src={post.quote.author.avatarUrl ? toApiUrl(post.quote.author.avatarUrl) : null}
                size="xs"
              />
              <PersonLink
                userId={post.quote.author.userId}
                name={post.quote.author.displayName}
                className="font-medium text-text"
              />
              ·{shortAgo(post.quote.publishAt ?? post.quote.createdAt)}
            </div>
            {post.quote.title && post.quote.format === 'article' ? (
              <p className="mb-1 text-label text-text">{post.quote.title}</p>
            ) : null}
            {post.quote.text ? (
              <Clamp lines={3}>
                <RichText text={post.quote.text} className="text-label text-text" />
              </Clamp>
            ) : null}
            <div className="mt-2">
              <PostBody
                post={post.quote}
                onDownload={() => undefined}
                onVote={() => undefined}
                compact
              />
            </div>
          </div>
        ) : post.quoteUnavailable ? (
          <p className="rounded-lg border border-dashed border-border p-3 text-meta text-text-subtle">
            This post is unavailable.
          </p>
        ) : null}
      </div>

      {post.status === 'published' ? (
        <>
          <div className="flex items-center gap-3 px-4 pb-1 text-meta text-text-subtle">
            {!hidden && shownReactions > 0 ? (
              <button
                onClick={() => setReactionsOpen(true)}
                className="flex items-center gap-1 hover:text-accent hover:underline"
              >
                <span className="flex -space-x-1">
                  {topKinds.map((k) => (
                    <span
                      key={k}
                      className="flex size-5 items-center justify-center rounded-full border-2 border-surface bg-surface-raised text-[11px]"
                    >
                      {POST_REACTION_META[k].emoji}
                    </span>
                  ))}
                </span>
                {compactCount(shownReactions)}
              </button>
            ) : hidden && post.mine ? null : null}
            <span className="ml-auto flex gap-3">
              {post.counts.comments ? (
                <button onClick={() => setShowComments(true)} className="hover:underline">
                  {compactCount(post.counts.comments)}{' '}
                  {post.counts.comments === 1 ? 'comment' : 'comments'}
                </button>
              ) : null}
              {post.counts.reposts + post.counts.quotes ? (
                <span>
                  {compactCount(post.counts.reposts + post.counts.quotes)}{' '}
                  {post.counts.reposts + post.counts.quotes === 1 ? 'repost' : 'reposts'}
                </span>
              ) : null}
              {post.mine && post.counts.saves ? (
                <span>
                  {compactCount(post.counts.saves)} {post.counts.saves === 1 ? 'save' : 'saves'}
                </span>
              ) : null}
            </span>
          </div>
          <div className="mx-2 flex items-center border-t border-border py-1">
            <ReactButton
              current={mine.reaction}
              disabled={!post.can.react}
              onReact={react}
              meta={reactMeta}
            />
            <ActionButton
              icon={MessageCircle}
              label="Comment"
              disabled={!post.can.comment && !post.counts.comments}
              onClick={() => setShowComments((s) => !s)}
            />
            <PopMenu
              side="top"
              align="left"
              trigger={({ toggle }) => (
                <ActionButton
                  icon={Repeat2}
                  label={mine.reposted ? 'Reposted' : 'Repost'}
                  active={mine.reposted}
                  disabled={!post.can.repost}
                  onClick={toggle}
                />
              )}
            >
              {(close) => (
                <>
                  <MenuItem
                    icon={Repeat2}
                    hint={
                      mine.reposted
                        ? 'Take it off your followers’ feeds'
                        : 'Share it with your followers'
                    }
                    onClick={() => {
                      close();
                      toggleRepost();
                    }}
                  >
                    {mine.reposted ? 'Undo repost' : 'Repost'}
                  </MenuItem>
                  <MenuItem
                    icon={Quote}
                    hint="Add your thoughts on top"
                    onClick={() => {
                      close();
                      handlers.onQuote?.(post);
                    }}
                  >
                    Quote
                  </MenuItem>
                </>
              )}
            </PopMenu>
            <ActionButton icon={Share2} label="Share" disabled={!post.can.share} onClick={share} />
            <button
              aria-label={mine.saved ? 'Unsave' : 'Save'}
              onClick={toggleSave}
              className={cn(
                'ml-auto rounded-md p-2 transition-colors hover:bg-surface-raised',
                mine.saved ? 'text-accent' : 'text-text-muted',
              )}
            >
              <motion.span
                key={String(mine.saved)}
                initial={{ scale: 0.6 }}
                animate={{ scale: 1 }}
                className="block"
              >
                <Bookmark className={cn('size-5', mine.saved && 'fill-current')} />
              </motion.span>
            </button>
          </div>
          <AnimatePresence initial={false}>
            {showComments ? (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden border-t border-border"
              >
                <Comments post={post} onPerson={handlers.onPerson} />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </>
      ) : post.failure ? (
        <p className="mx-4 mb-3 rounded-md bg-danger/10 px-3 py-2 text-meta text-danger">
          {post.failure}
        </p>
      ) : (
        <div className="h-2" />
      )}
      <ReportDialog
        targetType="post"
        targetId={post.postId}
        name={`${post.author.displayName}’s post`}
        open={reportOpen}
        onOpenChange={setReportOpen}
      />
      {reactionsOpen ? (
        <ReactionsDialog postId={post.postId} onClose={() => setReactionsOpen(false)} />
      ) : null}
    </article>
  );
}

function ActionButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  active,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={disabled ? 'Turned off by the author' : undefined}
      className={cn(
        'flex items-center gap-1.5 rounded-md px-3 py-2 text-label font-medium transition-colors hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-40',
        active ? 'text-success' : 'text-text-muted',
      )}
    >
      <Icon className="size-[18px]" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

/** Like button; hover (or long-press) opens the reaction picker. */
function ReactButton({
  current,
  onReact,
  disabled,
  meta,
}: {
  current: PostReaction | null;
  onReact: (r: PostReaction | null) => void;
  disabled?: boolean;
  meta: { emoji: string; label: string } | null;
}) {
  const [open, setOpen] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), 350);
  };
  const hide = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), 250);
  };
  return (
    <div className="relative" onMouseEnter={disabled ? undefined : show} onMouseLeave={hide}>
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.9 }}
            className="absolute bottom-full left-0 z-40 mb-1 flex gap-0.5 rounded-full border border-border bg-surface p-1 shadow-lg"
          >
            {POST_REACTIONS.map((r, i) => (
              <motion.button
                key={r}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0, transition: { delay: i * 0.03 } }}
                whileHover={{ scale: 1.35, y: -4 }}
                aria-label={POST_REACTION_META[r].label}
                title={POST_REACTION_META[r].label}
                onClick={() => {
                  setOpen(false);
                  onReact(current === r ? null : r);
                }}
                className="flex size-9 items-center justify-center rounded-full text-xl"
              >
                {POST_REACTION_META[r].emoji}
              </motion.button>
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>
      <button
        disabled={disabled}
        title={disabled ? 'Reactions are turned off' : undefined}
        onClick={() => onReact(current ? null : 'like')}
        className={cn(
          'flex items-center gap-1.5 rounded-md px-3 py-2 text-label font-medium transition-colors hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-40',
          current ? 'text-accent' : 'text-text-muted',
        )}
      >
        {meta && current !== 'like' ? (
          <motion.span
            key={current}
            initial={{ scale: 0.4 }}
            animate={{ scale: 1 }}
            className="text-base leading-none"
          >
            {meta.emoji}
          </motion.span>
        ) : (
          <motion.span
            key={String(current)}
            initial={{ scale: current ? 0.4 : 1 }}
            animate={{ scale: 1 }}
          >
            <ThumbsUp className={cn('size-[18px]', current && 'fill-current')} />
          </motion.span>
        )}
        <span className="hidden sm:inline">{meta?.label ?? 'Like'}</span>
      </button>
    </div>
  );
}

function PostMenu({
  post,
  handlers,
  onCopy,
  onReport,
  run,
}: {
  post: Post;
  handlers: PostCardHandlers;
  onCopy: () => void;
  onReport: () => void;
  run: (p: Promise<unknown>, fail: string, ok?: string) => Promise<void>;
}) {
  const actions = usePostActions();
  const [confirm, setConfirm] = React.useState(false);
  return (
    <>
      <PopMenu
        trigger={({ toggle }) => (
          <button
            aria-label="Post options"
            onClick={toggle}
            className="rounded-md p-1.5 text-text-muted hover:bg-surface-raised hover:text-text"
          >
            <MoreHorizontal className="size-4" />
          </button>
        )}
      >
        {(close) => {
          const go = (fn: () => void) => () => {
            close();
            fn();
          };
          return post.mine ? (
            <>
              <MenuItem icon={Pencil} onClick={go(() => handlers.onEdit?.(post))}>
                Edit
              </MenuItem>
              {post.status === 'published' && !post.archived ? (
                <MenuItem
                  icon={post.pinned ? PinOff : Pin}
                  hint={post.pinned ? undefined : 'Show it first on your profile (up to 3)'}
                  onClick={go(
                    () =>
                      void run(
                        actions.edit(post.postId, { pinned: !post.pinned }, 'Pin post'),
                        'Couldn’t change the pin',
                        post.pinned ? 'Unpinned' : 'Pinned to your profile',
                      ),
                  )}
                >
                  {post.pinned ? 'Unpin from profile' : 'Pin to profile'}
                </MenuItem>
              ) : null}
              <MenuItem
                icon={CopyPlus}
                hint="Make a draft copy"
                onClick={go(
                  () =>
                    void run(
                      actions.duplicate(post.postId),
                      'Couldn’t duplicate',
                      'Copied to Drafts',
                    ),
                )}
              >
                Duplicate
              </MenuItem>
              {post.status === 'published' ? (
                <MenuItem
                  icon={post.archived ? ArchiveRestore : Archive}
                  hint={post.archived ? undefined : 'Hide it from everyone but you'}
                  onClick={go(
                    () =>
                      void run(
                        actions.bulk([post.postId], post.archived ? 'unarchive' : 'archive'),
                        'Couldn’t change it',
                        post.archived ? 'Back on your profile' : 'Archived',
                      ),
                  )}
                >
                  {post.archived ? 'Unarchive' : 'Archive'}
                </MenuItem>
              ) : null}
              {post.status === 'published' ? (
                <MenuItem
                  icon={post.controls.comments === 'off' ? MessageCircle : EyeOff}
                  onClick={go(
                    () =>
                      void run(
                        actions.edit(
                          post.postId,
                          {
                            controls: {
                              ...post.controls,
                              comments: post.controls.comments === 'off' ? 'everyone' : 'off',
                            },
                          },
                          'Change comments',
                        ),
                        'Couldn’t change comments',
                      ),
                  )}
                >
                  {post.controls.comments === 'off' ? 'Turn comments on' : 'Turn comments off'}
                </MenuItem>
              ) : null}
              {post.status === 'published' ? (
                <MenuItem icon={Copy} onClick={go(onCopy)}>
                  Copy link
                </MenuItem>
              ) : null}
              <MenuItem icon={Trash2} danger onClick={go(() => setConfirm(true))}>
                Delete
              </MenuItem>
            </>
          ) : (
            <>
              {post.can.share ? (
                <MenuItem icon={Copy} onClick={go(onCopy)}>
                  Copy link
                </MenuItem>
              ) : null}
              <MenuItem icon={Flag} danger onClick={go(onReport)}>
                Report post
              </MenuItem>
            </>
          );
        }}
      </PopMenu>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent
          title="Delete this post?"
          description="It’s removed for everyone, with its comments, reactions and reposts. This can’t be undone."
        >
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirm(false);
                void run(actions.remove(post.postId), 'Couldn’t delete', 'Post deleted');
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReactionsDialog({ postId, onClose }: { postId: string; onClose: () => void }) {
  const { data } = useNet<PostReactionEntry[]>(`${POSTS}/${postId}/reactions`, ['posts']);
  const [tab, setTab] = React.useState<PostReaction | 'all'>('all');
  const kinds = [...new Set((data ?? []).map((r) => r.reaction))];
  const rows = (data ?? []).filter((r) => tab === 'all' || r.reaction === tab);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Reactions">
        <div className="mb-3 flex flex-wrap gap-1">
          {(['all', ...kinds] as const).map((k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={cn(
                'rounded-full px-3 py-1 text-meta',
                tab === k ? 'bg-accent-soft text-text' : 'text-text-muted hover:bg-surface-raised',
              )}
            >
              {k === 'all'
                ? `All ${data?.length ?? ''}`
                : `${POST_REACTION_META[k].emoji} ${data!.filter((r) => r.reaction === k).length}`}
            </button>
          ))}
        </div>
        <ul className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
          {rows.map((r) => (
            <li key={r.person.userId} className="flex items-center gap-2.5">
              <span className="relative">
                <Avatar
                  profileId={r.person.userId}
                  name={r.person.displayName}
                  src={r.person.avatarUrl ? toApiUrl(r.person.avatarUrl) : null}
                  size="sm"
                />
                <span className="absolute -bottom-1 -right-1 text-xs">
                  {POST_REACTION_META[r.reaction].emoji}
                </span>
              </span>
              <span className="min-w-0">
                <PersonLink
                  userId={r.person.userId}
                  name={r.person.displayName}
                  className="block truncate text-label text-text"
                />
                <span className="block truncate text-meta text-text-subtle">
                  {r.person.headline || `@${r.person.handle}`}
                </span>
              </span>
            </li>
          ))}
          {data && !rows.length ? (
            <li className="text-meta text-text-subtle">No reactions to show.</li>
          ) : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

// ─── comments ───────────────────────────────────────────────────────────────

function Comments({ post, onPerson }: { post: Post; onPerson?: (id: string) => void }) {
  const { data, loading } = useNet<CommentPage>(`${POSTS}/${post.postId}/comments`, ['posts']);
  const [replyTo, setReplyTo] = React.useState<PostComment | null>(null);
  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      {post.can.comment ? (
        <CommentBox
          postId={post.postId}
          parent={replyTo}
          onDone={() => setReplyTo(null)}
          onCancel={() => setReplyTo(null)}
        />
      ) : (
        <p className="text-meta text-text-subtle">
          {post.controls.comments === 'off'
            ? 'Comments are turned off for this post.'
            : 'The author limited who can comment.'}
        </p>
      )}
      {loading && !data ? <p className="text-meta text-text-subtle">Loading comments…</p> : null}
      {data?.pinned ? (
        <CommentRow c={data.pinned} post={post} onReply={setReplyTo} onPerson={onPerson} />
      ) : null}
      {data?.items
        .filter((c) => c.commentId !== data.pinned?.commentId)
        .map((c) => (
          <CommentRow
            key={c.commentId}
            c={c}
            post={post}
            onReply={setReplyTo}
            onPerson={onPerson}
          />
        ))}
    </div>
  );
}

function CommentBox({
  postId,
  parent,
  onDone,
  onCancel,
}: {
  postId: string;
  parent: PostComment | null;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const actions = usePostActions();
  const { toast } = useToast();
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [stickers, setStickers] = React.useState(false);
  const ref = React.useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => {
    if (parent) {
      setText((t) => (t ? t : `@${parent.author.handle} `));
      ref.current?.focus();
    }
  }, [parent]);
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setBusy(true);
    try {
      await actions.comment(postId, t, parent ? (parent.parentId ?? parent.commentId) : null);
      setText('');
      onDone();
    } catch (e) {
      toast({ title: 'Couldn’t comment', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-1">
      {parent ? (
        <p className="text-meta text-text-subtle">
          Replying to {parent.author.displayName}{' '}
          <button className="text-accent hover:underline" onClick={onCancel}>
            Cancel
          </button>
        </p>
      ) : null}
      <div className="flex items-end gap-2">
        <Textarea
          ref={ref}
          rows={1}
          value={text}
          placeholder={parent ? 'Write a reply…' : 'Add a comment…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          className="min-h-10 flex-1 resize-none rounded-2xl"
          maxLength={1250}
        />
        <EmojiButton inputRef={ref} value={text} onChange={setText} maxLength={1250} />
        <AvatarStickerButton onClick={() => setStickers(true)} />
        <Button
          size="icon"
          onClick={send}
          disabled={!text.trim() || busy}
          aria-label="Send comment"
        >
          <Send className="size-4" />
        </Button>
      </div>
      <AvatarStickerDialog
        open={stickers}
        onOpenChange={setStickers}
        onSend={async (t, sticker) => {
          try {
            await actions.comment(
              postId,
              t,
              parent ? (parent.parentId ?? parent.commentId) : null,
              sticker,
            );
            onDone();
          } catch (e) {
            toast({
              title: 'Couldn’t send the sticker',
              description: errorText(e),
              tone: 'danger',
            });
          }
        }}
      />
    </div>
  );
}

function CommentRow({
  c,
  post,
  onReply,
  onPerson,
  reply,
}: {
  c: PostComment;
  post: Post;
  onReply: (c: PostComment) => void;
  onPerson?: (id: string) => void;
  reply?: boolean;
}) {
  const actions = usePostActions();
  const { toast } = useToast();
  const [liked, setLiked] = React.useState(c.likedByMe);
  const [showReplies, setShowReplies] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(c.text);
  const editRef = React.useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => setLiked(c.likedByMe), [c.likedByMe]);
  const like = () => {
    const on = !liked;
    setLiked(on);
    void actions.likeComment(c.commentId, on).catch((e) => {
      setLiked(!on);
      toast({ title: 'Couldn’t like', description: errorText(e), tone: 'danger' });
    });
  };
  const fail = (title: string) => (e: unknown) =>
    toast({ title, description: errorText(e), tone: 'danger' });
  return (
    <div className={cn('flex gap-2', reply && 'ml-10')}>
      <button onClick={() => onPerson?.(c.author.userId)}>
        <Avatar
          name={c.author.displayName}
          src={c.author.avatarUrl ? toApiUrl(c.author.avatarUrl) : null}
          size="sm"
        />
      </button>
      <div className="min-w-0 flex-1">
        <div
          className={cn(
            'rounded-xl bg-surface-raised px-3 py-2',
            c.pinned && 'ring-1 ring-accent/40',
          )}
        >
          <p className="flex items-center gap-1.5 text-meta">
            <PersonLink
              userId={c.author.userId}
              name={c.author.displayName}
              className="font-medium text-text"
            />
            {c.author.userId === post.author.userId ? (
              <span className="rounded bg-accent-soft px-1 text-[10px] text-accent">Author</span>
            ) : null}
            {c.pinned ? (
              <span className="flex items-center gap-0.5 text-text-subtle">
                <Pin className="size-3" /> Pinned
              </span>
            ) : null}
            <span className="ml-auto text-text-subtle">
              {shortAgo(c.createdAt)}
              {c.editedAt ? ' · edited' : ''}
            </span>
          </p>
          {editing ? (
            <div className="mt-1 flex flex-col gap-1">
              <Textarea
                ref={editRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={2}
              />
              <div className="flex items-center justify-end gap-1">
                <EmojiButton
                  inputRef={editRef}
                  value={draft}
                  onChange={setDraft}
                  maxLength={1250}
                  className="me-auto size-8"
                />
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={!draft.trim()}
                  onClick={() => {
                    setEditing(false);
                    void actions
                      .editComment(c.commentId, draft.trim())
                      .catch(fail('Couldn’t edit'));
                  }}
                >
                  Save
                </Button>
              </div>
            </div>
          ) : c.avatarSticker ? (
            <AvatarStickerView sticker={c.avatarSticker} className="mt-1 w-28" />
          ) : (
            <RichText
              text={c.text}
              className="text-label font-normal text-text"
              onMention={(h) => {
                const p = c.mentions.find((x) => x.handle === h);
                if (p) onPerson?.(p.userId);
              }}
            />
          )}
        </div>
        <div className="mt-0.5 flex items-center gap-3 px-2 text-meta text-text-subtle">
          <button
            onClick={like}
            className={cn('font-medium hover:underline', liked && 'text-accent')}
          >
            Like
            {c.likeCount + (liked ? 1 : 0) - (c.likedByMe ? 1 : 0) > 0
              ? ` · ${c.likeCount + (liked ? 1 : 0) - (c.likedByMe ? 1 : 0)}`
              : ''}
          </button>
          {post.can.comment ? (
            <button onClick={() => onReply(c)} className="font-medium hover:underline">
              Reply
            </button>
          ) : null}
          {post.mine && !c.parentId ? (
            <button
              onClick={() =>
                void actions
                  .pinComment(post.postId, c.pinned ? null : c.commentId)
                  .catch(fail('Couldn’t pin'))
              }
              className="font-medium hover:underline"
            >
              {c.pinned ? 'Unpin' : 'Pin'}
            </button>
          ) : null}
          {c.mine && !c.avatarSticker ? (
            <button onClick={() => setEditing(true)} className="font-medium hover:underline">
              Edit
            </button>
          ) : null}
          {c.canDelete ? (
            <button
              onClick={() => void actions.deleteComment(c.commentId).catch(fail('Couldn’t delete'))}
              className="font-medium hover:text-danger hover:underline"
            >
              Delete
            </button>
          ) : null}
        </div>
        {!reply && c.replyCount > 0 ? (
          <button
            onClick={() => setShowReplies((s) => !s)}
            className="mt-1 px-2 text-meta font-medium text-accent hover:underline"
          >
            {showReplies
              ? 'Hide replies'
              : `View ${c.replyCount} ${c.replyCount === 1 ? 'reply' : 'replies'}`}
          </button>
        ) : null}
        {showReplies ? (
          <Replies parent={c} post={post} onReply={onReply} onPerson={onPerson} />
        ) : null}
      </div>
    </div>
  );
}

function Replies({
  parent,
  post,
  onReply,
  onPerson,
}: {
  parent: PostComment;
  post: Post;
  onReply: (c: PostComment) => void;
  onPerson?: (id: string) => void;
}) {
  const { data } = useNet<CommentPage>(
    `${POSTS}/${post.postId}/comments?parentId=${parent.commentId}`,
    ['posts'],
  );
  return (
    <div className="mt-2 flex flex-col gap-2">
      {data?.items.map((r) => (
        <CommentRow
          key={r.commentId}
          c={r}
          post={post}
          onReply={onReply}
          onPerson={onPerson}
          reply
        />
      ))}
    </div>
  );
}
