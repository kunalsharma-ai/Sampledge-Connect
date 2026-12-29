import { Ionicons } from '@expo/vector-icons';
import type { PersonChatList } from '@sampledge/contracts';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { DeleteConfirm } from '../../components/DeleteConfirm';
import { OwnerOnly } from '../../components/OwnerOnly';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { EmptyIcon } from '../../components/AnimatedLogo';

/**
 * Admin → Members → a person → Delete chats (docs/account-management.md → Delete chats).
 * Deletes their one-to-one chats for both people; the account, role, groups and seat stay.
 * Restore from Admin → Deleted items for 30 days. Legal holds keep held chats from being erased.
 */
function MemberChatsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { userId, name } = useLocalSearchParams<{ userId: string; name?: string }>();
  const [data, setData] = useState<PersonChatList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const who = data?.displayName ?? name ?? 'this person';

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      setData(await engine.listPersonChats(userId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [engine, userId]);
  useEffect(() => {
    void load();
  }, [load]);

  const chats = data?.chats ?? [];
  const all = chats.length > 0 && picked.size === chats.length;
  const heldPicked = chats.filter((x) => x.held && picked.has(x.conversationId)).length;
  const messages = chats
    .filter((x) => picked.has(x.conversationId))
    .reduce((n, x) => n + x.messages, 0);
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const run = async () => {
    if (!userId) return;
    setBusy(true);
    try {
      const r = await engine.deletePersonChats(userId, [...picked], reason);
      const n = r.deleted.length;
      setNote(
        `${n} chat${n === 1 ? '' : 's'} deleted. ${who}’s account is unchanged.` +
          (r.failed.length ? ` ${r.failed.length} couldn’t be deleted.` : ''),
      );
      setPicked(new Set());
      await load();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Delete chats' }} />
      <FlatList
        data={chats}
        keyExtractor={(x) => x.conversationId}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: 140 }}
        ListHeaderComponent={
          <View style={{ gap: space.sm, marginBottom: space.sm }}>
            <Text tone="muted">
              Deletes the one-to-one chats you pick, with their messages and files, for both people.
              {` ${who} `}stays in the workspace: their account, role, groups and seat don’t change.
            </Text>
            {chats.length ? (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: all }}
                onPress={() =>
                  setPicked(all ? new Set() : new Set(chats.map((x) => x.conversationId)))
                }
                style={styles.selectAll}
                testID="member-chats-all"
              >
                <Ionicons
                  name={all ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={all ? c.accent : c.textMuted}
                />
                <Text variant="label">Select all ({chats.length})</Text>
              </Pressable>
            ) : null}
            {note || error ? (
              <Text
                variant="meta"
                tone={error ? 'danger' : 'muted'}
                accessibilityLiveRegion="polite"
              >
                {error ?? note}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          data ? (
            <View style={{ alignItems: 'center', gap: space.sm, paddingTop: space.xl }}>
              <EmptyIcon icon="chatbubbles-outline" size={30} />
              <Text variant="heading">No one-to-one chats</Text>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                Groups and channels are deleted from their own info.
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item: x }) => {
          const on = picked.has(x.conversationId);
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Chat with ${x.otherName}`}
              onPress={() => toggle(x.conversationId)}
              style={[
                styles.row,
                {
                  backgroundColor: on ? alpha(c.accent, 0.1) : c.surface,
                  borderColor: on ? c.accent : c.border,
                },
              ]}
            >
              <Ionicons
                name={on ? 'checkbox' : 'square-outline'}
                size={22}
                color={on ? c.accent : c.textMuted}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {who} & {x.otherName}
                </Text>
                <Text variant="meta" tone="muted">
                  {x.messages} message{x.messages === 1 ? '' : 's'}
                  {x.files ? ` · ${x.files} file${x.files === 1 ? '' : 's'}` : ''}
                </Text>
                {x.held ? (
                  <Text variant="meta" tone="danger">
                    Legal hold: leaves the app but is kept
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        }}
        ListFooterComponent={
          chats.length ? (
            <View style={{ gap: space.sm, marginTop: space.md }}>
              <Text variant="label" tone="muted">
                Reason (kept in the audit log)
              </Text>
              <TextInput
                value={reason}
                onChangeText={setReason}
                maxLength={300}
                accessibilityLabel="Reason"
                placeholderTextColor={c.textSubtle}
                style={[
                  styles.input,
                  { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
                ]}
              />
              <Button
                title={`Delete ${picked.size || ''} chat${picked.size === 1 ? '' : 's'}`}
                kind="danger"
                icon="trash-outline"
                disabled={!picked.size || busy}
                onPress={() => setConfirming(true)}
              />
              <Button
                title="Deleted items"
                kind="quiet"
                icon="refresh-outline"
                onPress={() => router.push('/deleted-groups')}
              />
            </View>
          ) : undefined
        }
      />
      <DeleteConfirm
        visible={confirming}
        count={picked.size}
        singular="chat"
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void run()}
        testID="member-chats-confirm"
        details={[
          `${messages} message${messages === 1 ? '' : 's'} and their files leave the app for both people in each chat.`,
          `${who}’s account is not deleted, deactivated or removed.`,
          `Restore within ${data?.restoreDays ?? 30} days from Deleted items. After that they are erased.`,
          ...(heldPicked
            ? [
                `${heldPicked} chat${heldPicked === 1 ? ' is' : 's are'} under a legal hold: deleted from the app, but kept and never erased until the hold is released.`,
              ]
            : []),
        ]}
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
  selectAll: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 4 },
  input: {
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});

function MemberChats() {
  return (
    <OwnerOnly needs={['members.manage']}>
      <MemberChatsScreen />
    </OwnerOnly>
  );
}

export default withSection('admin', MemberChats);
