import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import { NOTIFICATION_TOPIC_IDS } from './notification-topics.js';

/**
 * In-app notifications (Phase 1b). A per-user inbox of things that need the user's
 * attention. Today: being @mentioned, and replies to your messages. Notifications for
 * conversations the user can no longer read are hidden, never shown.
 */
/**
 * alert: a Sampledge module event for you (milestone due, quota alert...); task: a task was
 * assigned to you; approval: you are asked to decide. All three point at the card message.
 * Clients should treat an unknown kind like 'alert'.
 */
/**
 * SampConnect Network adds (issue #143): request (someone asked to connect), connected (your
 * request was accepted), follow (someone followed you) and message (a new direct message).
 * request/connected/follow have no conversation: `conversationId` is null and `messageId` is
 * the request or follow; open the person (`actorId`) instead.
 *
 * Status updates add: status (someone you can see posted a status), status_like (someone liked
 * or reacted to yours; the preview names the emoji) and status_comment. These have no
 * conversation either; `statusId` says which status to open.
 *
 * reminder: a "Remind me" you set on a message came due (docs/chat-spaces.md).
 */
export const NOTIFICATION_KINDS = [
  'mention',
  'reply',
  'alert',
  'task',
  'approval',
  'request',
  'connected',
  'follow',
  'message',
  // Posts (docs/posts.md): `messageId` is the reaction, comment or repost, `postId` the post.
  'post_new',
  'post_reaction',
  'post_comment',
  'comment_reply',
  'comment_reaction',
  'post_repost',
  'post_quote',
  'post_mention',
  'post_published',
  'post_failed',
  /** Someone asked to follow your private account (`messageId` is the request). */
  'follow_request',
  /** Your request to follow a private account was approved. */
  'follow_accepted',
  'status',
  'status_like',
  'status_comment',
  // Status duration (docs/network.md → Duration and countdown), to the author only, each with
  // its own switch (StatusAlerts). `statusId` and `messageId` are the status (one per status,
  // replaced). status_expiring: ends in 30 minutes; status_expired: it ended;
  // status_duration: a moderator changed how long it lasts.
  'status_expiring',
  'status_expired',
  'status_duration',
  // It went against the rules and was taken down (docs/network.md → Checking a status).
  'status_removed',
  // Celebrations (docs/celebrations.md). No conversation: `actorId` is the birthday person
  // (birthday_today/tomorrow), the person who wished you (birthday_wish) or you (achievement);
  // `messageId` is the reminder, wish or achievement.
  'birthday_today',
  'birthday_tomorrow',
  'birthday_wish',
  'achievement',
  'reminder',
  // People discovery (docs/discovery.md). invite_joined: someone joined or connected through your
  // invite (`actorId` is them). prospect_reminder: time to invite someone on your To invite list
  // (`actorId` is you, `messageId` the list entry).
  'invite_joined',
  'prospect_reminder',
  // Connections (docs/network.md): someone withdrew their request, or removed the connection.
  'request_cancelled',
  'connection_removed',
  // Games hub (docs/games-hub.md). No conversation: `messageId` is the game room (or the
  // achievement / daily challenge). game_invite: you were invited; game_joined / game_declined:
  // someone answered your invite; game_start: the game began; game_turn: your move in a game
  // that waits for you; game_result: it finished; game_daily: today's challenges are ready;
  // game_achievement: you earned a badge. When the thing is dealt with (accepted, declined,
  // played, finished) the notification is marked done and leaves the active list.
  'game_invite',
  'game_joined',
  'game_declined',
  'game_start',
  'game_turn',
  'game_result',
  'game_daily',
  // Players are looking for an opponent (docs/multiplayer.md); `messageId` is `find:<game>`.
  'game_waiting',
  'game_achievement',
  // Game rewards and company ranks (docs/games-hub.md → Rewards, Company leaderboard).
  // game_points: what a finished game earned (`messageId` `pts:<score>`, read on arrival);
  // game_rank: you entered this week's top 10 or reached #1 (`rank:<week>`); game_overtaken:
  // someone passed you in this week's top 10 (`actorId` is them, `over:<week>`).
  'game_points',
  'game_rank',
  'game_overtaken',
  // Social publishing (docs/social-publishing.md). `messageId` is the publishing job: one
  // notification per job, replaced as it moves on. social_published: every target is live;
  // social_failed: some targets failed (retry from Publishing); social_action: a target needs
  // you to finish it in the platform's app (WhatsApp Channels, Snapchat) or reconnect.
  'social_published',
  'social_failed',
  'social_action',
  'social_review',
  // Streaks and rewards (docs/streaks.md). No conversation: `messageId` is the streak record or
  // badge. streak_reminder: a streak of 3+ days ends tonight (at most one a day, can be turned
  // off); streak_at_risk: a friend streak ends tonight; streak_milestone: a milestone was
  // reached; streak_recovered: a lost streak was restored; reward_unlocked: a badge;
  // level_up: a new level. One per person and subject, replaced as it changes.
  // reward_redeemed: points were spent on an item or freeze (messageId `redeem:<txn>`);
  // reward_expiring: a lost streak can be restored only until tonight (`expire:<kind>`).
  'streak_reminder',
  'streak_at_risk',
  'streak_milestone',
  'streak_recovered',
  'reward_unlocked',
  'level_up',
  'reward_redeemed',
  'reward_expiring',
  // streak_broken: a whole day was missed and nothing covered it (one per day, the longest run);
  // streak_frozen: a freeze covered the missed day; reward_challenge: a challenge was completed
  // (`challenge:<id>`); reward_climb: up the weekly leaderboard (at most one a week).
  'streak_broken',
  'streak_frozen',
  'reward_challenge',
  'reward_climb',
  // StreakSphere (docs/streaks.md). `messageId` starts with what to open: `post:<id>` or
  // `duel:<id>`. streak_friend: a connection (or someone you track) reached a milestone;
  // streak_digest: the same as one summary; streak_near: your own next milestone is one day
  // away; streak_duel: someone challenged you, answered or finished; reward_reaction and
  // reward_comment: on your achievement; reward_top10: you entered this week's top 10;
  // reward_new_challenge: a new community challenge started.
  'streak_friend',
  'streak_digest',
  'streak_near',
  'streak_duel',
  'reward_reaction',
  'reward_comment',
  'reward_top10',
  'reward_new_challenge',
  // Business → Automation (docs/automation.md): a workflow's "Notify the team" step.
  // `crmContactId` is the contact it is about; `messageId` is a fresh id.
  'business_alert',
  // Loop components (docs/loop-components.md). `messageId` is the component's message, so one
  // notification per person and component, replaced as it changes (never per keystroke).
  // loop_update: edits, ticked items, votes on a component you made or worked on;
  // loop_assigned: a task or action was assigned to you; loop_due: something assigned to you is
  // due within a day, or a vote closes within the hour; loop_closed: voting closed (with result).
  'loop_update',
  'loop_assigned',
  'loop_due',
  'loop_closed',
  // Knowledge Hub (docs/knowledge-hub.md → Sharing). `knowledgeId` is the note, page or notebook
  // (`actorId` shared it or commented); `messageId` is a fresh id.
  'knowledge_shared',
  'knowledge_comment',
  // Sign-in protection (docs/sign-in.md → New device alert): your account signed in on a device
  // it was never used on. `actorId` is you, `messageId` the new device's session.
  'security_sign_in',
  // Your Safety Matters (docs/safety.md): something meant for you was hidden, or (for group
  // admins) a member asked you to look. Never says what it was; `actorId` is the sender.
  'safety_notice',
  // An account you wrote with was suspended or given back by SampConnect (docs/safety.md). Bell only;
  // `actorId` is that person. Never why, unless a Console Admin approved the reason.
  'account_status',
  // Security (docs/security.md). `headline` says what happened and `messageId` is `sec:<incident>`.
  // security_result: a held file or link of yours was decided; security_incident: for the people
  // who decide, something waits, or malware was stopped.
  'security_result',
  'security_incident',
  // Plan expiry (docs/plan-expiry.md): a reminder before the plan's end date, the plan ended (grace),
  // locked, or renewed. Everyone in the organization; `messageId` is the stage's key (once per end date).
  'plan_expiry',
  // My Calendar (docs/my-calendy.md). `calendarEventId` is the event and `calendarDate` the day to
  // open. calendar_reminder: your reminder came due; calendar_invite: you were invited (stays
  // active until you answer); calendar_update: an event you were invited to moved or was
  // cancelled, or someone answered your invitation; special_day: a festival, holiday or
  // international day (`calendarDate` only). calendar_event: a shared event was published to you
  // or by an organizer you follow (docs/global-calendar.md).
  'calendar_reminder',
  'calendar_event',
  'calendar_invite',
  'calendar_update',
  'special_day',
  // Vault and storage (docs/vault.md, docs/storage-quotas.md), to the person only, replaced as
  // they change. storage_alert: your storage (or, for people who manage it, the workspace's) is
  // nearly full or full; nothing is deleted. vault_backup: time to download a backup.
  // vault_expiry: a document you gave an end date runs out soon or today.
  'storage_alert',
  'vault_backup',
  'vault_expiry',
  // Calls, meetings and groups (docs/notifications.md → Calls, meetings and groups). One per
  // call, meeting or group and person, replaced as it changes; `messageId` is `call:<id>`,
  // `meeting:<id>` (an answer: `mr:<meeting>:<person>`) or `added:<conversation>`.
  // call_missed opens Calls (`callId`), meeting_* the meeting (`meetingId`), group_added the chat.
  'call_missed',
  'meeting_invite',
  'meeting_updated',
  'meeting_cancelled',
  'meeting_reminder',
  'meeting_response',
  'group_added',
  // Work sections (docs/notifications.md → Work sections). `headline` says what happened and
  // `messageId` is the card in your chat when there is one. work_shared: someone gave you
  // something (a project, a board, a recording, meeting minutes, an app); work_update: news about
  // something you are part of (a decision, a new status or date, a comment, your role).
  'work_shared',
  'work_update',
  // Your Voice (docs/your-voice.md). `voiceId` is the submission (or, for voice_idea, the public
  // idea); `messageId` is `voice:<id>`. voice_reply: the team answered you; voice_status: it was
  // received or moved on; voice_new: for the team, a new submission or follow-up; voice_idea: an
  // idea you follow moved on or was discussed.
  'voice_reply',
  'voice_status',
  'voice_new',
  'voice_idea',
  // VibeLive (docs/vibelive.md). `liveId` is the broadcast (or the planned one, replay or room) and `messageId` is `live:<id>`.
  // live_started: someone you follow or are connected with went live; live_invite: you were
  // invited to a private broadcast that just started.
  'live_started',
  'live_invite',
  // live_guest_invite: come on screen; live_guest_request: for the host, a viewer asks to;
  // live_moderator: you help run a broadcast or room; live_mention: the host mentioned you;
  // live_event: somebody planned a broadcast for you; live_reminder: it starts soon;
  // live_watch_request: for the host, somebody it isn't for asks to watch; live_watch_accepted: the
  // host lets you watch; live_replay: the recording of a broadcast you watched is ready.
  'live_guest_invite',
  'live_guest_request',
  'live_moderator',
  'live_mention',
  'live_event',
  'live_reminder',
  'live_replay',
  'live_watch_request',
  'live_watch_accepted',
  // My Journey (docs/my-journey.md), to the person only; `messageId` is `journey:<what>:<id>`.
  // journey_habit: a habit's reminder; journey_goal: a goal, milestone or step is coming up;
  // journey_review: time for the week's or month's review, or the year is ready; journey_streak:
  // the evening check of a running streak; journey_reward: a badge or level. journey_social:
  // somebody invited you, shared with you or cheered.
  'journey_habit',
  'journey_goal',
  'journey_review',
  'journey_streak',
  'journey_reward',
  'journey_social',
  // Community Hub (docs/community-hub.md). `hubPostId` is the post and `hubCommentId` the
  // comment to show; without a post `hubChannelId` is the channel to open. hub_post: new in a
  // channel you follow; hub_notice: an announcement; hub_mention, hub_comment, hub_reply,
  // hub_reaction, hub_repost: about you or yours; hub_follow: for channel admins; hub_recommend:
  // somebody suggests a channel; hub_report: for moderators;
  // hub_removed: a moderator took your post or comment away; hub_published, hub_failed: your
  // scheduled post went out, or couldn't; hub_remind: an announcement still waits for you.
  // hub_badge: you got a badge; hub_campaign: a campaign started (`hubPostId` is the campaign);
  // hub_idea: a new idea for your campaign, or an answer to yours.
  // hub_social_review: a company post for social media waits for your approval;
  // hub_social_update: yours was decided on, went out or failed (`hubPostId` is that company post).
  'hub_post',
  'hub_notice',
  'hub_mention',
  'hub_comment',
  'hub_reply',
  'hub_reaction',
  'hub_repost',
  'hub_follow',
  'hub_recommend',
  'hub_report',
  'hub_removed',
  'hub_published',
  'hub_failed',
  'hub_remind',
  'hub_badge',
  'hub_campaign',
  'hub_idea',
  'hub_social_review',
  'hub_social_update',
  // Jobs (docs/jobs.md). `messageId` is `job:<jobId>:<what>`. job_match: a new job fits what your
  // badge says you look for; job_application: somebody applied to your job; job_answer: news about
  // your application, or an answer on one; job_sent: your application arrived; job_share: a connection sent you a job; job_interview: an
  // interview was proposed or answered; job_comment: a comment on your job, or its answer.
  'job_match',
  'job_application',
  'job_answer',
  'job_sent',
  'job_share',
  'job_interview',
  'job_comment',
  // Community Posts (docs/community-posts.md). `messageId` is `cpost:<postId>` or `cpshare:<postId>`:
  // a new post from us, or one a connection passed on to you.
  'cpost_new',
  'cpost_share',
  // Rewards & Benefits (docs/rewards-benefits.md). `messageId` is `benefit:<orderId>` for something of
  // yours, `benefitnew:`, `benefitturn:` or `benefitreach:` for something you can have a look at.
  'benefit_order',
  'benefit_news',
  // The Support Team wrote to you (docs/panel-network.md). `messageId` is `support`: one per person,
  // replaced by the next, and never what the team wrote.
  'support_message',
] as const;
export const NotificationKindSchema = z.enum(NOTIFICATION_KINDS);
export type NotificationKind = z.infer<typeof NotificationKindSchema>;

