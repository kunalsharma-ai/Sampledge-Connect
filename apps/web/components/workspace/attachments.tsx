'use client';
import * as React from 'react';
import { AlertCircle, Check, Download, ImageIcon, Loader2, ShieldAlert, X } from 'lucide-react';
import {
  isAudioAttachment,
  isImageAttachment,
  isVideoAttachment,
  type Attachment,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { downloadAll, downloadAttachment, useDownloads } from '@/lib/downloads';
import {
  SAMPCONNECT_FILE_DRAG,
  formatBytes,
  useAttachmentUrl,
  type DraggedFile,
} from '@/lib/uploads';
import { RecordingAttachment } from './recordings';

/**
 * A file in a chat can be dragged onto another chat in the list to share it there
 * (docs/file-sharing.md). Only SampConnect understands the drag; elsewhere it does nothing.
 */
export function dragOut(
  a: Pick<Attachment, 'attachmentId' | 'fileName' | 'mimeType' | 'sizeBytes'>,
) {
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      const f: DraggedFile = {
        attachmentId: a.attachmentId,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
      };
      e.dataTransfer.setData(SAMPCONNECT_FILE_DRAG, JSON.stringify(f));
      e.dataTransfer.effectAllowed = 'copy';
    },
  };
}

function ImageTile({ a, single }: { a: Attachment; single: boolean }) {
  const { getAccessToken } = useAuth();
  const { url, error } = useAttachmentUrl(a.attachmentId, getAccessToken);
  const [loaded, setLoaded] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  // The server doesn't know every picture's size: the picture itself says once it has loaded.
  const [size, setSize] = React.useState<{ w: number; h: number } | null>(
    a.width && a.height ? { w: a.width, h: a.height } : null,
  );
  const ratio = size ? size.w / size.h : 4 / 3;
  // Whole picture, never cropped: portraits get narrower, panoramas wider, small ones stay small.
  const width = size
    ? Math.round(Math.min(ratio > 1.6 ? 400 : 300, 360 * ratio, Math.max(size.w, 96)))
    : 288;
  return (
    <a
      href={url ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open ${a.fileName}`}
      {...dragOut(a)}
      className={cn(
        'relative block overflow-hidden rounded-lg border border-border bg-surface-raised',
        single ? 'max-w-full' : 'aspect-square w-full',
      )}
      style={single ? { width, aspectRatio: String(ratio) } : undefined}
    >
      {/* A shimmer holds the photo's shape while it loads, so the chat doesn't jump. */}
      {!loaded ? (
        <span
          className={cn(
            'absolute inset-0 flex items-center justify-center text-text-subtle',
            !(error || failed) && 'animate-pulse bg-surface',
          )}
        >
          {error || failed ? <AlertCircle className="size-5" /> : <ImageIcon className="size-5" />}
        </span>
      ) : null}
      {url && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={a.fileName}
          loading="lazy"
          decoding="async"
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            if (!size && w && h) setSize({ w, h });
            setLoaded(true);
          }}
          onError={() => setFailed(true)}
          className={cn(
            'relative size-full object-cover transition-[opacity,transform] duration-[var(--sc-duration-base)] hover:scale-[1.02]',
            loaded ? 'opacity-100' : 'opacity-0',
          )}
        />
      ) : null}
    </a>
  );
}

function FileCard({ a, own }: { a: Attachment; own: boolean }) {
  const { getAccessToken } = useAuth();
  const job = useDownloads().find((j) => j.id === a.attachmentId);
  const ext = a.fileName.includes('.') ? a.fileName.split('.').pop()!.toUpperCase() : 'FILE';
  const running = job?.state === 'running';
  const pct = running && job.total ? Math.min(100, Math.round((job.loaded / job.total) * 100)) : 0;
  return (
    <button
      type="button"
      onClick={() => (running ? job.cancel() : void downloadAttachment(a, getAccessToken))}
      aria-label={running ? `Cancel download of ${a.fileName}` : `Download ${a.fileName}`}
      {...dragOut(a)}
      className={cn(
        'relative flex w-72 max-w-full items-center gap-3 overflow-hidden rounded-lg border p-2.5 text-left transition-colors',
        own
          ? 'border-border bg-accent-soft hover:border-accent'
          : 'border-border bg-surface-raised hover:border-border-strong',
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-[10px] font-bold tracking-wide text-accent-fg">
        {ext.slice(0, 4)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label text-text">{a.fileName}</span>
        <span className="block text-meta text-text-subtle">
          {running
            ? `${pct}% of ${formatBytes(a.sizeBytes)}`
            : job?.state === 'failed'
              ? 'Download failed · tap to retry'
              : formatBytes(a.sizeBytes)}
        </span>
      </span>
      {running ? (
        <X className="size-4 shrink-0 text-text-muted" aria-hidden />
      ) : job?.state === 'done' ? (
        <Check className="size-4 shrink-0 text-success" aria-hidden />
      ) : (
        <Download className="size-4 shrink-0 text-text-muted" aria-hidden />
      )}
      {running ? (
        <span
          className="absolute inset-x-0 bottom-0 h-0.5 bg-accent transition-[width] duration-200"
          style={{ width: `${Math.max(3, pct)}%` }}
        />
      ) : null}
    </button>
  );
}

/** "Download all" under a message with several files: one ZIP. */
function DownloadAllButton({ items }: { items: Attachment[] }) {
  const { getAccessToken } = useAuth();
  const [busy, setBusy] = React.useState(false);
  const total = items.reduce((n, a) => n + a.sizeBytes, 0);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void downloadAll(
          items.map((a) => a.attachmentId),
          'SampConnect files',
          getAccessToken,
        ).finally(() => setTimeout(() => setBusy(false), 1500));
      }}
      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-raised px-2.5 py-1 text-meta text-text-muted hover:border-border-strong hover:text-text disabled:opacity-60"
    >
      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
      Download all {items.length} · {formatBytes(total)}
    </button>
  );
}

const SCREEN_TEXT = {
  checking: 'Being checked for safety. It’s delivered as soon as the check ends.',
  held: 'Waiting for a safety review. Nobody else can see it yet.',
  blocked: 'Blocked for safety. It wasn’t delivered.',
};
const SCREEN_TEXT_OTHERS = {
  checking: 'A file is being checked for safety.',
  held: 'A file is waiting for a safety review.',
  blocked: 'A file was blocked for your safety.',
};
/** A file the safety check has not let through (docs/safety.md → Pictures, videos and files). */
function ScreenedFile({ a, own }: { a: Attachment; own: boolean }) {
  return (
    <div
      className="flex max-w-full items-start gap-2.5 rounded-lg border border-border bg-surface-raised px-3 py-2 text-left"
      data-testid={`file-${a.screen}`}
    >
      {a.screen === 'checking' ? (
        <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-text-muted" aria-hidden />
      ) : (
        <ShieldAlert
          className={cn(
            'mt-0.5 size-4 shrink-0',
            a.screen === 'blocked' ? 'text-danger' : 'text-warning',
          )}
          aria-hidden
        />
      )}
      <span className="min-w-0">
        <span className="block text-meta text-text-muted">
          {(own ? SCREEN_TEXT : SCREEN_TEXT_OTHERS)[a.screen!]}
        </span>
      </span>
    </div>
  );
}

/** Attachments on a sent message: image thumbnails first, then file cards. */
export function MessageAttachments({
  attachments: all,
  own,
}: {
  attachments: Attachment[];
  own: boolean;
}) {
  if (all.length === 0) return null;
  const attachments = all.filter((a) => !a.screen);
  const isMedia = (a: Attachment) => !!a.recording || isAudioAttachment(a) || isVideoAttachment(a);
  const images = attachments.filter((a) => isImageAttachment(a) && !a.deletedAt);
  const media = attachments.filter(isMedia);
  const files = attachments.filter((a) => !isImageAttachment(a) && !isMedia(a));
  const downloadable = attachments.filter((a) => !a.deletedAt && a.status === 'ready');
  return (
    <div className={cn('mt-1 flex max-w-full flex-col gap-1.5', own ? 'items-end' : 'items-start')}>
      {images.length > 0 ? (
        <div
          className={cn(
            images.length === 1
              ? 'max-w-full'
              : 'grid w-[304px] max-w-full grid-cols-2 gap-1 [&>:first-child:nth-last-child(odd)]:col-span-2 [&>:first-child:nth-last-child(odd)]:aspect-[2/1]',
          )}
        >
          {images.map((a) => (
            <ImageTile key={a.attachmentId} a={a} single={images.length === 1} />
          ))}
        </div>
      ) : null}
      {media.map((a) => (
        <RecordingAttachment key={a.attachmentId} a={a} own={own} />
      ))}
      {all.map((a) => (a.screen ? <ScreenedFile key={a.attachmentId} a={a} own={own} /> : null))}
      {files.map((a) =>
        a.deletedAt ? (
          <span key={a.attachmentId} className="text-meta text-text-subtle">
            {a.fileName} was deleted
          </span>
        ) : (
          <FileCard key={a.attachmentId} a={a} own={own} />
        ),
      )}
      {downloadable.length > 1 ? <DownloadAllButton items={downloadable} /> : null}
    </div>
  );
}
