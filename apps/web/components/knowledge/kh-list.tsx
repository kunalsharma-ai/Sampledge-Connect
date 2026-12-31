'use client';
import * as React from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowDownWideNarrow,
  CloudAlert,
  Copy,
  FileText,
  FolderInput,
  LayoutGrid,
  Library,
  List,
  LogOut,
  Paperclip,
  Pin,
  RotateCcw,
  Search,
  Share2,
  Star,
  StickyNote,
  Trash2,
  UsersRound,
} from 'lucide-react';
import {
  KH_ROLE_LABEL,
  type KhItemSummary,
  type KhListView,
  type KhPolicy,
} from '@sampledge/contracts';
import { Button, Input, cn, useToast, LogoLoader } from '@sampledge/ui';
import { useFeatureShown } from '@/lib/features';
import { relativeTime, useKh, useKhApi, useKhCache, useKhUnsent } from '@/lib/knowledge';
import { ConfirmDialog } from '../games/confirm-dialog';
import { MoveDialog } from './kh-dialogs';
import { EmptyState, ItemMenu } from './kh-notebooks';
import type { KhMenuItem } from './kh-pop';
import { ShareDialog } from './kh-share';

export type OpenItem = Pick<KhItemSummary, 'itemId' | 'kind' | 'notebookId' | 'sectionId'>;

const KIND = { notebook: 'Notebook', section: 'Section', page: 'Page', note: 'Note' } as const;
export const isMine = (it: KhItemSummary) => (it.role ?? 'owner') === 'owner';

export function KindIcon({ it }: { it: Pick<KhItemSummary, 'kind' | 'icon' | 'color'> }) {
  if (it.kind === 'notebook')
    return (
      <span
        className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-raised text-[18px]"
        aria-hidden
      >
        {it.icon ?? '📓'}
      </span>
    );
  const Icon = it.kind === 'note' ? StickyNote : it.kind === 'section' ? Library : FileText;
  return (
    <span
      className="grid size-8 shrink-0 place-items-center rounded-lg text-white"
      style={{ background: it.color ?? 'var(--sec-from, var(--sc-color-accent))' }}
      aria-hidden
    >
      <Icon className="size-4" />
    </span>
  );
}

/** Who changed it last, and whether that was a moment ago. */
export function Activity({ it }: { it: KhItemSummary }) {
  const now = Date.now() - new Date(it.updatedAt).getTime() < 2 * 60_000;
  const someone = it.updatedByName && (it.shared || !isMine(it));
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      {someone && now ? (
        <span
          className="kh-live size-1.5 shrink-0 rounded-full bg-success"
          title="Being worked on now"
        />
      ) : null}
      <span className="truncate">
        {someone ? `${it.updatedByName} · ` : ''}
        {relativeTime(it.updatedAt)}
      </span>
    </span>
  );
}

/** One line in a list or panel. */
export function ItemRow({
  it,
  onOpen,
  extra,
}: {
  it: KhItemSummary;
  onOpen?: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-raised">
      <button
        type="button"
        onClick={onOpen}
        disabled={!onOpen}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
      >
        <KindIcon it={it} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-label font-semibold text-text">
              {it.title || 'Untitled'}
            </span>
            {it.shared || !isMine(it) ? (
              <UsersRound className="size-3 shrink-0 text-accent" aria-label="Shared" />
            ) : null}
          </span>
          <span className="block truncate text-[11px] text-text-muted">
            {!isMine(it) ? `${it.ownerName} · ` : ''}
            {it.excerpt || KIND[it.kind]}
          </span>
        </span>
        <span className="hidden max-w-[40%] shrink-0 text-[11px] text-text-subtle sm:flex">
          <Activity it={it} />
        </span>
      </button>
      {extra}
    </div>
  );
}

