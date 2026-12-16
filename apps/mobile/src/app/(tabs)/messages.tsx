import { Ionicons } from '@expo/vector-icons';
import {
  CHAT_FILTER_LABEL,
  CHAT_FILTERS,
  chatFilterCounts,
  inChatFilter,
  searchTerms,
  type ChatFilter,
} from '@sampledge/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { ArchiveSettingsSheet, OptionsSheet } from '../../components/ChatSpaces';
import { ConnectivityBanner } from '../../components/Connectivity';
import { ConversationRow, relativeTime } from '../../components/ConversationRow';
import { Screen } from '../../components/Screen';
import { ConversationSkeleton } from '../../components/Skeleton';
import { Text } from '../../components/Text';
import type { LocalConversation } from '../../db/store';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { isUnjoinedChannel } from '../../lib/access';
import {
  conversationTitle,
  useAvatarUri,
  useConversations,
  useDirectory,
  usePeople,
} from '../../state/hooks';
import { Avatar } from '../../components/Avatar';
import { useChatPrefs } from '../../state/useChatSpaces';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { FeatureHelp } from '../../components/FeatureHelp';
import { confirmThen } from '../../lib/confirm';
import { AppHeader, HeaderButton } from '../../ui/AppHeader';
import { ConnectShortcuts } from '../../ui/ConnectShortcuts';

/** The shared filter rules read server-style dates; the phone keeps flags. */
const asShared = (c: LocalConversation) => ({
  ...c,
  myArchivedAt: c.myArchived ? 'yes' : null,
  myFavouriteAt: c.myFavourite ? 'yes' : null,
  createdBy: c.createdBy ?? '',
});

type MenuKey =
  'archive' | 'unarchive' | 'favourite' | 'unfavourite' | 'select' | 'open' | 'deleteChat';

function PersonAvatar({
  userId,
  name,
  fallback,
}: {
  userId: string;
  name: string;
  fallback: string | null;
}) {
  const uri = useAvatarUri(userId);
  return <Avatar name={name} uri={uri ?? fallback} size={40} />;
}

/** Someone to message from the search (issue #199). */
interface PersonHit {
  userId: string;
  name: string;
  avatar: string | null;
  why: string;
  canMessage: boolean;
}

interface ArchivedHit {
  messageId: string;
  conversationId: string;
  snippet: string;
  createdAt: string;
}

