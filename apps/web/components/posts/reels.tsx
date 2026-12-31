'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import { Heart, MessageCircle, Send, Volume2, VolumeX } from 'lucide-react';
import { compactCount, type FeedItem, type Post } from '@sampledge/contracts';
import { Avatar, Button, StateView, cn, useToast, PersonLink } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { trackPostView, trackVideoWatch } from '@/lib/insights';
import { postLink, usePostActions } from '@/lib/posts';
import { errorText } from '../network/ui';
import { MediaUnavailable, trimHandlers, useLook } from './media';
import { usePostMediaSrc } from '@/lib/post-media';

/**
 * Reels: one vertical video per screen, snapping as you scroll. The one in view plays
 * (muted until you turn the sound on), the rest pause. Like, comment and share on the side.
 */
export function ReelsPlayer({
  items,
  hasMore,
  onMore,
  onComments,
  onPerson,
}: {
  items: FeedItem[];
  hasMore: boolean;
  onMore: () => void;
  onComments: (p: Post) => void;
  onPerson: (userId: string) => void;
}) {
  const [muted, setMuted] = React.useState(true);
  const reels = items.filter((i) => i.post.media[0]?.mimeType.startsWith('video/'));
  if (!reels.length)
    return (
      <StateView
        state="empty"
        title="No reels yet"
        description="Short vertical videos from people you follow show here."
      />
    );
  return (
    <div className="mx-auto h-[min(720px,calc(100dvh-300px))] w-full max-w-[440px] snap-y snap-mandatory overflow-y-auto rounded-2xl bg-black scrollbar-none">
      {reels.map((it, i) => (
        <Reel
          key={it.key}
          post={it.post}
          muted={muted}
          setMuted={setMuted}
          onComments={onComments}
          onPerson={onPerson}
          onNear={i >= reels.length - 2 && hasMore ? onMore : undefined}
        />
      ))}
    </div>
  );
}

function Reel({
  post,
  muted,
  setMuted,
  onComments,
  onPerson,
  onNear,
}: {
  post: Post;
  muted: boolean;
  setMuted: (m: boolean) => void;
  onComments: (p: Post) => void;
  onPerson: (userId: string) => void;
  onNear?: () => void;
}) {
  const box = React.useRef<HTMLDivElement>(null);
  const vid = React.useRef<HTMLVideoElement>(null);
  const [active, setActive] = React.useState(false);
  const [burst, setBurst] = React.useState(0);
  const watched = React.useRef<{ from: number } | null>(null);
  const viewed = React.useRef(false);
  const actions = usePostActions();
  const { toast } = useToast();
  const m = post.media[0]!;
  const look = useLook(m.look);
  const file = usePostMediaSrc(m);
  const cover = usePostMediaSrc(post.cover);
  const trim = trimHandlers(m, true);

  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setActive(!!e && e.intersectionRatio > 0.6), {
      threshold: [0, 0.6, 1],
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  React.useEffect(() => {
    const v = vid.current;
    if (!v) return;
    if (active) {
      onNear?.();
      void v.play().catch(() => undefined);
      watched.current = { from: v.currentTime };
      if (!viewed.current) {
        viewed.current = true;
        trackPostView(post.postId);
      }
    } else {
      v.pause();
      if (watched.current) {
        trackVideoWatch(post.postId, Math.max(0, v.currentTime - watched.current.from));
        watched.current = null;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const like = async () => {
    if (!post.can.react) return;
    try {
      if (post.myReaction) await actions.unreact(post.postId);
      else {
        setBurst((b) => b + 1);
        await actions.react(post.postId, 'like');
      }
    } catch (e) {
      toast({ title: 'Couldn’t react', description: errorText(e), tone: 'danger' });
    }
  };
  const share = async () => {
    const url = postLink(post.postId);
    try {
      const native = typeof navigator.share === 'function';
      if (native) await navigator.share({ url, title: post.title || 'Reel' });
      else {
        await navigator.clipboard.writeText(url);
        toast({ title: 'Link copied', tone: 'success' });
      }
      void actions.shared(post.postId, native ? 'device' : 'link').catch(() => undefined);
    } catch {
      /* cancelled */
    }
  };

  return (
    <div ref={box} className="relative flex h-full snap-start items-center justify-center">
      {look.defs}
      {file.failed ? (
        <MediaUnavailable kind="video" href={file.src} onRetry={file.retry} />
      ) : (
        <video
          ref={vid}
          src={file.src}
          onError={file.onError}
          poster={cover.src || undefined}
          muted={muted}
          loop={!m.trim}
          playsInline
          preload="metadata"
          aria-label={m.alt || post.text || 'Reel'}
          className="h-full w-full object-cover"
          style={look.filter ? { filter: look.filter } : undefined}
          onClick={(e) =>
            e.currentTarget.paused ? void e.currentTarget.play() : e.currentTarget.pause()
          }
          onDoubleClick={() => !post.myReaction && void like()}
          {...trim}
        />
      )}
      {burst ? (
        <motion.span
          key={burst}
          initial={{ scale: 0.3, opacity: 0 }}
          animate={{ scale: [0.3, 1.2, 1], opacity: [0, 1, 0] }}
          transition={{ duration: 0.8 }}
          className="pointer-events-none absolute"
        >
          <Heart className="size-24 fill-white text-white drop-shadow-lg" />
        </motion.span>
      ) : null}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 to-transparent" />
      <div className="absolute bottom-4 left-4 right-16 flex flex-col gap-2 text-white">
        <button
          className="flex items-center gap-2 self-start"
          onClick={() => onPerson(post.author.userId)}
        >
          <Avatar
            name={post.author.displayName}
            who={post.author.userId}
            src={post.author.avatarUrl ? toApiUrl(post.author.avatarUrl) : null}
            size="sm"
          />
          <span className="text-label font-semibold drop-shadow">
            <PersonLink userId={post.author.userId} name={post.author.displayName} />
          </span>
        </button>
        {post.text ? <p className="line-clamp-3 text-body drop-shadow">{post.text}</p> : null}
      </div>
      <div className="absolute bottom-4 right-2 flex flex-col items-center gap-4 text-white">
        <SideButton
          label={post.myReaction ? 'Unlike' : 'Like'}
          onClick={() => void like()}
          disabled={!post.can.react}
          count={post.counts.reactions}
        >
          <Heart className={cn('size-7', post.myReaction && 'fill-[#ff3b5c] text-[#ff3b5c]')} />
        </SideButton>
        <SideButton label="Comments" onClick={() => onComments(post)} count={post.counts.comments}>
          <MessageCircle className="size-7" />
        </SideButton>
        <SideButton label="Share" onClick={() => void share()} disabled={!post.can.share}>
          <Send className="size-7" />
        </SideButton>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={muted ? 'Sound on' : 'Sound off'}
          onClick={() => setMuted(!muted)}
          className="text-white hover:bg-white/15"
        >
          {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
        </Button>
      </div>
    </div>
  );
}

function SideButton({
  label,
  onClick,
  disabled,
  count,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  count?: number | null;
  children: React.ReactNode;
}) {
  return (
    <button
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="flex flex-col items-center gap-0.5 drop-shadow transition-transform active:scale-90 disabled:opacity-40"
    >
      {children}
      {count !== undefined && count !== null ? (
        <span className="text-meta font-semibold">{compactCount(count)}</span>
      ) : null}
    </button>
  );
}
