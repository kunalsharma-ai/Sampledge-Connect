'use client';
import * as React from 'react';
import { CheckSquare, Download, Loader2, Search, Square, Trash2, X } from 'lucide-react';
import {
  HELD_FILE_REASON,
  type DeleteFilesResult,
  type FileItem,
  type FileKind,
} from '@sampledge/contracts';
import type { DirectoryEntry } from '@/lib/engine';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { downloadAll, downloadAttachment } from '@/lib/downloads';
import { deleteFiles, useFiles } from '@/lib/files';
import { formatBytes, formatBytesLong } from '@/lib/uploads';
import { DeleteConfirm } from './delete-confirm';
import { nameOf, relativeShort } from './helpers';
import { dragOut } from './attachments';
import { fileStyle } from './draft-tray';

const KINDS: { id: FileKind | null; label: string }[] = [
  { id: null, label: 'All' },
  { id: 'documents', label: 'Documents' },
  { id: 'images', label: 'Images' },
  { id: 'media', label: 'Audio & video' },
  { id: 'other', label: 'Other' },
];

/**
 * Every file shared in one chat (docs/file-sharing.md): search by name, filter by type, download
 * one, or select several and download them as one ZIP. Online it reads the whole history from
 * the server (GET /v1/files?in=), offline the files saved on this device. Files can be dragged
 * from here onto another chat in the list to share them there.
 */
export function SharedFilesPanel({
  conversationId,
  title,
  directory,
}: {
  conversationId: string;
  title: string;
  directory: Map<string, DirectoryEntry>;
}) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [q, setQ] = React.useState('');
  const [kind, setKind] = React.useState<FileKind | null>(null);
  const filters = React.useMemo(
    () => ({ q, kind, in: conversationId, from: null }),
    [q, kind, conversationId],
  );
  const { items, error, online, hasMore, loadingMore, loadMore, drop } = useFiles(filters);
  const [selecting, setSelecting] = React.useState(false);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [zipping, setZipping] = React.useState(false);
  // Delete selected files for everyone in the chat (docs/delete-controls.md). The server decides
  // which are yours to delete and keeps legal holds; the dry run shows that before anything goes.
  const [check, setCheck] = React.useState<DeleteFilesResult | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const list = items ?? [];
  const deletable = list.filter((f) => f.canDelete && !f.held);

  const askDelete = async (ids: string[]) => {
    setDeleting(true);
    try {
      const r = await deleteFiles(ids, true, getAccessToken);
      if (!r.deleted.length)
        toast({
          title: 'Nothing selected can be deleted',
          description: r.held.length
            ? HELD_FILE_REASON
            : 'You can delete files you sent, or any file in a chat you moderate.',
          tone: 'danger',
        });
      else setCheck(r);
    } catch (e) {
      toast({
        title: 'Couldn’t check those files',
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setDeleting(false);
    }
  };
  const doDelete = async () => {
    if (!check) return;
    setDeleting(true);
    try {
      const r = await deleteFiles(check.deleted, false, getAccessToken);
      drop(r.deleted);
      setCheck(null);
      setSelecting(false);
      setPicked(new Set());
      toast({
        title: `${r.deleted.length} file${r.deleted.length === 1 ? '' : 's'} deleted`,
        description: `${formatBytes(r.bytes)} freed. The chat now says the file was deleted.`,
        tone: 'success',
      });
    } catch (e) {
      toast({ title: 'Couldn’t delete', description: (e as Error).message, tone: 'danger' });
    } finally {
      setDeleting(false);
    }
  };

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const zip = async (ids: string[]) => {
    setZipping(true);
    try {
      const n = await downloadAll(ids, `${title} files`, getAccessToken);
      toast({ title: `Downloading ${n} file${n === 1 ? '' : 's'} as a ZIP`, tone: 'success' });
      setSelecting(false);
      setPicked(new Set());
    } catch (e) {
      toast({ title: 'Couldn’t download', description: (e as Error).message, tone: 'danger' });
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="shared-files">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search files in this chat"
            aria-label="Search files in this chat"
            className="h-9 w-full rounded-md border border-border bg-surface pl-8 pr-8 text-label text-text outline-none placeholder:text-text-subtle focus:border-accent"
          />
          {q ? (
            <button
              type="button"
              onClick={() => setQ('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-text-subtle hover:text-text"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </label>
        {list.length ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSelecting((s) => !s);
              setPicked(new Set());
            }}
          >
            {selecting ? 'Cancel' : 'Select'}
          </Button>
        ) : null}
      </div>
      <div role="tablist" aria-label="File type" className="flex flex-wrap gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k.label}
            role="tab"
            aria-selected={kind === k.id}
            onClick={() => setKind(k.id)}
            className={cn(
              'rounded-full border px-3 py-1 text-meta font-medium transition-colors',
              kind === k.id
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border text-text-muted hover:border-border-strong hover:text-text',
            )}
          >
            {k.label}
          </button>
        ))}
      </div>
      {selecting ? (
        <div className="flex items-center gap-2 rounded-md bg-surface-raised px-3 py-2 text-meta">
          <button
            type="button"
            onClick={() =>
              setPicked(
                picked.size === list.length ? new Set() : new Set(list.map((f) => f.attachmentId)),
              )
            }
            className="font-medium text-accent hover:underline"
          >
            {picked.size === list.length ? 'Select none' : 'Select all'}
          </button>
          <span className="text-text-subtle">{picked.size} selected</span>
          <Button
            size="sm"
            className="ml-auto"
            disabled={!picked.size || zipping || !online}
            onClick={() => void zip([...picked])}
          >
            {zipping ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Download className="size-3.5" />
            )}
            Download {picked.size || ''} as ZIP
          </Button>
          {deletable.length ? (
            <Button
              size="sm"
              variant="danger"
              disabled={!picked.size || deleting || !online}
              onClick={() => void askDelete([...picked])}
              data-testid="shared-files-delete"
            >
              <Trash2 className="size-3.5" /> Delete {picked.size || ''}
            </Button>
          ) : null}
        </div>
      ) : null}
      <DeleteConfirm
        open={!!check}
        action="permanent"
        count={check?.deleted.length ?? 0}
        singular="file"
        details={[
          'They are deleted for everyone in this chat; the messages say the file was deleted.',
          `${formatBytes(check?.bytes ?? 0)} of storage is freed.`,
          ...((check?.held.length ?? 0) + (check?.denied.length ?? 0)
            ? [
                `${(check?.held.length ?? 0) + (check?.denied.length ?? 0)} of the ones you picked stay: legal holds, or files only their sender or a moderator can delete.`,
              ]
            : []),
        ]}
        busy={deleting}
        onCancel={() => setCheck(null)}
        onConfirm={() => void doDelete()}
        testId="shared-files-delete-confirm"
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {items === null ? (
          <p className="py-10 text-center text-label font-normal text-text-subtle">
            Loading files…
          </p>
        ) : !list.length ? (
          <p className="py-10 text-center text-label font-normal text-text-subtle">
            {error
              ? error
              : q || kind
                ? 'No files match.'
                : 'No files shared here yet. Drag files onto the chat to share them.'}
          </p>
        ) : (
          <ul className="grid gap-0.5">
            {list.map((f) => (
              <FileRow
                key={f.attachmentId}
                f={f}
                from={nameOf(f.uploaderId, directory)}
                selecting={selecting}
                selected={picked.has(f.attachmentId)}
                onToggle={() => toggle(f.attachmentId)}
                onDownload={() => void downloadAttachment(f, getAccessToken)}
              />
            ))}
          </ul>
        )}
        {hasMore ? (
          <div className="flex justify-center py-3">
            <Button
              size="sm"
              variant="secondary"
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore ? 'Loading…' : 'Show older files'}
            </Button>
          </div>
        ) : null}
      </div>
      {!online ? (
        <p className="text-meta text-text-subtle">Offline: showing files saved on this device.</p>
      ) : null}
    </div>
  );
}

