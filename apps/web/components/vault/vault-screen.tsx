'use client';
import * as React from 'react';
import {
  ChevronRight,
  Clock,
  CloudOff,
  CopyCheck,
  Download,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  Library,
  List,
  Music,
  Package,
  Pencil,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  UploadCloud,
  Vault,
  X,
  Copy,
  type LucideIcon,
} from 'lucide-react';
import {
  type Conversation,
  type DeleteFilesResult,
  type FileKind,
  type VaultDeleteResult,
  type VaultFile,
  type VaultFolder,
  type VaultOverview,
  type VaultSort,
  type VaultView,
} from '@sampledge/contracts';
import { Badge, Button, Skeleton, StateView, cn, useToast, ZonePanel } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import type { DirectoryEntry } from '@/lib/engine';
import { downloadAll, downloadAttachment } from '@/lib/downloads';
import { deleteFiles } from '@/lib/files';
import { useFileSharing } from '@/lib/file-sharing';
import { formatBytes, formatBytesLong, rejectReason } from '@/lib/uploads';
import {
  useVault,
  useVaultApi,
  useVaultFiles,
  useVaultUploads,
  type VaultFilters,
} from '@/lib/vault';
import { FeatureHelp } from '../feature-help';
import { SectionIcon, useSectionStyle } from '../section/section-identity';
import { DeleteConfirm } from '../workspace/delete-confirm';
import { conversationTitle } from '../workspace/helpers';
import {
  FileCollection,
  FolderDialog,
  FolderTile,
  PlaceDialog,
  ShareDialog,
  childFolders,
  folderAndBelow,
  useFolderDrop,
  type FileActions,
  type MenuItem,
} from './vault-parts';
import { VaultPreview } from './vault-preview';
import { DuplicatesPane, StorageNotice, StoragePane, room, useMyStorage } from './vault-storage';

type Pane = 'home' | 'files' | 'storage' | 'duplicates';
const NO_FILTERS: VaultFilters = {
  view: 'all',
  folder: null,
  q: '',
  kind: null,
  from: null,
  in: null,
  tag: null,
  since: '',
  until: '',
  sort: 'newest',
};
const VIEWS: { id: VaultView; label: string; icon: LucideIcon }[] = [
  { id: 'all', label: 'All files', icon: Library },
  { id: 'mine', label: 'My uploads', icon: Upload },
  { id: 'received', label: 'Received', icon: Inbox },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'favourites', label: 'Starred', icon: Star },
  { id: 'recent', label: 'Recently opened', icon: Clock },
  { id: 'trash', label: 'Trash', icon: Trash2 },
];
const KINDS: { id: FileKind; label: string; icon: LucideIcon; tone: string }[] = [
  { id: 'documents', label: 'Documents', icon: FileText, tone: 'from-sky-600 to-cyan-400' },
  { id: 'images', label: 'Pictures', icon: ImageIcon, tone: 'from-emerald-600 to-teal-400' },
  { id: 'media', label: 'Audio & video', icon: Music, tone: 'from-violet-600 to-fuchsia-400' },
  { id: 'other', label: 'Other files', icon: Package, tone: 'from-amber-600 to-orange-400' },
];
const EMPTY: Record<VaultView, [string, string]> = {
  all: ['Your Vault is empty', 'Upload a file, or receive one in a chat, and it shows up here.'],
  mine: ['Nothing uploaded yet', 'Drop files anywhere on this page to keep them here.'],
  received: [
    'Nothing received yet',
    'Files people send you in chats are listed here by themselves.',
  ],
  sent: ['Nothing sent yet', 'Files you send in chats are listed here.'],
  favourites: ['No starred files', 'Tap the star on a file to find it here.'],
  recent: ['Nothing opened yet', 'Files you open in your Vault are listed here.'],
  trash: ['Trash is empty', 'Files you remove wait here until you delete them for good.'],
};
const LS_LAYOUT = 'sc.vault.layout';

type Erase =
  | { how: 'trash'; ids: string[] | undefined; check: VaultDeleteResult }
  | { how: 'chat'; check: DeleteFilesResult; bytes: number };

/**
 * Vault (docs/vault.md): the person's documents and every file sent or received in their chats,
 * with folders, stars, tags, Trash, storage and backups. Private to them. Nothing is ever
 * removed because storage is full.
 */
