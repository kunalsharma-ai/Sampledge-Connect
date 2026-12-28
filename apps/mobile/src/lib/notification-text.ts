import { OWN_MEETING_VERB, type Notification, type NotificationKind } from '@sampledge/contracts';

/** What a notification says after the name, for Alert and the in-app pop-ups. */
const VERB: Record<NotificationKind, string> = {
  mention: 'mentioned you',
  reply: 'replied to you',
  task: 'gave you a task',
  approval: 'needs your approval',
  // Work sections (docs/notifications.md): the server says what happened (`headline`).
  work_shared: 'gave you something',
  work_update: 'has news for you',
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
  // Vault and storage (docs/vault.md)
  storage_alert: '· your storage is filling up',
  vault_backup: '· time to back up your Vault',
  vault_expiry: '· a document is ending',
  social_published: '· your post is live everywhere',
  social_failed: '· some of your posts didn’t publish',
  social_action: '· finish your post in the app',
  // Streaks and rewards (docs/streaks.md)
  streak_friend: 'reached a milestone',
  streak_digest: '· streak news from your network',
  streak_near: '· your next milestone is one day away',
  streak_duel: '· a streak challenge',
  reward_reaction: 'cheered your achievement',
  reward_comment: 'commented on your achievement',
  reward_top10: '· you are in this week’s top 10',
  reward_new_challenge: '· a new challenge started',
  streak_reminder: '· your streak is waiting for you',
  streak_at_risk: '· a friend streak ends tonight',
  streak_milestone: '· you reached a streak milestone',
  streak_recovered: '· your streak is restored',
  reward_unlocked: '· you unlocked a new badge',
  streak_broken: '· a streak has ended',
  streak_frozen: '· a freeze saved your streak',
  reward_challenge: '· you finished a challenge',
  reward_climb: '· you climbed the leaderboard',
  level_up: '· you reached a new level',
  reward_redeemed: '· you redeemed a reward',
  reward_expiring: '· last day to restore a streak',
  business_alert: '· from a Business workflow',
  security_sign_in: 'signed in on a new device',
  // Never what was hidden (docs/safety.md → Your Safety Matters).
  safety_notice: '· something was hidden for your safety',
  account_status: '· notice from SampConnect',
  plan_expiry: '· your plan',
  // My Journey (docs/my-journey.md): the preview says what it is about.
  journey_habit: '· a habit of yours',
  journey_goal: '· a date in My Journey',
  journey_review: '· time to look back',
  journey_streak: '· keep your streak',
  journey_reward: '· something you achieved',
  journey_social: 'in My Journey',
  // My Calendar (docs/my-calendy.md): the preview says what and when.
  calendar_event: 'announced an event',
  calendar_invite: 'invited you to an event',
  calendar_reminder: '· reminder from My Calendar',
  calendar_update: 'changed an event',
  special_day: '· a special day is near',
  // Your Voice (docs/your-voice.md)
  voice_reply: 'answered you in Your Voice',
  voice_status: 'has news about your submission',
  voice_new: 'wrote to your team in Your Voice',
  voice_idea: 'has news about an idea',
  // Teams & Channels (docs/community-hub.md)
  hub_post: 'posted in a channel',
  hub_notice: 'posted an important notice',
  hub_mention: 'mentioned you in a channel',
  hub_comment: 'commented on your post',
  hub_reply: 'replied to your comment',
  hub_reaction: 'reacted to your post',
  hub_repost: 'shared your post',
  hub_follow: 'started following your channel',
  hub_recommend: 'suggested a channel',
  hub_report: 'wrote something that was reported',
  hub_removed: 'removed your post',
  // Calls, meetings and groups
  call_missed: 'called you',
  meeting_invite: 'invited you to a meeting',
  meeting_updated: 'changed a meeting',
  meeting_cancelled: 'cancelled a meeting',
  meeting_reminder: '· your meeting starts soon',
  meeting_response: 'answered your invitation',
  group_added: 'added you to a group',
  // VibeLive (docs/vibelive.md)
  live_started: 'is live now',
  live_invite: 'invited you to a live broadcast',
  live_guest_invite: 'invited you on screen in their broadcast',
  live_guest_request: 'asks to join your broadcast',
  live_moderator: 'made you a moderator on VibeLive',
  live_mention: 'mentioned you in their broadcast',
  live_event: 'planned a broadcast',
  live_reminder: '· the broadcast starts soon',
  live_replay: 'shared the replay of a broadcast',
};

export function notificationVerb(kind: NotificationKind, self = false): string {
  return (self ? OWN_MEETING_VERB[kind] : undefined) ?? VERB[kind] ?? 'notified you';
}

/** The words for one notification: the server's own when it sent some (Work sections). */
export function notificationSays(
  n: Pick<Notification, 'kind'> & Partial<Pick<Notification, 'headline'>>,
  self = false,
): string {
  return n.headline || notificationVerb(n.kind, self);
}
