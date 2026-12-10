import { Ionicons } from '@expo/vector-icons';
import { compactCount, type FeedItem, type Post } from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Share, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { Text } from '../../components/Text';
import { trackPostView } from '../../lib/insights';
import { POSTS } from '../../lib/posts';
import { usePostActions, usePostFeed } from '../../state/usePosts';
import { space } from '../../theme/themes';

/**
 * Reels: one vertical video per screen, swipe up for the next. The one on screen plays (muted
 * until you turn the sound on); like, comment and share on the side.
 */
export default function Reels() {
  const feed = usePostFeed(`${POSTS}/feed?tab=videos`);
  const items = feed.items.filter((i) => i.post.media[0]?.mimeType.startsWith('video/'));
  const [h, setH] = useState(0);
  const [active, setActive] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const onViewable = useRef(
    ({
      viewableItems,
    }: {
      viewableItems: { index?: number | null; isViewable: boolean; item: FeedItem }[];
    }) => {
      const v = viewableItems.find((x) => x.isViewable);
      if (v?.item) setActive(v.item.key);
    },
  ).current;

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flex: 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
        {h ? (
          <FlatList
            data={items}
            keyExtractor={(i) => i.key}
            pagingEnabled
            snapToInterval={h}
            decelerationRate="fast"
            showsVerticalScrollIndicator={false}
            getItemLayout={(_, i) => ({ length: h, offset: h * i, index: i })}
            onViewableItemsChanged={onViewable}
            viewabilityConfig={{ itemVisiblePercentThreshold: 70 }}
            onEndReached={() => void feed.loadMore()}
            renderItem={({ item }) => (
              <Reel
                post={item.post}
                height={h}
                active={active === item.key}
                muted={muted}
                setMuted={setMuted}
              />
            )}
            ListEmptyComponent={
              feed.loading ? (
                <ActivityIndicator style={{ marginTop: 200 }} color="#fff" />
              ) : (
                <View style={[styles.empty, { height: h }]}>
                  <Ionicons name="film-outline" size={44} color="#fff9" />
                  <Text style={{ color: '#fff' }} variant="heading">
                    No reels yet
                  </Text>
                  <Text style={{ color: '#fffb', textAlign: 'center' }}>
                    Short vertical videos from people you follow show here.
                  </Text>
                </View>
              )
            }
          />
        ) : null}
      </View>
      <SafeAreaView edges={['top']} style={styles.top} pointerEvents="box-none">
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={10}
          style={styles.round}
        >
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </Pressable>
        <Text variant="title" style={{ color: '#fff' }}>
          Reels
        </Text>
        <Pressable
          onPress={() => router.push('/posts/new?format=reel')}
          accessibilityRole="button"
          accessibilityLabel="Make a reel"
          hitSlop={10}
          style={styles.round}
        >
          <Ionicons name="camera-outline" size={22} color="#fff" />
        </Pressable>
      </SafeAreaView>
    </View>
  );
}

function Reel({
  post,
  height,
  active,
  muted,
  setMuted,
}: {
  post: Post;
  height: number;
  active: boolean;
  muted: boolean;
  setMuted: (m: boolean) => void;
}) {
  const m = post.media[0]!;
  const actions = usePostActions();
  const viewed = useRef(false);
  const player = useVideoPlayer({ uri: m.url }, (p) => {
    p.loop = !m.trim;
    p.muted = true;
    if (m.trim) {
      p.currentTime = m.trim.startMs / 1000;
      p.timeUpdateEventInterval = 0.25;
    }
  });
  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);
  useEffect(() => {
    if (active) {
      player.play();
      if (!viewed.current) {
        viewed.current = true;
        trackPostView(post.postId);
      }
    } else player.pause();
  }, [active, player, post.postId]);
  useEffect(() => {
    const t = m.trim;
    if (!t) return;
    const sub = player.addListener('timeUpdate', (e: { currentTime: number }) => {
      if (e.currentTime >= t.endMs / 1000 || e.currentTime < t.startMs / 1000 - 0.3)
        player.currentTime = t.startMs / 1000;
    });
    return () => sub.remove();
  }, [player, m.trim]);

  const liked = !!post.myReaction;
  return (
    <View style={{ height, backgroundColor: '#000' }}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
        accessibilityLabel={m.alt || post.text || 'Reel'}
      />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => (player.playing ? player.pause() : player.play())}
        accessibilityRole="button"
        accessibilityLabel="Play or pause"
      />
      <LinearGradient colors={['transparent', '#000c']} style={styles.shade} pointerEvents="none" />
      <View style={styles.caption} pointerEvents="box-none">
        <Pressable
          onPress={() => router.push(`/network/person/${post.author.userId}` as never)}
          style={styles.author}
          accessibilityRole="button"
        >
          <Avatar name={post.author.displayName} uri={post.author.avatarUrl} size={32} />
          <Text variant="label" style={{ color: '#fff' }}>
            {post.author.displayName}
          </Text>
        </Pressable>
        {post.text ? (
          <Text numberOfLines={3} style={{ color: '#fff' }}>
            {post.text}
          </Text>
        ) : null}
      </View>
      <View style={styles.side}>
        <Side
          icon={liked ? 'heart' : 'heart-outline'}
          color={liked ? '#ff3b5c' : '#fff'}
          label={liked ? 'Unlike' : 'Like'}
          count={post.counts.reactions}
          disabled={!post.can.react}
          onPress={() => void actions.react(post.postId, liked ? null : 'like')}
        />
        <Side
          icon="chatbubble-outline"
          label="Comments"
          count={post.counts.comments}
          onPress={() => router.push(`/posts/${post.postId}`)}
        />
        <Side
          icon="paper-plane-outline"
          label="Share"
          disabled={!post.can.share}
          onPress={async () => {
            try {
              await Share.share({
                message: `${post.title || post.text.slice(0, 80)}\n${post.author.displayName} on SampConnect`,
              });
              void actions.shared(post.postId, 'device');
            } catch {
              /* cancelled */
            }
          }}
        />
        <Side
          icon={muted ? 'volume-mute' : 'volume-high'}
          label={muted ? 'Sound on' : 'Sound off'}
          onPress={() => setMuted(!muted)}
        />
      </View>
    </View>
  );
}

function Side({
  icon,
  label,
  count,
  onPress,
  disabled,
  color = '#fff',
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  count?: number | null;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={{ alignItems: 'center', gap: 2, opacity: disabled ? 0.4 : 1 }}
    >
      <Ionicons name={icon} size={30} color={color} />
      {count !== undefined && count !== null ? (
        <Text variant="meta" style={{ color: '#fff', fontWeight: '600' }}>
          {compactCount(count)}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingTop: space.sm,
  },
  round: { padding: 6, borderRadius: 20, backgroundColor: '#0004' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%' },
  caption: { position: 'absolute', left: space.lg, right: 80, bottom: space.xl, gap: space.sm },
  author: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  side: {
    position: 'absolute',
    right: space.md,
    bottom: space.xl,
    gap: space.lg,
    alignItems: 'center',
  },
  empty: { alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
});
