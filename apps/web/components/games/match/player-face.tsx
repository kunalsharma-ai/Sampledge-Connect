'use client';
import * as React from 'react';
import type { PlayerAvatar, PlayerRecord } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { AvatarImage } from '@/lib/avatar';

/**
 * How a player looks to people who may not know them (docs/multiplayer.md → Player cards): their
 * photo if they switched it on, the avatar they made, or one drawn from their player id. Never a
 * link to a profile.
 */
export function PlayerFace({
  avatar,
  name,
  size = 48,
  className,
}: {
  avatar: PlayerAvatar;
  name: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-grid shrink-0 place-items-center overflow-hidden rounded-full shadow-md ring-2 ring-white/70',
        className,
      )}
      style={{
        width: size,
        height: size,
        backgroundImage: `linear-gradient(135deg, ${avatar.from}, ${avatar.to})`,
      }}
      data-testid="player-face"
    >
      {avatar.photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatar.photo} alt={name} className="size-full object-cover" draggable={false} />
      ) : avatar.spec ? (
        <AvatarImage spec={avatar.spec} size={size} alt={name} className="size-full" />
      ) : (
        <span role="img" aria-label={name} style={{ fontSize: size * 0.56, lineHeight: 1 }}>
          {avatar.emoji}
        </span>
      )}
    </span>
  );
}

/** "12 wins · 60%", or that they are new to this game. */
export function recordLine(r: PlayerRecord): string {
  if (!r.played) return 'New to this game';
  return `${r.wins} win${r.wins === 1 ? '' : 's'} · ${Math.round((r.wins / r.played) * 100)}% of ${r.played}`;
}
