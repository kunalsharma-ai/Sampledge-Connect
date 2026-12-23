'use client';
import * as React from 'react';
import {
  Check,
  Download,
  Folder,
  FolderInput,
  Hash,
  Info,
  MessageSquare,
  MoreHorizontal,
  RotateCcw,
  Search,
  Send,
  Copy,
  Star,
  Trash2,
  Users,
  type LucideIcon,
} from 'lucide-react';
import {
  VAULT_COLORS,
  VAULT_MAX_DEPTH,
  vaultExpiryState,
  vaultPath,
  type Conversation,
  type VaultFile,
  type VaultFolder,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, Field, Input, cn } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { toApiUrl } from '@/lib/config';
import { formatBytes } from '@/lib/uploads';
import { PersonalSpaceIcon } from '../workspace/chat-spaces';
import { fileStyle } from '../workspace/draft-tray';
import { avatarOf, conversationTitle, formatDay, nameOf } from '../workspace/helpers';

/** Vault files dragged inside the section, onto a folder. */
export const VAULT_DRAG = 'application/x-sampconnect-vault';

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

/** "From Priya · #design", "Sent to Priya" or "Uploaded by you". */
export function sourceLine(f: VaultFile): string {
  if (f.source === 'vault') return 'Uploaded by you';
  if (f.source === 'sent') return `Sent in ${f.chatTitle ?? 'a chat'}`;
  return f.chatTitle && f.chatTitle !== f.senderName
    ? `${f.senderName} · ${f.chatTitle}`
    : `From ${f.senderName}`;
}

export interface FileActions {
  open(f: VaultFile): void;
  favourite(files: VaultFile[], on: boolean): void;
  download(files: VaultFile[]): void;
  place(files: VaultFile[], how: 'move' | 'copy'): void;
  share(files: VaultFile[]): void;
  trash(files: VaultFile[]): void;
  restore(files: VaultFile[]): void;
  erase(files: VaultFile[]): void;
  openChat(f: VaultFile): void;
}

export function useClickAway(on: boolean, close: () => void) {
  const ref = React.useRef<HTMLDivElement>(null);
  const fn = React.useRef(close);
  fn.current = close;
  React.useEffect(() => {
    if (!on) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) fn.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fn.current();
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [on]);
  return ref;
}

export interface MenuItem {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
}
export function MoreMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = React.useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  // Opens upwards near the bottom of the window so nothing is cut off.
  const [up, setUp] = React.useState(false);
  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setUp(window.innerHeight - r.bottom < items.length * 38 + 24);
          setOpen((o) => !o);
        }}
        className="flex size-8 items-center justify-center rounded-md text-text-subtle hover:bg-surface-raised hover:text-text"
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open ? (
        <div
          role="menu"
          aria-label={label}
          className={cn(
            'absolute end-0 z-40 w-52 rounded-xl border border-border bg-surface p-1.5 shadow-xl',
            up ? 'bottom-full mb-1' : 'top-full mt-1',
          )}
        >
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                it.onSelect();
              }}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-label hover:bg-surface-raised focus-visible:bg-surface-raised focus-visible:outline-none',
                it.danger ? 'text-danger' : 'text-text',
              )}
            >
              <it.icon className="size-4 shrink-0" aria-hidden />
              {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function fileMenu(f: VaultFile, a: FileActions, online: boolean): MenuItem[] {
  const out: MenuItem[] = [
    { label: 'Preview and details', icon: Info, onSelect: () => a.open(f) },
    { label: 'Download', icon: Download, onSelect: () => a.download([f]) },
  ];
  if (!online) return out.slice(0, 1);
  if (f.trashedAt)
    return [
      ...out,
      { label: 'Restore', icon: RotateCcw, onSelect: () => a.restore([f]) },
      { label: 'Delete for good', icon: Trash2, danger: true, onSelect: () => a.erase([f]) },
    ];
  out.push(
    { label: 'Share in a chat', icon: Send, onSelect: () => a.share([f]) },
    { label: 'Move to folder', icon: FolderInput, onSelect: () => a.place([f], 'move') },
    { label: 'Make a copy', icon: Copy, onSelect: () => a.place([f], 'copy') },
  );
  if (f.source !== 'vault')
    out.push({ label: 'Show in chat', icon: MessageSquare, onSelect: () => a.openChat(f) });
  out.push({ label: 'Move to Trash', icon: Trash2, danger: true, onSelect: () => a.trash([f]) });
  return out;
}

export function FileThumb({ f, className }: { f: VaultFile; className?: string }) {
  const [broken, setBroken] = React.useState(false);
  const { icon: Icon, tone } = fileStyle(f.fileName, f.mimeType);
  if (f.thumbUrl && !broken)
    return (
      <span className={cn('block overflow-hidden bg-surface-sunken', className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={toApiUrl(f.thumbUrl)}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setBroken(true)}
          className="size-full object-cover"
        />
      </span>
    );
  return (
    <span className={cn('grid place-items-center', tone, className)}>
      <Icon className="size-[42%] max-h-9 max-w-9" aria-hidden />
    </span>
  );
}

export function ExpiryBadge({ day }: { day: string | null }) {
  const s = vaultExpiryState(day, today());
  if (s === 'none' || s === 'ok') return null;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 rounded-full px-2 py-0.5 text-meta font-medium',
        s === 'expired' ? 'bg-danger/15 text-danger' : 'bg-warning/15 text-warning',
      )}
    >
      {s === 'expired' ? 'Expired' : `Ends ${dayLabel(day!)}`}
    </span>
  );
}

