import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_TOPICS,
  groupNotifications,
  isActiveNotification,
  notificationTopicOf,
  type NotificationTopic,
  uuidv7,
  WORK_CARD_LOOK,
  workKindOf,
} from '@sampledge/contracts';
import { WORK_KIND_ICON } from '../../components/WorkRows';
import { useT } from '@sampledge/i18n/react';
import { DeleteConfirm, useSelection } from '../../components/DeleteConfirm';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Avatar, PersonAvatar } from '../../components/Avatar';
import { Chips } from '../../components/Chips';
import { Glass } from '../../components/Glass';
import { SmallButton } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { liveToJoin } from '../../lib/liveAlerts';
import type { LocalNotification } from '../../db/store';
import { notificationHref } from '../../lib/notification-routes';
import { notificationSays } from '../../lib/notification-text';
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
import { useFeatureShown } from '../../lib/features';
import { AppHeader, HeaderButton } from '../../ui/AppHeader';
import { HeaderMenu } from '../../ui/HeaderMenu';
import { useHeaderMute } from '../../ui/HeaderMute';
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

/** One line of the list: a notification, with the older similar ones folded under it. */
interface Line {
  row: NoteRow;
  rest: NoteRow[];
  /** Shown because its group is unfolded. */
  child?: boolean;
}

type Filter = 'all' | 'active' | 'unread' | 'read' | 'archived';
const keyOf = (r: NoteRow) => `${r.own ? 'own' : 'other'}:${r.n.notificationId}`;

/**
 * Views the saved list can't answer alone (read, archived, one topic, everything unread): asked
 * from the server, which knows older ones too. Null while loading, offline or not needed.
 */
function useServerView(filter: Filter, topic: NotificationTopic | null, version: unknown) {
  const { engine } = useWorkspace();
  const { engineState, sessionState } = useApp();
  const online = sessionState === 'active' && engineState?.connectivity !== 'offline';
  const key =
    online && filter !== 'active' && (filter !== 'all' || topic)
      ? `${filter}|${topic ?? ''}`
      : null;
  const [page, setPage] = useState<{
    key: string;
    items: LocalNotification[];
    next: string | null;
  } | null>(null);
  const busy = useRef(false);
  const fetchPage = useCallback(
    (before?: string) =>
      engine.notificationView({
        ...(filter === 'unread' ? { unread: true } : {}),
        ...(filter === 'read' || filter === 'archived' ? { view: filter } : {}),
        ...(topic ? { topic } : {}),
        ...(before ? { before } : {}),
      }),
    [engine, filter, topic],
  );
  const reload = useCallback(async () => {
    if (!key) return;
    try {
      const p = await fetchPage();
      setPage({ key, items: p.items, next: p.nextBefore });
    } catch {
      // Offline or an older server: the saved list is filtered instead.
    }
  }, [key, fetchPage]);
  useEffect(() => {
    const t = setTimeout(() => void reload(), 120);
    return () => clearTimeout(t);
  }, [reload, version]);
  const current = page && page.key === key ? page : null;
  const more = async () => {
    if (!current?.next || busy.current) return;
    busy.current = true;
    try {
      const p = await fetchPage(current.next);
      setPage((s) =>
        s?.key === key ? { ...s, items: [...s.items, ...p.items], next: p.nextBefore } : s,
      );
    } catch {
      // Keep what is shown.
    } finally {
      busy.current = false;
    }
  };
  return { items: current?.items ?? null, waiting: !!key && !current, more, reload };
}

const when = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

