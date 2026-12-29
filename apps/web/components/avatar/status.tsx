'use client';
import * as React from 'react';
import {
  avatarStatusInfo,
  avatarStatusSticker,
  shownAvatarStatus,
  stickerAnimation,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { AvatarImage, useAvatarMotion, usePublicAvatarLookup } from '@/lib/avatar';
import { usePresence } from '@/lib/presence';
import { StatusTag } from '../safety/account-status';

/**
 * Someone's avatar and the status it shows (picked, or following their presence badge), with
 * their privacy already applied by the server. null when there is nothing you may see.
 */
export function useShownAvatar(userId: string | null | undefined) {
  const get = usePublicAvatarLookup(userId ? [userId] : []);
  const presence = usePresence(userId ?? null);
  const pub = userId ? get(userId) : null;
  if (!pub?.avatar) return null;
  const status = shownAvatarStatus(pub, presence);
  return { pub, spec: pub.avatar, status, info: avatarStatusInfo(status) };
}

/**
 * A small avatar face next to someone's name in lists (members, People, Contacts, birthdays,
 * team status). It never replaces their photo, and shows only when they allow it.
 */
export function AvatarNameBadge({
  userId,
  size = 26,
  className,
}: {
  userId: string | null | undefined;
  size?: number;
  className?: string;
}) {
  const shown = useShownAvatar(userId);
  // Beside every name in a list: also whether SampConnect restricted the account.
  if (!shown || !shown.pub.inLists) return <StatusTag userId={userId} />;
  const label = shown.info ? `Avatar: ${shown.info.label}` : 'Avatar';
  return (
    <>
      <StatusTag userId={userId} />
      <span
        className={cn('inline-flex shrink-0 align-middle', className)}
        title={label}
        data-testid="avatar-name-badge"
      >
        <AvatarImage
          spec={shown.spec}
          sticker={avatarStatusSticker(shown.status)}
          caption={false}
          size={size}
          alt={label}
          lazy
          className={shown.spec.body3d && !shown.status ? 'rounded-full' : undefined}
        />
      </span>
    </>
  );
}

/** The status avatar on a profile: their avatar in the status pose, with the status underneath. */
export function StatusAvatarCard({
  userId,
  className,
}: {
  userId: string | null | undefined;
  className?: string;
}) {
  const shown = useShownAvatar(userId);
  const motion = useAvatarMotion();
  // Only when there is a status to show: the avatar itself has its own card in the profile.
  if (!shown?.info) return null;
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-2xl border border-border bg-surface-raised p-2 pr-4',
        className,
      )}
      data-testid="status-avatar-card"
    >
      <AvatarImage
        spec={shown.spec}
        sticker={avatarStatusSticker(shown.status)}
        caption={false}
        size={72}
        animate={motion ? stickerAnimation(shown.info.sticker) : 'none'}
        alt={`Avatar: ${shown.info.label}`}
      />
      <div className="min-w-0">
        <div className="text-meta text-text-subtle">Status avatar</div>
        <div className="font-medium">
          {shown.info.emoji} {shown.info.label}
        </div>
      </div>
    </div>
  );
}
