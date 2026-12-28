'use client';
import * as React from 'react';
import { Search, X } from 'lucide-react';
import {
  LIVE_REACTIONS,
  LIVE_REACTION_SETS,
  type LiveReaction,
  type StickerSpec,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useCreativeItems, useCreativePrefs, useStickerLibrary } from '@/lib/creative';
import { StickerArt } from '../creative/sticker';
import { stickerTiles, type StickerView } from '../creative/sticker-panel';
import { ReactionArt, useDismiss } from './live-ui';

/** The box above the comment field: reactions or stickers. Closes on Escape or a click outside. */
function Tray({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  useDismiss(true, ref, onClose);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      className="sc-live-in absolute inset-x-0 bottom-full z-30 mb-2 flex max-h-[min(24rem,58dvh)] flex-col overflow-hidden rounded-2xl border border-border bg-surface text-text shadow-2xl"
      data-testid={`live-tray-${label.toLowerCase()}`}
    >
      {children}
    </div>
  );
}

const tabClass = (on: boolean) =>
  cn(
    'shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-accent',
    on ? 'bg-accent text-accent-fg' : 'text-text-muted hover:bg-surface-raised hover:text-text',
  );

/** Quick reactions by mood; "All emoji" opens the whole library. */
export function ReactionTray({
  onPick,
  onAll,
  onClose,
}: {
  onPick: (k: LiveReaction) => void;
  onAll: () => void;
  onClose: () => void;
}) {
  return (
    <Tray label="Reactions" onClose={onClose}>
      <div className="flex items-center gap-1 border-b border-border p-2">
        <p className="flex-1 px-1.5 text-label text-text">Tap as often as you like</p>
        <button
          type="button"
          onClick={onAll}
          className={tabClass(false)}
          data-testid="live-all-emoji"
        >
          All emoji
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close reactions"
          className="grid size-8 place-items-center rounded-full text-text-muted hover:bg-surface-raised"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-2">
        {LIVE_REACTION_SETS.map((set) => (
          <section key={set.id} aria-label={set.label}>
            <h3 className="px-1.5 pb-1 pt-1.5 text-meta font-semibold text-text-muted">
              {set.label}
            </h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(3.1rem,1fr))] gap-1">
              {LIVE_REACTIONS.filter((r) => r.set === set.id).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-label={r.label}
                  title={r.label}
                  onClick={() => onPick(r.id)}
                  className="grid h-12 place-items-center rounded-xl transition-transform hover:scale-110 hover:bg-surface-raised active:scale-90 motion-reduce:transition-none"
                >
                  <ReactionArt kind={r.id} size={32} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Tray>
  );
}

/** The sticker library, your own stickers and the ones you used last. One tap sends. */
export function StickerTray({
  onPick,
  onClose,
}: {
  onPick: (spec: StickerSpec) => void;
  onClose: () => void;
}) {
  const lib = useStickerLibrary(true);
  const { prefs, used } = useCreativePrefs();
  const own = useCreativeItems(true);
  const [recents] = React.useState(() => prefs.recent.some((r) => /^[sm]:/.test(r)));
  const [view, setView] = React.useState<StickerView | null>(recents ? 'recent' : null);
  const [q, setQ] = React.useState('');
  const packs = lib?.STUDIO_STICKER_PACKS ?? [];
  const at = view ?? packs[0]?.id ?? '';
  const typed = React.useDeferredValue(q.trim());
  const tiles = React.useMemo(
    () => (lib && at ? stickerTiles(at, typed, lib, prefs, own.items) : []),
    [lib, at, typed, prefs, own.items],
  );
  return (
    <Tray label="Stickers" onClose={onClose}>
      <label className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Search className="size-4 text-text-subtle" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search stickers"
          aria-label="Search stickers"
          className="min-w-0 flex-1 bg-transparent text-[14px] text-text outline-none placeholder:text-text-subtle"
        />
      </label>
      <div
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-border p-1.5 [scrollbar-width:none]"
        role="group"
        aria-label="Sticker packs"
      >
        {[
          ...(recents ? [{ id: 'recent', name: 'Recent' }] : []),
          ...(own.items?.some((x) => x.kind === 'sticker') ? [{ id: 'mine', name: 'Mine' }] : []),
          ...packs,
        ].map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={!typed && at === p.id}
            onClick={() => {
              setQ('');
              setView(p.id);
            }}
            className={tabClass(!typed && at === p.id)}
          >
            {p.name}
          </button>
        ))}
      </div>
      <ul
        className="grid min-h-40 flex-1 grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-1.5 overflow-y-auto overscroll-contain p-2"
        aria-label="Stickers"
      >
        {tiles.map((t) => (
          <li key={t.ref} className="[content-visibility:auto] [contain-intrinsic-size:auto_80px]">
            <button
              type="button"
              aria-label={`Send ${t.name}`}
              title={t.name}
              onClick={() => {
                used(t.ref);
                onPick(t.spec);
              }}
              className="grid w-full place-items-center rounded-xl p-1 transition-transform hover:scale-105 hover:bg-surface-raised active:scale-95 motion-reduce:transition-none"
            >
              <StickerArt spec={t.spec} size={68} moving={false} />
            </button>
          </li>
        ))}
        {lib && !tiles.length ? (
          <li className="col-span-full py-8 text-center text-label font-normal text-text-muted">
            No stickers found
          </li>
        ) : null}
      </ul>
    </Tray>
  );
}
