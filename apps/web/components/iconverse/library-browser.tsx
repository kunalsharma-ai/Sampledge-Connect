'use client';
import * as React from 'react';
import { Heart, Plus, Search, Trash2 } from 'lucide-react';
import {
  ICON_STYLES,
  ICON_STYLE_GROUPS,
  type IconLook,
  type IconStyleId,
  type UploadedIcon,
} from '@sampledge/contracts';
import { fitParts, type DrawPart } from '@sampledge/design-tokens';
import type { LibraryIcon } from '@sampledge/design-tokens/icon-library';
import { Button, Input, cn } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { loadIconLibrary, useIconStore, useIconTheme } from '@/lib/iconverse';
import { IconView, themeBase } from './icon-view';

const PAGE = 120;
const COLORS = [
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#DC2626',
  '#EA580C',
  '#CA8A04',
  '#16A34A',
  '#0891B2',
  '#475569',
];
type Kind = 'all' | 'animated' | '3d' | 'premium' | 'favourites' | 'mine';

export interface Choice {
  ref: string;
  name: string;
  parts: readonly DrawPart[];
  animated: boolean;
}
type Library = {
  icons: LibraryIcon[];
  art: { id: string; name: string; cats: string[]; words: string; parts: DrawPart[] }[];
  categories: readonly { id: string; label: string }[];
};
let kept: Library | null = null;
export function useLibrary() {
  const [lib, setLib] = React.useState(kept);
  React.useEffect(() => {
    if (kept) return;
    let live = true;
    void loadIconLibrary().then((m) => {
      kept = {
        icons: m.iconLibrary(),
        art: m.ICON_ART as Library['art'],
        categories: m.ICON_CATEGORIES,
      };
      if (live) setLib(kept);
    });
    return () => void (live = false);
  }, []);
  return lib;
}

/**
 * The icon library (docs/iconverse.md): 860 drawings that can each be shown in any style and
 * colour, found by name, topic, style, colour, movement, favourites or your own uploads.
 */
