import { Ionicons } from '@expo/vector-icons';
import {
  homeItemKey,
  isActiveNotification,
  withHidden,
  type BirthdayPerson,
  type HomeSummary,
  type MyBirthdayToday,
  type UpcomingBirthdays,
} from '@sampledge/contracts';
import { SECTION_COLORS, type SectionId } from '@sampledge/design-tokens';
import { router, type Href } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutRight, LinearTransition } from 'react-native-reanimated';
import type { LocalNotification } from '../../db/store';
import type { LocalApproval, LocalTask } from '../../db/work';
import type { LocalMeeting } from '../../db/store';
import { isMyTurn } from '../../lib/work';
import { useWorkspace } from '../../state/AppProvider';
import {
  useCelebrationState,
  useCelebrations,
  useCelebrationsPending,
  useMyBirthdayToday,
  wishedOnThisDevice,
} from '../../state/useCelebrations';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { GradientIcon } from '../../ui/GradientIcon';
import { PressableScale } from '../../ui/PressableScale';
import { PersonAvatar } from '../Avatar';
import { Text } from '../Text';
import type { HomeLook } from './MoodHome';

/**
 * Phone Home (docs/home.md), the same information order as the web: Needs you first (done
 * things leave on their own: a wished birthday, a finished task, a decided approval, an
 * answered request), then Coming up and a compact progress line. Data is the phone's own
 * cached lists, so it shows offline; every action is queued and synced.
 */

type Icon = keyof typeof Ionicons.glyphMap;
type Tone = 'urgent' | 'action' | 'celebrate' | 'mention' | 'info';

export interface PhoneAttention {
  key: string;
  rank: number;
  tone: Tone;
  section: SectionId;
  icon: Icon;
  person?: { userId?: string; name: string; uri?: string | null };
  title: string;
  detail?: string;
  primary?: { label: string; run: () => void | Promise<unknown>; leaves?: boolean };
  open?: () => void;
  dismiss?: () => void;
}

const PERSONAL = new Set(['mention', 'reply', 'comment_reply', 'post_mention']);
const SHOWN = new Set([
  'mention',
  'reply',
  'comment_reply',
  'post_mention',
  'alert',
  'reminder',
  'prospect_reminder',
  'achievement',
  'post_failed',
]);

const endOfToday = () => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.getTime();
};

