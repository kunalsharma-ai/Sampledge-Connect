import { avatarReactionOf } from '@sampledge/contracts';
import { Text as RNText } from 'react-native';
import { AvatarArt, useAvatarLookup, useAvatarMotion } from '../lib/avatar';

/**
 * An avatar reaction as one person performs it: their own avatar doing the pose (no caption),
 * or the reaction's emoji when their avatar is hidden from you or they have none. Emoji
 * reactions come back as text.
 */
export function ReactionFace({
  reaction,
  userId,
  size = 20,
  animate = false,
}: {
  reaction: string;
  userId?: string;
  size?: number;
  animate?: boolean;
}) {
  const sticker = avatarReactionOf(reaction);
  const avatarOf = useAvatarLookup(sticker && userId ? [userId] : []);
  const motion = useAvatarMotion();
  const spec = sticker && userId ? avatarOf(userId) : null;
  if (!sticker || !spec)
    return (
      <RNText style={{ fontSize: Math.round(size * 0.7) }}>
        {sticker ? sticker.emoji : reaction}
      </RNText>
    );
  return (
    <AvatarArt
      spec={spec}
      sticker={sticker}
      caption={false}
      size={size}
      label={sticker.caption}
      animate={animate && motion && sticker.motion ? sticker.motion : 'none'}
      idPrefix={`rx${sticker.id}`}
    />
  );
}
