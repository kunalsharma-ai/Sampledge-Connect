'use client';
import * as React from 'react';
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
  Infinity as InfinityIcon,
  LibraryBig,
  ShieldAlert,
  Archive,
  CalendarClock,
  CalendarPlus,
  CalendarX,
  HardDrive,
  PhoneMissed,
  Users,
  Radio,
  Gift,
  ClipboardList,
  ShieldCheck,
} from 'lucide-react';
import {
  OWN_MEETING_VERB,
  WORK_CARD_LOOK,
  workKindOf,
  type Notification,
} from '@sampledge/contracts';
import type { DirectoryEntry } from '@/lib/engine';
import { toApiUrl } from '@/lib/config';
import { avatarOf, nameOf } from './helpers';
import { WORK_KIND_ICON } from './work-ui';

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
  if (n.inboxConversationId) return Headset;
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