/** Characters of message text kept as the preview. */
export const NOTIFICATION_PREVIEW_LENGTH = 140;

export const NotificationSchema = z.object({
  notificationId: ServerIdSchema,
  kind: NotificationKindSchema,
  /** Null for network requests, connections and follows. */
  conversationId: ServerIdSchema.nullable(),
  messageId: ServerIdSchema,
  actorId: ServerIdSchema,
  /** Who did it, for network events whose person may not be in your directory yet. */
  actorName: z.string().nullable().optional(),
  /** Their photo (a path on the API) for network events, when they have one. */
  actorAvatarUrl: z.string().nullable().optional(),
  /** The status a status notification is about. */
  statusId: ServerIdSchema.nullable().optional(),
  /** Post notifications: the post to open. */
  postId: ServerIdSchema.nullable().optional(),
  /** Task and approval notifications from the Tasks & Approvals hub: the item to open. */
  taskId: ServerIdSchema.nullable().optional(),
  approvalId: ServerIdSchema.nullable().optional(),
  /** Work sections: the project, task board or application to open. */
  projectId: ServerIdSchema.nullable().optional(),
  boardId: ServerIdSchema.nullable().optional(),
  appId: ServerIdSchema.nullable().optional(),
  /** What happened, after the person's name ("approved your request"). Wins over the kind's words. */
  headline: z.string().nullable().optional(),
  /** Call note follow-up reminders: the call record to open (Calls → Recordings & transcripts). */
  callRecordId: ServerIdSchema.nullable().optional(),
  crmContactId: ServerIdSchema.nullable().optional(),
  /** Business → Orders: the order it is about. */
  shopOrderId: ServerIdSchema.nullable().optional(),
  /** Business → Bookings: the booking it is about. */
  serviceBookingId: ServerIdSchema.nullable().optional(),
  /** A Business section and what to open there, "support:<id>". */
  businessTarget: z.string().max(80).nullable().optional(),
  /** Business Inbox: the conversation somebody wants an executive in. */
  inboxConversationId: ServerIdSchema.nullable().optional(),
  /** Knowledge Hub notifications: the note, page or notebook to open. */
  knowledgeId: ServerIdSchema.nullable().optional(),
  /** Your Voice: the submission or public idea to open. */
  voiceId: ServerIdSchema.nullable().optional(),
  /** Community Hub: the post (and comment), or the channel, to open. */
  hubPostId: ServerIdSchema.nullable().optional(),
  hubCommentId: ServerIdSchema.nullable().optional(),
  hubChannelId: ServerIdSchema.nullable().optional(),
  /** VibeLive: the broadcast to open. */
  liveId: ServerIdSchema.nullable().optional(),
  /** My Calendar: the event and the day (YYYY-MM-DD) to open. */
  calendarEventId: ServerIdSchema.nullable().optional(),
  calendarDate: z.string().nullable().optional(),
  /** Missed call: the call. Meeting notifications: the meeting to open. */
  callId: ServerIdSchema.nullable().optional(),
  meetingId: ServerIdSchema.nullable().optional(),
  /** Plain text, truncated; "N attachments" when the message has only files. */
  preview: z.string(),
  /** Why it is done, shown as a chip (a game invite: Accepted, Declined, Game over). */
  doneLabel: z.string().nullable().optional(),
  createdAt: z.string().datetime(),
  readAt: z.string().datetime().nullable(),
  /**
   * When it was dealt with: you did what it asked (wished the birthday, finished the task,
   * decided the approval, answered the request) or dismissed it. Done notifications leave Home
   * and the active list but stay in the notification history. Absent on older servers.
   */
  doneAt: z.string().datetime().nullable().optional(),
  /** When you archived it: out of the list, kept until you delete it. */
  archivedAt: z.string().datetime().nullable().optional(),
  /** Only in the bell: no pop-up and no sound (notification-rules.ts). */
  quiet: z.boolean().optional(),
});
export type Notification = z.infer<typeof NotificationSchema>;

