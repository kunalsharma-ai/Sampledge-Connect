import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { DeleteConfirm, useSelection } from '../../components/DeleteConfirm';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Avatar, PersonAvatar } from '../../components/Avatar';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import type { LocalNotification } from '../../db/store';
import { notificationHref } from '../../lib/notification-routes';
import { useApp, useWorkspace } from '../../state/AppProvider';
import {
  conversationTitle,
  useConversations,
  useNotifications,
  usePeople,
} from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { FeatureHelp } from '../../components/FeatureHelp';
import { HeaderMuteButton } from '../../ui/HeaderMute';
import { withSection } from '../../ui/section';
import { OriginPill } from '../../components/ConversationRow';
import { openInAccount } from '../../lib/accountSwitch';
import { markOtherRead, originOf, useOtherAccount } from '../../state/useOtherAccount';

/** Where a notification opens (same rules in both accounts). */
const hrefOf = (n: LocalNotification, selfId: string): Href => notificationHref(n, selfId);

/** One notification list for both accounts (docs/unified-app.md). */
interface NoteRow {
  n: LocalNotification;
  own: boolean;
  origin: 'internal' | 'external';
}

const when = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

const VERB: Record<LocalNotification['kind'], string> = {
  mention: 'mentioned you',
  reply: 'replied to you',
  task: 'gave you a task',
  approval: 'needs your approval',
  alert: 'posted an update',
  reminder: 'set a reminder in',
  // SampConnect Network (issue #143)
  request: 'wants to connect with you',
  connected: 'accepted your connection request',
  follow: 'started following you',
  follow_request: 'asked to follow you',
  follow_accepted: 'accepted your follow request',
  message: 'sent you a message',
  status: 'posted a new status',
  status_like: 'reacted to your status',
  status_comment: 'commented on a status',
  // Status duration reminders (actor reads "Your status").
  status_expiring: 'ends in 30 minutes',
  status_expired: 'has ended',
  status_duration: 'was shortened by a moderator',
  // Celebrations (docs/celebrations.md)
  birthday_today: 'has a birthday today 🎉',
  birthday_tomorrow: 'has a birthday coming up tomorrow',
  birthday_wish: 'sent you birthday wishes',
  achievement: 'unlocked an achievement',
  post_new: 'shared a new post',
  post_reaction: 'reacted to your post',
  post_comment: 'commented on your post',
  comment_reply: 'replied to your comment',
  comment_reaction: 'liked your comment',
  post_repost: 'reposted your post',
  post_quote: 'quoted your post',
  post_mention: 'mentioned you in a post',
  post_published: 'Your scheduled post is live',
  post_failed: 'Your scheduled post couldn’t be posted',
  // People discovery (docs/discovery.md)
  invite_joined: 'joined through your invite',
  prospect_reminder: 'is on your To invite list',
  // Games hub (docs/games-hub.md)
  game_invite: 'invited you to a game',
  game_joined: 'joined your game',
  game_declined: 'can’t play right now',
  game_start: 'started the game',
  game_turn: 'made a move. It’s your turn',
  game_result: 'finished a game with you',
  game_daily: 'has new daily challenges for you',
  game_achievement: 'gave you a new badge',
  game_points: 'added your game points',
  game_rank: 'moved you up the leaderboard',
  game_overtaken: 'passed you on the leaderboard',
  // Knowledge Hub (docs/knowledge-hub.md)
  knowledge_shared: 'shared with you',
  knowledge_comment: 'commented on',
  // Loop components (docs/loop-components.md)
  loop_update: 'updated a Loop component',
  loop_assigned: 'assigned you in a Loop component',
  loop_due: 'reminds you: something is due soon',
  loop_closed: 'closed a Loop component',
  storage_alert: '· your storage is filling up',
  vault_backup: '· time to back up your Vault',
  vault_expiry: '· a document is ending',
  social_published: '· your post is live everywhere',
  social_failed: '· some of your posts didn’t publish',
  social_action: '· finish your post in the app',
  // Streaks and rewards (docs/streaks.md)
  streak_reminder: '· your streak is waiting for you',
  streak_at_risk: '· a friend streak ends tonight',
  streak_milestone: '· you reached a streak milestone',
  streak_recovered: '· your streak is restored',
  reward_unlocked: '· you unlocked a new badge',
  level_up: '· you reached a new level',
  reward_redeemed: '· you redeemed a reward',
  reward_expiring: '· last day to restore a streak',
  business_alert: '· from a Business workflow',
  security_sign_in: 'signed in on a new device',
  // My Calendar (docs/my-calendy.md): the preview says what and when.
  calendar_invite: 'invited you to an event',
  calendar_reminder: '· reminder from My Calendar',
  calendar_update: 'changed an event',
  special_day: '· a special day is near',
};

