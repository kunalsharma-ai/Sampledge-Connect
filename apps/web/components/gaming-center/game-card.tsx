'use client';
import * as React from 'react';
import { Clock, Layers, Play, Star, Users } from 'lucide-react';
import {
  BRAIN_CATEGORY_BY_ID,
  CATEGORY_LOOKS,
  brainGame,
  categoryTitle,
  gameTimeLabel,
  playersLabel,
  playsWithOthers,
  type HubGame,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { CategoryBackdrop } from '../brain/patterns';
import '../brain/brain.css';
import { GameArt, lean, upright } from '../games/game-art';

/** The picture of a game: how it plays, or its arena's own pattern with the game's sign. */
export function CenterArt({ game: g }: { game: HubGame }) {
  const b = brainGame(g.id);
  if (!b) return <GameArt game={g} />;
  return (
    <span
      className="relative grid size-full place-items-center overflow-hidden"
      style={{
        ['--brain-glow' as string]: b.colors[1],
        ['--brain-side' as string]: b.colors[0],
      }}
    >
      <CategoryBackdrop
        cat={BRAIN_CATEGORY_BY_ID[b.arena]}
        animated={false}
        className="absolute inset-0 size-full"
      />
      <span className="sc-brain-block" aria-hidden>
        {g.emoji}
      </span>
    </span>
  );
}

/** One card for every game of both divisions, so the shelves look the same everywhere. */
export const CenterCard = React.memo(function CenterCard({
  game: g,
  onOpen,
  onPlay,
  favourite,
  onFavourite,
  ribbon,
  best,
  wide,
}: {
  game: HubGame;
  /** The game's own screen. */
  onOpen: (g: HubGame) => void;
  /** Starts it at once. */
  onPlay: (g: HubGame) => void;
  favourite: boolean;
  onFavourite: (g: HubGame, on: boolean) => void;
  /** New, #1… */
  ribbon?: string;
  /** Your best result. */
  best?: string;
  /** In a row that scrolls sideways. */
  wide?: boolean;
}) {
  const glow = brainGame(g.id)?.colors[1] ?? CATEGORY_LOOKS[g.category].accent;
  return (
    <article
      className={cn(
        'sc-game-card group relative flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm',
        wide ? 'w-60 shrink-0 snap-start' : 'w-full',
      )}
      style={{ ['--game-glow' as string]: glow }}
      onPointerMove={lean}
      onPointerLeave={upright}
      data-testid={`game-tile-${g.id}`}
    >
      <button
        type="button"
        onClick={() => onOpen(g)}
        className="flex flex-1 flex-col text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
        aria-label={`${g.title}: ${g.blurb}`}
      >
        <span className="relative block h-32 w-full overflow-hidden">
          <CenterArt game={g} />
          <span className="sc-game-shine" aria-hidden />
          <span className="absolute start-2 top-2 max-w-[70%] truncate rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] text-white">
            {categoryTitle(g)}
          </span>
          {ribbon ? (
            <span className="absolute bottom-2 start-2 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-900 shadow">
              {ribbon}
            </span>
          ) : null}
          {playsWithOthers(g) ? (
            <span
              className="absolute bottom-2 end-2 grid size-7 place-items-center rounded-full bg-emerald-600 text-white shadow"
              title="Multiplayer"
            >
              <Users className="size-3.5" aria-hidden />
              <span className="sr-only">Multiplayer</span>
            </span>
          ) : null}
        </span>
        <span className="flex flex-1 flex-col gap-1.5 px-3 pt-3">
          <span className="truncate text-label font-medium text-text">{g.title}</span>
          <span className="line-clamp-2 min-h-[2.6em] text-meta text-text-muted">{g.blurb}</span>
          <span className="mt-auto flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-text-muted [&_svg]:size-3.5">
            <span className="inline-flex items-center gap-1">
              <Users aria-hidden /> {playersLabel(g)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock aria-hidden /> {gameTimeLabel(g)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Layers aria-hidden /> {g.difficulty ? '6 levels' : '1 level'}
            </span>
          </span>
        </span>
      </button>
      <div className="flex items-center gap-2 p-3">
        <button
          type="button"
          onClick={() => onPlay(g)}
          data-testid={`play-${g.id}`}
          aria-label={`Play ${g.title} now`}
          className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-label font-medium text-accent-fg transition hover:brightness-110 active:scale-[0.98]"
        >
          <Play className="size-3.5" aria-hidden /> Play now
        </button>
        {best ? (
          <span
            className="max-w-[45%] truncate text-[12px] text-text-muted"
            title={`Best: ${best}`}
          >
            Best {best}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => onFavourite(g, !favourite)}
        aria-pressed={favourite}
        aria-label={
          favourite ? `Remove ${g.title} from favourites` : `Add ${g.title} to favourites`
        }
        className="absolute end-2 top-2 grid size-8 place-items-center rounded-full bg-black/50 text-white transition hover:scale-110"
        data-testid={`fav-${g.id}`}
      >
        <Star className={cn('size-4', favourite && 'fill-amber-300 text-amber-300')} />
      </button>
    </article>
  );
});