/**
 * How a notification leaves the active list (docs/home.md → Notification lifecycle).
 * - `action`: asks you to do something. It stays active, even after you have read it, until
 *   it is done (you acted, or dismissed it) or it runs out (a birthday that is over).
 * - `info`: tells you something. Reading it is enough.
 */
export type NotificationLifecycle = 'action' | 'info';
const ACTION_KINDS: ReadonlySet<NotificationKind> = new Set<NotificationKind>([
  'task',
  'approval',
  'request',
  'follow_request',
  'birthday_today',
  // Stays active until you accept or decline (or the room closes).
  'game_invite',
  // Stays active until you finish the post in the app (or reconnect the account).
  'social_action',
  'social_review',
  // Stays active until you answer the invitation.
  'calendar_invite',
]);
export function notificationLifecycle(kind: NotificationKind | string): NotificationLifecycle {
  return ACTION_KINDS.has(kind as NotificationKind) ? 'action' : 'info';
}

/** How long a notification can matter at most (ms after it was created), when it runs out. */
const EXPIRES_AFTER: Partial<Record<NotificationKind, number>> = {
  // The celebration lasts a day in the birthday person's time zone; allow for time zones.
  birthday_today: 36 * 3_600_000,
  birthday_tomorrow: 30 * 3_600_000,
  post_published: 3 * 86_400_000,
  meeting_reminder: 3 * 3_600_000,
  journey_habit: 20 * 3_600_000,
  journey_streak: 8 * 3_600_000,
};

