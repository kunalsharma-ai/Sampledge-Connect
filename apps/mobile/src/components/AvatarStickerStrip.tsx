import {
  AVATAR_STICKERS,
  avatarSticker,
  avatarStickerText,
  stickerAnimation,
  type AvatarStickerMessage,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AvatarArt, useAvatarMotion, useAvatarStudio } from '../lib/avatar';
import { radius, space } from '../theme/themes';
import { Text } from './Text';

/**
 * A row of your avatar stickers to drop into a comment or status reply
 * (docs/avatar-studio.md). The text sent is the sticker's caption.
 */
export function AvatarStickerStrip({
  onPick,
  dark,
}: {
  onPick: (text: string, sticker: AvatarStickerMessage) => void;
  dark?: boolean;
}) {
  const { data } = useAvatarStudio();
  const look = data?.avatar ?? null;
  if (!data) return null;
  if (!look)
    return (
      <Pressable accessibilityRole="button" onPress={() => router.push('/avatar')}>
        <Text variant="meta" style={{ color: dark ? '#fff' : undefined, padding: space.sm }}>
          Make your avatar to send stickers →
        </Text>
      </Pressable>
    );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} testID="avatar-sticker-strip">
      <View style={styles.row}>
        {AVATAR_STICKERS.map((s) => (
          <Pressable
            key={s.id}
            accessibilityRole="button"
            accessibilityLabel={`Send sticker: ${s.caption}`}
            onPress={() => onPick(avatarStickerText(s.id), { sticker: s.id, look })}
            style={[
              styles.tile,
              { backgroundColor: dark ? 'rgba(255,255,255,0.1)' : 'rgba(127,127,127,0.12)' },
            ]}
          >
            <AvatarArt spec={look} sticker={s} size={68} idPrefix={`strip${s.id}`} />
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

/** A sticker sent as a comment or reply. */
export function AvatarStickerComment({
  sticker,
  size = 96,
}: {
  sticker: AvatarStickerMessage;
  size?: number;
}) {
  const motion = useAvatarMotion();
  const info = avatarSticker(sticker.sticker);
  if (!info) return null;
  return (
    <AvatarArt
      spec={sticker.look}
      sticker={info}
      size={size}
      animate={motion ? stickerAnimation(info.id) : 'none'}
      label={`Avatar sticker: ${info.caption}`}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6, paddingVertical: 4 },
  tile: { borderRadius: radius.md, padding: 2 },
});
