'use client';
import * as React from 'react';
import {
  Activity,
  Bell,
  CalendarPlus,
  CheckSquare,
  Hash,
  Lock,
  MessageSquarePlus,
  Newspaper,
  PlugZap,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  AdminOverview,
  Approval,
  Conversation,
  Notification,
  Task,
  TenantRole,
} from '@sampledge/contracts';
import { isWorkspaceOwner } from '@sampledge/contracts';
import { Avatar, cn } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { toApiUrl } from '@/lib/config';
import { useAuth } from '@/lib/auth';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { useMeetings } from '@/lib/meetings';
import { useApprovals, useTasks, useWorkApi } from '@/lib/work';
import type { NotificationsApi } from '@/lib/notifications';
import { conversationTitle, formatTime, nameOf } from './helpers';
import { FeatureHelp } from '../feature-help';
import { SectionIcon } from '../home/dashboard';
import { HeroButton, MoodHero, moodVars, useHomeLook } from '../home/mood-hero';
import { useHomeSummary, type PeopleListKind, type QuickTarget } from '../home/social-overview';
import {
  AttentionCard,
  CatchUpCard,
  HomeBlock,
  HomeCard,
  HomeGrid,
  NetworkCard,
  ProgressCard,
  UpcomingCard,
  approvalItems,
  notificationItems,
  requestItems,
  scrollToAttention,
  taskItems,
  upcomingFrom,
  useBirthdayItems,
  type ChatEntry,
} from '../home/home-dashboard';

export interface HomeScreenProps {
  me: string;
  myName: string;
  tenantName: string;
  /** Your role in this organization: the owner also sees the Workspace card. */
  role?: TenantRole | null;
  directory: Map<string, DirectoryEntry>;
  conversations: Conversation[];
  unread: Map<string, number>;
  notifications: NotificationsApi;
  onOpenConversation: (id: string) => void;
  onOpenNotification: (n: Notification) => void;
  onOpenMeeting: (m: { meetingId: string; startsAt: string }) => void;
  onOpenModule: (
    m: 'messages' | 'tasks' | 'meetings' | 'notifications' | 'search' | 'admin',
  ) => void;
  /** Opens a person's birthday page (Celebrations). */
  onOpenBirthday?: (userId: string) => void;
  onNewConversation: () => void;
  onNewMeeting: () => void;
  onNewTask: () => void;
  /** Opens your connections, followers, following or requests list. */
  onOpenList: (kind: PeopleListKind) => void;
  /** Opens another part of the app (profile, feed, insights, shortcuts). */
  onNavigate: (to: QuickTarget) => void;
}

const WEEK = 7 * 86_400_000;

/**
 * Home (docs/home.md): what needs you first, then what's coming, what to catch up on and how
 * your week is going. Built from the same live, cached lists as the rest of the app, so it
 * updates as things change on any device and still shows offline. Done things leave on their
 * own (a wished birthday, a finished task, a decided approval, an answered request).
 */