/** Everything that waits on you, most important first. */
export function usePhoneAttention(opts: {
  look: HomeLook;
  notifications: LocalNotification[];
  tasks: LocalTask[] | null;
  approvals: LocalApproval[] | null;
  summary: HomeSummary | undefined;
  nameOf: (id: string) => string;
  onOpenNotification: (n: LocalNotification) => void;
  onOpenRequests: () => void;
}): { items: PhoneAttention[]; soonBirthdays: BirthdayPerson[] } {
  const { engine, selfId } = useWorkspace();
  const { policy } = useCelebrationState();
  const bdays = useCelebrations<UpcomingBirthdays>('/v1/celebrations/birthdays', [
    'birthdays',
    'wishes',
    'prefs',
  ]);
  const mine = useMyBirthdayToday();
  const pending = useCelebrationsPending();
  const hidden = new Set(opts.look.prefs.hidden ?? []);
  const hide = (key: string) =>
    opts.look.setPrefs({ hidden: withHidden(opts.look.prefs.hidden, key) });
  const year = new Date().getFullYear();
  const items: PhoneAttention[] = [];
  const openBirthday = (id: string) =>
    router.push({ pathname: '/birthday/[id]', params: { id } } as Href);

  if (policy.birthdaysEnabled) {
    const me = mine.data as MyBirthdayToday | undefined;
    const myKey = homeItemKey('my-birthday', selfId, year);
    if (me?.celebrating && me.celebration && !hidden.has(myKey)) {
      const n = me.celebration.wishCount;
      items.push({
        key: myKey,
        rank: 5,
        tone: 'celebrate',
        section: 'home',
        icon: 'gift',
        title: 'Happy birthday! 🎉',
        detail: n ? `${n} wish${n === 1 ? '' : 'es'} on your wall` : 'Your celebration is live',
        primary: { label: 'Open', run: () => openBirthday(selfId) },
        open: () => openBirthday(selfId),
        dismiss: () => hide(myKey),
      });
    }
    const wishing = new Set(
      pending
        .filter((p) => p.method === 'POST' && /\/birthdays\/[^/]+\/wishes$/.test(p.path))
        .map((p) => p.path.split('/')[4]),
    );
    for (const p of bdays.data?.today ?? []) {
      if (
        p.userId === selfId ||
        p.wishedByMe ||
        wishing.has(p.userId) ||
        wishedOnThisDevice(p.userId)
      )
        continue;
      const key = homeItemKey('birthday', p.userId, year);
      if (hidden.has(key)) continue;
      const related = opts.notifications
        .filter(
          (x) =>
            (x.kind === 'birthday_today' || x.kind === 'birthday_tomorrow') &&
            x.actorId === p.userId &&
            !x.doneAt,
        )
        .map((x) => x.notificationId);
      items.push({
        key,
        rank: 30,
        tone: 'celebrate',
        section: 'home',
        icon: 'balloon',
        person: { userId: p.userId, name: p.displayName, uri: p.avatarUrl },
        title: `${p.displayName}’s birthday today`,
        detail: 'Send a wish, a card or a video',
        primary: { label: 'Wish', run: () => openBirthday(p.userId) },
        open: () => openBirthday(p.userId),
        dismiss: () => {
          hide(key);
          if (related.length) void engine.markNotificationsDone(related);
        },
      });
    }
  }

  for (const a of opts.approvals ?? []) {
    if (!isMyTurn(a, selfId)) continue;
    items.push({
      key: `approval:${a.approvalId}`,
      rank: 10,
      tone: 'action',
      section: 'approvals',
      icon: 'checkmark-done',
      person: { userId: a.requesterId, name: opts.nameOf(a.requesterId) },
      title: a.title,
      detail: `${opts.nameOf(a.requesterId)} asks for your approval`,
      primary: {
        label: 'Approve',
        leaves: true,
        run: () => engine.decideApproval(a.approvalId, { decision: 'approve', comment: '' }),
      },
      open: () => router.push({ pathname: '/approval/[id]', params: { id: a.approvalId } } as Href),
    });
  }

  const now = Date.now();
  const eod = endOfToday();
  for (const t of opts.tasks ?? []) {
    if (t.status === 'done' || t.status === 'cancelled' || !t.dueAt) continue;
    const due = Date.parse(t.dueAt);
    if (due > eod) continue;
    const overdue = due < now;
    items.push({
      key: `task:${t.taskId}`,
      rank: overdue ? 20 : 60,
      tone: overdue ? 'urgent' : 'action',
      section: 'tasks',
      icon: overdue ? 'alert-circle' : 'time',
      title: t.title,
      detail: overdue ? 'Overdue' : 'Due today',
      primary: {
        label: 'Done',
        leaves: true,
        run: () => engine.updateTask(t.taskId, { status: 'done' }),
      },
      open: () => router.push({ pathname: '/task/[id]', params: { id: t.taskId } } as Href),
    });
  }

  const req = opts.summary?.updates?.requests;
  if (req?.count) {
    const first = req.people[0];
    items.push({
      key: `requests:${req.count}`,
      rank: 40,
      tone: 'action',
      section: 'network',
      icon: 'person-add',
      person: first ? { name: first.displayName, uri: first.avatarUrl } : undefined,
      title:
        req.count === 1 && first
          ? `${first.displayName} wants to connect`
          : `${req.count} people want to connect`,
      detail: 'Connection and follow requests',
      primary: { label: 'Review', run: opts.onOpenRequests },
      open: opts.onOpenRequests,
    });
  }

  for (const n of opts.notifications) {
    if (!SHOWN.has(n.kind) || !isActiveNotification(n, now)) continue;
    const personal = PERSONAL.has(n.kind);
    const name = n.actorName ?? opts.nameOf(n.actorId);
    items.push({
      key: `n:${n.notificationId}`,
      rank: personal ? 50 : n.kind === 'reminder' ? 45 : 70,
      tone: personal ? 'mention' : n.kind === 'reminder' ? 'action' : 'info',
      section: personal ? 'messages' : 'notifications',
      icon: personal ? 'at' : n.kind === 'reminder' ? 'alarm' : 'sparkles',
      person: personal ? { userId: n.actorId, name, uri: n.actorAvatarUrl } : undefined,
      title: personal
        ? `${name} ${n.kind === 'reply' ? 'replied to you' : 'mentioned you'}`
        : n.preview || 'Update',
      detail: personal ? n.preview : undefined,
      open: () => opts.onOpenNotification(n),
      dismiss: () => void engine.markNotificationsDone([n.notificationId]),
    });
    if (items.length > 30) break;
  }

  const soonBirthdays = [...(bdays.data?.tomorrow ?? []), ...(bdays.data?.soon ?? [])].filter(
    (p) => p.userId !== selfId && p.daysUntil <= 7,
  );
  return { items: items.sort((a, b) => a.rank - b.rank), soonBirthdays };
}