function Card({
  it,
  onOpen,
  menu,
  unsaved,
}: {
  it: KhItemSummary;
  onOpen: () => void;
  menu: KhMenuItem[];
  unsaved: boolean;
}) {
  return (
    <div
      className="kh-lift relative flex h-44 w-full flex-col overflow-hidden rounded-2xl border border-border bg-surface"
      style={
        it.color
          ? {
              background: `linear-gradient(160deg, color-mix(in srgb, ${it.color} 22%, var(--sc-color-surface)), var(--sc-color-surface) 70%)`,
              borderColor: `color-mix(in srgb, ${it.color} 40%, var(--sc-color-border))`,
            }
          : undefined
      }
    >
      <button
        type="button"
        onClick={onOpen}
        data-testid="kh-note-card"
        className="flex min-h-0 w-full flex-1 flex-col p-4 pb-2 text-start"
      >
        <span className="flex w-full items-start gap-2 pe-7">
          {it.kind === 'notebook' ? (
            <span aria-hidden>{it.icon ?? '📓'}</span>
          ) : it.kind === 'page' ? (
            <FileText className="mt-0.5 size-3.5 shrink-0 text-text-subtle" aria-label="Page" />
          ) : null}
          <span className="line-clamp-2 min-w-0 flex-1 text-label font-bold text-text">
            {it.title || 'Untitled'}
          </span>
        </span>
        <span className="mt-1.5 line-clamp-3 flex-1 text-meta text-text-muted">
          {it.excerpt || (it.kind === 'notebook' ? 'Notebook' : 'Empty note')}
        </span>
      </button>
      <div className="flex items-center gap-2 px-4 pb-3 text-[11px] text-text-subtle">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <Activity it={it} />
        </span>
        {unsaved ? (
          <CloudAlert className="size-3.5 shrink-0 text-warning" aria-label="Not saved yet" />
        ) : null}
        {it.shared || !isMine(it) ? (
          <span
            className="inline-flex max-w-[45%] shrink-0 items-center gap-1 rounded-full bg-accent/12 px-1.5 py-0.5 font-semibold text-text"
            title={isMine(it) ? 'Shared by you' : `${KH_ROLE_LABEL[it.role].name}`}
          >
            <UsersRound className="size-3 shrink-0 text-accent" />
            <span className="truncate">{isMine(it) ? 'Shared' : it.ownerName}</span>
          </span>
        ) : null}
        {it.fileCount ? (
          <span className="inline-flex items-center gap-0.5">
            <Paperclip className="size-3" /> {it.fileCount}
          </span>
        ) : null}
        {it.pinned ? <Pin className="size-3.5 text-accent" aria-label="Pinned" /> : null}
        {it.favorite ? (
          <Star className="size-3.5 fill-current text-warning" aria-label="Favourite" />
        ) : null}
      </div>
      <div className="absolute end-2.5 top-3">
        <ItemMenu label={`Options for ${it.title || 'Untitled'}`} items={menu} />
      </div>
    </div>
  );
}

const SORTS = {
  edited: 'Last edited',
  created: 'Newest',
  title: 'A to Z',
  long: 'Longest',
} as const;
type Sort = keyof typeof SORTS;
type Only = 'all' | 'mine' | 'shared' | 'files' | 'favorite';
const ONLY: Record<Only, string> = {
  all: 'Everything',
  mine: 'Only mine',
  shared: 'Shared',
  files: 'With files',
  favorite: 'Favourites',
};
const LOOK = 'sampconnect.kh.look';

/** Grid or list, and the order; remembered on this device. */
function useLook() {
  const [look, set] = React.useState<{ grid: boolean; sort: Sort }>({ grid: true, sort: 'edited' });
  React.useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(LOOK) ?? 'null') as { grid: boolean; sort: Sort };
      if (v && v.sort in SORTS) set({ grid: v.grid !== false, sort: v.sort });
    } catch {
      /* first visit */
    }
  }, []);
  return [
    look,
    (p: Partial<typeof look>) =>
      set((prev) => {
        const next = { ...prev, ...p };
        try {
          localStorage.setItem(LOOK, JSON.stringify(next));
        } catch {
          /* storage blocked */
        }
        return next;
      }),
  ] as const;
}