const ICON: Partial<Record<LocalNotification['kind'], keyof typeof Ionicons.glyphMap>> = {
  calendar_event: 'megaphone',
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
  game_waiting: 'game-controller',
  game_daily: 'game-controller',
  game_achievement: 'trophy',
  game_points: 'trophy',
  game_rank: 'trophy',
  game_overtaken: 'game-controller',
  social_published: 'megaphone',
  social_failed: 'alert-circle',
  social_action: 'hand-left',
  social_review: 'checkmark-done-circle',
  streak_friend: 'flame',
  streak_digest: 'flame',
  streak_near: 'flame',
  streak_duel: 'flash',
  reward_reaction: 'heart',
  reward_comment: 'chatbubble-ellipses',
  reward_top10: 'trophy',
  reward_new_challenge: 'flag',
  streak_reminder: 'flame',
  streak_at_risk: 'hourglass',
  streak_milestone: 'flame',
  streak_recovered: 'flame',
  streak_broken: 'heart-dislike',
  streak_frozen: 'snow',
  reward_challenge: 'flag',
  reward_climb: 'trending-up',
  reward_unlocked: 'ribbon',
  level_up: 'trophy',
  reward_redeemed: 'gift',
  reward_expiring: 'hourglass',
  business_alert: 'git-branch',
  security_sign_in: 'shield-half',
  safety_notice: 'shield-checkmark',
  account_status: 'shield-half',
  security_result: 'shield-checkmark',
  security_incident: 'shield-half',
  plan_expiry: 'time',
  call_missed: 'call',
  meeting_invite: 'calendar',
  meeting_updated: 'calendar',
  meeting_cancelled: 'calendar-clear',
  meeting_reminder: 'alarm',
  meeting_response: 'calendar-number',
  group_added: 'people',
  request: 'person-add',
  connected: 'people',
  request_cancelled: 'person-remove',
  connection_removed: 'person-remove',
  follow: 'heart',
  follow_request: 'lock-closed',
  follow_accepted: 'heart',
  cpost_new: 'megaphone',
  support_message: 'headset',
  cpost_share: 'megaphone',
  job_match: 'briefcase',
  job_application: 'briefcase',
  job_answer: 'briefcase',
  job_share: 'briefcase',
  job_sent: 'briefcase',
  job_interview: 'briefcase',
  job_comment: 'briefcase',
  message: 'chatbubble',
  status: 'aperture',
  status_like: 'heart',
  status_comment: 'chatbubble-ellipses',
  status_expiring: 'time-outline',
  status_expired: 'time-outline',
  status_duration: 'time-outline',
  status_removed: 'shield-outline',
  task: 'checkbox',
  approval: 'shield-checkmark',
  work_shared: 'gift',
  work_update: 'clipboard',
  birthday_today: 'gift',
  birthday_tomorrow: 'gift-outline',
  birthday_wish: 'balloon',
  achievement: 'trophy',
  reminder: 'alarm',
  invite_joined: 'sparkles',
  prospect_reminder: 'alarm',
};

