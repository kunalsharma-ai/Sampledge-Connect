import { Ionicons } from '@expo/vector-icons';
import { HUB_COMMENT_FILES_MAX, HUB_COMMENT_MAX, type HubComment } from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { HubCommentRow } from '../../../components/community/HubComments';
import { HubFileRows, pickHubFiles } from '../../../components/community/HubFiles';
import { MentionInput, namedIn, tryTo, useNameable } from '../../../components/community/HubBits';
import { HubPostCard } from '../../../components/community/HubPostCard';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import {
  useHubActions,
  useHubComments,
  useHubFiles,
  useHubPost,
} from '../../../state/useCommunityHub';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { EmptyState } from '../../../ui/EmptyState';
import { withSection } from '../../../ui/section';
import { LogoLoader } from '../../../components/AnimatedLogo';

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
  const files = useHubFiles();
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
          <LogoLoader color={c.accent} style={{ marginTop: space.xxl }} />
        )}
      </Screen>
    );
  // Words may go when a file says enough; an edit only changes the words.
  const ready =
    !busy &&
    !files.busy &&
    !files.items.some((f) => f.error) &&
    (!!text.trim() || (about?.edit ? !!about.comment.media.length : !!files.ids.length));
  const attach = (from: 'photos' | 'files') =>
    void tryTo(pickHubFiles(files, from, HUB_COMMENT_FILES_MAX), 'Couldn’t add it');
  const send = async () => {
    const words = text.trim();
    if (!ready) return;
    setBusy(true);
    const mentionIds = namedIn(words, people);
    const ok = await tryTo(
      about?.edit
        ? act.updateComment(about.comment.commentId, words, mentionIds)
        : act.comment(id, {
            text: words,
            mentionIds,
            parentId: about ? (about.comment.parentId ?? about.comment.commentId) : null,
            media: files.ids.map((attachmentId) => ({ attachmentId })),
          }),
      'Couldn’t send the comment',
    );
    setBusy(false);
    if (!ok) return;
    if (!about?.edit) files.clear();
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
            {about?.edit ? null : <HubFileRows files={files} />}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
              {about?.edit
                ? null
                : (
                    [
                      ['photos', 'image-outline', 'Add a photo or video'],
                      ['files', 'attach-outline', 'Add a file'],
                    ] as const
                  ).map(([from, icon, label]) => (
                    <Pressable
                      key={from}
                      onPress={() => attach(from)}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      hitSlop={4}
                      style={styles.add}
                    >
                      <Ionicons name={icon} size={23} color={c.textMuted} />
                    </Pressable>
                  ))}
              <MentionInput
                above
                value={text}
                onChange={setText}
                people={people}
                label="Write a comment"
                placeholder="Write a comment"
                maxLength={HUB_COMMENT_MAX}
                style={{ maxHeight: 120 }}
              />
              <Pressable
                onPress={() => void send()}
                disabled={!ready}
                accessibilityRole="button"
                accessibilityLabel="Send"
                style={[styles.send, { backgroundColor: c.accent, opacity: ready ? 1 : 0.4 }]}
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
  add: { width: 30, height: 42, alignItems: 'center', justifyContent: 'center' },
  send: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
