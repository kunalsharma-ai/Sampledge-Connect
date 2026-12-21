'use client';
import * as React from 'react';
import {
  AVATAR_QUICK_REACTIONS,
  avatarPacksAllowed,
  avatarReactionKey,
  avatarReactionOf,
  featureUsable,
} from '@sampledge/contracts';
import { useMyEntitlements } from '@/components/plans/usage';
import { cn } from '@sampledge/ui';
import { AvatarImage, useAvatarLookup, useAvatarMotion, useAvatarStudio } from '@/lib/avatar';

/**
 * An avatar reaction as one person performs it: their own avatar doing the pose (no caption),
 * or the reaction's emoji when their avatar is hidden from you or they have none.
 * Emoji reactions pass straight through as text.
 */
export function ReactionFace({
  reaction,
  userId,
  size = 20,
  animate = false,
  className,
}: {
  reaction: string;
  /** Whose avatar performs it; omit for the emoji only. */
  userId?: string;
  size?: number;
  /** Play the reaction's motion (still respects the person's motion switch). */
  animate?: boolean;
  className?: string;
}) {
  const sticker = avatarReactionOf(reaction);
  const avatarOf = useAvatarLookup(sticker && userId ? [userId] : []);
  const motion = useAvatarMotion();
  const spec = sticker && userId ? avatarOf(userId) : null;
  if (!sticker)
    return (
      <span className={cn('leading-none', className)} style={{ fontSize: size * 0.72 }}>
        {reaction}
      </span>
    );
  if (!spec)
    return (
      <span
        className={cn('leading-none', className)}
        style={{ fontSize: size * 0.72 }}
        title={sticker.caption}
      >
        {sticker.emoji}
      </span>
    );
  return (
    <AvatarImage
      spec={spec}
      sticker={sticker}
      caption={false}
      size={size}
      alt={sticker.caption}
      animate={animate && motion && sticker.motion ? sticker.motion : 'none'}
      idPrefix={`rx${sticker.id}`}
      className={cn('shrink-0', className)}
    />
  );
}

/**
 * The row of avatar reactions in the quick reaction bar, drawn with your own avatar.
 * Hidden until you have made an avatar (the emoji row is always there).
 */
export function QuickAvatarReactions({
  onReact,
  onMore,
}: {
  onReact: (key: string) => void;
  onMore: () => void;
}) {
  const { data } = useAvatarStudio();
  const rights = useMyEntitlements({ skipUsage: true });
  const look = data?.avatar ?? null;
  // Hidden when the workspace switched avatar reactions off; packs it left out are skipped.
  if (!look || !featureUsable(rights, 'avatar.stickers')) return null;
  const quick = AVATAR_QUICK_REACTIONS.filter((id) =>
    avatarPacksAllowed(rights, avatarReactionOf(avatarReactionKey(id))!.packs),
  );
  return (
    <>
      {quick.map((id) => {
        const s = avatarReactionOf(avatarReactionKey(id))!;
        return (
          <button
            key={id}
            type="button"
            role="menuitem"
            onClick={() => onReact(avatarReactionKey(id))}
            aria-label={`React with your avatar: ${s.caption}`}
            title={s.caption}
            data-testid={`avatar-quick-${id}`}
            className="flex size-9 items-center justify-center rounded-full transition-transform hover:scale-125 hover:bg-surface-raised"
          >
            <AvatarImage
              spec={look}
              sticker={s}
              caption={false}
              size={34}
              alt=""
              idPrefix={`qr${id}`}
            />
          </button>
        );
      })}
      <button
        type="button"
        role="menuitem"
        onClick={onMore}
        aria-label="More avatar reactions"
        title="More avatar reactions"
        data-testid="avatar-quick-more"
        className="flex h-9 items-center justify-center rounded-full px-2 text-meta font-medium text-text-muted hover:bg-surface-raised hover:text-text"
      >
        More
      </button>
    </>
  );
}
