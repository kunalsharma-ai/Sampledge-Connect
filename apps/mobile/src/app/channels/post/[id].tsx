import { Ionicons } from '@expo/vector-icons';
import { HUB_COMMENT_MAX, type HubComment } from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { HubCommentRow } from '../../../components/community/HubComments';
import { MentionInput, namedIn, tryTo, useNameable } from '../../../components/community/HubBits';
import { HubPostCard } from '../../../components/community/HubPostCard';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useHubActions, useHubComments, useHubPost } from '../../../state/useCommunityHub';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { EmptyState } from '../../../ui/EmptyState';
import { withSection } from '../../../ui/section';

/** One post with its comments; a notification about a comment marks that one. */
function PostScreen() {
  const { id = '', comment } = useLocalSearchParams<{ id: string; comment?: string }>();
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const { data: post, missing, set } = useHubPost(id);
  const list = useHubComments(id, null, !!post);
  const people = useNameable(post?.channel.channelId ?? '', post?.channel.visibility !== 'invite');
  const [gone, setGone] = useState(false);
  const [text, setText] = useState('');
  const [about, setAbout] = useState<{ comment: HubComment; edit: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  if (gone || !post)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Post' }} />
        {gone || missing ? (
          <EmptyState
            icon="document-text"
            title="This post isn’t available"
            body="It was deleted, it is in a channel you can’t see, or you’re offline."
          />
        ) : (
          <ActivityIndicator color={c.accent} style={{ marginTop: space.xxl }} />
        )}
      </Screen>
    );
  const send = async () => {
    const words = text.trim();
    if (!words || busy) return;
    setBusy(true);
    const mentionIds = namedIn(words, people);
    const ok = await tryTo(
      about?.edit
        ? act.updateComment(about.comment.commentId, words, mentionIds)
        : act.comment(id, {
            text: words,
            mentionIds,
            parentId: about ? (about.comment.parentId ?? about.comment.commentId) : null,
          }),
      'Couldn’t send the comment',
    );
    setBusy(false);
    if (!ok) return;
    setText('');
    setAbout(null);
    void list.reload();
  };
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: post.channel.name }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}
      >
        <FlatList
          data={list.items ?? []}
          keyExtractor={(x) => x.commentId}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 40 }}
          onEndReached={() => void list.loadMore()}
          ListHeaderComponent={
            <HubPostCard post={post} full onChange={(_, p) => (p ? set(() => p) : setGone(true))} />
          }
          renderItem={({ item }) => (
            <HubCommentRow
              c={item}
              post={post}
              focusId={comment}
              onReply={(x) => {
                setAbout({ comment: x, edit: false });
                setText(x.parentId ? `@${x.author.name} ` : '');
              }}
              onEdit={(x) => {
                setAbout({ comment: x, edit: true });
                setText(x.text);
              }}
            />
          )}
          ListEmptyComponent={
            list.items ? (
              <Text tone="subtle" style={{ textAlign: 'center', padding: space.lg }}>
                {post.can.comment
                  ? 'Be the first to comment.'
                  : post.commentsOn
                    ? 'You can’t comment in this channel.'
                    : 'Comments are off for this post.'}
              </Text>
            ) : undefined
          }
        />
        {post.can.comment ? (
          <View style={[styles.box, { borderTopColor: c.border, backgroundColor: c.surface }]}>
            {about ? (
              <Text
                variant="meta"
                tone="accent"
                accessibilityRole="button"
                onPress={() => {
                  setAbout(null);
                  setText('');
                }}
              >
                {about.edit ? 'Editing your comment' : `Replying to ${about.comment.author.name}`} ·
                Cancel
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
              <MentionInput
                above
                value={text}
                onChange={setText}
                people={people}
                label="Write a comment"
                placeholder="Write a comment… @ names someone"
                maxLength={HUB_COMMENT_MAX}
                style={{ maxHeight: 120 }}
              />
              <Pressable
                onPress={() => void send()}
                disabled={!text.trim() || busy}
                accessibilityRole="button"
                accessibilityLabel="Send"
                style={[
                  styles.send,
                  { backgroundColor: c.accent, opacity: text.trim() && !busy ? 1 : 0.4 },
                ]}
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
export default withSection('channels', PostScreen);

const styles = StyleSheet.create({
  box: { borderTopWidth: StyleSheet.hairlineWidth, padding: space.md, gap: 6 },
  send: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
