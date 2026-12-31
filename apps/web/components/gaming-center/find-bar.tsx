'use client';
import * as React from 'react';
import { ChevronDown, Swords } from 'lucide-react';
import { anyGameById, type Division } from '@sampledge/contracts';
import { useGamingArena } from '../games/match/arena';
import { ResumeBar } from '../games/match/battle';
import { useFinder } from '../games/match/finder-context';
import { WaitingSpace } from '../waiting-space';

/** Find an opponent, small enough to leave the page to the games. Everything else is in Multiplayer. */
export function FindBar({ division, onMore }: { division: Division; onMore: () => void }) {
  const finder = useFinder();
  const { arena, refused } = useGamingArena(division);
  if (refused) return null;
  if (!finder) return <WaitingSpace className="h-[132px] w-full rounded-2xl sm:h-[76px]" />;
  const saved = finder.lastGame(division);
  const last = saved === undefined ? (arena?.me.lastGame ?? undefined) : saved;
  const g = last ? anyGameById(last) : null;
  return (
    <>
      <ResumeBar section={division} />
      <section
        className="sc-match-stage relative flex flex-wrap items-center gap-3 overflow-hidden rounded-2xl p-3 text-white shadow-md sm:min-h-[76px] sm:px-5"
        aria-label="Find an opponent"
        data-testid="find-opponent-hero"
      >
        <button
          type="button"
          onClick={() =>
            last === undefined
              ? finder.choose(division)
              : void finder.find({ game: last ?? null, section: division })
          }
          disabled={finder.looking}
          className="sc-match-cta inline-flex min-h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-label font-medium sm:gap-2.5 sm:px-6 sm:text-title outline-none transition focus-visible:ring-4 focus-visible:ring-white disabled:opacity-70 sm:flex-none"
          data-testid="find-opponent"
        >
          <Swords className="size-5 shrink-0" />
          {finder.looking ? 'Looking…' : 'Find an opponent'}
        </button>
        <button
          type="button"
          onClick={() => finder.choose(division)}
          className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full bg-white/15 px-4 text-label transition hover:bg-white/25"
          data-testid="find-opponent-game"
        >
          <span className="truncate">
            {last === undefined ? 'Choose a game' : g ? `${g.emoji} ${g.title}` : 'Any game'}
          </span>
          <ChevronDown className="size-4 shrink-0" />
        </button>
        {arena ? (
          <span className="inline-flex items-center gap-2 text-label sm:ms-auto">
            <span
              className={
                arena.online
                  ? 'size-2 rounded-full bg-emerald-400'
                  : 'size-2 rounded-full bg-white/50'
              }
              aria-hidden
            />
            {arena.online === 1 ? '1 other player online' : `${arena.online} other players online`}
          </span>
        ) : null}
        <button
          type="button"
          onClick={onMore}
          className="min-h-9 px-1 text-label underline-offset-4 hover:underline"
          data-testid="open-arena"
        >
          Rooms and players
        </button>
      </section>
    </>
  );
}
