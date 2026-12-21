import { avatarReactionOf, reactionLabel, type MessageReactors } from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { ReactionFace } from '../../components/AvatarReaction';
import { PersonLink } from '../../components/PersonLink';
import { PersonAvatar } from '../../components/Avatar';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { usePeople } from '../../state/hooks';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * Who reacted (Teams style): All plus one tab per emoji, each person with what they picked.
 * Opened by long-pressing a reaction under a message. Updates as people react.
 */
export default function MessageReactions() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, store } = useWorkspace();
  const selfId = useApp().session?.user.userId;
  const nameOf = usePeople();
  const [data, setData] = useState<MessageReactors | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState('all');
  const load = useCallback(
    () =>
      engine.messageReactors(id).then(
        (d) => (setData(d), setError(null)),
        (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
      ),
    [engine, id],
  );
  useEffect(() => {
    void load();
    const off = store.events.on('messages', () => void load());
    return () => void off();
  }, [load, store]);

  const total = data?.reactions.reduce((a, r) => a + r.userIds.length, 0) ?? 0;
  const rows = (data?.reactions ?? [])
    .filter((r) => tab === 'all' || r.emoji === tab)
    .flatMap((r) => r.userIds.map((userId) => ({ userId, emoji: r.emoji })));
  const tabs = [
    { key: 'all', label: `All ${total}` },
    ...(data?.reactions ?? []).map((r) => ({
      key: r.emoji,
      label: `${reactionLabel(r.emoji)} ${r.userIds.length}`,
    })),
  ];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Reactions' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}>
        {error ? (
          <Text tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : !data ? (
          <ActivityIndicator color={c.accent} />
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', gap: space.sm }} accessibilityRole="tablist">
                {tabs.map((t) => (
                  <Pressable
                    key={t.key}
                    onPress={() => setTab(t.key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: tab === t.key }}
                    style={[
                      styles.tab,
                      {
                        borderColor: tab === t.key ? c.accent : c.border,
                        backgroundColor: tab === t.key ? alpha(c.accent, 0.15) : 'transparent',
                      },
                    ]}
                  >
                    <RNText style={{ color: c.text, fontSize: 15 }}>{t.label}</RNText>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <Glass>
              {rows.map((r, i) => (
                <View
                  key={`${r.emoji}-${r.userId}`}
                  style={[
                    styles.row,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                  ]}
                >
                  <PersonAvatar userId={r.userId} name={nameOf(r.userId)} size={36} openProfile />
                  {r.userId === selfId ? (
                    <Text variant="bodyStrong" style={{ flex: 1 }}>
                      You
                    </Text>
                  ) : (
                    <PersonLink
                      userId={r.userId}
                      name={nameOf(r.userId)}
                      variant="bodyStrong"
                      style={{ flex: 1 }}
                      numberOfLines={1}
                    />
                  )}
                  {avatarReactionOf(r.emoji) ? (
                    <ReactionFace reaction={r.emoji} userId={r.userId} size={44} animate />
                  ) : (
                    <RNText style={{ fontSize: 20 }}>{r.emoji}</RNText>
                  )}
                </View>
              ))}
            </Glass>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tab: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 10,
  },
});