export function HomeScreen(p: HomeScreenProps) {
  const { state } = useEngine();
  const offline = state.connectivity !== 'online';
  const [range] = React.useState(() => ({
    from: new Date(Date.now() - 60 * 60_000),
    to: new Date(Date.now() + WEEK),
  }));
  const meetings = useMeetings(range.from, range.to);
  const tasks = useTasks('mine', p.me);
  const approvals = useApprovals('to_decide', p.me);
  const work = useWorkApi();
  const look = useHomeLook();
  const { data: social } = useHomeSummary();
  const linked = social?.linked ?? false;

  const byId = React.useMemo(
    () => new Map(p.conversations.map((c) => [c.conversationId, c])),
    [p.conversations],
  );
  const title = (c: Conversation) => conversationTitle(c, p.me, p.directory);
  const where = (id: string | null | undefined) => {
    const c = id ? byId.get(id) : undefined;
    return !c ? null : c.kind.startsWith('channel') ? `#${title(c)}` : title(c);
  };
  const avatar = (id?: string) =>
    id
      ? ((p.directory.get(id) as { avatarUrl?: string | null } | undefined)?.avatarUrl ?? null)
      : null;

  // ── Needs you ──
  const birthdays = useBirthdayItems({
    me: p.me,
    look,
    notifications: p.notifications,
    onOpenBirthday: p.onOpenBirthday,
  });
  const complete = async (t: Task) => {
    await work.queueTaskUpdate(t, { status: 'done' });
  };
  const decide = async (a: Approval, decision: 'approve' | 'reject') => {
    await work.queueDecision(a, { decision, comment: '' });
  };
  const attention = [
    ...birthdays.items,
    ...approvalItems(approvals.items, {
      me: p.me,
      nameOf: (id) => nameOf(id, p.directory),
      avatarOf: avatar,
      decide,
      open: () => p.onOpenModule('tasks'),
    }),
    ...taskItems(tasks.items, {
      complete,
      open: () => p.onOpenModule('tasks'),
      where: (t) => where(t.conversationId),
    }),
    ...requestItems(social, p.onOpenList),
    ...notificationItems(p.notifications, {
      me: p.me,
      nameOf: (n) => ({
        name: n.actorName ?? nameOf(n.actorId, p.directory),
        src: n.actorAvatarUrl ?? avatar(n.actorId),
      }),
      where: (n) => where(n.conversationId),
      onOpen: p.onOpenNotification,
    }),
  ];

  // ── Coming up ──
  const upcoming = upcomingFrom({
    meetings: meetings.items,
    birthdays: birthdays.soon,
    tasks: tasks.items,
    formatTime,
    onOpenMeeting: (m) => p.onOpenMeeting({ meetingId: m.meetingId, startsAt: m.startsAt }),
    onOpenBirthday: p.onOpenBirthday,
    onOpenTask: () => p.onOpenModule('tasks'),
  });
  const today = new Date().toDateString();
  const meetingsToday = (meetings.items ?? []).filter(
    (m) =>
      m.status === 'scheduled' &&
      Date.parse(m.endsAt) > Date.now() &&
      new Date(m.startsAt).toDateString() === today,
  ).length;

  // ── Catch up ──
  const unreadConvs = p.conversations
    .filter((c) => (p.unread.get(c.conversationId) ?? 0) > 0)
    .sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
  const unreadTotal = unreadConvs.reduce((n, c) => n + (p.unread.get(c.conversationId) ?? 0), 0);
  const chats: ChatEntry[] = unreadConvs.map((c) => {
    const other = c.memberIds.find((id) => id !== p.me);
    const Icon =
      c.kind === 'channel_private'
        ? Lock
        : c.kind === 'channel_public'
          ? Hash
          : c.kind === 'group'
            ? Users
            : null;
    return {
      id: c.conversationId,
      title: title(c),
      subtitle:
        c.topic ?? (c.kind === 'dm' ? 'Direct message' : c.kind === 'group' ? 'Group' : 'Channel'),
      at: c.lastMessageAt,
      unread: p.unread.get(c.conversationId) ?? 0,
      avatar: Icon ? (
        <SectionIcon section={c.kind === 'group' ? 'communities' : 'messages'} icon={Icon} />
      ) : (
        <Avatar
          name={other ? nameOf(other, p.directory) : '?'}
          src={avatar(other) ?? undefined}
          size="md"
          userId={other}
        />
      ),
      run: () => p.onOpenConversation(c.conversationId),
    };
  });
  const posts = social?.updates?.posts;
  const statuses = social?.updates?.statuses;
  const extras = [
    ...(statuses?.unseen
      ? [
          {
            key: 'statuses',
            icon: <PeopleStack people={statuses.people} />,
            title: `${statuses.unseen} new status${statuses.unseen === 1 ? '' : 'es'}`,
            detail: statuses.people
              .filter((x) => x.unseen)
              .slice(0, 3)
              .map((x) => x.displayName)
              .join(', '),
            run: () => p.onNavigate('network'),
          },
        ]
      : []),
    ...(posts?.count
      ? [
          {
            key: 'posts',
            icon: <SectionIcon section="statuses" icon={Newspaper} />,
            title: `${posts.count} new post${posts.count === 1 ? '' : 's'} in your feed`,
            detail: posts.people
              .slice(0, 3)
              .map((x) => x.displayName)
              .join(', '),
            run: () => p.onNavigate('feed'),
          },
        ]
      : []),
  ];

  // ── Progress ──
  const weekAgo = Date.now() - WEEK;
  const mine = tasks.items;
  const progress =
    mine && approvals.items
      ? {
          doneThisWeek: mine.filter(
            (t) => t.status === 'done' && t.completedAt && Date.parse(t.completedAt) > weekAgo,
          ).length,
          open: mine.filter(
            (t) => t.status === 'open' || t.status === 'in_progress' || t.status === 'blocked',
          ).length,
          overdue: mine.filter(
            (t) =>
              (t.status === 'open' || t.status === 'in_progress' || t.status === 'blocked') &&
              t.dueAt &&
              Date.parse(t.dueAt) < Date.now(),
          ).length,
          approvals: approvals.items.filter(
            (a) => a.status === 'pending' && !a.decisions.some((d) => d.userId === p.me),
          ).length,
          meetingsToday,
        }
      : null;

  const needs = attention.length;
  const chips = [
    needs
      ? { label: `🎯 ${needs} need${needs === 1 ? 's' : ''} you`, onClick: scrollToAttention }
      : { label: '✅ All caught up' },
    meetingsToday
      ? {
          label: `📅 ${meetingsToday} meeting${meetingsToday === 1 ? '' : 's'} today`,
          onClick: () => p.onOpenModule('meetings'),
        }
      : null,
    unreadTotal
      ? { label: `💬 ${unreadTotal} unread`, onClick: () => p.onOpenModule('messages') }
      : null,
  ].filter((x): x is { label: string; onClick: () => void } => !!x);
  const owner = isWorkspaceOwner(p.role);

  return (
    <main
      className="min-w-0 flex-1 overflow-y-auto pb-20 md:pb-0"
      data-testid="home-screen"
      style={moodVars(look.theme)}
    >
      <HomeGrid className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5 sm:gap-5 sm:px-6 sm:py-7 lg:px-8">
        <HomeBlock>
          <MoodHero
            look={look}
            name={look.profile.data?.displayName ?? p.myName}
            avatarSrc={look.profile.data?.avatarUrl ?? avatar(p.me)}
            context={p.tenantName}
            summary={chips}
            offline={offline}
            help={<FeatureHelp id="home" />}
            onOpenProfile={() => p.onNavigate('profile')}
            actions={
              <>
                <HeroButton onClick={p.onNewConversation}>
                  <MessageSquarePlus /> New message
                </HeroButton>
                <HeroButton onClick={p.onNewMeeting} disabled={offline}>
                  <CalendarPlus /> Schedule
                </HeroButton>
                <HeroButton onClick={p.onNewTask} disabled={offline}>
                  <CheckSquare /> New task
                </HeroButton>
                <HeroButton onClick={() => p.onOpenModule('search')}>
                  <Search /> Search
                </HeroButton>
                {linked ? (
                  <HeroButton onClick={() => p.onNavigate('feed')}>
                    <Newspaper /> Feed
                  </HeroButton>
                ) : null}
              </>
            }
          />
        </HomeBlock>

        <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
            <HomeBlock>
              <AttentionCard
                items={attention}
                loading={tasks.items === null || approvals.items === null || birthdays.loading}
              />
            </HomeBlock>
            <HomeBlock>
              <CatchUpCard
                chats={chats}
                extras={extras}
                onOpenMessages={() => p.onOpenModule('messages')}
              />
            </HomeBlock>
          </div>
          <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
            <HomeBlock>
              <UpcomingCard
                entries={upcoming}
                loading={meetings.items === null}
                onOpenCalendar={() => p.onOpenModule('meetings')}
              />
            </HomeBlock>
            <HomeBlock>
              <ProgressCard data={progress} onOpenTasks={() => p.onOpenModule('tasks')} />
            </HomeBlock>
            {linked ? (
              <HomeBlock>
                <NetworkCard
                  summary={social}
                  onOpenList={p.onOpenList}
                  onOpenInsights={() => p.onNavigate('insights')}
                />
              </HomeBlock>
            ) : null}
            {owner ? (
              <HomeBlock>
                <WorkspaceCard onOpen={() => p.onOpenModule('admin')} />
              </HomeBlock>
            ) : null}
          </div>
        </div>
      </HomeGrid>
    </main>
  );
}