const ICON: Partial<Record<LocalNotification['kind'], keyof typeof Ionicons.glyphMap>> = {
  calendar_invite: 'calendar-number',
  calendar_reminder: 'alarm',
  calendar_update: 'calendar-number',
  special_day: 'sparkles',
  mention: 'at',
  reply: 'arrow-undo',
  game_invite: 'game-controller',
  game_joined: 'game-controller',
  game_declined: 'game-controller',
  game_start: 'game-controller',
  game_turn: 'game-controller',
  game_result: 'trophy',
  game_daily: 'game-controller',
  game_achievement: 'trophy',
  game_points: 'trophy',
  game_rank: 'trophy',
  game_overtaken: 'game-controller',
  social_published: 'megaphone',
  social_failed: 'alert-circle',
  social_action: 'hand-left',
  streak_reminder: 'flame',
  streak_at_risk: 'hourglass',
  streak_milestone: 'flame',
  streak_recovered: 'flame',
  reward_unlocked: 'ribbon',
  level_up: 'trophy',
  reward_redeemed: 'gift',
  reward_expiring: 'hourglass',
  business_alert: 'git-branch',
  security_sign_in: 'shield-half',
  request: 'person-add',
  connected: 'people',
  follow: 'heart',
  follow_request: 'lock-closed',
  follow_accepted: 'heart',
  message: 'chatbubble',
  status: 'aperture',
  status_like: 'heart',
  status_comment: 'chatbubble-ellipses',
  status_expiring: 'time-outline',
  status_expired: 'time-outline',
  status_duration: 'time-outline',
  task: 'checkbox',
  approval: 'shield-checkmark',
  birthday_today: 'gift',
  birthday_tomorrow: 'gift-outline',
  birthday_wish: 'balloon',
  achievement: 'trophy',
  reminder: 'alarm',
  invite_joined: 'sparkles',
  prospect_reminder: 'alarm',
};

