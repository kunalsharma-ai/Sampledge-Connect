import {
  AVATAR_QUICK_REACTIONS,
  avatarPacksAllowed,
  avatarReactionKey,
  avatarSticker,
  featureShown,
  featureUsable,
  gameOf,
  loopOf,
  reportableOf,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { AvatarArt, useAvatarRights, useAvatarStudio } from '../lib/avatar';
import { SAFETY_BLOCKED_PREFIX } from '../sync/outbox';
import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LocalMessage } from '../db/store';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

export type MessageAction =
  | 'reply'
  | 'thread'
  | 'forward'
  | 'edit'
  | 'history'
  | 'delete'
  | 'retry'
  | 'discard'
  | 'rewrite'
  | 'pin'
  | 'unpin'
  | 'save'
  | 'unsave'
  | 'closePoll'
  | 'editPoll'
  | 'createTask'
  | 'requestApproval'
  | 'translate'
  | 'remind'
  | 'labels'
  | 'report'
  | 'reportThreat'
  | 'info'
  | 'copy'
  | 'copyLink'
  | 'share'
  | 'markUnread'
  | 'markRead';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '👀', '✅'];

/** Bottom sheet of actions for one message, with quick reactions on top. */
export function MessageActions({
  message,
  own,
  saved = false,
  canPin = false,
  canClosePoll = false,
  canEditPoll = false,
  canMakeWork = false,
  canForward = false,
  canCopy = false,
  canReport = false,
  canTranslate = false,
  canEdit,
  canSeeHistory = false,
  reminderSet = false,
  canLabel = false,
  canThread = false,
  readAction = null,
  onAction,
  onReact,
  onClose,
}: {
  message: LocalMessage | null;
  own: boolean;
  /** You saved this message for later. */
  saved?: boolean;
  /** You can post here, so you can pin. */
  canPin?: boolean;
  /** Author or moderator of an open poll. */
  canClosePoll?: boolean;
  /** Your open poll that nobody has voted on yet. */
  canEditPoll?: boolean;
  /** A member here, so you can turn the message into a task or approval. */
  canMakeWork?: boolean;
  /** A sent message that is not a poll or a call event. */
  canForward?: boolean;
  /** Copy, Copy link and Share (absent for temporary messages the sender locked). */
  canCopy?: boolean;
  /** SampConnect Network: someone else's message, which you can report to moderators. */
  canReport?: boolean;
  /** Translation is set up (docs/translation.md) and this message can be translated. */
  canTranslate?: boolean;
  /** Your own message that the organization's editing rules still let you change (default: own). */
  canEdit?: boolean;
  /** An edited message whose earlier versions you may open. */
  canSeeHistory?: boolean;
  /** You already have a reminder for this message (docs/chat-spaces.md). */
  reminderSet?: boolean;
  /** A message in your Personal Space, which you can label. */
  canLabel?: boolean;
  /** Not already in a thread: offer "Reply in thread" (docs/messaging.md → Threads). */
  canThread?: boolean;
  /** Read / unread for you only (docs/read-unread.md): which one this message offers. */
  readAction?: 'read' | 'unread' | null;
  onAction: (action: MessageAction, message: LocalMessage) => void;
  onReact: (message: LocalMessage, emoji: string) => void;
  onClose: () => void;
}) {
  const { theme, motion } = useTheme();
  const insets = useSafeAreaInsets();
  const c = theme.colors;
  // Your avatar for the avatar reaction row (absent until you make one).
  const look = useAvatarStudio().data?.avatar ?? null;
  // Hidden when the workspace switched avatar reactions off; packs it left out are skipped.
  const rights = useAvatarRights();
  const avatarOn = featureUsable(rights, 'avatar.stickers');
  const quick = AVATAR_QUICK_REACTIONS.filter((id) =>
    avatarPacksAllowed(rights, avatarSticker(id)?.packs ?? []),
  );
  // The action list scrolls inside the sheet, so the message and both reaction rows stay on
  // screen even on short phones.
  const { height: screenH } = useWindowDimensions();
  if (!message) return null;

  const unsent = !message.messageId;
  const deleted = !!message.deletedAt;
  const rows: {
    key: MessageAction;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    danger?: boolean;
  }[] = [];
  if (unsent && own) {
    // A safety block won't change on retry (docs/safety.md): offer to change or delete it.
    if (!message?.error?.startsWith(SAFETY_BLOCKED_PREFIX))
      rows.push({ key: 'retry', label: 'Retry now', icon: 'refresh' });
    else if (message.text)
      rows.push({ key: 'rewrite', label: 'Edit message', icon: 'create-outline' });
    rows.push({
      key: 'discard',
      label: 'Delete unsent message',
      icon: 'trash-outline',
      danger: true,
    });
  } else if (!deleted) {
    rows.push({ key: 'reply', label: 'Reply', icon: 'arrow-undo-outline' });
    if (canThread && message.messageType !== 'system')
      rows.push({ key: 'thread', label: 'Reply in thread', icon: 'chatbubbles-outline' });
    if (canForward && featureShown(rights, 'messaging.forwarding') && !loopOf(message))
      rows.push({ key: 'forward', label: 'Forward', icon: 'arrow-redo-outline' });
    // Copy / link / share follow the forwarding rule (temporary messages, chat settings).
    if (canCopy && message.text.trim())
      rows.push({ key: 'copy', label: 'Copy', icon: 'copy-outline' });
    if (canCopy && message.messageType !== 'system') {
      rows.push({ key: 'copyLink', label: 'Copy link', icon: 'link-outline' });
      rows.push({ key: 'share', label: 'Share', icon: 'share-outline' });
    }
    if (readAction === 'unread')
      rows.push({ key: 'markUnread', label: 'Mark as unread', icon: 'mail-unread-outline' });
    if (readAction === 'read')
      rows.push({ key: 'markRead', label: 'Mark as read', icon: 'mail-open-outline' });
    if (canEditPoll) rows.push({ key: 'editPoll', label: 'Edit poll', icon: 'create-outline' });
    if (canClosePoll)
      rows.push({ key: 'closePoll', label: 'Close poll', icon: 'lock-closed-outline' });
    if (canPin)
      rows.push(
        message.pinned
          ? { key: 'unpin', label: 'Unpin', icon: 'pin' }
          : { key: 'pin', label: 'Pin to conversation', icon: 'pin-outline' },
      );
    if (canMakeWork) {
      rows.push({ key: 'createTask', label: 'Create task', icon: 'checkbox-outline' });
      rows.push({
        key: 'requestApproval',
        label: 'Request approval',
        icon: 'shield-checkmark-outline',
      });
    }
    if (canTranslate && message.text.trim())
      rows.push({ key: 'translate', label: 'Translate', icon: 'language-outline' });
    rows.push(
      saved
        ? { key: 'unsave', label: 'Remove from saved', icon: 'bookmark' }
        : { key: 'save', label: 'Save for later', icon: 'bookmark-outline' },
    );
    rows.push({
      key: 'remind',
      label: reminderSet ? 'Reminder set · change' : 'Remind me',
      icon: reminderSet ? 'alarm' : 'alarm-outline',
    });
    if (canLabel) rows.push({ key: 'labels', label: 'Labels', icon: 'pricetag-outline' });
    // Your own message: who has seen it and when (docs/groups.md → Seen by).
    if (own && message.messageType !== 'system' && !canLabel)
      rows.push({
        key: 'info',
        label: 'Message info · seen by',
        icon: 'information-circle-outline',
      });
    if (canReport && !own && reportableOf(message).length)
      rows.push({
        key: 'reportThreat',
        label: 'Report as dangerous',
        icon: 'shield-half-outline',
        danger: true,
      });
    if (canReport && !own)
      rows.push({ key: 'report', label: 'Report message', icon: 'flag-outline', danger: true });
    if (canSeeHistory && message.editedAt)
      rows.push({ key: 'history', label: 'Edit history', icon: 'time-outline' });
    if (
      own &&
      (canEdit ?? true) &&
      featureShown(rights, 'messaging.editing') &&
      !message.poll &&
      !gameOf(message) &&
      !loopOf(message)
    )
      rows.push({
        key: 'edit',
        label: !message.text.trim() && message.attachments.length ? 'Add a caption' : 'Edit',
        icon: 'create-outline',
      });
  }
  // Delete for me works on any sent message (also a deleted one); the next sheet offers
  // "for everyone" when the rules allow it.
  if (!unsent) rows.push({ key: 'delete', label: 'Delete', icon: 'trash-outline', danger: true });

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <Animated.View
        entering={motion.fast ? FadeIn.duration(motion.fast) : undefined}
        style={[styles.backdrop, { backgroundColor: alpha('#000000', theme.dark ? 0.55 : 0.3) }]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View
          entering={motion.base ? SlideInDown.duration(motion.base) : undefined}
          style={{ paddingBottom: insets.bottom + space.sm, paddingHorizontal: space.md }}
        >
          <View style={[styles.sheet, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
            <Text
              variant="meta"
              tone="muted"
              numberOfLines={2}
              style={{ paddingHorizontal: space.xs }}
            >
              {deleted ? 'This message was deleted' : message.text}
            </Text>
            {!unsent && !deleted ? (
              <View>
                <View style={styles.reactions}>
                  {QUICK_REACTIONS.map((e) => {
                    const mine = message.reactions.some((r) => r.emoji === e && r.mine);
                    return (
                      <Pressable
                        key={e}
                        onPress={() => {
                          onClose();
                          onReact(message, e);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`${mine ? 'Remove' : 'React with'} ${e}`}
                        accessibilityState={{ selected: mine }}
                        style={({ pressed }) => [
                          styles.reaction,
                          {
                            backgroundColor: mine ? alpha(c.accent, 0.22) : c.surfaceSunken,
                            borderColor: mine ? c.accent : 'transparent',
                            transform: [{ scale: pressed ? 0.9 : 1 }],
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 22 }}>{e}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {look && avatarOn ? (
                  <View style={styles.reactions} testID="avatar-quick-reactions">
                    {quick.map((id) => {
                      const key = avatarReactionKey(id);
                      const st = avatarSticker(id)!;
                      const mine = message.reactions.some((r) => r.emoji === key && r.mine);
                      return (
                        <Pressable
                          key={id}
                          onPress={() => {
                            onClose();
                            onReact(message, key);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`${mine ? 'Remove' : 'React with'} your avatar: ${st.caption}`}
                          accessibilityState={{ selected: mine }}
                          testID={`avatar-quick-${id}`}
                          style={({ pressed }) => [
                            styles.reaction,
                            {
                              backgroundColor: mine ? alpha(c.accent, 0.22) : c.surfaceSunken,
                              borderColor: mine ? c.accent : 'transparent',
                              transform: [{ scale: pressed ? 0.9 : 1 }],
                            },
                          ]}
                        >
                          <AvatarArt
                            spec={look}
                            sticker={st}
                            caption={false}
                            size={40}
                            idPrefix={`qr${id}`}
                          />
                        </Pressable>
                      );
                    })}
                    <Pressable
                      onPress={() => {
                        onClose();
                        router.push({
                          pathname: '/avatar/stickers',
                          params: { reactTo: message.clientId },
                        });
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="More avatar reactions"
                      testID="avatar-quick-more"
                      style={[styles.reaction, { backgroundColor: c.surfaceSunken }]}
                    >
                      <Ionicons name="add" size={22} color={c.textMuted} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null}
            <ScrollView
              style={[
                styles.list,
                { borderColor: c.border, maxHeight: Math.max(220, screenH * 0.5) },
              ]}
              testID="message-actions-list"
            >
              {rows.map((r, i) => (
                <Pressable
                  key={r.key}
                  onPress={() => {
                    onClose();
                    onAction(r.key, message);
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.row,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                    pressed && { backgroundColor: alpha(c.accent, 0.08) },
                  ]}
                >
                  <Ionicons name={r.icon} size={20} color={r.danger ? c.danger : c.accent} />
                  <Text variant="bodyStrong" tone={r.danger ? 'danger' : undefined}>
                    {r.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              style={[styles.cancel, { backgroundColor: c.surfaceSunken }]}
            >
              <Text variant="bodyStrong" tone="muted">
                Cancel
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    padding: space.md,
    gap: space.md,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  reactions: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: space.xs },
  reaction: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  cancel: { height: 48, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
});
