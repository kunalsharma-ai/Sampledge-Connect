import { Ionicons } from '@expo/vector-icons';
import {
  HUB_REACTIONS,
  hubReaction,
  type HubComment,
  type HubPost,
  type HubReaction,
} from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { confirmThen } from '../../lib/confirm';
import { shortAgo } from '../../lib/posts';
import { useHubActions, useHubComments } from '../../state/useCommunityHub';
import { weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PersonLink } from '../PersonLink';
import { Text } from '../Text';
import {
  HubText,
  PersonFace,
  count,
  limitPerson,
  takeAway,
  tryTo,
  useSheet,
  type IconName,
} from './HubBits';
import { HubMedia, ReactionPicker, useReport } from './HubPostCard';

/** One comment with its replies under it. */
export function HubCommentRow({
  c,
  post,
  focusId,
  onReply,
  onEdit,
  inner,
}: {
  c: HubComment;
  post: HubPost;
  focusId?: string;
  onReply: (c: HubComment) => void;
  onEdit: (c: HubComment) => void;
  inner?: boolean;
}) {
  const col = useTheme().theme.colors;
  const act = useHubActions();
  const { show, sheet } = useSheet();
  const { report, sheet: reasons } = useReport();
  const [open, setOpen] = useState(!!focusId && c.replies > 0);
  const [picker, setPicker] = useState(false);
  const [draft, setDraft] = useState<{ reaction: HubReaction | null } | null>(null);
  useEffect(() => setDraft(null), [c]);
  const reaction = (draft ?? c.me).reaction;
  const mine = hubReaction(reaction);
  const total = c.likes + Number(!!reaction) - Number(!!c.me.reaction);
  const top = HUB_REACTIONS.filter((r) => c.byReaction[r.id] || r.id === reaction).slice(0, 3);
  const react = async (next: HubReaction | null) => {
    setPicker(false);
    setDraft({ reaction: next });
    if (!(await tryTo(act.reactComment(c.commentId, next), 'That didn’t work'))) setDraft(null);
  };
  const replies = useHubComments(post.postId, c.commentId, open && !inner);
  const more = () =>
    show(c.author.name, [
      c.can.edit && { label: 'Edit', icon: 'create-outline', run: () => onEdit(c) },
      !c.me.mine && {
        label: 'Report',
        icon: 'flag-outline',
        run: () => setTimeout(() => void report(post.postId, c.commentId), 350),
      },
      c.can.moderate &&
        c.hidden && {
          label: 'Bring it back',
          icon: 'refresh-outline',
          run: () =>
            void tryTo(act.moderateComment(c.commentId, { action: 'restore' }), 'Couldn’t do that'),
        },
      ...(c.can.moderate && !c.me.mine
        ? [
            !!c.author.userId && {
              label: `Limit ${c.author.name}`,
              icon: 'ban-outline' as IconName,
              run: () => limitPerson(c.author, post.channel),
            },
            !c.hidden && {
              label: 'Hide until you decide',
              icon: 'eye-off-outline' as IconName,
              run: () => takeAway('hide', post.postId, c.commentId),
            },
            {
              label: 'Remove',
              icon: 'trash-outline' as IconName,
              run: () => takeAway('remove', post.postId, c.commentId),
            },
          ]
        : []),
      c.can.delete &&
        (c.me.mine || !c.can.moderate) && {
          label: 'Delete',
          icon: 'trash-outline',
          run: () =>
            confirmThen(
              'Delete this comment?',
              'This can’t be undone.',
              'Delete',
              () => void tryTo(act.deleteComment(c.commentId), 'Couldn’t delete it'),
            ),
        },
    ]);
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }} testID="hub-comment">
      <PersonFace person={c.author} size={inner ? 26 : 34} />
      <View style={{ flex: 1, gap: 4 }}>
        <View
          style={[
            styles.bubble,
            { backgroundColor: col.surfaceRaised },
            focusId === c.commentId && { borderWidth: 1.5, borderColor: col.accent },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <PersonLink
              userId={c.author.userId || null}
              name={c.author.name}
              variant="label"
              numberOfLines={1}
              style={{ fontWeight: weights.semibold, flexShrink: 1 }}
            />
            <Text variant="meta" tone="subtle" style={{ flex: 1 }}>
              {shortAgo(c.createdAt)}
              {c.editedAt ? ' · edited' : ''}
            </Text>
            {c.gone ? null : (
              <Pressable
                onPress={more}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="More about this comment"
              >
                <Ionicons name="ellipsis-horizontal" size={16} color={col.textMuted} />
              </Pressable>
            )}
          </View>
          {c.gone ? (
            <Text tone="subtle" style={{ fontStyle: 'italic' }}>
              This comment was deleted.
            </Text>
          ) : (
            <>
              {c.hidden ? (
                <Text variant="meta" tone="danger">
                  Hidden until a moderator decides. Only its author and they can see it.
                </Text>
              ) : null}
              {c.text ? <HubText text={c.text} mentions={c.mentions} /> : null}
              <HubMedia files={c.media} />
            </>
          )}
        </View>
        {picker ? <ReactionPicker now={reaction} onPick={(r) => void react(r)} /> : null}
        <View style={styles.under}>
          {c.gone || !post.can.react ? null : (
            <Pressable
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={mine ? `Take back ${mine.label}` : 'Like'}
              accessibilityHint="Hold for more reactions"
              accessibilityState={{ selected: !!mine }}
              onPress={() => void react(mine ? null : 'like')}
              onLongPress={() => setPicker(!picker)}
            >
              <Text variant="label" tone={mine ? 'accent' : 'muted'}>
                {mine ? `${mine.emoji} ${mine.label}` : 'Like'}
              </Text>
            </Pressable>
          )}
          {c.gone || !post.can.react ? null : (
            <Pressable
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="More reactions"
              accessibilityState={{ expanded: picker }}
              onPress={() => setPicker(!picker)}
            >
              <Ionicons name="happy-outline" size={17} color={col.textMuted} />
            </Pressable>
          )}
          {c.gone || !post.can.comment ? null : (
            <Text
              variant="label"
              tone="muted"
              accessibilityRole="button"
              onPress={() => onReply(c)}
            >
              Reply
            </Text>
          )}
          {!inner && c.replies ? (
            <Text
              variant="label"
              tone="accent"
              accessibilityRole="button"
              onPress={() => setOpen(!open)}
            >
              {open ? 'Hide replies' : count(c.replies, 'reply', 'replies')}
            </Text>
          ) : null}
          {total ? (
            <Text variant="meta" tone="muted" style={{ marginLeft: 'auto' }}>
              {top.map((r) => r.emoji).join('')} {total}
            </Text>
          ) : null}
        </View>
        {open && !inner
          ? replies.items?.map((r) => (
              <HubCommentRow
                key={r.commentId}
                c={r}
                post={post}
                focusId={focusId}
                onReply={onReply}
                onEdit={onEdit}
                inner
              />
            ))
          : null}
        {open && replies.next ? (
          <Text
            variant="label"
            tone="accent"
            accessibilityRole="button"
            onPress={() => void replies.loadMore()}
          >
            Show more replies
          </Text>
        ) : null}
      </View>
      {sheet}
      {reasons}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  under: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingLeft: space.md,
  },
});
