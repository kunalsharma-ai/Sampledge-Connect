'use client';
import * as React from 'react';
import { Clock, Search, Star, UserRound } from 'lucide-react';
import {
  AVATAR_STICKERS,
  STICKERS,
  STICKER_PACKS,
  STICKER_TONE_COLORS,
  avatarSticker,
  avatarStickerText,
  featureUsable,
  pushRecentSticker,
  searchStickers,
  stickerAnimation,
  stickerById,
  stickerText,
  toggleFavouriteSticker,
  type AvatarSpec,
  type AvatarStickerMessage,
  type StickerDef,
  type StickerMessage,
  type StickerPrefs,
} from '@sampledge/contracts';
import { Dialog, DialogContent, Tooltip, cn } from '@sampledge/ui';
import { AvatarImage, useAvatarMotion, useAvatarStudio } from '@/lib/avatar';
import { useAppearance } from '@/lib/appearance';
import { useMyEntitlements } from '@/components/plans/usage';

type Tab = 'recent' | 'favourites' | 'avatar' | (typeof STICKER_PACKS)[number]['id'];
const AVATAR_PREFIX = 'avatar:';
const EMPTY_PREFS: StickerPrefs = { recent: [], favourites: [] };

/** What the picker sends: a library sticker or one of your avatar. */
export type StickerChoice = { sticker: StickerMessage } | { avatarSticker: AvatarStickerMessage };

/**
 * The one sticker picker (composer → Stickers): Recent, Favourites, the built-in packs, your
 * avatar, and search across them. Recents and favourites are part of your appearance, so they
 * follow you to every device and queue offline. The library hides when your plan or workspace
 * switched stickers off (`messaging.stickers`); avatar stickers stay.
 */
export function StickerDialog({
  open,
  onOpenChange,
  onSend,
  onCreateAvatar,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSend: (text: string, choice: StickerChoice) => void | Promise<void>;
  onCreateAvatar?: () => void;
}) {
  const { data } = useAvatarStudio();
  const look = data?.avatar ?? null;
  const motion = useAvatarMotion();
  const rights = useMyEntitlements({ skipUsage: true });
  const library = !rights || featureUsable(rights, 'messaging.stickers');
  const { appearance, choose } = useAppearance();
  const prefs = appearance.stickers ?? EMPTY_PREFS;
  const [query, setQuery] = React.useState('');
  const [tab, setTab] = React.useState<Tab | null>(null);
  const current: Tab = tab ?? (prefs.recent.length ? 'recent' : library ? 'office' : 'avatar');

  React.useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const usable = (ref: string) =>
    ref.startsWith(AVATAR_PREFIX)
      ? !!look && !!avatarSticker(ref.slice(AVATAR_PREFIX.length))
      : library && !!stickerById(ref);

  const send = async (ref: string) => {
    onOpenChange(false);
    choose({ stickers: pushRecentSticker(prefs, ref) });
    if (ref.startsWith(AVATAR_PREFIX)) {
      const id = ref.slice(AVATAR_PREFIX.length);
      if (look) await onSend(avatarStickerText(id), { avatarSticker: { sticker: id, look } });
    } else await onSend(stickerText(ref), { sticker: { id: ref } });
  };
  const toggleFav = (ref: string) => choose({ stickers: toggleFavouriteSticker(prefs, ref) });

  const q = query.trim().toLowerCase();
  const refs: string[] = q
    ? [
        ...(library ? searchStickers(q).map((x) => x.id) : []),
        ...(look
          ? AVATAR_STICKERS.filter((x) => x.caption.toLowerCase().includes(q)).map(
              (x) => AVATAR_PREFIX + x.id,
            )
          : []),
      ]
    : current === 'recent'
      ? prefs.recent.filter(usable)
      : current === 'favourites'
        ? prefs.favourites.filter(usable)
        : current === 'avatar'
          ? look
            ? AVATAR_STICKERS.map((x) => AVATAR_PREFIX + x.id)
            : []
          : STICKERS.filter((x) => x.pack === current).map((x) => x.id);

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'recent', label: 'Recent', icon: <Clock className="size-4" /> },
    { id: 'favourites', label: 'Favourites', icon: <Star className="size-4" /> },
    ...(library
      ? STICKER_PACKS.map((p) => ({
          id: p.id as Tab,
          label: p.name,
          icon: <span aria-hidden>{p.icon}</span>,
        }))
      : []),
    { id: 'avatar', label: 'My avatar', icon: <UserRound className="size-4" /> },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Stickers" description="Send a sticker. Star the ones you love.">
        <div className="flex flex-col gap-3" data-testid="sticker-picker">
          <label className="flex items-center gap-2 rounded-md border border-border bg-surface px-2">
            <Search className="size-4 text-text-muted" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search stickers"
              aria-label="Search stickers"
              data-testid="sticker-search"
              className="h-9 min-w-0 flex-1 bg-transparent text-small outline-none"
            />
          </label>
          {q ? null : (
            <div
              role="tablist"
              aria-label="Sticker packs"
              className="scroll-fade-x flex gap-1 overflow-x-auto"
            >
              {tabs.map((t) => (
                <Tooltip key={t.id} content={t.label} side="bottom">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={current === t.id}
                    aria-label={t.label}
                    data-sticker-tab={t.id}
                    onClick={() => setTab(t.id)}
                    className={cn(
                      'flex size-9 shrink-0 items-center justify-center rounded-md text-body transition',
                      current === t.id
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
          {current === 'avatar' && !q && !look ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <p className="text-small text-text-muted">
                {data
                  ? 'Make your avatar first, then send it as stickers in any chat.'
                  : 'Loading your avatar…'}
              </p>
              {data && onCreateAvatar ? (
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
          ) : refs.length === 0 ? (
            <p className="py-8 text-center text-small text-text-muted">
              {q
                ? 'No stickers match that search.'
                : current === 'recent'
                  ? 'Stickers you send show up here.'
                  : 'Star a sticker to keep it here.'}
            </p>
          ) : (
            <ul className="grid max-h-[50vh] grid-cols-3 gap-2 overflow-y-auto p-0.5 sm:grid-cols-4">
              {refs.map((ref) => {
                const fav = prefs.favourites.includes(ref);
                const avatarId = ref.startsWith(AVATAR_PREFIX)
                  ? ref.slice(AVATAR_PREFIX.length)
                  : null;
                const info = avatarId ? avatarSticker(avatarId) : null;
                const def = avatarId ? null : stickerById(ref);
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
                          animate={motion ? stickerAnimation(info.id) : 'none'}
                          idPrefix={`pick-${info.id}`}
                          size={112}
                          alt=""
                          className="h-auto w-full"
                        />
                      ) : def ? (
                        <StickerArt sticker={def} className="w-full" />
                      ) : null}
                    </button>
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
          )}
        </div>
      </DialogContent>
    </Dialog>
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
  const info = avatarSticker(sticker.sticker);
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
