'use client';
import { useI18n } from '@sampledge/i18n/react';
import { TeamPulse } from '../team-status/team-pulse';
import * as React from 'react';
import {
  Bell,
  CalendarClock,
  CalendarPlus,
  Check,
  CheckSquare,
  CircleCheck,
  Hash,
  Lock,
  MessageSquarePlus,
  MessagesSquare,
  Newspaper,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  Radar,
} from 'lucide-react';
import type { Approval, Conversation, Notification, Task } from '@sampledge/contracts';
import { Avatar, Badge, Button, cn } from '@sampledge/ui';
import { sectionGradient, type SectionId } from '@sampledge/design-tokens';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { useMeetings } from '@/lib/meetings';
import { dueLabel, isActiveTask, sortTasks, useApprovals, useTasks, useWorkApi } from '@/lib/work';
import type { NotificationsApi } from '@/lib/notifications';
import { conversationTitle, formatTime, nameOf, relativeShort } from './helpers';
import { FeatureHelp } from '../feature-help';
import { useProfileViewer } from '../profile/profile-viewer';
import {
  DashPanel,
  EmptyLine,
  LoadingLines,
  Rise,
  SectionIcon,
  Segments,
  Stagger,
  StatTile,
} from '../home/dashboard';
import { HeroButton, MoodHero, moodVars, useHomeLook } from '../home/mood-hero';
import { WhatsNew } from '../home/whats-new';
import {
  FeedSection,
  GrowthTeaser,
  JoinNetworkCard,
  QuickNav,
  SocialStats,
  useHomeSummary,
  type PeopleListKind,
  type QuickTarget,
} from '../home/social-overview';
import { BirthdayTakeover } from '../celebrations/birthday-page';
import { BirthdaysTodayCard } from '../celebrations/celebrations-screen';

