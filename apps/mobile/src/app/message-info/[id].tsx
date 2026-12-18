import { seenSummary, type MessageSeenBy } from '@sampledge/contracts';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { PersonLink } from '../../components/PersonLink';
import { PersonAvatar } from '../../components/Avatar';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { usePeople } from '../../state/hooks';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const when = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date().toDateString() === d.toDateString()
    ? `Today, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
    : d.toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      });
};

/**
 * Message info for your own message (WhatsApp "Read by / Delivered to"): who has seen it and
 * when. Updates as receipts arrive. Needs a connection.
 */
export default function MessageInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, store } = useWorkspace();
  const nameOf = usePeople();
  const [data, setData] = useState<MessageSeenBy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      engine.messageSeenBy(id).then(
        (d) => (setData(d), setError(null)),
        (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
      ),
    [engine, id],
  );
  useEffect(() => {
    void load();
    // Receipts land as message changes: look again when they do.
    const off = store.events.on('messages', () => void load());
    return () => void off();
  }, [load, store]);

  const section = (
    icon: keyof typeof Ionicons.glyphMap,
    title: string,
    rows: { userId: string; at?: string | null }[],
    empty?: string,
  ) => (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <Ionicons name={icon} size={16} color={c.accent} />
        <Text variant="overline" tone="subtle">
          {title} · {rows.length}
        </Text>
      </View>
      <Glass>
        {rows.length === 0 && empty ? (
          <Text tone="muted" style={{ padding: space.md }}>
            {empty}
          </Text>
        ) : null}
        {rows.map((r, i) => (
          <View
            key={r.userId}
            style={[
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
            ]}
          >
            <PersonAvatar userId={r.userId} name={nameOf(r.userId)} size={36} openProfile />
            <PersonLink
              userId={r.userId}
              name={nameOf(r.userId)}
              variant="bodyStrong"
              style={{ flex: 1 }}
              numberOfLines={1}
            />
            {r.at !== undefined ? (
              <Text variant="meta" tone="muted">
                {when(r.at)}
              </Text>
            ) : null}
          </View>
        ))}
      </Glass>
    </View>
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Message info' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
          />
        }
      >
        {error ? (
          <Text tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : !data ? (
          <ActivityIndicator color={c.accent} />
        ) : (
          <>
            <Text variant="title" testID="seen-summary">
              {seenSummary(data)}
            </Text>
            {section('checkmark-done', 'Read by', data.read, 'Nobody has opened it yet.')}
            {data.delivered.length
              ? section('checkmark-done-outline', 'Delivered to', data.delivered)
              : null}
            {data.waiting.length
              ? section(
                  'time-outline',
                  'Not delivered yet',
                  data.waiting.map((userId) => ({ userId })),
                )
              : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 10,
  },
});
