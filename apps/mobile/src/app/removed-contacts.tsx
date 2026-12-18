import { Ionicons } from '@expo/vector-icons';
import type { RemovedContact } from '@sampledge/contracts';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { PersonAvatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useWorkspace } from '../state/AppProvider';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Removed contacts (docs/delete-controls.md): the people you took out of your Contacts. Restore
 * puts them back on all your devices; they were never told either way.
 */
export default function RemovedContactsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [people, setPeople] = useState<RemovedContact[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setPeople((await engine.removedContacts()).people);
      setNote(null);
    } catch (e) {
      setPeople([]);
      setNote(e instanceof Error ? e.message : 'Removed contacts need a connection');
    }
  }, [engine]);
  useEffect(() => {
    void load();
  }, [load]);

  const restore = async (ids: string[]) => {
    setBusy(true);
    try {
      await engine.restoreContacts(ids);
      setPeople((cur) => (cur ?? []).filter((p) => !ids.includes(p.userId)));
      setNote(
        ids.length === 1 ? 'Back in your Contacts.' : `${ids.length} people back in Contacts.`,
      );
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <FlatList
        data={people ?? []}
        keyExtractor={(p) => p.userId}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: 60 }}
        ListHeaderComponent={
          <View style={{ gap: space.sm, marginBottom: space.sm }}>
            <Text tone="muted">
              People you removed from your Contacts. They weren’t told, and your chats and
              connections stayed as they were.
            </Text>
            {people && people.length > 1 ? (
              <Button
                title={`Restore all ${people.length}`}
                kind="quiet"
                icon="refresh-outline"
                disabled={busy}
                onPress={() => void restore(people.map((p) => p.userId))}
              />
            ) : null}
            {note ? (
              <Text variant="meta" tone="muted">
                {note}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          people ? (
            <View style={{ alignItems: 'center', gap: space.sm, paddingTop: space.xl }}>
              <Ionicons name="person-remove-outline" size={30} color={c.textSubtle} />
              <Text variant="heading">No one removed</Text>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                People you remove from Contacts wait here so you can put them back.
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item: p }) => (
          <View style={[styles.row, { backgroundColor: c.surface, borderColor: c.border }]}>
            <PersonAvatar userId={p.userId} uri={p.avatarUrl} name={p.displayName} size={42} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {p.displayName}
              </Text>
              {p.handle ? (
                <Text variant="meta" tone="subtle" numberOfLines={1}>
                  @{p.handle}
                </Text>
              ) : null}
            </View>
            <Button
              title="Restore"
              kind="quiet"
              icon="refresh-outline"
              disabled={busy}
              onPress={() => void restore([p.userId])}
            />
          </View>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
