import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { ConnectivityBanner, ConnectivityDot } from '../components/Connectivity';
import { ConversationRow, relativeTime } from '../components/ConversationRow';
import { Glass } from '../components/Glass';
import { NetworkHome } from '../components/NetworkHome';
import { openCelebrationNotification } from '../lib/celebrations';
import { MeetingRow } from '../components/MeetingBits';
import { Screen } from '../components/Screen';
import { ConversationSkeleton } from '../components/Skeleton';
import { Text } from '../components/Text';
import { TaskRow } from '../components/WorkRows';
import type { LocalNotification } from '../db/store';
import type { LocalApproval, LocalTask } from '../db/work';
import { isUnjoinedChannel } from '../lib/access';
import { homeSummaryParts, sortMyTasks, waitingOnMe } from '../lib/home';
import { formatMoney, isOverdue } from '../lib/work';
import { useApp, useWorkspace } from '../state/AppProvider';
import {
  conversationTitle,
  useCalls,
  useConversations,
  useMeetings,
  useNotifications,
  useNow,
  usePeople,
  useWorkList,
} from '../state/hooks';
import { useInNetwork } from '../state/useNetwork';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { FeatureHelp } from '../components/FeatureHelp';
import type { SectionId } from '@sampledge/design-tokens';
import {
  DashSection,
  HomeHero,
  QuickChip,
  SectionIcon,
  Segments,
  StatTile,
} from '../components/home/Dashboard';

/** Your day: the work dashboard (or the personal one in SampConnect Network), opened from Home. */
export default function YourDay() {
  return useInNetwork() ? <NetworkHome /> : <Home />;
}