export default function Messages() {
  const { theme } = useTheme();
  const c = theme.colors;
  const params = useLocalSearchParams<{ filter?: ChatFilter }>();
  const [filter, setFilter] = useState<ChatFilter>(
    params.filter && CHAT_FILTERS.includes(params.filter) ? params.filter : 'all',
  );
  const { conversations, loading } = useConversations();
  const { workspace, engineState } = useApp();
  const { selfId, engine, store } = useWorkspace();
  const nameOf = usePeople();
  const prefs = useChatPrefs();
  const [menuFor, setMenuFor] = useState<LocalConversation | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<ArchivedHit[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { space: appSpace } = useApp();
  const directory = useDirectory();
  const [followPeople, setFollowPeople] = useState<PersonHit[]>([]);

  useEffect(() => {
    if (params.filter && CHAT_FILTERS.includes(params.filter)) setFilter(params.filter);
  }, [params.filter]);

  // Public channels you have not joined live in Browse channels, not your list.
  // Delete chat (for me) hides a chat until a new message arrives (docs/messaging.md).
  const mine = useMemo(
    () => conversations.filter((x) => !isUnjoinedChannel(x) && !x.myDeleted),
    [conversations],
  );
  const counts = useMemo(
    () => chatFilterCounts(mine.map(asShared), selfId, (x) => x.unread),
    [mine, selfId],
  );
  const browsable = conversations.filter(isUnjoinedChannel).length;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = mine
      .filter((x) => inChatFilter(asShared(x), filter, x.unread))
      .filter((x) => !q || conversationTitle(x, nameOf, selfId).toLowerCase().includes(q));
    // My Personal Space stays at the top, like a pinned chat, then groups (Kunal, Dec 2026:
    // created groups sit at the top for easy access), then everything else by recency.
    return [
      ...list.filter((x) => x.kind === 'personal'),
      ...list.filter((x) => x.kind === 'group'),
      ...list.filter((x) => x.kind !== 'personal' && x.kind !== 'group'),
    ];
  }, [mine, filter, query, nameOf, selfId]);

  // Network: your followers and the people you follow (they aren't all in the directory), for
  // People in the search (issue #199). Loaded once when you start searching.
  const searching = filter !== 'archived' && query.trim().length > 0;
  useEffect(() => {
    if (!searching || appSpace !== 'network' || followPeople.length) return;
    let live = true;
    void Promise.all([
      engine.profilePeople('me', 'followers').catch(() => undefined),
      engine.profilePeople('me', 'following').catch(() => undefined),
    ]).then(([followers, following]) => {
      if (!live) return;
      const out = new Map<string, PersonHit>();
      for (const [list, why] of [
        [followers, 'Follows you'],
        [following, 'You follow them'],
      ] as const)
        for (const it of list?.items ?? []) {
          if (it.isSelf || it.relationship.blocked) continue;
          const prev = out.get(it.person.userId);
          out.set(it.person.userId, {
            userId: it.person.userId,
            name: it.person.displayName,
            avatar: it.person.avatarUrl ?? null,
            why:
              it.relationship.connection === 'connected'
                ? 'Connection'
                : prev
                  ? 'You follow each other'
                  : why,
            canMessage: it.relationship.canMessage,
          });
        }
      setFollowPeople([...out.values()]);
    });
    return () => {
      live = false;
    };
  }, [searching, appSpace, engine, followPeople.length]);

  const peopleHits = useMemo(() => {
    if (!searching) return [];
    const q = query.trim().toLowerCase();
    const withChat = new Set(
      mine
        .filter(
          (x) => x.kind === 'dm' && conversationTitle(x, nameOf, selfId).toLowerCase().includes(q),
        )
        .flatMap((x) => x.memberIds),
    );
    const out = new Map<string, PersonHit>();
    for (const d of directory) {
      if (withChat.has(d.userId)) continue;
      if (!`${d.displayName} ${d.email ?? ''} ${d.title ?? ''}`.toLowerCase().includes(q)) continue;
      out.set(d.userId, {
        userId: d.userId,
        name: d.displayName,
        avatar: d.avatarUrl ?? null,
        why: appSpace === 'network' ? 'Connection' : d.title || 'Colleague',
        canMessage: true,
      });
    }
    for (const h of followPeople) {
      if (withChat.has(h.userId) || !h.name.toLowerCase().includes(q)) continue;
      const known = out.get(h.userId);
      out.set(h.userId, known ? { ...known, canMessage: true } : h);
    }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 20);
  }, [searching, query, mine, nameOf, selfId, directory, followPeople, appSpace]);

  const messagePerson = async (h: PersonHit) => {
    if (!h.canMessage) {
      setNotice(`Connect with ${h.name.split(' ')[0]}, or message them once they follow you.`);
      router.push({ pathname: '/person/[id]', params: { id: h.userId } });
      return;
    }
    try {
      const dm = mine.find(
        (x) => x.kind === 'dm' && x.memberIds.includes(h.userId) && x.memberIds.length === 2,
      );
      const id =
        dm?.conversationId ??
        (await engine.createConversation({ kind: 'dm', memberIds: [h.userId] }));
      setQuery('');
      router.push({ pathname: '/conversation/[id]', params: { id } });
    } catch (e) {
      setNotice((e as Error).message || 'Couldn’t start the chat. Try again when online.');
    }
  };

  // Archived: message text too (server when online, this phone's copy otherwise).
  useEffect(() => {
    if (filter !== 'archived' || query.trim().length < 2) return setHits(null);
    let alive = true;
    const t = setTimeout(() => {
      const archivedIds = new Set(mine.filter((x) => x.myArchived).map((x) => x.conversationId));
      engine
        .archivedSearch(query)
        .then((r) => alive && setHits(r))
        .catch(() =>
          store.searchMessagesBy({ terms: searchTerms(query), limit: 100 }).then(
            (r) =>
              alive &&
              setHits(
                r
                  .filter((m) => m.messageId && archivedIds.has(m.conversationId))
                  .map((m) => ({
                    messageId: m.messageId!,
                    conversationId: m.conversationId,
                    snippet: m.text,
                    createdAt: m.createdAt,
                  })),
              ),
          ),
        );
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [filter, query, engine, store, mine]);

  const flash = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice((n) => (n === text ? null : n)), 3000);
  };
  const archive = (ids: string[], on: boolean) => {
    const real = ids.filter((id) => mine.find((x) => x.conversationId === id)?.kind !== 'personal');
    if (!real.length) return;
    void engine.setMyArchived(real, on);
    flash(
      on
        ? `${real.length === 1 ? 'Chat' : `${real.length} chats`} archived`
        : `${real.length === 1 ? 'Chat' : `${real.length} chats`} restored`,
    );
  };
  const favourite = (ids: string[], on: boolean) => {
    void engine.setMyFavourite(ids, on);
    flash(on ? 'Added to Favourites' : 'Removed from Favourites');
  };
  const toggleSelect = (id: string) =>
    setSelected((s) => {
      const next = new Set(s ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selecting = selected !== null;
  const picked = mine.filter((x) => selected?.has(x.conversationId));
  const allArchived = picked.length > 0 && picked.every((x) => x.myArchived);
  const allFav = picked.length > 0 && picked.every((x) => x.myFavourite);

  const chipLabel = (f: ChatFilter) => {
    const n =
      f === 'unread'
        ? counts.unread
        : f === 'favourites'
          ? counts.favourites
          : f === 'groups'
            ? counts.groups
            : f === 'archived'
              ? counts.archived
              : 0;
    return n > 0 && f !== 'all' ? `${CHAT_FILTER_LABEL[f]} ${n}` : CHAT_FILTER_LABEL[f];
  };

  const header = (
    <View>
      {filter !== 'archived' ? (
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
          <View
            style={[styles.search, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          >
            <Ionicons name="search" size={16} color={c.textSubtle} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search chats and people"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Search chats and people"
              autoCapitalize="none"
              style={{ flex: 1, color: c.text, paddingVertical: 8 }}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={16} color={c.textSubtle} />
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
      {filter === 'all' && counts.archived > 0 && !query ? (
        <Pressable
          onPress={() => setFilter('archived')}
          accessibilityRole="button"
          accessibilityLabel={`Archived, ${counts.archived} chats`}
          style={({ pressed }) => [styles.entry, pressed && { backgroundColor: c.surfaceSunken }]}
        >
          <View style={[styles.entryIcon, { backgroundColor: alpha(c.accent, 0.12) }]}>
            <Ionicons name="archive-outline" size={20} color={c.accent} />
          </View>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            Archived
          </Text>
          <Text variant="label" tone="accent">
            {counts.archived}
          </Text>
        </Pressable>
      ) : null}
      {filter === 'groups' ? (
        <View style={styles.summary}>
          <Text variant="meta" tone="muted">
            {counts.groups} group{counts.groups === 1 ? '' : 's'} and channels ·{' '}
            {counts.groupsCreated} created by you
          </Text>
        </View>
      ) : null}
      {filter === 'groups' && browsable > 0 ? (
        <Pressable
          onPress={() => router.push('/channels')}
          accessibilityRole="button"
          style={[styles.browse, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
        >
          <Ionicons name="compass-outline" size={18} color={c.accent} />
          <Text variant="label" tone="accent" style={{ flex: 1 }}>
            {browsable} more public channel{browsable === 1 ? '' : 's'} to browse
          </Text>
          <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
        </Pressable>
      ) : null}
      {filter === 'archived' ? (
        <View style={{ gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="meta" tone="muted" style={{ flex: 1 }}>
              {prefs.keepArchived
                ? 'These chats stay archived when new messages arrive. Only you see that they are archived.'
                : 'These chats come back to your list when a new message arrives.'}
            </Text>
            <Pressable
              onPress={() => setSettingsOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Archive settings"
            >
              <Ionicons name="settings-outline" size={20} color={c.accent} />
            </Pressable>
          </View>
          <View
            style={[styles.search, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          >
            <Ionicons name="search" size={16} color={c.textSubtle} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search archived chats and messages"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Search archived chats"
              autoCapitalize="none"
              style={{ flex: 1, color: c.text, paddingVertical: 8 }}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={16} color={c.textSubtle} />
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );

  const peopleFooter = peopleHits.length ? (
    <View style={{ paddingTop: space.md }} testID="messages-people-results">
      <Text variant="label" tone="muted" style={{ paddingHorizontal: space.lg }}>
        People
      </Text>
      {peopleHits.map((h) => (
        <Pressable
          key={h.userId}
          onPress={() => void messagePerson(h)}
          accessibilityRole="button"
          accessibilityLabel={`${h.canMessage ? 'Message' : 'Open profile of'} ${h.name}`}
          style={({ pressed }) => [styles.person, pressed && { backgroundColor: c.surfaceSunken }]}
        >
          <PersonAvatar userId={h.userId} name={h.name} fallback={h.avatar} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {h.name}
            </Text>
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {h.why}
            </Text>
          </View>
          <View
            style={[
              styles.personAction,
              { backgroundColor: h.canMessage ? alpha(c.accent, 0.12) : c.surfaceRaised },
            ]}
          >
            <Ionicons
              name={h.canMessage ? 'chatbubble-outline' : 'person-outline'}
              size={14}
              color={h.canMessage ? c.accent : c.textSubtle}
            />
            <Text variant="meta" tone={h.canMessage ? 'accent' : 'subtle'}>
              {h.canMessage ? 'Message' : 'Profile'}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  ) : undefined;

  const footer =
    filter !== 'archived' ? (
      peopleFooter
    ) : filter === 'archived' && hits?.length ? (
      <View style={{ paddingTop: space.md }}>
        <Text variant="label" tone="muted" style={{ paddingHorizontal: space.lg }}>
          Messages in archived chats
        </Text>
        {hits.map((h) => {
          const conv = mine.find((x) => x.conversationId === h.conversationId);
          return (
            <Pressable
              key={h.messageId}
              onPress={() =>
                router.push({
                  pathname: '/conversation/[id]',
                  params: { id: h.conversationId, focus: h.messageId },
                })
              }
              accessibilityRole="button"
              style={({ pressed }) => [styles.hit, pressed && { backgroundColor: c.surfaceSunken }]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                  {conv ? conversationTitle(conv, nameOf, selfId) : 'Archived chat'}
                </Text>
                <Text variant="meta" tone="subtle">
                  {relativeTime(h.createdAt)}
                </Text>
              </View>
              <Text variant="label" tone="muted" numberOfLines={2}>
                {h.snippet}
              </Text>
            </Pressable>
          );
        })}
      </View>
    ) : undefined;

  return (
    <Screen>
      {selecting ? (
        <View style={[styles.header, { gap: space.sm }]}>
          <Pressable
            onPress={() => setSelected(null)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Cancel selection"
          >
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
          <Text variant="title" style={{ flex: 1 }}>
            {selected.size} selected
          </Text>
          <Pressable
            onPress={() => {
              favourite([...selected], !allFav);
              setSelected(null);
            }}
            disabled={!selected.size}
            accessibilityRole="button"
            accessibilityLabel={allFav ? 'Remove from Favourites' : 'Add to Favourites'}
            style={[styles.iconBtn, { backgroundColor: c.surfaceRaised }]}
          >
            <Ionicons name={allFav ? 'star' : 'star-outline'} size={20} color={c.warning} />
          </Pressable>
          <Pressable
            onPress={() => {
              archive([...selected], !allArchived);
              setSelected(null);
            }}
            disabled={!selected.size}
            accessibilityRole="button"
            accessibilityLabel={allArchived ? 'Restore selected chats' : 'Archive selected chats'}
            style={[styles.iconBtn, { backgroundColor: c.accent }]}
          >
            <Ionicons
              name={allArchived ? 'arrow-undo-outline' : 'archive-outline'}
              size={20}
              color={c.onAccent}
            />
          </Pressable>
        </View>
      ) : (
        <>
          <AppHeader
            title={filter === 'archived' ? 'Archived' : 'Connect'}
            left={
              filter === 'archived' ? (
                <Pressable
                  onPress={() => {
                    setFilter('all');
                    setQuery('');
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Back to all chats"
                >
                  <Ionicons name="arrow-back" size={22} color={c.text} />
                </Pressable>
              ) : undefined
            }
            right={
              <>
                {filter !== 'archived' ? <FeatureHelp id="messages" /> : null}
                <HeaderButton
                  icon="checkmark-circle-outline"
                  label="Select chats"
                  onPress={() => setSelected(new Set())}
                />
                <HeaderButton
                  icon="options-outline"
                  label="Chat management"
                  onPress={() => router.push('/chat-management')}
                />
                <HeaderButton
                  icon="compass-outline"
                  label="Browse channels"
                  onPress={() => router.push('/channels')}
                />
                <HeaderButton
                  icon="create-outline"
                  label="New conversation"
                  filled
                  onPress={() => router.push('/new-conversation')}
                />
              </>
            }
          />
          {filter !== 'archived' ? <ConnectShortcuts /> : null}
        </>
      )}
      <ConnectivityBanner />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={styles.filters}
        accessibilityRole="tablist"
        accessibilityLabel="Filter chats"
      >
        {CHAT_FILTERS.map((f) => {
          const active = f === filter;
          return (
            <Pressable
              key={f}
              onPress={() => {
                setFilter(f);
                setQuery('');
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              aria-selected={active}
              accessibilityLabel={chipLabel(f)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? alpha(c.accent, 0.16) : c.surfaceRaised,
                  borderColor: active ? alpha(c.accent, 0.5) : c.border,
                },
              ]}
            >
              <Text variant="label" tone={active ? 'accent' : 'muted'}>
                {chipLabel(f)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {notice ? (
        <View style={[styles.notice, { backgroundColor: alpha(c.accent, 0.12) }]}>
          <Text variant="meta" tone="accent" accessibilityLiveRegion="polite">
            {notice}
          </Text>
        </View>
      ) : null}
      {loading ? (
        <ConversationSkeleton />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(x) => x.conversationId}
          renderItem={({ item }) => (
            <ConversationRow
              c={item}
              nameOf={nameOf}
              selfId={selfId}
              selecting={selecting}
              selected={!!selected?.has(item.conversationId)}
              onToggleSelect={() => toggleSelect(item.conversationId)}
              onLongPress={() => setMenuFor(item)}
              onSwipe={(a) =>
                a === 'archive'
                  ? archive([item.conversationId], !item.myArchived)
                  : favourite([item.conversationId], !item.myFavourite)
              }
            />
          )}
          contentContainerStyle={{ paddingBottom: 120 }}
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          refreshControl={
            <RefreshControl
              refreshing={!!engineState?.syncing}
              onRefresh={() => void workspace?.engine.resume()}
              tintColor={c.accent}
            />
          }
          ListEmptyComponent={
            hits?.length ? undefined : (
              <Text tone="muted" style={{ padding: space.xl, textAlign: 'center' }}>
                {query && filter !== 'archived'
                  ? peopleHits.length
                    ? 'No chats match. People you can message are below.'
                    : 'No chats or people match.'
                  : query
                    ? 'No archived chats match.'
                    : filter === 'all'
                      ? 'No conversations on this device yet. Tap the pencil to start one.'
                      : filter === 'archived'
                        ? 'No archived chats. Hold a chat and choose Archive to tidy your list.'
                        : filter === 'favourites'
                          ? 'No favourites yet. Hold a chat and choose Add to Favourites.'
                          : filter === 'unread'
                            ? 'You are all caught up.'
                            : 'No groups yet.'}
              </Text>
            )
          }
        />
      )}
      <OptionsSheet<MenuKey>
        visible={!!menuFor}
        title={menuFor ? conversationTitle(menuFor, nameOf, selfId) : ''}
        subtitle="Only you see where your chats are filed."
        options={
          menuFor
            ? [
                { key: 'open', label: 'Open chat', icon: 'chatbubble-outline' },
                menuFor.myFavourite
                  ? { key: 'unfavourite', label: 'Remove from Favourites', icon: 'star' }
                  : { key: 'favourite', label: 'Add to Favourites', icon: 'star-outline' },
                ...(menuFor.kind === 'personal'
                  ? []
                  : [
                      menuFor.myArchived
                        ? {
                            key: 'unarchive' as const,
                            label: 'Unarchive chat',
                            icon: 'arrow-undo-outline' as const,
                          }
                        : {
                            key: 'archive' as const,
                            label: 'Archive chat',
                            icon: 'archive-outline' as const,
                          },
                    ]),
                { key: 'select', label: 'Select chats', icon: 'checkmark-circle-outline' },
                ...(menuFor.kind === 'personal'
                  ? []
                  : [
                      {
                        key: 'deleteChat' as const,
                        label: 'Delete chat',
                        icon: 'trash-outline' as const,
                      },
                    ]),
              ]
            : []
        }
        onPick={(k) => {
          const x = menuFor!;
          if (k === 'open')
            router.push({ pathname: '/conversation/[id]', params: { id: x.conversationId } });
          if (k === 'archive' || k === 'unarchive') archive([x.conversationId], k === 'archive');
          if (k === 'favourite' || k === 'unfavourite')
            favourite([x.conversationId], k === 'favourite');
          if (k === 'select') setSelected(new Set([x.conversationId]));
          if (k === 'deleteChat')
            confirmThen(
              'Delete this chat?',
              'Its messages are removed from your devices only. Others keep theirs and aren’t told. Restore it from Recently Deleted.',
              'Delete chat',
              () =>
                void engine
                  .deleteChat(x.conversationId)
                  .then(() => flash('Chat deleted. Restore it from Recently Deleted.'))
                  .catch((e: unknown) => flash(e instanceof Error ? e.message : String(e))),
            );
        }}
        onClose={() => setMenuFor(null)}
      />
      <ArchiveSettingsSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.md,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  browse: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  filters: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  entryIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summary: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  personAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    borderRadius: 999,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  notice: {
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.md,
  },
  hit: { paddingHorizontal: space.lg, paddingVertical: space.sm, gap: 2 },
});
