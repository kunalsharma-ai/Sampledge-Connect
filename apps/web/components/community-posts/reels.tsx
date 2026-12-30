'use client';
import * as React from 'react';
import { Bookmark, MessageCircle, Play, Send, Volume2, VolumeX } from 'lucide-react';
import type { CpPost } from '@sampledge/contracts';
import { Dialog, DialogContent, StateView, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { clock, reactionsOf, useSeen } from '@/lib/community-posts';
import { CommunityIcon } from './community-icon';
import { ActionButton, ReactButton, ShareDialog, usePostActions } from './post-actions';
import { PostLinks, postFrom } from './post-card';
import { PostComments } from './post-comments';

/** Upright videos, one after the other: the one in the middle plays. */
export function ReelsView({
  reels,
  reactions,
  onChange,
  onEnd,
}: {
  reels: CpPost[];
  reactions: boolean;
  onChange: (p: CpPost) => void;
  /** Close to the last one: get more. */
  onEnd?: () => void;
}) {
  const [muted, setMuted] = React.useState(true);
  if (!reels.length)
    return (
      <StateView
        state="empty"
        title="No reels yet"
        description="Short videos from our team show here."
      />
    );
  return (
    <div
      className="mx-auto h-[max(420px,calc(100dvh-190px))] w-full max-w-[430px] snap-y snap-mandatory overflow-y-auto rounded-3xl bg-black [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      data-testid="cp-reels"
    >
      {reels.map((p, i) => (
        <Reel
          key={p.postId}
          post={p}
          reactions={reactions}
          muted={muted}
          onMuted={setMuted}
          onChange={onChange}
          onNear={i >= reels.length - 2 ? onEnd : undefined}
        />
      ))}
    </div>
  );
}

function Reel({
  post,
  reactions,
  muted,
  onMuted,
  onChange,
  onNear,
}: {
  post: CpPost;
  reactions: boolean;
  muted: boolean;
  onMuted: (m: boolean) => void;
  onChange: (p: CpPost) => void;
  onNear?: () => void;
}) {
  const box = useSeen(post);
  const video = React.useRef<HTMLVideoElement>(null);
  const near = React.useRef(onNear);
  near.current = onNear;
  const [paused, setPaused] = React.useState(true);
  const [comments, setComments] = React.useState(false);
  const [share, setShare] = React.useState(false);
  const latest = React.useRef(post);
  latest.current = post;
  const act = usePostActions(post, onChange);
  const m = post.media[0];
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        const v = video.current;
        if (!v) return;
        if (e && e.intersectionRatio > 0.6) {
          near.current?.();
          // Somebody who asked for less motion starts it themselves.
          if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
            void v.play().catch(() => undefined);
        } else v.pause();
      },
      { threshold: [0, 0.61, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [box]);
  if (!m) return null;
  const n = reactionsOf(post).total;
  const num = 'text-[12px] font-semibold leading-none text-white [text-shadow:0_1px_3px_#000]';
  return (
    <section
      ref={box}
      aria-label={post.title || 'Reel'}
      className="relative flex h-full w-full snap-start items-center justify-center overflow-hidden bg-black"
      data-testid="cp-reel"
    >
      <video
        ref={video}
        src={toApiUrl(m.url!)}
        poster={m.posterUrl ? toApiUrl(m.posterUrl) : undefined}
        muted={muted}
        loop
        playsInline
        preload="metadata"
        aria-label={m.alt || post.title || 'Reel'}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        className="size-full object-contain"
      />
      <button
        type="button"
        aria-label={paused ? 'Play' : 'Pause'}
        onClick={() => {
          const v = video.current;
          if (v) void (v.paused ? v.play().catch(() => undefined) : v.pause());
        }}
        className="absolute inset-0 grid place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
      >
        {paused ? (
          <span className="grid size-16 place-items-center rounded-full bg-black/55 text-white">
            <Play className="ms-1 size-7 fill-current" />
          </span>
        ) : null}
      </button>
      <span className="absolute end-3 top-3 flex items-center gap-2">
        {m.seconds ? (
          <span className="rounded-full bg-black/55 px-2.5 py-1 text-[12px] font-semibold text-white">
            {clock(m.seconds)}
          </span>
        ) : null}
        <button
          type="button"
          aria-label={muted ? 'Sound on' : 'Sound off'}
          onClick={() => onMuted(!muted)}
          className="grid size-10 place-items-center rounded-full bg-black/55 text-white hover:bg-black/75"
        >
          {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
        </button>
      </span>
      <div className="absolute bottom-4 end-3 flex flex-col items-center gap-1.5">
        {reactions ? (
          <>
            <ReactButton dark post={post} onReact={(r) => void act.react(r)} />
            <span className={num}>{n || ' '}</span>
          </>
        ) : null}
        {post.commentsOn ? (
          <>
            <ActionButton
              dark
              label="Comments"
              icon={<MessageCircle className="size-5" />}
              onClick={() => setComments(true)}
            />
            <span className={num}>{post.comments || ' '}</span>
          </>
        ) : null}
        {post.canShare ? (
          <ActionButton
            dark
            label="Share"
            icon={<Send className="size-5" />}
            onClick={() => setShare(true)}
          />
        ) : null}
        <ActionButton
          dark
          label={post.mine.saved ? 'Saved' : 'Save'}
          aria-pressed={post.mine.saved}
          icon={<Bookmark className={cn('size-5', post.mine.saved && 'fill-current')} />}
          onClick={() => void act.save()}
        />
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent pb-4 pe-20 ps-4 pt-16 text-white">
        <p className="flex items-center gap-2 text-label font-semibold">
          <CommunityIcon community={post.communities[0] ?? null} className="size-8 rounded-xl" />
          <span className="truncate">{postFrom(post)}</span>
        </p>
        {post.title ? (
          <p className="mt-2 line-clamp-2 break-words text-body font-bold">{post.title}</p>
        ) : null}
        {post.text ? <p className="mt-1 line-clamp-2 break-words text-meta">{post.text}</p> : null}
        {post.links[0] ? (
          <a
            href={post.links[0].url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="pointer-events-auto mt-2 inline-flex max-w-full rounded-full bg-white px-4 py-1.5 text-label font-semibold text-black"
          >
            <span className="truncate">{post.links[0].label || 'Open link'}</span>
          </a>
        ) : null}
      </div>
      <Dialog open={comments} onOpenChange={setComments}>
        <DialogContent
          title="Comments"
          className="p-0"
          titleClassName="px-5 pt-5"
          bodyClassName="mt-3"
        >
          {post.links.length > 1 ? <PostLinks post={post} /> : null}
          <PostComments
            post={post}
            onCount={(c) =>
              c !== latest.current.comments && onChange({ ...latest.current, comments: c })
            }
          />
        </DialogContent>
      </Dialog>
      {share ? <ShareDialog post={post} open onOpenChange={setShare} /> : null}
    </section>
  );
}