export function LibraryBrowser({
  selected,
  look,
  favourites,
  onFavourite,
  onPick,
  styles,
  animatedOnly = false,
  onUpload,
  onDeleteUpload,
}: {
  selected?: string | null;
  /** How the drawings are shown until another style or colour is picked. */
  look?: IconLook;
  favourites: readonly string[];
  onFavourite: (ref: string) => void;
  onPick: (choice: Choice, shown: { style?: IconStyleId; color?: string }) => void;
  /** Styles the workspace offers; null = all. */
  styles: readonly IconStyleId[] | null;
  animatedOnly?: boolean;
  onUpload?: () => void;
  onDeleteUpload?: (u: UploadedIcon) => void;
}) {
  const t = useT();
  const lib = useLibrary();
  const theme = useIconTheme();
  const { state } = useIconStore();
  const [q, setQ] = React.useState('');
  const [cat, setCat] = React.useState('');
  const [kind, setKind] = React.useState<Kind>(animatedOnly ? 'animated' : 'all');
  const [style, setStyle] = React.useState<IconStyleId | ''>('');
  const [color, setColor] = React.useState('');
  const [count, setCount] = React.useState(PAGE);
  const needle = React.useDeferredValue(q.trim().toLowerCase());
  const offered = ICON_STYLES.filter((s) => !styles || styles.includes(s.id));

  const all = React.useMemo(() => {
    const uploads = (state?.uploads ?? []).map((u) => ({
      ref: `my:${u.id}`,
      name: u.name,
      cats: [] as string[],
      words: '',
      parts: fitParts(u.parts as DrawPart[], u.viewBox),
      animated: false,
      upload: u as UploadedIcon | null,
    }));
    if (!lib) return uploads;
    return [
      ...lib.art.map((a) => ({
        ref: `art:${a.id}`,
        name: a.name,
        cats: a.cats,
        words: a.words,
        parts: a.parts as readonly DrawPart[],
        animated: true,
        upload: null,
      })),
      ...lib.icons.map((i) => ({
        ref: `lib:${i.name}`,
        name: i.label,
        cats: i.categories,
        words: i.words,
        parts: i.parts as readonly DrawPart[],
        animated: false,
        upload: null,
      })),
      ...uploads,
    ];
  }, [lib, state?.uploads]);

  const found = React.useMemo(() => {
    const fav = new Set(favourites);
    const words = needle.split(/\s+/).filter(Boolean);
    return all.filter(
      (i) =>
        (!cat || i.cats.includes(cat)) &&
        (kind === 'mine' ? i.upload : kind === 'favourites' ? fav.has(i.ref) : true) &&
        (kind !== 'animated' || i.animated) &&
        words.every((w) => `${i.name} ${i.words} ${i.cats.join(' ')}`.toLowerCase().includes(w)),
    );
  }, [all, cat, kind, needle, favourites]);
  React.useEffect(() => setCount(PAGE), [cat, kind, needle]);

  // Every drawing takes every style, so "3D" and "Premium" show them all in one of those.
  const shownStyle: IconStyleId | undefined =
    style ||
    (kind === '3d' ? 'soft3d' : kind === 'premium' ? 'glass3d' : (look?.style ?? undefined));
  const usable = shownStyle && offered.some((s) => s.id === shownStyle) ? shownStyle : undefined;
  const shown = React.useMemo<IconLook>(
    () => ({
      style: usable,
      colors: color ? { primary: color } : look?.container ? null : look?.colors,
      animation: kind === 'animated' ? 'signature' : null,
      trigger: 'always',
    }),
    [usable, color, look, kind],
  );
  const base = React.useMemo(() => themeBase(theme), [theme]);
  const more = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = more.current;
    if (!el || count >= found.length) return;
    const io = new IntersectionObserver(
      (e) => e.some((x) => x.isIntersecting) && setCount((c) => c + PAGE),
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [count, found.length]);

  const kinds: [Kind, string][] = [
    ['all', t('All')],
    ['animated', t('Animated')],
    ['3d', '3D'],
    ['premium', t('Premium')],
    ['favourites', t('Favourites')],
    ['mine', t('Uploaded')],
  ];
  const select =
    'h-9 min-w-0 rounded-md border border-border bg-surface px-2 text-label text-text outline-none focus:border-accent';
  return (
    <div data-testid="icon-library">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-48">
          <Search
            className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-text-subtle"
            aria-hidden
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Search icons') as string}
            aria-label={t('Search icons') as string}
            data-testid="icon-search"
            className="h-9 ps-8"
          />
        </div>
        <select
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          aria-label={t('Topic') as string}
          data-testid="icon-category"
          className={select}
        >
          <option value="">{t('All topics')}</option>
          {(lib?.categories ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {t(c.label)}
            </option>
          ))}
        </select>
        <select
          value={style}
          onChange={(e) => setStyle(e.target.value as IconStyleId | '')}
          aria-label={t('Show in style') as string}
          data-testid="icon-style-filter"
          className={select}
        >
          <option value="">{t('Style')}</option>
          {ICON_STYLE_GROUPS.map((g) => {
            const list = offered.filter((s) => s.group === g.id);
            return list.length ? (
              <optgroup key={g.id} label={t(g.label) as string}>
                {list.map((s) => (
                  <option key={s.id} value={s.id}>
                    {t(s.label)}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {kinds.map(([id, label]) =>
          animatedOnly && !['animated', 'favourites'].includes(id) ? null : (
            <button
              key={id}
              type="button"
              aria-pressed={kind === id}
              onClick={() => setKind(id)}
              data-testid={`icon-kind-${id}`}
              className={cn(
                'h-7 rounded-full border px-2.5 text-meta transition-colors',
                kind === id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {label}
            </button>
          ),
        )}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <span role="group" aria-label={t('Show in colour') as string} className="flex gap-1">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={color === c}
              onClick={() => setColor(color === c ? '' : c)}
              className={cn(
                'size-6 rounded-full border-2 border-surface',
                color === c && 'ring-2 ring-accent',
              )}
              style={{ background: c }}
            />
          ))}
        </span>
        {onUpload ? (
          <Button size="sm" variant="secondary" className="ms-auto" onClick={onUpload}>
            <Plus /> {t('Upload SVG')}
          </Button>
        ) : null}
      </div>
      <p className="mt-2 text-meta text-text-subtle" aria-live="polite">
        {lib ? t('{count} icons', { count: found.length }) : t('Loading icons…')}
      </p>
      <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-1.5">
        {found.slice(0, count).map((i) => (
          <li key={i.ref} className="group/icon relative">
            <button
              type="button"
              onClick={() =>
                onPick(i, {
                  ...((style || kind === '3d' || kind === 'premium') && usable
                    ? { style: usable }
                    : {}),
                  ...(color ? { color } : {}),
                })
              }
              aria-pressed={selected === i.ref}
              title={i.name}
              data-icon-ref={i.ref}
              className={cn(
                'flex w-full flex-col items-center gap-1.5 rounded-lg border px-1 pb-1.5 pt-3 transition-colors',
                selected === i.ref
                  ? 'border-accent bg-accent/10'
                  : 'border-transparent hover:border-border hover:bg-surface-raised',
              )}
            >
              <IconView look={shown} parts={i.parts} base={base} size={28} inline />
              <span className="w-full truncate text-center text-[10px] leading-4 text-text-muted">
                {i.name}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={favourites.includes(i.ref)}
              aria-label={`${t('Favourite')}: ${i.name}`}
              onClick={() => onFavourite(i.ref)}
              className={cn(
                'absolute end-0.5 top-0.5 rounded-full p-1',
                favourites.includes(i.ref)
                  ? 'text-danger'
                  : 'text-text-subtle opacity-0 focus-visible:opacity-100 group-hover/icon:opacity-100',
              )}
            >
              <Heart
                className={cn('size-3', favourites.includes(i.ref) && 'fill-current')}
                aria-hidden
              />
            </button>
            {i.upload?.mine && onDeleteUpload ? (
              <button
                type="button"
                aria-label={`${t('Delete')}: ${i.name}`}
                onClick={() => onDeleteUpload(i.upload!)}
                className="absolute start-0.5 top-0.5 rounded-full p-1 text-text-subtle hover:text-danger"
              >
                <Trash2 className="size-3" aria-hidden />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {lib && !found.length ? (
        <p className="py-6 text-center text-label font-normal text-text-muted">
          {kind === 'mine'
            ? t('You haven’t uploaded an icon yet.')
            : kind === 'favourites'
              ? t('Tap the heart on an icon to keep it here.')
              : t('No icon matches that.')}
        </p>
      ) : null}
      <div ref={more} />
    </div>
  );
}