/** True while a notification still belongs in the active list (Home, the Active tab). */
export function isActiveNotification(
  n: Pick<Notification, 'kind' | 'readAt' | 'createdAt'> & {
    doneAt?: string | null;
    archivedAt?: string | null;
  },
  now: number = Date.now(),
): boolean {
  if (n.doneAt || n.archivedAt) return false;
  const ttl = EXPIRES_AFTER[n.kind];
  if (ttl !== undefined && now - Date.parse(n.createdAt) > ttl) return false;
  return notificationLifecycle(n.kind) === 'action' ? true : !n.readAt;
}

/** POST /v1/notifications/done: you dealt with these (or dismissed them). Idempotent. */
export const MarkNotificationsDoneRequestSchema = z.object({
  notificationIds: z.array(ServerIdSchema).min(1).max(200),
});
export type MarkNotificationsDoneRequest = z.infer<typeof MarkNotificationsDoneRequestSchema>;

/** POST /v1/notifications/unread: mark some of yours as unread again. Idempotent. */
export const MarkNotificationsUnreadRequestSchema = MarkNotificationsDoneRequestSchema;
export type MarkNotificationsUnreadRequest = z.infer<typeof MarkNotificationsUnreadRequestSchema>;

/** POST /v1/notifications/archive: put some away (they count as read), or bring them back. */
export const ArchiveNotificationsRequestSchema = z.object({
  notificationIds: z.array(ServerIdSchema).min(1).max(200),
  archived: z.boolean().default(true),
});
export type ArchiveNotificationsRequest = z.input<typeof ArchiveNotificationsRequestSchema>;

