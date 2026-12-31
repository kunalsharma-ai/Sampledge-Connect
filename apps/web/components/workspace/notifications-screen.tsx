'use client';
import * as React from 'react';
import { apiRequest } from '@/lib/api';
import { useAccountView, useAuth } from '@/lib/auth';
import { usePanelNews } from '@/lib/panel-news';
import { PanelNewsRows } from '../connect/panel-news';
import { otherSpaceOf, useAccountEntry } from '@/lib/accounts';
import { AnimatePresence, motion } from 'motion/react';
import {
  Headset,
  Timer,
  AlarmClock,
  Flame,
  AtSign,
  BriefcaseBusiness,
  Megaphone,
  Award,
  Bell,
  CakeSlice,
  CalendarCheck,
  CalendarHeart,
  CheckCheck,
  CheckSquare,
  CircleAlert,
  CircleDashed,
  CornerUpLeft,
  Hash,
  Heart,
  HeartHandshake,
  Medal,
  MessageCircle,
  MessageSquare,
  Newspaper,
  PartyPopper,
  Quote,
  Repeat2,
  Stamp,
  UserCheck,
  UserMinus,
  UserPlus,
  UserRoundPlus,
  Gamepad2,
  Sprout,
  Trophy,
  Zap,
  Send as SendIcon,
  Square,
  Trash2,
  ListChecks,
  Infinity as InfinityIcon,
  LibraryBig,
  ShieldAlert,
  Archive,
  ArchiveRestore,
  CalendarClock,
  CalendarPlus,
  CalendarX,
  ChevronDown,
  HardDrive,
  Mail,
  MailOpen,
  PhoneMissed,
  Users,
  Radio,
  Gift,
  ClipboardList,
  ShieldCheck,
} from 'lucide-react';
import { DeleteConfirm, useSelection } from './delete-confirm';
import {
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_TOPICS,
  OWN_MEETING_VERB,
  WORK_CARD_LOOK,
  groupNotifications,
  isActiveNotification,
  notificationLifecycle,
  notificationTopicOf,
  workKindOf,
  type NotificationTopic,
  type Conversation,
  type Notification,
  uuidv7,
} from '@sampledge/contracts';
import { Check as DoneIcon, X as DismissIcon } from 'lucide-react';
import { Avatar, Button, StateView, cn, useToast } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { useT } from '@sampledge/i18n/react';
import { useNotificationView, type NotificationsApi } from '@/lib/notifications';
import { toApiUrl } from '@/lib/config';
import { LIVE_JOIN_KINDS } from '../notifications/live-alert';
import { avatarOf, conversationTitle, formatDay, nameOf, relativeShort } from './helpers';
import { answeredToast } from '@/lib/request-answer';
import { useProfileViewer } from '../profile/profile-viewer';
import { WORK_KIND_ICON } from './work-ui';
import { FeatureHelp } from '../feature-help';
import { SectionIcon } from '../section/section-identity';

/**
 * active: what still needs you (unread updates, and anything asking you to act that you have
 * not done yet). unread: not opened. read: opened. all: everything but the archive, done items
 * marked "Done". archived: put away by you.
 */
type Filter = 'active' | 'all' | 'unread' | 'read' | 'archived';
const FILTERS: Filter[] = ['active', 'all', 'unread', 'read', 'archived'];

export const NOTIFICATION_KIND: Record<
  Notification['kind'],
  { icon: typeof AtSign; verb: string }