/** Drawn in steps, so thousands of notes open as fast as ten. */
const STEP = 60;

/**
 * Notes, pages and notebooks of one kind of list (My Notes, Shared, Pinned, Favourites, Archive,
 * Recently deleted): search, filter, order, cards or lines, and what can be done with each.
 * Cards and lines can be dragged onto a notebook in the side menu.
 */
export function ItemsView({
  view,
  kind,
  title,
  hint,
  empty,
  policy,
  onOpen,
  actions,
  tabs,
}: {
  view: KhListView;
  kind?: 'note';
  title: string;
  hint?: string;
  empty: { title: string; text: string; action?: React.ReactNode };
  policy: KhPolicy | undefined;
  onOpen: (it: OpenItem) => void;
  actions?: React.ReactNode;
  tabs?: React.ReactNode;
}) {
  const path = `/v1/knowledge/items?view=${view}${kind ? `&kind=${kind}` : ''}`;
  const { data, loading, reload } = useKh<KhItemSummary[]>(path);
  const api = useKhApi();
  const cache = useKhCache();
  const { toast } = useToast();
  const [look, setLook] = useLook();
  const [q, setQ] = React.useState('');
  const [only, setOnly] = React.useState<Only>('all');
  const [shown, setShown] = React.useState(STEP);
  const [sharing, setSharing] = React.useState<KhItemSummary | null>(null);
  const [moving, setMoving] = React.useState<KhItemSummary | null>(null);
  const [erase, setErase] = React.useState<KhItemSummary | 'all' | null>(null);
  const unsent = new Set(useKhUnsent().map((u) => u.itemId));
  React.useEffect(() => setShown(STEP), [q, only, look.sort, view]);

  const canShare = useFeatureShown('knowledge.sharing');
  const trash = view === 'trash';
  const patch = (id: string, p: Partial<KhItemSummary> | null) =>
    cache<KhItemSummary[]>(path, (l) =>
      p ? l?.map((x) => (x.itemId === id ? { ...x, ...p } : x)) : l?.filter((x) => x.itemId !== id),
    );
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      if (done) toast({ title: done, tone: 'success' });
    } catch (e) {
      void reload();
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    }
  };

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = (data ?? [])
    .filter((n) => {
      const text = `${n.title} ${n.excerpt} ${n.ownerName ?? ''} ${n.tags.join(' ')}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .filter((n) =>
      only === 'mine'
        ? isMine(n) && !n.shared
        : only === 'shared'
          ? n.shared || !isMine(n)
          : only === 'files'
            ? n.fileCount > 0
            : only === 'favorite'
              ? n.favorite
              : true,
    )
    .sort((a, b) => {
      if (trash) return (b.deletedAt ?? '').localeCompare(a.deletedAt ?? '');
      if (a.pinned !== b.pinned && view === 'all') return a.pinned ? -1 : 1;
      return look.sort === 'title'
        ? a.title.localeCompare(b.title, undefined, { numeric: true })
        : look.sort === 'created'
          ? b.createdAt.localeCompare(a.createdAt)
          : look.sort === 'long'
            ? b.words - a.words
            : b.updatedAt.localeCompare(a.updatedAt);
    });

  const menu = (it: KhItemSummary): KhMenuItem[] => {
    const mine = isMine(it);
    if (trash)
      return [
        {
          label: 'Restore',
          icon: RotateCcw,
          run: () =>
            void run(async () => {
              await patch(it.itemId, null);
              await api.restore(it.itemId);
            }, 'Restored'),
        },
        { label: 'Delete for good', icon: Trash2, danger: true, run: () => setErase(it) },
      ];
    return [
      {
        label: it.pinned ? 'Unpin' : 'Pin',
        icon: Pin,
        run: () =>
          void run(async () => {
            await patch(it.itemId, view === 'pinned' ? null : { pinned: !it.pinned });
            await api.mark(it.itemId, { pinned: !it.pinned });
          }),
      },
      {
        label: it.favorite ? 'Remove from favourites' : 'Add to favourites',
        icon: Star,
        run: () =>
          void run(async () => {
            await patch(it.itemId, view === 'favorites' ? null : { favorite: !it.favorite });
            await api.mark(it.itemId, { favorite: !it.favorite });
          }),
      },
      ...(it.kind !== 'section' && (canShare || it.shared || !mine)
        ? [
            {
              label: mine ? 'Share' : 'Who has access',
              icon: Share2,
              run: () => setSharing(it),
            },
          ]
        : []),
      ...(it.kind === 'note' || it.kind === 'page'
        ? [
            {
              label: 'Make a copy',
              icon: Copy,
              run: () => void run(async () => onOpen(await api.duplicate(it.itemId)), 'Copy made'),
            },
          ]
        : []),
      ...(mine && (it.kind === 'note' || it.kind === 'page')
        ? [{ label: 'Move to…', icon: FolderInput, run: () => setMoving(it) }]
        : []),
      ...(mine
        ? [
            {
              label: it.archivedAt ? 'Unarchive' : 'Archive',
              icon: it.archivedAt ? ArchiveRestore : Archive,
              run: () =>
                void run(
                  async () => {
                    await patch(it.itemId, null);
                    await api.archive(it.itemId, !it.archivedAt);
                  },
                  it.archivedAt ? 'Back from the archive' : 'Archived',
                ),
            },
            {
              label: 'Move to Recently deleted',
              icon: Trash2,
              danger: true,
              run: () =>
                void run(async () => {
                  await patch(it.itemId, null);
                  await api.remove(it.itemId);
                }, 'Moved to Recently deleted'),
            },
          ]
        : view === 'shared'
          ? [
              {
                label: 'Remove from my list',
                icon: LogOut,
                danger: true,
                run: () =>
                  void run(async () => {
                    await api.leave(it.itemId);
                    await patch(it.itemId, null);
                  }, 'Removed from your list'),
              },
            ]
          : []),
    ];
  };

  const drag = (it: KhItemSummary) =>
    isMine(it) && (it.kind === 'note' || it.kind === 'page') && !trash
      ? {
          draggable: true,
          onDragStart: (e: React.DragEvent) => {
            e.dataTransfer.setData('text/kh-note', it.itemId);
            e.dataTransfer.effectAllowed = 'move';
          },
        }
      : {};
  const select =
    'h-9 rounded-md border border-border bg-surface px-2 text-meta font-semibold text-text focus:outline-none focus:ring-2 focus:ring-accent/40';
  const toggle = (grid: boolean, label: string, icon: React.ReactNode) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={look.grid === grid}
      onClick={() => setLook({ grid })}
      className={cn(
        'grid size-8 place-items-center rounded-md text-text-muted',
        look.grid === grid && 'bg-accent/15 text-accent',
      )}
    >
      {icon}
    </button>
  );
  const filtered = !!words.length || only !== 'all';

  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6"
      data-testid={view === 'all' ? 'kh-notes' : `kh-list-${view}`}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="font-display text-h3 text-text">{title}</h2>
          {hint ? <p className="text-meta text-text-muted">{hint}</p> : null}
        </div>
        {trash && data?.length ? (
          <Button size="sm" variant="danger" onClick={() => setErase('all')}>
            <Trash2 /> Empty now
          </Button>
        ) : null}
        {actions}
      </div>
      {tabs}
      {data?.length ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-40 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
            <Input
              aria-label={`Filter ${title}`}
              placeholder="Filter this list"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="h-9 pl-8"
              data-testid="kh-filter"
            />
          </div>
          {!trash ? (
            <>
              <select
                aria-label="Show"
                value={only}
                onChange={(e) => setOnly(e.target.value as Only)}
                className={select}
              >
                {Object.entries(ONLY).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <span className="inline-flex items-center gap-1">
                <ArrowDownWideNarrow className="size-4 text-text-subtle" aria-hidden />
                <select
                  aria-label="Order"
                  value={look.sort}
                  onChange={(e) => setLook({ sort: e.target.value as Sort })}
                  className={select}
                >
                  {Object.entries(SORTS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </span>
              <span
                className="ms-auto inline-flex rounded-lg border border-border bg-surface p-0.5"
                role="group"
                aria-label="Look"
              >
                {toggle(true, 'Cards', <LayoutGrid className="size-4" />)}
                {toggle(false, 'List', <List className="size-4" />)}
              </span>
            </>
          ) : null}
        </div>
      ) : null}
      {list.length ? (
        look.grid && !trash ? (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3">
            {list.slice(0, shown).map((n) => (
              <li key={n.itemId} {...drag(n)}>
                <Card
                  it={n}
                  menu={menu(n)}
                  onOpen={() => onOpen(n)}
                  unsaved={unsent.has(n.itemId)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
            {list.slice(0, shown).map((n) => (
              <li key={n.itemId} className="px-2 py-1" {...drag(n)}>
                <ItemRow
                  it={n}
                  onOpen={trash ? undefined : () => onOpen(n)}
                  extra={
                    trash ? (
                      <>
                        <span className="hidden text-[11px] text-text-subtle sm:block">
                          Deleted {relativeTime(n.deletedAt)}
                        </span>
                        <Button
                          size="sm"
                          variant="secondary"
                          data-testid="kh-restore"
                          onClick={menu(n)[0]!.run}
                        >
                          <RotateCcw /> Restore
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete ${n.title} for good`}
                          onClick={() => setErase(n)}
                        >
                          <Trash2 />
                        </Button>
                      </>
                    ) : (
                      <ItemMenu
                        label={`Options for ${n.title || 'Untitled'}`}
                        items={menu(n)}
                        subtle
                      />
                    )
                  }
                />
              </li>
            ))}
          </ul>
        )
      ) : loading ? (
        <LogoLoader label="Loading…" size="sm" row />
      ) : (
        <EmptyState
          title={filtered ? 'Nothing matches' : empty.title}
          text={filtered ? 'Try other words or show everything.' : empty.text}
          action={filtered ? null : empty.action}
        />
      )}
      {list.length > shown ? (
        <div className="mt-4 text-center">
          <Button variant="secondary" size="sm" onClick={() => setShown((s) => s + STEP * 2)}>
            Show more ({(list.length - shown).toLocaleString()} left)
          </Button>
        </div>
      ) : null}
      {sharing ? (
        <ShareDialog
          open
          onOpenChange={(o) => !o && setSharing(null)}
          item={sharing}
          allowEveryone={policy?.shareEveryone !== false}
          onLeft={() => void patch(sharing.itemId, null)}
        />
      ) : null}
      {moving ? (
        <MoveDialog
          open
          onOpenChange={(o) => !o && setMoving(null)}
          item={moving}
          onMoved={() => void reload()}
        />
      ) : null}
      <ConfirmDialog
        open={!!erase}
        title={erase === 'all' ? 'Empty Recently deleted?' : 'Delete for good?'}
        description="This can’t be undone. The text, its history and its files are erased."
        confirm={erase === 'all' ? 'Empty now' : 'Delete for good'}
        tone="danger"
        onConfirm={async () => {
          await run(
            async () => {
              if (erase === 'all') await api.emptyTrash();
              else if (erase) {
                await patch(erase.itemId, null);
                await api.erase(erase.itemId);
              }
              await reload();
            },
            erase === 'all' ? 'Recently deleted is empty' : 'Deleted for good',
          );
          setErase(null);
        }}
        onClose={() => setErase(null)}
      />
    </div>
  );
}
