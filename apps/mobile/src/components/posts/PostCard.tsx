import { Ionicons } from '@expo/vector-icons';
import {
  CELEBRATION_META,
  POST_AUDIENCE_LABEL,
  POST_REACTIONS,
  POST_REACTION_META,
  compactCount,
  uuidv7,
  type FeedItem,
  type Post,
  type PostMedia,
  type PostReaction,
} from '@sampledge/contracts';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { memo, useEffect, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  Alert,
  type AlertButton,
  FlatList,
  Image,
  Linking,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { confirmThen } from '../../lib/confirm';
import { trackPostImpression, trackPostLinkClick, trackPostView } from '../../lib/insights';
import { shortAgo } from '../../lib/posts';
import { useWorkspace } from '../../state/AppProvider';
import { usePostActions } from '../../state/usePosts';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { LookImage } from './LookImage';
import { Text } from '../Text';
import { PersonLink } from '../PersonLink';
import { openAddress } from '../../lib/openAddress';

const AUDIENCE_ICON = {
  public: 'globe-outline',
  followers: 'people-outline',
  connections: 'person-add-outline',
  selected: 'people-circle-outline',
  only_me: 'lock-closed-outline',
} as const;

/** Text with #hashtags and @mentions in the accent colour (hashtags open their feed). */
export function RichText({ text, numberOfLines }: { text: string; numberOfLines?: number }) {
  const parts = text.split(/((?:^|\s)[#@][\p{L}\p{N}_.]+)/u);
  return (
    <Text numberOfLines={numberOfLines}>
      {parts.map((p, i) => {
        const m = /^(\s?)([#@])([\p{L}\p{N}_.]+)$/u.exec(p);
        if (!m) return p;
        return (
          <Text key={i}>
            {m[1]}
            <Text
              tone="accent"
              variant="bodyStrong"
              onPress={
                m[2] === '#'
                  ? () => router.push(`/posts?tag=${encodeURIComponent(m[3]!.toLowerCase())}`)
                  : undefined
              }
            >
              {m[2]}
              {m[3]}
            </Text>
          </Text>
        );
      })}
    </Text>
  );
}

function Video({
  media,
  postId,
  vertical,
}: {
  media: PostMedia;
  postId: string;
  vertical?: boolean;
  poster?: string;
}) {
  const trim = media.trim;
  const player = useVideoPlayer({ uri: media.url }, (p) => {
    p.loop = !!vertical && !trim;
    if (trim) {
      p.currentTime = trim.startMs / 1000;
      p.timeUpdateEventInterval = 0.25;
    }
  });
  const started = useRef(false);
  // Keep playback inside the trim: start at its start, stop (reels: loop) at its end.
  useEffect(() => {
    if (!trim) return;
    const start = trim.startMs / 1000;
    const end = trim.endMs / 1000;
    const sub = player.addListener('timeUpdate', (e: { currentTime: number }) => {
      if (e.currentTime < start - 0.3) player.currentTime = start;
      else if (e.currentTime >= end) {
        player.currentTime = start;
        if (!vertical) player.pause();
      }
    });
    return () => sub.remove();
  }, [player, trim, vertical]);
  useEffect(() => {
    const sub = player.addListener('playingChange', (e: { isPlaying: boolean }) => {
      if (e.isPlaying && !started.current) {
        started.current = true;
        trackPostView(postId);
      }
    });
    return () => sub.remove();
  }, [player, postId]);
  return (
    <VideoView
      player={player}
      style={{
        width: '100%',
        aspectRatio: vertical ? 9 / 16 : 16 / 9,
        borderRadius: radius.md,
        backgroundColor: '#000',
      }}
      contentFit={vertical ? 'cover' : 'contain'}
      nativeControls
      accessibilityLabel={media.alt || 'Video'}
    />
  );
}

function Audio({ media, title, postId }: { media: PostMedia; title: string; postId: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const player = useAudioPlayer({ uri: media.url }, { updateInterval: 300 });
  const st = useAudioPlayerStatus(player);
  const pct = st.duration > 0 ? st.currentTime / st.duration : 0;
  return (
    <View
      style={[
        styles.row,
        {
          backgroundColor: alpha(c.accent, 0.08),
          borderRadius: radius.md,
          padding: space.md,
          gap: space.md,
        },
      ]}
    >
      <Pressable
        onPress={() => {
          if (st.playing) player.pause();
          else {
            trackPostView(postId);
            player.play();
          }
        }}
        accessibilityRole="button"
        accessibilityLabel={st.playing ? 'Pause' : 'Play'}
        style={[styles.play, { backgroundColor: c.accent }]}
      >
        <Ionicons name={st.playing ? 'pause' : 'play'} size={20} color={c.onAccent} />
      </Pressable>
      <View style={{ flex: 1, gap: 6 }}>
        <Text variant="label" numberOfLines={1}>
          {title || media.fileName}
        </Text>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: alpha(c.text, 0.12) }}>
          <View
            style={{
              width: `${pct * 100}%`,
              height: 4,
              borderRadius: 2,
              backgroundColor: c.accent,
            }}
          />
        </View>
      </View>
    </View>
  );
}

function Slides({ post }: { post: Post }) {
  const { width } = useWindowDimensions();
  const w = Math.min(width, 640) - space.lg * 2;
  const [i, setI] = useState(0);
  return (
    <View>
      <FlatList
        data={post.media}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(m) => m.attachmentId}
        onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / w))}
        renderItem={({ item }) => (
          <View style={{ width: w }}>
            {item.mimeType.startsWith('video/') ? (
              <Video media={item} postId={post.postId} />
            ) : (
              <LookImage
                uri={item.url}
                look={item.look}
                style={{ width: w, aspectRatio: 4 / 5, borderRadius: radius.md }}
                accessibilityLabel={item.alt || item.caption || 'Photo'}
              />
            )}
            {item.caption ? (
              <Text variant="meta" tone="muted" style={{ marginTop: 4 }}>
                {item.caption}
              </Text>
            ) : null}
          </View>
        )}
      />
      {post.media.length > 1 ? (
        <View style={styles.dots}>
          {post.media.map((m, k) => (
            <View
              key={m.attachmentId}
              style={[styles.dot, { opacity: k === i ? 1 : 0.35, width: k === i ? 14 : 6 }]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Body({ post, compact }: { post: Post; compact?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const actions = usePostActions();
  const m0 = post.media[0];
  const cover = post.cover?.url;
  switch (post.format) {
    case 'photo':
      return post.media.length === 1 && m0 ? (
        <LookImage
          uri={m0.url}
          look={m0.look}
          style={{
            width: '100%',
            aspectRatio: m0.width && m0.height ? Math.max(0.6, m0.width / m0.height) : 4 / 3,
            borderRadius: radius.md,
          }}
          accessibilityLabel={m0.alt || 'Photo'}
        />
      ) : (
        <Slides post={post} />
      );
    case 'carousel':
      return <Slides post={post} />;
    case 'video':
      return m0 ? <Video media={m0} postId={post.postId} poster={cover} /> : null;
    case 'reel':
      return m0 ? (
        <View style={{ width: compact ? '60%' : '100%', alignSelf: 'center' }}>
          <Video media={m0} postId={post.postId} vertical poster={cover} />
        </View>
      ) : null;
    case 'audio':
      return m0 ? <Audio media={m0} title={post.title} postId={post.postId} /> : null;
    case 'document':
      return m0 ? (
        <Pressable
          onPress={() => {
            trackPostView(post.postId);
            void Linking.openURL(m0.url);
          }}
          accessibilityRole="button"
          style={[styles.row, styles.card, { borderColor: c.border, gap: space.md }]}
        >
          <Ionicons name="document-text" size={32} color={c.danger} />
          <View style={{ flex: 1 }}>
            <Text variant="label" numberOfLines={1}>
              {post.title || m0.fileName}
            </Text>
            <Text variant="meta" tone="subtle">
              {m0.fileName.split('.').pop()?.toUpperCase()} ·{' '}
              {(m0.sizeBytes / 1024 / 1024).toFixed(1)} MB
            </Text>
          </View>
          <Ionicons name="open-outline" size={18} color={c.textMuted} />
        </Pressable>
      ) : null;
    case 'link':
      return post.link ? (
        <Pressable
          onPress={() => {
            trackPostLinkClick(post.postId);
            void openAddress(post.link!.url);
          }}
          accessibilityRole="link"
          style={[styles.row, styles.card, { borderColor: c.border, gap: space.md }]}
        >
          <Ionicons name="link" size={24} color={c.accent} />
          <View style={{ flex: 1 }}>
            <Text variant="label" numberOfLines={1}>
              {post.title || post.link.domain}
            </Text>
            <Text variant="meta" tone="subtle" numberOfLines={1}>
              {post.link.url}
            </Text>
          </View>
        </Pressable>
      ) : null;
    case 'poll':
      return post.poll ? (
        <View style={{ gap: 6 }}>
          {post.poll.options.map((o, i) => {
            const show = post.poll!.myVotes.length > 0 || post.poll!.closed || post.mine;
            const total = post.poll!.totalVotes ?? 0;
            const pct = show && o.votes !== null && total ? Math.round((o.votes / total) * 100) : 0;
            const mine = post.poll!.myVotes.includes(i);
            return (
              <Pressable
                key={i}
                disabled={show}
                onPress={() => void actions.vote(post.postId, [i])}
                accessibilityRole="button"
                style={[
                  styles.option,
                  { borderColor: mine ? c.accent : alpha(c.accent, show ? 0.2 : 0.6) },
                ]}
              >
                {show ? (
                  <View
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        width: `${pct}%`,
                        backgroundColor: alpha(c.accent, 0.15),
                        borderRadius: radius.pill,
                      },
                    ]}
                  />
                ) : null}
                <Text variant="label" tone={show ? 'default' : 'accent'} style={{ flex: 1 }}>
                  {o.text} {mine ? '✓' : ''}
                </Text>
                {show && o.votes !== null ? (
                  <Text variant="meta" tone="muted">
                    {pct}%
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
          <Text variant="meta" tone="subtle">
            {post.poll.totalVotes !== null ? `${compactCount(post.poll.totalVotes)} votes · ` : ''}
            {post.poll.closed
              ? 'Final results'
              : `Closes ${new Date(post.poll.closesAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}
          </Text>
        </View>
      ) : null;
    default:
      return m0 ? (
        <LookImage
          uri={m0.url}
          look={m0.look}
          style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md }}
          accessibilityLabel={m0.alt || ''}
        />
      ) : null;
  }
}

/** One post for the feed, My content and a person's posts. `compact` for smaller layouts. */
export const PostCard = memo(function PostCard({
  item,
  compact,
  onOpen,
}: {
  item: FeedItem;
  compact?: boolean;
  /** Tap on the words or comment button; defaults to the post screen. */
  onOpen?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const post = item.post;
  const actions = usePostActions();
  const { engine } = useWorkspace();
  const [picker, setPicker] = useState(false);
  const open = onOpen ?? (() => router.push(`/posts/${post.postId}`));
  useEffect(() => {
    if (!post.mine && post.status === 'published') trackPostImpression(post.postId);
  }, [post.postId, post.mine, post.status]);

  const react = (r: PostReaction | null) => {
    setPicker(false);
    void actions.react(post.postId, r);
  };
  const repostMenu = () => {
    const opts = [post.repostedByMe ? 'Undo repost' : 'Repost', 'Quote', 'Cancel'];
    const go = (i: number) => {
      if (i === 0) void actions.repost(post.postId, !post.repostedByMe);
      if (i === 1) router.push(`/posts/new?quote=${post.postId}`);
    };
    if (Platform.OS === 'ios')
      ActionSheetIOS.showActionSheetWithOptions({ options: opts, cancelButtonIndex: 2 }, go);
    else
      Alert.alert('Repost', undefined, [
        { text: opts[0]!, onPress: () => go(0) },
        { text: 'Quote', onPress: () => go(1) },
        { text: 'Cancel', style: 'cancel' },
      ]);
  };
  const share = async () => {
    try {
      await Share.share({
        message: `${post.title || post.text.slice(0, 80)}\n${post.author.displayName} on SampConnect`,
      });
      void actions.shared(post.postId, 'device');
    } catch {
      /* cancelled */
    }
  };
  const report = () => {
    const send = (reason: 'spam' | 'harassment' | 'inappropriate' | 'other') =>
      void engine.netAct({
        method: 'POST',
        path: '/v1/network/reports',
        body: {
          clientActionId: uuidv7(),
          targetType: 'post',
          targetId: post.postId,
          reason,
          details: '',
        },
        label: `Report ${post.author.displayName}’s post`,
        scopes: [],
      });
    Alert.alert(
      'Report this post',
      'The SampConnect team reviews it. No one is told who reported.',
      [
        { text: 'Spam', onPress: () => send('spam') },
        { text: 'Harassment', onPress: () => send('harassment') },
        { text: 'Inappropriate', onPress: () => send('inappropriate') },
        { text: 'Something else', onPress: () => send('other') },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };
  const more = () => {
    const mine = post.mine;
    const opts = mine
      ? [
          'Edit',
          post.pinned ? 'Unpin from profile' : 'Pin to profile',
          'Duplicate',
          post.archived ? 'Unarchive' : 'Archive',
          'Delete',
          'Cancel',
        ]
      : ['Report', 'Cancel'];
    const go = (i: number) => {
      const o = opts[i];
      if (o === 'Edit') router.push(`/posts/new?edit=${post.postId}`);
      if (o?.startsWith('Pin') || o?.startsWith('Unpin'))
        void actions.edit(post.postId, { pinned: !post.pinned }, 'Pin post');
      if (o === 'Duplicate') void actions.duplicate(post.postId);
      if (o === 'Archive' || o === 'Unarchive') void actions.bulk([post.postId], o.toLowerCase());
      if (o === 'Delete')
        confirmThen(
          'Delete this post?',
          'It’s removed for everyone. This can’t be undone.',
          'Delete',
          () => void actions.remove(post.postId),
        );
      if (o === 'Report') report();
    };
    if (Platform.OS === 'ios')
      ActionSheetIOS.showActionSheetWithOptions(
        { options: opts, cancelButtonIndex: opts.length - 1, destructiveButtonIndex: mine ? 4 : 0 },
        go,
      );
    else
      Alert.alert('Post', undefined, [
        ...opts.slice(0, -1).map((t, i): AlertButton => ({
          text: t,
          onPress: () => go(i),
          style: t === 'Delete' || t === 'Report' ? 'destructive' : 'default',
        })),
        { text: 'Cancel', style: 'cancel' },
      ]);
  };

  const meta = post.myReaction ? POST_REACTION_META[post.myReaction] : null;
  const kinds = (Object.entries(post.counts.byReaction) as [PostReaction, number][])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  return (
    <View style={[styles.post, { backgroundColor: c.surface, borderColor: c.border }]}>
      {item.repostedBy ? (
        <View style={[styles.row, { gap: 6, marginBottom: space.sm }]}>
          <Ionicons name="repeat" size={14} color={c.textMuted} />
          <Text variant="meta" tone="muted">
            {item.repostedBy.displayName} reposted
          </Text>
        </View>
      ) : null}
      <View style={[styles.row, { gap: space.sm }]}>
        <Pressable
          onPress={() => router.push(`/network/person/${post.author.userId}`)}
          style={[styles.row, { gap: space.sm, flex: 1 }]}
          accessibilityRole="button"
        >
          <Avatar name={post.author.displayName} uri={post.author.avatarUrl} size={40} />
          <View style={{ flex: 1 }}>
            <Text variant="label" numberOfLines={1}>
              {post.author.displayName}
            </Text>
            <View style={[styles.row, { gap: 4 }]}>
              <Text variant="meta" tone="subtle" numberOfLines={1}>
                {post.status === 'scheduled' && post.publishAt
                  ? `Scheduled · ${new Date(post.publishAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
                  : post.status === 'draft'
                    ? 'Draft'
                    : post.status === 'failed'
                      ? 'Not posted'
                      : `${shortAgo(post.publishAt ?? post.createdAt)}${post.editedAt ? ' · edited' : ''}`}
              </Text>
              <Ionicons
                name={AUDIENCE_ICON[post.audience]}
                size={12}
                color={c.textSubtle}
                accessibilityLabel={POST_AUDIENCE_LABEL[post.audience].label}
              />
              {post.pinned ? <Ionicons name="pin" size={12} color={c.textSubtle} /> : null}
            </View>
          </View>
        </Pressable>
        <Pressable
          onPress={more}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Post options"
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={c.textMuted} />
        </Pressable>
      </View>

      <Pressable onPress={open} style={{ gap: space.sm, marginTop: space.sm }}>
        {post.format === 'celebration' && post.celebration ? (
          <LinearGradient
            colors={[c.accent, c.accentSecondary]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.celebrate}
          >
            <Text style={{ fontSize: 40, lineHeight: 48 }}>
              {CELEBRATION_META[post.celebration].emoji}
            </Text>
            <Text variant="overline" tone="onAccent">
              {CELEBRATION_META[post.celebration].label}
            </Text>
            {post.title ? (
              <Text variant="heading" tone="onAccent" style={{ textAlign: 'center' }}>
                {post.title}
              </Text>
            ) : null}
          </LinearGradient>
        ) : null}
        {post.format === 'event' && post.event ? (
          <View style={[styles.row, styles.card, { borderColor: c.border, gap: space.md }]}>
            <View style={[styles.cal, { backgroundColor: c.accent }]}>
              <Text variant="overline" tone="onAccent">
                {new Date(post.event.startsAt).toLocaleDateString(undefined, { month: 'short' })}
              </Text>
              <Text variant="title" tone="onAccent">
                {new Date(post.event.startsAt).getDate()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="label">{post.title}</Text>
              <Text variant="meta" tone="muted">
                {new Date(post.event.startsAt).toLocaleString(undefined, {
                  weekday: 'short',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
                {post.event.where ? ` · ${post.event.where}` : ''}
              </Text>
            </View>
          </View>
        ) : null}
        {post.format === 'article' && post.title ? (
          <Text variant="heading">{post.title}</Text>
        ) : null}
        {post.text ? (
          <RichText
            text={post.text}
            numberOfLines={compact ? 3 : post.format === 'article' ? 8 : 6}
          />
        ) : null}
        <Body post={post} compact={compact} />
        {post.location ? (
          <View style={[styles.row, { gap: 4 }]}>
            <Ionicons name="location-outline" size={13} color={c.textSubtle} />
            <Text variant="meta" tone="subtle">
              {post.location}
            </Text>
          </View>
        ) : null}
        {post.cta ? (
          <Pressable
            onPress={() => {
              trackPostLinkClick(post.postId);
              void openAddress(post.cta!.url);
            }}
            accessibilityRole="link"
            style={[styles.cta, { backgroundColor: c.accent }]}
          >
            <Text variant="label" tone="onAccent">
              {post.cta.label}
            </Text>
          </Pressable>
        ) : null}
        {post.quote ? (
          <View style={[styles.card, { borderColor: c.border, gap: 4 }]}>
            <PersonLink
              userId={post.quote.author.userId}
              name={post.quote.author.displayName}
              variant="label"
            />
            {post.quote.title ? <Text variant="bodyStrong">{post.quote.title}</Text> : null}
            <Text numberOfLines={3} tone="muted">
              {post.quote.text}
            </Text>
          </View>
        ) : post.quoteUnavailable ? (
          <Text variant="meta" tone="subtle">
            This post is unavailable.
          </Text>
        ) : null}
      </Pressable>

      {post.status === 'published' ? (
        <>
          <View style={[styles.row, { marginTop: space.sm, gap: space.md }]}>
            {post.counts.reactions ? (
              <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                {kinds.map(([k]) => POST_REACTION_META[k].emoji).join('')}{' '}
                {compactCount(post.counts.reactions)}
              </Text>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            {post.counts.comments ? (
              <Text variant="meta" tone="muted">
                {compactCount(post.counts.comments)}{' '}
                {post.counts.comments === 1 ? 'comment' : 'comments'}
              </Text>
            ) : null}
            {post.counts.reposts + post.counts.quotes ? (
              <Text variant="meta" tone="muted">
                {compactCount(post.counts.reposts + post.counts.quotes)}{' '}
                {post.counts.reposts + post.counts.quotes === 1 ? 'repost' : 'reposts'}
              </Text>
            ) : null}
          </View>
          {picker ? (
            <View
              style={[styles.picker, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            >
              {POST_REACTIONS.map((r) => (
                <Pressable
                  key={r}
                  onPress={() => react(post.myReaction === r ? null : r)}
                  accessibilityLabel={POST_REACTION_META[r].label}
                  hitSlop={4}
                >
                  <Text style={{ fontSize: 28, lineHeight: 34 }}>
                    {POST_REACTION_META[r].emoji}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View
            style={[
              styles.row,
              styles.actions,
              { borderTopColor: c.border, justifyContent: 'space-between' },
            ]}
          >
            <Action
              icon={
                post.myReaction === 'like' || !post.myReaction
                  ? post.myReaction
                    ? 'thumbs-up'
                    : 'thumbs-up-outline'
                  : undefined
              }
              emoji={meta && post.myReaction !== 'like' ? meta.emoji : undefined}
              label={meta?.label ?? 'Like'}
              active={!!post.myReaction}
              disabled={!post.can.react}
              onPress={() => react(post.myReaction ? null : 'like')}
              onLongPress={() => setPicker((p) => !p)}
            />
            <Action
              icon="chatbubble-outline"
              label="Comment"
              onPress={open}
              disabled={!post.can.comment && !post.counts.comments}
            />
            <Action
              icon="repeat"
              label="Repost"
              active={post.repostedByMe}
              disabled={!post.can.repost}
              onPress={repostMenu}
            />
            <Action
              icon="paper-plane-outline"
              label="Share"
              disabled={!post.can.share}
              onPress={() => void share()}
            />
            <Pressable
              onPress={() => void actions.save(post.postId, !post.savedByMe)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={post.savedByMe ? 'Unsave' : 'Save'}
              style={{ paddingVertical: 6 }}
            >
              <Ionicons
                name={post.savedByMe ? 'bookmark' : 'bookmark-outline'}
                size={21}
                color={post.savedByMe ? c.accent : c.textMuted}
              />
            </Pressable>
          </View>
        </>
      ) : post.failure ? (
        <Text variant="meta" tone="danger" style={{ marginTop: space.sm }}>
          {post.failure}
        </Text>
      ) : null}
    </View>
  );
});

function Action({
  icon,
  emoji,
  label,
  onPress,
  onLongPress,
  active,
  disabled,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  emoji?: string;
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const color = active ? c.accent : c.textMuted;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={onLongPress ? 'Long press for more reactions' : undefined}
      style={[
        styles.row,
        { gap: 5, opacity: disabled ? 0.35 : 1, paddingVertical: 6, flexShrink: 1 },
      ]}
    >
      {emoji ? (
        <Text style={{ fontSize: 18 }}>{emoji}</Text>
      ) : icon ? (
        <Ionicons name={icon} size={19} color={color} />
      ) : null}
      <Text variant="label" numberOfLines={1} style={{ color, flexShrink: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Square thumbnail for grids (My content, a person's posts). */
export function PostThumb({ post, size }: { post: Post; size: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const m = post.cover ?? post.media.find((x) => x.mimeType.startsWith('image/'));
  return (
    <View
      style={{ width: size, height: size, backgroundColor: c.surfaceRaised, overflow: 'hidden' }}
    >
      {m ? (
        <LookImage uri={m.url} look={m.look} style={{ width: size, height: size }} />
      ) : (
        <LinearGradient
          colors={[alpha(c.accent, 0.25), c.surface]}
          style={{ flex: 1, padding: 8, justifyContent: 'center' }}
        >
          <Text variant="meta" numberOfLines={4} style={{ textAlign: 'center' }}>
            {post.format === 'celebration' && post.celebration
              ? `${CELEBRATION_META[post.celebration].emoji} `
              : ''}
            {post.title || post.text || post.quote?.text || ''}
          </Text>
        </LinearGradient>
      )}
      {post.format === 'video' || post.format === 'reel' ? (
        <Ionicons name="play" size={16} color="#fff" style={styles.badge} />
      ) : post.format === 'carousel' || post.media.length > 1 ? (
        <Ionicons name="albums" size={15} color="#fff" style={styles.badge} />
      ) : null}
      {post.status !== 'published' ? (
        <View
          style={[
            styles.status,
            {
              backgroundColor:
                post.status === 'scheduled'
                  ? c.warning
                  : post.status === 'failed'
                    ? c.danger
                    : '#0008',
            },
          ]}
        >
          <Text variant="meta" style={{ color: '#fff', fontSize: 10 }}>
            {post.status === 'scheduled'
              ? 'Scheduled'
              : post.status === 'failed'
                ? 'Failed'
                : 'Draft'}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  post: { padding: space.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center' },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md },
  play: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 4, marginTop: 6 },
  dot: { height: 6, borderRadius: 3, backgroundColor: '#888' },
  option: {
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  celebrate: { borderRadius: radius.md, padding: space.lg, alignItems: 'center', gap: 4 },
  cal: { width: 52, borderRadius: radius.sm, alignItems: 'center', paddingVertical: 4 },
  cta: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: 8,
  },
  actions: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: space.sm, paddingTop: space.xs },
  picker: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingVertical: 4,
    marginTop: space.sm,
  },
  badge: { position: 'absolute', top: 6, right: 6 },
  status: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
});
