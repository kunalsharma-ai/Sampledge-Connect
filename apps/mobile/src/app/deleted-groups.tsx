import { Ionicons } from '@expo/vector-icons';
import type { DeletedConversation } from '@sampledge/contracts';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { DeleteConfirm, useSelection } from '../components/DeleteConfirm';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useWorkspace } from '../state/AppProvider';
import { useTenantRole } from '../state/hooks';
import { canAdmin, useWorkspaceAccess } from '../state/useWorkspaceAccess';
import { router } from 'expo-router';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { EmptyIcon } from '../components/AnimatedLogo';

const daysLeft = (iso: string) =>
  Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));

/**
 * Deleted groups and channels (docs/delete-controls.md). Workspace owners and admins see every
 * one; others the ones they deleted. Restore brings everyone back with the history; Permanently
 * delete erases it now (legal holds keep theirs).
 */
export default function DeletedGroupsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [items, setItems] = useState<DeletedConversation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const sel = useSelection();
  // Owners and admins also get the deletion history (Administration → Deleted items).
  const canAudit = canAdmin(useWorkspaceAccess(), useTenantRole(), ['audit.read']);

  const load = useCallback(async () => {
    try {
      setItems((await engine.listDeletedConversations()).items);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [engine]);
  useEffect(() => {
    void load();
  }, [load]);

  const restore = async (ids: string[]) => {
    setBusy(true);
    let ok = 0;
    for (const id of ids) {
      try {
        await engine.restoreDeletedConversation(id);
        ok += 1;
      } catch (e) {
        setNote(e instanceof Error ? e.message : String(e));
      }
    }
    if (ok) setNote(ok === 1 ? 'Restored for everyone.' : `${ok} restored for everyone.`);
    setBusy(false);
    sel.stop();
    await load();
  };

  const purge = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = await engine.purgeDeletedConversations(confirm);
      setNote(
        `${r.purged.length} permanently deleted.${r.kept.length ? ` ${r.kept.length} kept: ${r.kept[0]!.reason}.` : ''}`,
      );
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setConfirm(null);
      sel.stop();
      await load();
    }
  };

  const purgeable = new Set((items ?? []).filter((i) => i.canPurge).map((i) => i.conversationId));

  return (
    <Screen edges={['bottom']}>
      <FlatList
        data={items ?? []}
        keyExtractor={(i) => i.conversationId}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: 120 }}
        ListHeaderComponent={
          <View style={{ gap: space.sm, marginBottom: space.sm }}>
            {canAudit ? (
              <Button
                title="Deletion history"
                kind="quiet"
                icon="list-outline"
                onPress={() =>
                  router.push({ pathname: '/admin/audit', params: { deletions: '1' } } as never)
                }
              />
            ) : null}
            <Text tone="muted">
              Deleted for everyone. Restore puts every member back with the full history. After the
              restore period they are erased for good.
            </Text>
            {items?.length ? (
              <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => (sel.on ? sel.stop() : sel.start())}
                  style={[styles.chip, { borderColor: sel.on ? c.accent : c.border }]}
                >
                  <Text variant="meta" tone={sel.on ? 'accent' : 'muted'}>
                    {sel.on ? 'Done' : 'Select'}
                  </Text>
                </Pressable>
                {sel.on ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => sel.setAll((items ?? []).map((i) => i.conversationId))}
                    style={[styles.chip, { borderColor: c.border }]}
                  >
                    <Text variant="meta" tone="muted">
                      Select all
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {note || error ? (
              <Text variant="meta" tone={error ? 'danger' : 'muted'}>
                {error ?? note}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          items ? (
            <View style={{ alignItems: 'center', gap: space.sm, paddingTop: space.xl }}>
              <EmptyIcon icon="trash-bin-outline" size={30} />
              <Text variant="heading">Nothing deleted</Text>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                Groups, channels and one-to-one chats deleted for everyone wait here so you can
                restore them.
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item: i }) => {
          const picked = sel.has(i.conversationId);
          return (
            <Pressable
              onPress={() => sel.on && sel.toggle(i.conversationId)}
              onLongPress={() => {
                if (!sel.on) sel.start();
                sel.toggle(i.conversationId);
              }}
              style={[
                styles.row,
                {
                  backgroundColor: picked ? alpha(c.accent, 0.1) : c.surface,
                  borderColor: picked ? c.accent : c.border,
                },
              ]}
            >
              {sel.on ? (
                <Ionicons
                  name={picked ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={picked ? c.accent : c.textMuted}
                />
              ) : (
                <Ionicons
                  name={
                    i.kind === 'group'
                      ? 'people-outline'
                      : i.kind === 'dm'
                        ? 'chatbubble-outline'
                        : 'chatbubbles-outline'
                  }
                  size={24}
                  color={c.textMuted}
                />
              )}
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {i.kind === 'group' || i.kind === 'dm' ? i.name : `#${i.name ?? ''}`}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={2}>
                  {i.members} {i.members === 1 ? 'member' : 'members'} · {i.messages}{' '}
                  {i.messages === 1 ? 'message' : 'messages'} · deleted by {i.deletedByName}
                </Text>
                <Text variant="meta" tone={i.held ? 'danger' : 'subtle'}>
                  {i.held ? 'Legal hold: kept' : `Erased in ${daysLeft(i.purgeAfter)} days`}
                </Text>
              </View>
              {!sel.on ? (
                <View style={{ gap: 6 }}>
                  <Button
                    title="Restore"
                    kind="quiet"
                    icon="refresh-outline"
                    disabled={busy || !i.canRestore}
                    onPress={() => void restore([i.conversationId])}
                  />
                  <Button
                    title="Delete"
                    kind="danger"
                    icon="trash-outline"
                    disabled={busy || !i.canPurge}
                    accessibilityLabel="Permanently delete"
                    onPress={() => setConfirm([i.conversationId])}
                  />
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />
      {sel.on ? (
        <View style={[styles.bar, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text variant="meta" tone="muted" style={{ flex: 1 }}>
            {sel.count} selected
          </Text>
          <Button
            title="Restore"
            kind="quiet"
            disabled={!sel.count || busy}
            onPress={() => void restore([...sel.ids])}
          />
          <Button
            title="Delete"
            kind="danger"
            disabled={!sel.count || busy}
            accessibilityLabel="Permanently delete selected"
            onPress={() => setConfirm([...sel.ids].filter((id) => purgeable.has(id)))}
          />
        </View>
      ) : null}
      <DeleteConfirm
        visible={!!confirm}
        action="permanent"
        count={confirm?.length ?? 0}
        singular="group or channel"
        plural="groups and channels"
        details={[
          'Every message and file in them is erased now, for everyone.',
          'This can’t be undone.',
        ]}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void purge()}
        testID="deleted-groups-purge"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
