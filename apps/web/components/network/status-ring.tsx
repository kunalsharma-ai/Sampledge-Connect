'use client';
import * as React from 'react';
import { Clapperboard, Image as ImageIcon, Layers, Lock, Mic, Type } from 'lucide-react';
import {
  STATUS_RING_LABEL,
  statusRingKind,
  statusRingSegments,
  type NetworkStatus,
  type StatusRingKind,
} from '@sampledge/contracts';
import { STATUS_RINGS, statusRingConic } from '@sampledge/design-tokens';
import { cn } from '@sampledge/ui';

export const RING_ICON: Record<StatusRingKind, typeof Mic> = {
  image: ImageIcon,
  video: Clapperboard,
  text: Type,
  audio: Mic,
  mixed: Layers,
  private: Lock,
};

export const ringGradient = (tone: StatusRingKind, angle = 135) =>
  `linear-gradient(${angle}deg, ${STATUS_RINGS[tone].stops.join(', ')})`;

/** A small pill: the status type's icon and name in its ring colours ("🔒 Private"). */
export function RingChip({ tone, className }: { tone: StatusRingKind; className?: string }) {
  const Icon = RING_ICON[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm',
        className,
      )}
      style={{ background: ringGradient(tone) }}
    >
      <Icon className="size-3" aria-hidden />
      {STATUS_RINGS[tone].label}
    </span>
  );
}

const BADGE = {
  sm: 'size-4 [&>svg]:size-2.5',
  md: 'size-5 [&>svg]:size-3',
  lg: 'size-6 [&>svg]:size-3.5',
};

/**
 * The status ring around a photo. One segment per status (WhatsApp style), each in its type's
 * gradient, grey once seen; a full gradient ring for one status. Unseen rings glow softly and
 * a single-colour ring slowly turns (not when the person prefers reduced motion). A badge at
 * the bottom left shows the type's icon, so colour is never the only cue.
 */
export function StatusRing({
  statuses,
  size = 'lg',
  children,
  badge = true,
  className,
}: {
  statuses: readonly Pick<NetworkStatus, 'kind' | 'private' | 'viewedByMe'>[];
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
  badge?: boolean;
  className?: string;
}) {
  const tone = statusRingKind(statuses);
  const segments = statusRingSegments(statuses).map((s) => ({ tone: s.ring, seen: s.seen }));
  const unseen = statuses.some((s) => !s.viewedByMe);
  if (!tone) return <span className={cn('relative inline-flex', className)}>{children}</span>;
  const Icon = RING_ICON[tone];
  const pad = size === 'sm' ? 'p-[2px]' : 'p-[3px]';
  return (
    <span
      className={cn('relative inline-flex rounded-full', pad, className)}
      data-ring={unseen ? 'unseen' : 'seen'}
      data-ring-kind={tone}
      title={`${STATUS_RINGS[tone].label} status${unseen ? ', new' : ''}`}
    >
      <span
        aria-hidden
        className={cn(
          'absolute inset-0 rounded-full',
          unseen && segments.length === 1 && 'motion-safe:animate-[spin_9s_linear_infinite]',
        )}
        style={{
          background: statusRingConic(segments),
          boxShadow: unseen ? `0 0 14px ${STATUS_RINGS[tone].glow}` : undefined,
        }}
      />
      {unseen ? (
        <span
          aria-hidden
          className="absolute inset-[-3px] rounded-full opacity-60 motion-safe:animate-[sc-ring-pulse_2.8s_ease-in-out_infinite]"
          style={{ boxShadow: `0 0 18px 2px ${STATUS_RINGS[tone].glow}` }}
        />
      ) : null}
      <span
        className={cn('relative flex rounded-full bg-bg', size === 'sm' ? 'p-[1.5px]' : 'p-[2px]')}
      >
        {children}
      </span>
      {badge ? (
        <span
          aria-hidden
          className={cn(
            'absolute -bottom-0.5 -left-0.5 grid place-items-center rounded-full border-2 border-bg text-white shadow',
            BADGE[size],
            !unseen && 'opacity-80 grayscale-[35%]',
          )}
          style={{ background: ringGradient(tone) }}
        >
          <Icon />
        </span>
      ) : null}
    </span>
  );
}

/** Screen-reader words for a person's ring: "3 new, private status". */
export function ringLabel(
  statuses: readonly Pick<NetworkStatus, 'kind' | 'private' | 'viewedByMe'>[],
) {
  const tone = statusRingKind(statuses);
  const unseen = statuses.filter((s) => !s.viewedByMe).length;
  return `${unseen ? `${unseen} new` : 'viewed'}${tone ? `, ${STATUS_RING_LABEL[tone]}` : ''}`;
}
