'use client';
import * as React from 'react';
import { ExternalLink, Pin, PinOff } from 'lucide-react';
import type { CpPost } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { hostOf, useSeen } from '@/lib/community-posts';
import { sinceText } from '@/lib/jobs';
import { CommunityIcon } from './community-icon';
import { PostActionRow, PostNumbers, ShareDialog, usePostActions } from './post-actions';
import { PostComments } from './post-comments';
import { PostMedia } from './post-media';

const LINK = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)])/g;
/** Words with working web addresses. */
export function PostText({ text, whole }: { text: string; whole?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const long = !whole && (text.length > 420 || text.split('\n').length > 7);
  return (
    <div>
      <p
        className={cn(
          'whitespace-pre-wrap break-words text-body font-normal leading-relaxed text-text',
          long && !open && 'line-clamp-5',
        )}
      >
        {text.split(LINK).map((x, i) =>
          i % 2 ? (
            <a
              key={i}
              href={x}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="break-all text-accent underline underline-offset-2"
            >
              {x}
            </a>
          ) : (
            x
          ),
        )}
      </p>
      {long ? (
        <button
          type="button"
          className="mt-1 min-h-7 text-label font-semibold text-accent hover:underline"
          onClick={() => setOpen(!open)}
        >
          {open ? 'Show less' : 'Read more'}
        </button>
      ) : null}
    </div>
  );
}

export function PostLinks({ post }: { post: CpPost }) {
  if (!post.links.length) return null;
  return (
    <div className="flex flex-col gap-2 px-4 sm:px-5">
      {post.links.map((l) => (
        <a
          key={l.url}
          href={l.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          data-testid="cp-link"
          className="group flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-surface-sunken/60 px-4 py-3 transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-label font-semibold text-text group-hover:text-accent">
              {l.label || 'Open link'}
            </span>
            <span className="block truncate text-[12px] text-text-muted">{hostOf(l.url)}</span>
          </span>
          <ExternalLink className="size-4 shrink-0 text-text-muted" aria-hidden />
        </a>
      ))}
    </div>
  );
}

/** Which communities a post is in, never who is in them. */
export const postFrom = (p: CpPost) =>
  p.everyone || !p.communities.length
    ? 'SampConnect'
    : p.communities.length < 3
      ? p.communities.map((c) => c.name).join(' · ')
      : `${p.communities[0]!.name} and ${p.communities.length - 1} more`;

export function PostCard({
  post,
  reactions,
  onChange,
  whole,
}: {
  post: CpPost;
  reactions: boolean;
  onChange: (p: CpPost) => void;
  /** On its own page: all words, comments open. */
  whole?: boolean;
}) {
  const ref = useSeen(post);
  const act = usePostActions(post, onChange);
  const [comments, setComments] = React.useState(!!whole);
  const [share, setShare] = React.useState(false);
  const latest = React.useRef(post);
  latest.current = post;
  return (
    <article
      ref={ref}
      aria-label={post.title || postFrom(post)}
      data-testid="cp-post"
      className="flex flex-col overflow-visible rounded-3xl border border-border bg-surface shadow-sm"
    >
      <header className="flex items-center gap-3 px-4 pb-3 pt-4 sm:px-5">
        <CommunityIcon community={post.communities[0] ?? null} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-label font-semibold text-text">{postFrom(post)}</p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-text-muted">
            <span>{sinceText(post.publishedAt)}</span>
            {post.editedAt ? <span>· Edited</span> : null}
            {post.pinned || post.mine.pinned ? (
              <span className="inline-flex items-center gap-1 font-semibold text-text">
                · <Pin className="size-3" aria-hidden /> {post.pinned ? 'Pinned' : 'Pinned by you'}
              </span>
            ) : null}
          </p>
        </div>
        {post.pinned ? null : (
          <button
            type="button"
            aria-pressed={post.mine.pinned}
            aria-label={post.mine.pinned ? 'Unpin from my list' : 'Pin to the top of my list'}
            title={post.mine.pinned ? 'Unpin from my list' : 'Pin to the top of my list'}
            onClick={() => void act.pin()}
            data-testid="cp-pin"
            className="grid size-10 shrink-0 place-items-center rounded-full text-text-muted hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {post.mine.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </button>
        )}
      </header>
      <div className="flex flex-col gap-3 pb-3">
        {post.title || post.text ? (
          <div className="flex flex-col gap-1.5 px-4 sm:px-5">
            {post.title ? (
              <h2 className="break-words text-[19px] font-bold leading-snug text-text">
                {post.title}
              </h2>
            ) : null}
            {post.text ? <PostText text={post.text} whole={whole} /> : null}
          </div>
        ) : null}
        {post.media.length ? <PostMedia post={post} /> : null}
        <PostLinks post={post} />
      </div>
      <PostNumbers post={post} onComments={() => setComments(true)} />
      <PostActionRow
        post={post}
        reactions={reactions}
        commentsOpen={comments}
        onComments={() => setComments(!comments)}
        onShare={() => setShare(true)}
        onReact={(r) => void act.react(r)}
        onSave={() => void act.save()}
      />
      {comments && post.commentsOn ? (
        <PostComments
          post={post}
          onCount={(n) =>
            n !== latest.current.comments && onChange({ ...latest.current, comments: n })
          }
        />
      ) : null}
      {share ? <ShareDialog post={post} open onOpenChange={setShare} /> : null}
    </article>
  );
}
