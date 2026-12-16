import { AVATAR_STICKERS, avatarStickerText } from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { AvatarArt, useAvatarStudio } from '../../lib/avatar';
import { useWorkspace } from '../../state/AppProvider';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/** Pick an avatar sticker to send in a chat (docs/avatar-studio.md). Queued like any message. */
export default function AvatarStickerPicker() {
  const { conversationId } = useLocalSearchParams<{ conversationId: string }>();
  const { engine } = useWorkspace();
  const c = useTheme().theme.colors;
  const { data, error } = useAvatarStudio();
  const [busy, setBusy] = useState(false);
  const look = data?.avatar ?? null;
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Avatar stickers' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.md }}
        testID="avatar-sticker-picker"
      >
        {error && !data ? <Text tone="danger">{error}</Text> : null}
        {!data && !error ? <Text tone="muted">Loading your avatar…</Text> : null}
        {data && !look ? (
          <View style={{ gap: space.md, alignItems: 'center', paddingVertical: space.xl }}>
            <Text tone="muted" style={{ textAlign: 'center' }}>
              Make your avatar first, then send it as stickers in any chat.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/avatar')}
              style={[styles.btn, { backgroundColor: c.accent }]}
            >
              <Text variant="bodyStrong" style={{ color: c.onAccent }}>
                Create my avatar
              </Text>
            </Pressable>
          </View>
        ) : null}
        {look ? (
          <View style={styles.grid}>
            {AVATAR_STICKERS.map((s) => (
              <Pressable
                key={s.id}
                accessibilityRole="button"
                accessibilityLabel={`Send sticker: ${s.caption}`}
                disabled={busy}
                onPress={async () => {
                  setBusy(true);
                  try {
                    await engine.send(conversationId, avatarStickerText(s.id), {
                      avatarSticker: { sticker: s.id, look },
                    });
                    router.back();
                  } finally {
                    setBusy(false);
                  }
                }}
                style={[styles.tile, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
              >
                <AvatarArt spec={look} sticker={s} size={100} idPrefix={`st${s.id}`} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  tile: { borderWidth: 1, borderRadius: radius.md, padding: 4 },
  btn: { borderRadius: radius.md, paddingHorizontal: 20, paddingVertical: 12 },
});
