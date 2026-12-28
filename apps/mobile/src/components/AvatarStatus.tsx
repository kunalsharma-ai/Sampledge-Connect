import {
  avatarStatusInfo,
  avatarStatusSticker,
  shownAvatarStatus,
  stickerAnimation,
} from '@sampledge/contracts';
import { StyleSheet, View } from 'react-native';
import { AvatarArt, useAvatarMotion, usePublicAvatarLookup } from '../lib/avatar';
import { usePresence } from '../state/hooks';
import { useTheme } from '../theme/ThemeProvider';
import { AccountStatusTag } from './safety/AccountStatus';
import { Text } from './Text';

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
  size = 24,
}: {
  userId: string | null | undefined;
  size?: number;
}) {
  const shown = useShownAvatar(userId);
  // Beside every name in a list: also whether SampConnect restricted the account.
  if (!shown || !shown.pub.inLists) return <AccountStatusTag userId={userId} />;
  const label = shown.info ? `Avatar: ${shown.info.label}` : 'Avatar';
  return (
    <>
      <AccountStatusTag userId={userId} />
      <View testID="avatar-name-badge" style={{ width: size, height: size }}>
        <AvatarArt
          spec={shown.spec}
          sticker={avatarStatusSticker(shown.status)}
          caption={false}
          size={size}
          label={label}
          idPrefix={`nb${userId}`}
        />
      </View>
    </>
  );
}

/** The status avatar on a profile: their avatar in the status pose, with the status beside it. */
export function StatusAvatarCard({ userId }: { userId: string | null | undefined }) {
  const shown = useShownAvatar(userId);
  const motion = useAvatarMotion();
  const { theme } = useTheme();
  if (!shown?.info) return null;
  return (
    <View
      testID="status-avatar-card"
      style={[
        styles.card,
        { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceRaised },
      ]}
    >
      <AvatarArt
        spec={shown.spec}
        sticker={avatarStatusSticker(shown.status)}
        caption={false}
        size={64}
        label={`Avatar: ${shown.info.label}`}
        animate={motion ? stickerAnimation(shown.info.sticker) : 'none'}
        idPrefix={`sc${userId}`}
      />
      <View style={{ flexShrink: 1 }}>
        <Text variant="meta" tone="subtle">
          Status avatar
        </Text>
        <Text variant="bodyStrong">
          {shown.info.emoji} {shown.info.label}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    alignSelf: 'flex-start',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    padding: 8,
    paddingRight: 16,
    marginTop: 12,
  },
});
