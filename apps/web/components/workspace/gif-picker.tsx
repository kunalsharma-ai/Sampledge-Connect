'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  Flag,
  Flame,
  Grid2x2,
  History,
  ImagePlay,
  Info,
  Loader2,
  RotateCw,
  Search,
  Send,
  Star,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import {
  GIF_MAX_VIDEO_SECONDS,
  GIF_PICKER_CATEGORIES,
  GIF_REPORT_REASONS,
  GIF_REPORT_REASON_LABEL,
  GIF_UPLOAD_ACCEPT,
  frequentGifs,
  gifFormatOfMime,
  searchGifFavorites,
  sniffAnimated,
  suggestGifSearches,
  type GifCategory,
  type GifConfig,
  type GifFormat,
  type GifItem,
  type GifPage,
  type GifReportReason,
} from '@sampledge/contracts';
import { cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { gifSrc, gifsLowData, useGifPrefs, useGifSearch } from '@/lib/gifs';

type Tab = 'trending' | 'favorites' | 'recent' | 'categories';

/**
 * Checks a picked file really is an animation by its first bytes (GIF, animated WebP or a
 * short MP4), and reads its size (an MP4's from the browser's player).
 */
export async function readGifFile(
  file: File,
  maxBytes: number,
): Promise<
  { ok: true; width: number; height: number; format: GifFormat } | { ok: false; reason: string }
> {
  if (file.size > maxBytes)
    return { ok: false, reason: `GIFs can be up to ${Math.round(maxBytes / 1024 / 1024)} MB here` };
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const found = sniffAnimated(head);
  const declared = gifFormatOfMime(file.type);
  if (!found || (declared && declared !== found.format))
    return {
      ok: false,
      reason:
        declared === 'webp'
          ? 'That WebP isn’t animated. Send it as a photo instead.'
          : 'That file isn’t a real GIF, animated WebP or MP4',
    };
  if (found.width && found.height)
    return { ok: true, width: found.width, height: found.height, format: found.format };
  // MP4: ask the browser's player for its size and length.
  const meta = await new Promise<{ w: number; h: number; d: number } | null>((resolve) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = (r: { w: number; h: number; d: number } | null) => {
      URL.revokeObjectURL(url);
      resolve(r);
    };
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = () => done({ w: v.videoWidth, h: v.videoHeight, d: v.duration });
    v.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    v.src = url;
  });
  if (!meta || !meta.w || !meta.h)
    return { ok: false, reason: 'This browser can’t play that MP4. Try a GIF instead.' };
  if (meta.d > GIF_MAX_VIDEO_SECONDS)
    return {
      ok: false,
      reason: `GIF clips can be up to ${GIF_MAX_VIDEO_SECONDS} seconds. Send longer clips as a video.`,
    };
  return { ok: true, width: meta.w, height: meta.h, format: 'mp4' };
}

/** Category tile pictures, shared by every picker this session (the server caches for hours). */
let categoryCache: { at: number; items: Map<string, GifItem | null> } | null = null;

/**
 * The GIF picker (docs/gifs.md): search with suggestions and recent searches, Trending,
 * Favourites, Recent (with Frequently used), Categories, a preview before sending, and
 * uploading your own GIF. Opens above the composer on desktop and as a bottom sheet on phones.
 */
