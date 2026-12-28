'use client';
import * as React from 'react';
import { Clock, Pencil, Plus, Star, Trash2, UserRound } from 'lucide-react';
import type {
  CreativeItem,
  CreativeStickerItem,
  CreativePrefs,
  StickerSpec,
} from '@sampledge/contracts';
import { toggleCreativeFavourite } from '@sampledge/contracts';
import { Button, cn, useToast } from '@sampledge/ui';
import type { StickerLibraryModule, useCreativeItems } from '@/lib/creative';
import { StickerArt } from './sticker';

export type StickerView = 'recent' | 'favourites' | 'mine' | (string & {});
interface Tile {
  ref: string;
  name: string;
  spec: StickerSpec;
  mine?: CreativeStickerItem;
}

/** Your recents, favourites and own stickers, or a pack, or what a search finds. */
export function stickerTiles(
  view: StickerView,
  typed: string,
  lib: StickerLibraryModule,
  prefs: CreativePrefs,
  items: CreativeItem[] | null,
): Tile[] {
  const own = (items ?? [])
    .filter((x): x is CreativeStickerItem => x.kind === 'sticker')
    .map((x): Tile => ({
      ref: `m:${x.id}`,
      name: x.name,
      spec: x.data,
      mine: x,
    }));
  const built = (x: ReturnType<typeof lib.studioSticker>): Tile | null =>
    x && { ref: `s:${x.id}`, name: x.spec.caption || x.id, spec: x.spec };
  if (typed) {
    const q = typed.toLowerCase();
    return [
      ...own.filter((x) => `${x.name} ${x.spec.caption}`.toLowerCase().includes(q)),
      ...lib.searchStudioStickers(typed).map((x) => built(x)!),
    ];
  }
  if (view === 'mine') return own;
  if (view === 'recent' || view === 'favourites')
    return (view === 'recent' ? prefs.recent : prefs.favourites)
      .map((r) =>
        r.startsWith('s:')
          ? built(lib.studioSticker(r.slice(2)))
          : (own.find((x) => x.ref === r) ?? null),
      )
      .filter((x): x is Tile => !!x);
  return lib.STUDIO_STICKERS.filter((x) => x.pack === view).map((x) => built(x)!);
}

/** The packs down the side of the Stickers tab. */
export function StickerNav({
  lib,
  view,
  chip,
  recents,
  onView,
  onCreate,
}: {
  lib: StickerLibraryModule | null;
  view: StickerView | null;
  chip: (on: boolean) => string;
  recents: boolean;
  onView: (v: StickerView) => void;
  onCreate: () => void;
}) {
  const row = (id: StickerView, name: string, icon: React.ReactNode) => (
    <button
      key={id}
      type="button"
      data-pack={id}
      aria-pressed={view === id}
      onClick={() => onView(id)}
      className={chip(view === id)}
    >
      <span aria-hidden className="flex w-5 justify-center text-base leading-none">
        {icon}
      </span>
      <span className="truncate">{name}</span>
    </button>
  );
  return (
    <>
      <Button size="sm" onClick={onCreate} data-testid="sticker-create" className="shrink-0">
        <Plus /> Make a sticker
      </Button>
      {recents ? row('recent', 'Recently used', <Clock className="size-4" />) : null}
      {row('favourites', 'Favourites', <Star className="size-4" />)}
      {row('mine', 'My stickers', <UserRound className="size-4" />)}
      {lib?.STUDIO_STICKER_PACKS.map((p) => row(p.id, p.name, p.icon))}
    </>
  );
}

export function StickerGrid({
  tiles,
  prefs,
  update,
  empty,
  onSend,
  onEdit,
  remove,
}: {
  tiles: Tile[];
  prefs: CreativePrefs;
  update: (fn: (p: CreativePrefs) => CreativePrefs) => void;
  empty: string;
  onSend: (ref: string, spec: StickerSpec) => void;
  /** Opens the maker with this sticker: to change your own, or as a start for a new one. */
  onEdit: (spec: StickerSpec, mine: CreativeStickerItem | null) => void;
  remove: ReturnType<typeof useCreativeItems>['remove'];
}) {
  const { toast } = useToast();
  const [asking, setAsking] = React.useState<string | null>(null);
  if (!tiles.length) return <p className="py-14 text-center text-label text-text-muted">{empty}</p>;
  const small =
    'flex size-7 items-center justify-center rounded-full bg-surface/95 text-text-muted shadow transition hover:text-text focus-visible:opacity-100 pointer-coarse:opacity-100';
  return (
    <ul
      aria-label="Stickers"
      data-testid="studio-sticker-grid"
      className="grid grid-cols-[repeat(auto-fill,minmax(7.75rem,1fr))] gap-2 p-1"
    >
      {tiles.map((t) => {
        const fav = prefs.favourites.includes(t.ref);
        return (
          <li key={t.ref} className="sc-stk-tile group relative">
            <button
              type="button"
              aria-label={`Send sticker: ${t.name}`}
              data-sticker={t.ref}
              onClick={() => onSend(t.ref, t.spec)}
              className="flex w-full justify-center rounded-lg p-1.5 transition hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-accent"
            >
              <StickerArt spec={t.spec} size={116} />
            </button>
            <div className="absolute right-0.5 top-0.5 flex flex-col gap-1">
              <button
                type="button"
                aria-label={
                  fav ? `Remove ${t.name} from favourites` : `Add ${t.name} to favourites`
                }
                aria-pressed={fav}
                onClick={() => update((p) => toggleCreativeFavourite(p, t.ref))}
                className={cn(small, fav ? 'text-warning' : 'opacity-0 group-hover:opacity-100')}
              >
                <Star className={cn('size-3.5', fav && 'fill-current')} />
              </button>
              <button
                type="button"
                aria-label={t.mine ? `Edit ${t.name}` : `Make your own from ${t.name}`}
                title={t.mine ? 'Edit' : 'Make your own'}
                onClick={() => onEdit(t.spec, t.mine ?? null)}
                className={cn(small, 'opacity-0 group-hover:opacity-100')}
              >
                <Pencil className="size-3.5" />
              </button>
              {t.mine ? (
                <button
                  type="button"
                  aria-label={`Delete ${t.name}`}
                  title="Delete"
                  onClick={() => setAsking(t.mine!.id)}
                  className={cn(small, 'opacity-0 hover:text-danger group-hover:opacity-100')}
                >
                  <Trash2 className="size-3.5" />
                </button>
              ) : null}
            </div>
            {asking && asking === t.mine?.id ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg bg-surface/95 p-2 text-center">
                <p className="text-meta text-text">Delete this sticker?</p>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => setAsking(null)}>
                    Keep
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      setAsking(null);
                      remove(t.mine!.id).catch((e: Error) =>
                        toast({ title: 'Not deleted', description: e.message, tone: 'danger' }),
                      );
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
