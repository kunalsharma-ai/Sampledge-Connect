import { Ionicons } from '@expo/vector-icons';
import {
  MAX_FORWARD_TARGETS,
  MAX_STICKER_WORDS,
  avatarSticker,
  avatarStickerText,
  sentSticker,
  stickerAnimation,
} from '@sampledge/contracts';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { AvatarArt, useAvatarMotion, useAvatarStudio } from '../../lib/avatar';
import { forwardTargets } from '../../lib/forward';
import { useWorkspace } from '../../state/AppProvider';
import { chatLabel, useConversations, usePeople } from '../../state/hooks';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** One greeting with your avatar, with your own words if you like, into chats and groups. */
function AvatarGreeting() {
  const id = useLocalSearchParams<{ sticker: string }>().sticker;
  const c = useTheme().theme.colors;
  const { engine, selfId } = useWorkspace();
  const nameOf = usePeople();
  const { conversations } = useConversations();
  const look = useAvatarStudio().data?.avatar ?? null;
  const motion = useAvatarMotion();
  const [text, setText] = useState('');
  const [filter, setFilter] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const words = text.trim() || undefined;
  const info = avatarSticker(id);
  const shown = info && (sentSticker({ sticker: info.id as never, words }) ?? info);
  const targets = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return forwardTargets({ conversationId: '', allowForwarding: true }, conversations).filter(
      (x) => !q || chatLabel(x, nameOf, selfId).toLowerCase().includes(q),
    );
  }, [conversations, filter, nameOf, selfId]);

  const send = async () => {
    if (!look || !info) return;
    setBusy(true);
    setError(null);
    try {
      for (const to of picked)
        await engine.send(to, avatarStickerText(info.id, words), {
          avatarSticker: { sticker: info.id as never, look, ...(words ? { words } : {}) },
        });
      router.back();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const field = [
    styles.field,
    { color: c.text, backgroundColor: c.surfaceRaised, borderColor: c.border },
  ];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Send a greeting' }} />
      <FlatList
        data={targets}
        keyExtractor={(x) => x.conversationId}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, gap: 2 }}
        ListHeaderComponent={
          <View style={{ gap: space.md, paddingBottom: space.sm }}>
            <View style={[styles.stage, { backgroundColor: c.surfaceRaised }]}>
              {look && shown ? (
                <AvatarArt
                  spec={look}
                  sticker={shown}
                  size={210}
                  idPrefix="greet"
                  animate={motion ? stickerAnimation(shown.id) : 'none'}
                  label={shown.caption}
                />
              ) : null}
            </View>
            <TextInput
              value={text}
              onChangeText={setText}
              maxLength={MAX_STICKER_WORDS}
              placeholder={`Your own words (optional), like “${info?.caption ?? ''}”`}
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Your own words"
              testID="greeting-words"
              style={field}
            />
            <TextInput
              value={filter}
              onChangeText={setFilter}
              placeholder="Find a conversation"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Find a conversation"
              autoCorrect={false}
              style={field}
            />
          </View>
        }
        ListEmptyComponent={<Text tone="muted">No conversations match</Text>}
        renderItem={({ item: x }) => {
          const on = picked.includes(x.conversationId);
          const off = !on && picked.length >= MAX_FORWARD_TARGETS;
          return (
            <Pressable
              onPress={() =>
                setPicked((p) =>
                  on ? p.filter((y) => y !== x.conversationId) : [...p, x.conversationId],
                )
              }
              disabled={off}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: off }}
              accessibilityLabel={chatLabel(x, nameOf, selfId)}
              style={[
                styles.row,
                { opacity: off ? 0.45 : 1 },
                on && { backgroundColor: alpha(c.accent, 0.12) },
              ]}
            >
              <Text numberOfLines={1} style={{ flex: 1 }}>
                {chatLabel(x, nameOf, selfId)}
              </Text>
              <Ionicons
                name={on ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={on ? c.accent : c.textSubtle}
              />
            </Pressable>
          );
        }}
      />
      <View style={[styles.footer, { borderTopColor: c.border, backgroundColor: c.surface }]}>
        {error ? (
          <Text variant="meta" tone="danger">
            {error}
          </Text>
        ) : null}
        <Button
          icon="paper-plane"
          title={picked.length > 1 ? `Send to ${picked.length}` : 'Send'}
          onPress={() => void send()}
          disabled={!picked.length || busy || !look || !info}
          busy={busy}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center', borderRadius: radius.lg, padding: space.sm },
  field: {
    fontWeight: weights.regular,
    fontSize: 16,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  footer: { padding: space.lg, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
});

export default withSection('avatar', AvatarGreeting);
