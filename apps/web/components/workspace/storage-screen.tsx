'use client';
import * as React from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Clock,
  Download,
  File as FileIcon,
  FileText,
  Film,
  HardDrive,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Mic,
  Music,
  Newspaper,
  Radio,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  STORAGE_KIND_INFO,
  formatBytes,
  type ChatUsage,
  type ClearStorageResult,
  type MyStorage,
  type StorageFile,
  type StorageFilePage,
  type StorageFileSort,
  type StorageKind,
  type StorageSelection,
} from '@sampledge/contracts';
import { Button, DialogContent, Dialog, StateView, cn, useToast } from '@sampledge/ui';
import { OPEN_MODULE_EVENT, STORAGE_FULL_EVENT } from '@/lib/api';
import { saveExport, useStorageApi, useStorageChange } from '@/lib/storage';

/** One colour per type, used by the bar, the chips and the file icons. */
export const KIND_COLOR: Record<StorageKind, string> = {
  photos: '#22c55e',
  videos: '#8b5cf6',
  audio: '#f59e0b',
  voice: '#14b8a6',
  documents: '#3b82f6',
  recordings: '#ef4444',
  status: '#ec4899',
  posts: '#f97316',
  other: '#94a3b8',
};
const KIND_ICON: Record<StorageKind, typeof FileIcon> = {
  photos: ImageIcon,
  videos: Film,
  audio: Music,
  voice: Mic,
  documents: FileText,
  recordings: Video,
  status: Radio,
  posts: Newspaper,
  other: FileIcon,
};

const BIG = 5 * 1024 * 1024;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const pct = (used: number, limit: number | null) =>
  limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;

/**
 * Manage storage (docs/storage-quotas.md), like WhatsApp's and Teams': what uses your space by
 * type and by chat, your biggest files, download files or a chat export as a ZIP, and delete
 * what you no longer need. Works in both accounts. Deleting a file you sent removes it for
 * everyone in that chat; files under a legal hold stay.
 */