/** Read notifications are removed this long after you read them. Unread and archived ones stay. */
export const NOTIFICATION_RETENTION_DAYS = 90;

export const NOTIFICATION_VIEWS = ['all', 'read', 'archived'] as const;
export type NotificationView = (typeof NOTIFICATION_VIEWS)[number];

/**
 * GET /v1/notifications?unread=true&before=<notificationId>&limit=50, newest first. Archived ones
 * only come with `view=archived`; `topic` keeps one kind of activity (notification-topics.ts).
 */
export const ListNotificationsQuerySchema = z.object({
  view: z.enum(NOTIFICATION_VIEWS).default('all'),
  topic: z.enum(NOTIFICATION_TOPIC_IDS).optional(),
  unread: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  before: ServerIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const NotificationPageSchema = z.object({
  items: z.array(NotificationSchema),
  unreadCount: z.number().int().nonnegative(),
  /** Pass as `before` for the next (older) page; null at the end. */
  nextBefore: ServerIdSchema.nullable(),
});
export type NotificationPage = z.infer<typeof NotificationPageSchema>;

/** POST /v1/notifications/read: mark some, all, or everything in one conversation as read. Idempotent. */
export const MarkNotificationsReadRequestSchema = z.union([
  z.object({ notificationIds: z.array(ServerIdSchema).min(1).max(200) }),
  z.object({ all: z.literal(true) }),
  z.object({ conversationId: ServerIdSchema }),
]);
export type MarkNotificationsReadRequest = z.infer<typeof MarkNotificationsReadRequestSchema>;

/** Push token for the caller's current device session. POST /v1/push/token, DELETE /v1/push/token. */
export const PUSH_TOKEN_PROVIDERS = ['expo', 'fcm', 'apns', 'webpush'] as const;
/**
 * For `webpush` the token is the browser's PushSubscription as JSON
 * (`{ endpoint, keys: { p256dh, auth } }`), which is longer than a mobile token.
 */
export const RegisterPushTokenRequestSchema = z
  .object({
    provider: z.enum(PUSH_TOKEN_PROVIDERS),
    token: z.string().trim().min(8).max(4096),
    platform: z.enum(['ios', 'android', 'web']),
  })
  .refine((r) => r.provider === 'webpush' || r.token.length <= 512, {
    message: 'Token is too long',
    path: ['token'],
  });
export type RegisterPushTokenRequest = z.infer<typeof RegisterPushTokenRequestSchema>;

/** GET /v1/push/status. `enabled` is false until the server has a push provider configured. */
export const PushStatusSchema = z.object({
  enabled: z.boolean(),
  provider: z.enum(['expo', 'webpush', 'fcm']).nullable(),
  tokenRegistered: z.boolean(),
  /**
   * Browser push only: a signed note the service worker keeps, so that when the browser renews
   * its subscription while SampConnect is closed it can hand the new one over
   * (POST /v1/push/renew) and notifications keep arriving.
   */
  renewTicket: z.string().optional(),
});
export const PushRenewRequestSchema = z.object({
  tickets: z.array(z.string().max(600)).min(1).max(8),
  oldEndpoint: z.string().url().max(2000),
  subscription: z.object({
    endpoint: z.string().url().startsWith('https://').max(2000),
    keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
  }),
});
export type PushRenewRequest = z.infer<typeof PushRenewRequestSchema>;
export type PushStatus = z.infer<typeof PushStatusSchema>;

/** GET /v1/push/web: what a browser needs to subscribe. `publicKey` is the VAPID key (base64url). */
export const WebPushConfigSchema = z.object({
  enabled: z.boolean(),
  publicKey: z.string().nullable(),
  /** Whether this browser session already has a subscription stored. */
  subscribed: z.boolean(),
  /**
   * Firebase Cloud Messaging web settings, when an admin connected Firebase (Integrations →
   * Firebase Cloud Messaging). Browsers then subscribe through Firebase; otherwise through the
   * built-in Web Push keys above. These values are public by design (Firebase web config).
   */
  fcm: z
    .object({
      apiKey: z.string(),
      projectId: z.string(),
      appId: z.string(),
      messagingSenderId: z.string(),
      vapidKey: z.string(),
    })
    .nullable()
    .optional(),
  /** Which transport this session's subscription uses, when subscribed. */
  provider: z.enum(['webpush', 'fcm']).nullable().optional(),
});
export type WebPushConfig = z.infer<typeof WebPushConfigSchema>;

/** What the service worker receives in a web push. */
export interface WebPushPayload {
  title: string;
  body: string;
  /** When the server sent it. A panel's dashboard says nothing twice that came before (docs/panel-network.md). */
  at: string;
  /** Settings category (notification-prefs.ts) and the tone the app should play, if any. */
  category?: string;
  sound?: string | null;
  /** Which account it is for: work (organization) or network (personal). */
  space?: 'work' | 'network';
  /** Photo of who did it (absolute or app-relative URL). */
  icon?: string | null;
  /** A notification that skips do not disturb (priority person or call). */
  priority?: boolean;
  /** Path inside the app to open on click, e.g. `/app?c=<conversationId>`. */
  url: string;
  tag: string;
  data: Record<string, unknown>;
  badge?: number;
}

/** The `data` payload of an incoming-call push. Show a call screen until `expiresAt`. */
export interface CallPushData {
  type: 'call';
  callId: string;
  conversationId: string;
  media: 'audio' | 'video';
  callerId: string;
  expiresAt: string;
  /** 'business' | 'personal' and '1' for group calls: phones pick the ringtone from these. */
  kind?: 'business' | 'personal';
  group?: '1' | '0';
  /**
   * Signed token the device sends back (POST /v1/calls/ring-ack) the moment it shows the
   * call, so the caller hears "Ringing" and never a wrong "offline" (docs/call-status.md).
   */
  ack?: string;
}

/** The `data` payload of a push. `unreadCount` is the in-app notification unread count (for badges). */
export interface PushData {
  type: 'message';
  conversationId: string;
  messageId: string;
  kind: NotificationKind | 'dm';
  notificationId: string | null;
  unreadCount: number;
}