> = {
  mention: { icon: AtSign, verb: 'mentioned you in' },
  reply: { icon: CornerUpLeft, verb: 'replied to you in' },
  task: { icon: CheckSquare, verb: 'gave you a task in' },
  approval: { icon: Stamp, verb: 'needs your approval in' },
  // Work sections (docs/notifications.md): the server says what happened (`headline`).
  work_shared: { icon: Gift, verb: 'gave you something' },
  work_update: { icon: ClipboardList, verb: 'has news for you' },
  alert: { icon: Bell, verb: 'posted an update in' },
  reminder: { icon: AlarmClock, verb: 'set a reminder in' },
  // SampConnect Network (issue #143). These three have no conversation.
  request: { icon: UserRoundPlus, verb: 'wants to connect with you' },
  connected: { icon: UserCheck, verb: 'accepted your connection request' },
  request_cancelled: { icon: UserMinus, verb: 'withdrew their connection request' },
  connection_removed: { icon: UserMinus, verb: 'removed you as a connection' },
  follow: { icon: UserPlus, verb: 'started following you' },
  follow_request: { icon: UserRoundPlus, verb: 'asked to follow you' },
  follow_accepted: { icon: UserCheck, verb: 'accepted your follow request' },
  // Jobs (docs/jobs.md).
  job_match: { icon: BriefcaseBusiness, verb: 'posted a job that fits you' },
  job_application: { icon: BriefcaseBusiness, verb: 'is interested in your job' },
  job_answer: { icon: BriefcaseBusiness, verb: 'answered your application' },
  job_share: { icon: BriefcaseBusiness, verb: 'shared a job with you' },
  job_sent: { icon: BriefcaseBusiness, verb: 'received your application' },
  job_interview: { icon: BriefcaseBusiness, verb: 'wrote about an interview' },
  job_comment: { icon: BriefcaseBusiness, verb: 'wrote about a job' },
  // Community Posts (docs/community-posts.md).
  cpost_new: { icon: Megaphone, verb: 'has a new post' },
  support_message: { icon: Headset, verb: 'sent you a message' },
  cpost_share: { icon: Megaphone, verb: 'shared a post with you' },
  // Rewards & Benefits (docs/rewards-benefits.md): the preview says it all.
  benefit_order: { icon: Gift, verb: '· news about your reward' },
  benefit_news: { icon: Gift, verb: '· something new for you' },
  // People discovery (docs/discovery.md).
  invite_joined: { icon: PartyPopper, verb: 'joined through your invite' },
  prospect_reminder: { icon: AlarmClock, verb: 'is on your To invite list' },
  message: { icon: MessageSquare, verb: 'sent you a message in' },
  // Status updates: these open the status viewer.
  status: { icon: CircleDashed, verb: 'posted a new status' },
  status_like: { icon: Heart, verb: 'reacted to your status' },
  status_comment: { icon: MessageCircle, verb: 'commented on a status' },
  // Status duration reminders to the author (actor reads "Your status").
  status_expiring: { icon: Timer, verb: 'ends in 30 minutes' },
  status_expired: { icon: Timer, verb: 'has ended' },
  status_duration: { icon: Timer, verb: 'was shortened by a moderator' },
  status_removed: { icon: ShieldAlert, verb: 'was taken down' },
  // Celebrations (docs/celebrations.md): no conversation; open the birthday page.
  birthday_today: { icon: CakeSlice, verb: 'has a birthday today 🎉' },
  birthday_tomorrow: { icon: CakeSlice, verb: 'has a birthday coming up tomorrow' },
  birthday_wish: { icon: PartyPopper, verb: 'sent you birthday wishes' },
  achievement: { icon: Medal, verb: 'unlocked an achievement' },
  // Posts (docs/posts.md): no conversation; they open the post.
  post_new: { icon: Newspaper, verb: 'shared a new post' },
  post_reaction: { icon: Heart, verb: 'reacted to your post' },
  post_comment: { icon: MessageCircle, verb: 'commented on your post' },
  comment_reply: { icon: CornerUpLeft, verb: 'replied to your comment' },
  comment_reaction: { icon: Heart, verb: 'liked your comment' },
  post_repost: { icon: Repeat2, verb: 'reposted your post' },
  post_quote: { icon: Quote, verb: 'quoted your post' },
  post_mention: { icon: AtSign, verb: 'mentioned you in a post' },
  post_published: { icon: CalendarCheck, verb: 'Your scheduled post is live' },
  post_failed: { icon: CircleAlert, verb: 'Your scheduled post couldn’t be posted' },
  // Community Hub (docs/community-hub.md): the server names the channel in `headline`.
  hub_post: { icon: Newspaper, verb: 'posted in a channel' },
  hub_notice: { icon: CircleAlert, verb: 'posted an announcement' },
  hub_published: { icon: Newspaper, verb: 'published your scheduled post' },
  hub_failed: { icon: CircleAlert, verb: 'couldn’t publish your scheduled post' },
  hub_remind: { icon: CircleAlert, verb: 'reminds you to read an announcement' },
  hub_social_review: { icon: Newspaper, verb: 'wrote a company post for you to approve' },
  hub_social_update: { icon: Newspaper, verb: 'has news about your company post' },
  hub_mention: { icon: AtSign, verb: 'mentioned you in a channel' },
  hub_comment: { icon: MessageCircle, verb: 'commented on your post' },
  hub_reply: { icon: CornerUpLeft, verb: 'replied to your comment' },
  hub_reaction: { icon: Heart, verb: 'reacted to your post' },
  hub_repost: { icon: Repeat2, verb: 'shared your post' },
  hub_follow: { icon: UserPlus, verb: 'started following your channel' },
  hub_recommend: { icon: Hash, verb: 'suggested a channel' },
  hub_badge: { icon: Award, verb: 'gave you a badge' },
  hub_campaign: { icon: Newspaper, verb: 'started a campaign' },
  hub_idea: { icon: MessageCircle, verb: 'answered your idea' },
  hub_report: { icon: CircleAlert, verb: 'wrote something that was reported' },
  hub_removed: { icon: CircleAlert, verb: 'removed your post' },
  // Games hub (docs/games-hub.md): no conversation; they open the game room.
  game_invite: { icon: Gamepad2, verb: 'invited you to a game' },
  game_joined: { icon: Gamepad2, verb: 'joined your game' },
  game_declined: { icon: Gamepad2, verb: 'can’t play right now' },
  game_start: { icon: Gamepad2, verb: 'started the game' },
  game_turn: { icon: Gamepad2, verb: 'made a move. It’s your turn' },
  game_result: { icon: Trophy, verb: 'finished a game with you' },
  game_waiting: { icon: Gamepad2, verb: 'has players waiting for an opponent' },
  game_daily: { icon: Gamepad2, verb: 'has new daily challenges for you' },
  game_achievement: { icon: Trophy, verb: 'gave you a new badge' },
  game_points: { icon: Trophy, verb: 'added your SampCoins' },
  game_rank: { icon: Trophy, verb: 'moved you up the leaderboard' },
  game_overtaken: { icon: Gamepad2, verb: 'passed you on the leaderboard' },
  streak_reminder: { icon: Flame, verb: '· your streak is waiting for you' },
  streak_at_risk: { icon: Flame, verb: '· a friend streak ends tonight' },
  streak_milestone: { icon: Flame, verb: '· you reached a streak milestone' },
  streak_broken: { icon: Flame, verb: '· a streak has ended' },
  streak_frozen: { icon: Flame, verb: '· a freeze saved your streak' },
  reward_challenge: { icon: Trophy, verb: '· you completed a challenge' },
  reward_climb: { icon: Trophy, verb: '· you are climbing the leaderboard' },
  streak_friend: { icon: Flame, verb: 'reached a milestone' },
  streak_digest: { icon: Flame, verb: '· streak news from your network' },
  streak_near: { icon: Flame, verb: '· your next milestone is one day away' },
  streak_duel: { icon: Flame, verb: '· a streak challenge' },
  reward_reaction: { icon: Trophy, verb: 'cheered your achievement' },
  reward_comment: { icon: Trophy, verb: 'commented on your achievement' },
  reward_top10: { icon: Trophy, verb: '· you are in this week’s top 10' },
  reward_new_challenge: { icon: Trophy, verb: '· a new challenge started' },
  streak_recovered: { icon: Flame, verb: '· your streak is restored' },
  reward_unlocked: { icon: Trophy, verb: '· you unlocked a new badge' },
  level_up: { icon: Trophy, verb: '· you reached a new level' },
  reward_redeemed: { icon: Trophy, verb: '· you unlocked something with your SampCoins' },
  reward_expiring: { icon: Flame, verb: '· last day to restore a streak' },
  business_alert: { icon: Zap, verb: '· from a Business workflow' },
  social_published: { icon: SendIcon, verb: '· your post is live everywhere' },
  social_failed: { icon: SendIcon, verb: '· some of your posts didn’t publish' },
  social_action: { icon: SendIcon, verb: '· finish your post in the app' },
  social_review: { icon: SendIcon, verb: '· post approval' },
  // My Calendar (docs/my-calendy.md): the words are in the preview.
  calendar_reminder: { icon: CalendarHeart, verb: '· reminder from My Calendar' },
  calendar_event: { icon: CalendarHeart, verb: 'announced an event' },
  calendar_invite: { icon: CalendarHeart, verb: 'invited you to an event' },
  calendar_update: { icon: CalendarHeart, verb: 'has news about an event' },
  special_day: { icon: CalendarHeart, verb: '· a special day' },
  // My Journey (docs/my-journey.md): the words are in the preview.
  journey_habit: { icon: Sprout, verb: '· a habit of yours' },
  journey_goal: { icon: Sprout, verb: '· a date in My Journey' },
  journey_review: { icon: Sprout, verb: '· time to look back' },
  journey_streak: { icon: Flame, verb: '· keep your streak' },
  journey_reward: { icon: Trophy, verb: '· something you achieved' },
  journey_social: { icon: Sprout, verb: 'in My Journey' },
  loop_update: { icon: InfinityIcon, verb: 'updated a Loop component in' },
  loop_assigned: { icon: InfinityIcon, verb: 'assigned you a task in' },
  loop_due: { icon: InfinityIcon, verb: '· something of yours is due in' },
  loop_closed: { icon: InfinityIcon, verb: '· voting closed in' },
  // VibeLive (docs/vibelive.md): they open the broadcast.
  live_started: { icon: Radio, verb: 'is live' },
  live_invite: { icon: Radio, verb: 'invited you to watch live' },
  live_guest_invite: { icon: Radio, verb: 'invited you on screen in their broadcast' },
  live_guest_request: { icon: Radio, verb: 'asks to join your broadcast' },
  live_watch_request: { icon: Radio, verb: 'asks to watch your broadcast' },
  live_watch_accepted: { icon: Radio, verb: 'lets you watch their broadcast' },
  live_moderator: { icon: Radio, verb: 'made you a moderator on Vibe Live' },
  live_mention: { icon: Radio, verb: 'mentioned you in their broadcast' },
  live_event: { icon: Radio, verb: 'planned a broadcast' },
  live_reminder: { icon: Radio, verb: '· the broadcast starts soon' },
  live_replay: { icon: Radio, verb: 'shared the replay of a broadcast' },
  // Your Voice (docs/your-voice.md): no conversation; they open the submission or idea.
  voice_reply: { icon: HeartHandshake, verb: 'answered you in Your Voice' },
  voice_status: { icon: HeartHandshake, verb: 'has news about your submission' },
  voice_new: { icon: HeartHandshake, verb: 'wrote to your team in Your Voice' },
  voice_idea: { icon: HeartHandshake, verb: 'has news about an idea' },
  knowledge_shared: { icon: LibraryBig, verb: 'shared with you' },
  knowledge_comment: { icon: LibraryBig, verb: 'commented on' },
  // Sign-in protection (docs/sign-in.md): opens Settings › Sign-in and security.
  security_sign_in: { icon: ShieldAlert, verb: 'signed in on a new device' },
  // Your Safety Matters (docs/safety.md): opens My Safety & Privacy.
  safety_notice: { icon: ShieldAlert, verb: '· Your Safety Matters' },
  account_status: { icon: ShieldAlert, verb: '· notice from SampConnect' },
  // Held files and links (docs/security.md)
  security_result: { icon: ShieldCheck, verb: '· security check' },
  security_incident: { icon: ShieldAlert, verb: '· security check' },
  // Plan expiry (docs/plan-expiry.md): the preview says which stage.
  plan_expiry: { icon: CalendarClock, verb: '· your plan' },
  // Vault (docs/vault.md)
  storage_alert: { icon: HardDrive, verb: '· your storage is filling up' },
  vault_backup: { icon: Archive, verb: '· time to back up your Vault' },
  vault_expiry: { icon: CalendarClock, verb: '· a document is ending' },
  // Calls, meetings and groups: they open Calls, the meeting and the chat.
  call_missed: { icon: PhoneMissed, verb: 'called you' },
  meeting_invite: { icon: CalendarPlus, verb: 'invited you to a meeting' },
  meeting_updated: { icon: CalendarClock, verb: 'changed a meeting' },
  meeting_cancelled: { icon: CalendarX, verb: 'cancelled a meeting' },
  meeting_reminder: { icon: AlarmClock, verb: '· your meeting starts soon' },
  meeting_response: { icon: CalendarCheck, verb: 'answered your invitation' },
  group_added: { icon: Users, verb: 'added you to' },
};

