'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Archive,
  Check,
  FileAudio,
  FileSpreadsheet,
  FileText,
  FileVideo,
  File as FileIcon,
  Forward,
  ImageIcon,
  Loader2,
  Pause,
  Play,
  Presentation,
  RotateCw,
  WifiOff,
  X,
} from 'lucide-react';
import { extensionOf, fileGroupOf, formatClipDuration } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { formatBytesLong, type UploadPhase } from '@/lib/uploads';
import type { ClipKind } from '@/lib/recorder';
import type { Attachment } from '@sampledge/contracts';
import { KIND_ICON, KIND_LABEL } from './recordings';

/** A file waiting in the composer (docs/file-sharing.md). */
export interface DraftAttachment {
  key: string;
  name: string;
  size: number;
  type: string;
  /** The picked or dropped file; absent for a file shared from another chat. */
  file?: File;
  /** Same file dropped twice? (name, size, last change). */
  fingerprint: string;
  /** 0..1 */
  progress: number;
  /** Bytes per second while sending. */
  speed?: number;
  state: 'queued' | 'uploading' | 'paused' | 'ready' | 'failed';
  /** While uploading: offline (waiting for a connection), retrying, finishing. */
  phase?: UploadPhase;
  error?: string;
  /** Refused by the workspace's rules or the security checks: Retry won't help. */
  blocked?: boolean;
  attachment?: Attachment;
  previewUrl?: string;
  /** Resumable upload id, so Retry carries on instead of starting again. */
  uploadId?: string | null;
  /** Set for a clip recorded in the composer. */
  recording?: { kind: ClipKind; durationMs: number };
  /** Dragged in from another SampConnect chat. */
  shared?: 'chat' | 'vault';
  /**
   * A real GIF (checked by its first bytes), or an animated WebP/MP4 picked in the GIF picker:
   * sent as a GIF message (docs/gifs.md).
   */
  gif?: { width: number; height: number; format?: 'gif' | 'webp' | 'mp4' };
}

