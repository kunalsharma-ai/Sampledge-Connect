'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Download,
  EyeOff,
  Flag,
  Link2,
  Maximize2,
  Pause,
  Play,
  RotateCw,
  Star,
  X,
} from 'lucide-react';
import {
  GIF_PROVIDER_INFO,
  gifItemOf,
  type Attachment,
  type GifMessage,
} from '@sampledge/contracts';
import { cn, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { downloadAttachment } from '@/lib/downloads';
import { useAttachmentUrl } from '@/lib/uploads';
import { gifSrc, gifsStartPaused, useGifConfig, useGifPrefs, useGifSearch } from '@/lib/gifs';
import { ReportGif } from './gif-picker';

/**
 * A GIF in a chat (docs/gifs.md): a native message, not a file card. It keeps its shape
 * while loading, pauses off screen (and starts paused with data saver or reduced motion),
 * and opens large on click. Star, copy link and download live on the picture.
 */
export function GifMessageView({
  gif,
  attachments,
  own,
  pending,
  failed,
  messageId = null,
}: {
  gif: GifMessage;
  attachments: Attachment[];
  own: boolean;
  pending?: boolean;
  failed?: boolean;
  /** The sent message (lets people report the GIF from the chat). */
  messageId?: string | null;
}) {
  const { getAccessToken } = useAuth();
  const config = useGifConfig();
  const search = useGifSearch();
  const file =
    gif.source === 'giphy' || gif.source === 'klipy'
      ? null
      : (attachments.find((a) => /^(image\/(gif|webp)|video\/mp4)$/.test(a.mimeType)) ??
        attachments[0] ??
        null);
  const { url: fileUrl, error: fileError } = useAttachmentUrl(
    file?.attachmentId ?? null,
    getAccessToken,
  );
  // Provider GIFs play from their MP4 (5-10x lighter than the GIF, same loop); uploads in
  // MP4 play as they are. The GIF itself is the fallback.
  const [mp4Failed, setMp4Failed] = React.useState(false);
  const videoSrc = file
    ? gif.format === 'mp4'
      ? fileUrl
      : null
    : !mp4Failed && gif.mp4
      ? gifSrc(gif.mp4)
      : null;
  const src = file ? fileUrl : gifSrc(gif.url);
  const still = file ? null : gifSrc(gif.still);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const width = file?.width ?? gif.width;
  const height = file?.height ?? gif.height;
  const item = gifItemOf(gif, file);
  const blocked = !!item && !!config?.blocked?.includes(item.id);
  const { prefs, change } = useGifPrefs();
  const fav = !!item && prefs.favorites.some((f) => f.id === item.id);

  const [paused, setPaused] = React.useState(gifsStartPaused);
  const [loaded, setLoaded] = React.useState(false);
  const [broken, setBroken] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  const [visible, setVisible] = React.useState(true);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const imgRef = React.useRef<HTMLImageElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  // Off screen GIFs stop animating, so a chat full of them stays smooth.
  React.useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), {
      rootMargin: '200px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const frozen = paused || !visible;
  React.useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (frozen) v.pause();
    else void v.play().catch(() => undefined);
  }, [frozen, videoSrc, loaded]);
  // Paused: the frame on screen stays (drawn once), or the provider's still picture.
  React.useEffect(() => {
    if (!frozen || still || !loaded) return;
    const c = canvasRef.current;
    const img = imgRef.current;
    if (!c || !img) return;
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d')?.drawImage(img, 0, 0);
  }, [frozen, still, loaded]);

  const ratio = Math.min(Math.max(width / height, 0.5), 2.4);
  const w = Math.min(280, Math.round(220 * Math.sqrt(ratio)));
  const provider =
    gif.source === 'giphy' || gif.source === 'klipy' ? GIF_PROVIDER_INFO[gif.source] : null;
  const error = broken || fileError;

  if (blocked)
    return (
      <div
        data-testid="gif-message-blocked"
        className={cn(
          'flex items-center gap-2 rounded-xl border border-dashed border-border bg-surface-sunken px-3 py-2.5 text-meta text-text-muted',
          own ? 'ml-auto' : '',
        )}
      >
        <EyeOff className="size-4 shrink-0" aria-hidden /> GIF hidden by your workspace
      </div>
    );

  return (
    <div
      ref={boxRef}
      data-testid="gif-message"
      className={cn(
        'group/gif relative max-w-full overflow-hidden rounded-xl border border-border bg-surface-sunken shadow-sm',
        own ? 'ml-auto' : '',
        pending && 'opacity-80',
        failed && 'ring-2 ring-danger',
      )}
      style={{ width: w, aspectRatio: `${width} / ${height}` }}
    >
      {!loaded && !error ? (
        <span className="absolute inset-0 animate-pulse bg-surface-raised" aria-hidden />
      ) : null}
      {error ? (
        <button
          type="button"
          onClick={() => {
            setBroken(false);
            setLoaded(false);
            setAttempt((a) => a + 1);
          }}
          className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-meta text-text-muted"
        >
          <AlertCircle className="size-5" />
          GIF didn’t load
          <span className="inline-flex items-center gap-1 text-accent">
            <RotateCw className="size-3" /> Retry
          </span>
        </button>
      ) : videoSrc ? (
        <button
          type="button"
          className="block size-full"
          onClick={() => setOpen(true)}
          aria-label={`Open GIF${gif.title ? `: ${gif.title}` : ''}`}
        >
          <video
            key={attempt}
            ref={videoRef}
            src={videoSrc}
            poster={still ?? undefined}
            muted
            loop
            playsInline
            autoPlay={!frozen}
            preload="metadata"
            aria-label={gif.title || 'GIF'}
            onLoadedData={() => setLoaded(true)}
            onError={() => (file ? setBroken(true) : setMp4Failed(true))}
            className={cn(
              'size-full object-cover transition-opacity duration-200',
              loaded || still ? 'opacity-100' : 'opacity-0',
            )}
          />
        </button>
      ) : src ? (
        <button
          type="button"
          className="block size-full"
          onClick={() => setOpen(true)}
          aria-label={`Open GIF${gif.title ? `: ${gif.title}` : ''}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={attempt}
            ref={imgRef}
            src={frozen && still ? still : src}
            alt={gif.title || 'GIF'}
            loading="lazy"
            decoding="async"
            draggable={false}
            onLoad={() => setLoaded(true)}
            onError={() => setBroken(true)}
            className={cn(
              'size-full object-cover transition-opacity duration-200',
              loaded ? 'opacity-100' : 'opacity-0',
            )}
          />
          {frozen && !still && !videoSrc ? (
            <canvas
              ref={canvasRef}
              className="absolute inset-0 size-full object-cover"
              aria-hidden
            />
          ) : null}
        </button>
      ) : null}

      <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white backdrop-blur">
        GIF
      </span>
      {!error && src ? (
        <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover/gif:opacity-100 [@media(hover:none)]:opacity-100">
          <OverlayButton
            label={paused ? 'Play GIF' : 'Pause GIF'}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
          </OverlayButton>
          {item ? (
            <OverlayButton
              label={fav ? 'Remove from favourites' : 'Add to favourites'}
              pressed={fav}
              onClick={() =>
                change(fav ? { op: 'unfavorite', id: item.id } : { op: 'favorite', item })
              }
            >
              <Star className={cn('size-3.5', fav && 'fill-amber-400 text-amber-400')} />
            </OverlayButton>
          ) : null}
          <OverlayButton label="Open larger" onClick={() => setOpen(true)}>
            <Maximize2 className="size-3.5" />
          </OverlayButton>
        </div>
      ) : null}
      {paused && loaded ? (
        <button
          type="button"
          aria-label="Play GIF"
          onClick={() => setPaused(false)}
          className="absolute left-1/2 top-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur"
        >
          <Play className="size-5 fill-white" />
        </button>
      ) : null}
      {provider ? (
        <span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded bg-black/40 px-1 text-[9px] font-medium text-white/85">
          {provider.name}
        </span>
      ) : null}

      <GifLightbox
        open={open}
        onClose={() => setOpen(false)}
        src={src}
        video={gif.format === 'mp4' ? videoSrc : null}
        title={gif.title}
        pageUrl={gif.pageUrl}
        onReport={
          item && !own
            ? (reason, note) =>
                search.report(
                  file ? { ...item, preview: '', url: '' } : item,
                  reason,
                  note,
                  messageId,
                )
            : undefined
        }
        attribution={provider?.attribution ?? null}
        fav={fav}
        onFavorite={
          item
            ? () => change(fav ? { op: 'unfavorite', id: item.id } : { op: 'favorite', item })
            : undefined
        }
        onDownload={
          file
            ? () => void downloadAttachment(file, getAccessToken)
            : src
              ? () => {
                  const a = document.createElement('a');
                  a.href = `${src}?download=1`;
                  a.download = `${gif.title || 'gif'}.gif`;
                  a.click();
                }
              : undefined
        }
      />
    </div>
  );
}

function OverlayButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="flex size-7 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur hover:bg-black/70"
    >
      {children}
    </button>
  );
}

function GifLightbox({
  open,
  onClose,
  src,
  video,
  title,
  pageUrl,
  attribution,
  fav,
  onFavorite,
  onDownload,
  onReport,
}: {
  open: boolean;
  onClose: () => void;
  src: string | null;
  video?: string | null;
  onReport?: (
    reason: import('@sampledge/contracts').GifReportReason,
    note: string,
  ) => Promise<unknown>;
  title: string;
  pageUrl: string | null;
  attribution: string | null;
  fav: boolean;
  onFavorite?: () => void;
  onDownload?: () => void;
}) {
  const { toast } = useToast();
  const [reporting, setReporting] = React.useState(false);
  React.useEffect(() => {
    if (!open) setReporting(false);
  }, [open]);
  React.useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [open, onClose]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {open && src ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-label="GIF"
          data-testid="gif-lightbox"
          onClick={onClose}
        >
          {video ? (
            <motion.video
              initial={{ scale: 0.92 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              src={video}
              muted
              loop
              autoPlay
              playsInline
              aria-label={title || 'GIF'}
              className="max-h-[78vh] max-w-[min(92vw,900px)] rounded-xl object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <motion.img
              initial={{ scale: 0.92 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              src={src}
              alt={title || 'GIF'}
              className="max-h-[78vh] max-w-[min(92vw,900px)] rounded-xl object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          )}
          <div
            className="mt-4 flex flex-wrap items-center justify-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {title ? (
              <span className="mr-2 max-w-[60vw] truncate text-label text-white/85">{title}</span>
            ) : null}
            {onFavorite ? (
              <LightboxButton onClick={onFavorite} label={fav ? 'Favourited' : 'Favourite'}>
                <Star className={cn('size-4', fav && 'fill-amber-400 text-amber-400')} />
              </LightboxButton>
            ) : null}
            {pageUrl ? (
              <LightboxButton
                label="Copy GIF link"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(pageUrl)
                    .then(() => toast({ title: 'GIF link copied', tone: 'success' }))
                }
              >
                <Link2 className="size-4" />
              </LightboxButton>
            ) : null}
            {onDownload ? (
              <LightboxButton label="Download" onClick={onDownload}>
                <Download className="size-4" />
              </LightboxButton>
            ) : null}
            {onReport ? (
              <LightboxButton label="Report" onClick={() => setReporting((r) => !r)}>
                <Flag className="size-4" />
              </LightboxButton>
            ) : null}
            <LightboxButton label="Close" onClick={onClose}>
              <X className="size-4" />
            </LightboxButton>
          </div>
          {reporting && onReport ? (
            <div className="mt-3 w-full max-w-md">
              <ReportGif dark onReport={onReport} onDone={() => setReporting(false)} />
            </div>
          ) : null}
          {attribution ? <p className="mt-2 text-meta text-white/60">{attribution}</p> : null}
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

function LightboxButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/12 px-3.5 text-label text-white backdrop-blur hover:bg-white/20"
    >
      {children} {label}
    </button>
  );
}
