'use client';
import * as React from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  MapPin,
  Music2,
  Play,
  RefreshCw,
} from 'lucide-react';
import {
  CELEBRATION_META,
  compactCount,
  mediaLookMatrix,
  type MediaLook,
  type Post,
  type PostMedia,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { usePostMediaSrc } from '@/lib/post-media';
import { formatBytes } from '@/lib/uploads';
import { trackPostLinkClick, trackPostView, trackVideoWatch } from '@/lib/insights';

const isVideo = (m: PostMedia) => m.mimeType.startsWith('video/');

/**
 * Shown in place of a photo or video that still won't load after a fresh link: the file is
 * gone from the server, or this browser can't play its format (an iPhone HEVC video, say).
 * Better than a black box: it says so, and offers a retry and the file itself.
 */
export function MediaUnavailable({
  kind,
  href,
  onRetry,
  className,
}: {
  kind: 'photo' | 'video';
  href: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={kind === 'video' ? 'Video can’t be shown' : 'Photo can’t be shown'}
      className={cn(
        'flex h-full min-h-40 w-full flex-col items-center justify-center gap-2 bg-surface-sunken p-4 text-center',
        className,
      )}
      data-testid="media-unavailable"
    >
      <p className="text-label text-text">
        {kind === 'video' ? 'This video can’t be played here' : 'This photo can’t be shown'}
      </p>
      <p className="max-w-xs text-meta text-text-subtle">
        It may have been removed from the server, or its format isn’t supported by this browser.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="sm" variant="secondary" onClick={onRetry}>
          <RefreshCw /> Try again
        </Button>
        {href ? (
          <Button size="sm" variant="ghost" asChild>
            <a href={`${href}${href.includes('?') ? '&' : '?'}download=1`} rel="noopener">
              <Download /> Download
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * A media's colour edits (filter and adjustments) as a CSS filter: an inline SVG
 * feColorMatrix built from the same matrix the phone app uses. The file itself is untouched.
 */
export function useLook(look: MediaLook | null | undefined): {
  defs: React.ReactNode;
  filter: string | undefined;
} {
  const id = `look-${React.useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const matrix = mediaLookMatrix(look);
  if (!matrix) return { defs: null, filter: undefined };
  return {
    defs: (
      <svg width="0" height="0" className="absolute" aria-hidden>
        <filter id={id} colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={matrix.join(' ')} />
        </filter>
      </svg>
    ),
    filter: `url(#${id})`,
  };
}

/** A post photo with its colour edits. */
export function MediaImg({
  media,
  className,
  alt,
  loading,
}: {
  media: PostMedia;
  className?: string;
  alt?: string;
  loading?: 'lazy' | 'eager';
}) {
  const look = useLook(media.look);
  const file = usePostMediaSrc(media);
  if (file.failed) return <MediaUnavailable kind="photo" href={file.src} onRetry={file.retry} />;
  return (
    <>
      {look.defs}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={file.src}
        onError={file.onError}
        alt={alt ?? (media.alt || media.caption || 'Photo')}
        loading={loading}
        className={className}
        style={look.filter ? { filter: look.filter } : undefined}
      />
    </>
  );
}

/** Keeps a <video> inside its trim: starts at the trim start, stops (or loops) at its end. */
export function trimHandlers(media: Pick<PostMedia, 'trim'>, loop?: boolean) {
  const t = media.trim;
  if (!t) return {};
  const start = t.startMs / 1000;
  const end = t.endMs / 1000;
  return {
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      e.currentTarget.currentTime = start;
    },
    onTimeUpdate: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const el = e.currentTarget;
      if (el.currentTime < start - 0.3) el.currentTime = start;
      else if (el.currentTime >= end) {
        el.currentTime = start;
        if (!loop) el.pause();
      }
    },
  };
}

/** A video that reports how long it was watched (for the author's insights). */
function TrackedVideo({
  postId,
  media,
  poster,
  className,
  vertical,
}: {
  postId: string;
  media: PostMedia;
  poster?: PostMedia | null;
  className?: string;
  vertical?: boolean;
}) {
  const started = React.useRef<number | null>(null);
  const viewed = React.useRef(false);
  const look = useLook(media.look);
  const file = usePostMediaSrc(media);
  const cover = usePostMediaSrc(poster);
  const trim = trimHandlers(media, vertical);
  const flush = (el: HTMLVideoElement) => {
    if (started.current === null) return;
    trackVideoWatch(postId, Math.max(0, el.currentTime - started.current));
    started.current = null;
  };
  if (file.failed) return <MediaUnavailable kind="video" href={file.src} onRetry={file.retry} />;
  return (
    <>
      {look.defs}
      <video
        src={file.src}
        onError={file.onError}
        poster={cover.src || undefined}
        style={look.filter ? { filter: look.filter } : undefined}
        {...trim}
        controls
        playsInline
        preload="metadata"
        aria-label={media.alt || 'Video'}
        loop={vertical}
        className={cn('h-full w-full bg-black object-contain', className)}
        onPlay={(e) => {
          started.current = e.currentTarget.currentTime;
          if (!viewed.current) {
            viewed.current = true;
            trackPostView(postId);
          }
        }}
        onPause={(e) => flush(e.currentTarget)}
        onEnded={(e) => flush(e.currentTarget)}
      />
    </>
  );
}

function PhotoGrid({ post, onOpen }: { post: Post; onOpen: (i: number) => void }) {
  const m = post.media;
  const shown = m.slice(0, 4);
  const extra = m.length - shown.length;
  return (
    <div
      className={cn(
        'grid gap-0.5 overflow-hidden rounded-lg',
        shown.length === 1 ? 'grid-cols-1' : 'grid-cols-2',
      )}
    >
      {shown.map((x, i) => (
        <button
          key={x.attachmentId}
          onClick={() => onOpen(i)}
          className={cn(
            'relative overflow-hidden bg-surface-raised',
            shown.length === 1 ? 'max-h-[560px]' : 'aspect-square',
            shown.length === 3 && i === 0 && 'row-span-2 aspect-auto',
          )}
        >
          <MediaImg
            media={x}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
          />
          {i === shown.length - 1 && extra > 0 ? (
            <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-h2 text-white">
              +{extra}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function Carousel({
  post,
  start = 0,
  className,
}: {
  post: Post;
  start?: number;
  className?: string;
}) {
  const [i, setI] = React.useState(start);
  const n = post.media.length;
  const m = post.media[i];
  if (!m) return null;
  return (
    <div className={cn('relative overflow-hidden rounded-lg bg-black', className)}>
      <div className="flex aspect-[4/5] max-h-[620px] w-full items-center justify-center">
        {isVideo(m) ? (
          <TrackedVideo key={m.attachmentId} postId={post.postId} media={m} />
        ) : (
          <MediaImg
            key={m.attachmentId}
            media={m}
            alt={m.alt || m.caption || `Slide ${i + 1}`}
            className="h-full w-full animate-[sc-fade-in_200ms_ease-out] object-contain"
          />
        )}
      </div>
      {m.caption ? (
        <p className="absolute inset-x-0 bottom-8 mx-3 rounded-md bg-black/55 px-3 py-1.5 text-label text-white">
          {m.caption}
        </p>
      ) : null}
      {n > 1 ? (
        <>
          <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-meta text-white">
            {i + 1}/{n}
          </span>
          {i > 0 ? (
            <button
              aria-label="Previous slide"
              onClick={() => setI(i - 1)}
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/85 p-1.5 text-black shadow hover:bg-white"
            >
              <ChevronLeft className="size-4" />
            </button>
          ) : null}
          {i < n - 1 ? (
            <button
              aria-label="Next slide"
              onClick={() => setI(i + 1)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/85 p-1.5 text-black shadow hover:bg-white"
            >
              <ChevronRight className="size-4" />
            </button>
          ) : null}
          <div className="absolute inset-x-0 bottom-2 flex justify-center gap-1">
            {post.media.map((x, k) => (
              <button
                key={x.attachmentId}
                aria-label={`Slide ${k + 1}`}
                onClick={() => setI(k)}
                className={cn(
                  'h-1.5 rounded-full transition-all',
                  k === i ? 'w-4 bg-white' : 'w-1.5 bg-white/50',
                )}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** Everything a post shows below its words, by format. */
export function PostBody({
  post,
  onDownload,
  onVote,
  compact,
}: {
  post: Post;
  onDownload: (m: PostMedia) => void;
  onVote: (options: number[]) => void;
  compact?: boolean;
}) {
  const [lightbox, setLightbox] = React.useState<number | null>(null);
  const coverFile = usePostMediaSrc(post.cover);
  const cover = coverFile.src || undefined;
  const m0 = post.media[0];
  const m0File = usePostMediaSrc(m0);
  let body: React.ReactNode = null;
  switch (post.format) {
    case 'photo':
      body =
        lightbox !== null ? (
          <div className="relative">
            <Carousel post={post} start={lightbox} />
            <button
              onClick={() => setLightbox(null)}
              className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-0.5 text-meta text-white"
            >
              Back to grid
            </button>
          </div>
        ) : (
          <PhotoGrid post={post} onOpen={setLightbox} />
        );
      break;
    case 'carousel':
      body = <Carousel post={post} />;
      break;
    case 'video':
      body = m0 ? (
        <div className="aspect-video overflow-hidden rounded-lg bg-black">
          <TrackedVideo postId={post.postId} media={m0} poster={post.cover} />
        </div>
      ) : null;
      break;
    case 'reel':
      body = m0 ? (
        <div
          className={cn(
            'mx-auto aspect-[9/16] overflow-hidden rounded-xl bg-black shadow-md',
            compact ? 'max-h-[360px]' : 'max-h-[640px]',
          )}
        >
          <TrackedVideo postId={post.postId} media={m0} poster={post.cover} vertical />
        </div>
      ) : null;
      break;
    case 'audio':
      body = m0 ? (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-gradient-to-br from-accent-soft to-surface p-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg">
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover} alt="" className="size-12 rounded-lg object-cover" />
            ) : (
              <Music2 className="size-5" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-label text-text">{post.title || m0.fileName}</p>
            <audio
              src={m0File.src}
              onError={m0File.onError}
              controls
              preload="metadata"
              className="mt-1 h-9 w-full"
              onPlay={() => trackPostView(post.postId)}
            />
          </div>
        </div>
      ) : null;
      break;
    case 'document':
      body = m0 ? (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-raised p-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-danger/10 text-danger">
            <FileText className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-label text-text">{post.title || m0.fileName}</p>
            <p className="text-meta text-text-subtle">
              {m0.fileName.split('.').pop()?.toUpperCase()} · {formatBytes(m0.sizeBytes)}
            </p>
          </div>
          {m0.mimeType === 'application/pdf' ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                trackPostView(post.postId);
                window.open(m0File.src, '_blank', 'noopener');
              }}
            >
              Open
            </Button>
          ) : null}
          {post.can.download ? (
            <Button variant="secondary" size="sm" onClick={() => onDownload(m0)}>
              <Download className="size-4" /> Download
            </Button>
          ) : null}
        </div>
      ) : null;
      break;
    case 'link':
      body = post.link ? (
        <a
          href={post.link.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          onClick={() => trackPostLinkClick(post.postId)}
          className="flex items-center gap-3 rounded-lg border border-border bg-surface-raised p-3 transition-colors hover:border-accent"
        >
          <span className="flex size-10 items-center justify-center rounded-md bg-accent-soft text-accent">
            <ExternalLink className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-label text-text">
              {post.title || post.link.domain}
            </span>
            <span className="block truncate text-meta text-text-subtle">{post.link.url}</span>
          </span>
        </a>
      ) : null;
      break;
    case 'article':
    case 'celebration':
    case 'event':
    case 'text':
      body = m0 ? (
        <MediaImg
          media={m0}
          alt={m0.alt || ''}
          loading="lazy"
          className="max-h-[420px] w-full rounded-lg object-cover"
        />
      ) : null;
      break;
    case 'poll':
      body = post.poll ? <PollView post={post} onVote={onVote} /> : null;
      break;
  }
  return (
    <div className="flex flex-col gap-2">
      {post.format === 'celebration' && post.celebration ? (
        <div className="relative overflow-hidden rounded-lg bg-gradient-to-br from-accent to-accent-2 p-5 text-center text-white">
          <div className="pointer-events-none absolute inset-0 opacity-30 [background:radial-gradient(circle_at_20%_20%,white_0,transparent_25%),radial-gradient(circle_at_80%_70%,white_0,transparent_20%)]" />
          <p className="text-[44px] leading-none">{CELEBRATION_META[post.celebration].emoji}</p>
          <p className="mt-2 text-overline uppercase tracking-wider opacity-90">
            {CELEBRATION_META[post.celebration].label}
          </p>
          {post.title ? <p className="mt-1 font-display text-h2">{post.title}</p> : null}
        </div>
      ) : null}
      {post.format === 'event' && post.event ? <EventCard post={post} /> : null}
      {body}
      {post.location ? (
        <p className="flex items-center gap-1 text-meta text-text-subtle">
          <MapPin className="size-3.5" /> {post.location}
        </p>
      ) : null}
      {post.cta ? (
        <a
          href={post.cta.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          onClick={() => trackPostLinkClick(post.postId)}
          className="inline-flex w-fit items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-label font-medium text-accent-fg shadow-sm transition-transform hover:scale-[1.02]"
        >
          {post.cta.label} <ExternalLink className="size-3.5" />
        </a>
      ) : null}
    </div>
  );
}

function EventCard({ post }: { post: Post }) {
  const e = post.event!;
  const d = new Date(e.startsAt);
  return (
    <div className="flex gap-3 rounded-lg border border-border bg-surface-raised p-3">
      <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-md bg-accent text-accent-fg">
        <span className="text-overline uppercase">
          {d.toLocaleDateString(undefined, { month: 'short' })}
        </span>
        <span className="text-h2 leading-none">{d.getDate()}</span>
      </div>
      <div className="min-w-0">
        <p className="text-label text-text">{post.title}</p>
        <p className="flex items-center gap-1 text-meta text-text-muted">
          <CalendarDays className="size-3.5" />
          {d.toLocaleString(undefined, {
            weekday: 'short',
            hour: 'numeric',
            minute: '2-digit',
          })}
          {e.endsAt
            ? ` – ${new Date(e.endsAt).toLocaleString(undefined, { hour: 'numeric', minute: '2-digit' })}`
            : ''}
        </p>
        {e.where ? <p className="text-meta text-text-subtle">{e.where}</p> : null}
        {e.url ? (
          <a
            href={e.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={() => trackPostLinkClick(post.postId)}
            className="text-meta font-medium text-accent hover:underline"
          >
            Join or get tickets
          </a>
        ) : null}
      </div>
    </div>
  );
}

function PollView({ post, onVote }: { post: Post; onVote: (o: number[]) => void }) {
  const p = post.poll!;
  const [picked, setPicked] = React.useState<number[]>([]);
  const showResults = p.myVotes.length > 0 || p.closed || post.mine;
  const total = p.totalVotes ?? 0;
  return (
    <div className="flex flex-col gap-1.5">
      {p.options.map((o, i) => {
        const pct =
          showResults && o.votes !== null && total ? Math.round((o.votes / total) * 100) : 0;
        const mine = p.myVotes.includes(i);
        return showResults ? (
          <div
            key={i}
            className={cn(
              'relative overflow-hidden rounded-md border px-3 py-2 text-label',
              mine ? 'border-accent' : 'border-border',
            )}
          >
            <div
              className="absolute inset-y-0 left-0 bg-accent-soft transition-[width] duration-700 ease-out"
              style={{ width: `${pct}%` }}
            />
            <div className="relative flex justify-between gap-2 text-text">
              <span>
                {o.text} {mine ? '✓' : ''}
              </span>
              {o.votes !== null ? <span className="text-text-muted">{pct}%</span> : null}
            </div>
          </div>
        ) : (
          <button
            key={i}
            onClick={() =>
              p.multiple
                ? setPicked((x) => (x.includes(i) ? x.filter((k) => k !== i) : [...x, i]))
                : onVote([i])
            }
            className={cn(
              'rounded-full border px-3 py-2 text-left text-label font-medium transition-colors',
              picked.includes(i)
                ? 'border-accent bg-accent-soft text-text'
                : 'border-accent/60 text-accent hover:bg-accent-soft',
            )}
          >
            {o.text}
          </button>
        );
      })}
      <div className="flex items-center gap-2 text-meta text-text-subtle">
        {p.totalVotes !== null ? <span>{compactCount(p.totalVotes)} votes</span> : null}
        <span>
          ·{' '}
          {p.closed
            ? 'Final results'
            : `Closes ${new Date(p.closesAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}
        </span>
        {p.multiple && !showResults ? (
          <Button
            size="sm"
            className="ml-auto"
            disabled={!picked.length}
            onClick={() => onVote(picked)}
          >
            Vote
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** A video's first frame (after its trim start) as a still thumbnail. */
function ThumbVideo({ media }: { media: PostMedia }) {
  const file = usePostMediaSrc(media);
  if (file.failed) return <div className="h-full w-full bg-surface-sunken" aria-hidden />;
  return (
    <video
      src={`${file.src}#t=${media.trim ? media.trim.startMs / 1000 + 0.5 : 0.5}`}
      onError={file.onError}
      muted
      preload="metadata"
      className="h-full w-full object-cover"
    />
  );
}

/** Small square thumbnail for grids and the Content manager. */
export function PostThumb({ post, className }: { post: Post; className?: string }) {
  const m = post.cover ?? post.media[0];
  const label =
    post.format === 'poll'
      ? '📊'
      : post.format === 'event'
        ? '📅'
        : post.format === 'celebration' && post.celebration
          ? CELEBRATION_META[post.celebration].emoji
          : post.format === 'document'
            ? '📄'
            : post.format === 'audio'
              ? '🎵'
              : post.format === 'link'
                ? '🔗'
                : null;
  return (
    <div className={cn('relative overflow-hidden bg-surface-raised', className)}>
      {m && m.mimeType.startsWith('image/') ? (
        <MediaImg
          media={m}
          alt={m.alt || ''}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      ) : m && isVideo(m) ? (
        <ThumbVideo media={m} />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-accent-soft to-surface p-2 text-center">
          {label ? <span className="text-2xl">{label}</span> : null}
          <span className="line-clamp-3 text-meta text-text-muted">
            {post.title || post.text || post.quote?.text || ''}
          </span>
        </div>
      )}
      {post.format === 'video' || post.format === 'reel' ? (
        <Play className="absolute right-1.5 top-1.5 size-4 fill-white text-white drop-shadow" />
      ) : null}
      {post.format === 'carousel' ? (
        <span className="absolute right-1.5 top-1.5 rounded bg-black/60 px-1 text-[10px] text-white">
          1/{post.media.length}
        </span>
      ) : null}
    </div>
  );
}