/** Activity: mentions of you and replies to your messages, from the server feed cached on this device. */
function Activity() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const { engineState, sessionState, sessions, space: appSpace } = useApp();
  const nameOf = usePeople();
  const { items: ownItems, unread: ownUnread, loading } = useNotifications();
  const { other, colleagues } = useOtherAccount(sessions, appSpace);
  const items = useMemo<NoteRow[]>(() => {
    const own = ownItems.map((n) => ({
      n,
      own: true,
      origin: originOf(appSpace, [n.actorId], selfId, colleagues),
    }));
    const theirs = (other?.notifications ?? []).map((n) => ({
      n,
      own: false,
      origin: originOf(other!.space, [n.actorId], other!.me, colleagues),
    }));
    return [...own, ...theirs].sort((a, b) => b.n.createdAt.localeCompare(a.n.createdAt));
  }, [ownItems, other, appSpace, selfId, colleagues]);
  const unread = ownUnread + (other?.notifications.filter((n) => !n.readAt).length ?? 0);
  const dual = !!other;
  const { conversations } = useConversations();
  const titles = useMemo(
    () =>
      new Map(conversations.map((x) => [x.conversationId, conversationTitle(x, nameOf, selfId)])),
    [conversations, nameOf, selfId],
  );
  // Delete controls (docs/delete-controls.md): one (long-press), selected, or all of yours.
  const sel = useSelection();
  const [confirm, setConfirm] = useState<string[] | 'all' | null>(null);
  const ownCount = items.filter((r) => r.own).length;
  const offline = engineState?.connectivity === 'offline';
  const feedError = sessionState === 'active' && !offline ? engineState?.notificationsError : null;

  const open = (row: NoteRow) => {
    const n = row.n;
    if (!row.own && other) {
      if (!n.readAt) void markOtherRead(sessions, [n.notificationId]);
      return void openInAccount(sessions, other.space, hrefOf(n, other.me));
    }
    if (!n.readAt) void engine.markNotificationsRead({ notificationIds: [n.notificationId] });
    // The exact screen it is about (lib/notification-routes.ts), same as a push tap.
    router.push(notificationHref(n, selfId));
  };
  // Network people may not be in the directory yet: the server sends their name with the event.
  const actorName = (n: LocalNotification) => n.actorName ?? nameOf(n.actorId);

  return (
    <Screen>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="title">Notifications</Text>
            <FeatureHelp id="notifications" />
          </View>
          <Text tone="muted">
            {unread > 0 ? `${unread} unread` : 'Mentions and replies, newest first.'}
          </Text>
        </View>
        <HeaderMuteButton />
        {ownCount > 0 ? (
          <Pressable
            onPress={() => (sel.on ? sel.stop() : sel.start())}
            accessibilityRole="button"
            accessibilityLabel={sel.on ? 'Done selecting' : 'Select notifications'}
            hitSlop={8}
            style={{ padding: 6 }}
            testID="notif-select"
          >
            <Ionicons
              name={sel.on ? 'close-circle-outline' : 'checkbox-outline'}
              size={20}
              color={sel.on ? c.accent : c.textMuted}
            />
          </Pressable>
        ) : null}
        {unread > 0 && !sel.on ? (
          <Pressable
            onPress={() => {
              void engine.markNotificationsRead({ all: true });
              if (other) void markOtherRead(sessions, 'all');
            }}
            accessibilityRole="button"
            hitSlop={8}
            style={({ pressed }) => [
              styles.markAll,
              { backgroundColor: alpha(c.accent, pressed ? 0.2 : 0.12) },
            ]}
          >
            <Ionicons name="checkmark-done" size={16} color={c.accent} />
            <Text variant="label" tone="accent">
              Mark all read
            </Text>
          </Pressable>
        ) : null}
      </View>
      {offline || feedError ? (
        <View style={[styles.note, { backgroundColor: alpha(c.warning, 0.12) }]}>
          <Ionicons
            name={offline ? 'cloud-offline-outline' : 'alert-circle-outline'}
            size={16}
            color={c.warning}
          />
          <Text variant="meta" style={{ flex: 1 }}>
            {offline
              ? 'Offline. Showing what was saved on this device; read marks sync when you reconnect.'
              : `Could not refresh: ${feedError}`}
          </Text>
        </View>
      ) : null}
      <FlatList
        data={items}
        keyExtractor={(r) => `${r.own ? 'own' : 'other'}:${r.n.notificationId}`}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, flexGrow: 1, paddingBottom: 96 }}
        renderItem={({ item: row }) => {
          const item = row.n;
          const isUnread = !item.readAt;
          return (
            <Pressable
              onPress={() => (sel.on ? row.own && sel.toggle(item.notificationId) : open(row))}
              onLongPress={() => {
                if (!row.own) return;
                if (!sel.on) sel.start();
                sel.toggle(item.notificationId);
              }}
              accessibilityState={sel.on ? { selected: sel.has(item.notificationId) } : undefined}
              accessibilityRole="button"
              accessibilityLabel={`${actorName(item)} ${VERB[item.kind] ?? 'notified you'}${isUnread ? ', unread' : ''}`}
            >
              <Glass
                style={[
                  styles.card,
                  isUnread && { borderColor: alpha(c.accent, 0.45), borderWidth: 1 },
                  sel.has(item.notificationId) && { borderColor: c.accent, borderWidth: 2 },
                ]}
              >
                {sel.on ? (
                  <Ionicons
                    name={sel.has(item.notificationId) ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={
                      !row.own
                        ? alpha(c.textMuted, 0.3)
                        : sel.has(item.notificationId)
                          ? c.accent
                          : c.textMuted
                    }
                    style={{ alignSelf: 'center' }}
                  />
                ) : null}
                <View>
                  {item.actorAvatarUrl ? (
                    <Avatar name={actorName(item)} uri={item.actorAvatarUrl} size={38} />
                  ) : (
                    <PersonAvatar userId={item.actorId} name={actorName(item)} size={38} />
                  )}
                  <View
                    style={[
                      styles.kindBadge,
                      { backgroundColor: c.accent, borderColor: c.background },
                    ]}
                  >
                    <Ionicons
                      name={ICON[item.kind] ?? 'notifications'}
                      size={10}
                      color={c.onAccent}
                    />
                  </View>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.titleRow}>
                    <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                      {actorName(item)}
                      <Text tone="muted"> {VERB[item.kind] ?? 'notified you'}</Text>
                    </Text>
                    <Text variant="meta" tone="subtle">
                      {when(item.createdAt)}
                    </Text>
                    {dual ? <OriginPill origin={row.origin} /> : null}
                    {isUnread ? <View style={[styles.dot, { backgroundColor: c.accent }]} /> : null}
                  </View>
                  {item.conversationId ? (
                    <Text variant="meta" tone="subtle" numberOfLines={1}>
                      in {(row.own && titles.get(item.conversationId)) || 'a conversation'}
                    </Text>
                  ) : null}
                  {item.preview ? (
                    <Text tone={isUnread ? 'default' : 'muted'} numberOfLines={2}>
                      {item.preview}
                    </Text>
                  ) : null}
                </View>
              </Glass>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          loading ? undefined : (
            <View style={styles.empty}>
              <View style={[styles.icon, { backgroundColor: alpha(c.accent, 0.14) }]}>
                <Ionicons name="notifications-outline" size={26} color={c.accent} />
              </View>
              <Text variant="heading">You're all caught up</Text>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                When someone @mentions you, replies to you or wants to connect, it shows up here.
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          items.length > 0 ? (
            <Pressable
              onPress={() => router.push('/settings/notifications')}
              accessibilityRole="button"
            >
              <Text
                variant="meta"
                tone="subtle"
                style={{ textAlign: 'center', marginTop: space.lg }}
              >
                Push notifications need setup. See Settings, Notifications.
              </Text>
            </Pressable>
          ) : undefined
        }
      />
      {sel.on ? (
        <View
          testID="notif-bulk-bar"
          style={[styles.bulkBar, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => sel.setAll(items.filter((r) => r.own).map((r) => r.n.notificationId))}
            style={{ padding: 6 }}
          >
            <Text variant="label" tone="accent">
              Select all
            </Text>
          </Pressable>
          <Text variant="meta" tone="muted" style={{ flex: 1 }}>
            {sel.count} selected
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setConfirm('all')}
            style={{ padding: 6 }}
          >
            <Text variant="label" tone="danger">
              Delete all
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${sel.count} notifications`}
            disabled={!sel.count}
            onPress={() => setConfirm([...sel.ids])}
            style={[styles.bulkDelete, { backgroundColor: c.danger, opacity: sel.count ? 1 : 0.4 }]}
            testID="notif-delete-selected"
          >
            <Ionicons name="trash-outline" size={16} color="#fff" />
            <Text variant="label" style={{ color: '#fff' }}>
              {sel.count || ''}
            </Text>
          </Pressable>
        </View>
      ) : null}
      <DeleteConfirm
        visible={!!confirm}
        count={confirm === 'all' ? ownCount : (confirm?.length ?? 0)}
        action="permanent"
        singular="notification"
        title={confirm === 'all' ? 'Permanently delete all your notifications?' : undefined}
        confirmLabel={confirm === 'all' ? 'Delete all' : 'Delete'}
        details={[
          'They are deleted on all of your devices.',
          'The messages, tasks and posts they point to are not touched.',
        ]}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const which = confirm;
          setConfirm(null);
          sel.stop();
          if (which) void engine.deleteNotifications(which);
        }}
        testID="notif-delete-confirm"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  bulkBar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: 92,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bulkDelete: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  header: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  markAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
  },
  card: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg },
  kindBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.xl,
  },
  icon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});

export default withSection('notifications', Activity);
