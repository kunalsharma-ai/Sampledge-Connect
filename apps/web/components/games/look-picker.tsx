'use client';
/** 3D or 2D, picture quality, music and movement, picked before a game (docs/games-hub.md → 3D and 2D). */
import * as React from 'react';
import { Box, Music, Square } from 'lucide-react';
import { getLook, onLook, setLook } from '@sampledge/game-boards/look';
import { cn } from '@sampledge/ui';

const server = getLook;
export const useGameLook = () => React.useSyncExternalStore(onLook, getLook, server);

/** `flat`: the game has one picture, so only the music is a choice. */
export function LookPicker({ flat = false }: { flat?: boolean }) {
  const look = useGameLook();
  const pill = (on: boolean) =>
    cn(
      'flex items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-label font-semibold transition',
      on ? 'border-accent bg-accent-soft' : 'border-border hover:border-accent',
    );
  return (
    <div data-testid="look-picker">
      <div className="mb-1.5 text-label font-medium">{flat ? 'Sound' : 'Picture'}</div>
      <div className="flex flex-wrap items-center gap-2">
        {(flat
          ? []
          : ([
              ['3d', '3D', Box],
              ['2d', '2D', Square],
            ] as const)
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
        {look.view === '3d' && !flat ? (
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
      {flat ? null : (
        <p className="mt-1 text-meta text-text-muted">
          Same game and SampCoins in both. Choose 2D on a slower device. You can switch while you
          play.
        </p>
      )}
    </div>
  );
}

/** The small switch over a game being played: 3D or 2D, and how fine the 3D picture is. */
export function LookSwitch({ className }: { className?: string }) {
  const look = useGameLook();
  return (
    <div
      className={cn('flex items-center gap-1.5', className)}
      role="group"
      aria-label="Picture"
      data-testid="look-switch"
    >
      <div className="flex rounded-full border border-border bg-surface p-0.5">
        {(['3d', '2d'] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={look.view === v}
            onClick={() => setLook({ view: v })}
            className={cn(
              'min-w-9 rounded-full px-2.5 py-1 text-meta font-bold transition',
              look.view === v ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text',
            )}
          >
            {v.toUpperCase()}
          </button>
        ))}
      </div>
      {look.view === '3d' ? (
        <select
          aria-label="3D quality"
          value={look.quality}
          onChange={(e) => setLook({ quality: e.target.value as typeof look.quality })}
          className="h-8 rounded-full border border-border bg-surface px-2 text-meta text-text-muted"
        >
          <option value="auto">Auto</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      ) : null}
    </div>
  );
}