export function VaultScreen({
  conversations,
  me,
  directory,
  accounts,
  open,
  onOpened,
  onOpenMessage,
  onShare,
}: {
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  /** Both accounts signed in: each has its own Vault. */
  accounts: { here: 'work' | 'network'; onSwitch: () => void } | null;
  /** From a notification: a file, or the storage page. */
  open: { fileId?: string; pane?: 'storage' } | null;
  onOpened: () => void;
  onOpenMessage: (conversationId: string, messageId: string | null) => void;
  onShare: (conversationId: string, files: VaultFile[]) => void;
}) {
  const style = useSectionStyle('vault');
  const { toast } = useToast();
  const { getAccessToken } = useAuth();
  const { policy } = useFileSharing();
  const api = useVaultApi();
  const storage = useMyStorage();
  const overview = useVault<VaultOverview>('/v1/vault');
  const [pane, setPane] = React.useState<Pane>('home');
  const [filters, setFilters] = React.useState<VaultFilters>(NO_FILTERS);
  const [showFilters, setShowFilters] = React.useState(false);
  const files = useVaultFiles(filters);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [layout, setLayoutState] = React.useState<'grid' | 'list'>('grid');
  const [preview, setPreview] = React.useState<VaultFile | null>(null);
  const [folderEdit, setFolderEdit] = React.useState<{
    folder: VaultFolder | null;
    parentId: string | null;
  } | null>(null);
  const [placing, setPlacing] = React.useState<
    | { what: 'files'; files: VaultFile[]; how: 'move' | 'copy' }
    | { what: 'folder'; folder: VaultFolder; how: 'move' | 'copy' }
    | null
  >(null);
  const [sharing, setSharing] = React.useState<VaultFile[] | null>(null);
  const [erase, setErase] = React.useState<Erase | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [dropping, setDropping] = React.useState(false);
  const pick = React.useRef<HTMLInputElement>(null);
  const online = overview.online;
  const o = overview.data;
  const folders = React.useMemo(() => o?.folders ?? [], [o]);
  const folder = folders.find((f) => f.folderId === filters.folder) ?? null;

  React.useEffect(() => {
    try {
      if (localStorage.getItem(LS_LAYOUT) === 'list') setLayoutState('list');
    } catch {
      /* private mode */
    }
  }, []);
  const setLayout = (v: 'grid' | 'list') => {
    setLayoutState(v);
    try {
      localStorage.setItem(LS_LAYOUT, v);
    } catch {
      /* private mode */
    }
  };

  const fail = React.useCallback(
    (e: unknown) =>
      toast({
        title: 'Couldn’t do that',
        description: e instanceof Error ? e.message : undefined,
        tone: 'danger',
      }),
    [toast],
  );
  const { reload: reloadOverview } = overview;
  const { reload: reloadFiles } = files;
  const refresh = React.useCallback(
    () => void Promise.all([reloadOverview(), reloadFiles()]),
    [reloadOverview, reloadFiles],
  );
  const uploads = useVaultUploads((n) => {
    refresh();
    toast({ title: `${n} file${n === 1 ? '' : 's'} added to your Vault`, tone: 'success' });
  });

  // A notification opened a file or the storage page.
  React.useEffect(() => {
    if (!open) return;
    if (open.pane) setPane(open.pane);
    if (open.fileId) api.details(open.fileId).then(setPreview).catch(fail);
    onOpened();
  }, [open, api, fail, onOpened]);

  // A folder deleted on another device: back to all files.
  React.useEffect(() => {
    if (o && filters.folder && !folder) setFilters((f) => ({ ...f, folder: null }));
  }, [o, filters.folder, folder]);

  const go = (p: Pane, f: Partial<VaultFilters> = {}) => {
    setPane(p);
    setSelected(new Set());
    setFilters((cur) => ({ ...NO_FILTERS, sort: p === 'files' ? cur.sort : 'newest', ...f }));
  };
  const toggle = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** Runs a change, refreshes, and says so only once the server has done it. */
  const run = async (fn: () => Promise<unknown>, done?: string, undo?: () => void) => {
    try {
      await fn();
      setSelected(new Set());
      refresh();
      if (done)
        toast({
          title: done,
          tone: 'success',
          ...(undo ? { action: { label: 'Undo', onClick: undo } } : {}),
        });
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  };
  const ids = (list: VaultFile[]) => list.map((f) => f.attachmentId);
  const n = (count: number) => `${count} file${count === 1 ? '' : 's'}`;

  const actions: FileActions = {
    open: setPreview,
    favourite: (list, on) => {
      setPreview((p) => (p && ids(list).includes(p.attachmentId) ? { ...p, favourite: on } : p));
      void run(() => api.favourite(ids(list), on));
    },
    download: (list) =>
      list.length === 1
        ? void downloadAttachment(list[0]!, getAccessToken)
        : void downloadAll(ids(list), 'Vault files', getAccessToken).catch(fail),
    place: (list, how) => setPlacing({ what: 'files', files: list, how }),
    share: setSharing,
    trash: (list) => {
      setPreview(null);
      void run(
        () => api.trash(ids(list)),
        `${n(list.length)} moved to Trash`,
        () => void run(() => api.restore(ids(list)), 'Restored'),
      );
    },
    restore: (list) => {
      setPreview(null);
      void run(() => api.restore(ids(list)), `${n(list.length)} restored`);
    },
    erase: (list) => void askErase(ids(list)),
    openChat: (f) => {
      setPreview(null);
      onOpenMessage(f.conversationId, f.messageId);
    },
  };
  const askErase = async (list: string[] | undefined) => {
    try {
      setErase({ how: 'trash', ids: list, check: await api.remove(list, true) });
    } catch (e) {
      fail(e);
    }
  };
  /** Chat files you may delete for everyone (the same rule as deleting the message). */
  const askDeleteInChat = async (list: VaultFile[]) => {
    try {
      const check = await deleteFiles(ids(list), true, getAccessToken);
      if (!check.deleted.length)
        return toast({
          title: 'Nothing here can be deleted from chats',
          description: check.held.length
            ? 'These files are kept by a legal hold.'
            : 'You can delete files you sent, or any file in a chat you moderate.',
          tone: 'danger',
        });
      setErase({ how: 'chat', check, bytes: check.bytes });
    } catch (e) {
      fail(e);
    }
  };
  const doErase = async () => {
    if (!erase) return;
    setBusy(true);
    setPreview(null);
    await run(
      () =>
        erase.how === 'trash'
          ? api.remove(erase.ids, false)
          : deleteFiles(erase.check.deleted, false, getAccessToken),
      erase.how === 'trash' ? 'Deleted for good' : 'Deleted for everyone in the chat',
    );
    setBusy(false);
    setErase(null);
  };

  const addFiles = (list: File[]) => {
    if (!list.length) return;
    if (!online) return fail(new Error('Uploading needs a connection.'));
    const ok: File[] = [];
    const refused: string[] = [];
    for (const f of list) {
      const why = rejectReason(f, policy);
      if (why) refused.push(`${f.name}: ${why}`);
      else ok.push(f);
    }
    if (refused.length)
      toast({
        title: `${n(refused.length)} can’t be added`,
        description: refused.slice(0, 3).join(' '),
        tone: 'danger',
      });
    if (ok.length) uploads.add(ok, pane === 'files' ? filters.folder : null);
  };

  const dropInto = (folderId: string | null) => (list: string[]) =>
    void run(() => api.move(list, folderId), `${n(list.length)} moved`);
  const folderMenu = (f: VaultFolder): MenuItem[] =>
    online
      ? [
          {
            label: 'New folder inside',
            icon: FolderPlus,
            onSelect: () => setFolderEdit({ folder: null, parentId: f.folderId }),
          },
          {
            label: 'Rename or recolour',
            icon: Pencil,
            onSelect: () => setFolderEdit({ folder: f, parentId: f.parentId }),
          },
          {
            label: 'Move',
            icon: FolderInput,
            onSelect: () => setPlacing({ what: 'folder', folder: f, how: 'move' }),
          },
          {
            label: 'Copy',
            icon: Copy,
            onSelect: () => setPlacing({ what: 'folder', folder: f, how: 'copy' }),
          },
          {
            label: 'Move to Trash',
            icon: Trash2,
            danger: true,
            onSelect: () =>
              void run(
                () => api.trashFolder(f.folderId),
                `“${f.name}” moved to Trash`,
                () => void run(() => api.restoreFolder(f.folderId), 'Restored'),
              ),
          },
        ]
      : [];

  const crumbs: VaultFolder[] = [];
  for (let c = folder; c && !crumbs.includes(c);)
    (crumbs.unshift(c), (c = folders.find((f) => f.folderId === c!.parentId) ?? null));
  const searching = !!(
    filters.q ||
    filters.kind ||
    filters.from ||
    filters.in ||
    filters.tag ||
    filters.since ||
    filters.until
  );
  const trash = filters.view === 'trash';
  // Top-level folders show on "All files"; a folder shows its own.
  const shownFolders =
    pane !== 'files' || searching
      ? []
      : trash
        ? (o?.trashedFolders ?? [])
        : filters.view === 'all'
          ? childFolders(folders, filters.folder)
          : [];
  const pool = pane === 'files' ? (files.items ?? []) : [];
  const chosen = pool.filter((f) => selected.has(f.attachmentId));
  // Duplicates keep their own list, so there the ids are all we have.
  const chosenIds = pane === 'files' ? ids(chosen) : [...selected];

  const navBtn = (
    on: boolean,
    label: string,
    Icon: LucideIcon,
    onClick: () => void,
    count?: number,
  ) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      aria-current={on ? 'page' : undefined}
      className={cn(
        'flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-3 text-label transition-colors lg:w-full',
        on
          ? 'bg-[var(--sec-soft)] text-text'
          : 'text-text-muted hover:bg-surface-raised hover:text-text',
      )}
    >
      <Icon className={cn('size-4 shrink-0', on && 'text-[var(--sec-ink)]')} aria-hidden />
      <span className="flex-1 whitespace-nowrap text-start">{label}</span>
      {count ? <span className="text-meta tabular-nums text-text-muted">{count}</span> : null}
    </button>
  );
  const r = storage ? room(storage) : null;

  return (
    <main
      className="relative flex min-w-0 flex-1 flex-col bg-bg pb-16 md:pb-0"
      style={style}
      data-testid="vault-screen"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDropping(false);
        addFiles([...e.dataTransfer.files]);
      }}
    >
      <header className="sc-screen-header z-20 flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-surface/80 px-4 py-3 backdrop-blur-xl sm:px-6">
        <SectionIcon section="vault" icon={Vault} size={38} interactive />
        <div className="flex items-center gap-2">
          <h1 className="font-display text-h3 text-text">Vault</h1>
          <FeatureHelp id="files" />
        </div>
        {accounts ? (
          <div
            role="group"
            aria-label="Whose Vault"
            className="flex rounded-lg border border-border p-0.5"
          >
            {(['work', 'network'] as const).map((a) => (
              <button
                key={a}
                type="button"
                aria-pressed={accounts.here === a}
                onClick={() => accounts.here !== a && accounts.onSwitch()}
                className={cn(
                  'h-8 rounded-md px-3 text-label',
                  accounts.here === a
                    ? 'bg-[var(--sec-soft)] text-text'
                    : 'text-text-muted hover:text-text',
                )}
              >
                {a === 'work' ? 'Work' : 'Personal'}
              </button>
            ))}
          </div>
        ) : null}
        <label className="relative order-last w-full flex-1 basis-60 sm:order-none">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
            aria-hidden
          />
          <input
            value={filters.q}
            onChange={(e) => {
              const q = e.target.value;
              if (pane !== 'files') go('files', { q });
              else setFilters((f) => ({ ...f, q }));
            }}
            placeholder={folder ? `Search in ${folder.name}` : 'Search your Vault'}
            aria-label="Search your Vault"
            data-shortcut="app.findHere"
            className="h-10 w-full rounded-lg border border-border bg-surface-sunken pe-9 ps-9 text-label font-normal text-text outline-none placeholder:text-text-subtle focus:border-accent"
          />
          {filters.q ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setFilters((f) => ({ ...f, q: '' }))}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 text-text-subtle hover:text-text"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </label>
        {!online ? (
          <Badge tone="warning" className="gap-1">
            <CloudOff className="size-3.5" aria-hidden /> Offline
          </Badge>
        ) : null}
        <Button
          variant="secondary"
          disabled={!online}
          onClick={() =>
            setFolderEdit({ folder: null, parentId: pane === 'files' ? filters.folder : null })
          }
        >
          <FolderPlus className="size-4" />
          <span className="hidden sm:inline">New folder</span>
          <span className="sr-only sm:hidden">New folder</span>
        </Button>
        <Button disabled={!online} onClick={() => pick.current?.click()} data-testid="vault-upload">
          <Upload className="size-4" /> Upload
        </Button>
        <input
          ref={pick}
          type="file"
          multiple
          hidden
          data-testid="vault-file-input"
          onChange={(e) => {
            addFiles([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <ZonePanel
          as="nav"
          zone="list"
          aria-label="Vault"
          className="flex shrink-0 gap-1 scroll-fade-x overflow-x-auto border-b border-border bg-surface/50 p-2 lg:w-60 lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden lg:border-b-0 lg:border-e lg:p-3"
        >
          {navBtn(pane === 'home', 'Overview', LayoutDashboard, () => go('home'))}
          {VIEWS.map((v) =>
            navBtn(
              pane === 'files' && filters.view === v.id && !filters.folder,
              v.label,
              v.icon,
              () => go('files', { view: v.id }),
              o?.counts[v.id],
            ),
          )}
          {navBtn(pane === 'storage', 'Storage & backup', HardDrive, () => go('storage'))}
          {navBtn(pane === 'duplicates', 'Duplicates', CopyCheck, () => go('duplicates'))}
          {folders.length ? (
            <div className="hidden pt-3 lg:block">
              <p className="px-3 pb-1 text-meta font-medium text-text-muted">Folders</p>
              <FolderTree
                folders={folders}
                active={pane === 'files' ? filters.folder : null}
                onOpen={(id) => go('files', { folder: id })}
                onDropFiles={online ? dropInto : undefined}
              />
            </div>
          ) : null}
        </ZonePanel>

        <div className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 sm:px-6">
            {storage && pane !== 'home' ? (
              <StorageNotice storage={storage} onBackup={() => go('storage')} />
            ) : null}
            {pane === 'storage' ? (
              <StoragePane
                storage={storage}
                backup={o?.backup}
                api={api}
                onDuplicates={() => go('duplicates')}
                onChanged={refresh}
              />
            ) : pane === 'duplicates' ? (
              <DuplicatesPane
                actions={actions}
                online={online}
                canEdit={online}
                selected={selected}
                onToggle={toggle}
              />
            ) : overview.error && !o ? (
              <StateView
                state="error"
                title="Couldn’t open your Vault"
                description={overview.error}
                action={<Button onClick={refresh}>Try again</Button>}
              />
            ) : pane === 'home' ? (
              !o ? (
                <div className="space-y-4">
                  <Skeleton className="h-40 rounded-2xl" />
                  <Skeleton className="h-60 rounded-2xl" />
                </div>
              ) : (
                <>
                  <section
                    className="sc-hero-shift relative overflow-hidden rounded-2xl p-5 text-white shadow-md sm:p-6"
                    style={{
                      backgroundImage:
                        'linear-gradient(120deg, var(--sec-from), var(--sec-via) 70%, var(--sec-from))',
                    }}
                  >
                    <Vault
                      className="pointer-events-none absolute -end-6 -top-8 size-52 opacity-10"
                      aria-hidden
                    />
                    <div className="relative flex flex-wrap items-end gap-x-10 gap-y-5">
                      <div className="min-w-0 flex-1 basis-64">
                        <p className="font-display text-h2">
                          {o.counts.all
                            ? `${n(o.counts.all)} kept safe`
                            : 'A safe place for your files'}
                        </p>
                        <p className="mt-1 max-w-md text-label font-normal text-white/90">
                          Your documents and every file from your chats. Only you can see this page.
                        </p>
                      </div>
                      {r ? (
                        <button
                          type="button"
                          onClick={() => go('storage')}
                          className="w-full max-w-xs rounded-xl bg-black/25 p-3.5 text-start hover:bg-black/35"
                        >
                          <span className="flex justify-between gap-3 text-label">
                            <span>{formatBytesLong(r.used)} used</span>
                            <span>
                              {r.free === null ? 'No limit' : `${formatBytesLong(r.free)} free`}
                            </span>
                          </span>
                          {r.limit ? (
                            <span className="mt-2 block h-2 overflow-hidden rounded-full bg-white/25">
                              <span
                                className="block h-full rounded-full bg-[var(--sec-to)]"
                                style={{ width: `${Math.max(1, r.percent)}%` }}
                              />
                            </span>
                          ) : null}
                        </button>
                      ) : null}
                    </div>
                  </section>

                  {storage ? (
                    <StorageNotice storage={storage} onBackup={() => go('storage')} />
                  ) : null}
                  {o.backup.due ? (
                    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
                      <Download className="size-5 text-[var(--sec-ink)]" aria-hidden />
                      <p className="min-w-0 flex-1 basis-56 text-label font-normal text-text">
                        {o.backup.lastAt
                          ? 'It’s time to back up your Vault again.'
                          : 'You haven’t backed up your Vault yet.'}
                      </p>
                      <Button size="sm" variant="secondary" onClick={() => go('storage')}>
                        Back up
                      </Button>
                    </div>
                  ) : null}

                  <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {KINDS.map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => go('files', { kind: k.id })}
                        className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5 text-start transition-[transform,border-color] hover:-translate-y-0.5 hover:border-border-strong"
                      >
                        <span
                          className={cn(
                            'grid size-10 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white',
                            k.tone,
                          )}
                        >
                          <k.icon className="size-5" aria-hidden />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-label text-text">{k.label}</span>
                          <span className="block text-meta text-text-muted">
                            {n(o.byKind[k.id])}
                          </span>
                        </span>
                      </button>
                    ))}
                  </section>

                  {o.expiring.length ? (
                    <Block title="Ending soon">
                      <FileCollection
                        files={o.expiring}
                        layout="list"
                        selected={new Set()}
                        onToggle={(id) => {
                          go('files');
                          toggle(id);
                        }}
                        actions={actions}
                        online={online}
                        canEdit={false}
                      />
                    </Block>
                  ) : null}
                  {folders.length ? (
                    <Block title="Folders">
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {childFolders(folders, null).map((f) => (
                          <FolderTile
                            key={f.folderId}
                            folder={f}
                            folders={folders}
                            onOpen={() => go('files', { folder: f.folderId })}
                            onDropFiles={online ? dropInto(f.folderId) : undefined}
                            menu={folderMenu(f)}
                          />
                        ))}
                      </div>
                    </Block>
                  ) : null}
                  <Block
                    title="Latest"
                    action={
                      <Button size="sm" variant="ghost" onClick={() => go('files')}>
                        See all
                      </Button>
                    }
                  >
                    {o.counts.all === 0 ? (
                      <StateView state="empty" title={EMPTY.all[0]} description={EMPTY.all[1]} />
                    ) : files.items ? (
                      <FileCollection
                        files={files.items.slice(0, 8)}
                        layout={layout}
                        selected={selected}
                        onToggle={(id) => {
                          go('files');
                          toggle(id);
                        }}
                        actions={actions}
                        online={online}
                        canEdit={online}
                      />
                    ) : (
                      <Skeleton className="h-48 rounded-xl" />
                    )}
                  </Block>
                </>
              )
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <nav
                    aria-label="Where you are"
                    className="flex min-w-0 flex-1 basis-48 flex-wrap items-center gap-1 text-label"
                  >
                    <button
                      type="button"
                      onClick={() => go('files', { view: filters.view })}
                      className={cn(
                        'text-h3',
                        folder ? 'text-text-muted hover:text-text' : 'text-text',
                      )}
                    >
                      {VIEWS.find((v) => v.id === filters.view)!.label}
                    </button>
                    {crumbs.map((c) => (
                      <React.Fragment key={c.folderId}>
                        <ChevronRight className="size-4 text-text-subtle" aria-hidden />
                        <button
                          type="button"
                          onClick={() => go('files', { folder: c.folderId })}
                          className={cn(
                            'text-h3',
                            c === folder ? 'text-text' : 'text-text-muted hover:text-text',
                          )}
                        >
                          {c.name}
                        </button>
                      </React.Fragment>
                    ))}
                    {files.items ? (
                      <span className="ms-1.5 text-meta text-text-muted">{n(files.total)}</span>
                    ) : null}
                  </nav>
                  {trash && files.total + (o?.trashedFolders.length ?? 0) > 0 ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!online}
                      onClick={() => void askErase(undefined)}
                    >
                      <Trash2 className="size-4" /> Empty Trash
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant={showFilters || searching ? 'secondary' : 'ghost'}
                    aria-expanded={showFilters}
                    onClick={() => setShowFilters((v) => !v)}
                  >
                    <SlidersHorizontal className="size-4" /> Filters
                  </Button>
                  <select
                    aria-label="Sort by"
                    value={filters.sort}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, sort: e.target.value as VaultSort }))
                    }
                    className={selectClass}
                  >
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                    <option value="name">Name</option>
                    <option value="largest">Largest first</option>
                  </select>
                  <div
                    role="group"
                    aria-label="Layout"
                    className="flex rounded-lg border border-border p-0.5"
                  >
                    {(['grid', 'list'] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={layout === v}
                        aria-label={v === 'grid' ? 'Tiles' : 'List'}
                        onClick={() => setLayout(v)}
                        className={cn(
                          'grid size-7 place-items-center rounded-md',
                          layout === v ? 'bg-surface-raised text-text' : 'text-text-subtle',
                        )}
                      >
                        {v === 'grid' ? (
                          <LayoutGrid className="size-4" />
                        ) : (
                          <List className="size-4" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
                {showFilters ? (
                  <Filters
                    filters={filters}
                    set={(p) => setFilters((f) => ({ ...f, ...p }))}
                    conversations={conversations}
                    me={me}
                    directory={directory}
                    tags={o?.tags ?? []}
                    clear={searching ? () => go('files', { view: filters.view }) : undefined}
                  />
                ) : null}

                {shownFolders.length ? (
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {shownFolders.map((f) => (
                      <FolderTile
                        key={f.folderId}
                        folder={f}
                        folders={trash ? shownFolders : folders}
                        onOpen={() =>
                          trash
                            ? void run(() => api.restoreFolder(f.folderId), `“${f.name}” restored`)
                            : go('files', { folder: f.folderId })
                        }
                        onDropFiles={online && !trash ? dropInto(f.folderId) : undefined}
                        menu={
                          !trash
                            ? folderMenu(f)
                            : online
                              ? [
                                  {
                                    label: 'Restore',
                                    icon: RotateCcw,
                                    onSelect: () =>
                                      void run(
                                        () => api.restoreFolder(f.folderId),
                                        `“${f.name}” restored`,
                                      ),
                                  },
                                ]
                              : []
                        }
                      />
                    ))}
                  </div>
                ) : null}

                {files.error ? (
                  <StateView
                    state="error"
                    title="Couldn’t load files"
                    description={files.error}
                    action={<Button onClick={refresh}>Try again</Button>}
                  />
                ) : !files.items ? (
                  !files.online ? (
                    <StateView
                      state="offline"
                      title="Not saved on this device"
                      description="Open this list once while connected to see it offline."
                    />
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      {Array.from({ length: 8 }, (_, i) => (
                        <Skeleton key={i} className="h-48 rounded-xl" />
                      ))}
                    </div>
                  )
                ) : files.items.length ? (
                  <FileCollection
                    files={files.items}
                    layout={layout}
                    selected={selected}
                    onToggle={toggle}
                    actions={actions}
                    online={online}
                    canEdit={online}
                  />
                ) : shownFolders.length ? null : (
                  <StateView
                    state="empty"
                    title={
                      searching
                        ? 'No files match'
                        : folder
                          ? 'This folder is empty'
                          : EMPTY[filters.view][0]
                    }
                    description={
                      searching
                        ? 'Try another word, person, type or date.'
                        : folder
                          ? 'Drop files here, or move some in from All files.'
                          : EMPTY[filters.view][1]
                    }
                  />
                )}
                {files.hasMore ? (
                  <div className="flex justify-center">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={files.loadingMore}
                      onClick={files.loadMore}
                    >
                      Show more
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>

      {selected.size ? (
        <div
          role="toolbar"
          aria-label="Selected files"
          data-testid="vault-selection"
          className="absolute inset-x-3 bottom-20 z-30 mx-auto flex max-w-3xl flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface-raised px-3 py-2 shadow-lg md:bottom-4"
        >
          <span className="flex-1 whitespace-nowrap px-1 text-label text-text">
            {selected.size} selected
            {chosen.length
              ? ` · ${formatBytes(chosen.reduce((sum, f) => sum + f.sizeBytes, 0))}`
              : ''}
          </span>
          {trash && pane === 'files' ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => actions.restore(chosen)}>
                <RotateCcw className="size-4" /> Restore
              </Button>
              <Button size="sm" variant="danger" onClick={() => void askErase(chosenIds)}>
                <Trash2 className="size-4" /> Delete for good
              </Button>
            </>
          ) : (
            <>
              {pane === 'files' ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => actions.download(chosen)}>
                    <Download className="size-4" /> Download
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setSharing(chosen)}>
                    <Send className="size-4" /> Share
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => actions.place(chosen, 'move')}>
                    <FolderInput className="size-4" /> Move
                  </Button>
                  {chosen.some((f) => f.source !== 'vault' && f.canDelete) ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void askDeleteInChat(
                          chosen.filter((f) => f.source !== 'vault' && f.canDelete),
                        )
                      }
                    >
                      Delete from chats
                    </Button>
                  ) : null}
                </>
              ) : null}
              <Button
                size="sm"
                variant="danger"
                onClick={() =>
                  void run(
                    () => api.trash(chosenIds),
                    `${n(chosenIds.length)} moved to Trash`,
                    () => void run(() => api.restore(chosenIds), 'Restored'),
                  )
                }
              >
                <Trash2 className="size-4" /> Trash
              </Button>
            </>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Clear selection"
            onClick={() => setSelected(new Set())}
          >
            <X className="size-4" />
          </Button>
        </div>
      ) : null}

      {uploads.items.length ? (
        <section
          aria-label="Uploads"
          data-testid="vault-uploads"
          className="absolute bottom-20 end-4 z-30 max-h-72 w-[min(340px,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-border bg-surface p-2 shadow-xl md:bottom-4"
        >
          {uploads.items.map((u) => {
            const pct = Math.round((u.sent / Math.max(1, u.file.size)) * 100);
            return (
              <div key={u.id} className="flex items-center gap-2 px-2 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-label font-normal text-text">{u.file.name}</p>
                  <p
                    className={cn(
                      'text-meta',
                      u.phase === 'failed' ? 'text-danger' : 'text-text-muted',
                    )}
                  >
                    {u.phase === 'failed'
                      ? u.error
                      : u.phase === 'waiting'
                        ? 'Waiting'
                        : u.phase === 'offline'
                          ? 'Waiting for a connection'
                          : u.phase === 'finishing'
                            ? 'Checking the file'
                            : `${pct}% of ${formatBytesLong(u.file.size)}`}
                  </p>
                  {u.phase !== 'failed' ? (
                    <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-sunken">
                      <span
                        className="block h-full rounded-full bg-[var(--sec-ink)] transition-[width]"
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                  ) : null}
                </div>
                {u.phase === 'failed' ? (
                  <Button size="sm" variant="ghost" onClick={() => uploads.retry(u.id)}>
                    Try again
                  </Button>
                ) : null}
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Cancel ${u.file.name}`}
                  onClick={() => uploads.cancel(u.id)}
                >
                  <X className="size-4" />
                </Button>
              </div>
            );
          })}
        </section>
      ) : null}

      {dropping ? (
        <div className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[var(--sec-ink)] bg-surface/90">
          <UploadCloud className="size-10 text-[var(--sec-ink)]" aria-hidden />
          <p className="text-h3 text-text">
            Drop to add to {pane === 'files' && folder ? folder.name : 'your Vault'}
          </p>
        </div>
      ) : null}

      {preview ? (
        <VaultPreview
          file={preview}
          siblings={files.items ?? []}
          folders={folders}
          api={api}
          actions={actions}
          canEdit={online}
          onGo={setPreview}
          onClose={() => {
            setPreview(null);
            refresh();
          }}
          onError={fail}
        />
      ) : null}
      {folderEdit ? (
        <FolderDialog
          folder={folderEdit.folder}
          where={folders.find((f) => f.folderId === folderEdit.parentId)?.name ?? 'your Vault'}
          onClose={() => setFolderEdit(null)}
          onSave={async (name, color) => {
            if (folderEdit.folder)
              await api.updateFolder(folderEdit.folder.folderId, { name, color });
            else await api.createFolder({ name, color, parentId: folderEdit.parentId });
            refresh();
          }}
        />
      ) : null}
      {placing ? (
        <PlaceDialog
          title={`${placing.how === 'move' ? 'Move' : 'Copy'} ${
            placing.what === 'folder'
              ? `“${placing.folder.name}”`
              : placing.files.length === 1
                ? `“${placing.files[0]!.fileName}”`
                : n(placing.files.length)
          } to`}
          folders={folders}
          blocked={
            placing.what === 'folder' ? folderAndBelow(folders, placing.folder.folderId) : undefined
          }
          confirmLabel={placing.how === 'move' ? 'Move here' : 'Copy here'}
          onClose={() => setPlacing(null)}
          onPick={async (to) => {
            const p = placing;
            const ok = await run(
              () =>
                p.what === 'folder'
                  ? p.how === 'move'
                    ? api.updateFolder(p.folder.folderId, { parentId: to })
                    : api.copyFolder(p.folder.folderId, to)
                  : p.how === 'move'
                    ? api.move(ids(p.files), to)
                    : api.copy(ids(p.files), to),
              p.how === 'move' ? 'Moved' : 'Copied',
            );
            if (!ok) return;
            setPlacing(null);
            if (p.what === 'files' && p.how === 'move')
              setPreview((cur) => cur && { ...cur, folderId: to });
          }}
        />
      ) : null}
      {sharing ? (
        <ShareDialog
          files={sharing}
          conversations={conversations}
          me={me}
          directory={directory}
          onClose={() => setSharing(null)}
          onPick={(conversationId) => {
            const list = sharing;
            setSharing(null);
            setPreview(null);
            setSelected(new Set());
            onShare(conversationId, list);
          }}
        />
      ) : null}
      <DeleteConfirm
        open={!!erase}
        action="permanent"
        busy={busy}
        testId="vault-erase"
        count={erase?.how === 'trash' ? erase.check.files : (erase?.check.deleted.length ?? 0)}
        singular="file"
        title={erase?.how === 'trash' && !erase.ids ? 'Empty Trash?' : undefined}
        confirmLabel={erase?.how === 'chat' ? 'Delete for everyone' : 'Delete for good'}
        details={
          erase?.how === 'trash'
            ? [
                `This frees ${formatBytes(erase.check.bytes)}.`,
                erase.check.inChats
                  ? `${n(erase.check.inChats)} came from chats: they leave your Vault but stay in the chat.`
                  : null,
                erase.check.held
                  ? `${n(erase.check.held)} kept by your organization’s legal hold.`
                  : null,
              ].filter(Boolean)
            : erase
              ? [
                  `This frees ${formatBytes(erase.bytes)} and removes the file for everyone in the chat.`,
                  'The message stays and says the file was deleted.',
                ]
              : []
        }
        onCancel={() => setErase(null)}
        onConfirm={() => void doErase()}
      />
    </main>
  );
}

const selectClass =
  'h-9 max-w-52 rounded-lg border border-border bg-surface px-2 text-label font-normal text-text';

function Block({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-h3 text-text">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function FolderTree({
  folders,
  active,
  onOpen,
  onDropFiles,
}: {
  folders: VaultFolder[];
  active: string | null;
  onOpen: (id: string) => void;
  onDropFiles?: (id: string) => (ids: string[]) => void;
}) {
  const [open, setOpen] = React.useState<Set<string>>(new Set());
  const branch = (parentId: string | null, depth: number): React.ReactNode =>
    childFolders(folders, parentId).map((f) => (
      <React.Fragment key={f.folderId}>
        <TreeRow
          f={f}
          depth={depth}
          active={active === f.folderId}
          expandable={folders.some((x) => x.parentId === f.folderId)}
          expanded={open.has(f.folderId)}
          onExpand={() =>
            setOpen((cur) => {
              const next = new Set(cur);
              if (!next.delete(f.folderId)) next.add(f.folderId);
              return next;
            })
          }
          onOpen={() => onOpen(f.folderId)}
          onDropFiles={onDropFiles?.(f.folderId)}
        />
        {open.has(f.folderId) ? branch(f.folderId, depth + 1) : null}
      </React.Fragment>
    ));
  return <>{branch(null, 0)}</>;
}

function TreeRow({
  f,
  depth,
  active,
  expandable,
  expanded,
  onExpand,
  onOpen,
  onDropFiles,
}: {
  f: VaultFolder;
  depth: number;
  active: boolean;
  expandable: boolean;
  expanded: boolean;
  onExpand: () => void;
  onOpen: () => void;
  onDropFiles?: (ids: string[]) => void;
}) {
  const [over, props] = useFolderDrop(onDropFiles);
  return (
    <div
      {...props}
      style={{ paddingInlineStart: depth * 14 }}
      className={cn(
        'flex items-center rounded-lg',
        over
          ? 'bg-accent-soft ring-1 ring-accent'
          : active
            ? 'bg-[var(--sec-soft)]'
            : 'hover:bg-surface-raised',
      )}
    >
      {expandable ? (
        <button
          type="button"
          aria-label={expanded ? `Close ${f.name}` : `Expand ${f.name}`}
          aria-expanded={expanded}
          onClick={onExpand}
          className="grid size-6 shrink-0 place-items-center text-text-subtle hover:text-text"
        >
          <ChevronRight className={cn('size-3.5 transition-transform', expanded && 'rotate-90')} />
        </button>
      ) : (
        <span className="w-6 shrink-0" />
      )}
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? 'page' : undefined}
        className="flex h-8 min-w-0 flex-1 items-center gap-2 pe-3 text-start text-label text-text"
      >
        <Folder className="size-4 shrink-0" style={{ color: f.color, fill: f.color }} aria-hidden />
        <span className="flex-1 truncate">{f.name}</span>
        {f.files ? <span className="text-meta text-text-muted">{f.files}</span> : null}
      </button>
    </div>
  );
}

function Filters({
  filters,
  set,
  conversations,
  me,
  directory,
  tags,
  clear,
}: {
  filters: VaultFilters;
  set: (p: Partial<VaultFilters>) => void;
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  tags: string[];
  clear?: () => void;
}) {
  const people = [...directory.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  const field = (label: string, control: React.ReactNode) => (
    <label className="flex flex-col gap-1 text-meta text-text-muted">
      {label}
      {control}
    </label>
  );
  return (
    <div
      className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-3"
      data-testid="vault-filters"
    >
      {field(
        'Type',
        <select
          value={filters.kind ?? ''}
          onChange={(e) => set({ kind: (e.target.value || null) as FileKind | null })}
          className={selectClass}
        >
          <option value="">Any</option>
          {KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>,
      )}
      {field(
        'Sent by',
        <select
          value={filters.from ?? ''}
          onChange={(e) => set({ from: e.target.value || null })}
          className={selectClass}
        >
          <option value="">Anyone</option>
          {people.map((p) => (
            <option key={p.userId} value={p.userId}>
              {p.userId === me ? `${p.displayName} (you)` : p.displayName}
            </option>
          ))}
        </select>,
      )}
      {field(
        'Chat',
        <select
          value={filters.in ?? ''}
          onChange={(e) => set({ in: e.target.value || null })}
          className={selectClass}
        >
          <option value="">Any</option>
          {conversations.map((c) => (
            <option key={c.conversationId} value={c.conversationId}>
              {conversationTitle(c, me, directory)}
            </option>
          ))}
        </select>,
      )}
      {tags.length
        ? field(
            'Tag',
            <select
              value={filters.tag ?? ''}
              onChange={(e) => set({ tag: e.target.value || null })}
              className={selectClass}
            >
              <option value="">Any</option>
              {tags.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>,
          )
        : null}
      {field(
        'From date',
        <input
          type="date"
          value={filters.since}
          max={filters.until || undefined}
          onChange={(e) => set({ since: e.target.value })}
          className={selectClass}
        />,
      )}
      {field(
        'To date',
        <input
          type="date"
          value={filters.until}
          min={filters.since || undefined}
          onChange={(e) => set({ until: e.target.value })}
          className={selectClass}
        />,
      )}
      {clear ? (
        <Button size="sm" variant="ghost" onClick={clear}>
          Clear filters
        </Button>
      ) : null}
    </div>
  );
}
