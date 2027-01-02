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
  useWindowDimensions,
  View,
} from 'react-native';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { PostCard, PostThumb } from '../../components/posts/PostCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { pendingPosts, POST_CREATE_ACTIONS, POSTS } from '../../lib/posts';
import { usePostFeed, usePostingMe } from '../../state/usePosts';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { LogoLoader, EmptyIcon } from '../../components/AnimatedLogo';

/** The feed: Following and Discover, a format filter, and a hashtag's posts (?tag=). */
function Feed() {
  const { tag } = useLocalSearchParams<{ tag?: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const me = usePostingMe();
  const [tab, setTab] = useState<'feed' | 'discover'>('feed');
  const [format, setFormat] = useState<PostFormat | null>(null);
  const [layout, setLayout] = useState<'list' | 'grid'>('list');
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - space.lg * 2 - 4) / 3);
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
              style={[styles.prompt, { backgroundColor: alpha(c.accent, theme.dark ? 0.2 : 0.1) }]}
              accessibilityRole="button"
            >
              <Text variant="label">Start a post…</Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.xs }}
          >
            {POST_CREATE_ACTIONS.filter((a) => a.quick || a.format === 'reel').map((a, i) => (
              <Pressable
                key={a.key}
                onPress={() => router.push(a.href as never)}
                style={[styles.quick, { borderColor: c.border }]}
                accessibilityRole="button"
              >
                <View style={[styles.kind, { backgroundColor: KINDS[i % KINDS.length] }]}>
                  <Ionicons
                    name={a.icon as keyof typeof Ionicons.glyphMap}
                    size={15}
                    color="#fff"
                  />
                </View>
                <Text variant="label">{a.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      <View style={styles.row}>
        <View
          style={[styles.layout, { backgroundColor: c.surfaceSunken }]}
          accessibilityRole="radiogroup"
          accessibilityLabel="Layout"
        >
          {(
            [
              ['list', 'list-outline', 'List'],
              ['grid', 'grid-outline', 'Grid'],
            ] as const
          ).map(([k, icon, label]) => (
            <Pressable
              key={k}
              onPress={() => setLayout(k)}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ selected: layout === k }}
              style={[styles.layoutBtn, layout === k && { backgroundColor: c.surface }]}
            >
              <Ionicons name={icon} size={17} color={layout === k ? c.accent : c.textMuted} />
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={() => router.push('/posts/reels')}
          accessibilityRole="button"
          style={[styles.reels, { backgroundColor: alpha(c.accent, 0.12) }]}
        >
          <Ionicons name="film-outline" size={16} color={c.accent} />
          <Text variant="label" style={{ color: c.accent }}>
            Reels
          </Text>
        </Pressable>
      </View>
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
        key={layout}
        numColumns={layout === 'grid' ? 3 : 1}
        columnWrapperStyle={layout === 'grid' ? { gap: 2 } : undefined}
        renderItem={({ item }) =>
          layout === 'grid' ? (
            <Pressable
              onPress={() => router.push(`/posts/${item.post.postId}`)}
              accessibilityRole="button"
              accessibilityLabel={item.post.title || item.post.text || 'Open post'}
            >
              <PostThumb post={item.post} size={tile} />
            </Pressable>
          ) : (
            <PostCard item={item} />
          )
        }
        ListHeaderComponent={header}
        ItemSeparatorComponent={() => <View style={{ height: layout === 'grid' ? 2 : space.md }} />}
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
            <LogoLoader style={{ marginTop: space.xl }} />
          ) : (
            <View style={{ alignItems: 'center', gap: space.md, marginTop: space.xl }}>
              <EmptyIcon icon="newspaper-outline" size={40} />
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

/** The colours of the post kinds, as on the web. White icons stay readable on all. */
const KINDS = ['#0B7A54', '#C93A2B', '#B04A08', '#0F766E', '#4D7C0F', '#A16207', '#BE3455'];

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
    borderRadius: 18,
    borderTopLeftRadius: 5,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  quick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 4,
    paddingRight: 12,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  kind: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', borderRadius: radius.pill, padding: 3 },
  layout: { flexDirection: 'row', borderRadius: radius.pill, padding: 3 },
  layoutBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill },
  reels: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    marginLeft: 'auto',
  },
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

export default withSection('feed', Feed);
