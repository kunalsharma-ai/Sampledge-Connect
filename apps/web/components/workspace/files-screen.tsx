'use client';
import * as React from 'react';
import {
  Check,
  CheckSquare,
  CloudOff,
  Download,
  File as FileIcon,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  FolderOpen,
  LayoutGrid,
  List,
  Lock,
  MessageSquare,
  Search,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import {
  HELD_FILE_REASON,
  type Conversation,
  type DeleteFilesResult,
  type FileItem,
  type FileKind,
} from '@sampledge/contracts';
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  Skeleton,
  StateView,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import type { DirectoryEntry } from '@/lib/engine';
import { ALL_FILES, deleteFiles, useFiles, type FileFilters } from '@/lib/files';
import { downloadAll, downloadAttachment } from '@/lib/downloads';
import { formatBytes, useAttachmentUrl } from '@/lib/uploads';
import { conversationTitle, formatDay, nameOf } from './helpers';
import { FeatureHelp } from '../feature-help';
import { SectionIcon } from '../section/section-identity';

const KINDS: { id: FileKind | null; label: string }[] = [
  { id: null, label: 'All files' },
  { id: 'documents', label: 'Documents' },
  { id: 'images', label: 'Images' },
  { id: 'media', label: 'Audio & video' },
  { id: 'other', label: 'Other' },
];
const LS_VIEW = 'sc.files.view';

function iconFor(f: FileItem) {
  const n = f.fileName.toLowerCase();
  if (f.kind === 'images') return FileImage;
  if (f.kind === 'media') return FileVideo;
  if (/\.(xlsx?|csv|ods)$/.test(n)) return FileSpreadsheet;
  if (/\.(zip|rar|7z|tar|gz)$/.test(n)) return FileArchive;
  if (f.kind === 'documents') return FileText;
  return FileIcon;
}
const extOf = (n: string) => (/\.([a-z0-9]{1,5})$/i.exec(n)?.[1] ?? 'file').toUpperCase();

export function FilesScreen({
  conversations,
  me,
  directory,
  onOpenMessage,
}: {
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpenMessage: (conversationId: string, messageId: string | null) => void;
}) {
  const [filters, setFilters] = React.useState<FileFilters>(ALL_FILES);
  const [view, setViewState] = React.useState<'grid' | 'list'>('grid');
  React.useEffect(() => {
    try {
      const v = localStorage.getItem(LS_VIEW);
      if (v === 'list' || v === 'grid') setViewState(v);
    } catch {
      /* private mode */
    }
  }, []);
  const setView = (v: 'grid' | 'list') => {
    setViewState(v);
    try {
      localStorage.setItem(LS_VIEW, v);
    } catch {
      /* private mode */
    }
  };
  const files = useFiles(filters);
  const { getAccessToken } = useAuth();
  const byId = new Map(conversations.map((c) => [c.conversationId, c]));
  const where = (id: string) => {
    const c = byId.get(id);
    return !c
      ? 'Conversation'
      : c.kind.startsWith('channel')
        ? `#${conversationTitle(c, me, directory)}`
        : conversationTitle(c, me, directory);
  };
  // In-app download with progress (Downloads tray); huge files go to the browser's downloader.
  const download = (f: FileItem) => downloadAttachment(f, getAccessToken);
  const [zipping, setZipping] = React.useState(false);
  const downloadShown = async () => {
    if (!files.items?.length) return;
    setZipping(true);
    try {
      await downloadAll(
        files.items.map((f) => f.attachmentId),
        filtered ? 'SampConnect files (filtered)' : 'SampConnect files',
        getAccessToken,
      );
    } finally {
      setTimeout(() => setZipping(false), 1500);
    }
  };
  // Delete (docs/storage.md → Files screen): own files, or anyone's in chats you moderate.
  const { toast } = useToast();
  const [selecting, setSelecting] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [confirm, setConfirm] = React.useState<{ ids: string[]; check: DeleteFilesResult } | null>(
    null,
  );
  const [busy, setBusy] = React.useState(false);
  const deletable = (f: FileItem) => files.online && !!f.canDelete && !f.held;
  const toggle = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  // Files that left the list (deleted on another device) leave the selection too.
  React.useEffect(() => {
    if (!files.items || !selected.size) return;
    const shown = new Set(files.items.map((f) => f.attachmentId));
    if ([...selected].some((id) => !shown.has(id)))
      setSelected((cur) => new Set([...cur].filter((id) => shown.has(id))));
  }, [files.items, selected]);
  const askDelete = async (ids: string[]) => {
    if (!ids.length) return;
    setBusy(true);
    try {
      const check = await deleteFiles(ids, true, getAccessToken);
      if (!check.deleted.length) {
        toast({
          title: 'Nothing here can be deleted',
          description: check.held.length
            ? HELD_FILE_REASON
            : 'You can delete files you sent, or any file in a chat you moderate.',
          tone: 'danger',
        });
        return;
      }
      setConfirm({ ids, check });
    } catch (e) {
      toast({
        title: 'Couldn’t check those files',
        description: e instanceof Error ? e.message : undefined,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };
  const doDelete = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = await deleteFiles(confirm.check.deleted, false, getAccessToken);
      files.drop(r.deleted);
      setConfirm(null);
      stopSelecting();
      const kept = r.held.length + r.denied.length;
      toast({
        title: `${r.deleted.length} file${r.deleted.length === 1 ? '' : 's'} deleted`,
        description: `${formatBytes(r.bytes)} freed${kept ? `, ${kept} kept` : ''}. The chats now say the file was deleted.`,
        tone: 'success',
      });
    } catch (e) {
      toast({
        title: 'Couldn’t delete',
        description: e instanceof Error ? e.message : undefined,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };
  const anyDeletable = !!files.items?.some(deletable);

  const people = [...directory.values()]
    .filter((p) => p.status === 'active')
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const total = files.items?.reduce((n, f) => n + f.sizeBytes, 0) ?? 0;
  const filtered = !!(filters.q || filters.kind || filters.in || filters.from);

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="files-screen">
      <header className="sc-screen-header shrink-0 border-b border-border bg-surface/40 backdrop-blur-xl">
        <div className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <SectionIcon section="files" icon={FolderOpen} size={38} interactive />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <h1 className="font-display text-h3 text-text">Files</h1>
                <FeatureHelp id="files" />
              </div>
              <p className="text-meta text-text-subtle">
                Everything shared in your conversations and channels
                {files.items
                  ? ` · ${files.items.length}${files.hasMore ? '+' : ''} files, ${formatBytes(total)}`
                  : ''}
              </p>
            </div>
            {anyDeletable ? (
              <button
                type="button"
                onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
                aria-pressed={selecting}
                data-testid="files-select"
                className={cn(
                  'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-label',
                  selecting
                    ? 'border-accent bg-accent-soft text-text'
                    : 'border-border text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                <CheckSquare className="size-4" aria-hidden />
                {selecting ? 'Done' : 'Select'}
              </button>
            ) : null}
            {files.items && files.items.length > 1 && files.online ? (
              <button
                type="button"
                onClick={() => void downloadShown()}
                disabled={zipping}
                data-testid="files-download-all"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-label text-text-muted hover:bg-surface-raised hover:text-text disabled:opacity-60"
              >
                <Download className="size-4" aria-hidden />
                {zipping ? 'Preparing…' : `Download ${Math.min(files.items.length, 200)} as ZIP`}
              </button>
            ) : null}
            {!files.online ? (
              <Badge tone="warning" className="gap-1">
                <CloudOff className="size-3.5" aria-hidden /> Offline: last synced list
              </Badge>
            ) : null}
            <div
              className="flex rounded-lg border border-border p-0.5"
              role="group"
              aria-label="View"
            >
              {(['grid', 'list'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  aria-pressed={view === v}
                  aria-label={v === 'grid' ? 'Grid view' : 'List view'}
                  className={cn(
                    'flex size-8 items-center justify-center rounded-md',
                    view === v ? 'bg-surface-raised text-text' : 'text-text-subtle hover:text-text',
                  )}
                >
                  {v === 'grid' ? <LayoutGrid className="size-4" /> : <List className="size-4" />}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label className="group relative min-w-[220px] flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle group-focus-within:text-accent"
                aria-hidden
              />
              <input
                value={filters.q}
                onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
                placeholder="Find a file by name"
                data-shortcut="app.findHere"
                aria-label="Find a file by name"
                className="h-10 w-full rounded-lg border border-border bg-surface-sunken pl-9 pr-8 text-label font-normal text-text outline-none placeholder:text-text-subtle focus:border-accent"
              />
              {filters.q ? (
                <button
                  onClick={() => setFilters((f) => ({ ...f, q: '' }))}
                  aria-label="Clear"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-text-subtle hover:text-text"
                >
                  <X className="size-4" />
                </button>
              ) : null}
            </label>
            <Select
              label="Shared by"
              value={filters.from ?? ''}
              onChange={(v) => setFilters((f) => ({ ...f, from: v || null }))}
              options={[
                { value: '', label: 'Anyone' },
                ...people.map((p) => ({
                  value: p.userId,
                  label: p.userId === me ? `${p.displayName} (you)` : p.displayName,
                })),
              ]}
            />
            <Select
              label="In"
              value={filters.in ?? ''}
              onChange={(v) => setFilters((f) => ({ ...f, in: v || null }))}
              options={[
                { value: '', label: 'Anywhere' },
                ...conversations.map((c) => ({
                  value: c.conversationId,
                  label: where(c.conversationId),
                })),
              ]}
            />
          </div>

          <nav
            aria-label="File types"
            className="-mb-px mt-3 flex gap-1 overflow-x-auto scroll-fade-x"
          >
            {KINDS.map((k) => {
              const active = filters.kind === k.id;
              return (
                <button
                  key={k.label}
                  onClick={() => setFilters((f) => ({ ...f, kind: k.id }))}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative h-10 shrink-0 px-3 text-label transition-colors',
                    active ? 'text-text' : 'text-text-muted hover:text-text',
                  )}
                >
                  {k.label}
                  {active ? (
                    <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-accent" />
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6">
          {files.error && files.items === null ? (
            <StateView state="error" title="Couldn’t load files" description={files.error} />
          ) : files.items === null ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-44 rounded-xl" />
              ))}
            </div>
          ) : files.items.length === 0 ? (
            <StateView
              state="empty"
              title={filtered ? 'No files match' : 'No files yet'}
              description={
                filtered
                  ? 'Try another name, type or person.'
                  : 'Files you and your team share in conversations appear here.'
              }
            />
          ) : view === 'grid' ? (
            <ul
              className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
              data-testid="files-grid"
            >
              {files.items.map((f) => (
                <li
                  key={f.attachmentId}
                  data-testid="file-tile"
                  className={cn(
                    'sc-card group relative overflow-hidden rounded-xl border bg-surface transition-[border-color,transform,box-shadow] duration-[var(--sc-duration-fast)] hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md',
                    selected.has(f.attachmentId)
                      ? 'border-accent ring-2 ring-accent'
                      : 'border-border',
                  )}
                >
                  {selecting && deletable(f) ? (
                    <SelectMark
                      checked={selected.has(f.attachmentId)}
                      onToggle={() => toggle(f.attachmentId)}
                      name={f.fileName}
                    />
                  ) : null}
                  {f.held ? <HeldMark /> : null}
                  <button
                    className="block w-full text-left"
                    onClick={() =>
                      selecting && deletable(f)
                        ? toggle(f.attachmentId)
                        : onOpenMessage(f.conversationId, f.messageId)
                    }
                    aria-label={
                      selecting && deletable(f)
                        ? `Select ${f.fileName}`
                        : `Open ${f.fileName} in its conversation`
                    }
                  >
                    <Preview f={f} online={files.online} />
                    <span className="block px-3 pb-1 pt-2.5">
                      <span className="block truncate text-label text-text" title={f.fileName}>
                        {f.fileName}
                      </span>
                      <span className="block truncate text-meta text-text-subtle">
                        {formatBytes(f.sizeBytes)} · {formatDay(f.createdAt)}
                      </span>
                    </span>
                  </button>
                  <div className="flex items-center gap-2 px-3 pb-3 pt-1">
                    <Avatar
                      name={nameOf(f.uploaderId, directory)}
                      src={avatarOf(f.uploaderId, directory)}
                      size="xs"
                      userId={f.uploaderId}
                    />
                    <span className="min-w-0 flex-1 truncate text-meta text-text-subtle">
                      {where(f.conversationId)}
                    </span>
                    {f.storage === 'nextcloud' ? <NextcloudMark /> : null}
                    <button
                      onClick={() => void download(f)}
                      disabled={!files.online}
                      aria-label={`Download ${f.fileName}`}
                      className="flex size-7 items-center justify-center rounded-md text-text-subtle hover:bg-surface-raised hover:text-text disabled:opacity-40"
                    >
                      <Download className="size-4" />
                    </button>
                    {deletable(f) ? (
                      <DeleteButton
                        f={f}
                        disabled={busy}
                        onClick={() => void askDelete([f.attachmentId])}
                      />
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div
              className="overflow-hidden rounded-xl border border-border bg-surface"
              data-testid="files-list"
            >
              <table className="w-full table-fixed text-left">
                <thead className="border-b border-border text-meta text-text-subtle">
                  <tr>
                    {selecting ? (
                      <th className="w-10 pl-4 py-2.5">
                        <span className="sr-only">Select</span>
                      </th>
                    ) : null}
                    <th className="w-[55%] px-4 py-2.5 font-medium md:w-[40%]">Name</th>
                    <th className="hidden px-4 py-2.5 font-medium md:table-cell">Shared by</th>
                    <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Where</th>
                    <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Size</th>
                    <th className="w-24 px-4 py-2.5 font-medium">Date</th>
                    <th className="w-28 px-2 py-2.5">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {files.items.map((f) => {
                    const Icon = iconFor(f);
                    return (
                      <tr
                        key={f.attachmentId}
                        data-testid="file-row"
                        className={cn(
                          'border-b border-border last:border-0 hover:bg-surface-raised/60',
                          selected.has(f.attachmentId) && 'bg-accent-soft',
                        )}
                      >
                        {selecting ? (
                          <td className="pl-4 py-2.5">
                            {deletable(f) ? (
                              <input
                                type="checkbox"
                                checked={selected.has(f.attachmentId)}
                                onChange={() => toggle(f.attachmentId)}
                                aria-label={`Select ${f.fileName}`}
                                className="size-4 cursor-pointer accent-[var(--sc-accent)]"
                              />
                            ) : null}
                          </td>
                        ) : null}
                        <td className="max-w-0 px-4 py-2.5">
                          <span className="flex items-center gap-2.5">
                            <Icon className="size-4 shrink-0 text-accent" aria-hidden />
                            <span className="truncate text-label text-text">{f.fileName}</span>
                            {f.storage === 'nextcloud' ? <NextcloudMark /> : null}
                            {f.held ? (
                              <span
                                title={HELD_FILE_REASON}
                                className="flex shrink-0 items-center gap-1 rounded bg-surface-raised px-1.5 py-0.5 text-[10px] font-medium text-text-subtle"
                              >
                                <Lock className="size-3" aria-hidden /> Held
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="hidden px-4 py-2.5 text-meta text-text-muted md:table-cell">
                          {f.uploaderId === me ? (
                            'You'
                          ) : (
                            <PersonLink
                              userId={f.uploaderId}
                              name={nameOf(f.uploaderId, directory)}
                            />
                          )}
                        </td>
                        <td className="hidden px-4 py-2.5 text-meta text-text-muted lg:table-cell">
                          {where(f.conversationId)}
                        </td>
                        <td className="hidden px-4 py-2.5 text-meta tabular-nums text-text-muted sm:table-cell">
                          {formatBytes(f.sizeBytes)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-meta text-text-muted">
                          {formatDay(f.createdAt)}
                        </td>
                        <td className="px-2 py-2.5">
                          <span className="flex justify-end gap-1">
                            <button
                              onClick={() => onOpenMessage(f.conversationId, f.messageId)}
                              aria-label={`Show ${f.fileName} in its conversation`}
                              className="flex size-7 items-center justify-center rounded-md text-text-subtle hover:bg-surface-raised hover:text-text"
                            >
                              <MessageSquare className="size-4" />
                            </button>
                            <button
                              onClick={() => void download(f)}
                              disabled={!files.online}
                              aria-label={`Download ${f.fileName}`}
                              className="flex size-7 items-center justify-center rounded-md text-text-subtle hover:bg-surface-raised hover:text-text disabled:opacity-40"
                            >
                              <Download className="size-4" />
                            </button>
                            {deletable(f) ? (
                              <DeleteButton
                                f={f}
                                disabled={busy}
                                onClick={() => void askDelete([f.attachmentId])}
                              />
                            ) : null}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {files.hasMore ? (
            <div className="mt-5 flex justify-center">
              <Button
                variant="secondary"
                size="sm"
                loading={files.loadingMore}
                onClick={() => void files.loadMore()}
              >
                Load more
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {selecting ? (
        <div
          className="sticky bottom-16 z-10 mx-auto mb-3 flex w-[min(100%-2rem,40rem)] flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-raised px-4 py-2.5 shadow-lg md:bottom-4"
          data-testid="files-selection-bar"
        >
          <span className="flex-1 text-label text-text">
            {selected.size
              ? `${selected.size} selected · ${formatBytes(
                  (files.items ?? [])
                    .filter((f) => selected.has(f.attachmentId))
                    .reduce((n, f) => n + f.sizeBytes, 0),
                )}`
              : 'Choose files you can delete'}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              setSelected(new Set((files.items ?? []).filter(deletable).map((f) => f.attachmentId)))
            }
          >
            Select all
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={!selected.size || busy}
            onClick={() => void askDelete([...selected])}
            data-testid="files-delete-selected"
          >
            <Trash2 className="size-4" /> Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={stopSelecting}>
            Cancel
          </Button>
        </div>
      ) : null}

      <Dialog open={!!confirm} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        {confirm ? (
          <DialogContent
            title={
              confirm.check.deleted.length === 1
                ? `Delete “${files.items?.find((f) => f.attachmentId === confirm.check.deleted[0])?.fileName ?? 'this file'}”?`
                : `Delete ${confirm.check.deleted.length} files?`
            }
            description={`This frees ${formatBytes(confirm.check.bytes)}.`}
          >
            <div className="space-y-3 text-label font-normal text-text-muted">
              <p>
                The file is removed for everyone in the chat. The message stays and says the file
                was deleted, and its links stop working. This can’t be undone, so download a copy
                first if you want to keep it.
              </p>
              {confirm.check.held.length ? (
                <p className="flex items-start gap-2 rounded-lg bg-surface-sunken p-3 text-text">
                  <Lock className="mt-0.5 size-4 shrink-0" />
                  {confirm.check.held.length} file
                  {confirm.check.held.length === 1 ? ' is' : 's are'} kept by your organization’s
                  legal hold and will stay until the hold ends.
                </p>
              ) : null}
              {confirm.check.denied.length ? (
                <p className="rounded-lg bg-surface-sunken p-3 text-text">
                  {confirm.check.denied.length} file{confirm.check.denied.length === 1 ? '' : 's'}{' '}
                  will stay: only the sender or a chat moderator can delete them.
                </p>
              ) : null}
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void downloadAll(confirm.check.deleted, 'SampConnect files', getAccessToken)
                }
              >
                <Download className="size-4" /> Download a copy first
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => void doDelete()}
                data-testid="files-confirm-delete"
              >
                <Trash2 className="size-4" />{' '}
                {busy ? 'Deleting…' : `Delete ${formatBytes(confirm.check.bytes)}`}
              </Button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </main>
  );
}

function DeleteButton({
  f,
  disabled,
  onClick,
}: {
  f: FileItem;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={`Delete ${f.fileName}`}
      title="Delete"
      data-testid="file-delete"
      className="flex size-7 items-center justify-center rounded-md text-text-subtle hover:bg-danger/10 hover:text-danger disabled:opacity-40"
    >
      <Trash2 className="size-4" />
    </button>
  );
}

function SelectMark({
  checked,
  onToggle,
  name,
}: {
  checked: boolean;
  onToggle: () => void;
  name: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={checked}
      aria-label={`Select ${name}`}
      className={cn(
        'absolute left-2 top-2 z-10 grid size-6 place-items-center rounded-full border-2 border-white shadow',
        checked ? 'bg-accent text-white' : 'bg-black/30 text-transparent hover:bg-black/50',
      )}
    >
      <Check className="size-3.5" />
    </button>
  );
}

function HeldMark() {
  return (
    <span
      title={HELD_FILE_REASON}
      className="absolute right-2 top-2 z-10 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-meta text-white"
    >
      <Lock className="size-3" aria-hidden /> Held
    </span>
  );
}

function avatarOf(id: string, dir: Map<string, DirectoryEntry>) {
  return (dir.get(id) as { avatarUrl?: string | null } | undefined)?.avatarUrl ?? undefined;
}

function NextcloudMark() {
  return (
    <span
      title="Stored in your Nextcloud"
      className="flex items-center gap-1 rounded bg-surface-raised px-1.5 py-0.5 text-[10px] font-medium text-text-subtle"
    >
      <Server className="size-3" aria-hidden /> Nextcloud
    </span>
  );
}

function Preview({ f, online }: { f: FileItem; online: boolean }) {
  const { getAccessToken } = useAuth();
  const img = f.kind === 'images' && online;
  const { url } = useAttachmentUrl(img ? f.attachmentId : null, getAccessToken);
  const Icon = iconFor(f);
  return (
    <span className="relative flex h-28 items-center justify-center overflow-hidden bg-surface-sunken">
      {img && url ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <span className="flex flex-col items-center gap-1.5">
          <Icon className="size-8 text-accent" aria-hidden />
          <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-text-muted">
            {extOf(f.fileName)}
          </span>
        </span>
      )}
    </span>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <label
      className={cn(
        'flex h-10 items-center gap-1 rounded-lg border px-3 text-meta',
        value ? 'border-accent bg-accent-soft text-text' : 'border-border text-text-muted',
      )}
    >
      <span className="text-text-subtle">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="max-w-[170px] cursor-pointer truncate bg-transparent text-meta text-text outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