export function GifPicker({
  config,
  offline,
  onSend,
  onUpload,
  onClose,
}: {
  config: GifConfig;
  offline: boolean;
  /** Send the chosen GIF with an optional caption. */
  onSend: (item: GifItem, caption: string) => void;
  /** A GIF, animated WebP or MP4 from the device (already checked); the composer uploads it. */
  onUpload?: (file: File, size: { width: number; height: number; format: GifFormat }) => void;
  onClose: () => void;
}) {
  const api = useGifSearch();
  const { prefs, change } = useGifPrefs();
  const ref = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [tab, setTab] = React.useState<Tab>('trending');
  const [query, setQuery] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [category, setCategory] = React.useState<GifCategory | null>(null);
  const [focused, setFocused] = React.useState(false);
  const [preview, setPreview] = React.useState<GifItem | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [suggested, setSuggested] = React.useState<string[]>([]);
  const [popular, setPopular] = React.useState<string[]>([]);
  // A related search inside a category (e.g. "Good night" in Good Morning & Night).
  const [sub, setSub] = React.useState<string | null>(null);
  const [tiles, setTiles] = React.useState<Map<string, GifItem | null>>(
    () => categoryCache?.items ?? new Map(),
  );
  const hidden = React.useMemo(() => new Set(config.blocked ?? []), [config.blocked]);
  const visible = React.useCallback(
    <T extends GifItem>(xs: T[]) => (hidden.size ? xs.filter((x) => !hidden.has(x.id)) : xs),
    [hidden],
  );

  // One picture per category tile, like WhatsApp and Instagram.
  React.useEffect(() => {
    if (tab !== 'categories' || offline) return;
    if (categoryCache && Date.now() - categoryCache.at < 30 * 60_000) return;
    let live = true;
    api
      .categories()
      .then((r) => {
        categoryCache = {
          at: Date.now(),
          items: new Map(r.items.map((x) => [x.id, x.preview])),
        };
        if (live) setTiles(categoryCache.items);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, tab, offline]);

  // Escape closes the preview first, then the picker; a click outside closes it.
  React.useEffect(() => {
    const close = (e: MouseEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t) || t.closest?.('[data-gif-toggle]')) return;
      onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setPreview((p) => {
        if (p) return null;
        onClose();
        return p;
      });
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [onClose]);

  React.useEffect(() => {
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  // Typeahead and popular searches (cached on the server; free when offline-safe failures).
  React.useEffect(() => {
    if (offline || !config.provider) {
      setSuggested(suggestGifSearches(debounced));
      return;
    }
    let live = true;
    api
      .suggestions(debounced)
      .then((t) => live && (debounced ? setSuggested(t) : setPopular(t)))
      .catch(() => live && setSuggested(suggestGifSearches(debounced)));
    return () => {
      live = false;
    };
  }, [api, debounced, offline, config.provider]);

  const searching = debounced.length > 0 || !!category;
  const feedKey = category
    ? `cat:${category.id}:${sub ?? ''}`
    : debounced
      ? `q:${debounced}`
      : 'trending';
  const feed = useGifFeed(
    feedKey,
    React.useCallback(
      (cursor?: string) => {
        if (category) {
          if (category.id === 'trending') return api.trending(cursor);
          if (category.id === 'popular' && !sub) return api.popular(cursor);
          return config.provider
            ? api.search(sub ?? category.query, cursor)
            : api.library(sub ?? category.id, cursor);
        }
        if (debounced) return api.search(debounced, cursor);
        return api.trending(cursor);
      },
      [api, category, sub, debounced, config.provider],
    ),
    !offline && (searching || tab === 'trending'),
  );

  // Remember searches that found something (synced to your other devices).
  const lastSaved = React.useRef('');
  React.useEffect(() => {
    if (debounced && feed.items.length && lastSaved.current !== debounced) {
      lastSaved.current = debounced;
      change({ op: 'searched', q: debounced });
    }
  }, [debounced, feed.items.length, change]);

  const favIds = React.useMemo(() => new Set(prefs.favorites.map((f) => f.id)), [prefs.favorites]);
  const openCategory = (c: GifCategory | null) => {
    setCategory(c);
    setSub(null);
  };
  const toggleFav = (g: GifItem) =>
    change(favIds.has(g.id) ? { op: 'unfavorite', id: g.id } : { op: 'favorite', item: g });

  const pickFile = async (file: File) => {
    if (!onUpload) return;
    const r = await readGifFile(file, config.maxUploadBytes);
    if (!r.ok) {
      setNotice(r.reason);
      return;
    }
    onUpload(file, { width: r.width, height: r.height, format: r.format });
    onClose();
  };

  const showSuggestions = focused && !category && (query.trim() === '' || suggested.length > 0);
  const frequent = visible(frequentGifs(prefs, 8));
  const favorites = visible(
    query.trim() && tab === 'favorites'
      ? searchGifFavorites(prefs.favorites, query)
      : prefs.favorites,
  );

  let body: React.ReactNode;
  if (preview) {
    body = (
      <GifPreview
        item={preview}
        favorite={favIds.has(preview.id)}
        onFavorite={() => toggleFav(preview)}
        onBack={() => setPreview(null)}
        onSend={(caption) => {
          onSend(preview, caption);
          onClose();
        }}
        onReport={(reason, note) => api.report(preview, reason, note)}
      />
    );
  } else if (tab === 'favorites' && !category) {
    body = (
      <GifGrid
        items={favorites}
        favIds={favIds}
        onPick={setPreview}
        onFavorite={toggleFav}
        empty={
          query.trim()
            ? `No favourites match “${query.trim()}”.`
            : 'Tap the star on any GIF to keep it here, on all your devices.'
        }
      />
    );
  } else if (tab === 'recent' && !category) {
    body = (
      <div className="flex flex-col gap-3">
        {frequent.length ? (
          <section>
            <h3 className="mb-1.5 flex items-center gap-1.5 text-meta font-semibold uppercase tracking-wide text-text-subtle">
              <Flame className="size-3.5" /> Frequently used
            </h3>
            <GifGrid
              items={frequent}
              favIds={favIds}
              onPick={setPreview}
              onFavorite={toggleFav}
              strip
            />
          </section>
        ) : null}
        <section>
          <h3 className="mb-1.5 flex items-center justify-between text-meta font-semibold uppercase tracking-wide text-text-subtle">
            <span className="flex items-center gap-1.5">
              <Clock className="size-3.5" /> Recently used
            </span>
            {prefs.recents.length ? (
              <button
                type="button"
                onClick={() => change({ op: 'clear-recents' })}
                className="normal-case tracking-normal text-accent hover:underline"
              >
                Clear
              </button>
            ) : null}
          </h3>
          <GifGrid
            items={visible(prefs.recents)}
            favIds={favIds}
            onPick={setPreview}
            onFavorite={toggleFav}
            empty="GIFs you send show up here."
          />
        </section>
      </div>
    );
  } else if (tab === 'categories' && !category && !debounced) {
    body = (
      <div className="grid grid-cols-2 gap-2" data-testid="gif-categories">
        {GIF_PICKER_CATEGORIES.map((c) => (
          <CategoryTile
            key={c.id}
            c={c}
            picture={tiles.get(c.id) ?? null}
            hidden={hidden}
            onOpen={() => openCategory(c)}
          />
        ))}
      </div>
    );
  } else if (offline) {
    body = (
      <Empty>
        You’re offline. Favourites and recent GIFs still work; search comes back when you reconnect.
      </Empty>
    );
  } else if (!config.provider && !config.library && !category && !debounced) {
    body = <SetupCard config={config} canUpload={!!onUpload && config.allowUploads} />;
  } else if (feed.blocked) {
    body = (
      <Empty>
        Your workspace doesn’t allow that search. Try another word, like “thank you” or “great job”.
      </Empty>
    );
  } else {
    body = (
      <>
        {category?.more?.length ? (
          <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {[category.id === 'popular' ? null : category.query, ...category.more]
              .filter((x, i, a) => a.indexOf(x) === i)
              .map((q) => {
                const on = (sub ?? (category.id === 'popular' ? null : category.query)) === q;
                return (
                  <button
                    key={q ?? 'all'}
                    type="button"
                    onClick={() => setSub(q === category.query ? null : q)}
                    aria-pressed={on}
                    className={cn(
                      'shrink-0 rounded-full border px-2.5 py-1 text-meta capitalize transition-colors',
                      on
                        ? 'border-accent bg-accent text-accent-fg'
                        : 'border-border bg-surface-raised text-text hover:border-accent',
                    )}
                  >
                    {q ?? 'Popular here'}
                  </button>
                );
              })}
          </div>
        ) : null}
        <GifGrid
          items={visible(feed.items)}
          favIds={favIds}
          onPick={setPreview}
          onFavorite={toggleFav}
          loading={feed.loading && !feed.items.length}
          empty={
            feed.error
              ? undefined
              : debounced
                ? `No GIFs for “${debounced}”. Try another word, like “happy” or “thanks”.`
                : 'Nothing here yet.'
          }
        />
        {feed.error ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center text-label text-text-muted">
            {feed.error}
            <button
              type="button"
              onClick={feed.retry}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-label text-text hover:bg-surface-raised"
            >
              <RotateCw className="size-3.5" /> Try again
            </button>
          </div>
        ) : null}
        {feed.next && !feed.error ? (
          <Sentinel onVisible={feed.more} loading={feed.loading} />
        ) : null}
      </>
    );
  }

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-black/30 backdrop-blur-[1px] sm:hidden"
        aria-hidden
        onClick={onClose}
      />
      <motion.div
        ref={ref}
        role="dialog"
        aria-label="GIF picker"
        data-testid="gif-picker"
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        className={cn(
          'z-40 flex flex-col overflow-hidden border border-border bg-surface shadow-2xl',
          // Phone: a bottom sheet. Desktop: a panel above the composer.
          'fixed inset-x-0 bottom-0 h-[78dvh] rounded-t-2xl',
          'sm:absolute sm:inset-x-auto sm:bottom-full sm:right-4 sm:mb-2 sm:h-[min(34rem,70vh)] sm:w-[26rem] sm:rounded-2xl md:right-6',
        )}
      >
        <div
          className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border sm:hidden"
          aria-hidden
        />
        <div className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-2.5">
          {category ? (
            <button
              type="button"
              aria-label="Back to categories"
              onClick={() => openCategory(null)}
              className="flex size-8 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-surface-raised hover:text-text"
            >
              <ArrowLeft className="size-4" />
            </button>
          ) : null}
          <div className="relative flex h-9 min-w-0 flex-1 items-center rounded-lg border border-border bg-surface-raised px-2.5 focus-within:border-accent">
            <Search className="size-4 shrink-0 text-text-subtle" aria-hidden />
            <input
              ref={inputRef}
              value={category ? category.label : query}
              readOnly={!!category}
              onChange={(e) => {
                setQuery(e.target.value);
                setPreview(null);
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => setTimeout(() => setFocused(false), 150)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setDebounced(query.trim());
              }}
              placeholder={tab === 'favorites' ? 'Search your favourites' : 'Search GIFs'}
              aria-label="Search GIFs"
              className="h-full min-w-0 flex-1 bg-transparent px-2 text-label text-text outline-none placeholder:text-text-subtle"
            />
            {query || category ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  setDebounced('');
                  openCategory(null);
                  inputRef.current?.focus();
                }}
                className="flex size-6 items-center justify-center rounded text-text-subtle hover:text-text"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Close GIF picker"
            onClick={onClose}
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-surface-raised hover:text-text"
          >
            <X className="size-4" />
          </button>
        </div>

        {!preview && !category ? (
          <div className="flex shrink-0 gap-1 px-3 pb-2" role="tablist" aria-label="GIF sections">
            {(
              [
                ['trending', 'Trending', TrendingUp],
                ['favorites', 'Favourites', Star],
                ['recent', 'Recent', History],
                ['categories', 'Categories', Grid2x2],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => {
                  setTab(id);
                  if (id !== 'favorites') {
                    setQuery('');
                    setDebounced('');
                  }
                }}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-meta font-medium transition-colors',
                  tab === id
                    ? 'bg-accent text-accent-fg shadow-sm'
                    : 'text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                <Icon className="size-3.5" aria-hidden /> {label}
              </button>
            ))}
          </div>
        ) : null}

        <AnimatePresence>
          {showSuggestions && !preview && tab !== 'favorites' ? (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="shrink-0 overflow-hidden px-3"
              data-testid="gif-suggestions"
            >
              {!query.trim() && prefs.searches.length ? (
                <ChipRow
                  label="Recent searches"
                  items={prefs.searches.slice(0, 8)}
                  onPick={(s) => {
                    setQuery(s);
                    setDebounced(s);
                  }}
                  action={{ label: 'Clear', run: () => change({ op: 'clear-searches' }) }}
                />
              ) : null}
              <ChipRow
                label={query.trim() ? 'Suggestions' : 'Popular searches'}
                items={(query.trim() ? suggested : suggestGifSearches('', popular, 8)).slice(0, 12)}
                onPick={(s) => {
                  setQuery(s);
                  setDebounced(s);
                }}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>

        {notice ? (
          <p
            className="mx-3 mb-2 shrink-0 rounded-md bg-danger/10 px-2.5 py-1.5 text-meta text-danger"
            role="alert"
          >
            {notice}
          </p>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 sc-scroll">
          {body}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-3 py-2 text-meta text-text-subtle">
          {config.provider ? (
            <span className="flex items-center gap-1" title={config.provider.privacy}>
              <span className="font-semibold tracking-wide text-text-muted">
                {config.provider.attribution}
              </span>
              <Info className="size-3" aria-label={config.provider.privacy} />
            </span>
          ) : (
            <span>Your workspace’s GIFs</span>
          )}
          {onUpload && config.allowUploads ? (
            <>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={offline}
                title={offline ? 'Uploading needs a connection' : undefined}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-accent hover:bg-accent/10 disabled:opacity-40"
              >
                <Upload className="size-3.5" /> Upload GIF
              </button>
              <input
                ref={fileRef}
                type="file"
                accept={GIF_UPLOAD_ACCEPT}
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void pickFile(f);
                }}
              />
            </>
          ) : null}
        </div>
      </motion.div>
    </>
  );
}

function ChipRow({
  label,
  items,
  onPick,
  action,
}: {
  label: string;
  items: string[];
  onPick: (s: string) => void;
  action?: { label: string; run: () => void };
}) {
  if (!items.length) return null;
  return (
    <div className="pb-2">
      <div className="mb-1 flex items-center justify-between text-meta text-text-subtle">
        <span>{label}</span>
        {action ? (
          <button type="button" onClick={action.run} className="text-accent hover:underline">
            {action.label}
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((s) => (
          <button
            key={s}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(s)}
            className="rounded-full border border-border bg-surface-raised px-2.5 py-1 text-meta text-text transition-colors hover:border-accent hover:text-accent"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * A category tile: the category's top GIF playing behind its name (still frame on data
 * saver), over the category colours until it loads.
 */
function CategoryTile({
  c,
  picture,
  hidden,
  onOpen,
}: {
  c: GifCategory;
  picture: GifItem | null;
  hidden: Set<string>;
  onOpen: () => void;
}) {
  const [loaded, setLoaded] = React.useState(false);
  const low = React.useMemo(gifsLowData, []);
  const src =
    picture && !hidden.has(picture.id)
      ? gifSrc(low ? (picture.still ?? picture.preview) : picture.preview || picture.url)
      : null;
  const video = picture?.format === 'mp4' && !low;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid={`gif-category-${c.id}`}
      className="group relative flex h-20 items-end overflow-hidden rounded-lg p-2.5 text-left text-white shadow-sm transition-transform duration-150 hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-accent"
      style={{ background: `linear-gradient(135deg, ${c.colors[0]}, ${c.colors[1]})` }}
    >
      {src ? (
        video ? (
          <video
            src={src}
            muted
            loop
            autoPlay
            playsInline
            onLoadedData={() => setLoaded(true)}
            className={cn(
              'absolute inset-0 size-full object-cover transition-opacity duration-300',
              loaded ? 'opacity-100' : 'opacity-0',
            )}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            className={cn(
              'absolute inset-0 size-full object-cover transition-[opacity,transform] duration-300 group-hover:scale-105',
              loaded ? 'opacity-100' : 'opacity-0',
            )}
          />
        )
      ) : null}
      <span
        aria-hidden
        className={cn(
          'absolute inset-0',
          loaded ? 'bg-gradient-to-t from-black/75 via-black/20 to-transparent' : '',
        )}
      />
      {!loaded ? (
        <span
          aria-hidden
          className="absolute right-2 top-1.5 text-[28px] drop-shadow transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110"
        >
          {c.emoji}
        </span>
      ) : null}
      <span className="relative text-label font-semibold leading-tight drop-shadow">{c.label}</span>
    </button>
  );
}

/**
 * No catalogue and no library yet: says plainly what's missing. Admins get the steps and a
 * link to Integrations; everyone else is told who can switch it on.
 */
function SetupCard({ config, canUpload }: { config: GifConfig; canUpload: boolean }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 px-2 py-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-accent/12 text-accent">
        <ImagePlay className="size-7" aria-hidden />
      </span>
      <h3 className="text-h4 font-semibold text-text">Connect a GIF library</h3>
      {config.canManage ? (
        <>
          <p className="text-label text-text-muted">
            Millions of real reaction GIFs (people, pets, films and memes) come from GIPHY or KLIPY.
            Both have a free API key; it takes about two minutes.
          </p>
          <ol className="w-full list-decimal space-y-1 rounded-lg bg-surface-raised p-3 pl-7 text-left text-meta text-text">
            <li>
              Get a free key at <b>developers.giphy.com</b> (Create an App → API) or{' '}
              <b>partner.klipy.com</b>.
            </li>
            <li>
              Paste it in <b>Settings → Integrations → GIFs &amp; media</b> and switch it on.
            </li>
            <li>
              Press <b>Test connection</b>. GIFs appear here at once for everyone.
            </li>
          </ol>
          <a
            href="/app?s=integrations"
            data-testid="gif-setup-link"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-label font-semibold text-accent-fg shadow-sm hover:brightness-110"
          >
            Open Integrations <ExternalLink className="size-3.5" />
          </a>
          <p className="text-meta text-text-subtle">
            You can also add your team’s own licensed GIFs in Settings → Administration → GIFs.
          </p>
        </>
      ) : (
        <p className="text-label text-text-muted">
          Your workspace hasn’t connected a GIF library yet. Ask a workspace admin to add a free
          GIPHY or KLIPY key in Settings → Integrations.
          {canUpload ? ' You can still send a GIF from your device below.' : ''}
        </p>
      )}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-10 text-center text-label text-text-muted">{children}</p>;
}

/** Pages of GIFs for one search, with infinite scroll and retry. */
function useGifFeed(key: string, load: (cursor?: string) => Promise<GifPage>, active: boolean) {
  const [state, setState] = React.useState<{
    key: string;
    items: GifItem[];
    next: string | null;
    loading: boolean;
    error: string | null;
    blocked?: boolean;
  }>({ key, items: [], next: null, loading: false, error: null });
  const loadRef = React.useRef(load);
  loadRef.current = load;
  const run = React.useCallback(
    (cursor?: string) => {
      setState((s) => ({
        ...(s.key === key ? s : { key, items: [], next: null }),
        loading: true,
        error: null,
      }));
      loadRef.current(cursor).then(
        (p) =>
          setState((s) =>
            s.key !== key
              ? s
              : {
                  key,
                  items: cursor
                    ? [...s.items, ...p.items.filter((i) => !s.items.some((x) => x.id === i.id))]
                    : p.items,
                  next: p.next,
                  loading: false,
                  error: null,
                  blocked: !!p.blocked,
                },
          ),
        (e: unknown) =>
          setState((s) =>
            s.key !== key
              ? s
              : {
                  ...s,
                  loading: false,
                  error:
                    e instanceof ApiFailure && e.status === 403
                      ? e.message
                      : 'GIFs couldn’t load. Check your connection and try again.',
                },
          ),
      );
    },
    [key],
  );
  React.useEffect(() => {
    if (active) run();
  }, [active, run]);
  const current =
    state.key === key ? state : { key, items: [], next: null, loading: active, error: null };
  return {
    ...current,
    more: () => {
      if (!current.loading && current.next) run(current.next);
    },
    retry: () => run(current.items.length ? (current.next ?? undefined) : undefined),
  };
}

function Sentinel({ onVisible, loading }: { onVisible: () => void; loading: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const cb = React.useRef(onVisible);
  cb.current = onVisible;
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && cb.current(), {
      rootMargin: '300px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="flex h-10 items-center justify-center text-text-subtle">
      {loading ? <Loader2 className="size-4 animate-spin" aria-label="Loading more GIFs" /> : null}
    </div>
  );
}

/** Two-column masonry of GIFs: lazy pictures, shape kept while loading, star on hover. */
function GifGrid({
  items,
  favIds,
  onPick,
  onFavorite,
  loading,
  empty,
  strip,
}: {
  items: GifItem[];
  favIds: Set<string>;
  onPick: (g: GifItem) => void;
  onFavorite: (g: GifItem) => void;
  loading?: boolean;
  empty?: string;
  strip?: boolean;
}) {
  if (loading)
    return (
      <div className="columns-2 gap-2" aria-busy="true" aria-label="Loading GIFs">
        {[120, 90, 140, 100, 80, 130, 110, 95].map((h, i) => (
          <div
            key={i}
            className="mb-2 animate-pulse break-inside-avoid rounded-lg bg-surface-raised"
            style={{ height: h }}
          />
        ))}
      </div>
    );
  if (!items.length) return empty ? <Empty>{empty}</Empty> : null;
  return (
    <div
      className={cn(strip ? 'flex gap-2 overflow-x-auto pb-1 scrollbar-none' : 'columns-2 gap-2')}
      data-testid="gif-grid"
    >
      {items.map((g) => (
        <GifTile
          key={g.id}
          g={g}
          fav={favIds.has(g.id)}
          onPick={() => onPick(g)}
          onFavorite={() => onFavorite(g)}
          strip={strip}
        />
      ))}
    </div>
  );
}

function GifTile({
  g,
  fav,
  onPick,
  onFavorite,
  strip,
}: {
  g: GifItem;
  fav: boolean;
  onPick: () => void;
  onFavorite: () => void;
  strip?: boolean;
}) {
  const [loaded, setLoaded] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  // Slow or metered connection: a still frame until you point at it.
  const low = React.useMemo(gifsLowData, []);
  const [hover, setHover] = React.useState(false);
  const still = low && !hover && g.still ? g.still : null;
  const src = gifSrc(still ?? (g.preview || g.url));
  const video = g.format === 'mp4' && !still;
  if (failed || !src) return null; // never show a broken GIF
  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-lg bg-surface-raised',
        strip ? 'h-20 shrink-0' : 'mb-2 break-inside-avoid',
      )}
      style={{ aspectRatio: `${g.width} / ${g.height}` }}
      onPointerEnter={() => setHover(true)}
      onFocus={() => setHover(true)}
    >
      <button
        type="button"
        onClick={onPick}
        aria-label={`Preview GIF${g.title ? `: ${g.title}` : ''}`}
        className="block size-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        {!loaded ? (
          <span className="absolute inset-0 animate-pulse bg-surface-raised" aria-hidden />
        ) : null}
        {video ? (
          <video
            src={src}
            muted
            loop
            autoPlay
            playsInline
            preload="metadata"
            aria-label={g.title || 'GIF'}
            onLoadedData={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={cn(
              'size-full object-cover transition-opacity duration-200',
              loaded ? 'opacity-100' : 'opacity-0',
            )}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={g.title || 'GIF'}
            loading="lazy"
            decoding="async"
            draggable={false}
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={cn(
              'size-full object-cover transition-[opacity,transform] duration-200 group-hover:scale-[1.04]',
              loaded ? 'opacity-100' : 'opacity-0',
            )}
          />
        )}
      </button>
      <button
        type="button"
        onClick={onFavorite}
        aria-label={fav ? 'Remove from favourites' : 'Add to favourites'}
        aria-pressed={fav}
        className={cn(
          'absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition-opacity',
          fav
            ? 'opacity-100'
            : 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100',
        )}
      >
        <Star className={cn('size-3.5', fav && 'fill-amber-400 text-amber-400')} />
      </button>
    </div>
  );
}

/** "Preview before sending": the GIF large, an optional caption, Send and Cancel. */
function GifPreview({
  item,
  favorite,
  onFavorite,
  onBack,
  onSend,
  onReport,
}: {
  item: GifItem;
  favorite: boolean;
  onFavorite: () => void;
  onBack: () => void;
  onSend: (caption: string) => void;
  onReport: (reason: GifReportReason, note: string) => Promise<unknown>;
}) {
  const [caption, setCaption] = React.useState('');
  const [loaded, setLoaded] = React.useState(false);
  const [reporting, setReporting] = React.useState(false);
  const src = gifSrc(item.url);
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex h-full flex-col gap-3"
      data-testid="gif-preview"
    >
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-surface-sunken">
        {!loaded ? <Loader2 className="absolute size-5 animate-spin text-text-subtle" /> : null}
        {src && item.format === 'mp4' ? (
          <video
            src={src}
            muted
            loop
            autoPlay
            playsInline
            aria-label={item.title || 'GIF'}
            onLoadedData={() => setLoaded(true)}
            className="max-h-full max-w-full object-contain"
          />
        ) : src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={item.title || 'GIF'}
            onLoad={() => setLoaded(true)}
            className="max-h-full max-w-full object-contain"
          />
        ) : null}
        <button
          type="button"
          onClick={onFavorite}
          aria-label={favorite ? 'Remove from favourites' : 'Add to favourites'}
          aria-pressed={favorite}
          className="absolute right-2 top-2 flex size-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur"
        >
          <Star className={cn('size-4', favorite && 'fill-amber-400 text-amber-400')} />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-label text-text-muted">{item.title}</p>
        <button
          type="button"
          onClick={() => setReporting(true)}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-meta text-text-subtle hover:bg-surface-raised hover:text-danger"
        >
          <Flag className="size-3.5" /> Report
        </button>
      </div>
      {reporting ? <ReportGif onReport={onReport} onDone={() => setReporting(false)} /> : null}
      <input
        autoFocus
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onSend(caption.trim());
          }
        }}
        maxLength={500}
        placeholder="Add a caption (optional)"
        aria-label="Caption"
        className="h-9 rounded-lg border border-border bg-surface-raised px-3 text-label text-text outline-none focus:border-accent"
      />
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onBack}
          className="h-9 rounded-lg px-3 text-label text-text-muted hover:bg-surface-raised hover:text-text"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => onSend(caption.trim())}
          data-testid="gif-send"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-label font-semibold text-accent-fg shadow-sm hover:brightness-110"
        >
          <Send className="size-3.5" /> Send
        </button>
      </div>
    </motion.div>
  );
}

