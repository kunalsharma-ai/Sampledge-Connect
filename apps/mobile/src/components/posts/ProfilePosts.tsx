import { Ionicons } from '@expo/vector-icons';
import {
  POST_TABS,
  POST_TAB_IDS,
  compactCount,
  tabFormats,
  type PostTab,
  type ProfilePostsPage,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { POSTS } from '../../lib/posts';
import { useNet } from '../../state/useNetwork';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { PostThumb } from './PostCard';

/** How many of a person's posts a tab holds (from the per-format counts). */
export function tabCount(page: ProfilePostsPage, tab: PostTab): number {
  const f = tabFormats(tab);
  return f ? f.reduce((n, x) => n + (page.counts[x] ?? 0), 0) : page.counts.all;
}

/**
 * A person's posts on their profile: an Instagram-style 3-column grid with tabs (Posts,
 * Photos, Videos, Reels, Articles, Events), pinned first. Empty tabs are hidden.
 * `inset` is the horizontal padding of the screen around it, so tiles fill the width.
 */
export function ProfilePosts({ userId, inset = space.lg }: { userId: string; inset?: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<PostTab>('posts');
  const { data, loading } = useNet<ProfilePostsPage>(
    `${POSTS}/by/${userId}${tab === 'posts' ? '' : `?tab=${tab}`}`,
  );
  // Counts come with every page: keep the last ones so the tabs don't flicker while loading.
  const [last, setLast] = useState<ProfilePostsPage | null>(null);
  useEffect(() => {
    if (data) setLast(data);
  }, [data]);
  const page = data ?? last;
  if (!page) return loading ? <ActivityIndicator style={{ margin: space.lg }} /> : null;

  const tabs = POST_TAB_IDS.filter((t) => t === 'posts' || tabCount(page, t) > 0);
  const tile = Math.floor((width - inset * 2 - 4) / 3);
  const reels = tab === 'reels';

  return (
    <View style={{ gap: space.sm }} testID="profile-posts">
      <View style={styles.head}>
        <Text variant="heading">Posts</Text>
        <Text variant="meta" tone="subtle">
          {compactCount(page.counts.all)}
        </Text>
      </View>
      {!page.canSee ? (
        <View style={[styles.private, { backgroundColor: c.surfaceSunken }]}>
          <Ionicons name="lock-closed-outline" size={18} color={c.textMuted} />
          <Text tone="muted" style={{ flex: 1 }}>
            This account is private. Follow them and wait for them to accept to see their posts.
          </Text>
        </View>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.tabs, { borderColor: c.border }]}
          >
            {tabs.map((t) => (
              <Pressable
                key={t}
                onPress={() => setTab(t)}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === t }}
                style={styles.tab}
              >
                <Text variant="label" tone={tab === t ? 'default' : 'muted'}>
                  {POST_TABS[t].label}
                  {t === 'posts' ? '' : ` ${tabCount(page, t)}`}
                </Text>
                {tab === t ? (
                  <Animated.View
                    entering={FadeIn.duration(180)}
                    style={[styles.underline, { backgroundColor: c.accent }]}
                  />
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
          {page.items.length === 0 ? (
            <Text tone="subtle" style={{ textAlign: 'center', padding: space.lg }}>
              {loading ? 'Loading…' : 'Nothing here yet.'}
            </Text>
          ) : (
            <View style={styles.grid}>
              {page.items.map((p) => (
                <Pressable
                  key={p.postId}
                  onPress={() => router.push(`/posts/${p.postId}`)}
                  accessibilityRole="button"
                  accessibilityLabel={p.title || p.text || 'Open post'}
                  style={{ width: tile, height: reels ? Math.round((tile * 16) / 9) : tile }}
                >
                  <PostThumb post={p} size={tile} />
                  {p.pinned ? (
                    <Ionicons name="pin" size={14} color="#fff" style={styles.pin} />
                  ) : null}
                  {p.counts.reactions !== null ? (
                    <View style={styles.likes}>
                      <Ionicons name="heart" size={11} color="#fff" />
                      <Text variant="meta" style={{ color: '#fff' }}>
                        {compactCount(p.counts.reactions)}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  tabs: { gap: space.xs, borderBottomWidth: StyleSheet.hairlineWidth, flexGrow: 1 },
  tab: { paddingHorizontal: space.md, paddingTop: 6, paddingBottom: 9 },
  underline: { position: 'absolute', left: 8, right: 8, bottom: 0, height: 2, borderRadius: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  private: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
  },
  pin: { position: 'absolute', top: 6, left: 6 },
  likes: {
    position: 'absolute',
    left: 6,
    bottom: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
});