/** The words after the name; your own birthday, milestones and meetings read "You …". */
export function verbOf(
  n: Pick<Notification, 'kind'> & Partial<Pick<Notification, 'conversationId' | 'headline'>>,
  self: boolean,
): string {
  if (n.headline) return n.headline;
  if (self && n.kind === 'birthday_today') return 'have a birthday today 🎂';
  if (self && OWN_MEETING_VERB[n.kind]) return OWN_MEETING_VERB[n.kind]!;
  const { verb } = NOTIFICATION_KIND[n.kind] ?? NOTIFICATION_KIND.alert;
  // "gave you a task in <chat>": without a chat there is no "in".
  return n.conversationId ? verb : verb.replace(/ in$/, '');
}

/** Tasks, requests, projects, notes…: their section's icon and colours (contracts work.ts). */
export function iconOf(n: Notification): typeof AtSign {
  const work = workKindOf(n);
  // Comments, mentions and reminders keep their own icon.
  return work && /^(task|approval|work_|knowledge_shared)/.test(n.kind)
    ? WORK_KIND_ICON[work]
    : (NOTIFICATION_KIND[n.kind] ?? NOTIFICATION_KIND.alert).icon;
}
export function workBadge(n: Notification): React.CSSProperties | undefined {
  const work = workKindOf(n);
  if (!work) return undefined;
  const { from, to } = WORK_CARD_LOOK[work];
  return { background: `linear-gradient(135deg, ${from}, ${to})`, color: '#fff' };
}

