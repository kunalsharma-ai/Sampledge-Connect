import { Ionicons } from '@expo/vector-icons';
import {
  POST_FORMATS,
  POST_FORMAT_LABEL,
  compactCount,
  type ContentPage,
  type PostContentTab,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { withVoiceShortcut } from '../components/voice/VoiceShortcut';
import { Button } from '../components/Button';
import { PostThumb } from '../components/posts/PostCard';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { confirmThen } from '../lib/confirm';
import { POSTS } from '../lib/posts';
import { usePostActions, usePostFeed } from '../state/usePosts';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { withSection } from '../ui/section';

const TABS: { key: PostContentTab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'published', label: 'Published' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'archived', label: 'Archived' },
  { key: 'private', label: 'Private' },
  ...POST_FORMATS.map((f) => ({ key: f as PostContentTab, label: POST_FORMAT_LABEL[f].many })),
  { key: 'reposts', label: 'Reposts' },
  { key: 'saved', label: 'Saved' },
  { key: 'mentions', label: 'Mentions' },
];

/** My content: everything you've posted, planned and saved, by status and by type, with bulk actions. */
function Content() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();
  const actions = usePostActions();
  const [tab, setTab] = useState<PostContentTab>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'newest' | 'top'>('newest');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const params = new URLSearchParams({ tab, sort, ...(q.trim() ? { q: q.trim() } : {}) });
  const list = usePostFeed<ContentPage>(`${POSTS}/content?${params}`, (p) => p.items);
  const counts = list.page?.counts;
  const totals = list.page?.totals;
  const cell = Math.floor((Math.min(width, 700) - space.lg * 2 - 4) / 3);
  const own = !['reposts', 'saved', 'mentions'].includes(tab);
  const selecting = selected.size > 0;
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const bulk = (action: string) => {
    void actions.bulk([...selected], action);
    setSelected(new Set());
  };
  const [refreshing, setRefreshing] = useState(false);

  const stats = [
    { label: 'Posts', value: counts?.published ?? 0, icon: 'paper-plane-outline' as const },
    { label: 'Scheduled', value: counts?.scheduled ?? 0, icon: 'time-outline' as const },
    { label: 'Drafts', value: counts?.drafts ?? 0, icon: 'create-outline' as const },
    { label: 'Reactions', value: totals?.reactions ?? 0, icon: 'heart-outline' as const },
    { label: 'Comments', value: totals?.comments ?? 0, icon: 'chatbubble-outline' as const },
    { label: 'Reposts', value: totals?.reposts ?? 0, icon: 'repeat' as const },
  ];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'My content',
          headerRight: withVoiceShortcut(() => (
            <Pressable
              onPress={() => router.push('/posts/calendar')}
              accessibilityRole="button"
              accessibilityLabel="Publishing calendar"
              hitSlop={8}
            >
              <Ionicons name="calendar-outline" size={22} color={c.accent} />
            </Pressable>
          )),
        }}
      />
      <FlatList
        data={list.items}
        numColumns={3}
        key="grid"
        keyExtractor={(i) => i.key}
        columnWrapperStyle={{ gap: 2 }}
        contentContainerStyle={{ padding: space.lg, gap: 2, paddingBottom: 120 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await list.reload();
              setRefreshing(false);
            }}
          />
        }
        onEndReached={() => void list.loadMore()}
        ListHeaderComponent={
          <View style={{ gap: space.md, marginBottom: space.md }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: space.sm }}
            >
              {stats.map((s) => (
                <View
                  key={s.label}
                  style={[styles.stat, { backgroundColor: c.surface, borderColor: c.border }]}
                >
                  <Ionicons name={s.icon} size={16} color={c.accent} />
                  <Text variant="title">{compactCount(s.value)}</Text>
                  <Text variant="meta" tone="subtle">
                    {s.label}
                  </Text>
                </View>
              ))}
            </ScrollView>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {TABS.map((t) => {
                const on = t.key === tab;
                const n = counts?.[t.key];
                return (
                  <Pressable
                    key={t.key}
                    onPress={() => {
                      setTab(t.key);
                      setSelected(new Set());
                    }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    style={[styles.chip, { backgroundColor: on ? c.accent : alpha(c.text, 0.06) }]}
                  >
                    <Text
                      variant="label"
                      style={{ color: on ? c.onAccent : n ? c.text : c.textSubtle }}
                    >
                      {t.label}
                      {n !== undefined ? ` ${n}` : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="Search your posts"
                placeholderTextColor={c.textSubtle}
                style={[styles.search, { color: c.text, backgroundColor: c.surfaceSunken }]}
              />
              <Pressable
                onPress={() => setSort(sort === 'newest' ? 'top' : 'newest')}
                style={[
                  styles.chip,
                  { backgroundColor: alpha(c.text, 0.06), justifyContent: 'center' },
                ]}
              >
                <Text variant="label">{sort === 'newest' ? 'Newest' : 'Top'}</Text>
              </Pressable>
            </View>
            {own ? (
              <Text variant="meta" tone="subtle">
                Tap to open. Long-press to select several.
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const p = item.post;
          const on = selected.has(p.postId);
          return (
            <Pressable
              onPress={() =>
                selecting && p.mine
                  ? toggle(p.postId)
                  : p.status === 'published'
                    ? router.push(`/posts/${p.postId}`)
                    : router.push(`/posts/new?edit=${p.postId}`)
              }
              onLongPress={() => own && p.mine && toggle(p.postId)}
              accessibilityRole="button"
              accessibilityLabel={`${POST_FORMAT_LABEL[p.format].one}: ${p.title || p.text}`}
            >
              <PostThumb post={p} size={cell} />
              {on ? (
                <View
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      backgroundColor: alpha(c.accent, 0.35),
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  ]}
                >
                  <Ionicons name="checkmark-circle" size={28} color="#fff" />
                </View>
              ) : null}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          list.loading ? (
            <ActivityIndicator />
          ) : (
            <View style={{ alignItems: 'center', gap: space.md, marginTop: space.xl }}>
              <Text variant="heading">Nothing here yet</Text>
              <Button title="Create" icon="add" onPress={() => router.push('/posts/new')} />
            </View>
          )
        }
      />
      {selecting ? (
        <View style={[styles.bar, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
          <Text variant="label">{selected.size} selected</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.sm }}
          >
            <Button title="Archive" kind="quiet" onPress={() => bulk('archive')} />
            <Button title="Unarchive" kind="quiet" onPress={() => bulk('unarchive')} />
            <Button title="Comments off" kind="quiet" onPress={() => bulk('comments_off')} />
            <Button title="Comments on" kind="quiet" onPress={() => bulk('comments_on')} />
            <Button
              title="Delete"
              kind="danger"
              onPress={() =>
                confirmThen(
                  `Delete ${selected.size} posts?`,
                  'They’re removed for everyone. This can’t be undone.',
                  'Delete',
                  () => bulk('delete'),
                )
              }
            />
            <Button title="Clear" kind="quiet" onPress={() => setSelected(new Set())} />
          </ScrollView>
        </View>
      ) : (
        <Pressable
          onPress={() => router.push('/posts/new')}
          accessibilityRole="button"
          accessibilityLabel="Create"
          style={[styles.fab, { backgroundColor: c.accent }]}
        >
          <Ionicons name="add" size={28} color={c.onAccent} />
        </Pressable>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stat: {
    width: 96,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: 2,
  },
  chip: { borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  search: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    fontSize: 15,
  },
  bar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: space.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: space.sm,
  },
  fab: {
    position: 'absolute',
    right: space.lg,
    bottom: space.xl,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
});

export default withSection('feed', Content);
