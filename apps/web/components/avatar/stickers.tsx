'use client';
import * as React from 'react';
import {
  Clock,
  Flame,
  LayoutGrid,
  Play,
  Search,
  Star,
  TrendingUp,
  UserRound,
  Type,
  X,
} from 'lucide-react';
import {
  AVATAR_REACTION_CATEGORIES,
  AVATAR_STICKERS,
  AVATAR_STICKER_PACKS,
  STICKERS,
  STICKER_PACKS,
  STICKER_TONE_COLORS,
  MAX_STICKER_WORDS,
  avatarSticker,
  avatarStickerText,
  avatarPacksAllowed,
  featureUsable,
  mostUsedStickers,
  pushRecentSticker,
  pushStickerSearch,
  searchAvatarStickers,
  searchStickers,
  sentSticker,
  stickerAnimation,
  stickerById,
  stickerText,
  toggleFavouriteSticker,
  type AvatarSpec,
  type AvatarStickerInfo,
  type AvatarStickerMessage,
  type StickerDef,
  type StickerMessage,
  type StickerPrefs,
} from '@sampledge/contracts';
import { Dialog, DialogContent, Tooltip, cn } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { AvatarImage, useAvatarApi, useAvatarMotion, useAvatarStudio } from '@/lib/avatar';
import { useAppearance } from '@/lib/appearance';
import { useMyEntitlements } from '@/components/plans/usage';

type LibTab = 'recent' | 'favourites' | (typeof STICKER_PACKS)[number]['id'];
/** Avatar mode views: the fixed tabs, a category (`cat:<id>`) or a pack (`pack:<id>`). */
type AvatarView =
  'recent' | 'favourites' | 'trending' | 'all' | 'animated' | `cat:${string}` | `pack:${string}`;
const AVATAR_PREFIX = 'avatar:';
const EMPTY_PREFS: StickerPrefs = { recent: [], favourites: [] };
const isAvatarRef = (ref: string) => ref.startsWith(AVATAR_PREFIX);
const avatarId = (ref: string) => ref.slice(AVATAR_PREFIX.length);

/** What the picker sends: a library sticker or one of your avatar. */
export type StickerChoice = { sticker: StickerMessage } | { avatarSticker: AvatarStickerMessage };

/** Trending avatar reactions in this workspace (cached for the page). */
let trendingCache: string[] | null = null;
function useTrending(enabled: boolean) {
  const api = useAvatarApi();
  const [ids, setIds] = React.useState<string[] | null>(trendingCache);
  React.useEffect(() => {
    if (!enabled || trendingCache) return;
    api
      .trending()
      .then((r) => setIds((trendingCache = r.stickers)))
      .catch(() => setIds([]));
  }, [api, enabled]);
  return ids;
}

/**
 * The one sticker picker. Two modes share it:
 * - `library` (composer → Stickers): Recent, Favourites, the built-in word-sticker packs and a
 *   My avatar tab that switches to avatar mode.
 * - `avatar` (composer → Avatar, comments): your avatar in ~130 reactions with Recent,
 *   Favourites, Most used, Trending, All, Animated, 7 categories, 12 packs and search with
 *   recent searches.
 * Recents, favourites, use counts and searches live in your appearance, so they follow you to
 * every device and queue offline. The library hides when stickers are switched off
 * (`messaging.stickers`); avatar stickers stay.
 */