/** Alert: everything that needs you or happened to you, saved on this device. */
function Activity() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const { engineState, sessionState, sessions, space: appSpace } = useApp();
  const nameOf = usePeople();
  const { items: ownItems, unread: ownUnread, loading } = useNotifications();
  const { other, colleagues } = useOtherAccount(sessions, appSpace);
  const t = useT();
  const [filter, setFilter] = useState<Filter>('all');
  const [topic, setTopic] = useState<NotificationTopic | null>(null);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const view = useServerView(filter, topic, ownItems);
  const answer = (n: LocalNotification, accept: boolean) =>
    void engine
      .netAct({
        method: 'POST',
        path: `/v1/network/requests/${n.messageId}/respond`,
        body: { clientActionId: uuidv7(), accept, circle: 'friends' },
        label: `${accept ? 'Accepting' : 'Declining'} ${nameOf(n.actorId) || 'a request'}`,
        scopes: ['requests', 'connections'],
      })
      .then(() => engine.markNotificationsDone([n.notificationId]))
      .catch(() => undefined);
  const items = useMemo<NoteRow[]>(() => {
    const live = new Map(ownItems.map((n) => [n.notificationId, n]));
    const now = Date.now();
    const fits = ({ n }: NoteRow) =>
      (!topic || notificationTopicOf(n.kind) === topic) &&
      (filter === 'archived'
        ? !!n.archivedAt
        : !n.archivedAt &&
          (filter === 'all' ||
            (filter === 'unread'
              ? !n.readAt
              : filter === 'read'
                ? !!n.readAt
                : isActiveNotification(n, now))));
    // What just changed here wins over the page the server sent.
    const source = view.items?.map((n) => live.get(n.notificationId) ?? n) ?? ownItems;
    const own = source.map((n) => ({
      n,
      own: true,
      origin: originOf(appSpace, [n.actorId], selfId, colleagues),
    }));
    const theirs = (other?.notifications ?? []).map((n) => ({
      n,
      own: false,
      origin: originOf(other!.space, [n.actorId], other!.me, colleagues),
    }));
    return [...own, ...theirs]
      .filter(fits)
      .sort((a, b) => b.n.createdAt.localeCompare(a.n.createdAt));
  }, [ownItems, view.items, other, appSpace, selfId, colleagues, filter, topic]);
  // Similar ones (likes on one post, replies in one chat) fold into one row per day.
  const lines = useMemo<Line[]>(
    () =>
      groupNotifications(
        items,
        (r) => r.n,
        (iso) => new Date(iso).toDateString(),
      ).flatMap(({ top, rest }) => [
        { row: top, rest },
        ...(opened.has(keyOf(top)) ? rest.map((row) => ({ row, rest: [], child: true })) : []),
      ]),
    [items, opened],
  );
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
  const mute = useHeaderMute();
  const feedback = useFeatureShown('voice.hub');
  const [confirm, setConfirm] = useState<string[] | 'all' | null>(null);
  const ownCount = items.filter((r) => r.own).length;
  const act = async (run: Promise<unknown>) => {
    sel.stop();
    await run;
    void view.reload();
  };
  const picked = [...sel.ids];
  const offline = engineState?.connectivity === 'offline';
  const feedError = sessionState === 'active' && !offline ? engineState?.notificationsError : null;

  const open = ({ row, rest }: Line) => {
    const n = row.n;
    const folded = rest.filter((r) => r.own && !r.n.readAt).map((r) => r.n.notificationId);
    if (folded.length) void engine.markNotificationsRead({ notificationIds: folded });
    if (!row.own && other) {
      if (!n.readAt) void markOtherRead(sessions, [n.notificationId]);
      return void openInAccount(sessions, other.space, hrefOf(n, other.me));
    }
    if (!n.readAt) void engine.markNotificationsRead({ notificationIds: [n.notificationId] });
    // The exact screen it is about (lib/notification-routes.ts), same as a push tap.
    router.push(notificationHref(n, selfId));
  };
  // Network people may not be in the directory yet: the server sends their name with the event.
  const isSelf = (r: NoteRow) => r.n.actorId === (r.own ? selfId : other?.me);
  const actorName = (r: NoteRow) => (isSelf(r) ? t('You') : (r.n.actorName ?? nameOf(r.n.actorId)));

  return (
    <Screen>
      <AppHeader
        title={t('Notifications')}
        right={
          <>
            <FeatureHelp id="notifications" />
            {mute.muted ? mute.button : null}
            {sel.on ? (
              <HeaderButton
                icon="close"
                label={t('Done selecting')}
                onPress={sel.stop}
                testID="notif-select"
              />
            ) : unread > 0 ? (
              <HeaderButton
                icon="checkmark-done"
                label={t('Mark all read')}
                tint={c.accent}
                onPress={() => {
                  void engine.markNotificationsRead({ all: true });
                  if (other) void markOtherRead(sessions, 'all');
                }}
              />
            ) : null}
            <HeaderMenu
              title={t('Notifications')}
              items={[
                ...(ownCount > 0
                  ? [
                      {
                        key: 'select',
                        label: t('Select notifications'),
                        icon: 'checkmark-circle-outline' as const,
                        onPress: sel.start,
                      },
                    ]
                  : []),
                {
                  key: 'mute',
                  label: t('Mute notifications'),
                  icon: 'notifications-off-outline',
                  onPress: mute.open,
                },
                {
                  key: 'settings',
                  label: t('Notification settings'),
                  icon: 'settings-outline',
                  onPress: () => router.push('/settings/notifications'),
                },
                ...(feedback
                  ? [
                      {
                        key: 'feedback',
                        label: t('Send feedback'),
                        icon: 'chatbox-ellipses-outline' as const,
                        onPress: () => router.push('/voice/new?quick=1'),
                      },
                    ]
                  : []),
              ]}
            />
            {mute.sheet}
          </>
        }
      />
      <Text tone="muted" variant="meta" style={{ paddingHorizontal: space.lg }}>
        {unread > 0 ? t('{n} unread', { n: unread }) : t('You are all caught up.')}
      </Text>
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
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.md }}
      >
        <Chips<Filter>
          label={t('Filter')}
          selected={[filter]}
          onToggle={setFilter}
          options={[
            { key: 'all', label: t('All') },
            { key: 'active', label: t('Needs you') },
            { key: 'unread', label: t('Unread') },
            { key: 'read', label: t('Read') },
            { key: 'archived', label: t('Archived') },
          ]}
        />
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={{ paddingHorizontal: space.lg, gap: 6, paddingTop: space.sm }}
      >
        {NOTIFICATION_TOPICS.map((x) => {
          const on = topic === x.id;
          return (
            <Pressable
              key={x.id}
              onPress={() => setTopic(on ? null : x.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              testID={`notif-topic-${x.id}`}
              style={[
                styles.topic,
                {
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? alpha(c.accent, 0.14) : 'transparent',
                },
              ]}
            >
              <Text variant="meta" tone={on ? 'default' : 'muted'}>
                {t(x.label)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {filter === 'read' || filter === 'archived' ? (
        <Text variant="meta" tone="subtle" style={{ paddingHorizontal: space.lg, paddingTop: 8 }}>
          {filter === 'read'
            ? t('Read notifications are removed after {days} days. Archive one to keep it.', {
                days: NOTIFICATION_RETENTION_DAYS,
              })
            : t('Archived notifications stay here until you delete them.')}
        </Text>
      ) : null}
      <FlatList
        data={lines}
        keyExtractor={(l) => keyOf(l.row)}
        onEndReached={() => void view.more()}
        onEndReachedThreshold={0.4}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, flexGrow: 1, paddingBottom: 96 }}
        renderItem={({ item: line }) => {
          const { row, rest } = line;
          const item = row.n;
          const all = [row, ...rest].filter((r) => r.own).map((r) => r.n.notificationId);
          const others = new Set([row, ...rest].map((r) => r.n.actorId)).size - 1;
          const verb = notificationSays(item, isSelf(row));
          const work = workKindOf(item);
          const unfolded = opened.has(keyOf(row));
          const isUnread = !item.readAt;
          return (
            <Pressable
              onPress={() => (sel.on ? row.own && all.forEach(sel.toggle) : open(line))}
              onLongPress={() => {
                if (!row.own) return;
                if (!sel.on) sel.start();
                all.forEach(sel.toggle);
              }}
              accessibilityState={sel.on ? { selected: sel.has(item.notificationId) } : undefined}
              accessibilityRole="button"
              accessibilityLabel={`${actorName(row)} ${verb}${isUnread ? ', unread' : ''}`}
            >
              <Glass
                style={[
                  styles.card,
                  line.child && { marginStart: space.lg },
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
                <View style={{ alignSelf: 'flex-start' }}>
                  {item.actorAvatarUrl ? (
                    <Avatar name={actorName(row)} uri={item.actorAvatarUrl} size={38} />
                  ) : (
                    <PersonAvatar userId={item.actorId} name={actorName(row)} size={38} />
                  )}
                  <View
                    style={[
                      styles.kindBadge,
                      {
                        backgroundColor: work ? WORK_CARD_LOOK[work].from : c.accent,
                        borderColor: c.background,
                      },
                    ]}
                  >
                    <Ionicons
                      name={
                        work && /^(task|approval|work_|knowledge_shared)/.test(item.kind)
                          ? WORK_KIND_ICON[work]
                          : (ICON[item.kind] ?? 'notifications')
                      }
                      size={10}
                      color={work ? '#fff' : c.onAccent}
                    />
                  </View>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.titleRow}>
                    <Text variant="bodyStrong" numberOfLines={2} style={{ flex: 1 }}>
                      {actorName(row)}
                      <Text tone="muted">
                        {others > 0
                          ? ` ${others === 1 ? t('and 1 other') : t('and {count} others', { count: others })}`
                          : ''}{' '}
                        {verb}
                      </Text>
                    </Text>
                    <Text variant="meta" tone="subtle">
                      {when(item.createdAt)}
                    </Text>
                    {dual ? <OriginPill origin={row.origin} /> : null}
                    {isUnread ? <View style={[styles.dot, { backgroundColor: c.accent }]} /> : null}
                  </View>
                  {item.conversationId && !item.headline ? (
                    <Text variant="meta" tone="subtle" numberOfLines={1}>
                      in {(row.own && titles.get(item.conversationId)) || 'a conversation'}
                    </Text>
                  ) : null}
                  {item.preview ? (
                    <Text tone={isUnread ? 'default' : 'muted'} numberOfLines={2}>
                      {item.preview}
                    </Text>
                  ) : null}
                  {liveToJoin(item) && !item.doneAt ? (
                    <View style={styles.join}>
                      <Ionicons name="play" size={13} color="#fff" />
                      <Text variant="label" style={{ color: '#fff' }}>
                        {t('Join')}
                      </Text>
                    </View>
                  ) : null}
                  {/* Answer a connection request right here (docs/network.md). */}
                  {item.kind === 'request' && !item.doneAt && !sel.on ? (
                    <View style={{ flexDirection: 'row', gap: space.sm, paddingTop: 4 }}>
                      {row.own && appSpace === 'network' ? (
                        <>
                          <SmallButton
                            title={t('Accept')}
                            kind="primary"
                            onPress={() => answer(item, true)}
                          />
                          <SmallButton title={t('Decline')} onPress={() => answer(item, false)} />
                          <SmallButton
                            title={t('View profile')}
                            onPress={() =>
                              router.push({
                                pathname: '/network/person/[id]',
                                params: { id: item.actorId },
                              })
                            }
                          />
                        </>
                      ) : (
                        <SmallButton
                          title={t('Answer')}
                          kind="primary"
                          onPress={() => open(line)}
                        />
                      )}
                    </View>
                  ) : null}
                  {rest.length ? (
                    <Pressable
                      onPress={() =>
                        setOpened((o) => {
                          const next = new Set(o);
                          if (!next.delete(keyOf(row))) next.add(keyOf(row));
                          return next;
                        })
                      }
                      accessibilityRole="button"
                      accessibilityState={{ expanded: unfolded }}
                      hitSlop={8}
                      style={{ alignSelf: 'flex-start', paddingTop: 2 }}
                      testID="notif-group-toggle"
                    >
                      <Text variant="meta" tone="accent">
                        {unfolded
                          ? t('Show less')
                          : t('{count} more like this', { count: rest.length })}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </Glass>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          loading || view.waiting ? undefined : (
            <View style={styles.empty}>
              <View style={[styles.icon, { backgroundColor: alpha(c.accent, 0.14) }]}>
                <Ionicons name="notifications-outline" size={26} color={c.accent} />
              </View>
              <Text variant="heading">
                {filter === 'archived'
                  ? t('Nothing archived')
                  : filter === 'read' || topic
                    ? t('Nothing here')
                    : t('You’re all caught up')}
              </Text>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                {filter === 'archived'
                  ? t('Archive a notification to keep it here, out of the way.')
                  : t(
                      'Mentions, replies, missed calls, meetings, tasks, approvals and people who want to connect show up here.',
                    )}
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
          {filter === 'archived' ? null : (
            <>
              <BarButton
                icon="mail-open-outline"
                label={t('Mark read')}
                disabled={!sel.count}
                onPress={() => void act(engine.markNotificationsRead({ notificationIds: picked }))}
              />
              <BarButton
                icon="mail-unread-outline"
                label={t('Mark unread')}
                disabled={!sel.count}
                onPress={() => void act(engine.markNotificationsUnread(picked))}
              />
            </>
          )}
          <BarButton
            icon={filter === 'archived' ? 'arrow-undo-outline' : 'archive-outline'}
            label={filter === 'archived' ? t('Move back') : t('Archive')}
            disabled={!sel.count}
            onPress={() => void act(engine.archiveNotifications(picked, filter !== 'archived'))}
          />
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
          if (which) void act(engine.deleteNotifications(which));
        }}
        testID="notif-delete-confirm"
      />
    </Screen>
  );
}

function BarButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={{ padding: 6, opacity: disabled ? 0.4 : 1 }}
    >
      <Ionicons name={icon} size={20} color={theme.colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topic: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5 },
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
  // Bottom left: the person's presence dot sits at the bottom right.
  kindBadge: {
    position: 'absolute',
    left: -3,
    bottom: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  join: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    minHeight: 32,
    marginTop: 4,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: '#D81B4A',
  },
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