function PeopleStack({
  people,
}: {
  people: { displayName: string; avatarUrl: string | null; unseen?: number }[];
}) {
  return (
    <span className="flex shrink-0 -space-x-3">
      {people.slice(0, 3).map((x, i) => (
        <span
          key={i}
          className="rounded-full p-[2px]"
          style={{ background: 'linear-gradient(135deg,#f97316,#db2777,#7c3aed)' }}
        >
          <span className="block rounded-full bg-surface p-[1.5px]">
            <Avatar
              name={x.displayName}
              src={x.avatarUrl ? toApiUrl(x.avatarUrl) : null}
              size="sm"
            />
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * The owner's view of the workspace: people, devices, integrations and security, from the
 * Administration overview (owner-only on the server too). Cached so it shows offline.
 */
function WorkspaceCard({ onOpen }: { onOpen: () => void }) {
  const { db, state } = useEngine();
  const { getAccessToken } = useAuth();
  const [data, setData] = React.useState<AdminOverview | null>(null);
  const online = state.connectivity === 'online';
  React.useEffect(() => {
    void db.meta.get('home.admin-overview').then((r) => {
      if (r) setData((d) => d ?? (r.value as AdminOverview));
    });
  }, [db]);
  React.useEffect(() => {
    if (!online) return;
    let live = true;
    void (async () => {
      try {
        const v = await apiRequest<AdminOverview>('GET', '/v1/admin/overview', {
          token: await getAccessToken(),
        });
        if (!live) return;
        setData(v);
        void db.meta.put({ key: 'home.admin-overview', value: v });
      } catch {
        /* keep the cached numbers */
      }
    })();
    return () => {
      live = false;
    };
  }, [online, db, getAccessToken]);
  if (!data) return null;
  const failedSignIns = data.security.filter((e) => e.category === 'security').length;
  const rows: { icon: typeof Users; label: string; value: string; warn?: boolean }[] = [
    {
      icon: Users,
      label: 'Active members',
      value: `${data.members.active}${data.members.deactivated ? ` · ${data.members.deactivated} off` : ''}`,
    },
    { icon: Activity, label: 'Devices seen this week', value: String(data.devices.seenLast7Days) },
    {
      icon: PlugZap,
      label: 'Integrations',
      value: data.integrations.failing
        ? `${data.integrations.failing} need attention`
        : `${data.integrations.connected} connected`,
      warn: data.integrations.failing > 0,
    },
    {
      icon: ShieldCheck,
      label: 'Two-step sign-in on',
      value: `${data.members.twoStepOn} of ${data.members.active}`,
    },
    ...(failedSignIns
      ? [
          {
            icon: Bell,
            label: 'Security events',
            value: `${failedSignIns} recent`,
            warn: true,
          },
        ]
      : []),
  ];
  return (
    <HomeCard
      section="settings"
      icon={ShieldCheck}
      title="Your workspace"
      action={{ label: 'Admin', run: onOpen }}
      testId="home-workspace"
    >
      <ul className="flex flex-col gap-1">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3 rounded-lg px-1 py-1.5">
            <r.icon
              className={cn('size-4 shrink-0', r.warn ? 'text-warning' : 'text-text-subtle')}
            />
            <span className="min-w-0 flex-1 truncate text-meta text-text-muted">{r.label}</span>
            <span
              className={cn(
                'text-label font-semibold tabular-nums',
                r.warn ? 'text-warning' : 'text-text',
              )}
            >
              {r.value}
            </span>
          </li>
        ))}
      </ul>
    </HomeCard>
  );
}
