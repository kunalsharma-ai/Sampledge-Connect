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
import { cn } from '@sampledge/ui';

/** A soft gradient picked from the name, used when there is no cover photo. */
export function bannerGradient(seed: string): string {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  const palettes = [
    ['#0f766e', '#22c55e', '#facc15'],
    ['#4338ca', '#7c3aed', '#ec4899'],
    ['#0369a1', '#06b6d4', '#a7f3d0'],
    ['#9a3412', '#f97316', '#fde047'],
    ['#be123c', '#f43f5e', '#fb923c'],
    ['#1e3a8a', '#3b82f6', '#22d3ee'],
    ['#14532d', '#16a34a', '#bef264'],
    ['#581c87', '#a855f7', '#f0abfc'],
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
 * person's gradient with slowly drifting light. Click opens the whole picture when `onOpen` is set.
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
  /** Name + id: picks the gradient when there is no picture. */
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
      style={url ? { background: '#0b1220' } : { background: bannerGradient(seed) }}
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
          <>
            <motion.div
              aria-hidden
              className="absolute -left-10 top-6 size-48 rounded-full bg-white/15 blur-2xl"
              animate={reduce ? undefined : { x: [0, 60, 0], y: [0, 14, 0] }}
              transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.div
              aria-hidden
              className="absolute right-10 top-2 size-32 rounded-full bg-white/20 blur-xl"
              animate={reduce ? undefined : { x: [0, -40, 0], y: [0, 24, 0] }}
              transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.div
              aria-hidden
              className="absolute bottom-[-30%] left-1/3 size-56 rounded-full bg-black/10 blur-3xl"
              animate={reduce ? undefined : { x: [0, -30, 0] }}
              transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
            />
            <svg aria-hidden className="absolute inset-0 size-full opacity-[0.12]">
              <defs>
                <pattern
                  id={`dots-${seed.length}`}
                  width="22"
                  height="22"
                  patternUnits="userSpaceOnUse"
                >
                  <circle cx="2" cy="2" r="1.4" fill="white" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill={`url(#dots-${seed.length})`} />
            </svg>
          </>
        )}
      </Tag>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-black/0 to-black/10" />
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