export function StorageScreen({ onOpenChat }: { onOpenChat?: (conversationId: string) => void }) {
  const api = useStorageApi();
  const { toast } = useToast();
  const [data, setData] = React.useState<MyStorage | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [kind, setKind] = React.useState<StorageKind | null>(null);
  const [chat, setChat] = React.useState<ChatUsage | null>(null);
  const [sort, setSort] = React.useState<StorageFileSort>('largest');
  const [bigOnly, setBigOnly] = React.useState(false);
  const [page, setPage] = React.useState<StorageFilePage | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [confirm, setConfirm] = React.useState<{
    selection: StorageSelection;
    preview: ClearStorageResult;
    label: string;
  } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [big, setBig] = React.useState<{ n: number; bytes: number } | null>(null);

  const load = React.useCallback(() => {
    api
      .me()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(msg(e)));
    api
      .files({ minBytes: BIG, limit: 1 })
      .then((r) => setBig({ n: r.total, bytes: r.totalBytes }))
      .catch(() => undefined);
  }, [api]);
  const loadFiles = React.useCallback(() => {
    api
      .files({
        sort,
        kind: kind ?? undefined,
        conversationId: chat?.conversationId,
        minBytes: bigOnly ? BIG : undefined,
        limit: 60,
      })
      .then(setPage)
      .catch((e) => setError(msg(e)));
  }, [api, sort, kind, chat, bigOnly]);
  React.useEffect(load, [load]);
  React.useEffect(loadFiles, [loadFiles]);
  useStorageChange(() => {
    load();
    loadFiles();
  });

  const filter: StorageSelection | null =
    kind || chat || bigOnly
      ? {
          ...(kind ? { kinds: [kind] } : {}),
          ...(chat ? { conversationId: chat.conversationId } : {}),
          ...(bigOnly ? { minBytes: BIG } : {}),
        }
      : null;

  const askDelete = async (selection: StorageSelection, label: string) => {
    setBusy(true);
    try {
      const preview = await api.clear(selection, true);
      if (!preview.files && !preview.held) {
        toast({ title: 'Nothing to delete here' });
        return;
      }
      setConfirm({ selection, preview, label });
    } catch (e) {
      toast({ title: 'Couldn’t check those files', description: msg(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const doDelete = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = await api.clear(confirm.selection, false);
      toast({
        title: `Freed ${formatBytes(r.bytes)}`,
        description: `${r.files} file${r.files === 1 ? '' : 's'} deleted${r.held ? `, ${r.held} kept by a legal hold` : ''}.`,
        tone: 'success',
      });
      setSelected(new Set());
      setConfirm(null);
      load();
      loadFiles();
    } catch (e) {
      toast({ title: 'Couldn’t delete', description: msg(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const download = async (body: Parameters<typeof api.export>[0]) => {
    setBusy(true);
    try {
      const link = await api.export(body);
      saveExport(link);
      toast({
        title: 'Download started',
        description: `${link.fileName} · ${link.files} file${link.files === 1 ? '' : 's'}, ${formatBytes(link.bytes)}`,
      });
    } catch (e) {
      toast({ title: 'Couldn’t start the download', description: msg(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  if (!data)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading your storage" />
    );

  const me = data.me;
  const total = data.byKind.reduce((n, k) => n + k.bytes, 0) || 1;
  const sel = [...selected];
  const selBytes =
    page?.items.filter((i) => selected.has(i.attachmentId)).reduce((n, i) => n + i.sizeBytes, 0) ??
    0;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-6" data-testid="storage-screen">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h1 text-text">Manage storage</h1>
          <p className="text-label font-normal text-text-muted">
            Review what uses your space, download a copy, then delete what you no longer need.
          </p>
        </div>
      </header>

      {data.blockedBy ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger/40 bg-danger/10 p-4"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" />
          <div className="text-label">
            <p className="font-semibold text-text">
              {data.blockedBy === 'me'
                ? 'Your storage is full'
                : 'Your workspace’s storage is full'}
            </p>
            <p className="font-normal text-text-muted">
              New photos, videos and files can’t be sent until space is freed.{' '}
              {data.blockedBy === 'me'
                ? data.account === 'personal'
                  ? 'Download what you want to keep, then delete it below.'
                  : 'Download what you want to keep and delete it below, or ask your workspace admin for a bigger share.'
                : 'Delete files you no longer need, or ask your workspace owner to get more storage from SampConnect.'}
            </p>
          </div>
        </div>
      ) : me.level === 'near' || data.workspace?.level === 'near' ? (
        <div className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" />
          <p className="text-label font-normal text-text">
            {me.level === 'near'
              ? `You’ve used ${pct(me.usedBytes, me.limitBytes)}% of your storage.`
              : `Your workspace has used ${pct(data.workspace!.usedBytes, data.workspace!.capacityBytes)}% of its storage.`}{' '}
            Free up space soon so uploads keep working.
          </p>
        </div>
      ) : null}

      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-400 text-white shadow">
              <HardDrive className="size-5" />
            </span>
            <div>
              <p className="text-h2 text-text" data-testid="storage-used">
                {formatBytes(me.usedBytes)}
                <span className="text-label font-normal text-text-muted">
                  {' '}
                  of {me.limitBytes === null
                    ? 'no personal limit'
                    : formatBytes(me.limitBytes)}{' '}
                  used
                </span>
              </p>
              <p className="text-meta text-text-muted">
                {me.files} file{me.files === 1 ? '' : 's'} ·{' '}
                {me.source === 'member'
                  ? 'Your own share, set by your admin'
                  : me.source === 'default'
                    ? 'Everyone’s share in this workspace'
                    : me.source === 'personal'
                      ? 'Your personal account’s storage'
                      : 'Shared from the workspace pool'}
                {me.pendingBytes ? ` · ${formatBytes(me.pendingBytes)} uploading` : ''}
              </p>
            </div>
          </div>
          {me.limitBytes !== null ? (
            <p className="text-label text-text">
              {formatBytes(Math.max(0, me.limitBytes - me.usedBytes))} free
            </p>
          ) : null}
        </div>
        <div
          className="mt-4 flex h-3 overflow-hidden rounded-full bg-surface-sunken"
          role="img"
          aria-label={`${formatBytes(me.usedBytes)} used`}
        >
          {data.byKind.map((k) => (
            <span
              key={k.kind}
              style={{
                width: `${me.limitBytes ? (k.bytes / me.limitBytes) * 100 : (k.bytes / total) * 100}%`,
                background: KIND_COLOR[k.kind],
              }}
              title={`${STORAGE_KIND_INFO[k.kind].label}: ${formatBytes(k.bytes)}`}
            />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {data.byKind.map((k) => {
            const Icon = KIND_ICON[k.kind];
            const on = kind === k.kind;
            return (
              <button
                key={k.kind}
                type="button"
                onClick={() => setKind(on ? null : k.kind)}
                className={cn(
                  'flex items-center gap-2 rounded-full border px-3 py-1.5 text-label transition-colors',
                  on
                    ? 'border-accent bg-accent/10 text-text'
                    : 'border-border bg-surface-raised text-text hover:border-accent/50',
                )}
                aria-pressed={on}
              >
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: KIND_COLOR[k.kind] }}
                />
                <Icon className="size-4 text-text-muted" />
                {STORAGE_KIND_INFO[k.kind].label}
                <span className="text-text-muted">{formatBytes(k.bytes)}</span>
              </button>
            );
          })}
          {!data.byKind.length ? (
            <p className="text-label font-normal text-text-muted">
              You haven’t stored any files yet.
            </p>
          ) : null}
        </div>
        {data.workspace ? (
          <div className="mt-5 border-t border-border pt-4">
            <div className="flex items-center justify-between text-label">
              <span className="text-text">{data.workspace.name} workspace</span>
              <span className="text-text-muted">
                {formatBytes(data.workspace.usedBytes)} of{' '}
                {data.workspace.capacityBytes === null
                  ? 'unlimited'
                  : formatBytes(data.workspace.capacityBytes)}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-sunken">
              <span
                className={cn(
                  'block h-full rounded-full',
                  data.workspace.level === 'full'
                    ? 'bg-danger'
                    : data.workspace.level === 'near'
                      ? 'bg-warning'
                      : 'bg-accent',
                )}
                style={{ width: `${pct(data.workspace.usedBytes, data.workspace.capacityBytes)}%` }}
              />
            </div>
          </div>
        ) : null}
        <p className="mt-4 flex items-center gap-2 text-meta text-text-muted">
          <Archive className="size-3.5" />
          Files are kept in SampConnect’s file store, in your own folder by type
          {data.store === 'database' ? ' (this server still uses its database store)' : ''}.
          {data.retention ? ` Your workspace deletes files after ${data.retention.days} days.` : ''}
        </p>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setBigOnly((v) => !v)}
          aria-pressed={bigOnly}
          className={cn(
            'flex items-center gap-3 rounded-xl border p-4 text-left transition-colors',
            bigOnly
              ? 'border-accent bg-accent/10'
              : 'border-border bg-surface hover:border-accent/50',
          )}
        >
          <span className="grid size-10 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-400 text-white">
            <Film className="size-5" />
          </span>
          <span className="flex-1">
            <span className="block text-label text-text">Larger than 5 MB</span>
            <span className="block text-meta text-text-muted">
              {big ? `${big.n} file${big.n === 1 ? '' : 's'} · ${formatBytes(big.bytes)}` : '…'}
            </span>
          </span>
        </button>
        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4">
          <span className="grid size-10 place-items-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-400 text-white">
            <Clock className="size-5" />
          </span>
          <span className="flex-1">
            <span className="block text-label text-text">Older than a year</span>
            <span className="block text-meta text-text-muted">
              Download, then clear them in one go
            </span>
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void askDelete({ olderThanDays: 365 }, 'files older than a year')}
          >
            Review
          </Button>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="space-y-2">
          <h2 className="text-h3 text-text">Chats</h2>
          {data.byChat.length ? (
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
              {data.byChat.map((c) => {
                const on = chat?.conversationId === c.conversationId;
                return (
                  <li key={c.conversationId}>
                    <button
                      type="button"
                      onClick={() => setChat(on ? null : c)}
                      className={cn(
                        'flex w-full items-center gap-3 px-4 py-3 text-left',
                        on ? 'bg-accent/10' : 'hover:bg-surface-raised',
                      )}
                      aria-pressed={on}
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-sunken text-text-muted">
                        {c.kind === 'status' ? (
                          <Radio className="size-4" />
                        ) : c.kind === 'posts' ? (
                          <Newspaper className="size-4" />
                        ) : (
                          <MessageSquare className="size-4" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-label text-text">{c.title}</span>
                        <span className="block text-meta text-text-muted">
                          {c.files} file{c.files === 1 ? '' : 's'}
                        </span>
                      </span>
                      <span className="text-label text-text">{formatBytes(c.bytes)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-label font-normal text-text-muted">No chats use your storage yet.</p>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex-1 text-h3 text-text">
              {chat
                ? chat.title
                : kind
                  ? STORAGE_KIND_INFO[kind].label
                  : bigOnly
                    ? 'Large files'
                    : 'All files'}
              {page ? (
                <span className="ml-2 text-label font-normal text-text-muted">
                  {page.total} · {formatBytes(page.totalBytes)}
                </span>
              ) : null}
            </h2>
            {filter ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => (setKind(null), setChat(null), setBigOnly(false))}
              >
                <X className="size-4" /> Clear filter
              </Button>
            ) : null}
            <select
              aria-label="Sort files"
              value={sort}
              onChange={(e) => setSort(e.target.value as StorageFileSort)}
              className="h-9 rounded-md border border-border bg-surface-sunken px-2 text-label text-text"
            >
              <option value="largest">Largest first</option>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>
          {chat && !chat.conversationId.includes(':') ? (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void download({ chatId: chat.conversationId, includeMedia: true })}
              >
                <Download className="size-4" /> Export chat (ZIP)
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void askDelete(
                    { conversationId: chat.conversationId },
                    `your files in ${chat.title}`,
                  )
                }
              >
                <Trash2 className="size-4" /> Clear my media here
              </Button>
              {onOpenChat ? (
                <Button size="sm" variant="ghost" onClick={() => onOpenChat(chat.conversationId)}>
                  Open chat
                </Button>
              ) : null}
            </div>
          ) : filter ? (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void download({ selection: filter })}
              >
                <Download className="size-4" /> Download these
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void askDelete(filter, 'these files')}
              >
                <Trash2 className="size-4" /> Delete these
              </Button>
            </div>
          ) : null}

          {!page ? (
            <StateView state="loading" title="Loading files" />
          ) : page.items.length ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="storage-files">
              {page.items.map((f) => (
                <FileTile
                  key={f.attachmentId}
                  f={f}
                  checked={selected.has(f.attachmentId)}
                  onToggle={() =>
                    setSelected((s) => {
                      const n = new Set(s);
                      if (n.has(f.attachmentId)) n.delete(f.attachmentId);
                      else n.add(f.attachmentId);
                      return n;
                    })
                  }
                />
              ))}
            </ul>
          ) : (
            <StateView
              state="empty"
              title="No files here"
              description="Nothing in this view uses your storage."
            />
          )}
        </section>
      </div>

      {sel.length ? (
        <div className="sticky bottom-4 z-10 mx-auto flex w-fit items-center gap-3 rounded-full border border-border bg-surface px-4 py-2 shadow-lg">
          <span className="text-label text-text">
            {sel.length} selected · {formatBytes(selBytes)}
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void download({ selection: { attachmentIds: sel } })}
          >
            <Download className="size-4" /> Download
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={busy}
            onClick={() =>
              void askDelete(
                { attachmentIds: sel },
                `${sel.length} selected file${sel.length === 1 ? '' : 's'}`,
              )
            }
          >
            <Trash2 className="size-4" /> Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Cancel
          </Button>
        </div>
      ) : null}

      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        {confirm ? (
          <DialogContent
            title={`Delete ${confirm.preview.files} file${confirm.preview.files === 1 ? '' : 's'}?`}
            description={`This frees ${formatBytes(confirm.preview.bytes)} from ${confirm.label}.`}
          >
            <div className="space-y-3 text-label font-normal text-text-muted">
              <p>
                Files you sent are removed for everyone in those chats; the messages stay and say
                the file was deleted. This can’t be undone, so download anything you want to keep
                first.
              </p>
              {confirm.preview.held ? (
                <p className="flex items-start gap-2 rounded-lg bg-surface-sunken p-3 text-text">
                  <Lock className="mt-0.5 size-4 shrink-0" />
                  {confirm.preview.held} file{confirm.preview.held === 1 ? ' is' : 's are'} kept by
                  your organization’s legal hold and will stay.
                </p>
              ) : null}
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                disabled={busy || !confirm.preview.files}
                onClick={() => void download({ selection: confirm.selection })}
              >
                <Download className="size-4" /> Download a copy first
              </Button>
              <Button
                variant="danger"
                disabled={busy || !confirm.preview.files}
                onClick={() => void doDelete()}
                data-testid="confirm-delete"
              >
                <Trash2 className="size-4" /> Delete {formatBytes(confirm.preview.bytes)}
              </Button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

function FileTile({
  f,
  checked,
  onToggle,
}: {
  f: StorageFile;
  checked: boolean;
  onToggle: () => void;
}) {
  const Icon = KIND_ICON[f.kind];
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={checked}
        className={cn(
          'group relative block w-full overflow-hidden rounded-xl border text-left transition-shadow',
          checked ? 'border-accent ring-2 ring-accent' : 'border-border hover:shadow-md',
        )}
      >
        <span
          className="flex aspect-[4/3] items-center justify-center bg-surface-sunken"
          style={f.thumbUrl ? undefined : { background: `${KIND_COLOR[f.kind]}1f` }}
        >
          {f.thumbUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={f.thumbUrl} alt="" className="size-full object-cover" loading="lazy" />
          ) : (
            <Icon className="size-9" style={{ color: KIND_COLOR[f.kind] }} />
          )}
        </span>
        <span
          className={cn(
            'absolute left-2 top-2 grid size-6 place-items-center rounded-full border-2 border-white shadow',
            checked
              ? 'bg-accent text-white'
              : 'bg-black/30 text-transparent group-hover:bg-black/50',
          )}
        >
          <Check className="size-3.5" />
        </span>
        {f.held ? (
          <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-meta text-white">
            <Lock className="size-3" /> Held
          </span>
        ) : null}
        <span className="absolute bottom-[3.25rem] right-2 rounded-full bg-black/60 px-2 py-0.5 text-meta font-semibold text-white">
          {formatBytes(f.sizeBytes)}
        </span>
        <span className="block p-2.5">
          <span className="block truncate text-label text-text">{f.fileName}</span>
          <span className="block truncate text-meta text-text-muted">
            {f.chatTitle} · {new Date(f.createdAt).toLocaleDateString()}
          </span>
        </span>
      </button>
    </li>
  );
}

/** Opens Manage storage from anywhere (Settings, the storage-full prompt). */
export function openManageStorage() {
  window.dispatchEvent(new CustomEvent(OPEN_MODULE_EVENT, { detail: 'storage' }));
}

/**
 * Shown when an upload is refused because storage is full: the server's message, and a way
 * straight to Manage storage.
 */
export function StorageFullDialog() {
  const [error, setError] = React.useState<{ message: string; details?: unknown } | null>(null);
  React.useEffect(() => {
    const on = (e: Event) => setError((e as CustomEvent<{ message: string }>).detail);
    window.addEventListener(STORAGE_FULL_EVENT, on);
    return () => window.removeEventListener(STORAGE_FULL_EVENT, on);
  }, []);
  const scope = (error?.details as { scope?: string } | undefined)?.scope;
  return (
    <Dialog open={!!error} onOpenChange={(o) => !o && setError(null)}>
      {error ? (
        <DialogContent
          title={scope === 'workspace' ? 'Workspace storage is full' : 'Your storage is full'}
          description={error.message}
        >
          <div className="flex items-center gap-3 rounded-xl bg-surface-sunken p-3">
            <span className="grid size-10 place-items-center rounded-lg bg-gradient-to-br from-rose-500 to-orange-400 text-white">
              <HardDrive className="size-5" />
            </span>
            <p className="text-label font-normal text-text-muted">
              See what takes the most space, download what you want to keep, then delete it to make
              room.
            </p>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setError(null)}>
              Not now
            </Button>
            <Button
              onClick={() => {
                setError(null);
                openManageStorage();
              }}
              data-testid="open-manage-storage"
            >
              Manage storage
            </Button>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/** Settings → Storage: your meter and the way into Manage storage. */
export function StorageSettingsCard({ onOpen }: { onOpen: () => void }) {
  const api = useStorageApi();
  const [d, setD] = React.useState<MyStorage | null>(null);
  const load = React.useCallback(() => {
    api
      .me()
      .then(setD)
      .catch(() => undefined);
  }, [api]);
  React.useEffect(load, [load]);
  useStorageChange(load);
  if (!d) return null;
  const p = pct(d.me.usedBytes, d.me.limitBytes);
  return (
    <section
      className="mb-4 rounded-xl border border-border bg-surface-raised p-4"
      data-testid="storage-card"
    >
      <div className="flex items-center gap-3">
        <HardDrive className="size-5 text-text-muted" />
        <div className="flex-1">
          <p className="text-label text-text">Storage</p>
          <p className="text-meta text-text-muted">
            {formatBytes(d.me.usedBytes)} of{' '}
            {d.me.limitBytes === null ? 'no personal limit' : formatBytes(d.me.limitBytes)} used
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={onOpen}>
          Manage storage
        </Button>
      </div>
      {d.me.limitBytes !== null ? (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-sunken">
          <span
            className={cn(
              'block h-full rounded-full',
              d.me.level === 'full'
                ? 'bg-danger'
                : d.me.level === 'near'
                  ? 'bg-warning'
                  : 'bg-accent',
            )}
            style={{ width: `${p}%` }}
          />
        </div>
      ) : null}
    </section>
  );
}