/** "Report GIF": pick a reason (and an optional note); workspace admins review it. */
export function ReportGif({
  onReport,
  onDone,
  dark,
}: {
  onReport: (reason: GifReportReason, note: string) => Promise<unknown>;
  onDone: () => void;
  dark?: boolean;
}) {
  const { toast } = useToast();
  const [reason, setReason] = React.useState<GifReportReason | null>(null);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <div
      role="group"
      aria-label="Report this GIF"
      data-testid="gif-report"
      className={cn(
        'flex flex-col gap-2 rounded-lg border p-2.5',
        dark ? 'border-white/20 bg-black/60 text-white' : 'border-border bg-surface-raised',
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <p className={cn('text-meta font-semibold', dark ? 'text-white' : 'text-text')}>
        Why are you reporting this GIF?
      </p>
      <div className="flex flex-wrap gap-1.5">
        {GIF_REPORT_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={reason === r}
            onClick={() => setReason(r)}
            className={cn(
              'rounded-full border px-2.5 py-1 text-meta transition-colors',
              reason === r
                ? 'border-danger bg-danger text-white'
                : dark
                  ? 'border-white/30 text-white hover:border-white'
                  : 'border-border text-text hover:border-danger',
            )}
          >
            {GIF_REPORT_REASON_LABEL[r]}
          </button>
        ))}
      </div>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={300}
        placeholder="Anything to add? (optional)"
        aria-label="Report note"
        className={cn(
          'h-8 rounded-md border px-2.5 text-meta outline-none',
          dark
            ? 'border-white/30 bg-black/40 text-white placeholder:text-white/50'
            : 'border-border bg-surface text-text focus:border-accent',
        )}
      />
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onDone}
          className={cn(
            'h-8 rounded-md px-3 text-meta',
            dark ? 'text-white/80 hover:bg-white/10' : 'text-text-muted hover:bg-surface',
          )}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!reason || busy}
          onClick={async () => {
            if (!reason) return;
            setBusy(true);
            try {
              await onReport(reason, note.trim());
              toast({
                title: 'Thanks, GIF reported',
                description: 'Your workspace admins will review it.',
                tone: 'success',
              });
              onDone();
            } catch (e) {
              toast({
                title: 'Couldn’t report',
                description: (e as Error).message,
                tone: 'danger',
              });
            } finally {
              setBusy(false);
            }
          }}
          className="h-8 rounded-md bg-danger px-3 text-meta font-semibold text-white disabled:opacity-40"
        >
          Report
        </button>
      </div>
    </div>
  );
}