function Home() {
  const { theme, org } = useTheme();
  const c = theme.colors;
  const { session, sessionState, engineState } = useApp();
  const { engine, selfId } = useWorkspace();
  const { conversations, loading } = useConversations();
  const nameOf = usePeople();
  const notes = useNotifications();
  const firstName = session?.user.displayName.split(' ')[0];
  const workspaceName =
    sessionState === 'demo'
      ? 'Demo workspace'
      : (org?.organizationName ?? session?.tenant.name ?? 'Workspace');
  const now = useNow();
  const calls = useCalls();
  const win = useMemo(
    () => ({
      from: new Date(Date.now() - 60 * 60_000).toISOString(),
      to: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    }),
    [],
  );
  const { meetings } = useMeetings(win.from, win.to);
  const tasks = useWorkList<LocalTask>(
    (fresh) => engine.listTasks({ scope: 'mine', status: 'active' }, { fresh }),
    [],
  );
  const approvals = useWorkList<LocalApproval>(
    (fresh) => engine.listApprovals({ scope: 'to_decide', status: 'pending' }, { fresh }),
    [],
  );
  const [busy, setBusy] = useState<string | null>(null);

  const unreadConvs = conversations.filter((x) => x.unread > 0 && !isUnjoinedChannel(x));
  const unread = unreadConvs.reduce((n, x) => n + x.unread, 0);
  const forYou = notes.items.filter((n) => !n.readAt);
  const upcoming = meetings.filter((m) => m.status === 'scheduled' && Date.parse(m.endsAt) > now);
  const today = upcoming.filter(
    (m) => new Date(m.startsAt).toDateString() === new Date(now).toDateString(),
  );
  const myTasks = tasks.items ? sortMyTasks(tasks.items, now) : null;
  const overdue = myTasks?.filter((t) => isOverdue(t, now)).length ?? 0;
  const waiting = approvals.items ? waitingOnMe(approvals.items, selfId) : null;
  const offline = engineState?.connectivity === 'offline';
  const [convTab, setConvTab] = useState<'direct' | 'channels'>('direct');
  const isDirect = (x: (typeof conversations)[number]) => x.kind === 'dm' || x.kind === 'group';
  const directUnread = unreadConvs.filter(isDirect);
  const channelUnread = unreadConvs.filter((x) => !isDirect(x));
  const shownConvs = convTab === 'direct' ? directUnread : channelUnread;
  const recentNotes = notes.items.slice(0, 6);
  const pending = engineState?.pending ?? 0;

  const where = (id: string | null) => {
    if (!id) return 'No conversation';
    const conv = conversations.find((x) => x.conversationId === id);
    return conv ? conversationTitle(conv, nameOf, selfId) : 'A conversation';
  };
  const openConversation = (id: string, focus?: string) =>
    router.push({ pathname: '/conversation/[id]', params: { id, ...(focus ? { focus } : {}) } });
  const step = async (key: string, run: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await run();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen edges={[]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        <HomeHero
          name={session?.user.displayName ?? 'there'}
          userId={selfId}
          context={`${new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })} · ${workspaceName}`}
          summary={homeSummaryParts({
            unread,
            forYou: forYou.length,
            meetingsToday: today.length,
            approvals: waiting?.length ?? 0,
          })}
          right={
            <View style={{ alignItems: 'center', gap: space.sm }}>
              {org?.logo && sessionState !== 'demo' ? (
                <Image
                  source={{ uri: org.logo }}
                  style={styles.orgLogo}
                  resizeMode="contain"
                  accessibilityLabel={`${org.displayName} logo`}
                />
              ) : (
                <ConnectivityDot />
              )}
              <FeatureHelp id="home" size={22} />
            </View>
          }
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.sm }}
          >
            <QuickChip
              primary
              icon="create-outline"
              label="New message"
              onPress={() => router.push('/new-conversation')}
            />
            <QuickChip
              icon="calendar-outline"
              label="Schedule"
              onPress={() => router.push('/meetings/new')}
            />
            <QuickChip
              icon="checkbox-outline"
              label="New task"
              onPress={() => router.push('/task/new')}
            />
            <QuickChip
              icon="happy-outline"
              label="Set status"
              onPress={() => router.push('/settings/status')}
            />
            <QuickChip icon="search" label="Search" onPress={() => router.push('/search')} />
          </ScrollView>
        </HomeHero>
        <ConnectivityBanner />

        <View style={styles.stats}>
          <StatTile
            index={0}
            section="messages"
            icon="chatbubble-ellipses"
            label="Unread"
            value={unread}
            sub={unreadConvs.length ? `in ${unreadConvs.length} chats` : 'All read'}
            onPress={() => router.push('/messages')}
          />
          <StatTile
            index={1}
            section="notifications"
            icon="notifications"
            label="For you"
            value={forYou.length}
            sub={forYou.length ? 'new' : 'None new'}
            onPress={() => router.push('/activity')}
          />
        </View>
        <View style={[styles.stats, { marginTop: space.md }]}>
          <StatTile
            index={2}
            section="meetings"
            icon="calendar"
            label="Meetings today"
            value={today.length}
            sub={upcoming.length ? `${upcoming.length} this week` : 'Nothing scheduled'}
            onPress={() => router.push('/meetings')}
          />
          <StatTile
            index={3}
            section="tasks"
            icon="checkbox"
            label="My tasks"
            value={myTasks ? myTasks.length : null}
            sub={
              overdue
                ? `${overdue} overdue`
                : waiting?.length
                  ? `${waiting.length} approvals waiting`
                  : 'None overdue'
            }
            danger={overdue > 0}
            onPress={() => router.push('/tasks')}
          />
        </View>
        {pending || offline ? (
          <Text variant="meta" tone="subtle" style={styles.syncNote}>
            {offline ? 'Offline: showing what is saved on this phone. ' : ''}
            {pending ? `${pending} change${pending === 1 ? '' : 's'} waiting to send.` : ''}
          </Text>
        ) : null}

        <DashSection
          index={4}
          section="messages"
          icon="chatbubbles"
          title="Catch up"
          count={unread}
          action="Messages"
          onAction={() => router.push('/messages')}
        >
          <Glass style={styles.card}>
            <Segments
              value={convTab}
              onChange={setConvTab}
              options={[
                {
                  id: 'direct',
                  label: `People${directUnread.length ? ` · ${directUnread.length}` : ''}`,
                },
                {
                  id: 'channels',
                  label: `Channels${channelUnread.length ? ` · ${channelUnread.length}` : ''}`,
                },
              ]}
            />
            {loading ? (
              <ConversationSkeleton />
            ) : shownConvs.length === 0 ? (
              <Empty
                text={convTab === 'direct' ? 'No unread chats with people.' : 'No unread channels.'}
              />
            ) : (
              shownConvs
                .slice(0, 5)
                .map((x) => (
                  <ConversationRow key={x.conversationId} c={x} nameOf={nameOf} selfId={selfId} />
                ))
            )}
          </Glass>
        </DashSection>

        <DashSection
          index={5}
          section="notifications"
          icon="pulse"
          title="Activity"
          count={forYou.length}
          action="All"
          onAction={() => router.push('/activity')}
        >
          <Glass style={styles.card}>
            {recentNotes.length === 0 ? (
              <Empty text="No activity yet today." />
            ) : (
              recentNotes.map((n) => (
                <Pressable
                  key={n.notificationId}
                  onPress={() => {
                    void engine.markNotificationsRead({ notificationIds: [n.notificationId] });
                    if (n.conversationId) openConversation(n.conversationId, n.messageId);
                    else if (!openCelebrationNotification(n, selfId)) router.push('/activity');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${n.actorName ?? nameOf(n.actorId)} ${VERB[n.kind] ?? 'notified you'}${n.conversationId ? ` in ${where(n.conversationId)}` : ''}: ${n.preview}`}
                  style={styles.noteRow}
                >
                  <SectionIcon
                    section={NOTE_SECTION[n.kind] ?? 'notifications'}
                    icon={NOTE_ICON[n.kind] ?? 'notifications'}
                    size={34}
                  />
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text variant="label" numberOfLines={1}>
                      {n.actorName ?? nameOf(n.actorId)}
                      <Text variant="label" tone="muted">
                        {' '}
                        {VERB[n.kind] ?? 'notified you'}
                        {n.conversationId ? ` in ${where(n.conversationId)}` : ''}
                      </Text>
                    </Text>
                    <Text variant="meta" tone="muted" numberOfLines={2}>
                      {n.preview}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text variant="meta" tone="subtle">
                      {relativeTime(n.createdAt)}
                    </Text>
                    {!n.readAt ? (
                      <View
                        style={[styles.dot, { backgroundColor: c.accent }]}
                        accessibilityLabel="New"
                      />
                    ) : null}
                  </View>
                </Pressable>
              ))
            )}
          </Glass>
        </DashSection>

        <DashSection
          index={6}
          section="meetings"
          icon="calendar"
          title="Coming up"
          action="Calendar"
          onAction={() => router.push('/calendar')}
        >
          {upcoming.length === 0 ? (
            <Glass style={styles.card}>
              <Empty text="No meetings in the next 7 days." />
            </Glass>
          ) : (
            <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
              {upcoming.slice(0, 3).map((m) => (
                <MeetingRow
                  key={m.meetingId}
                  m={m}
                  now={now}
                  nameOf={nameOf}
                  canJoin={!!calls.config?.enabled}
                />
              ))}
            </View>
          )}
        </DashSection>

        <DashSection
          index={7}
          section="tasks"
          icon="checkbox"
          title="My tasks"
          count={myTasks?.length}
          action="All tasks"
          onAction={() => router.push('/tasks')}
        >
          {myTasks === null ? (
            <ActivityIndicator color={c.accent} />
          ) : myTasks.length === 0 ? (
            <Glass style={styles.card}>
              <Empty text="No open tasks assigned to you." />
            </Glass>
          ) : (
            <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
              {myTasks.slice(0, 4).map((t) => (
                <TaskRow
                  key={t.taskId}
                  task={t}
                  context={where(t.conversationId)}
                  busy={busy === t.taskId}
                  onOpen={() => router.push({ pathname: '/task/[id]', params: { id: t.taskId } })}
                  onToggleDone={() =>
                    void step(t.taskId, () => engine.updateTask(t.taskId, { status: 'done' }))
                  }
                />
              ))}
            </View>
          )}
        </DashSection>

        <DashSection
          index={8}
          section="approvals"
          icon="shield-checkmark"
          title="Waiting on you"
          count={waiting?.length}
        >
          {waiting === null ? (
            <ActivityIndicator color={c.accent} />
          ) : waiting.length === 0 ? (
            <Glass style={styles.card}>
              <Empty text="No approvals waiting on your decision." />
            </Glass>
          ) : (
            <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
              {waiting.slice(0, 3).map((a) => (
                <Glass key={a.approvalId} style={{ padding: space.md, gap: space.sm }}>
                  <Pressable
                    onPress={() =>
                      router.push({ pathname: '/approval/[id]', params: { id: a.approvalId } })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`Open approval ${a.title}`}
                  >
                    <Text variant="bodyStrong" numberOfLines={1}>
                      {a.title}
                    </Text>
                    <Text variant="meta" tone="muted" numberOfLines={1}>
                      From {nameOf(a.requesterId)}
                      {a.amount ? ` · ${formatMoney(a.amount)}` : ''}
                      {a.conversationId ? ` · ${where(a.conversationId)}` : ''}
                    </Text>
                  </Pressable>
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    <Button
                      title="Approve"
                      icon="checkmark"
                      busy={busy === a.approvalId}
                      onPress={() =>
                        void step(a.approvalId, () =>
                          engine.decideApproval(a.approvalId, { decision: 'approve', comment: '' }),
                        )
                      }
                      accessibilityLabel={`Approve ${a.title}`}
                      style={{ flex: 1 }}
                    />
                    <Button
                      title="Reject"
                      icon="close"
                      kind="quiet"
                      disabled={busy === a.approvalId}
                      onPress={() =>
                        void step(a.approvalId, () =>
                          engine.decideApproval(a.approvalId, { decision: 'reject', comment: '' }),
                        )
                      }
                      accessibilityLabel={`Reject ${a.title}`}
                      style={{ flex: 1 }}
                    />
                  </View>
                </Glass>
              ))}
            </View>
          )}
        </DashSection>
      </ScrollView>
    </Screen>
  );
}

const NOTE_SECTION: Partial<Record<string, SectionId>> = {
  mention: 'messages',
  reply: 'messages',
  task: 'tasks',
  approval: 'approvals',
  alert: 'notifications',
};
const NOTE_ICON: Partial<Record<string, keyof typeof Ionicons.glyphMap>> = {
  mention: 'at',
  reply: 'return-up-back',
  task: 'checkbox',
  approval: 'shield-checkmark',
  alert: 'megaphone',
  request: 'person-add',
  connected: 'people',
  follow: 'person-add',
  message: 'chatbubble',
};

const VERB: Partial<Record<string, string>> = {
  mention: 'mentioned you',
  reply: 'replied',
  task: 'gave you a task',
  approval: 'needs your approval',
  alert: 'posted an update',
  request: 'wants to connect',
  connected: 'accepted your request',
  follow: 'followed you',
  follow_request: 'asked to follow you',
  follow_accepted: 'accepted your follow request',
  invite_joined: 'joined SampConnect from your invite',
  prospect_reminder: 'set a reminder',
  message: 'messaged you',
  birthday_today: 'has a birthday today 🎂',
  birthday_tomorrow: 'has a birthday tomorrow',
  birthday_wish: 'sent you birthday wishes',
  achievement: 'unlocked an achievement',
  status: 'posted a new status',
  status_like: 'reacted to your status',
  status_comment: 'commented on a status',
};

function Empty({ text }: { text: string }) {
  return (
    <Text tone="muted" style={{ padding: space.lg }}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  orgLogo: { width: 22, height: 22, borderRadius: 5 },
  stats: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, marginTop: space.sm },
  card: { marginHorizontal: space.lg, paddingVertical: space.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  syncNote: { paddingHorizontal: space.lg, marginTop: space.md },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
});
