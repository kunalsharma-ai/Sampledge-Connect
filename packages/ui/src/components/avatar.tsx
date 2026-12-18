'use client';
import * as React from 'react';
import type { PresenceStatus } from '@sampledge/contracts';
import { cn } from '../cn.js';
import { PresenceBadge, presenceLabelOf, usePresence } from './presence.js';

const sizes = {
  xs: 'size-6 text-[10px]',
  sm: 'size-8 text-meta',
  md: 'size-10 text-label',
  lg: 'size-14 text-h3',
} as const;

function hashHue(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts[0]![0] ?? '') + (parts.length > 1 ? (parts.at(-1)![0] ?? '') : '')).toUpperCase();
}

export interface AvatarProps {
  name: string;
  src?: string | null;
  size?: keyof typeof sizes;
  /**
   * Show this person's live presence badge (read from the app's PresenceProvider). Ignored when
   * `presence` is given. Leave out for things that aren't people (channels, communities).
   */
  userId?: string | null;
  /** Explicit badge (null = none), e.g. your own avatar or a design sample. */
  presence?: PresenceStatus | null;
  /** Tooltip / spoken label for the badge (defaults to the status name). */
  presenceLabel?: string | null;
  className?: string;
}

export function Avatar({
  name,
  src,
  size = 'md',
  userId,
  presence,
  presenceLabel,
  className,
}: AvatarProps) {
  const hue = hashHue(name);
  const live = usePresence(presence === undefined ? userId : null);
  const status = presence === undefined ? (live?.status ?? null) : presence;
  const label = presenceLabel ?? (presence === undefined && live ? presenceLabelOf(live) : null);
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 select-none rounded-full align-middle',
        className,
      )}
    >
      <span
        className={cn(
          'inline-flex items-center justify-center overflow-hidden rounded-full font-semibold text-white',
          sizes[size],
        )}
        style={
          src
            ? undefined
            : {
                backgroundImage: `linear-gradient(135deg, hsl(${hue} 62% 52%), hsl(${(hue + 40) % 360} 58% 42%))`,
              }
        }
      >
        {src ? (
          <img src={src} alt="" className="block size-full object-cover" />
        ) : (
          <span aria-hidden>{initials(name)}</span>
        )}
        <span className="sr-only">{name}</span>
      </span>
      {status ? (
        <PresenceBadge
          status={status}
          label={label}
          size={size === 'lg' ? 'lg' : size === 'md' ? 'md' : size === 'xs' ? 'xs' : 'sm'}
          className="absolute -bottom-0.5 -right-0.5 ring-2 ring-surface"
        />
      ) : null}
    </span>
  );
}

export interface AvatarStackPerson {
  id: string;
  name: string;
  src?: string | null;
}

/**
 * Overlapping faces (“3 people” rows, assignees, new friends). The one stack for the app:
 * every face gets a ring in the surface colour so neighbours stay separate, presence badges
 * are left out (they would sit on top of the next face), and a "+N" chip counts the rest.
 */
export function AvatarStack({
  people,
  max = 3,
  size = 'sm',
  ringClassName = 'ring-surface',
  className,
}: {
  people: AvatarStackPerson[];
  max?: number;
  size?: keyof typeof sizes;
  /** Ring colour class that matches the background behind the stack. */
  ringClassName?: string;
  className?: string;
}) {
  if (!people.length) return null;
  const rest = people.length - max;
  return (
    <span
      className={cn('flex shrink-0 items-center', className)}
      title={people.map((p) => p.name).join(', ')}
    >
      {people.slice(0, max).map((p, i) => (
        <Avatar
          key={p.id}
          name={p.name}
          src={p.src}
          size={size}
          presence={null}
          className={cn('ring-2', ringClassName, i > 0 && (size === 'xs' ? '-ms-1.5' : '-ms-2'))}
        />
      ))}
      {rest > 0 ? (
        <span
          className={cn(
            '-ms-2 inline-flex items-center justify-center rounded-full bg-surface-raised px-1 font-semibold text-text-muted ring-2',
            ringClassName,
            sizes[size],
            'w-auto min-w-[1.5rem] text-[10px]',
          )}
        >
          +{rest}
        </span>
      ) : null}
    </span>
  );
}
