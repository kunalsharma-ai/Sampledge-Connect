'use client';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { motion, useReducedMotion } from 'motion/react';
import { Download, X } from 'lucide-react';
import {
  COVER_ASPECT,
  DEFAULT_COVER_FRAMING,
  LEGACY_COVER_SIZE,
  coverRect,
  type CoverFraming,
  type CoverInfo,
} from '@sampledge/contracts';
import { DefaultCover, cn } from '@sampledge/ui';

/** A soft gradient picked from a name, for what is no person (the logo tile of a company). */
export function bannerGradient(seed: string): string {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  const palettes = [
    ['#0f766e', '#22c55e', '#facc15'],
    ['#0b6b57', '#1fa971', '#ffcb45'],
    ['#0369a1', '#06b6d4', '#a7f3d0'],
    ['#9a3412', '#f97316', '#fde047'],
    ['#be123c', '#f43f5e', '#fb923c'],
    ['#115e59', '#14b8a6', '#d9f99d'],
    ['#14532d', '#16a34a', '#bef264'],
    ['#a13a08', '#f59e0b', '#fde68a'],
  ];
  const [a, b, c] = palettes[h % palettes.length]!;
  return `radial-gradient(120% 140% at 10% 0%, ${c}cc 0%, transparent 45%), linear-gradient(120deg, ${a} 0%, ${b} 60%, ${c} 130%)`;
}

/** The framed picture inside a box (absolute, fills its parent). */
export function FramedImage({
  src,
  framing,
  size,
  aspect = COVER_ASPECT,
  alt = '',
  className,
  draggable = false,
}: {
  src: string;
  framing: CoverFraming;
  size: { width: number; height: number };
  aspect?: number;
  alt?: string;
  className?: string;
  draggable?: boolean;
}) {
  const r = coverRect(framing, size, aspect);
  return (
    <>
      {framing.fit === 'contain' ? (
        // The whole picture on a blurred copy of itself, so the sides never look empty.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          aria-hidden
          draggable={false}
          className="absolute inset-0 size-full scale-125 object-cover opacity-90 blur-2xl saturate-150"
        />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        draggable={draggable}
        className={cn('absolute max-w-none select-none', className)}
        style={{
          left: `${r.left}%`,
          top: `${r.top}%`,
          width: `${r.width}%`,
          height: `${r.height}%`,
        }}
      />
    </>
  );
}

/**
 * A profile cover at the shared 3:1 shape, framed the way its owner chose (fill the width or
 * show the whole picture), so it looks the same on every screen. Without a picture it shows the
 * drawing in their own colours. Click opens the whole picture when `onOpen` is set.
 */
export function ProfileCover({
  url,
  framing,
  seed,
  className,
  rounded = true,
  onOpen,
  children,
  testId = 'profile-banner',
}: {
  url: string | null;
  framing: CoverInfo | null | undefined;
  /** Their id: the drawing that stands there without a picture (docs/profiles.md). */
  seed: string;
  className?: string;
  rounded?: boolean;
  onOpen?: () => void;
  children?: React.ReactNode;
  testId?: string;
}) {
  const reduce = useReducedMotion();
  const f = framing ?? { ...DEFAULT_COVER_FRAMING, ...LEGACY_COVER_SIZE };
  const Tag = onOpen && url ? 'button' : 'div';
  // Wide screens show a flatter strip (max height): the picture is framed for the shape it really has.
  const box = React.useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = React.useState(COVER_ASPECT);
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      if (el.clientHeight) setAspect(el.clientWidth / el.clientHeight);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className={cn(
        'relative aspect-[3/1] w-full overflow-hidden',
        rounded && 'rounded-3xl',
        className,
      )}
      style={url ? { background: '#0b1220' } : undefined}
      data-testid={testId}
      data-fit={url ? f.fit : undefined}
    >
      <Tag
        {...(Tag === 'button'
          ? { type: 'button' as const, onClick: onOpen, 'aria-label': 'View the whole cover photo' }
          : {})}
        className={cn('absolute inset-0 block size-full', Tag === 'button' && 'cursor-zoom-in')}
      >
        {url ? (
          <motion.div
            // Its own key: without it, it took over the drifting light's position.
            key="picture"
            className="absolute inset-0"
            initial={reduce ? false : { scale: 1.06, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
          >
            <FramedImage src={url} framing={f} size={f} aspect={aspect} />
          </motion.div>
        ) : (
          <DefaultCover seed={seed} />
        )}
      </Tag>
      {url ? (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-black/0 to-black/10" />
      ) : null}
      {children}
    </div>
  );
}

/** The whole picture, full screen (cover or profile photo), with a download link. */
export function ImageLightbox({
  src,
  title,
  open,
  onOpenChange,
  round,
}: {
  src: string | null;
  title: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** A profile photo: shown as a big circle (WhatsApp style). */
  round?: boolean;
}) {
  return (
    <DialogPrimitive.Root open={open && !!src} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-md data-[state=open]:animate-[sc-fade-in_var(--sc-duration-base)_var(--sc-ease-standard)]" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-[61] flex flex-col items-center justify-center p-4 focus:outline-none sm:p-10"
          aria-describedby={undefined}
          data-testid="image-lightbox"
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          <div className="absolute right-4 top-4 flex gap-2">
            {src ? (
              <a
                href={src}
                download
                className="rounded-full bg-white/10 p-2.5 text-white backdrop-blur hover:bg-white/20"
                aria-label="Download"
              >
                <Download className="size-5" />
              </a>
            ) : null}
            <DialogPrimitive.Close
              aria-label="Close"
              className="rounded-full bg-white/10 p-2.5 text-white backdrop-blur hover:bg-white/20"
            >
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
          {src ? (
            <motion.img
              src={src}
              alt={title}
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 26 }}
              className={cn(
                'max-h-full max-w-full object-contain shadow-2xl',
                round
                  ? 'aspect-square w-[min(80vw,80vh)] rounded-full object-cover'
                  : 'rounded-2xl',
              )}
            />
          ) : null}
          <p className="mt-4 text-label text-white/80">{title}</p>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
