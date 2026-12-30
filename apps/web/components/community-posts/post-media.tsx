'use client';
import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CpMedia, CpPost } from '@sampledge/contracts';
import { Dialog, DialogContent, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';

const src = (url: string | null) => (url ? toApiUrl(url) : undefined);

export function PostVideo({ media, className }: { media: CpMedia; className?: string }) {
  const tall = media.height > media.width;
  return (
    <video
      controls
      playsInline
      preload="metadata"
      controlsList="nodownload noplaybackrate"
      src={src(media.url)}
      poster={src(media.posterUrl)}
      aria-label={media.alt || 'Video'}
      style={{ aspectRatio: `${media.width} / ${media.height}` }}
      className={cn(
        'mx-auto block max-h-[70dvh] bg-black',
        tall ? 'w-auto max-w-full rounded-2xl' : 'w-full',
        className,
      )}
      data-testid="cp-video"
    />
  );
}

/** Pictures side by side, the video under them. A picture opens large. */
export function PostMedia({ post }: { post: CpPost }) {
  const pictures = post.media.filter((m) => m.kind === 'image');
  const video = post.media.find((m) => m.kind === 'video');
  const [at, setAt] = React.useState<number | null>(null);
  const shown = pictures.slice(0, 4);
  const more = pictures.length - shown.length;
  return (
    <div className="flex flex-col gap-1">
      {shown.length ? (
        <div
          className={cn(
            'grid gap-1 overflow-hidden',
            shown.length === 1 ? 'grid-cols-1' : 'grid-cols-2',
          )}
        >
          {shown.map((m, i) => (
            <button
              key={m.mediaId}
              type="button"
              onClick={() => setAt(i)}
              aria-label={m.alt || `Open picture ${i + 1} of ${pictures.length}`}
              className={cn(
                'group relative block w-full overflow-hidden bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
                shown.length === 3 && i === 0 && 'col-span-2',
              )}
              style={{
                aspectRatio:
                  shown.length === 1
                    ? `${Math.max(0.8, Math.min(2.2, m.width / m.height))}`
                    : shown.length === 3 && !i
                      ? '2 / 1'
                      : '1 / 1',
              }}
            >
              <img
                src={src(m.url)}
                alt={m.alt}
                loading="lazy"
                decoding="async"
                className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100"
              />
              {more > 0 && i === shown.length - 1 ? (
                <span className="absolute inset-0 grid place-items-center bg-black/55 text-title font-bold text-white">
                  +{more}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
      {video ? <PostVideo media={video} /> : null}
      <Lightbox list={pictures} at={at} onAt={setAt} />
    </div>
  );
}

function Lightbox({
  list,
  at,
  onAt,
}: {
  list: CpMedia[];
  at: number | null;
  onAt: (n: number | null) => void;
}) {
  const m = at === null ? null : list[at];
  const step = (d: number) => at !== null && onAt((at + d + list.length) % list.length);
  const round =
    'absolute z-10 grid size-11 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';
  return (
    <Dialog open={!!m} onOpenChange={(o) => !o && onAt(null)}>
      {m ? (
        <DialogContent
          title={list.length > 1 ? `Picture ${(at ?? 0) + 1} of ${list.length}` : 'Picture'}
          className="w-[min(1100px,calc(100vw-1rem))] max-w-none p-4"
          bodyClassName="mt-3"
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') step(-1);
            if (e.key === 'ArrowRight') step(1);
          }}
        >
          <div className="relative grid place-items-center">
            {list.length > 1 ? (
              <>
                <button
                  type="button"
                  aria-label="Previous picture"
                  className={cn(round, 'start-2')}
                  onClick={() => step(-1)}
                >
                  <ChevronLeft className="size-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next picture"
                  className={cn(round, 'end-2')}
                  onClick={() => step(1)}
                >
                  <ChevronRight className="size-5" />
                </button>
              </>
            ) : null}
            <img
              src={src(m.url)}
              alt={m.alt}
              className="max-h-[calc(100dvh-9rem)] max-w-full rounded-xl object-contain"
            />
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