export function StickerDialog({
  open,
  onOpenChange,
  onSend,
  onCreateAvatar,
  mode: initialMode = 'library',
  ownWords = true,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSend: (text: string, choice: StickerChoice) => void | Promise<void>;
  onCreateAvatar?: () => void;
  /** Which side opens first; `avatar` also hides the library (comments, Avatar button). */
  mode?: 'library' | 'avatar' | 'avatar-only';
  /** Offers your own words in place of the captions (not for reactions). */
  ownWords?: boolean;
}) {
  const t = useT();
  const { data } = useAvatarStudio();
  const look = data?.avatar ?? null;
  const motion = useAvatarMotion();
  const rights = useMyEntitlements({ skipUsage: true });
  const library =
    initialMode !== 'avatar-only' && (!rights || featureUsable(rights, 'messaging.stickers'));
  // The workspace may switch avatar stickers off or narrow them to some packs.
  const avatarOn = !rights || featureUsable(rights, 'avatar.stickers');
  const packOk = (id: string) => avatarPacksAllowed(rights, [id]);
  const avatarOk = (id: string) => {
    const x = avatarSticker(id);
    return !!x && avatarOn && avatarPacksAllowed(rights, x.packs);
  };
  const { appearance, choose } = useAppearance();
  const prefs = appearance.stickers ?? EMPTY_PREFS;
  const [query, setQuery] = React.useState('');
  const [words, setWords] = React.useState('');
  const [mode, setMode] = React.useState<'library' | 'avatar'>(
    initialMode === 'library' ? 'library' : 'avatar',
  );
  const [libTab, setLibTab] = React.useState<LibTab | null>(null);
  const [view, setView] = React.useState<AvatarView | null>(null);
  const trending = useTrending(open && mode === 'avatar');

  React.useEffect(() => {
    if (!open) return;
    setQuery('');
    setWords('');
    setMode(initialMode === 'library' ? 'library' : 'avatar');
  }, [open, initialMode]);

  const avatarRecent = prefs.recent.filter((r) => isAvatarRef(r) && avatarSticker(avatarId(r)));
  const avatarFavs = prefs.favourites.filter((r) => isAvatarRef(r) && avatarSticker(avatarId(r)));
  const currentView: AvatarView = view ?? (avatarRecent.length ? 'recent' : 'all');
  const libCurrent: LibTab =
    libTab ?? (prefs.recent.length ? 'recent' : library ? 'office' : 'recent');

  const usable = (ref: string) =>
    isAvatarRef(ref) ? !!look && !!avatarSticker(avatarId(ref)) : library && !!stickerById(ref);

  const send = async (ref: string) => {
    onOpenChange(false);
    let next = pushRecentSticker(prefs, ref);
    if (query.trim()) next = pushStickerSearch(next, query);
    choose({ stickers: next });
    if (isAvatarRef(ref)) {
      const id = avatarId(ref);
      const own = words.trim() || undefined;
      if (look)
        await onSend(avatarStickerText(id, own), {
          avatarSticker: { sticker: id, look, ...(own ? { words: own } : {}) },
        });
    } else await onSend(stickerText(ref), { sticker: { id: ref } });
  };
  const toggleFav = (ref: string) => choose({ stickers: toggleFavouriteSticker(prefs, ref) });

  const q = query.trim();
  const ofAvatar = (list: readonly AvatarStickerInfo[]) => list.map((x) => AVATAR_PREFIX + x.id);
  let refs: string[];
  if (mode === 'avatar') {
    refs = !look
      ? []
      : q
        ? ofAvatar(searchAvatarStickers(q))
        : currentView === 'recent'
          ? avatarRecent
          : currentView === 'favourites'
            ? avatarFavs
            : currentView === 'trending'
              ? (trending ?? []).filter((id) => avatarSticker(id)).map((id) => AVATAR_PREFIX + id)
              : currentView === 'animated'
                ? ofAvatar(AVATAR_STICKERS.filter((x) => x.motion))
                : currentView.startsWith('cat:')
                  ? ofAvatar(AVATAR_STICKERS.filter((x) => x.category === currentView.slice(4)))
                  : currentView.startsWith('pack:')
                    ? ofAvatar(
                        AVATAR_STICKERS.filter((x) =>
                          x.packs.includes(currentView.slice(5) as never),
                        ),
                      )
                    : ofAvatar(AVATAR_STICKERS);
  } else {
    refs = q
      ? [
          ...(library ? searchStickers(q).map((x) => x.id) : []),
          ...(look ? ofAvatar(searchAvatarStickers(q)) : []),
        ]
      : libCurrent === 'recent'
        ? prefs.recent.filter(usable)
        : libCurrent === 'favourites'
          ? prefs.favourites.filter(usable)
          : STICKERS.filter((x) => x.pack === libCurrent).map((x) => x.id);
  }
  refs = refs.filter((r) => !isAvatarRef(r) || avatarOk(avatarId(r)));
  const mostUsed =
    mode === 'avatar' && !q && currentView === 'recent'
      ? mostUsedStickers(prefs).filter((r) => isAvatarRef(r) && avatarOk(avatarId(r)))
      : [];
  // In the Animated tab every sticker moves; elsewhere moving ones show a small badge.
  const animateAll = mode === 'avatar' && currentView === 'animated' && !q;

  const libTabs: { id: LibTab; label: string; icon: React.ReactNode }[] = [
    { id: 'recent', label: 'Recent', icon: <Clock className="size-4" /> },
    { id: 'favourites', label: 'Favourites', icon: <Star className="size-4" /> },
    ...(library
      ? STICKER_PACKS.map((p) => ({
          id: p.id as LibTab,
          label: p.name,
          icon: <span aria-hidden>{p.icon}</span>,
        }))
      : []),
  ];
  const avatarTabs: { id: AvatarView; label: string; icon: React.ReactNode }[] = [
    { id: 'recent', label: 'Recent', icon: <Clock className="size-3.5" /> },
    { id: 'favourites', label: 'Favourites', icon: <Star className="size-3.5" /> },
    { id: 'trending', label: 'Trending', icon: <TrendingUp className="size-3.5" /> },
    { id: 'all', label: 'All', icon: <LayoutGrid className="size-3.5" /> },
    { id: 'animated', label: 'Animated', icon: <Play className="size-3.5" /> },
  ];
  const searches = prefs.searches ?? [];

  const grid = (list: string[], label?: string) => (
    <ul
      aria-label={label}
      className="grid grid-cols-3 gap-2 p-0.5 sm:grid-cols-4"
      data-testid={
        label ? `sticker-grid-${label.toLowerCase().replace(/\s+/g, '-')}` : 'sticker-grid'
      }
    >
      {list.map((ref) => {
        const fav = prefs.favourites.includes(ref);
        const info = isAvatarRef(ref)
          ? sentSticker({ sticker: avatarId(ref), words: words.trim() || undefined })
          : null;
        const def = info ? null : stickerById(ref);
        const caption = info?.caption ?? def?.caption ?? '';
        return (
          <li key={ref} className="group relative">
            <button
              type="button"
              aria-label={`Send sticker: ${caption}`}
              data-sticker={ref}
              onClick={() => void send(ref)}
              className="w-full rounded-lg border border-border bg-surface-raised p-1 transition hover:-translate-y-0.5 hover:border-accent motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              {info && look ? (
                <AvatarImage
                  spec={look}
                  sticker={info}
                  animate={motion && animateAll ? stickerAnimation(info.id) : 'none'}
                  idPrefix={`pick-${info.id}`}
                  size={112}
                  alt=""
                  lazy
                  className="aspect-square h-auto w-full"
                />
              ) : def ? (
                <StickerArt sticker={def} className="w-full" />
              ) : null}
            </button>
            {info?.motion && !animateAll ? (
              <span
                aria-label="Animated"
                title="Animated"
                className="pointer-events-none absolute bottom-1.5 left-1.5 flex size-5 items-center justify-center rounded-full bg-surface/90 text-accent shadow"
              >
                <Play className="size-3 fill-current" />
              </span>
            ) : null}
            <button
              type="button"
              aria-label={
                fav ? `Remove ${caption} from favourites` : `Add ${caption} to favourites`
              }
              aria-pressed={fav}
              onClick={() => toggleFav(ref)}
              className={cn(
                'absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-surface/90 shadow transition focus-visible:opacity-100',
                fav
                  ? 'text-warning opacity-100'
                  : 'text-text-muted opacity-0 group-hover:opacity-100',
              )}
            >
              <Star className={cn('size-3.5', fav && 'fill-current')} />
            </button>
          </li>
        );
      })}
    </ul>
  );

  const chip = (active: boolean) =>
    cn(
      'flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta font-semibold transition',
      active
        ? 'border-accent bg-accent text-accent-fg'
        : 'border-border bg-surface-raised text-text-muted hover:border-accent hover:text-text',
    );

  const noAvatar = mode === 'avatar' && (!look || !avatarOn);
  const empty = q
    ? 'No stickers match that search. Try “love”, “busy” or “good morning”.'
    : mode === 'avatar'
      ? currentView === 'recent'
        ? 'Avatar stickers you send show up here.'
        : currentView === 'favourites'
          ? 'Star a sticker to keep it here.'
          : 'Loading…'
      : libCurrent === 'recent'
        ? 'Stickers you send show up here.'
        : 'Star a sticker to keep it here.';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={mode === 'avatar' ? 'Avatar reactions' : 'Stickers'}
        description={
          mode === 'avatar'
            ? 'You, in every mood. Star the ones you love.'
            : 'Send a sticker. Star the ones you love.'
        }
        className="w-[min(620px,calc(100vw-2rem))]"
      >
        <div className="flex min-h-0 flex-col gap-3" data-testid="sticker-picker" data-mode={mode}>
          {library ? (
            <div
              role="tablist"
              aria-label="Sticker kind"
              className="flex gap-1 rounded-full bg-surface p-1"
            >
              {(['library', 'avatar'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  data-picker-mode={m}
                  onClick={() => setMode(m)}
                  className={cn(
                    'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full text-small font-semibold transition',
                    mode === m
                      ? 'bg-surface-raised text-text shadow'
                      : 'text-text-muted hover:text-text',
                  )}
                >
                  {m === 'avatar' ? <UserRound className="size-4" /> : <span aria-hidden>🏷️</span>}
                  {m === 'avatar' ? 'My avatar' : 'Stickers'}
                </button>
              ))}
            </div>
          ) : null}
          <label className="flex items-center gap-2 rounded-md border border-border bg-surface px-2">
            <Search className="size-4 text-text-muted" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && q) choose({ stickers: pushStickerSearch(prefs, q) });
              }}
              placeholder={
                mode === 'avatar'
                  ? 'Search reactions: laughing, busy, thank you…'
                  : 'Search stickers'
              }
              aria-label={mode === 'avatar' ? 'Search avatar reactions' : 'Search stickers'}
              data-testid="sticker-search"
              className="h-9 min-w-0 flex-1 bg-transparent text-small outline-none"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="text-text-muted hover:text-text"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </label>
          {mode === 'avatar' && ownWords && !noAvatar ? (
            <label className="flex items-center gap-2 rounded-md border border-border bg-surface px-2">
              <Type className="size-4 text-text-muted" aria-hidden />
              <input
                value={words}
                onChange={(e) => setWords(e.target.value)}
                maxLength={MAX_STICKER_WORDS}
                placeholder={t('Your own words, for example “Welcome, Meera!”')}
                aria-label={t('Your own words')}
                data-testid="sticker-words"
                className="h-9 min-w-0 flex-1 bg-transparent text-small outline-none"
              />
            </label>
          ) : null}
          {!q && mode === 'avatar' && searches.length && look ? (
            <div
              className="flex flex-wrap items-center gap-1.5"
              aria-label="Recent searches"
              data-testid="recent-searches"
            >
              <Clock className="size-3.5 text-text-muted" aria-hidden />
              {searches.map((x) => (
                <button
                  key={x}
                  type="button"
                  onClick={() => setQuery(x)}
                  className="rounded-full bg-surface px-2.5 py-1 text-meta text-text-muted hover:text-text"
                >
                  {x}
                </button>
              ))}
            </div>
          ) : null}
          {q || noAvatar ? null : mode === 'avatar' ? (
            <div className="flex flex-col gap-2">
              <div
                role="tablist"
                aria-label="Avatar reactions"
                className="scroll-fade-x flex gap-1.5 overflow-x-auto pb-0.5"
              >
                {avatarTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={currentView === t.id}
                    data-avatar-tab={t.id}
                    onClick={() => setView(t.id)}
                    className={chip(currentView === t.id)}
                  >
                    {t.icon}
                    {t.label}
                  </button>
                ))}
              </div>
              <div
                role="tablist"
                aria-label="Categories and packs"
                className="scroll-fade-x flex gap-1.5 overflow-x-auto pb-0.5"
              >
                {AVATAR_REACTION_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={currentView === `cat:${c.id}`}
                    data-avatar-tab={`cat:${c.id}`}
                    onClick={() => setView(`cat:${c.id}`)}
                    className={chip(currentView === `cat:${c.id}`)}
                  >
                    <span aria-hidden>{c.icon}</span>
                    {c.name}
                  </button>
                ))}
                <span aria-hidden className="mx-1 w-px shrink-0 bg-border" />
                {AVATAR_STICKER_PACKS.filter((p) => packOk(p.id)).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={currentView === `pack:${p.id}`}
                    data-avatar-tab={`pack:${p.id}`}
                    onClick={() => setView(`pack:${p.id}`)}
                    className={chip(currentView === `pack:${p.id}`)}
                  >
                    <span aria-hidden>{p.icon}</span>
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div
              role="tablist"
              aria-label="Sticker packs"
              className="scroll-fade-x flex gap-1 overflow-x-auto"
            >
              {libTabs.map((t) => (
                <Tooltip key={t.id} content={t.label} side="bottom">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={libCurrent === t.id}
                    aria-label={t.label}
                    data-sticker-tab={t.id}
                    onClick={() => setLibTab(t.id)}
                    className={cn(
                      'flex size-9 shrink-0 items-center justify-center rounded-md text-body transition',
                      libCurrent === t.id
                        ? 'bg-accent/15 text-accent ring-1 ring-accent'
                        : 'text-text-muted hover:bg-surface-raised',
                    )}
                  >
                    {t.icon}
                  </button>
                </Tooltip>
              ))}
            </div>
          )}
          <div className="max-h-[52vh] min-h-48 overflow-y-auto">
            {noAvatar ? (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <p className="text-small text-text-muted">
                  {!avatarOn
                    ? 'Avatar stickers are switched off in this workspace.'
                    : data
                      ? 'Make your avatar first, then send it as stickers in any chat.'
                      : 'Loading your avatar…'}
                </p>
                {avatarOn && data && onCreateAvatar ? (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onCreateAvatar();
                    }}
                    className="rounded-md bg-accent px-4 py-2 text-small font-semibold text-accent-fg"
                  >
                    Create my avatar
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {mostUsed.length ? (
                  <section className="flex flex-col gap-1.5">
                    <h3 className="flex items-center gap-1.5 text-meta font-semibold text-text-muted">
                      <Flame className="size-3.5" /> Most used
                    </h3>
                    {grid(mostUsed, 'Most used')}
                    <h3 className="mt-1 flex items-center gap-1.5 text-meta font-semibold text-text-muted">
                      <Clock className="size-3.5" /> Recently used
                    </h3>
                  </section>
                ) : null}
                {refs.length === 0 ? (
                  <p className="py-8 text-center text-small text-text-muted">{empty}</p>
                ) : (
                  grid(refs)
                )}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Opens the avatar reaction picker from comment boxes (posts, status replies). */
export function AvatarStickerButton({ onClick }: { onClick: () => void }) {
  return (
    <Tooltip content="Avatar reactions" side="top">
      <button
        type="button"
        aria-label="Send an avatar reaction"
        onClick={onClick}
        className="flex size-8 items-center justify-center rounded-sm text-text-muted hover:bg-surface hover:text-text"
        data-testid="avatar-sticker-button"
      >
        <UserRound className="size-4" />
      </button>
    </Tooltip>
  );
}

/** The avatar reaction picker alone (comments): sends `(text, avatarSticker)`. */
export function AvatarStickerDialog({
  open,
  onOpenChange,
  onSend,
  onCreateAvatar,
  ownWords,
}: {
  open: boolean;
  /** See StickerDialog. */
  ownWords?: boolean;
  onOpenChange: (o: boolean) => void;
  onSend: (text: string, sticker: AvatarStickerMessage) => void | Promise<void>;
  onCreateAvatar?: () => void;
}) {
  return (
    <StickerDialog
      open={open}
      onOpenChange={onOpenChange}
      onCreateAvatar={onCreateAvatar}
      mode="avatar-only"
      ownWords={ownWords}
      onSend={(text, choice) =>
        'avatarSticker' in choice ? onSend(text, choice.avatarSticker) : undefined
      }
    />
  );
}

/**
 * A library sticker: a tilted gradient badge with a big emoji and its words, drawn from the
 * shared list (no image files), so it looks the same everywhere and in light or dark.
 */
export function StickerArt({ sticker, className }: { sticker: StickerDef; className?: string }) {
  const c = STICKER_TONE_COLORS[sticker.tone];
  return (
    <div
      className={cn(
        'flex aspect-square flex-col items-center justify-center gap-1 rounded-[22%] p-2',
        className,
      )}
      style={{
        background: `linear-gradient(145deg, ${c.from}, ${c.to})`,
        color: c.text,
        boxShadow: 'inset 0 0 0 3px rgba(255,255,255,0.85), 0 4px 10px rgba(0,0,0,0.18)',
        containerType: 'inline-size',
      }}
    >
      <span aria-hidden className="leading-none" style={{ fontSize: '38cqw' }}>
        {sticker.emoji}
      </span>
      <span
        className="text-center font-extrabold uppercase leading-tight tracking-wide"
        style={{ fontSize: '11cqw', textShadow: '0 1px 2px rgba(0,0,0,0.25)' }}
      >
        {sticker.caption}
      </span>
    </div>
  );
}

/** A library sticker message in the timeline: no bubble, like avatar stickers. */
export function StickerView({
  sticker,
  pending,
  className,
}: {
  sticker: StickerDef;
  pending?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn('w-32 -rotate-2', pending && 'opacity-70', className)}
      data-testid="library-sticker"
      role="img"
      aria-label={`Sticker: ${sticker.caption}`}
    >
      <StickerArt sticker={sticker} />
    </div>
  );
}

/** A sticker message in the timeline: the look it was sent with, no bubble. */
export function AvatarStickerView({
  sticker,
  pending,
  className,
}: {
  sticker: AvatarStickerMessage;
  pending?: boolean;
  className?: string;
}) {
  const info = sentSticker(sticker);
  const motion = useAvatarMotion();
  if (!info) return null;
  return (
    <div className={cn('w-40', pending && 'opacity-70', className)} data-testid="avatar-sticker">
      <AvatarImage
        spec={sticker.look as AvatarSpec}
        sticker={info}
        animate={motion ? stickerAnimation(info.id) : 'none'}
        size={160}
        alt={`Avatar sticker: ${info.caption}`}
        className="h-auto w-full drop-shadow-md"
      />
    </div>
  );
}
