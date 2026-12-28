'use client';
import * as React from 'react';
import { Check, FolderPlus, Star } from 'lucide-react';
import {
  CREATIVE_COLLECTIONS_MAX,
  emojiOfRef,
  emojiRef,
  toggleInCollection,
  type CreativePrefs,
  type EmojiArtStyle,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import type { EmojiLibraryModule } from '@/lib/creative';
import { EmojiArt, PlainEmoji } from './emoji-art';

export interface EmojiPick {
  e: string;
  s: EmojiArtStyle | null;
}

export const newCollectionId = () => Math.random().toString(36).slice(2, 12);

/**
 * The grid every emoji tab uses. Click picks; right-click, long press or Shift+F10 opens the
 * emoji's own card with its skin tones, favourites and collections.
 */
export function EmojiGrid({
  picks,
  lib,
  prefs,
  update,
  onPick,
  empty,
  label,
}: {
  picks: EmojiPick[];
  lib: EmojiLibraryModule;
  prefs: CreativePrefs;
  update: (fn: (p: CreativePrefs) => CreativePrefs) => void;
  onPick: (p: EmojiPick) => void;
  empty?: React.ReactNode;
  label: string;
}) {
  const [card, setCard] = React.useState<{ pick: EmojiPick; x: number; y: number } | null>(null);
  const press = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = React.useRef(false);
  const open = (pick: EmojiPick, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setCard({ pick, x: r.left + r.width / 2, y: r.top });
  };
  if (!picks.length)
    return <div className="py-14 text-center text-label text-text-muted">{empty}</div>;
  return (
    <>
      <ul
        aria-label={label}
        data-testid="emoji-grid"
        className="grid grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))] gap-1 sm:grid-cols-[repeat(auto-fill,minmax(3.9rem,1fr))]"
      >
        {picks.map((p) => {
          const info = lib.libraryEmoji(p.e);
          const name = info?.name ?? p.e;
          const fav = prefs.favourites.includes(emojiRef(p.e, p.s));
          return (
            <li
              key={`${p.s}${p.e}`}
              className="relative [contain-intrinsic-size:4rem] [content-visibility:auto]"
            >
              <button
                type="button"
                aria-label={name}
                title={name}
                data-emoji={p.e}
                onClick={() => {
                  if (held.current) {
                    held.current = false;
                    return;
                  }
                  onPick(p);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  open(p, e.currentTarget);
                }}
                onTouchStart={(e) => {
                  const el = e.currentTarget;
                  held.current = false;
                  press.current = setTimeout(() => {
                    held.current = true;
                    open(p, el);
                  }, 450);
                }}
                onTouchEnd={() => press.current && clearTimeout(press.current)}
                onTouchMove={() => press.current && clearTimeout(press.current)}
                className="sc-emo-tile flex aspect-square w-full items-center justify-center rounded-lg hover:bg-surface-raised focus-visible:bg-surface-raised"
              >
                <span className="sc-emo-lift">
                  {p.s ? (
                    <EmojiArt emoji={p.e} style={p.s} size={44} />
                  ) : (
                    <PlainEmoji emoji={p.e} size={32} />
                  )}
                </span>
              </button>
              {fav ? (
                <Star
                  aria-label="In favourites"
                  className="pointer-events-none absolute right-1 top-1 size-3 fill-current text-warning"
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {card ? (
        <EmojiCard
          {...card}
          lib={lib}
          prefs={prefs}
          update={update}
          onClose={() => setCard(null)}
          onPick={(p) => {
            setCard(null);
            onPick(p);
          }}
        />
      ) : null}
    </>
  );
}

function EmojiCard({
  pick,
  x,
  y,
  lib,
  prefs,
  update,
  onClose,
  onPick,
}: {
  pick: EmojiPick;
  x: number;
  y: number;
  lib: EmojiLibraryModule;
  prefs: CreativePrefs;
  update: (fn: (p: CreativePrefs) => CreativePrefs) => void;
  onClose: () => void;
  onPick: (p: EmojiPick) => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const info = lib.libraryEmoji(pick.e);
  const key = emojiRef(pick.e, pick.s);
  const fav = prefs.favourites.includes(key);
  const [name, setName] = React.useState('');
  // The animated pictures exist in the usual yellow only.
  const tones = info && pick.s !== 'anim' ? [info.e, ...info.tones, ...info.mixedTones] : [];
  React.useEffect(() => {
    ref.current?.focus();
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [onClose]);
  const create = () => {
    const n = name.trim();
    if (!n) return;
    update((p) =>
      p.collections.length >= CREATIVE_COLLECTIONS_MAX
        ? p
        : {
            ...p,
            collections: [...p.collections, { id: newCollectionId(), name: n, refs: [key] }],
          },
    );
    setName('');
  };
  // Fixed inside the dialog, which is itself transformed: place from the dialog's corner.
  const host = document.querySelector('[data-creative-studio]')?.getBoundingClientRect();
  const width = 272;
  const left = Math.max(
    8,
    Math.min(x - (host?.left ?? 0) - width / 2, (host?.width ?? innerWidth) - width - 8),
  );
  const top = y - (host?.top ?? 0);
  const below = top < (host?.height ?? innerHeight) / 2;
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={info?.name ?? pick.e}
      tabIndex={-1}
      data-testid="emoji-card"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
      className="fixed z-20 flex max-h-72 flex-col gap-2 overflow-y-auto rounded-xl border border-border bg-surface-raised p-3 shadow-xl outline-none"
      style={{
        width,
        left,
        ...(below ? { top: top + 64 } : { bottom: (host?.height ?? innerHeight) - top + 6 }),
      }}
    >
      <p className="text-label font-semibold capitalize text-text">{info?.name ?? pick.e}</p>
      {tones.length > 1 ? (
        <div className="flex flex-wrap gap-0.5" aria-label="Skin tones">
          {tones.map((t) => (
            <button
              key={t}
              type="button"
              aria-label={`Use ${t}`}
              onClick={() => onPick({ e: t, s: pick.s })}
              className="flex size-9 items-center justify-center rounded-md hover:bg-surface"
            >
              {pick.s ? (
                <EmojiArt emoji={t} style={pick.s} size={28} />
              ) : (
                <PlainEmoji emoji={t} size={22} />
              )}
            </button>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        aria-pressed={fav}
        onClick={() =>
          update((p) => ({
            ...p,
            favourites: fav
              ? p.favourites.filter((r) => r !== key)
              : [key, ...p.favourites].slice(0, 120),
          }))
        }
        className="flex h-9 items-center gap-2 rounded-md px-2 text-label text-text hover:bg-surface"
      >
        <Star className={cn('size-4', fav && 'fill-current text-warning')} />
        {fav ? 'Remove from favourites' : 'Add to favourites'}
      </button>
      {prefs.collections.map((c) => {
        const on = c.refs.includes(key);
        return (
          <button
            key={c.id}
            type="button"
            role="checkbox"
            aria-checked={on}
            onClick={() => update((p) => toggleInCollection(p, c.id, key))}
            className="flex h-8 items-center gap-2 rounded-md px-2 text-label text-text-muted hover:bg-surface hover:text-text"
          >
            <span
              className={cn(
                'flex size-4 items-center justify-center rounded border border-border-strong',
                on && 'border-accent bg-accent text-accent-fg',
              )}
            >
              {on ? <Check className="size-3" /> : null}
            </span>
            <span className="truncate">{c.name}</span>
          </button>
        );
      })}
      {prefs.collections.length < CREATIVE_COLLECTIONS_MAX ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
          className="flex items-center gap-1.5"
        >
          <input
            value={name}
            maxLength={32}
            onChange={(e) => setName(e.target.value)}
            placeholder="New collection"
            aria-label="New collection name"
            className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-label text-text outline-none focus:border-accent"
          />
          <button
            type="submit"
            aria-label="Create collection"
            disabled={!name.trim()}
            className="flex size-8 items-center justify-center rounded-md text-accent hover:bg-surface disabled:opacity-40"
          >
            <FolderPlus className="size-4" />
          </button>
        </form>
      ) : null}
    </div>
  );
}

/** Turns saved references back into emoji, skipping anything that isn't one. */
export const emojiPicks = (refs: readonly string[]): EmojiPick[] =>
  refs.map(emojiOfRef).filter((x): x is EmojiPick => !!x);
