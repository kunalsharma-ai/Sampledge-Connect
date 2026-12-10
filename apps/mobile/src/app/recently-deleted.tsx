import { Ionicons } from '@expo/vector-icons';
import {
  RECENTLY_DELETED_KIND_LABEL,
  type RecentlyDeletedItem,
  type RecentlyDeletedKind,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { confirmThen } from '../lib/confirm';
import { useApp, useWorkspace } from '../state/AppProvider';
import { conversationTitle, useConversations, usePeople } from '../state/hooks';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';

const ICON: Record<RecentlyDeletedKind, keyof typeof Ionicons.glyphMap> = {
  text: 'chatbubble-outline',
  image: 'image-outline',
  video: 'videocam-outline',
  voice: 'mic-outline',
  document: 'document-text-outline',
  link: 'link-outline',
  poll: 'bar-chart-outline',
  chat: 'chatbubbles-outline',
};

type Filter = 'all' | 'messages' | 'media' | 'voice' | 'documents' | 'links' | 'chats';
const FILTERS: { key: Filter; label: string; kinds: RecentlyDeletedKind[] | null }[] = [
  { key: 'all', label: 'All', kinds: null },
  { key: 'messages', label: 'Messages', kinds: ['text', 'poll'] },
  { key: 'media', label: 'Photos & videos', kinds: ['image', 'video'] },
  { key: 'voice', label: 'Voice', kinds: ['voice'] },
  { key: 'documents', label: 'Documents', kinds: ['document'] },
  { key: 'links', label: 'Links', kinds: ['link'] },
  { key: 'chats', label: 'Chats', kinds: ['chat'] },
];

/**
 * Recently Deleted (docs/messaging.md): messages and chats you deleted for yourself, kept for the
 * organization's days. Only you see it. Restore brings them back on all your devices.
 */
export default function RecentlyDeleted() {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const { engineState } = useApp();
  const nameOf = usePeople();
  const { conversations } = useConversations();
  const [items, setItems] = useState<RecentlyDeletedItem[] | null>(null);
  const [days, setDays] = useState(30);
  const [filter, setFilter] = useState<Filter>('all');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await engine.recentlyDeleted();
      setItems(r.items);
      setDays(r.days);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [engine]);
  useEffect(() => void load(), [load, engineState?.networkUp]);

  const where = (i: RecentlyDeletedItem) => {
    if (i.conversationName) return i.conversationName;
    const conv = conversations.find((x) => x.conversationId === i.conversationId);
    return conv ? conversationTitle(conv, nameOf, selfId) : t('Direct message');
  };
  const shown = (items ?? []).filter((i) => {
    const f = FILTERS.find((x) => x.key === filter)!;
    return !f.kinds || f.kinds.includes(i.kind);
  });

  const act = async (kind: 'restore' | 'purge', list: RecentlyDeletedItem[]) => {
    if (!list.length) return;
    setBusy(list.length === 1 ? `${list[0]!.type}:${list[0]!.id}` : 'all');
    try {
      const body = list.map((i) => ({ id: i.id, type: i.type }));
      const r =
        kind === 'restore' ? await engine.restoreDeleted(body) : await engine.purgeDeleted(body);
      const n = r.done.length;
      setNotice(
        r.failed.length
          ? r.failed[0]!.reason
          : kind === 'restore'
            ? t('{n, plural, one {# item restored} other {# items restored}}', { n })
            : t('{n, plural, one {# item deleted for good} other {# items deleted for good}}', {
                n,
              }),
      );
      setTimeout(() => setNotice(null), 3000);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <FlatList
        data={shown}
        keyExtractor={(i) => `${i.type}:${i.id}`}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, flexGrow: 1 }}
        ListHeaderComponent={
          <View style={{ gap: space.md, marginBottom: space.sm }}>
            <Text variant="meta" tone="muted">
              {t(
                'Messages and chats you deleted for yourself stay here for {days} days. Only you see this list.',
                { days },
              )}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', gap: space.xs }}>
                {FILTERS.map((f) => {
                  const on = filter === f.key;
                  const n = (items ?? []).filter(
                    (i) => !f.kinds || f.kinds.includes(i.kind),
                  ).length;
                  return (
                    <Pressable
                      key={f.key}
                      onPress={() => setFilter(f.key)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                      style={[
                        styles.chip,
                        { borderColor: on ? c.accent : c.border },
                        on && { backgroundColor: c.accent },
                      ]}
                    >
                      <Text variant="label" tone={on ? 'onAccent' : 'muted'}>
                        {t(f.label)}
                        {n ? ` ${n}` : ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
            {error ? (
              <Text variant="meta" tone="danger">
                {error}
              </Text>
            ) : null}
            {notice ? (
              <Text variant="meta" tone="accent">
                {notice}
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item: i }) => {
          const left = Math.max(
            0,
            Math.ceil((Date.parse(i.restoreUntil) - Date.now()) / 86_400_000),
          );
          return (
            <View
              testID="recently-deleted-item"
              style={[styles.row, { borderColor: c.border, backgroundColor: c.surface }]}
            >
              <View
                style={[
                  styles.icon,
                  { backgroundColor: i.type === 'chat' ? alpha(c.accent, 0.14) : c.surfaceSunken },
                ]}
              >
                <Ionicons
                  name={ICON[i.kind]}
                  size={18}
                  color={i.type === 'chat' ? c.accent : c.textMuted}
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {i.type === 'chat'
                    ? where(i)
                    : i.preview || t(RECENTLY_DELETED_KIND_LABEL[i.kind])}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={2}>
                  {i.type === 'chat'
                    ? t('Chat · {preview}', { preview: i.preview })
                    : t('{kind} from {sender} in {chat}', {
                        kind: t(RECENTLY_DELETED_KIND_LABEL[i.kind]),
                        sender: i.senderId === selfId ? t('you') : nameOf(i.senderId ?? ''),
                        chat: where(i),
                      })}
                  {' · '}
                  {i.scope === 'everyone'
                    ? t('undo ends soon')
                    : t('{n, plural, one {# day} other {# days}} left', { n: left })}
                </Text>
              </View>
              <Pressable
                onPress={() => void act('restore', [i])}
                disabled={!!busy}
                testID="restore-item"
                accessibilityRole="button"
                accessibilityLabel={t('Restore')}
                style={[styles.restore, { backgroundColor: alpha(c.accent, 0.12) }]}
              >
                <Ionicons name="arrow-undo" size={16} color={c.accent} />
                <Text variant="label" tone="accent">
                  {t('Restore')}
                </Text>
              </Pressable>
            </View>
          );
        }}
        ListEmptyComponent={
          items === null && !error ? undefined : (
            <View style={styles.empty}>
              <View style={[styles.emptyIcon, { backgroundColor: c.surfaceSunken }]}>
                <Ionicons name="refresh-circle-outline" size={30} color={c.textMuted} />
              </View>
              <Text variant="heading">{t('Nothing here')}</Text>
              <Text variant="meta" tone="muted" style={{ textAlign: 'center', maxWidth: 280 }}>
                {t(
                  'When you delete a message or a chat for yourself, it waits here so you can bring it back.',
                )}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          shown.length ? (
            <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
              <Button
                title={t('Empty')}
                kind="quiet"
                icon="trash-outline"
                style={{ flex: 1 }}
                onPress={() =>
                  confirmThen(
                    t('Delete these for good?'),
                    t('This can’t be undone.'),
                    t('Delete for good'),
                    () => void act('purge', shown),
                  )
                }
              />
              <Button
                title={t('Restore all')}
                icon="arrow-undo"
                busy={busy === 'all'}
                style={{ flex: 1 }}
                onPress={() => void act('restore', shown)}
              />
            </View>
          ) : undefined
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  restore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: 16,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingTop: 80 },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
