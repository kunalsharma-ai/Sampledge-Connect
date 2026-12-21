'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Clock,
  Flame,
  Grid2x2,
  History,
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
  GIF_CATEGORIES,
  frequentGifs,
  gifSize,
  isGifBytes,
  searchGifFavorites,
  suggestGifSearches,
  type GifCategory,
  type GifConfig,
  type GifItem,
  type GifPage,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { gifSrc, useGifPrefs, useGifSearch } from '@/lib/gifs';

type Tab = 'trending' | 'favorites' | 'recent' | 'categories';

/** Checks a picked file really is a GIF (its first bytes), and reads its size. */
export async function readGifFile(
  file: File,
  maxBytes: number,
): Promise<{ ok: true; width: number; height: number } | { ok: false; reason: string }> {
  if (file.size > maxBytes)
    return { ok: false, reason: `GIFs can be up to ${Math.round(maxBytes / 1024 / 1024)} MB here` };
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const size = gifSize(head);
  if (!isGifBytes(head) || !size)
    return { ok: false, reason: 'That file isn’t a real GIF animation' };
  return { ok: true, ...size };
}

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
  /** A GIF file from the device (already checked); the composer uploads it. */
  onUpload?: (file: File, size: { width: number; height: number }) => void;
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
  const feedKey = category ? `cat:${category.id}` : debounced ? `q:${debounced}` : 'trending';
  const feed = useGifFeed(
    feedKey,
    React.useCallback(
      (cursor?: string) => {
        if (category) {
          if (category.id === 'trending') return api.trending(cursor);
          return config.provider
            ? api.search(category.query, cursor)
            : api.library(category.id, cursor);
        }
        if (debounced) return api.search(debounced, cursor);
        return api.trending(cursor);
      },
      [api, category, debounced, config.provider],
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
  const toggleFav = (g: GifItem) =>
    change(favIds.has(g.id) ? { op: 'unfavorite', id: g.id } : { op: 'favorite', item: g });

  const pickFile = async (file: File) => {
    if (!onUpload) return;
    const r = await readGifFile(file, config.maxUploadBytes);
    if (!r.ok) {
      setNotice(r.reason);
      return;
    }
    onUpload(file, { width: r.width, height: r.height });
    onClose();
  };

  const showSuggestions = focused && !category && (query.trim() === '' || suggested.length > 0);
  const frequent = frequentGifs(prefs, 8);
  const favorites =
    query.trim() && tab === 'favorites'
      ? searchGifFavorites(prefs.favorites, query)
      : prefs.favorites;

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
            items={prefs.recents}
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
        {GIF_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c)}
            className="group relative flex h-20 items-end overflow-hidden rounded-lg p-2.5 text-left text-white shadow-sm transition-transform duration-150 hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-accent"
            style={{ background: `linear-gradient(135deg, ${c.colors[0]}, ${c.colors[1]})` }}
          >
            <span
              aria-hidden
              className="absolute right-2 top-1.5 text-[28px] drop-shadow transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110"
            >
              {c.emoji}
            </span>
            <span className="text-label font-semibold drop-shadow-sm">{c.label}</span>
          </button>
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
    body = (
      <Empty>
        No GIF catalogue is connected yet. An admin can add a GIPHY or KLIPY key in Settings →
        Integrations, or add the team’s own GIFs in Administration → GIFs.
        {onUpload ? ' You can still send a GIF from your device.' : ''}
      </Empty>
    );
  } else {
    body = (
      <>
        <GifGrid
          items={feed.items}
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
              onClick={() => setCategory(null)}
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
                  setCategory(null);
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
                items={(query.trim() ? suggested : suggestGifSearches('', popular, 12)).slice(
                  0,
                  12,
                )}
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
                accept="image/gif,.gif"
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
  const src = gifSrc(g.preview || g.url);
  if (failed || !src) return null; // never show a broken GIF
  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-lg bg-surface-raised',
        strip ? 'h-20 shrink-0' : 'mb-2 break-inside-avoid',
      )}
      style={
        strip
          ? { aspectRatio: `${g.width} / ${g.height}` }
          : { aspectRatio: `${g.width} / ${g.height}` }
      }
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
        {/* eslint-disable-next-line @next/next/no-img-element */}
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
}: {
  item: GifItem;
  favorite: boolean;
  onFavorite: () => void;
  onBack: () => void;
  onSend: (caption: string) => void;
}) {
  const [caption, setCaption] = React.useState('');
  const [loaded, setLoaded] = React.useState(false);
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
        {src ? (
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
      {item.title ? <p className="truncate text-label text-text-muted">{item.title}</p> : null}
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
