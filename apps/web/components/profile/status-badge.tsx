'use client';
import * as React from 'react';
import {
  BadgeCheck,
  BriefcaseBusiness,
  Handshake,
  Laptop,
  Megaphone,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import {
  BADGE_COLORS,
  type BadgeMeaning,
  type ShownAttribute,
  type ShownBadge,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

const ICON: Partial<Record<BadgeMeaning, LucideIcon>> = {
  hiring: Megaphone,
  open_to_work: BriefcaseBusiness,
  freelance: Laptop,
  consulting: Handshake,
  collaboration: Handshake,
  partnership: Handshake,
  networking: Handshake,
};

export const badgeGradient = (color: ShownBadge['color']) =>
  `linear-gradient(120deg, ${BADGE_COLORS[color].from}, ${BADGE_COLORS[color].to})`;

/** The ring around the photo that goes with a badge in the `ring` style. */
export const badgeRing = (b: ShownBadge | null | undefined) =>
  b?.style === 'ring' ? badgeGradient(b.color) : null;

/** "Hiring", "Open to work": it stands below a photo, never on it (docs/profiles.md). */
export function StatusBadge({
  badge,
  small,
  className,
}: {
  badge: ShownBadge;
  small?: boolean;
  className?: string;
}) {
  const Icon = badge.meanings.map((m) => ICON[m]).find(Boolean) ?? Sparkles;
  const { from } = BADGE_COLORS[badge.color];
  const outline = badge.style === 'outline';
  const ribbon = badge.style === 'ribbon';
  return (
    <span
      data-testid="status-badge"
      data-style={badge.style}
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 font-semibold',
        small ? 'min-h-6 px-2.5 text-[11.5px]' : 'min-h-7 px-3 text-[12.5px]',
        ribbon ? (small ? 'px-4' : 'px-5') : 'rounded-full',
        outline ? 'border-2 bg-surface text-text' : 'text-white',
        className,
      )}
      style={
        outline
          ? { borderColor: from }
          : {
              backgroundImage: badgeGradient(badge.color),
              ...(ribbon
                ? {
                    clipPath:
                      'polygon(0 0, 100% 0, calc(100% - 9px) 50%, 100% 100%, 0 100%, 9px 50%)',
                  }
                : {}),
            }
      }
    >
      <Icon className={cn('shrink-0', small ? 'size-3' : 'size-3.5')} aria-hidden />
      <span className="min-w-0 break-words py-0.5 leading-4">{badge.text}</span>
    </span>
  );
}

/** Who somebody is in a few words. A title nobody checked says so. */
export function AttributeTags({
  items,
  className,
  max = 7,
}: {
  items: ShownAttribute[];
  className?: string;
  max?: number;
}) {
  if (!items.length) return null;
  return (
    <ul data-testid="attribute-tags" className={cn('flex flex-wrap gap-1.5', className)}>
      {items.slice(0, max).map((a, i) => (
        <li
          key={a.id}
          className={cn(
            'inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-1 text-[12px] leading-4 text-text',
            i === 0 ? 'bg-accent-soft font-semibold' : 'bg-surface-sunken',
          )}
        >
          <span className="min-w-0 break-words">{a.label}</span>
          {a.credential === 'verified' ? (
            <BadgeCheck className="size-3.5 shrink-0 text-accent" role="img" aria-label="Checked" />
          ) : a.credential === 'self_declared' ? (
            <span className="shrink-0 font-normal text-text-muted">self-declared</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