function FileRow({
  f,
  from,
  selecting,
  selected,
  onToggle,
  onDownload,
}: {
  f: FileItem;
  from: string;
  selecting: boolean;
  selected: boolean;
  onToggle: () => void;
  onDownload: () => void;
}) {
  const style = fileStyle(f.fileName, f.mimeType);
  return (
    <li>
      <button
        type="button"
        onClick={selecting ? onToggle : onDownload}
        aria-label={selecting ? `Select ${f.fileName}` : `Download ${f.fileName}`}
        aria-pressed={selecting ? selected : undefined}
        {...dragOut(f)}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface-raised',
          selected && 'bg-accent-soft/60',
        )}
      >
        {selecting ? (
          selected ? (
            <CheckSquare className="size-4 shrink-0 text-accent" />
          ) : (
            <Square className="size-4 shrink-0 text-text-subtle" />
          )
        ) : null}
        <span
          className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', style.tone)}
        >
          <style.icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-label text-text">{f.fileName}</span>
          <span className="block truncate text-meta text-text-subtle">
            {formatBytesLong(f.sizeBytes)} · {from} · {relativeShort(f.createdAt)}
          </span>
        </span>
        {!selecting ? <Download className="size-4 shrink-0 text-text-subtle" /> : null}
      </button>
    </li>
  );
}

/** "Shared files" for one-to-one chats and Personal Space (groups have it in Group info). */
export function SharedFilesDialog({
  open,
  onOpenChange,
  conversationId,
  title,
  directory,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  conversationId: string;
  title: string;
  directory: Map<string, DirectoryEntry>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Shared files"
        description={`Everything shared with ${title}.`}
        className="flex h-[min(680px,calc(100dvh-2rem))] w-[min(640px,calc(100vw-2rem))] flex-col"
        bodyClassName="mt-3 flex min-h-0 flex-1 flex-col"
      >
        <SharedFilesPanel conversationId={conversationId} title={title} directory={directory} />
      </DialogContent>
    </Dialog>
  );
}
