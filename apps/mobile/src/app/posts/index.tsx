import { Ionicons } from '@expo/vector-icons';
import { POST_FORMATS, POST_FORMAT_LABEL, type PostFormat } from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { PostCard } from '../../components/posts/PostCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { pendingPosts, POST_CREATE_ACTIONS, POSTS } from '../../lib/posts';
import { usePostFeed, usePostingMe } from '../../state/usePosts';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/** The feed: Following and Discover, a format filter, and a hashtag's posts (?tag=). */
export default function Feed() {
  const { tag } = useLocalSearchParams<{ tag?: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const me = usePostingMe();
  const [tab, setTab] = useState<'feed' | 'discover'>('feed');
  const [format, setFormat] = useState<PostFormat | null>(null);
  const q = format ? `?format=${format}` : '';
  const path = tag ? `${POSTS}/tags/${encodeURIComponent(tag)}${q}` : `${POSTS}/${tab}${q}`;
  const feed = usePostFeed(path);
  const [refreshing, setRefreshing] = useState(false);
  const posting = pendingPosts(feed.pending);

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      {tag ? null : (
        <View style={[styles.start, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.row}>
            <Avatar name={me?.displayName ?? 'You'} uri={me?.avatarUrl} size={38} />
            <Pressable
              onPress={() => router.push('/posts/new')}
              style={[styles.prompt, { borderColor: c.border }]}
              accessibilityRole="button"
            >
              <Text tone="subtle">Start a post…</Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.xs }}
          >
            {POST_CREATE_ACTIONS.filter((a) => a.quick || a.format === 'reel').map((a) => (
              <Pressable
                key={a.key}
                onPress={() => router.push(a.href as never)}
                style={[styles.quick]}
                accessibilityRole="button"
              >
                <Ionicons
                  name={a.icon as keyof typeof Ionicons.glyphMap}
                  size={16}
                  color={c.accent}
                />
                <Text variant="label" tone="muted">
                  {a.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {tag ? null : (
        <View style={[styles.tabs, { backgroundColor: c.surfaceSunken }]}>
          {(['feed', 'discover'] as const).map((t) => (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[styles.tab, tab === t && { backgroundColor: c.surface }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t }}
            >
              <Text variant="label" tone={tab === t ? 'default' : 'muted'}>
                {t === 'feed' ? 'Following' : 'Discover'}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {([null, ...POST_FORMATS] as const).map((f) => (
          <Pressable
            key={f ?? 'all'}
            onPress={() => setFormat(f)}
            style={[
              styles.chip,
              {
                borderColor: f === format ? c.accent : c.border,
                backgroundColor: f === format ? c.accent : 'transparent',
              },
            ]}
          >
            <Text variant="label" style={{ color: f === format ? c.onAccent : c.textMuted }}>
              {f ? POST_FORMAT_LABEL[f].many : 'All'}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {posting.length ? (
        <View style={[styles.posting, { backgroundColor: alpha(c.accent, 0.1) }]}>
          <ActivityIndicator size="small" color={c.accent} />
          <Text variant="label">
            {posting.length === 1 ? 'Posting…' : `Posting ${posting.length} posts…`} It goes as soon
            as you’re online.
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: tag ? `#${tag}` : 'Feed' }} />
      <FlatList
        data={feed.items}
        keyExtractor={(i) => i.key}
        renderItem={({ item }) => <PostCard item={item} />}
        ListHeaderComponent={header}
        ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
        contentContainerStyle={{ padding: space.lg, paddingBottom: 100 }}
        onEndReached={() => void feed.loadMore()}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await feed.reload();
              setRefreshing(false);
            }}
          />
        }
        ListEmptyComponent={
          feed.loading ? (
            <ActivityIndicator style={{ marginTop: space.xl }} />
          ) : (
            <View style={{ alignItems: 'center', gap: space.md, marginTop: space.xl }}>
              <Ionicons name="newspaper-outline" size={40} color={c.textSubtle} />
              <Text variant="heading">
                {tag ? `No posts with #${tag} yet` : 'Nothing here yet'}
              </Text>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                Follow and connect with people to see their posts, or share the first one.
              </Text>
              <Button title="Create a post" icon="add" onPress={() => router.push('/posts/new')} />
            </View>
          )
        }
        ListFooterComponent={
          feed.loadingMore ? <ActivityIndicator style={{ margin: space.lg }} /> : undefined
        }
      />
      <Pressable
        onPress={() => router.push('/posts/new')}
        accessibilityRole="button"
        accessibilityLabel="Create a post"
        style={[styles.fab, { backgroundColor: c.accent }]}
      >
        <Ionicons name="add" size={28} color={c.onAccent} />
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  start: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: space.sm,
  },
  prompt: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  quick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  tabs: { flexDirection: 'row', borderRadius: radius.pill, padding: 3 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: radius.pill },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5 },
  posting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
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
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
});