export interface HomeScreenProps {
  me: string;
  myName: string;
  tenantName: string;
  directory: Map<string, DirectoryEntry>;
  conversations: Conversation[];
  unread: Map<string, number>;
  notifications: NotificationsApi;
  onOpenConversation: (id: string) => void;
  onOpenNotification: (n: Notification) => void;
  onOpenMeeting: (m: { meetingId: string; startsAt: string }) => void;
  onOpenModule: (m: 'messages' | 'tasks' | 'meetings' | 'notifications' | 'search') => void;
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

/**
 * Home: what needs you now. Every panel is built from the same live, cached lists as the
 * rest of the app, so it updates as things change on any device and still shows offline.
 */
export function HomeScreen(p: HomeScreenProps) {
  const viewer = useProfileViewer();
  const { state } = useEngine();
  const offline = state.connectivity !== 'online';
  const [now] = React.useState(() => new Date());
  const [range] = React.useState(() => ({
    from: new Date(now.getTime() - 60 * 60_000),
    to: new Date(now.getTime() + 7 * 86_400_000),
  }));
  const meetings = useMeetings(range.from, range.to);
  const tasks = useTasks('mine', p.me);
  const approvals = useApprovals('to_decide', p.me);
  const work = useWorkApi();
  const [doneLocal, setDoneLocal] = React.useState<Set<string>>(new Set());
  const [decidedLocal, setDecidedLocal] = React.useState<Set<string>>(new Set());

  const byId = new Map(p.conversations.map((c) => [c.conversationId, c]));
  const unreadConvs = p.conversations
    .filter((c) => (p.unread.get(c.conversationId) ?? 0) > 0)
    .sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
  const unreadTotal = unreadConvs.reduce((n, c) => n + (p.unread.get(c.conversationId) ?? 0), 0);
  const mentions = (p.notifications.items ?? []).filter((n) => !n.readAt);
  const myTasks = tasks.items
    ? sortTasks(tasks.items.filter((t) => isActiveTask(t) && !doneLocal.has(t.taskId)))
    : null;
  const overdue = myTasks?.filter((t) => dueLabel(t.dueAt)?.overdue).length ?? 0;
  const waiting = approvals.items
    ? approvals.items.filter(
        (a) =>
          a.status === 'pending' &&
          !decidedLocal.has(a.approvalId) &&
          !a.decisions.some((d) => d.userId === p.me),
      )
    : null;
  const upcoming = (meetings.items ?? []).filter(
    (m) => m.status === 'scheduled' && Date.parse(m.endsAt) > Date.now(),
  );
  const today = upcoming.filter((m) => new Date(m.startsAt).toDateString() === now.toDateString());

  const title = (c: Conversation) => conversationTitle(c, p.me, p.directory);
  const where = (id: string) => {
    const c = byId.get(id);
    return !c ? 'a conversation' : c.kind.startsWith('channel') ? `#${title(c)}` : title(c);
  };

  const markDone = async (t: Task) => {
    setDoneLocal((s) => new Set(s).add(t.taskId));
    await work.queueTaskUpdate(t, { status: 'done' });
  };
  const decide = async (a: Approval, decision: 'approve' | 'reject') => {
    setDecidedLocal((s) => new Set(s).add(a.approvalId));
    await work.queueDecision(a, { decision, comment: '' });
  };

  const [convTab, setConvTab] = React.useState<'direct' | 'channels'>('direct');
  const isDirect = (c: Conversation) => c.kind === 'dm' || c.kind === 'group';
  const directUnread = unreadConvs.filter(isDirect);
  const channelUnread = unreadConvs.filter((c) => !isDirect(c));
  const shownConvs = convTab === 'direct' ? directUnread : channelUnread;
  const myEntry = p.directory.get(p.me) as
    (DirectoryEntry & { userStatus?: { emoji?: string | null; text?: string | null } }) | undefined;
  const statusLine = myEntry?.userStatus?.text
    ? `${myEntry.userStatus.emoji ?? ''} ${myEntry.userStatus.text}`.trim()
    : null;

  const look = useHomeLook();
  const { fmt } = useI18n();
  const { data: social } = useHomeSummary();
  const linked = social?.linked ?? false;
  const chips = [
    unreadTotal
      ? { label: `💬 ${unreadTotal} unread`, onClick: () => p.onOpenModule('messages') }
      : null,
    mentions.length
      ? { label: `🔔 ${mentions.length} for you`, onClick: () => p.onOpenModule('notifications') }
      : null,
    today.length
      ? {
          label: `📅 ${today.length} meeting${today.length === 1 ? '' : 's'} today`,
          onClick: () => p.onOpenModule('meetings'),
        }
      : null,
    waiting?.length
      ? {
          label: `✅ ${waiting.length} approval${waiting.length === 1 ? '' : 's'}`,
          onClick: () => p.onOpenModule('tasks'),
        }
      : null,
  ].filter((x): x is { label: string; onClick: () => void } => !!x);

  return (
    <main
      className="min-w-0 flex-1 overflow-y-auto pb-20 md:pb-0"
      data-testid="home-screen"
      style={moodVars(look.theme)}
    >
      <Stagger className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <BirthdayTakeover />
        {p.onOpenBirthday ? <BirthdaysTodayCard onOpen={p.onOpenBirthday} /> : null}
        <Rise>
          <MoodHero
            look={look}
            name={look.profile.data?.displayName ?? p.myName}
            avatarSrc={look.profile.data?.avatarUrl ?? avatarOf(p.me, p.directory)}
            context={`${p.tenantName}${statusLine ? ` · ${statusLine}` : ''}`}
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
                <HeroButton onClick={() => p.onNavigate('feed')}>
                  <Newspaper /> Explore Feed
                </HeroButton>
                <HeroButton onClick={() => p.onNavigate('team-status')}>
                  <Radar /> Team status
                </HeroButton>
                <HeroButton onClick={() => p.onOpenModule('search')}>
                  <Search /> Search
                </HeroButton>
              </>
            }
          />
        </Rise>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <StatTile
            section="messages"
            icon={MessagesSquare}
            label="Unread messages"
            value={unreadTotal}
            sub={
              unreadConvs.length
                ? `in ${unreadConvs.length} conversation${unreadConvs.length === 1 ? '' : 's'}`
                : 'All read'
            }
            onClick={() => p.onOpenModule('messages')}
            testId="home-stat-unread"
          />
          <StatTile
            section="notifications"
            icon={Bell}
            label="For you"
            value={mentions.length}
            sub={mentions.length ? 'waiting for you' : 'None new'}
            onClick={() => p.onOpenModule('notifications')}
          />
          <StatTile
            section="meetings"
            icon={CalendarClock}
            label="Meetings today"
            value={meetings.items === null ? null : today.length}
            sub={upcoming.length ? `${upcoming.length} this week` : 'Nothing scheduled'}
            onClick={() => p.onOpenModule('meetings')}
          />
          <StatTile
            section="tasks"
            icon={CheckSquare}
            label="My open tasks"
            value={myTasks?.length ?? null}
            sub={
              overdue
                ? `${overdue} overdue`
                : waiting?.length
                  ? `${waiting.length} approvals waiting`
                  : 'None overdue'
            }
            danger={!!overdue}
            onClick={() => p.onOpenModule('tasks')}
          />
        </div>

        {linked ? (
          <SocialStats
            summary={social}
            onOpenList={p.onOpenList}
            onOpenInsights={() => p.onNavigate('insights')}
          />
        ) : social ? (
          <JoinNetworkCard allowed={social.allowed} />
        ) : null}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            {linked ? (
              <Rise>
                <WhatsNew
                  summary={social}
                  look={look}
                  name={look.profile.data?.displayName ?? p.myName}
                  onOpenList={p.onOpenList}
                  onOpenStatus={() => p.onNavigate('network')}
                  onComposeStatus={() => p.onNavigate('network')}
                  onExploreFeed={() => p.onNavigate('feed')}
                />
              </Rise>
            ) : null}
            <DashPanel
              section="messages"
              icon={MessagesSquare}
              title="Catch up"
              count={unreadTotal}
              action={
                unreadConvs.length
                  ? { label: 'Open messages', run: () => p.onOpenModule('messages') }
                  : undefined
              }
            >
              <Segments
                label="Conversations"
                value={convTab}
                onChange={setConvTab}
                options={[
                  { id: 'direct', label: 'People', count: directUnread.length },
                  { id: 'channels', label: 'Channels', count: channelUnread.length },
                ]}
              />
              {shownConvs.length === 0 ? (
                <EmptyLine
                  text={
                    convTab === 'direct' ? 'No unread chats with people.' : 'No unread channels.'
                  }
                />
              ) : (
                <ul className="flex flex-col" data-testid="home-unread">
                  {shownConvs.slice(0, 6).map((c) => {
                    const Icon =
                      c.kind === 'channel_private'
                        ? Lock
                        : c.kind === 'channel_public'
                          ? Hash
                          : c.kind === 'group'
                            ? Users
                            : null;
                    const other = c.memberIds.find((id) => id !== p.me);
                    return (
                      <li key={c.conversationId}>
                        <button
                          onClick={() => p.onOpenConversation(c.conversationId)}
                          className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-raised"
                        >
                          {Icon ? (
                            <SectionIcon
                              section={c.kind === 'group' ? 'communities' : 'messages'}
                              icon={Icon}
                            />
                          ) : (
                            <Avatar
                              name={other ? nameOf(other, p.directory) : '?'}
                              src={avatarOf(other, p.directory)}
                              size="sm"
                              userId={other}
                            />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-label text-text">{title(c)}</span>
                            <span className="block truncate text-meta text-text-subtle">
                              {c.topic ?? (c.kind === 'dm' ? 'Direct message' : 'Conversation')}
                            </span>
                          </span>
                          <span className="text-meta text-text-subtle">
                            {relativeShort(c.lastMessageAt)}
                          </span>
                          <span className="min-w-6 rounded-full bg-accent px-1.5 text-center text-meta font-medium tabular-nums text-accent-fg">
                            {p.unread.get(c.conversationId)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </DashPanel>

            {linked ? (
              <FeedSection onExplore={() => p.onNavigate('feed')} meId={social?.profile?.userId} />
            ) : null}
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <TeamPulse onOpen={() => p.onNavigate('team-status')} />
            {linked ? (
              <GrowthTeaser summary={social} onOpenInsights={() => p.onNavigate('insights')} />
            ) : null}
            <DashPanel
              section="meetings"
              icon={CalendarClock}
              title="Coming up"
              action={{ label: 'Calendar', run: () => p.onOpenModule('meetings') }}
            >
              {meetings.items === null ? (
                <LoadingLines />
              ) : upcoming.length === 0 ? (
                <EmptyLine text="No meetings in the next 7 days." />
              ) : (
                <ul className="flex flex-col gap-1" data-testid="home-meetings">
                  {upcoming.slice(0, 4).map((m) => {
                    const start = new Date(m.startsAt);
                    const live = start.getTime() - Date.now() < 10 * 60_000;
                    return (
                      <li key={m.meetingId}>
                        <button
                          onClick={() =>
                            p.onOpenMeeting({ meetingId: m.meetingId, startsAt: m.startsAt })
                          }
                          className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-raised"
                        >
                          <span
                            className="flex w-11 shrink-0 flex-col items-center rounded-xl py-1 text-white shadow-sm"
                            style={{ background: sectionGradient('meetings') }}
                          >
                            <span className="text-[10px] font-medium uppercase opacity-90">
                              {start.toDateString() === now.toDateString()
                                ? 'Today'
                                : fmt.weekday(start)}
                            </span>
                            <span className="font-display text-label leading-tight">
                              {start.getDate()}
                            </span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-label text-text">{m.title}</span>
                            <span className="block truncate text-meta text-text-subtle">
                              {formatTime(m.startsAt)} to {formatTime(m.endsAt)} ·{' '}
                              {m.attendees.length} people
                            </span>
                          </span>
                          {live ? (
                            <Badge tone="success" className="gap-1">
                              <span className="relative flex size-2">
                                <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-70 motion-reduce:hidden" />
                                <span className="relative inline-flex size-2 rounded-full bg-success" />
                              </span>
                              Starting
                            </Badge>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </DashPanel>

            <DashPanel
              section="tasks"
              icon={CheckSquare}
              title="My tasks"
              count={myTasks?.length}
              action={{ label: 'All tasks', run: () => p.onOpenModule('tasks') }}
            >
              {myTasks === null ? (
                <LoadingLines />
              ) : myTasks.length === 0 ? (
                <EmptyLine text="No open tasks assigned to you." icon={CircleCheck} />
              ) : (
                <ul className="flex flex-col" data-testid="home-tasks">
                  {myTasks.slice(0, 5).map((t) => {
                    const due = dueLabel(t.dueAt);
                    return (
                      <li
                        key={t.taskId}
                        className="group flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-surface-raised"
                      >
                        <button
                          onClick={() => void markDone(t)}
                          aria-label={`Mark “${t.title}” done`}
                          className="flex size-5 shrink-0 items-center justify-center rounded-md border border-border-strong text-transparent transition-colors hover:border-success hover:text-success"
                        >
                          <Check className="size-3.5" />
                        </button>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-label text-text">{t.title}</span>
                          <span className="block truncate text-meta text-text-subtle">
                            {t.conversationId ? where(t.conversationId) : 'No conversation'}
                          </span>
                        </span>
                        {due ? (
                          <span
                            className={cn(
                              'text-meta',
                              due.overdue ? 'text-danger' : 'text-text-subtle',
                            )}
                          >
                            {due.text}
                          </span>
                        ) : null}
                        {t.priority === 'high' || t.priority === 'urgent' ? (
                          <Badge tone={t.priority === 'urgent' ? 'danger' : 'warning'}>
                            {t.priority === 'urgent' ? 'Urgent' : 'High'}
                          </Badge>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </DashPanel>

            <DashPanel
              section="approvals"
              icon={ShieldCheck}
              title="Waiting on you"
              count={waiting?.length}
            >
              {waiting === null ? (
                <LoadingLines />
              ) : waiting.length === 0 ? (
                <EmptyLine text="No approvals waiting on your decision." icon={Sparkles} />
              ) : (
                <ul className="flex flex-col gap-2" data-testid="home-approvals">
                  {waiting.slice(0, 4).map((a) => (
                    <li
                      key={a.approvalId}
                      className="rounded-xl border border-border bg-surface-sunken/60 p-3"
                    >
                      <p className="truncate text-label text-text">{a.title}</p>
                      <p className="truncate text-meta text-text-subtle">
                        From {nameOf(a.requesterId, p.directory)}
                        {a.amount
                          ? ` · ${new Intl.NumberFormat(undefined, { style: 'currency', currency: a.amount.currency }).format(a.amount.amountMinor / 100)}`
                          : ''}
                        {a.conversationId ? ` · ${where(a.conversationId)}` : ''}
                      </p>
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" onClick={() => void decide(a, 'approve')}>
                          <Check /> Approve
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void decide(a, 'reject')}>
                          <X /> Reject
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </DashPanel>
            <QuickNav
              onGo={p.onNavigate}
              counts={{ messages: unreadTotal, notifications: mentions.length }}
              hide={linked ? [] : ['connections', 'followers', 'following', 'feed']}
            />
          </div>
        </div>
      </Stagger>
    </main>
  );
}

function avatarOf(id: string | undefined, dir: Map<string, DirectoryEntry>) {
  return id
    ? ((dir.get(id) as { avatarUrl?: string | null } | undefined)?.avatarUrl ?? undefined)
    : undefined;
}
