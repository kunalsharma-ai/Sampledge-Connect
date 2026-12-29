import { Ionicons } from '@expo/vector-icons';
import type { AvatarStickerMessage, CommentPage, PostComment } from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Avatar } from '../../components/Avatar';
import { AvatarStickerComment, AvatarStickerStrip } from '../../components/AvatarStickerStrip';
import { PostCard, RichText } from '../../components/posts/PostCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { commentIdOf, pendingComments, POSTS, shortAgo } from '../../lib/posts';
import { useNet, useNetPending } from '../../state/useNetwork';
import { usePost, usePostActions } from '../../state/usePosts';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { LogoLoader, EmptyIcon } from '../../components/AnimatedLogo';

/** One post with its comments, replies and a comment box. */
function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { post, loading } = usePost(id);
  const comments = useNet<CommentPage>(`${POSTS}/${id}/comments`);
  const pending = useNetPending();
  const actions = usePostActions();
  const [text, setText] = useState('');
  const [stickers, setStickers] = useState(false);
  const [replyTo, setReplyTo] = useState<PostComment | null>(null);
  const waiting = pendingComments(id, pending);
  const deleting = new Set(
    pending
      .filter((a) => a.method === 'DELETE')
      .map((a) => commentIdOf(a.path))
      .filter(Boolean),
  );

  if (!post)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Post' }} />
        {loading ? (
          <LogoLoader style={{ marginTop: space.xl }} />
        ) : (
          <View style={{ alignItems: 'center', marginTop: space.xl, gap: space.sm }}>
            <EmptyIcon icon="eye-off-outline" />
            <Text variant="heading">This post isn’t available</Text>
            <Text tone="muted">It was deleted, or you can no longer see it.</Text>
          </View>
        )}
      </Screen>
    );

  const list = [
    ...(comments.data?.pinned ? [comments.data.pinned] : []),
    ...(comments.data?.items ?? []).filter((x) => x.commentId !== comments.data?.pinned?.commentId),
  ].filter((x) => !deleting.has(x.commentId));

  const send = (sticker?: AvatarStickerMessage, stickerText?: string) => {
    const t = stickerText ?? text.trim();
    if (!t) return;
    void actions.comment(
      post.postId,
      t,
      replyTo ? (replyTo.parentId ?? replyTo.commentId) : null,
      sticker,
    );
    if (!sticker) setText('');
    setReplyTo(null);
    setStickers(false);
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: `${post.author.displayName}’s post` }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}
      >
        <FlatList
          data={list}
          keyExtractor={(x) => x.commentId}
          contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 40 }}
          ListHeaderComponent={
            <View style={{ gap: space.md }}>
              <PostCard
                item={{ key: post.postId, post, repostedBy: null, repostedAt: null }}
                onOpen={() => undefined}
              />
              <Text variant="overline" tone="subtle">
                Comments
              </Text>
              {waiting.map((w, i) => (
                <Text key={i} variant="meta" tone="muted">
                  Sending: {(w.body as { text: string }).text}
                </Text>
              ))}
            </View>
          }
          renderItem={({ item }) => (
            <Comment c={item} postId={post.postId} postMine={post.mine} onReply={setReplyTo} />
          )}
          ListEmptyComponent={
            comments.loading ? (
              <ActivityIndicator />
            ) : (
              <Text tone="subtle">
                {post.can.comment
                  ? 'Be the first to comment.'
                  : 'Comments are limited on this post.'}
              </Text>
            )
          }
        />
        {post.can.comment ? (
          <View style={[styles.box, { borderTopColor: c.border, backgroundColor: c.surface }]}>
            {replyTo ? (
              <Pressable onPress={() => setReplyTo(null)}>
                <Text variant="meta" tone="muted">
                  Replying to {replyTo.author.displayName} · Cancel
                </Text>
              </Pressable>
            ) : null}
            {stickers ? <AvatarStickerStrip onPick={(t, s) => send(s, t)} /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
              <Pressable
                onPress={() => setStickers(!stickers)}
                accessibilityRole="button"
                accessibilityLabel="Avatar stickers"
                testID="avatar-sticker-button"
                style={styles.send}
              >
                <Ionicons
                  name="happy-outline"
                  size={22}
                  color={stickers ? c.accent : c.textMuted}
                />
              </Pressable>
              <TextInput
                value={text}
                onChangeText={setText}
                multiline
                maxLength={1250}
                placeholder={replyTo ? 'Write a reply…' : 'Add a comment…'}
                placeholderTextColor={c.textSubtle}
                style={[styles.input, { color: c.text, backgroundColor: c.surfaceSunken }]}
              />
              <Pressable
                onPress={() => send()}
                disabled={!text.trim()}
                accessibilityRole="button"
                accessibilityLabel="Send comment"
                style={[styles.send, { backgroundColor: c.accent, opacity: text.trim() ? 1 : 0.4 }]}
              >
                <Ionicons name="send" size={18} color={c.onAccent} />
              </Pressable>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Comment({
  c: x,
  postId,
  postMine,
  onReply,
  reply,
}: {
  c: PostComment;
  postId: string;
  postMine: boolean;
  onReply: (c: PostComment) => void;
  reply?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const actions = usePostActions();
  const [liked, setLiked] = useState(x.likedByMe);
  const [open, setOpen] = useState(false);
  const replies = useNet<CommentPage>(
    open ? `${POSTS}/${postId}/comments?parentId=${x.commentId}` : null,
  );
  const likes = x.likeCount + (liked ? 1 : 0) - (x.likedByMe ? 1 : 0);
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, marginLeft: reply ? 40 : 0 }}>
      <Avatar name={x.author.displayName} uri={x.author.avatarUrl} size={32} />
      <View style={{ flex: 1, gap: 4 }}>
        <View
          style={[
            styles.bubble,
            { backgroundColor: c.surfaceRaised, borderColor: x.pinned ? c.accent : 'transparent' },
          ]}
        >
          <Text variant="label">
            {x.author.displayName}
            {x.pinned ? '  📌' : ''}{' '}
            <Text variant="meta" tone="subtle">
              · {shortAgo(x.createdAt)}
            </Text>
          </Text>
          {x.avatarSticker ? (
            <AvatarStickerComment sticker={x.avatarSticker} />
          ) : (
            <RichText text={x.text} />
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: space.lg, paddingLeft: space.sm }}>
          <Pressable
            onPress={() => {
              setLiked(!liked);
              void actions.likeComment(x.commentId, !liked);
            }}
          >
            <Text variant="meta" tone={liked ? 'accent' : 'muted'}>
              Like{likes ? ` · ${likes}` : ''}
            </Text>
          </Pressable>
          <Pressable onPress={() => onReply(x)}>
            <Text variant="meta" tone="muted">
              Reply
            </Text>
          </Pressable>
          {postMine && !x.parentId ? (
            <Pressable
              onPress={() => void actions.pinComment(postId, x.pinned ? null : x.commentId)}
            >
              <Text variant="meta" tone="muted">
                {x.pinned ? 'Unpin' : 'Pin'}
              </Text>
            </Pressable>
          ) : null}
          {x.canDelete ? (
            <Pressable onPress={() => void actions.deleteComment(x.commentId)}>
              <Text variant="meta" tone="danger">
                Delete
              </Text>
            </Pressable>
          ) : null}
        </View>
        {!reply && x.replyCount ? (
          <Pressable onPress={() => setOpen(!open)}>
            <Text variant="meta" tone="accent">
              {open
                ? 'Hide replies'
                : `View ${x.replyCount} ${x.replyCount === 1 ? 'reply' : 'replies'}`}
            </Text>
          </Pressable>
        ) : null}
        {open
          ? replies.data?.items.map((r) => (
              <Comment
                key={r.commentId}
                c={r}
                postId={postId}
                postMine={postMine}
                onReply={onReply}
                reply
              />
            ))
          : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderTopWidth: StyleSheet.hairlineWidth, padding: space.md, gap: 6 },
  input: {
    flex: 1,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    maxHeight: 120,
    fontSize: 15,
  },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  bubble: { borderRadius: radius.md, padding: space.md, gap: 2, borderWidth: 1 },
});

export default withSection('feed', PostScreen);