export function StarButton({ f, onToggle }: { f: VaultFile; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-label={f.favourite ? `Unstar ${f.fileName}` : `Star ${f.fileName}`}
      aria-pressed={f.favourite}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        'flex size-8 items-center justify-center rounded-md hover:bg-surface-raised',
        f.favourite ? 'text-warning' : 'text-text-subtle hover:text-text',
      )}
    >
      <Star className={cn('size-4', f.favourite && 'fill-current')} />
    </button>
  );
}

export function FileCollection({
  files,
  layout,
  selected,
  onToggle,
  actions,
  online,
  canEdit,
}: {
  files: VaultFile[];
  layout: 'grid' | 'list';
  selected: Set<string>;
  onToggle: (id: string) => void;
  actions: FileActions;
  online: boolean;
  canEdit: boolean;
}) {
  const drag = (f: VaultFile) => ({
    draggable: canEdit && !f.trashedAt,
    onDragStart: (e: React.DragEvent) => {
      const ids = selected.has(f.attachmentId) ? [...selected] : [f.attachmentId];
      e.dataTransfer.setData(VAULT_DRAG, JSON.stringify(ids));
      e.dataTransfer.effectAllowed = 'move';
    },
  });
  const box = (f: VaultFile) => (
    <input
      type="checkbox"
      checked={selected.has(f.attachmentId)}
      onChange={() => onToggle(f.attachmentId)}
      onClick={(e) => e.stopPropagation()}
      aria-label={`Select ${f.fileName}`}
      className="size-4 cursor-pointer accent-[var(--sec-ink)]"
    />
  );
  if (layout === 'grid')
    return (
      <ul
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
        data-testid="vault-grid"
      >
        {files.map((f) => {
          const on = selected.has(f.attachmentId);
          return (
            <li
              key={f.attachmentId}
              data-testid="vault-file"
              {...drag(f)}
              className={cn(
                'group relative rounded-xl border bg-surface has-[[role=menu]]:z-20 transition-[border-color,transform,box-shadow] duration-[var(--sc-duration-fast)] hover:-translate-y-0.5 hover:shadow-md',
                on
                  ? 'border-accent ring-2 ring-accent'
                  : 'border-border hover:border-border-strong',
              )}
            >
              <span
                className={cn(
                  'absolute start-2 top-2 z-10 grid size-7 place-items-center rounded-md bg-surface/90 shadow-sm transition-opacity',
                  !on &&
                    !selected.size &&
                    'opacity-0 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100',
                )}
              >
                {box(f)}
              </span>
              <button
                type="button"
                onClick={() => actions.open(f)}
                aria-label={`Open ${f.fileName}`}
                className="block w-full rounded-t-xl text-start"
              >
                <FileThumb f={f} className="h-32 w-full rounded-t-xl" />
                <span className="block px-3 pt-2.5">
                  <span className="block truncate text-label text-text" title={f.fileName}>
                    {f.fileName}
                  </span>
                  <span className="block truncate text-meta text-text-muted">{sourceLine(f)}</span>
                </span>
              </button>
              <div className="flex items-center gap-0.5 pb-2 pe-1.5 ps-3">
                <span className="min-w-0 flex-1 truncate text-meta text-text-muted">
                  {formatBytes(f.sizeBytes)} · {formatDay(f.createdAt)}
                </span>
                {!f.trashedAt ? (
                  <StarButton f={f} onToggle={() => actions.favourite([f], !f.favourite)} />
                ) : null}
                <MoreMenu label={`More for ${f.fileName}`} items={fileMenu(f, actions, online)} />
              </div>
              {f.expiresOn ? (
                <span className="absolute end-2 top-2 flex rounded-full bg-surface">
                  <ExpiryBadge day={f.expiresOn} />
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    );
  return (
    <ul
      className="divide-y divide-border rounded-xl border border-border bg-surface"
      data-testid="vault-list"
    >
      {files.map((f) => (
        <li
          key={f.attachmentId}
          data-testid="vault-file"
          {...drag(f)}
          className={cn(
            'flex items-center gap-3 px-3 py-2 first:rounded-t-xl last:rounded-b-xl hover:bg-surface-raised/60',
            selected.has(f.attachmentId) && 'bg-accent-soft',
          )}
        >
          {box(f)}
          <button
            type="button"
            onClick={() => actions.open(f)}
            aria-label={`Open ${f.fileName}`}
            className="flex min-w-0 flex-1 items-center gap-3 text-start"
          >
            <FileThumb f={f} className="size-10 shrink-0 rounded-lg" />
            <span className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-3">
              <span className="w-full min-w-0 sm:w-auto sm:flex-1">
                <span className="block truncate text-label text-text">{f.fileName}</span>
                <span className="block truncate text-meta text-text-muted">{sourceLine(f)}</span>
              </span>
              <ExpiryBadge day={f.expiresOn} />
            </span>
            <span className="hidden w-20 shrink-0 text-end text-meta tabular-nums text-text-muted sm:block">
              {formatBytes(f.sizeBytes)}
            </span>
            <span className="hidden w-24 shrink-0 text-end text-meta text-text-muted md:block">
              {formatDay(f.createdAt)}
            </span>
          </button>
          {!f.trashedAt ? (
            <StarButton f={f} onToggle={() => actions.favourite([f], !f.favourite)} />
          ) : null}
          <MoreMenu label={`More for ${f.fileName}`} items={fileMenu(f, actions, online)} />
        </li>
      ))}
    </ul>
  );
}

/** Folders under `parentId`, by name. */
export const childFolders = (folders: VaultFolder[], parentId: string | null) =>
  folders
    .filter((f) => f.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

/** A folder and everything below it: places a folder can't be moved into. */
export function folderAndBelow(folders: VaultFolder[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const f of folders)
      if (f.parentId && out.has(f.parentId) && !out.has(f.folderId)) {
        out.add(f.folderId);
        grew = true;
      }
  }
  return out;
}

/** New folder, or rename and recolour one. */
export function FolderDialog({
  folder,
  where,
  onClose,
  onSave,
}: {
  folder: VaultFolder | null;
  where: string;
  onClose: () => void;
  onSave: (name: string, color: (typeof VAULT_COLORS)[number]) => Promise<void>;
}) {
  const [name, setName] = React.useState(folder?.name ?? '');
  const [color, setColor] = React.useState<(typeof VAULT_COLORS)[number]>(
    (VAULT_COLORS as readonly string[]).includes(folder?.color ?? '')
      ? (folder!.color as (typeof VAULT_COLORS)[number])
      : VAULT_COLORS[0],
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title={folder ? 'Edit folder' : 'New folder'}
        description={folder ? undefined : `In ${where}`}
        className="w-[min(420px,calc(100vw-2rem))]"
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || busy) return;
            setBusy(true);
            setError(undefined);
            onSave(name.trim(), color)
              .then(onClose)
              .catch((err: Error) => setError(err.message))
              .finally(() => setBusy(false));
          }}
        >
          <Field label="Name" htmlFor="vault-folder-name" error={error}>
            <Input
              id="vault-folder-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              autoFocus
            />
          </Field>
          <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-2">
            {VAULT_COLORS.map((c, i) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={`Colour ${i + 1}`}
                onClick={() => setColor(c)}
                className={cn(
                  'grid size-8 place-items-center rounded-full text-white ring-offset-2 ring-offset-surface',
                  color === c && 'ring-2 ring-accent',
                )}
                style={{ background: c }}
              >
                {color === c ? <Check className="size-4" /> : null}
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!name.trim()}>
              {folder ? 'Save' : 'Create folder'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Choose a folder to move or copy into. */
export function PlaceDialog({
  title,
  folders,
  blocked,
  confirmLabel,
  onClose,
  onPick,
}: {
  title: string;
  folders: VaultFolder[];
  blocked?: Set<string>;
  confirmLabel: string;
  onClose: () => void;
  onPick: (folderId: string | null) => Promise<void>;
}) {
  const [to, setTo] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const rows: { f: VaultFolder; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    if (depth > VAULT_MAX_DEPTH) return;
    for (const f of childFolders(folders, parent)) {
      if (blocked?.has(f.folderId)) continue;
      rows.push({ f, depth });
      walk(f.folderId, depth + 1);
    }
  };
  walk(null, 1);
  const row = (id: string | null, label: string, depth: number, color?: string) => (
    <button
      key={id ?? 'top'}
      type="button"
      role="radio"
      aria-checked={to === id}
      onClick={() => setTo(id)}
      style={{ paddingInlineStart: 12 + depth * 18 }}
      className={cn(
        'flex w-full items-center gap-2.5 py-2.5 pe-3 text-start text-label text-text hover:bg-surface-raised',
        to === id && 'bg-accent-soft',
      )}
    >
      <Folder
        className="size-4 shrink-0"
        style={color ? { color, fill: color } : undefined}
        aria-hidden
      />
      <span className="flex-1 truncate">{label}</span>
      {to === id ? <Check className="size-4 text-accent" /> : null}
    </button>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent title={title} className="w-[min(460px,calc(100vw-2rem))]">
        <div
          role="radiogroup"
          aria-label="Folder"
          className="max-h-[50vh] overflow-y-auto rounded-lg border border-border"
        >
          {row(null, 'Vault (no folder)', 0)}
          {rows.map(({ f, depth }) => row(f.folderId, f.name, depth, f.color))}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            loading={busy}
            data-testid="vault-place-ok"
            onClick={() => {
              setBusy(true);
              void onPick(to).finally(() => setBusy(false));
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Choose the chat; the files wait in its message box, so nothing is sent until you press Send. */
export function ShareDialog({
  files,
  conversations,
  me,
  directory,
  onClose,
  onPick,
}: {
  files: VaultFile[];
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onClose: () => void;
  onPick: (conversationId: string) => void;
}) {
  const [q, setQ] = React.useState('');
  const rows = conversations
    .filter(
      (c) =>
        c.myRole !== null &&
        !c.archivedAt &&
        !c.myReadOnly &&
        (c.postingPolicy !== 'moderators' || c.myRole === 'owner' || c.myRole === 'moderator'),
    )
    .map((c) => ({ c, title: conversationTitle(c, me, directory) }))
    .filter(({ title }) => title.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (b.c.lastMessageAt ?? '').localeCompare(a.c.lastMessageAt ?? ''));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={files.length === 1 ? `Share “${files[0]!.fileName}”` : `Share ${files.length} files`}
        description="Choose a chat. The file waits in its message box until you press Send."
      >
        <div className="relative mb-3">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
            aria-hidden
          />
          <Input
            aria-label="Find a chat"
            placeholder="Find a chat"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="ps-9"
            autoFocus
          />
        </div>
        <ul className="max-h-[50vh] overflow-y-auto rounded-lg border border-border">
          {rows.length ? (
            rows.map(({ c, title }) => {
              const other = c.kind === 'dm' ? c.memberIds.find((id) => id !== me) : undefined;
              return (
                <li key={c.conversationId}>
                  <button
                    type="button"
                    onClick={() => onPick(c.conversationId)}
                    className="flex w-full items-center gap-3 px-3 py-2 text-start text-label text-text hover:bg-surface-raised"
                  >
                    {c.kind === 'personal' ? (
                      <PersonalSpaceIcon me={me} directory={directory} />
                    ) : other ? (
                      <Avatar
                        name={nameOf(other, directory)}
                        src={avatarOf(other, directory)}
                        size="sm"
                      />
                    ) : (
                      <span className="flex size-8 items-center justify-center rounded-full bg-surface-raised text-text-muted">
                        {c.kind === 'group' ? (
                          <Users className="size-4" />
                        ) : (
                          <Hash className="size-4" />
                        )}
                      </span>
                    )}
                    <span className="truncate">{title}</span>
                  </button>
                </li>
              );
            })
          ) : (
            <li className="px-3 py-6 text-center text-meta text-text-muted">No chats match</li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** One folder as a tile. Drop files on it to file them. */
export function FolderTile({
  folder,
  folders,
  onOpen,
  onDropFiles,
  menu,
}: {
  folder: VaultFolder;
  folders: VaultFolder[];
  onOpen: () => void;
  onDropFiles?: (ids: string[]) => void;
  menu: MenuItem[];
}) {
  const [over, props] = useFolderDrop(onDropFiles);
  const subs = folders.filter((f) => f.parentId === folder.folderId).length;
  return (
    <div
      {...props}
      data-testid="vault-folder"
      title={vaultPath(folder.folderId, folders).join(' / ')}
      className={cn(
        'relative flex items-center gap-1 rounded-xl border bg-surface pe-1.5 has-[[role=menu]]:z-20 transition-colors hover:border-border-strong',
        over ? 'border-accent bg-accent-soft' : 'border-border',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 p-3 text-start"
      >
        <span
          className="grid size-10 shrink-0 place-items-center rounded-lg"
          style={{ background: `${folder.color}22` }}
        >
          <Folder
            className="size-5"
            style={{ color: folder.color, fill: folder.color }}
            aria-hidden
          />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-label text-text">{folder.name}</span>
          <span className="block text-meta text-text-muted">
            {folder.files} file{folder.files === 1 ? '' : 's'}
            {subs ? ` · ${subs} folder${subs === 1 ? '' : 's'}` : ''}
          </span>
        </span>
      </button>
      {menu.length ? <MoreMenu label={`More for folder ${folder.name}`} items={menu} /> : null}
    </div>
  );
}

export function useFolderDrop(onDropFiles?: (ids: string[]) => void) {
  const [over, setOver] = React.useState(false);
  const has = (e: React.DragEvent) => e.dataTransfer.types.includes(VAULT_DRAG);
  const props = onDropFiles
    ? {
        onDragOver: (e: React.DragEvent) => {
          if (!has(e)) return;
          e.preventDefault();
          setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop: (e: React.DragEvent) => {
          setOver(false);
          if (!has(e)) return;
          e.preventDefault();
          e.stopPropagation();
          onDropFiles(JSON.parse(e.dataTransfer.getData(VAULT_DRAG)) as string[]);
        },
      }
    : {};
  return [over, props] as const;
}
