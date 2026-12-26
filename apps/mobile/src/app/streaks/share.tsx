import { Ionicons } from '@expo/vector-icons';
import { MAX_FORWARD_TARGETS, achievementLink, type AchievementPost } from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { FormInput } from '../../components/calendar/Fields';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import type { LocalConversation } from '../../db/store';
import { useWorkspace } from '../../state/AppProvider';
import { conversationTitle, useConversations, usePeople } from '../../state/hooks';
import { useStreaksApi } from '../../lib/streaks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const ICON: Record<LocalConversation['kind'], keyof typeof Ionicons.glyphMap> = {
  dm: 'person-outline',
  group: 'people-outline',
  channel_public: 'chatbubbles-outline',
  channel_private: 'lock-closed-outline',
  personal: 'bookmark-outline',
};

/**
 * Share an achievement in chats, groups and channels. What is sent is its link: whoever may see
 * it gets a live card (docs/streaks.md → StreakSphere).
 */
function ShareAchievement() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { engine, selfId } = useWorkspace();
  const c = useTheme().theme.colors;
  const nameOf = usePeople();
  const { conversations } = useConversations();
  const api = useStreaksApi();
  const [post, setPost] = useState<AchievementPost | null>(null);
  useEffect(() => void api.post(id).then(setPost, () => undefined), [api, id]);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useMemo(() => {
    const words = q.trim().toLowerCase();
    return conversations
      .map((x) => ({ x, title: conversationTitle(x, nameOf, selfId) }))
      .filter(({ title }) => !words || title.toLowerCase().includes(words));
  }, [conversations, q, nameOf, selfId]);
  const full = picked.length >= MAX_FORWARD_TARGETS;
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = [text.trim(), engine.siteUrl(achievementLink(id))].filter(Boolean).join('\n');
      for (const to of picked) await engine.send(to, body);
      router.back();
    } catch (x) {
      setError((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Share achievement' }} />
      <View style={{ padding: space.lg, gap: space.md }}>
        {post ? (
          <View>
            <Text variant="heading">
              {post.emoji} {post.title}
            </Text>
            <Text variant="meta" tone="muted">
              {post.person.name}. Only people who may see it get the card.
            </Text>
          </View>
        ) : null}
        <FormInput label="Find a conversation" value={q} onChangeText={setQ} autoCorrect={false} />
      </View>
      <FlatList
        data={list}
        keyExtractor={({ x }) => x.conversationId}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.lg, gap: 2 }}
        renderItem={({ item: { x, title } }) => {
          const on = picked.includes(x.conversationId);
          return (
            <Pressable
              onPress={() =>
                setPicked(
                  on ? picked.filter((p) => p !== x.conversationId) : [...picked, x.conversationId],
                )
              }
              disabled={!on && full}
              accessibilityRole="checkbox"
              accessibilityLabel={title}
              accessibilityState={{ checked: on, disabled: !on && full }}
              aria-checked={on}
              style={[
                styles.row,
                {
                  backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
                  opacity: !on && full ? 0.45 : 1,
                },
              ]}
            >
              <Ionicons name={ICON[x.kind]} size={20} color={c.accent} />
              <Text numberOfLines={1} style={{ flex: 1 }}>
                {title}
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
      <View style={[styles.footer, { borderColor: c.border, backgroundColor: c.surface }]}>
        {error ? <Text tone="danger">{error}</Text> : null}
        <FormInput
          label="Add a message (optional)"
          value={text}
          onChangeText={setText}
          maxLength={1000}
        />
        <Button
          title={picked.length > 1 ? `Share in ${picked.length} conversations` : 'Share'}
          icon="arrow-redo"
          busy={busy}
          disabled={!picked.length}
          onPress={() => void send()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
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

export default withSection('games', ShareAchievement);
