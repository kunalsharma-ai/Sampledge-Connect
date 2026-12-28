import {
  AVATAR_STICKERS,
  AVATAR_TRENDING_DEFAULT,
  avatarSticker,
  avatarStickerText,
  sentSticker,
  stickerAnimation,
  type AvatarStickerMessage,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet } from 'react-native';
import { useAppearanceChoice } from '../state/useAppearanceChoice';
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
  const recent = useAppearanceChoice().appearance.stickers?.recent;
  // Your recent avatar reactions first, then popular ones, then the rest (drawn as you scroll).
  const order = useMemo(() => {
    const ids = [
      ...(recent ?? []).filter((r) => r.startsWith('avatar:')).map((r) => r.slice(7)),
      ...AVATAR_TRENDING_DEFAULT,
      ...AVATAR_STICKERS.map((s) => s.id),
    ];
    return [...new Set(ids)].map((id) => avatarSticker(id)).filter((s) => !!s);
  }, [recent]);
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
    <FlatList
      horizontal
      testID="avatar-sticker-strip"
      showsHorizontalScrollIndicator={false}
      data={order}
      keyExtractor={(s) => s.id}
      initialNumToRender={8}
      windowSize={3}
      contentContainerStyle={styles.row}
      renderItem={({ item: s }) => (
        <Pressable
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
      )}
    />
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
  const info = sentSticker(sticker);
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
