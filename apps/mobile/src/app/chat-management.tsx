import { Ionicons } from '@expo/vector-icons';
import { disappearingLabel } from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { DisappearingSheet, OptionSheet } from '../components/MessageLifecycle';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { confirmThen } from '../lib/confirm';
import { DeleteConfirm, useSelection } from '../components/DeleteConfirm';
import { useWorkspace } from '../state/AppProvider';
import type { LocalConversation } from '../db/store';
import { conversationTitle, useConversations, usePeople } from '../state/hooks';
import { useChatPrefs } from '../state/useChatSpaces';
import { useChatTheme } from '../state/useChatTheme';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { GradientIcon } from '../ui/GradientIcon';

type Filter = 'all' | 'favourites' | 'muted' | 'archived' | 'disappearing' | 'themed';

/**
 * Chat management (docs/messaging.md): Recently Deleted, archived and favourite chats, saved
 * messages, disappearing messages, chat themes, files and privacy in one place, plus every chat
 * with its settings. Tap a chat for its actions. Both accounts.
 */
export default function ChatManagementScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const { conversations } = useConversations();
  const nameOf = usePeople();
  const { state: themes } = useChatTheme();
  const chatPrefs = useChatPrefs();
  const [deleted, setDeleted] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [menuFor, setMenuFor] = useState<LocalConversation | null>(null);
  const [timerFor, setTimerFor] = useState<LocalConversation | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Delete controls (docs/delete-controls.md): several chats at once, deleted groups/channels.
  const sel = useSelection();
  const [confirmChats, setConfirmChats] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deletedGroups, setDeletedGroups] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(() => engine.listDeletedConversations())
      .then((r) => live && setDeletedGroups(r.items.length))
      .catch(() => live && setDeletedGroups(null));
    return () => {
      live = false;
    };
  }, [engine]);

  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(() => engine.recentlyDeleted())
      .then((r) => live && setDeleted(r.items.length))
      .catch(() => live && setDeleted(null));
    return () => {
      live = false;
    };
  }, [engine]);

  const chats = conversations.filter((x) => x.kind !== 'personal' && !x.myDeleted);
  const title = (x: LocalConversation) => conversationTitle(x, nameOf, selfId);
  const themed = (x: LocalConversation) => !!x.sharedTheme || !!themes?.perChat?.[x.conversationId];
  const muted = (x: LocalConversation) => x.notifyLevel !== 'all';
  const n = {
    archived: chats.filter((x) => x.myArchived).length,
    favourites: chats.filter((x) => x.myFavourite).length,
    disappearing: chats.filter((x) => x.disappearingSeconds).length,
    themed: chats.filter(themed).length,
    muted: chats.filter(muted).length,
  };

  const tiles: {
    key: string;
    label: string;
    value: number | null;
    icon: keyof typeof Ionicons.glyphMap;
    colors: string[];
    onPress: () => void;
  }[] = [
    {
      key: 'recently-deleted',
      label: 'Recently Deleted',
      value: deleted,
      icon: 'refresh-circle-outline',
      colors: ['#F43F5E', '#FB923C'],
      onPress: () => router.push('/recently-deleted'),
    },
    {
      key: 'deleted-groups',
      label: 'Deleted groups',
      value: deletedGroups,
      icon: 'trash-bin-outline',
      colors: ['#DC2626', '#FB7185'],
      onPress: () => router.push('/deleted-groups' as never),
    },
    {
      key: 'archived',
      label: 'Archived chats',
      value: n.archived,
      icon: 'archive-outline',
      colors: ['#64748B', '#94A3B8'],
      onPress: () => setFilter('archived'),
    },
    {
      key: 'favourites',
      label: 'Favourite chats',
      value: n.favourites,
      icon: 'star-outline',
      colors: ['#F59E0B', '#FACC15'],
      onPress: () => setFilter('favourites'),
    },
    {
      key: 'saved',
      label: 'Starred messages',
      value: null,
      icon: 'bookmark-outline',
      colors: ['#0EA5E9', '#22D3EE'],
      onPress: () => router.push('/saved'),
    },
    {
      key: 'disappearing',
      label: 'Disappearing',
      value: n.disappearing,
      icon: 'timer-outline',
      colors: ['#8B5CF6', '#E879F9'],
      onPress: () => setFilter('disappearing'),
    },
    {
      key: 'themes',
      label: 'Chat themes',
      value: n.themed,
      icon: 'color-palette-outline',
      colors: ['#10B981', '#2DD4BF'],
      onPress: () => router.push('/settings/chat-theme'),
    },
    {
      key: 'files',
      label: 'Manage storage',
      value: null,
      icon: 'folder-open-outline',
      colors: ['#3B82F6', '#818CF8'],
      onPress: () => router.push('/manage-storage'),
    },
    {
      key: 'privacy',
      label: 'Privacy and security',
      value: null,
      icon: 'shield-checkmark-outline',
      colors: ['#0D9488', '#10B981'],
      onPress: () => router.push('/settings/security'),
    },
  ];

  const FILTERS: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: chats.length },
    { id: 'favourites', label: 'Favourites', count: n.favourites },
    { id: 'muted', label: 'Muted', count: n.muted },
    { id: 'archived', label: 'Archived', count: n.archived },
    { id: 'disappearing', label: 'Disappearing', count: n.disappearing },
    { id: 'themed', label: 'Own theme', count: n.themed },
  ];
  const s = q.trim().toLowerCase();
  const rows = chats
    .filter((x) =>
      filter === 'favourites'
        ? x.myFavourite
        : filter === 'muted'
          ? muted(x)
          : filter === 'archived'
            ? x.myArchived
            : filter === 'disappearing'
              ? !!x.disappearingSeconds
              : filter === 'themed'
                ? themed(x)
                : true,
    )
    .filter((x) => !s || title(x).toLowerCase().includes(s));

  const run = (p: Promise<unknown>, ok: string) =>
    void p
      .then(() => setNote(ok))
      .catch((e: unknown) => setNote(e instanceof Error ? e.message : String(e)));

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Chat management' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}>
        <Text tone="muted">
          Everything about your chats in one place. Changes reach all your devices.
        </Text>
        <View style={styles.grid}>
          {tiles.map((t) => (
            <Pressable
              key={t.key}
              testID={`cm-${t.key}`}
              accessibilityRole="button"
              accessibilityLabel={t.label}
              onPress={t.onPress}
              style={[styles.tile, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              <GradientIcon icon={t.icon} size={36} colors={t.colors} />
              <View style={{ flex: 1 }}>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {t.label}
                </Text>
                {t.value !== null ? (
                  <Text variant="title">{t.value}</Text>
                ) : (
                  <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
                )}
              </View>
            </Pressable>
          ))}
        </View>

        <View
          testID="cm-show-filters"
          style={[styles.prefRow, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <Ionicons name="filter" size={20} color={c.accent} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">Show filters above your chats</Text>
            <Text variant="meta" tone="muted">
              All, Unread, Groups, Favourites and more. Off by default; the filter button in the
              chat search box does the same.
            </Text>
          </View>
          <Switch
            value={chatPrefs.showFilters === true}
            onValueChange={(v) => void engine.setChatPrefs({ ...chatPrefs, showFilters: v })}
            accessibilityLabel="Show filters above your chats"
            aria-checked={chatPrefs.showFilters === true}
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.sm }}
        >
          {FILTERS.map((f) => (
            <Pressable
              key={f.id}
              testID={`cm-filter-${f.id}`}
              onPress={() => setFilter(f.id)}
              style={[
                styles.chip,
                filter === f.id
                  ? { backgroundColor: c.accent, borderColor: c.accent }
                  : { borderColor: c.border },
              ]}
            >
              <Text variant="meta" style={{ color: filter === f.id ? c.onAccent : c.textMuted }}>
                {f.label} {f.count}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <View style={[styles.search, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Ionicons name="search" size={16} color={c.textMuted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Find a chat"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Find a chat"
            style={{ flex: 1, minWidth: 0, color: c.text, paddingVertical: 8 }}
          />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Pressable
            testID="cm-select"
            accessibilityRole="button"
            onPress={() => (sel.on ? sel.stop() : sel.start())}
            style={[styles.chip, { borderColor: sel.on ? c.accent : c.border }]}
          >
            <Text variant="meta" tone={sel.on ? 'accent' : 'muted'}>
              {sel.on ? 'Done' : 'Select chats'}
            </Text>
          </Pressable>
          {sel.on ? (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => sel.setAll(rows.map((x) => x.conversationId))}
                style={[styles.chip, { borderColor: c.border }]}
              >
                <Text variant="meta" tone="muted">
                  Select all
                </Text>
              </Pressable>
              <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                {sel.count} selected
              </Text>
            </>
          ) : null}
        </View>
        {note ? (
          <Text variant="meta" tone="muted">
            {note}
          </Text>
        ) : null}
        <View style={[styles.list, { borderColor: c.border, backgroundColor: c.surface }]}>
          {rows.length === 0 ? (
            <Text tone="muted" style={{ padding: space.lg, textAlign: 'center' }}>
              No chats here.
            </Text>
          ) : (
            rows.map((x, i) => (
              <Pressable
                key={x.conversationId}
                testID="cm-row"
                onPress={() => (sel.on ? sel.toggle(x.conversationId) : setMenuFor(x))}
                onLongPress={() => {
                  if (!sel.on) sel.start();
                  sel.toggle(x.conversationId);
                }}
                accessibilityState={sel.on ? { selected: sel.has(x.conversationId) } : undefined}
                accessibilityRole="button"
                accessibilityLabel={`${title(x)}, chat settings`}
                style={[
                  styles.row,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                ]}
              >
                {sel.on ? (
                  <Ionicons
                    name={sel.has(x.conversationId) ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={sel.has(x.conversationId) ? c.accent : c.textMuted}
                  />
                ) : null}
                <Ionicons
                  name={x.kind === 'dm' ? 'person-circle-outline' : 'people-circle-outline'}
                  size={30}
                  color={c.accent}
                />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {title(x)}
                  </Text>
                  <View style={styles.badges}>
                    {x.myFavourite ? <Badge icon="star" text="Favourite" /> : null}
                    {x.myArchived ? <Badge icon="archive" text="Archived" /> : null}
                    {muted(x) ? <Badge icon="notifications-off" text="Muted" /> : null}
                    {x.disappearingSeconds ? (
                      <Badge icon="timer-outline" text={disappearingLabel(x.disappearingSeconds)} />
                    ) : null}
                    {x.sharedTheme ? (
                      <Badge icon="color-palette" text={`Shared: ${x.sharedTheme.name}`} />
                    ) : themes?.perChat?.[x.conversationId] ? (
                      <Badge icon="color-palette-outline" text="My theme" />
                    ) : null}
                  </View>
                </View>
                {sel.on ? null : (
                  <Ionicons name="ellipsis-horizontal" size={18} color={c.textSubtle} />
                )}
              </Pressable>
            ))
          )}
        </View>
      </ScrollView>
      {sel.on ? (
        <View
          testID="cm-bulk-bar"
          style={[styles.bulkBar, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <Pressable
            accessibilityRole="button"
            disabled={!sel.count}
            onPress={() => {
              const ids = [...sel.ids];
              sel.stop();
              run(engine.setMyArchived(ids, true), `${ids.length} archived.`);
            }}
            style={[styles.bulkBtn, { borderColor: c.border, opacity: sel.count ? 1 : 0.4 }]}
          >
            <Ionicons name="archive-outline" size={16} color={c.text} />
            <Text variant="label">Archive</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={!sel.count}
            onPress={() => setConfirmChats(true)}
            testID="cm-delete-selected"
            style={[
              styles.bulkBtn,
              { backgroundColor: c.danger, borderColor: c.danger, opacity: sel.count ? 1 : 0.4 },
            ]}
          >
            <Ionicons name="trash-outline" size={16} color="#fff" />
            <Text variant="label" style={{ color: '#fff' }}>
              Delete {sel.count || ''} for me
            </Text>
          </Pressable>
        </View>
      ) : null}
      <DeleteConfirm
        visible={confirmChats}
        count={sel.count}
        singular="chat"
        details={[
          'Their history is cleared and they are hidden on all of your devices.',
          'Other people keep theirs. Restore them from Recently Deleted.',
        ]}
        busy={busy}
        onCancel={() => setConfirmChats(false)}
        onConfirm={() => {
          setBusy(true);
          void engine
            .deleteChats([...sel.ids])
            .then((r) =>
              setNote(
                `${r.deleted.length} deleted.${r.failed.length ? ` ${r.failed.length} couldn’t be: ${r.failed[0]!.reason}` : ''}`,
              ),
            )
            .catch((e: unknown) => setNote(e instanceof Error ? e.message : String(e)))
            .finally(() => {
              setBusy(false);
              setConfirmChats(false);
              sel.stop();
            });
        }}
        testID="cm-delete-confirm"
      />

      <OptionSheet
        visible={!!menuFor}
        title={menuFor ? title(menuFor) : ''}
        onClose={() => setMenuFor(null)}
        options={
          menuFor
            ? [
                {
                  key: 'open',
                  icon: 'chatbubble-outline',
                  label: 'Open chat',
                  onPress: () => {
                    const id = menuFor.conversationId;
                    setMenuFor(null);
                    router.push({ pathname: '/conversation/[id]', params: { id } });
                  },
                },
                {
                  key: 'mute',
                  icon: muted(menuFor) ? 'notifications-outline' : 'notifications-off-outline',
                  label: muted(menuFor) ? 'Unmute' : 'Mute',
                  onPress: () => {
                    const x = menuFor;
                    setMenuFor(null);
                    run(
                      engine.setNotifyLevel(x.conversationId, muted(x) ? 'all' : 'none'),
                      muted(x) ? 'Unmuted.' : 'Muted. Unread counts still update.',
                    );
                  },
                },
                {
                  key: 'timer',
                  icon: 'timer-outline',
                  label: 'Disappearing messages',
                  detail: menuFor.disappearingSeconds
                    ? disappearingLabel(menuFor.disappearingSeconds)
                    : 'Off',
                  testID: 'cm-menu-disappearing',
                  onPress: () => {
                    setTimerFor(menuFor);
                    setMenuFor(null);
                  },
                },
                {
                  key: 'theme',
                  icon: 'color-palette-outline',
                  label: 'Chat theme',
                  detail: menuFor.sharedTheme ? `Shared: ${menuFor.sharedTheme.name}` : undefined,
                  onPress: () => {
                    const x = menuFor;
                    setMenuFor(null);
                    router.push({
                      pathname: '/settings/chat-theme',
                      params: { conversationId: x.conversationId, title: title(x) },
                    });
                  },
                },
                {
                  key: 'archive',
                  icon: menuFor.myArchived ? 'archive' : 'archive-outline',
                  label: menuFor.myArchived ? 'Unarchive' : 'Archive',
                  onPress: () => {
                    const x = menuFor;
                    setMenuFor(null);
                    run(
                      engine.setMyArchived([x.conversationId], !x.myArchived),
                      x.myArchived ? 'Chat restored.' : 'Chat archived. Only you see this.',
                    );
                  },
                },
                {
                  key: 'favourite',
                  icon: menuFor.myFavourite ? 'star' : 'star-outline',
                  label: menuFor.myFavourite ? 'Remove from Favourites' : 'Add to Favourites',
                  onPress: () => {
                    const x = menuFor;
                    setMenuFor(null);
                    run(engine.setMyFavourite([x.conversationId], !x.myFavourite), 'Saved.');
                  },
                },
                {
                  key: 'delete',
                  icon: 'trash-outline',
                  label: 'Delete chat',
                  detail: 'Only for you. Restore it from Recently Deleted.',
                  danger: true,
                  onPress: () => {
                    const x = menuFor;
                    setMenuFor(null);
                    confirmThen(
                      'Delete this chat?',
                      'Its messages are removed from your devices only. Others keep theirs and aren’t told. Restore it from Recently Deleted.',
                      'Delete chat',
                      () => run(engine.deleteChat(x.conversationId), 'Chat deleted.'),
                    );
                  },
                },
              ]
            : []
        }
      />
      <DisappearingSheet
        visible={!!timerFor}
        current={timerFor?.disappearingSeconds ?? null}
        isDm={timerFor?.kind === 'dm'}
        onClose={() => setTimerFor(null)}
        onPick={(seconds) => {
          const x = timerFor;
          setTimerFor(null);
          if (x)
            run(
              engine.setDisappearing(x.conversationId, seconds),
              seconds
                ? `Disappearing messages: ${disappearingLabel(seconds)}.`
                : 'Disappearing messages off.',
            );
        }}
      />
    </Screen>
  );
}

function Badge({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.badge, { backgroundColor: alpha(c.accent, 0.14) }]}>
      <Ionicons name={icon} size={11} color={c.accent} />
      <Text variant="meta" style={{ color: c.accent, fontSize: 11.5 }}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bulkBar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: space.lg,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bulkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  list: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
});
