'use client';
import * as React from 'react';
import { Smile } from 'lucide-react';
import {
  AVATAR_STICKERS,
  avatarSticker,
  avatarStickerText,
  stickerAnimation,
  type AvatarSpec,
  type AvatarStickerMessage,
} from '@sampledge/contracts';
import { Dialog, DialogContent, cn } from '@sampledge/ui';
import { AvatarImage, useAvatarMotion, useAvatarStudio } from '@/lib/avatar';

/** Composer button: your avatar stickers (docs/avatar-studio.md). */
export function AvatarStickerButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Send an avatar sticker"
      title="Avatar stickers"
      onClick={onClick}
      className="flex size-8 items-center justify-center rounded-sm text-text-muted hover:bg-surface hover:text-text"
      data-testid="avatar-sticker-button"
    >
      <Smile className="size-4" />
    </button>
  );
}

/** Picks a sticker of your own avatar. Without an avatar, offers to make one. */
export function AvatarStickerDialog({
  open,
  onOpenChange,
  onSend,
  onCreateAvatar,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSend: (text: string, sticker: AvatarStickerMessage) => void | Promise<void>;
  onCreateAvatar?: () => void;
}) {
  const { data } = useAvatarStudio();
  const look = data?.avatar ?? null;
  const motion = useAvatarMotion();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Avatar stickers" description="Your avatar, in the mood of the moment.">
        {!data ? (
          <p className="py-6 text-center text-small text-text-muted">Loading your avatar…</p>
        ) : !look ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-small text-text-muted">
              Make your avatar first, then send it as stickers in any chat.
            </p>
            {onCreateAvatar ? (
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onCreateAvatar();
                }}
                className="rounded-md bg-accent px-4 py-2 text-small font-semibold text-accent-fg"
              >
                Create my avatar
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="grid max-h-[60vh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
            {AVATAR_STICKERS.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-label={`Send sticker: ${s.caption}`}
                  onClick={async () => {
                    onOpenChange(false);
                    await onSend(avatarStickerText(s.id), { sticker: s.id, look });
                  }}
                  className="w-full rounded-lg border border-border bg-surface-raised p-1 transition hover:-translate-y-0.5 hover:border-accent motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                >
                  <AvatarImage
                    spec={look}
                    sticker={s}
                    animate={motion ? stickerAnimation(s.id) : 'none'}
                    idPrefix={`pick-${s.id}`}
                    size={112}
                    alt=""
                    className="h-auto w-full"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** A sticker message in the timeline: the look it was sent with, no bubble. */
export function AvatarStickerView({
  sticker,
  pending,
  className,
}: {
  sticker: AvatarStickerMessage;
  pending?: boolean;
  className?: string;
}) {
  const info = avatarSticker(sticker.sticker);
  const motion = useAvatarMotion();
  if (!info) return null;
  return (
    <div className={cn('w-40', pending && 'opacity-70', className)} data-testid="avatar-sticker">
      <AvatarImage
        spec={sticker.look as AvatarSpec}
        sticker={info}
        animate={motion ? stickerAnimation(info.id) : 'none'}
        size={160}
        alt={`Avatar sticker: ${info.caption}`}
        className="h-auto w-full drop-shadow-md"
      />
    </div>
  );
}
