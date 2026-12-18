'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Ban, FileUp } from 'lucide-react';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  fileGroupOf,
  formatLimit,
  FILE_GROUP_INFO,
  type FileSharingPolicy,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { SAMPCONNECT_FILE_DRAG, type DraggedFile } from '@/lib/uploads';

/** What was dropped: files from the computer, or a file dragged out of another SampConnect chat. */
export type DropPayload = { files: File[] } | { shared: DraggedFile };

/** True for drags that carry files (from the computer or from SampConnect), never text. */
export function isFileDrag(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  const types = Array.from(dt.types ?? []);
  return types.includes('Files') || types.includes(SAMPCONNECT_FILE_DRAG);
}

export function readDrop(dt: DataTransfer): DropPayload | null {
  const raw = dt.getData(SAMPCONNECT_FILE_DRAG);
  if (raw) {
    try {
      const f = JSON.parse(raw) as DraggedFile;
      if (typeof f.attachmentId === 'string') return { shared: f };
    } catch {
      /* not ours */
    }
  }
  const files = Array.from(dt.files ?? []);
  return files.length ? { files } : null;
}

/** While dragging the browser shows only types, not names: count them and spot refused kinds. */
function dragSummary(dt: DataTransfer, policy: FileSharingPolicy) {
  const items = Array.from(dt.items ?? []).filter((i) => i.kind === 'file');
  const refused = new Set<string>();
  for (const i of items) {
    if (/x-msdownload|x-msdos-program|x-executable|x-sh$|x-apple-diskimage/.test(i.type))
      refused.add('Programs and scripts');
    else if (i.type) {
      const g = fileGroupOf('', i.type);
      if (!policy.allowed[g]) refused.add(FILE_GROUP_INFO[g].label);
    }
  }
  return {
    count: items.length || (Array.from(dt.types).includes(SAMPCONNECT_FILE_DRAG) ? 1 : 0),
    refused: [...refused],
  };
}

/**
 * Drop files anywhere on a chat (docs/file-sharing.md). Spread `dropProps` on the chat's outer
 * element. Only drags that carry files react, so selecting text, dragging the scrollbar and
 * every other gesture in the chat behave exactly as before. A drag-depth counter keeps the
 * overlay from flickering as the pointer crosses messages.
 */
export function useChatDrop({
  blocked,
  policy,
  onDrop,
}: {
  /** Why files can't be shared here (offline, read-only chat); null when they can. */
  blocked: string | null;
  policy: FileSharingPolicy;
  onDrop: (p: DropPayload) => void;
}) {
  const depth = React.useRef(0);
  const [drag, setDrag] = React.useState<{ count: number; refused: string[] } | null>(null);
  const reset = React.useCallback(() => {
    depth.current = 0;
    setDrag(null);
  }, []);

  // A file dropped a little outside the chat (the list, the header) must not make the browser
  // leave SampConnect to open it. Drop areas that want it handle it first.
  React.useEffect(() => {
    const guard = (e: DragEvent) => {
      if (e.defaultPrevented || !Array.from(e.dataTransfer?.types ?? []).includes('Files')) return;
      e.preventDefault();
      // Shows the "not here" cursor outside drop areas.
      if (e.type === 'dragover' && e.dataTransfer) e.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', guard);
    window.addEventListener('drop', guard);
    return () => {
      window.removeEventListener('dragover', guard);
      window.removeEventListener('drop', guard);
    };
  }, []);

  // Dropped outside, or Escape: the overlay must not stay up.
  React.useEffect(() => {
    if (!drag) return;
    window.addEventListener('dragend', reset);
    window.addEventListener('drop', reset);
    return () => {
      window.removeEventListener('dragend', reset);
      window.removeEventListener('drop', reset);
    };
  }, [drag, reset]);

  const dropProps = {
    onDragEnter: (e: React.DragEvent) => {
      if (!isFileDrag(e.dataTransfer)) return;
      e.preventDefault();
      depth.current += 1;
      if (depth.current === 1) setDrag(dragSummary(e.dataTransfer, policy));
    },
    onDragOver: (e: React.DragEvent) => {
      if (!isFileDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = blocked ? 'none' : 'copy';
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!isFileDrag(e.dataTransfer)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDrag(null);
    },
    onDrop: (e: React.DragEvent) => {
      if (!isFileDrag(e.dataTransfer)) return;
      e.preventDefault();
      // The composer inside may have handled it already (its own small drop area elsewhere).
      e.stopPropagation();
      reset();
      if (blocked) return;
      const p = readDrop(e.dataTransfer);
      if (p) onDrop(p);
    },
  };

  return { dropProps, dragging: drag };
}

/** The "Drop files here to share" layer over the whole chat. */
export function ChatDropOverlay({
  dragging,
  blocked,
  target,
  policy,
}: {
  dragging: { count: number; refused: string[] } | null;
  blocked: string | null;
  target: string;
  policy: FileSharingPolicy;
}) {
  return (
    <AnimatePresence>
      {dragging ? (
        <motion.div
          key="drop"
          data-testid="chat-drop-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          // pointer-events-none: the drag events keep going to the chat underneath, so the
          // overlay never swallows the drop or confuses the drag-depth count.
          className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-bg/70 p-6 backdrop-blur-sm"
        >
          <motion.div
            initial={{ scale: 0.94, y: 8 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className={cn(
              'flex h-full max-h-[420px] w-full max-w-xl flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-8 text-center shadow-xl',
              blocked
                ? 'border-danger bg-danger/10 text-danger'
                : 'border-accent bg-surface/90 text-text',
            )}
          >
            <motion.span
              animate={blocked ? {} : { y: [0, -8, 0] }}
              transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
              className={cn(
                'flex size-16 items-center justify-center rounded-2xl',
                blocked ? 'bg-danger/15' : 'bg-accent-soft text-accent',
              )}
            >
              {blocked ? <Ban className="size-8" /> : <FileUp className="size-8" />}
            </motion.span>
            <p className="text-title font-semibold">
              {blocked
                ? 'You can’t share files here'
                : dragging.count > 1
                  ? `Drop ${dragging.count} files here to share`
                  : 'Drop files here to share'}
            </p>
            <p className="text-label font-normal text-text-muted">
              {blocked ??
                `With ${target}. You can check them and add a message before sending.`}
            </p>
            {!blocked ? (
              <p className="text-meta text-text-subtle">
                Up to {formatLimit(policy.maxFileMb)} each · {MAX_ATTACHMENTS_PER_MESSAGE} files
                per message
              </p>
            ) : null}
            {!blocked && dragging.refused.length ? (
              <p className="rounded-md bg-danger/10 px-3 py-1.5 text-meta font-medium text-danger">
                {dragging.refused.join(', ')} can’t be shared in this workspace and will be left
                out
              </p>
            ) : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
