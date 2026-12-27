'use client';
/** 3D or 2D, picture quality, music and movement, picked before a game (docs/games-hub.md → 3D and 2D). */
import * as React from 'react';
import { Box, Music, Square } from 'lucide-react';
import { GAMES_WITH_3D, getLook, onLook, setLook } from '@sampledge/game-boards/look';
import { cn } from '@sampledge/ui';

const server = getLook;
export const useGameLook = () => React.useSyncExternalStore(onLook, getLook, server);
export const has3d = (id: string) => GAMES_WITH_3D.includes(id);

export function LookPicker({ gameId }: { gameId: string }) {
  const look = useGameLook();
  if (!has3d(gameId)) return null;
  const pill = (on: boolean) =>
    cn(
      'flex items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-label font-semibold transition',
      on ? 'border-accent bg-accent-soft' : 'border-border hover:border-accent',
    );
  return (
    <div data-testid="look-picker">
      <div className="mb-1.5 text-label font-semibold">Picture</div>
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['3d', '3D', Box],
            ['2d', '2D', Square],
          ] as const
        ).map(([v, name, Icon]) => (
          <button
            key={v}
            type="button"
            aria-pressed={look.view === v}
            className={pill(look.view === v)}
            onClick={() => setLook({ view: v })}
            data-testid={`look-${v}`}
          >
            <Icon className="size-4" /> {name}
          </button>
        ))}
        {look.view === '3d' ? (
          <label className="flex items-center gap-2 text-label text-text-muted">
            Quality
            <select
              value={look.quality}
              onChange={(e) => setLook({ quality: e.target.value as typeof look.quality })}
              className="h-9 rounded-lg border border-border bg-surface px-2 text-text"
            >
              <option value="auto">Auto</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
        ) : null}
        <button
          type="button"
          aria-pressed={look.music}
          className={pill(look.music)}
          onClick={() => setLook({ music: !look.music })}
        >
          <Music className="size-4" /> Music
        </button>
      </div>
      <p className="mt-1 text-meta text-text-muted">
        Same game and points in both. Choose 2D on a slower device. You can switch while you play.
      </p>
    </div>
  );
}