const GROUP_STYLE: Record<string, { icon: typeof FileText; tone: string }> = {
  pdf: { icon: FileText, tone: 'bg-red-500/15 text-red-600 dark:text-red-400' },
  doc: { icon: FileText, tone: 'bg-blue-500/15 text-blue-600 dark:text-blue-400' },
  docx: { icon: FileText, tone: 'bg-blue-500/15 text-blue-600 dark:text-blue-400' },
  xls: { icon: FileSpreadsheet, tone: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  xlsx: { icon: FileSpreadsheet, tone: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  csv: { icon: FileSpreadsheet, tone: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  ppt: { icon: Presentation, tone: 'bg-orange-500/15 text-orange-600 dark:text-orange-400' },
  pptx: { icon: Presentation, tone: 'bg-orange-500/15 text-orange-600 dark:text-orange-400' },
  videos: { icon: FileVideo, tone: 'bg-violet-500/15 text-violet-600 dark:text-violet-400' },
  audio: { icon: FileAudio, tone: 'bg-pink-500/15 text-pink-600 dark:text-pink-400' },
  archives: { icon: Archive, tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-400' },
  images: { icon: ImageIcon, tone: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  documents: { icon: FileText, tone: 'bg-accent-soft text-accent' },
  other: { icon: FileIcon, tone: 'bg-surface-raised text-text-muted' },
};

/** Icon and colour for a file, by extension first (PDF red, Word blue, Excel green...). */
export function fileStyle(name: string, type: string) {
  return GROUP_STYLE[extensionOf(name)] ?? GROUP_STYLE[fileGroupOf(name, type)]!;
}

function statusLine(d: DraftAttachment): string {
  if (d.state === 'failed') return d.error ?? 'Upload failed';
  if (d.state === 'ready')
    return d.shared
      ? `${formatBytesLong(d.size)} · from ${d.shared === 'vault' ? 'your Vault' : 'another chat'}`
      : formatBytesLong(d.size);
  if (d.state === 'queued') return `Waiting · ${formatBytesLong(d.size)}`;
  if (d.state === 'paused')
    return `Paused at ${Math.round(d.progress * 100)}% · ${formatBytesLong(d.size)}`;
  if (d.phase === 'offline') return 'Waiting for a connection…';
  if (d.phase === 'retrying')
    return `Connection lost, trying again… ${Math.round(d.progress * 100)}%`;
  if (d.phase === 'finishing') return 'Checking the file…';
  const pct = `${Math.round(d.progress * 100)}%`;
  const of = sentOf(Math.round(d.progress * d.size), d.size);
  return d.speed && d.size > 2 * 1024 * 1024
    ? `${pct} · ${of} · ${formatBytesLong(Math.round(d.speed))}/s`
    : `${pct} · ${of}`;
}

/** "3.8 / 28.6 MB": both in the larger number's unit, so it fits on a small card. */
function sentOf(sent: number, total: number): string {
  if (total < 1024 * 1024) return formatBytesLong(total);
  const gb = total >= 1000 * 1024 * 1024;
  const div = gb ? 1024 ** 3 : 1024 ** 2;
  return `${(sent / div).toFixed(1)} / ${(total / div).toFixed(1)} ${gb ? 'GB' : 'MB'}`;
}

/**
 * The preview tray above the message box: every file with its type, name, size and progress,
 * and Pause / Resume / Retry / Remove for each. Files that can't be shared stay visible with
 * the reason, and are left out when the message is sent.
 */
export function DraftTray({
  drafts,
  notice,
  onDismissNotice,
  onRemove,
  onRetry,
  onPause,
  onResume,
  onClear,
}: {
  drafts: DraftAttachment[];
  notice?: string | null;
  onDismissNotice?: () => void;
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
  onPause: (key: string) => void;
  onResume: (key: string) => void;
  onClear: () => void;
}) {
  if (drafts.length === 0 && !notice) return null;
  const total = drafts.reduce((n, d) => n + (d.blocked ? 0 : d.size), 0);
  const ready = drafts.filter((d) => d.state === 'ready').length;
  const refused = drafts.filter((d) => d.blocked).length;
  return (
    <div className="px-3 pt-3" data-testid="draft-tray">
      {drafts.length > 1 || refused ? (
        <div className="mb-2 flex items-center gap-2 px-1 text-meta text-text-subtle">
          <span>
            {drafts.length} file{drafts.length === 1 ? '' : 's'} · {formatBytesLong(total)}
            {ready && ready < drafts.length - refused ? ` · ${ready} ready` : ''}
            {refused ? ` · ${refused} can’t be sent` : ''}
          </span>
          <button
            type="button"
            onClick={onClear}
            className="ml-auto rounded-sm px-1.5 py-0.5 font-medium hover:bg-surface hover:text-text"
          >
            Remove all
          </button>
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          className="mb-2 flex items-center gap-2 rounded-md bg-warning/10 px-2.5 py-1.5 text-meta text-text"
        >
          <AlertCircle className="size-3.5 shrink-0 text-warning" />
          <span className="min-w-0 flex-1">{notice}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="Dismiss"
            className="rounded-sm p-0.5 text-text-subtle hover:text-text"
          >
            <X className="size-3" />
          </button>
        </div>
      ) : null}
      <ul aria-label="Attachments" className="flex max-h-56 flex-wrap gap-2 overflow-y-auto pb-0.5">
        <AnimatePresence initial={false}>
          {drafts.map((d) => {
            const style = fileStyle(d.name, d.type);
            const busy = d.state === 'uploading' || d.state === 'queued';
            return (
              <motion.li
                key={d.key}
                layout
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.16 }}
                title={d.name}
                className={cn(
                  'group relative flex w-72 items-center gap-2.5 overflow-hidden rounded-lg border bg-surface p-2',
                  d.state === 'failed' ? 'border-danger/70 bg-danger/5' : 'border-border',
                )}
              >
                {d.recording ? (
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-danger/15 text-danger">
                    {React.createElement(KIND_ICON[d.recording.kind], { className: 'size-5' })}
                  </span>
                ) : d.previewUrl && d.type.startsWith('video/') ? (
                  <video
                    src={d.previewUrl}
                    muted
                    preload="metadata"
                    className="size-11 shrink-0 rounded-md bg-black object-cover"
                  />
                ) : d.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={d.previewUrl}
                    alt=""
                    className="size-11 shrink-0 rounded-md object-cover"
                  />
                ) : (
                  <span
                    className={cn(
                      'relative flex size-11 shrink-0 items-center justify-center rounded-md',
                      style.tone,
                    )}
                  >
                    <style.icon className="size-5" />
                    {extensionOf(d.name) ? (
                      <span className="absolute bottom-0.5 rounded-sm bg-surface/90 px-1 text-[9px] font-bold uppercase leading-tight">
                        {extensionOf(d.name).slice(0, 4)}
                      </span>
                    ) : null}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 truncate text-label text-text">
                    {d.shared ? <Forward className="size-3 shrink-0 text-text-subtle" /> : null}
                    <span className="truncate">
                      {d.recording
                        ? `${KIND_LABEL[d.recording.kind]} · ${formatClipDuration(d.recording.durationMs)}`
                        : d.name}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'flex items-center gap-1 text-meta',
                      d.state === 'failed' ? 'text-danger' : 'truncate text-text-subtle',
                    )}
                  >
                    {d.state === 'ready' ? (
                      <Check className="size-3 shrink-0 text-success" />
                    ) : null}
                    {d.phase === 'offline' && d.state === 'uploading' ? (
                      <WifiOff className="size-3 shrink-0" />
                    ) : null}
                    <span className={d.state === 'failed' ? 'line-clamp-2' : 'truncate'}>
                      {statusLine(d)}
                    </span>
                  </span>
                </span>
                {d.state === 'uploading' && d.phase !== 'finishing' ? (
                  <IconButton label={`Pause ${d.name}`} onClick={() => onPause(d.key)}>
                    <Pause className="size-3.5" />
                  </IconButton>
                ) : d.state === 'paused' ? (
                  <IconButton label={`Resume ${d.name}`} onClick={() => onResume(d.key)}>
                    <Play className="size-3.5" />
                  </IconButton>
                ) : d.state === 'failed' && !d.blocked ? (
                  <IconButton label={`Retry ${d.name}`} onClick={() => onRetry(d.key)}>
                    <RotateCw className="size-3.5" />
                  </IconButton>
                ) : busy ? (
                  <Loader2 className="size-4 shrink-0 animate-spin text-text-subtle" aria-hidden />
                ) : null}
                <IconButton
                  label={d.state === 'uploading' ? `Cancel ${d.name}` : `Remove ${d.name}`}
                  onClick={() => onRemove(d.key)}
                >
                  <X className="size-3.5" />
                </IconButton>
                {d.state === 'uploading' || d.state === 'paused' ? (
                  <span
                    className={cn(
                      'absolute inset-x-0 bottom-0 h-0.5 transition-[width] duration-150',
                      d.state === 'paused' ? 'bg-warning' : 'bg-accent',
                    )}
                    style={{ width: `${Math.max(4, d.progress * 100)}%` }}
                  />
                ) : null}
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function IconButton({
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
      aria-label={label}
      title={label.split(' ')[0]}
      className="shrink-0 rounded-sm p-1 text-text-subtle hover:bg-surface-raised hover:text-text"
    >
      {children}
    </button>
  );
}