/** Who did it: the directory, else the name the server sent with a network event. */
export function actorOf(n: Notification, directory: Map<string, DirectoryEntry>) {
  const d = directory.get(n.actorId);
  return {
    userId: n.actorId,
    name: d?.displayName ?? n.actorName ?? nameOf(n.actorId, directory),
    avatar:
      avatarOf(n.actorId, directory) ?? (n.actorAvatarUrl ? toApiUrl(n.actorAvatarUrl) : null),
  };
}

/** Alert: everything that needs you or happened to you, newest first, similar ones folded. */
export function NotificationsScreen({
  api,
  conversations,
  me,
  directory,
  onOpen,
  onOpenOther,
}: {
  api: NotificationsApi;
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpen: (n: Notification) => void;
  /** A notification of your other account (one list for both, docs/unified-app.md). */
  onOpenOther?: (n: Notification) => void;
}) {
  const t = useT();
  const account = useAccountView();
  const other = useAccountEntry(account.dual ? otherSpaceOf(account.space) : null);
  const networkEntry = useAccountEntry(account.dual ? 'network' : null);
  const otherIds = React.useMemo(
    () => new Set((other?.notifications ?? []).map((n) => n.notificationId)),
    [other?.notifications],
  );
  const isOther = (n: Notification) => otherIds.has(n.notificationId);
  const isExternal = (n: Notification) =>
    account.dual &&
    (isOther(n) ? other?.space : account.space) === 'network' &&
    !networkEntry?.colleagues.has(n.actorId);
  const [filter, setFilter] = React.useState<Filter>('all');
  const [topic, setTopic] = React.useState<NotificationTopic | null>(null);
  const [opened, setOpened] = React.useState<ReadonlySet<string>>(new Set());
  const label: Record<Filter, string> = {
    active: t('Needs you'),
    all: t('All'),
    unread: t('Unread'),
    read: t('Read'),
    archived: t('Archived'),
  };
  // The full list is already here and live; every other view is asked from the server, which
  // knows older ones too. Offline, the saved list is filtered instead.
  const view = useNotificationView(
    filter === 'active' || (filter === 'all' && !topic) ? null : { view: filter, topic },
    api.items,
  );
  // Delete controls (docs/delete-controls.md): one, selected, or all of this account's.
  const sel = useSelection<string>();
  const [confirm, setConfirm] = React.useState<string[] | 'all' | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const ownCount = api.items?.length ?? 0;
  const doDelete = async () => {
    if (!confirm) return;
    setDeleting(true);
    try {
      await api.remove(confirm);
      sel.stop();
      void view.reload();
    } finally {
      setDeleting(false);
      setConfirm(null);
    }
  };
  const byId = React.useMemo(
    () =>
      new Map(
        [...conversations, ...(other?.conversations ?? [])].map((c) => [c.conversationId, c]),
      ),
    [conversations, other?.conversations],
  );
  // New surveys and profiles of the dashboard around this frame: on top, and only there (nothing is kept).
  const panelNews = usePanelNews(me);
  const panelRows =
    !topic &&
    (filter === 'all' || filter === 'unread') &&
    panelNews.items.some((i) => filter === 'all' || i.isNew);
  const unread = api.unreadCount + panelNews.unread;
  const now = Date.now();
  const live = new Map((api.items ?? []).map((n) => [n.notificationId, n]));
  const fits = (n: Notification) =>
    (!topic || notificationTopicOf(n.kind) === topic) &&
    (filter === 'archived'
      ? !!n.archivedAt
      : !n.archivedAt &&
        (filter === 'all'
          ? true
          : filter === 'unread'
            ? !n.readAt
            : filter === 'read'
              ? !!n.readAt
              : isActiveNotification(n, now)));
  const items = [
    // What just changed here (read, unread) wins over the page the server sent.
    ...(view.items ? view.items.map((n) => live.get(n.notificationId) ?? n) : (api.items ?? [])),
    ...(other?.notifications ?? []),
  ]
    .filter(fits)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const days: { day: string; rows: { top: Notification; rest: Notification[] }[] }[] = [];
  for (const g of groupNotifications(items, (n) => n, formatDay)) {
    const day = formatDay(g.top.createdAt);
    const last = days.at(-1);
    if (last?.day === day) last.rows.push(g);
    else days.push({ day, rows: [g] });
  }
  const act = async (run: Promise<unknown>) => {
    await run;
    sel.stop();
    void view.reload();
  };

  const where = (id: string | null) => {
    if (!id) return '';
    const c = byId.get(id);
    if (!c) return 'a conversation';
    const title = conversationTitle(c, me, directory);
    return c.kind === 'dm' ? 'a direct message' : c.kind === 'group' ? title : `#${title}`;
  };

  // Answer a connection request right here (docs/network.md → Asking to connect).
  const { getAccessToken } = useAuth();
  const { openProfile } = useProfileViewer();
  const { toast } = useToast();
  const [answering, setAnswering] = React.useState<string | null>(null);
  const answer = async (n: Notification, accept: boolean) => {
    if (answering) return;
    setAnswering(n.notificationId);
    try {
      const path = `/v1/network/requests/${n.messageId}/respond`;
      const body = { clientActionId: uuidv7(), accept, circle: 'friends' };
      const r = (
        isOther(n) && other
          ? await other.call('POST', path, body)
          : await apiRequest('POST', path, { token: await getAccessToken(), body })
      ) as { status?: string } | null;
      toast(answeredToast(r, accept, n.actorName ?? 'They'));
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    } finally {
      setAnswering(null);
      void view.reload();
    }
  };

  const toggleOpen = (id: string) =>
    setOpened((o) => {
      const next = new Set(o);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** One row. With `rest`, the newest of several similar ones, which unfold under it. */
  const row = (n: Notification, rest: Notification[] = [], unfolded = false) => {
    const others = isOther(n);
    const who = actorOf(n, others ? other!.directory : directory);
    const self = n.actorId === (others ? other!.me : me);
    const actor = self ? t('You') : who.name;
    const people = new Set([n, ...rest].map((x) => x.actorId)).size - 1;
    const Icon = iconOf(n);
    const all = [n, ...rest].map((x) => x.notificationId);
    const picked = sel.on && sel.has(n.notificationId);
    const tool =
      'grid size-7 place-items-center rounded-full border border-border bg-surface text-text-muted shadow-sm hover:text-text';
    return (
      <motion.li
        key={n.notificationId}
        layout
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, x: 40, height: 0, transition: { duration: 0.22 } }}
        className="group/notif relative"
        data-testid="notif-row"
        data-kind={n.kind}
      >
        <button
          onClick={() => {
            if (sel.on) {
              if (others) return;
              // A folded row stands for all of its notifications.
              return all.forEach((id) => sel.has(id) === picked && sel.toggle(id));
            }
            if (others) return onOpenOther?.(n);
            const unread = rest.filter((x) => !x.readAt).map((x) => x.notificationId);
            if (unread.length) void api.markRead({ notificationIds: unread });
            onOpen(n);
          }}
          aria-pressed={sel.on ? picked : undefined}
          className={cn(
            'group relative flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left transition-colors',
            n.readAt ? 'hover:bg-surface-raised' : 'bg-accent-soft hover:bg-surface-raised',
            picked && 'ring-2 ring-accent',
          )}
        >
          {sel.on ? (
            <span className="mt-2 shrink-0 text-accent" aria-hidden>
              {others ? (
                <Square className="size-4 opacity-30" />
              ) : picked ? (
                <CheckSquare className="size-4" />
              ) : (
                <Square className="size-4 text-text-muted" />
              )}
            </span>
          ) : null}
          <span className="relative shrink-0">
            <Avatar name={actor} src={who.avatar} size="md" userId={n.actorId} />
            <span
              className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full border-2 border-bg bg-accent text-accent-fg"
              style={workBadge(n)}
            >
              <Icon className="size-3" />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-label font-normal text-text-muted">
              {account.dual && isExternal(n) ? (
                <span className="me-1.5 rounded-full bg-[color-mix(in_oklab,#F59E0B_22%,transparent)] px-1.5 align-middle text-[10px] font-semibold text-text">
                  External
                </span>
              ) : null}
              <span className="font-semibold text-text">{actor}</span>
              {people > 0 ? (
                <> {people === 1 ? t('and 1 other') : t('and {count} others', { count: people })}</>
              ) : null}{' '}
              {verbOf(n, self)}
              {n.conversationId && !n.headline ? (
                <>
                  {' '}
                  <span className="font-semibold text-text">{where(n.conversationId)}</span>
                </>
              ) : null}
            </span>
            {n.preview ? (
              <span className="mt-0.5 line-clamp-2 block text-label font-normal text-text">
                {n.preview}
              </span>
            ) : null}
          </span>
          <span className="flex shrink-0 flex-col items-end gap-2">
            <span className="text-meta text-text-subtle">{relativeShort(n.createdAt)}</span>
            {n.doneAt ? (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-success/12 px-1.5 text-meta text-success">
                <DoneIcon className="size-3" /> {n.doneLabel ?? 'Done'}
              </span>
            ) : LIVE_JOIN_KINDS.has(n.kind) ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-[#D81B4A] px-3 py-1 text-meta font-semibold text-white"
                data-testid="notif-live-join"
              >
                <span className="sc-live-pulse size-1.5 rounded-full bg-white" aria-hidden /> Join
              </span>
            ) : !n.readAt ? (
              <span aria-label="Unread" className="size-2 rounded-full bg-accent" />
            ) : null}
          </span>
        </button>
        {n.kind === 'request' && !n.doneAt && !sel.on ? (
          <div className="mb-2 ms-[58px] flex flex-wrap gap-2" data-testid="notif-request-actions">
            <Button
              size="sm"
              disabled={answering === n.notificationId}
              onClick={() => void answer(n, true)}
            >
              {t('Accept')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={answering === n.notificationId}
              onClick={() => void answer(n, false)}
            >
              {t('Decline')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => (others ? onOpenOther?.(n) : openProfile(n.actorId))}
            >
              {t('View profile')}
            </Button>
          </div>
        ) : null}
        {rest.length ? (
          <button
            type="button"
            aria-expanded={unfolded}
            onClick={() => toggleOpen(n.notificationId)}
            data-testid="notif-group-toggle"
            className="mb-1 ms-[58px] inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-meta text-accent hover:bg-surface-raised"
          >
            <ChevronDown
              className={cn('size-3.5 transition-transform', unfolded && 'rotate-180')}
            />
            {unfolded ? t('Show less') : t('{count} more like this', { count: rest.length })}
          </button>
        ) : null}
        {!sel.on && !others ? (
          <span className="absolute right-2 top-2 hidden gap-1 group-hover/notif:flex group-focus-within/notif:flex">
            {n.archivedAt ? null : (
              <button
                type="button"
                onClick={() =>
                  void act(n.readAt ? api.markUnread(all) : api.markRead({ notificationIds: all }))
                }
                aria-label={n.readAt ? t('Mark unread') : t('Mark read')}
                title={n.readAt ? t('Mark unread') : t('Mark read')}
                data-testid="notif-toggle-read"
                className={tool}
              >
                {n.readAt ? <Mail className="size-3.5" /> : <MailOpen className="size-3.5" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => void act(api.archive(all, !n.archivedAt))}
              aria-label={n.archivedAt ? t('Move back') : t('Archive')}
              title={n.archivedAt ? t('Move back') : t('Archive')}
              data-testid="notif-archive-one"
              className={tool}
            >
              {n.archivedAt ? (
                <ArchiveRestore className="size-3.5" />
              ) : (
                <Archive className="size-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setConfirm(all)}
              aria-label="Delete notification"
              title="Delete notification"
              data-testid="notif-delete-one"
              className={cn(tool, 'hover:text-danger')}
            >
              <Trash2 className="size-3.5" />
            </button>
            {!n.doneAt && notificationLifecycle(n.kind) === 'action' ? (
              <button
                type="button"
                onClick={() => void act(api.markDone([n.notificationId]))}
                aria-label="Clear: I’ve dealt with this"
                title="Clear: I’ve dealt with this"
                className={tool}
              >
                <DismissIcon className="size-3.5" />
              </button>
            ) : null}
          </span>
        ) : null}
      </motion.li>
    );
  };

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
      <header className="sc-screen-header flex min-h-[60px] shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b py-2 border-border px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <span className="relative flex">
            <span aria-hidden className="sc-pulse-ring" />
            <SectionIcon section="notifications" icon={Bell} size={34} />
          </span>
          <h1 className="font-display text-h3 text-text">{t('Alert')}</h1>
          <FeatureHelp id="notifications" />
        </div>
        {unread > 0 ? (
          <span className="rounded-full bg-accent px-2 text-meta font-semibold text-accent-fg">
            {unread} new
          </span>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={unread === 0 || !api.online}
            onClick={() => {
              void api.markRead({ all: true });
              if (panelNews.unread) panelNews.readAll();
            }}
            aria-label="Mark all read"
            data-shortcut="app.markAllRead"
          >
            <CheckCheck />
            <span className="hidden sm:inline">Mark all read</span>
          </Button>
          <Button
            variant={sel.on ? 'secondary' : 'ghost'}
            size="sm"
            disabled={ownCount === 0}
            onClick={() => (sel.on ? sel.stop() : sel.start())}
            aria-label={sel.on ? 'Done selecting' : 'Select notifications'}
            data-testid="notif-select"
          >
            <ListChecks />
            <span className="hidden sm:inline">{sel.on ? 'Done' : 'Select'}</span>
          </Button>
        </div>
        <div className="scroll-fade-x -mx-1 flex w-full gap-1.5 overflow-x-auto px-1 pb-0.5">
          <div
            role="tablist"
            aria-label={t('Filter')}
            className="flex shrink-0 rounded-md border border-border bg-surface p-0.5"
          >
            {FILTERS.map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                data-testid={`notif-filter-${f}`}
                className={cn(
                  'whitespace-nowrap rounded-sm px-3 py-1 text-meta transition-colors',
                  filter === f ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
                )}
              >
                {label[f]}
              </button>
            ))}
          </div>
          {NOTIFICATION_TOPICS.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={topic === x.id}
              onClick={() => setTopic(topic === x.id ? null : x.id)}
              data-testid={`notif-topic-${x.id}`}
              className={cn(
                'shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-meta transition-colors',
                topic === x.id
                  ? 'border-accent bg-accent-soft text-text'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {t(x.label)}
            </button>
          ))}
        </div>
      </header>
      {sel.on ? (
        <div
          data-testid="notif-bulk-bar"
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2 sm:px-6"
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              sel.setAll(items.filter((n) => !isOther(n)).map((n) => n.notificationId))
            }
          >
            <CheckSquare /> Select all
          </Button>
          <span className="text-meta text-text-muted">{sel.count} selected</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {filter === 'archived' ? null : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={sel.count === 0}
                  onClick={() => void act(api.markRead({ notificationIds: [...sel.ids] }))}
                >
                  <MailOpen /> {t('Mark read')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={sel.count === 0}
                  onClick={() => void act(api.markUnread([...sel.ids]))}
                  data-testid="notif-unread-selected"
                >
                  <Mail /> {t('Mark unread')}
                </Button>
              </>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={sel.count === 0}
              onClick={() => void act(api.archive([...sel.ids], filter !== 'archived'))}
              data-testid="notif-archive-selected"
            >
              {filter === 'archived' ? <ArchiveRestore /> : <Archive />}{' '}
              {filter === 'archived' ? t('Move back') : t('Archive')}
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={sel.count === 0}
              onClick={() => setConfirm([...sel.ids])}
              data-testid="notif-delete-selected"
            >
              <Trash2 /> Delete {sel.count || ''}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirm('all')}
              data-testid="notif-delete-all"
            >
              Delete all
            </Button>
          </div>
        </div>
      ) : null}
      <DeleteConfirm
        open={!!confirm}
        count={confirm === 'all' ? ownCount : (confirm?.length ?? 0)}
        action="permanent"
        singular="notification"
        confirmLabel={confirm === 'all' ? 'Delete all notifications' : undefined}
        title={confirm === 'all' ? 'Permanently delete all your notifications?' : undefined}
        details={[
          confirm === 'all'
            ? 'Every notification of this account is deleted on all of your devices, including older ones not loaded here.'
            : 'They are deleted on all of your devices.',
          'The messages, tasks and posts they point to are not touched.',
        ]}
        busy={deleting}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void doDelete()}
        testId="notif-delete-confirm"
      />

      {!api.online ? (
        <p className="border-b border-border bg-warning/10 px-4 py-2 text-meta text-warning sm:px-6">
          You’re offline. Showing notifications from your last connection.
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {panelRows ? (
          <ul className="mx-auto flex max-w-3xl flex-col gap-0.5 px-2 pt-3 sm:px-4">
            <PanelNewsRows userId={me} onlyNew={filter === 'unread'} className="px-3 py-3" />
          </ul>
        ) : null}
        {api.items === null || (view.waiting && items.length === 0) ? (
          <StateView state={api.online ? 'loading' : 'offline'} />
        ) : items.length === 0 && panelRows ? null : items.length === 0 ? (
          <StateView
            state="empty"
            title={
              filter === 'archived'
                ? t('Nothing archived')
                : filter === 'read' || topic
                  ? t('Nothing here')
                  : filter === 'all'
                    ? t('No notifications yet')
                    : t('You’re all caught up')
            }
            description={
              filter === 'archived'
                ? t('Archive a notification to keep it here, out of the way.')
                : t(
                    'Mentions, replies, missed calls, meetings, tasks, approvals and people who want to connect show up here.',
                  )
            }
          />
        ) : (
          <div className="mx-auto max-w-3xl px-2 py-3 sm:px-4">
            {filter === 'read' || filter === 'archived' ? (
              <p className="px-3 pt-1 text-meta text-text-subtle">
                {filter === 'read'
                  ? t('Read notifications are removed after {days} days. Archive one to keep it.', {
                      days: NOTIFICATION_RETENTION_DAYS,
                    })
                  : t('Archived notifications stay here until you delete them.')}
              </p>
            ) : null}
            {days.map((g) => (
              <section key={g.day} className="mb-3">
                <h2 className="px-3 pb-1 pt-2 text-overline uppercase text-text-subtle">{g.day}</h2>
                <ul className="flex flex-col gap-0.5">
                  <AnimatePresence initial={false}>
                    {g.rows.flatMap(({ top, rest }) => {
                      const open = opened.has(top.notificationId);
                      return [row(top, rest, open), ...(open ? rest.map((n) => row(n)) : [])];
                    })}
                  </AnimatePresence>
                </ul>
              </section>
            ))}
            {(view.items ? view.hasMore : api.hasMore && filter === 'all') ? (
              <div className="flex justify-center py-3">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={api.loadingMore || view.loadingMore}
                  disabled={!api.online}
                  onClick={() => void (view.items ? view.loadMore() : api.loadMore())}
                >
                  Load older
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </main>
  );
}