function Card({
  title,
  icon,
  section,
  count,
  action,
  children,
  testID,
}: {
  title: string;
  icon: Icon;
  section: SectionId;
  count?: number;
  action?: { label: string; href: Href };
  children: ReactNode;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      testID={testID}
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <View style={styles.cardHead}>
        <GradientIcon section={section} icon={icon} size={30} />
        <Text variant="heading" style={{ flexShrink: 1 }}>
          {title}
        </Text>
        {count ? (
          <View style={[styles.count, { backgroundColor: SECTION_COLORS[section].from }]}>
            <Text variant="meta" style={{ color: '#fff', fontWeight: '700' }}>
              {count}
            </Text>
          </View>
        ) : null}
        {action ? (
          <PressableScale
            onPress={() => router.push(action.href)}
            accessibilityRole="button"
            style={styles.cardAction}
          >
            <Text variant="label" tone="muted">
              {action.label}
            </Text>
            <Ionicons name="chevron-forward" size={14} color={c.textMuted} />
          </PressableScale>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** "Needs you": five at a time; acting or clearing slides the item away. */
export function NeedsYouCard({ items }: { items: PhoneAttention[] }) {
  const { theme, reducedMotion } = useTheme();
  const c = theme.colors;
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const shown = items.filter((i) => !gone.has(i.key));
  const visible = all ? shown : shown.slice(0, 5);
  const leave = (key: string) => setGone((s) => new Set(s).add(key));
  const rail = (t: Tone) =>
    t === 'urgent'
      ? c.danger
      : t === 'celebrate'
        ? '#ff4d8d'
        : t === 'mention'
          ? '#2563EB'
          : t === 'info'
            ? c.textSubtle
            : c.accent;
  return (
    <Card
      title="Needs you"
      icon="flag"
      section="notifications"
      count={shown.length || undefined}
      testID="home-attention"
    >
      {shown.length === 0 ? (
        <Animated.View
          entering={reducedMotion ? undefined : FadeInDown.springify().damping(14)}
          style={[styles.caught, { backgroundColor: alpha(c.success, 0.1) }]}
        >
          <View style={[styles.caughtIcon, { backgroundColor: c.success }]}>
            <Ionicons name="checkmark-done" size={22} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">You’re all caught up</Text>
            <Text variant="meta" tone="muted">
              New requests, approvals and birthdays appear here.
            </Text>
          </View>
        </Animated.View>
      ) : (
        <View style={{ gap: space.sm }}>
          {visible.map((i) => (
            <Animated.View
              key={i.key}
              layout={reducedMotion ? undefined : LinearTransition.springify().damping(18)}
              entering={reducedMotion ? undefined : FadeInDown.springify().damping(18)}
              exiting={reducedMotion ? undefined : FadeOutRight.duration(220)}
            >
              <View
                testID="home-attention-item"
                style={[styles.row, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}
              >
                <View style={[styles.rail, { backgroundColor: rail(i.tone) }]} />
                <PressableScale
                  onPress={i.open}
                  accessibilityRole="button"
                  accessibilityLabel={i.title}
                  style={styles.rowMain}
                >
                  {i.person ? (
                    <PersonAvatar
                      userId={i.person.userId}
                      name={i.person.name}
                      uri={i.person.uri ?? undefined}
                      size={38}
                    />
                  ) : (
                    <GradientIcon section={i.section} icon={i.icon} size={38} />
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="label" numberOfLines={1}>
                      {i.title}
                    </Text>
                    {i.detail ? (
                      <Text variant="meta" tone="subtle" numberOfLines={1}>
                        {i.detail}
                      </Text>
                    ) : null}
                  </View>
                </PressableScale>
                {i.primary ? (
                  <PressableScale
                    onPress={() => {
                      if (i.primary!.leaves) leave(i.key);
                      void i.primary!.run();
                    }}
                    haptic
                    accessibilityRole="button"
                    style={[
                      styles.primary,
                      {
                        backgroundColor: i.tone === 'celebrate' ? '#ff4d8d' : alpha(c.accent, 0.14),
                      },
                    ]}
                  >
                    <Text
                      variant="label"
                      style={{ color: i.tone === 'celebrate' ? '#fff' : c.accent }}
                    >
                      {i.primary.label}
                    </Text>
                  </PressableScale>
                ) : null}
                {i.dismiss ? (
                  <PressableScale
                    onPress={() => {
                      leave(i.key);
                      i.dismiss!();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Clear ${i.title}`}
                    hitSlop={8}
                    style={styles.dismiss}
                  >
                    <Ionicons name="close" size={16} color={c.textSubtle} />
                  </PressableScale>
                ) : null}
              </View>
            </Animated.View>
          ))}
          {shown.length > 5 ? (
            <PressableScale onPress={() => setAll((a) => !a)} style={styles.more}>
              <Text variant="label" tone="muted">
                {all ? 'Show less' : `Show ${shown.length - 5} more`}
              </Text>
            </PressableScale>
          ) : null}
        </View>
      )}
    </Card>
  );
}

interface Upcoming {
  key: string;
  at: Date;
  title: string;
  detail: string;
  section: SectionId;
  icon: Icon;
  live?: boolean;
  href: Href;
}

/** Meetings, birthdays and deadlines in the next 7 days, grouped by day. */
export function ComingUpCard({
  meetings,
  birthdays,
  tasks,
}: {
  meetings: LocalMeeting[];
  birthdays: BirthdayPerson[];
  tasks: LocalTask[] | null;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const entries = useMemo(() => {
    const now = Date.now();
    const week = now + 7 * 86_400_000;
    const eod = endOfToday();
    const out: Upcoming[] = [];
    const time = (iso: string) =>
      new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    for (const m of meetings) {
      const s = Date.parse(m.startsAt);
      if (m.status !== 'scheduled' || Date.parse(m.endsAt) < now || s > week) continue;
      out.push({
        key: `m:${m.meetingId}:${m.startsAt}`,
        at: new Date(s),
        title: m.title,
        detail: `${time(m.startsAt)} – ${time(m.endsAt)}`,
        section: 'meetings',
        icon: 'videocam',
        live: s - now < 10 * 60_000,
        href: { pathname: '/meeting/[id]', params: { id: m.meetingId } } as Href,
      });
    }
    for (const p of birthdays) {
      const d = new Date();
      d.setHours(9, 0, 0, 0);
      d.setDate(d.getDate() + p.daysUntil);
      out.push({
        key: `b:${p.userId}`,
        at: d,
        title: `${p.displayName}’s birthday`,
        detail: p.daysUntil === 1 ? 'Tomorrow' : 'Plan a wish',
        section: 'home',
        icon: 'balloon',
        href: { pathname: '/birthday/[id]', params: { id: p.userId } } as Href,
      });
    }
    for (const t of tasks ?? []) {
      if (!t.dueAt || t.status === 'done' || t.status === 'cancelled') continue;
      const due = Date.parse(t.dueAt);
      if (due <= eod || due > week) continue;
      out.push({
        key: `t:${t.taskId}`,
        at: new Date(due),
        title: t.title,
        detail: 'Task due',
        section: 'tasks',
        icon: 'time',
        href: { pathname: '/task/[id]', params: { id: t.taskId } } as Href,
      });
    }
    return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, 5);
  }, [meetings, birthdays, tasks]);
  const label = (d: Date) => {
    const t = new Date();
    const tm = new Date();
    tm.setDate(t.getDate() + 1);
    return d.toDateString() === t.toDateString()
      ? 'Today'
      : d.toDateString() === tm.toDateString()
        ? 'Tomorrow'
        : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  };
  return (
    <Card
      title="Coming up"
      icon="calendar"
      section="meetings"
      action={{ label: 'Calendar', href: '/calendar' as Href }}
      testID="home-upcoming"
    >
      {entries.length === 0 ? (
        <Text variant="meta" tone="muted" style={{ paddingVertical: space.sm }}>
          Nothing in the next 7 days. Enjoy the calm ✨
        </Text>
      ) : (
        <View style={{ gap: 2 }}>
          {entries.map((e, idx) => (
            <View key={e.key}>
              {idx === 0 || label(entries[idx - 1]!.at) !== label(e.at) ? (
                <Text variant="overline" tone="subtle" style={{ marginTop: idx ? space.sm : 0 }}>
                  {label(e.at)}
                </Text>
              ) : null}
              <PressableScale
                onPress={() => router.push(e.href)}
                accessibilityRole="button"
                style={styles.upRow}
              >
                <View style={[styles.dot, { backgroundColor: SECTION_COLORS[e.section].from }]} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="label" numberOfLines={1}>
                    {e.title}
                  </Text>
                  <Text variant="meta" tone="subtle" numberOfLines={1}>
                    {e.detail}
                  </Text>
                </View>
                {e.live ? (
                  <View style={[styles.join, { backgroundColor: c.success }]}>
                    <Text variant="label" style={{ color: '#fff' }}>
                      Join
                    </Text>
                  </View>
                ) : (
                  <Ionicons name={e.icon} size={16} color={c.textSubtle} />
                )}
              </PressableScale>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

/** One line of how your week is going: a bar, done this week, open and overdue. */
export function ProgressStrip({ tasks }: { tasks: LocalTask[] | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  if (!tasks) return null;
  const weekAgo = Date.now() - 7 * 86_400_000;
  const done = tasks.filter(
    (t) => t.status === 'done' && t.completedAt && Date.parse(t.completedAt) > weekAgo,
  ).length;
  const open = tasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled');
  const overdue = open.filter((t) => t.dueAt && Date.parse(t.dueAt) < Date.now()).length;
  const total = done + open.length;
  if (total === 0) return null;
  const pct = done / total;
  return (
    <PressableScale
      onPress={() => router.push('/tasks' as Href)}
      accessibilityRole="button"
      testID="home-progress"
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: space.sm }]}
    >
      <View style={styles.cardHead}>
        <GradientIcon section="tasks" icon="trending-up" size={30} />
        <Text variant="heading" style={{ flex: 1 }}>
          Your progress
        </Text>
        <Text variant="heading" style={{ color: SECTION_COLORS.tasks.from }}>
          {Math.round(pct * 100)}%
        </Text>
      </View>
      <View style={[styles.bar, { backgroundColor: c.surfaceSunken }]}>
        <View
          style={[
            styles.barFill,
            { width: `${Math.max(4, pct * 100)}%`, backgroundColor: SECTION_COLORS.tasks.from },
          ]}
        />
      </View>
      <Text variant="meta" tone="muted">
        {done} done this week · {open.length} open
        {overdue ? ` · ${overdue} overdue` : ''}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: space.md,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  cardAction: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 2 },
  count: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 8,
    overflow: 'hidden',
  },
  rail: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  primary: { paddingHorizontal: 12, height: 32, borderRadius: 16, justifyContent: 'center' },
  dismiss: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  more: { alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 12 },
  caught: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
  },
  caughtIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  join: { paddingHorizontal: 12, height: 28, borderRadius: 14, justifyContent: 'center' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
});
