import { PanelAccess } from '../panel-network/panel-access.js';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { MongoBulkWriteError, MongoServerError } from 'mongodb';
import {
  partnerAppName,
  hiddenInApp,
  stripFormatting,
  ArchiveNotificationsRequestSchema,
  ListNotificationsQuerySchema,
  MarkNotificationsUnreadRequestSchema,
  notificationKindsOf,
  MarkNotificationsReadRequestSchema,
  MarkNotificationsDoneRequestSchema,
  DeleteNotificationsRequestSchema,
  type DeleteNotificationsResult,
  type NotificationKind,
  NOTIFICATION_PREVIEW_LENGTH,
  type Notification,
  type NotificationPage,
  greetingOf,
  gifOf,
  gifPreview,
  temporaryLabel,
  type TemporaryInfo,
  greetingPreview,
  type CallPushData,
  type PushData,
  type NotificationCategory,
  type NotificationPrefs,
  type NotificationSubject,
  notificationCategoryOf,
  pushChannelFor,
  readNotificationPrefs,
  toneFor,
  toneSoundFile,
  type NotificationToneId,
  type NotificationPreviewMode,
  NOTIFICATION_FREQUENCY_MS,
  isMutedNow,
  isNight,
  memberClock,
  muteCovers,
  notificationLevelOf,
  notificationRule,
  notificationRuleIdOf,
  teenIsTold,
  type NotificationRuleId,
  previewModeFor,
  supportSays,
  shapePreview,
  reactionLabel,
} from '@sampledge/contracts';
import { AppLinksService } from '../conversations/app-links.service.js';
import type { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { PushProviders, forProvider, type PushMessage } from '../push/push-provider.js';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  CallDoc,
  ConversationDoc,
  DeviceDoc,
  MessageDoc,
  NotificationDoc,
} from '../database/documents.js';
import { isDnd } from '../auth/auth.service.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { ContactRules } from '../network/contact-rules.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { AppSwitches } from '../system/app-switches.service.js';

/** "Manish Arora · SampForce": a chat that belongs to a Samp app says so (docs/app-chats.md). */
const inApp = (name: string, c: Pick<ConversationDoc, 'app'>) =>
  c.app ? `${name} · ${partnerAppName(c.app)}` : name;

export const toNotification = (n: NotificationDoc): Notification => ({
  notificationId: n._id,
  kind: n.kind,
  conversationId: n.conversationId,
  messageId: n.messageId,
  actorId: n.actorId,
  ...(n.actorName !== undefined ? { actorName: n.actorName } : {}),
  ...(n.actorAvatarUrl !== undefined ? { actorAvatarUrl: n.actorAvatarUrl } : {}),
  ...(n.statusId ? { statusId: n.statusId } : {}),
  ...(n.postId ? { postId: n.postId } : {}),
  ...(n.taskId ? { taskId: n.taskId } : {}),
  ...(n.approvalId ? { approvalId: n.approvalId } : {}),
  ...(n.callRecordId ? { callRecordId: n.callRecordId } : {}),
  ...(n.crmContactId ? { crmContactId: n.crmContactId } : {}),
  ...(n.shopOrderId ? { shopOrderId: n.shopOrderId } : {}),
  ...(n.serviceBookingId ? { serviceBookingId: n.serviceBookingId } : {}),
  ...(n.businessTarget ? { businessTarget: n.businessTarget } : {}),
  ...(n.inboxConversationId ? { inboxConversationId: n.inboxConversationId } : {}),
  ...(n.knowledgeId ? { knowledgeId: n.knowledgeId } : {}),
  ...(n.projectId ? { projectId: n.projectId } : {}),
  ...(n.boardId ? { boardId: n.boardId } : {}),
  ...(n.appId ? { appId: n.appId } : {}),
  ...(n.headline ? { headline: n.headline } : {}),
  ...(n.voiceId ? { voiceId: n.voiceId } : {}),
  ...(n.liveId ? { liveId: n.liveId } : {}),
  ...(n.hubPostId ? { hubPostId: n.hubPostId } : {}),
  ...(n.hubCommentId ? { hubCommentId: n.hubCommentId } : {}),
  ...(n.hubChannelId ? { hubChannelId: n.hubChannelId } : {}),
  ...(n.calendarEventId ? { calendarEventId: n.calendarEventId } : {}),
  ...(n.calendarDate ? { calendarDate: n.calendarDate } : {}),
  ...(n.callId ? { callId: n.callId } : {}),
  ...(n.meetingId ? { meetingId: n.meetingId } : {}),
  preview: n.preview,
  createdAt: n.createdAt.toISOString(),
  readAt: n.readAt?.toISOString() ?? null,
  doneAt: n.doneAt?.toISOString() ?? null,
  ...(n.doneLabel ? { doneLabel: n.doneLabel } : {}),
  ...(n.archivedAt ? { archivedAt: n.archivedAt.toISOString() } : {}),
  ...(n.quiet ? { quiet: true } : {}),
});

/** What a work notification opens. */
export interface WorkRefs {
  taskId?: string;
  approvalId?: string;
  projectId?: string;
  boardId?: string;
  knowledgeId?: string;
  callRecordId?: string;
  appId?: string;
}
const WORK_REFS = [
  'taskId',
  'approvalId',
  'projectId',
  'boardId',
  'knowledgeId',
  'callRecordId',
  'appId',
] as const satisfies readonly (keyof WorkRefs)[];
const workRefsOf = (r: WorkRefs): WorkRefs =>
  Object.fromEntries(WORK_REFS.flatMap((k) => (r[k] ? [[k, r[k]]] : [])));

export function previewOf(
  m: Pick<MessageDoc, 'content' | 'attachments'> & { metadata?: Record<string, unknown> },
): string {
  // Temporary messages never show their content outside the viewer (docs/temporary-messages.md).
  const temp = m.metadata?.temporary as TemporaryInfo | undefined;
  if (temp?.mode)
    return `Sent you a ${temporaryLabel(temp).replace(/^\w/, (c) => c.toLowerCase())}`;
  const fwd = m.metadata?.forwarded as { text?: string } | undefined;
  const card = greetingOf(m);
  const gif = gifOf(m);
  const text = (
    card
      ? greetingPreview(card, m.content.text)
      : gif
        ? gifPreview(gif, stripFormatting(m.content.text))
        : stripFormatting(m.content.text) || (fwd ? `Forwarded: ${fwd.text ?? ''}` : '')
  )
    .replace(/\s+/g, ' ')
    .trim();
  if (text) {
    return text.length > NOTIFICATION_PREVIEW_LENGTH
      ? `${text.slice(0, NOTIFICATION_PREVIEW_LENGTH - 1)}…`
      : text;
  }
  const n = m.attachments?.length ?? 0;
  return n ? `${n} attachment${n > 1 ? 's' : ''}` : '';
}

/** What a fan-out did: pushes accepted, devices found, and why nothing went (if so). */
export interface DeliverResult {
  sent: number;
  devices: number;
  /** switched-off: for the whole of SampConnect; no-provider: push isn't set up; no-device: nothing subscribed; failed: every send failed. */
  error?: string;
  /** For `failed`: the first reason, readable. */
  reason?: string;
  /** Pushes accepted per person: to browsers (web push) and to phones. */
  byUser?: Map<string, { web: number; phone: number }>;
}

const SUPPORT_KEY = 'support';
/** One chat rings at most this often. */
const CHAT_SOUND_GAP_MS = 60_000;

/** How one person wants a push of this kind, worked out once per fan-out. */
export interface PushContext {
  category: NotificationCategory;
  tone: NotificationToneId | null;
  /** Message text may be shown (organization and personal setting). */
  showPreviews: boolean;
  /** Breaks through do not disturb (priority person, or a call with calls-bypass on). */
  priority: boolean;
  /** How much the notification may say outside the app (Notification studio → Content). */
  previewMode?: NotificationPreviewMode;
  /** The kind is set to "deliver quietly": no sound, no vibration, not urgent. */
  quiet?: boolean;
}

type PushBuild = (d: DeviceDoc, c: PushContext) => Omit<PushMessage, 'token'> | null;

/** StreakSphere news from another person (docs/streaks.md → Notifications). */
type StreakSocialKind = Extract<
  import('@sampledge/contracts').NotificationKind,
  'streak_friend' | 'streak_duel' | 'reward_reaction' | 'reward_comment'
>;

@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);

  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly pushProviders: PushProviders,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly network: NetworkTenant,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly entitlements: EntitlementsService,
    private readonly appLinks: AppLinksService,
    private readonly contacts: ContactRules,
    private readonly panel: PanelAccess,
    private readonly switches: AppSwitches,
  ) {}

  /**
   * The one place a saved notification becomes news. On the Connect side the rules decide here
   * (contracts notification-rules.ts, limits from MADP): it is heard, it stays in the bell, or it is
   * not kept at all. False: no push either. What was decided is kept on the notification, so the
   * open app, the dashboards of the panels and the push all do the same.
   */
  async tell(tenantId: string, d: NotificationDoc): Promise<boolean> {
    const how = await this.howToTell(tenantId, d).catch((e) => {
      this.log.warn(`rules: ${String(e)}`);
      return 'heard' as const;
    });
    if (how === 'never') {
      await this.db.for(tenantId).notifications.deleteMany({ _id: d._id });
      return false;
    }
    if (how === 'bell') {
      d.quiet = true;
      await this.db
        .for(tenantId)
        .notifications.updateOne({ _id: d._id }, { $set: { quiet: true } });
    }
    this.realtime.toUser(tenantId, d.userId, 'notification:new', toNotification(d));
    return how === 'heard';
  }

  private async howToTell(
    tenantId: string,
    d: Pick<NotificationDoc, 'userId' | 'kind' | 'messageId'>,
  ): Promise<'heard' | 'bell' | 'never'> {
    if (!(await this.network.isNetwork(tenantId))) return 'heard';
    const subject = { kind: d.kind };
    const [settings, member] = await Promise.all([
      this.panel.settings(),
      this.panel.member(d.userId),
    ]);
    if (member?.audience === 'teen' && !teenIsTold(subject)) return 'never';
    const id = notificationRuleIdOf(subject);
    const rule = id && notificationRule(settings.notifications, id);
    if (rule && !rule.on) return 'never';
    const level = notificationLevelOf(d.kind, d.messageId);
    if (level === 'never') return 'never';
    if (level === 'bell' || (rule && !rule.sound)) return 'bell';
    if (level === 'loud' || !id) return 'heard';
    return (await this.softSound(tenantId, d.userId, id)) ? 'heard' : 'bell';
  }

  /**
   * May something less urgent be heard now? Not at night where the member is, and only so many a
   * day, of one kind and of all together. Who switched the kind off uses none of them up.
   */
  async softSound(tenantId: string, userId: string, id: NotificationRuleId): Promise<boolean> {
    const rules = (await this.panel.settings()).notifications;
    const rule = notificationRule(rules, id);
    if (!rule.on || !rule.sound) return false;
    const u = await this.db.for(tenantId).users.findOne(
      { _id: userId },
      {
        projection: {
          timeZone: 1,
          detectedTimeZone: 1,
          notificationPrefs: 1,
          userStatus: 1,
          dndSchedule: 1,
        },
      },
    );
    const now = new Date();
    const clock =
      memberClock(u?.detectedTimeZone, now) ??
      memberClock(u?.timeZone, now) ??
      memberClock(u?.dndSchedule?.timeZone, now);
    if (clock && isNight(clock.hour)) return false;
    const prefs = readNotificationPrefs(u?.notificationPrefs);
    const cat = prefs.categories[SOFT_CATEGORY[id] ?? 'announcements'];
    // Their own settings keep it silent already.
    if ((!cat.push && !cat.inApp) || isMutedNow(prefs, now) || (u && isDnd(u, now))) return true;
    const key = `nsoft:${tenantId}:${userId}:${clock?.day ?? now.toISOString().slice(0, 10)}`;
    try {
      return (
        (await this.redis.eval(
          TAKE_SOFT,
          1,
          key,
          id,
          String(rule.perDay ?? rules.softPerDay),
          String(rules.softPerDay),
        )) === 1
      );
    } catch {
      return true;
    }
  }

  /**
   * Notification studio → Timing → Frequency: at most one push per person, kind and chat (or
   * person) in the chosen window. The rest stay in the bell. True when this one may go.
   */
  private async frequencyAllows(
    tenantId: string,
    userId: string,
    prefs: NotificationPrefs,
    category: NotificationCategory,
    groupKey: string,
  ): Promise<boolean> {
    const ms = NOTIFICATION_FREQUENCY_MS[prefs.timing.frequency];
    if (!ms || category === 'calls' || category === 'missed_calls') return true;
    try {
      const key = `nfreq:${tenantId}:${userId}:${category}:${groupKey}`;
      return (await this.redis.set(key, '1', 'PX', ms, 'NX')) === 'OK';
    } catch {
      return true;
    }
  }

  /** One sound a minute for one chat: five short messages in a row ring once. */
  private async firstOfChat(tenantId: string, userId: string, chat: string): Promise<boolean> {
    try {
      return (
        (await this.redis.set(
          `nchat:${tenantId}:${userId}:${chat}`,
          '1',
          'PX',
          CHAT_SOUND_GAP_MS,
          'NX',
        )) === 'OK'
      );
    } catch {
      return true;
    }
  }

  /**
   * Notification studio → Timing → Remind me again: pushes an unread direct message or mention
   * again every N minutes, up to the chosen number of times, until it is read. Kept in memory
   * (a restart drops pending reminders); a Redis key makes sure only one API instance sends.
   */
  private scheduleRepeat(
    tenantId: string,
    userId: string,
    message: MessageDoc,
    kind: string,
    build: PushBuild,
    round = 1,
  ): void {
    void this.audience(tenantId, [userId])
      .then((m) => {
        const r = m.get(userId)?.prefs.timing.repeat;
        if (!r?.enabled || round > r.times) return;
        const timer = setTimeout(() => {
          void (async () => {
            const receipt = await this.db
              .for(tenantId)
              .message_receipts.findOne({ conversationId: message.conversationId, userId });
            if ((receipt?.readUpTo ?? 0) >= message.serverSequence) return;
            const lock = `nrep:${tenantId}:${message._id}:${userId}:${round}`;
            if ((await this.redis.set(lock, '1', 'EX', 3600, 'NX')) !== 'OK') return;
            await this.deliver(
              tenantId,
              [userId],
              {
                kind: kind as NotificationSubject['kind'],
                actorId: message.senderId,
                repeat: true,
              },
              (d, c) => {
                const out = build(d, c);
                return out
                  ? {
                      ...out,
                      title: `Reminder · ${out.title}`,
                      data: { ...out.data, repeat: round },
                    }
                  : null;
              },
            );
            this.scheduleRepeat(tenantId, userId, message, kind, build, round + 1);
          })().catch((e) => this.log.warn(`repeat reminder failed: ${String(e)}`));
        }, r.everyMinutes * 60_000);
        timer.unref?.();
      })
      .catch((e) => this.log.warn(`repeat reminder setup failed: ${String(e)}`));
  }

  /**
   * Fan-out for a newly created message, honouring each member's notify level:
   *  - mention: in-app + push, unless the level is 'none'.
   *  - reply to your message: in-app + push, only at level 'all'.
   *  - any message in a DM: push only (unread badges cover it in-app), only at level 'all'.
   * Recipients must be current members and never the sender. A mention wins over a reply.
   * Runs after the message is committed; the caller logs failures instead of failing the send.
   */
  async onMessageCreated(
    tenantId: string,
    message: MessageDoc,
    replyParentSenderId: string | null,
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const [conversation, members] = await Promise.all([
      t.conversations.findOne({ _id: message.conversationId }),
      t.conversation_members
        .find(
          { conversationId: message.conversationId },
          { projection: { userId: 1, notifyLevel: 1 } },
        )
        .toArray(),
    ]);
    if (!conversation) return;
    const mentioned = new Set(message.content.mentions);
    const targets = new Map<string, NotificationDoc['kind'] | 'dm' | 'group'>();
    for (const m of members) {
      if (m.userId === message.senderId) continue;
      const level = m.notifyLevel ?? 'all';
      if (level === 'none') continue;
      if (mentioned.has(m.userId)) targets.set(m.userId, 'mention');
      else if (level === 'all' && m.userId === replyParentSenderId) targets.set(m.userId, 'reply');
      else if (level === 'all' && conversation.kind === 'dm') targets.set(m.userId, 'dm');
      // Groups notify every message, like WhatsApp; channels only mentions and replies.
      else if (level === 'all' && conversation.kind === 'group') targets.set(m.userId, 'group');
    }
    // Whoever blocked the sender hears nothing from them, in groups too.
    for (const id of await this.contacts.blockersOf(tenantId, message.senderId, [
      ...targets.keys(),
    ]))
      targets.delete(id);
    if (targets.size === 0) return;
    // In SampConnect Network direct messages are listed in the inbox too: there the
    // Notifications tab is where people look for what's new (issue #143).
    const dmInApp =
      [...targets.values()].includes('dm') && (await this.network.isNetwork(tenantId));

    const preview = previewOf(message);
    const now = new Date();
    const inApp = [...targets].flatMap((x): [string, NotificationDoc['kind']][] =>
      x[1] === 'group' ? [] : x[1] !== 'dm' ? [[x[0], x[1]]] : dmInApp ? [[x[0], 'message']] : [],
    );
    let created: NotificationDoc[] = [];
    if (inApp.length) {
      try {
        created = await t.notifications.insertMany(
          inApp.map(([userId, kind]) => ({
            userId,
            kind,
            conversationId: message.conversationId,
            messageId: message._id,
            actorId: message.senderId,
            // A business account is in nobody's directory: its name comes along.
            ...(conversation.business ? { actorName: conversation.business.name } : {}),
            preview,
            createdAt: now,
            readAt: null,
          })),
        );
      } catch (e) {
        // A duplicate means this fan-out already ran (a retried request): send nothing twice.
        if (
          (e instanceof MongoBulkWriteError || e instanceof MongoServerError) &&
          e.code === 11000
        ) {
          return;
        }
        throw e;
      }
      for (const d of created) await this.tell(tenantId, d);
    }

    void this.push(tenantId, message, conversation, targets, created, preview).catch((e) =>
      this.log.warn(`push fan-out failed for ${message._id}: ${String(e)}`),
    );
  }

  private async push(
    tenantId: string,
    message: MessageDoc,
    conversation: ConversationDoc,
    targets: Map<string, NotificationDoc['kind'] | 'dm' | 'group'>,
    created: NotificationDoc[],
    preview: string,
  ) {
    const t = this.db.for(tenantId);
    const sender = await t.users.findOne(
      { _id: message.senderId },
      { projection: { displayName: 1 } },
    );
    const senderName = sender?.displayName ?? 'Someone';
    const title =
      conversation.kind === 'dm'
        ? inApp(senderName, conversation)
        : `${senderName} in ${conversation.kind === 'group' ? (conversation.name ?? 'a group') : `#${conversation.name ?? 'channel'}`}`;
    const byUser = new Map(created.map((n) => [n.userId, n]));
    const unread = new Map<string, number>();
    // Each kind of target is its own category (messages, groups, mentions).
    const byKind = new Map<string, string[]>();
    for (const [userId, kind] of targets) byKind.set(kind, [...(byKind.get(kind) ?? []), userId]);
    for (const [kind, userIds] of byKind) {
      for (const userId of userIds)
        unread.set(userId, await t.notifications.countDocuments({ userId, readAt: null }));
      const build: PushBuild = (d, c) => {
        const n = byUser.get(d.userId) ?? null;
        const data: PushData = {
          type: 'message',
          conversationId: message.conversationId,
          messageId: message._id,
          kind: kind as PushData['kind'],
          notificationId: n?._id ?? null,
          unreadCount: unread.get(d.userId) ?? 0,
        };
        return {
          title,
          body: c.showPreviews
            ? kind === 'mention'
              ? `Mentioned you: ${preview}`
              : kind === 'reply'
                ? `Replied: ${preview}`
                : preview
            : kind === 'mention'
              ? 'Mentioned you'
              : kind === 'reply'
                ? 'Replied to your message'
                : 'New message',
          data: { ...data, actorId: message.senderId },
          badge: data.unreadCount,
        };
      };
      await this.deliver(
        tenantId,
        userIds,
        {
          kind: kind as NotificationSubject['kind'],
          actorId: message.senderId,
          groupKey: message.conversationId,
        },
        build,
      );
      // Remind me again (Notification studio → Timing) for direct messages and mentions.
      if (kind === 'dm' || kind === 'mention' || kind === 'reply')
        for (const userId of userIds) this.scheduleRepeat(tenantId, userId, message, kind, build);
    }
  }

  /** Notification settings and do-not-disturb state of each person. */
  async audience(
    tenantId: string,
    userIds: string[],
  ): Promise<Map<string, { prefs: NotificationPrefs; dnd: boolean }>> {
    const rows = await this.db
      .for(tenantId)
      .users.find(
        { _id: { $in: [...new Set(userIds)] } },
        { projection: { notificationPrefs: 1, userStatus: 1, dndSchedule: 1 } },
      )
      .toArray();
    const now = new Date();
    return new Map(
      rows.map((u) => [
        u._id,
        { prefs: readNotificationPrefs(u.notificationPrefs), dnd: isDnd(u, now) },
      ]),
    );
  }

  /**
   * The one place pushes leave from. Honours each person's notification settings (category
   * switched off, do not disturb unless the actor is a priority person or it's a call they let
   * through) and stamps every push with its category, tone and account (work or network) so
   * phones play the right sound and browsers route it.
   *
   * Phones that have the app open get the live socket event instead, so they are skipped.
   * Browsers always get the push: the service worker drops it when a SampConnect tab is in
   * front, and hands the sound to a background tab (public/sw.js).
   */
  async deliver(
    tenantId: string,
    userIds: string[],
    subject: NotificationSubject & {
      actorId?: string | null;
      /** What it is about, where one kind means several things (contracts notificationLevelOf). */
      key?: string | null;
      /** Frequency limits count per this key (a chat); default the actor. */
      groupKey?: string | null;
      /** A "remind me again" repeat: not limited by frequency. */
      repeat?: boolean;
      /** Sounds during do not disturb, mutes and quiet times; a category switched off stays off. */
      urgent?: boolean;
    },
    build: PushBuild,
    opts: { force?: boolean; onlySessionId?: string } = {},
  ): Promise<DeliverResult> {
    if (userIds.length === 0) return { sent: 0, devices: 0 };
    // Switched off in the Master Console: the bell in the app still fills.
    if (this.switches.isOff('notifications') || this.switches.isOff('application'))
      return { sent: 0, devices: 0, error: 'switched-off' };
    const provider = await this.pushProviders.forTenant(tenantId);
    if (provider.name === null) return { sent: 0, devices: 0, error: 'no-provider' };
    const category = notificationCategoryOf(subject);
    const onNetwork = !opts.force && (await this.network.isNetwork(tenantId));
    if (onNetwork) {
      // What came through `tell` was decided there; this is for a push without a row in the bell.
      if (['bell', 'never'].includes(notificationLevelOf(subject.kind, subject.key)))
        return { sent: 0, devices: 0 };
      const rule = notificationRuleIdOf(subject);
      const { notifications: rules } = await this.panel.settings();
      const r = rule && notificationRule(rules, rule);
      if (r && (!r.on || !r.sound)) return { sent: 0, devices: 0 };
      if (!teenIsTold(subject)) {
        const members = await Promise.all(userIds.map((id) => this.panel.member(id)));
        userIds = userIds.filter((_, i) => members[i]?.audience !== 'teen');
        if (!userIds.length) return { sent: 0, devices: 0 };
      }
    }
    /** The safety of the account: nothing switches it off. */
    const always = onNetwork && category === 'security';
    // Calls only ring closed apps for people who have Call notifications.
    if (category === 'calls' || category === 'missed_calls') {
      const have = await this.entitlements.withFeature(tenantId, userIds, 'calls.notifications');
      userIds = userIds.filter((id) => have.has(id));
      if (!userIds.length) return { sent: 0, devices: 0 };
    }
    const people = await this.audience(tenantId, userIds);
    const ctxFor = new Map<string, Omit<PushContext, 'showPreviews'>>();
    const at = new Date();
    for (const userId of new Set(userIds)) {
      const a = people.get(userId);
      if (!a) continue;
      const priorityPerson =
        always ||
        !!subject.urgent ||
        (!!subject.actorId && a.prefs.priorityUserIds.includes(subject.actorId));
      const priority = priorityPerson || (category === 'calls' && a.prefs.callsBypassDnd);
      const cat = a.prefs.categories[category];
      if (!opts.force) {
        if (!cat.push && !always) continue;
        if (a.dnd && !priority) continue;
        // Notification studio: people you hid, temporary mute and your quiet periods.
        if (
          !priorityPerson &&
          subject.actorId &&
          a.prefs.content.hiddenSenderIds.includes(subject.actorId)
        )
          continue;
        if (!priorityPerson && muteCovers(a.prefs, category) && isMutedNow(a.prefs, at)) continue;
        if (
          !priorityPerson &&
          !subject.repeat &&
          cat.priority !== 'high' &&
          !(await this.frequencyAllows(
            tenantId,
            userId,
            a.prefs,
            category,
            subject.groupKey ?? subject.actorId ?? '-',
          ))
        )
          continue;
      }
      const quiet =
        !opts.force &&
        ((cat.priority === 'low' && !priority) ||
          (onNetwork &&
            !subject.repeat &&
            !!subject.groupKey &&
            (category === 'messages' || category === 'groups') &&
            !(await this.firstOfChat(tenantId, userId, subject.groupKey))));
      ctxFor.set(userId, {
        category,
        tone: quiet ? null : toneFor(a.prefs, category),
        priority: priority || cat.priority === 'high',
        quiet,
        previewMode: previewModeFor(a.prefs, category, {
          push: true,
          isGroup: category === 'groups',
        }),
      });
    }
    if (ctxFor.size === 0) return { sent: 0, devices: 0 };
    const t = this.db.for(tenantId);
    const devices = (
      await t.devices
        .find({
          userId: { $in: [...ctxFor.keys()] },
          revokedAt: null,
          'push.token': { $exists: true },
          ...(opts.onlySessionId ? { _id: opts.onlySessionId } : {}),
        })
        .toArray()
    ).filter((d) => d.push && provider.accepts(d.push.provider));
    if (devices.length === 0) return { sent: 0, devices: 0, error: 'no-device' };
    const space = (await this.network.isNetwork(tenantId)) ? 'network' : 'work';
    const live = new Map<string, Set<string>>();
    const messages: PushMessage[] = [];
    for (const d of devices) {
      const base = ctxFor.get(d.userId)!;
      if (!opts.force && d.push!.platform !== 'web') {
        if (!live.has(d.userId))
          live.set(d.userId, await this.realtime.liveSessions(tenantId, d.userId));
        // The app is open on this phone: it already shows it in real time.
        if (live.get(d.userId)!.has(d._id)) continue;
      }
      const prefs = people.get(d.userId)!.prefs;
      const mode: NotificationPreviewMode = provider.showPreviewsFor(d.push!.provider)
        ? (base.previewMode ?? 'full')
        : 'sender';
      const c: PushContext = {
        ...base,
        previewMode: mode,
        showPreviews: prefs.showPreviews && (mode === 'full' || mode === 'short'),
      };
      const built = build(d, c);
      if (!built) continue;
      // Notification studio → Content: how much it says outside the app. Calls, meetings and
      // reminders keep their own wording (who is calling, when the meeting starts).
      const m =
        built.call || KEEPS_TEXT.has(c.category)
          ? built
          : {
              ...built,
              ...shapePreview(
                mode,
                { category: c.category, title: built.title, body: built.body },
                prefs.content,
              ),
            };
      messages.push(
        forProvider(
          {
            ...m,
            token: d.push!.token,
            data: {
              ...m.data,
              category: c.category,
              sound: c.tone,
              space,
              ...(c.priority ? { priority: true } : {}),
              ...(prefs.vibrate && prefs.categories[c.category].vibrate && !c.quiet
                ? {}
                : { vibrate: false }),
              ...(c.quiet ? { quiet: true } : {}),
            },
            urgent: !LOW_URGENCY.has(c.category) && !c.quiet,
            ...(m.call
              ? {}
              : {
                  sound: {
                    file: c.tone ? toneSoundFile(c.tone) : null,
                    channelId: pushChannelFor(c.tone),
                  },
                }),
          },
          d.push!.provider,
          d.push!.platform,
        ),
      );
    }
    if (!messages.length) return { sent: 0, devices: devices.length };
    const { invalidTokens, failed = [] } = await provider.send(messages);
    if (invalidTokens.length)
      await t.devices.updateMany(
        { 'push.token': { $in: invalidTokens } },
        { $set: { push: null } },
      );
    // Remember how each device fared, so Settings → Notifications can say "last delivered 2 min
    // ago" or why it failed.
    const now = new Date();
    const bad = new Set([...invalidTokens, ...failed.map((f) => f.token)]);
    const ok = messages.map((m) => m.token).filter((tk) => !bad.has(tk));
    if (ok.length)
      await t.devices.updateMany(
        { 'push.token': { $in: ok } },
        { $set: { 'push.lastSentAt': now, 'push.lastError': null } },
      );
    for (const f of failed)
      await t.devices.updateMany(
        { 'push.token': f.token },
        { $set: { 'push.lastError': f.error.slice(0, 300), 'push.lastErrorAt': now } },
      );
    const byUser = new Map<string, { web: number; phone: number }>();
    const okSet = new Set(ok);
    for (const d of devices) {
      if (!okSet.has(d.push!.token)) continue;
      const row = byUser.get(d.userId) ?? { web: 0, phone: 0 };
      if (d.push!.platform === 'web') row.web++;
      else row.phone++;
      byUser.set(d.userId, row);
    }
    return {
      sent: ok.length,
      devices: devices.length,
      byUser,
      ...(ok.length === 0 && failed.length ? { error: 'failed', reason: failed[0]!.error } : {}),
    };
  }

  /**
   * Incoming-call push for invitees. Phones with the app open already got `call:ringing`;
   * browsers always get it (the service worker skips it when a tab is in front). Members who
   * set the conversation to 'none' are not rung by push.
   */
  async pushCallRinging(
    tenantId: string,
    call: CallDoc,
    conversation: ConversationDoc,
    inviteeIds: string[],
    expiresAt: Date,
    ring: { kind: 'business' | 'personal'; group: boolean } = { kind: 'business', group: false },
    /** Per person: a signed token their browser sends back to confirm it is ringing. */
    ackFor?: (userId: string) => string,
  ): Promise<DeliverResult | null> {
    if (inviteeIds.length === 0) return null;
    const t = this.db.for(tenantId);
    const muted = new Set(
      (
        await t.conversation_members
          .find(
            { conversationId: conversation._id, userId: { $in: inviteeIds }, notifyLevel: 'none' },
            { projection: { userId: 1 } },
          )
          .toArray()
      ).map((m) => m.userId),
    );
    const targets = inviteeIds.filter((id) => !muted.has(id));
    if (!targets.length) return null;
    const caller = await t.users.findOne(
      { _id: call.startedBy },
      { projection: { displayName: 1 } },
    );
    const callerName = caller?.displayName ?? 'Someone';
    const what = call.media === 'video' ? 'video call' : 'voice call';
    const body =
      conversation.kind === 'dm'
        ? `Incoming ${what}`
        : `${what[0]!.toUpperCase()}${what.slice(1)} in ${conversation.kind === 'group' ? (conversation.name ?? 'a group') : `#${conversation.name ?? 'channel'}`}`;
    return this.deliver(tenantId, targets, { type: 'call', actorId: call.startedBy }, (d) => {
      const data: CallPushData = {
        type: 'call',
        callId: call._id,
        conversationId: conversation._id,
        media: call.media,
        callerId: call.startedBy,
        expiresAt: expiresAt.toISOString(),
        kind: ring.kind,
        group: ring.group ? '1' : '0',
      };
      const ttlSeconds = Math.round((expiresAt.getTime() - Date.now()) / 1000);
      if (ttlSeconds <= 0) return null;
      const ack = ackFor?.(d.userId);
      return {
        title: callerName,
        body,
        data: { ...data, ...(ack ? { ack } : {}) },
        call: { ttlSeconds },
      };
    });
  }

  /** People in do-not-disturb right now (manual or scheduled). */
  async inDnd(tenantId: string, userIds: string[]): Promise<Set<string>> {
    if (!userIds.length) return new Set();
    const rows = await this.db
      .for(tenantId)
      .users.find(
        {
          _id: { $in: userIds },
          $or: [{ userStatus: { $ne: null } }, { 'dndSchedule.enabled': true }],
        },
        { projection: { userStatus: 1, dndSchedule: 1 } },
      )
      .toArray();
    const now = new Date();
    return new Set(rows.filter((u) => isDnd(u, now)).map((u) => u._id));
  }

  /**
   * Generic push to people's devices (meeting invites and reminders, missed calls, support
   * replies, network and post activity...). `data.type` and `data.kind` pick the settings
   * category; `actorId` lets priority people through do not disturb.
   */
  async pushToUsers(
    tenantId: string,
    userIds: string[],
    title: string,
    body: string,
    data: Record<string, unknown>,
    opts: {
      actorId?: string | null;
      category?: NotificationCategory;
      /** Extra push data for one person (their own notification id). */
      dataFor?: (userId: string) => Record<string, unknown>;
      urgent?: boolean;
    } = {},
  ): Promise<void> {
    await this.deliver(
      tenantId,
      userIds,
      {
        category: opts.category ?? null,
        type: typeof data.type === 'string' ? data.type : null,
        kind: typeof data.kind === 'string' ? (data.kind as NotificationSubject['kind']) : null,
        key: typeof data.roomId === 'string' ? data.roomId : null,
        actorId: opts.actorId ?? (typeof data.actorId === 'string' ? data.actorId : null),
        urgent: opts.urgent,
      },
      (d, c) => ({
        title,
        // Without previews, keep the headline only (who did it, or the meeting's name).
        body: c.showPreviews ? body : genericBody(c.category, body),
        data: opts.dataFor ? { ...data, ...opts.dataFor(d.userId) } : data,
      }),
    );
  }

  /**
   * "Send a test notification": pushes to the caller's own device (this browser or phone by
   * default), ignoring do not disturb and the open-app check, so people can hear and see what
   * a notification looks like when SampConnect is closed.
   */
  async testPush(
    ctx: TenantContext,
    category: NotificationCategory,
    allDevices: boolean,
  ): Promise<DeliverResult> {
    return this.deliver(
      ctx.tenantId,
      [ctx.userId],
      { category },
      () => ({
        title: TEST_TITLE[category],
        body: `Test: ${TEST_TEXT[category]}. Notifications reach you even when SampConnect is closed.`,
        // A tag per category, so testing every type shows each one instead of replacing it.
        data: { type: 'test', test: true, category, tag: `test-${category}` },
      }),
      { force: true, ...(allDevices ? {} : { onlySessionId: ctx.sessionId }) },
    );
  }

  /**
   * Tests for Settings → Notifications: one category or every one (a second apart), now or
   * after a delay so people can close SampConnect or lock their phone first. Checks there is
   * something to send to before scheduling, and answers at once.
   */
  async scheduleTest(
    ctx: TenantContext,
    categories: NotificationCategory[],
    allDevices: boolean,
    delaySeconds: number,
  ): Promise<DeliverResult & { scheduled?: string }> {
    if (delaySeconds === 0 && categories.length === 1)
      return this.testPush(ctx, categories[0]!, allDevices);
    const provider = await this.pushProviders.forTenant(ctx.tenantId);
    if (provider.name === null) return { sent: 0, devices: 0, error: 'no-provider' };
    const devices = (
      await this.db
        .for(ctx.tenantId)
        .devices.find({
          userId: ctx.userId,
          revokedAt: null,
          'push.token': { $exists: true },
          ...(allDevices ? {} : { _id: ctx.sessionId }),
        })
        .toArray()
    ).filter((d) => d.push && provider.accepts(d.push.provider)).length;
    if (!devices) return { sent: 0, devices: 0, error: 'no-device' };
    const at = new Date(Date.now() + delaySeconds * 1000);
    const run = async () => {
      for (const [i, c] of categories.entries()) {
        if (i) await new Promise((r) => setTimeout(r, TEST_GAP_MS));
        await this.testPush(ctx, c, allDevices).catch((e) =>
          this.log.warn(`test push failed: ${String(e)}`),
        );
      }
    };
    setTimeout(() => void run(), delaySeconds * 1000).unref?.();
    return { sent: 0, devices, scheduled: at.toISOString() };
  }

  /**
   * Notifies chosen people about a server-posted card (module alerts, task assignments,
   * approval requests): in-app notification, live event and push. Respects each person's
   * notify level ('none' mutes, 'mentions' still gets these since they're addressed to them).
   * Idempotent per user and message.
   */
  async notifyAbout(
    tenantId: string,
    message: Pick<MessageDoc, '_id' | 'conversationId' | 'senderId' | 'content' | 'attachments'>,
    userIds: string[],
    kind: 'alert' | 'task' | 'approval',
    pushTitle: string,
    opts: { category?: NotificationCategory } = {},
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const members = await t.conversation_members
      .find(
        { conversationId: message.conversationId, userId: { $in: userIds } },
        { projection: { userId: 1, notifyLevel: 1 } },
      )
      .toArray();
    const targets = members
      .filter((m) => m.userId !== message.senderId && (m.notifyLevel ?? 'all') !== 'none')
      .map((m) => m.userId);
    if (!targets.length) return;
    const preview = previewOf(message);
    const now = new Date();
    const created: NotificationDoc[] = [];
    for (const userId of targets) {
      try {
        created.push(
          await t.notifications.insertOne({
            userId,
            kind,
            conversationId: message.conversationId,
            messageId: message._id,
            actorId: message.senderId,
            preview,
            createdAt: now,
            readAt: null,
          }),
        );
      } catch (e) {
        if (e instanceof MongoServerError && e.code === 11000) continue;
        throw e;
      }
    }
    for (const d of created) await this.tell(tenantId, d);
    void (async () => {
      for (const d of created) {
        const unreadCount = await t.notifications.countDocuments({
          userId: d.userId,
          readAt: null,
        });
        const data: PushData = {
          type: 'message',
          conversationId: message.conversationId,
          messageId: message._id,
          kind,
          notificationId: d._id,
          unreadCount,
        };
        await this.pushToUsers(tenantId, [d.userId], pushTitle, preview, { ...data }, opts);
      }
    })().catch((e) => this.log.warn(`push failed for ${message._id}: ${String(e)}`));
  }

  /**
   * Temporary messages (docs/temporary-messages.md): "Maria opened your view-once photo", "Your
   * timed video expired". One notification per person per message, updated as it changes (the
   * index allows one per message), never with the content. In-app, live and push (Messages).
   */
  async notifyTemporary(
    tenantId: string,
    input: {
      userId: string;
      actorId: string;
      conversationId: string;
      messageId: string;
      text: string;
      pushTitle: string;
    },
  ): Promise<void> {
    if (input.userId === input.actorId) return;
    const t = this.db.for(tenantId);
    const member = await t.conversation_members.findOne(
      { conversationId: input.conversationId, userId: input.userId },
      { projection: { notifyLevel: 1 } },
    );
    if (!member || (member.notifyLevel ?? 'all') === 'none') return;
    const now = new Date();
    const doc = await t.notifications.findOneAndUpdate(
      { userId: input.userId, messageId: input.messageId },
      {
        $set: {
          kind: 'alert',
          conversationId: input.conversationId,
          actorId: input.actorId,
          preview: input.text,
          createdAt: now,
          readAt: null,
          doneAt: null,
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (!doc) return;
    await this.tell(tenantId, doc);
    const unreadCount = await t.notifications.countDocuments({
      userId: input.userId,
      readAt: null,
    });
    const data: PushData = {
      type: 'message',
      conversationId: input.conversationId,
      messageId: input.messageId,
      kind: 'alert',
      notificationId: doc._id,
      unreadCount,
    };
    await this.pushToUsers(
      tenantId,
      [input.userId],
      input.pushTitle,
      input.text,
      { ...data },
      {
        actorId: input.actorId,
        category: 'messages',
      },
    );
  }

  /**
   * Loop components (docs/loop-components.md): one notification per person and component,
   * replaced as things happen (edits, ticked items, votes, assignments, due dates, closing), so
   * a busy component never floods the bell. In-app (live) and push, category Loop components.
   * Respects the chat's notify level; never notifies the actor.
   */
  async notifyLoop(
    tenantId: string,
    input: {
      userIds: string[];
      actorId: string | null;
      conversationId: string;
      messageId: string;
      kind: 'loop_update' | 'loop_assigned' | 'loop_due' | 'loop_closed';
      text: string;
      pushTitle: string;
    },
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const wanted = [...new Set(input.userIds)].filter((u) => u !== input.actorId);
    if (!wanted.length) return;
    const members = await t.conversation_members
      .find(
        { conversationId: input.conversationId, userId: { $in: wanted } },
        { projection: { userId: 1, notifyLevel: 1 } },
      )
      .toArray();
    const preview = input.text.replace(/\s+/g, ' ').trim().slice(0, NOTIFICATION_PREVIEW_LENGTH);
    const now = new Date();
    for (const m of members) {
      // Muted chats stay quiet, except for things that are yours to do.
      const level = m.notifyLevel ?? 'all';
      if (level === 'none' && input.kind !== 'loop_assigned' && input.kind !== 'loop_due') continue;
      const doc = await t.notifications.findOneAndUpdate(
        { userId: m.userId, messageId: input.messageId },
        {
          $set: {
            kind: input.kind,
            conversationId: input.conversationId,
            actorId: input.actorId ?? m.userId,
            preview,
            createdAt: now,
            readAt: null,
            doneAt: null,
          },
        } as never,
        { upsert: true, returnDocument: 'after' },
      );
      if (!doc) continue;
      if (!(await this.tell(tenantId, doc))) continue;
      const unreadCount = await t.notifications.countDocuments({ userId: m.userId, readAt: null });
      // Opens like a message notification (the chat, at the component).
      const data: PushData = {
        type: 'message',
        conversationId: input.conversationId,
        messageId: input.messageId,
        kind: input.kind,
        notificationId: doc._id,
        unreadCount,
      };
      await this.pushToUsers(
        tenantId,
        [m.userId],
        input.pushTitle,
        preview,
        { ...data, tag: `loop-${input.messageId}` },
        {
          actorId: input.actorId,
          category: 'loop',
        },
      );
    }
  }

  /**
   * Work sections (docs/notifications.md → Work sections): something was given to people, or
   * something they are part of changed. In-app notification that opens the item, live event and
   * push. `headline` is what the actor did, said after their name everywhere. With `cards`, it
   * belongs to the card in that person's chat. Never notifies the actor, except reminders.
   */
  async notifyWork(
    tenantId: string,
    input: {
      userIds: string[];
      actorId: string;
      kind:
        | 'task'
        | 'approval'
        | 'mention'
        | 'reminder'
        | 'work_shared'
        | 'work_update'
        | 'knowledge_shared'
        | 'knowledge_comment';
      headline: string;
      /** Replaces "<name> <headline>" as the push title. */
      pushTitle?: string;
      preview: string;
      conversationId?: string | null;
      /** Each person's card, when one was posted in a chat they can read. */
      cards?: Map<string, { conversationId: string; messageId: string }>;
    } & WorkRefs,
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const targets = [...new Set(input.userIds)].filter(
      (u) => u !== input.actorId || input.kind === 'reminder',
    );
    if (!targets.length) return;
    const actor = await t.users.findOne({ _id: input.actorId }, { projection: { displayName: 1 } });
    const title = input.pushTitle ?? `${actor?.displayName ?? 'Someone'} ${input.headline}`;
    const preview = input.preview.replace(/\s+/g, ' ').trim().slice(0, NOTIFICATION_PREVIEW_LENGTH);
    const refs = workRefsOf(input);
    const now = new Date();
    for (const userId of targets) {
      const card = input.cards?.get(userId);
      // One per person and card: asking again takes the earlier one's place.
      if (card) await t.notifications.deleteMany({ userId, messageId: card.messageId });
      const d = await t.notifications.insertOne({
        userId,
        kind: input.kind,
        conversationId: card?.conversationId ?? input.conversationId ?? null,
        // No message: a fresh id keeps the (user, message) uniqueness of other kinds intact.
        messageId: card?.messageId ?? newId(),
        actorId: input.actorId,
        ...refs,
        headline: input.headline,
        preview,
        createdAt: now,
        readAt: null,
      });
      if (!(await this.tell(tenantId, d))) continue;
      void this.pushToUsers(
        tenantId,
        [userId],
        title,
        preview,
        {
          type: 'work',
          kind: input.kind,
          notificationId: d._id,
          messageId: d.messageId,
          actorId: input.actorId,
          ...refs,
          // Nothing of its own to open (minutes): the card in the chat.
          ...(card && !Object.keys(refs).length ? { conversationId: card.conversationId } : {}),
        },
        { actorId: input.actorId },
      ).catch((e) => this.log.warn(`work push failed: ${String(e)}`));
    }
  }

  /**
   * A call note's follow-up reminder came due (docs/call-records.md → Notes): in-app
   * notification that opens the call's record, live event and push. Only the note's author.
   */
  async notifyCallNote(
    tenantId: string,
    input: {
      userId: string;
      recordId: string;
      conversationId: string;
      title: string;
      preview: string;
    },
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const preview = input.preview.replace(/\s+/g, ' ').trim().slice(0, NOTIFICATION_PREVIEW_LENGTH);
    const d = await t.notifications.insertOne({
      userId: input.userId,
      kind: 'reminder',
      conversationId: input.conversationId,
      messageId: newId(),
      actorId: input.userId,
      callRecordId: input.recordId,
      preview,
      createdAt: new Date(),
      readAt: null,
    });
    await this.tell(tenantId, d);
    void this.pushToUsers(tenantId, [input.userId], input.title, preview, {
      type: 'work',
      kind: 'reminder',
      notificationId: d._id,
      messageId: d.messageId,
      actorId: input.userId,
      callRecordId: input.recordId,
    }).catch((e) => this.log.warn(`call note push failed: ${String(e)}`));
  }

  /**
   * Storage warnings, backup reminders and documents that run out (docs/vault.md), for one
   * person. One per kind and subject: a newer one replaces it.
   */
  async notifyVault(
    tenantId: string,
    input: {
      userId: string;
      kind: 'storage_alert' | 'vault_backup' | 'vault_expiry';
      /** The file a vault_expiry is about; other kinds have one notification per person. */
      attachmentId?: string;
      title: string;
      preview: string;
    },
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const preview = input.preview.replace(/\s+/g, ' ').trim().slice(0, NOTIFICATION_PREVIEW_LENGTH);
    await t.notifications.deleteMany({
      userId: input.userId,
      kind: input.kind,
      ...(input.attachmentId ? { messageId: input.attachmentId } : {}),
    });
    const d = await t.notifications.insertOne({
      userId: input.userId,
      kind: input.kind,
      conversationId: null,
      messageId: input.attachmentId ?? newId(),
      actorId: input.userId,
      preview,
      createdAt: new Date(),
      readAt: null,
    });
    await this.tell(tenantId, d);
    void this.pushToUsers(tenantId, [input.userId], input.title, preview, {
      type: 'vault',
      kind: input.kind,
      notificationId: d._id,
      messageId: d.messageId,
      actorId: input.userId,
      tag: `${input.kind}-${input.attachmentId ?? 'me'}`,
    }).catch((e) => this.log.warn(`vault push failed: ${String(e)}`));
  }

  /**
   * Business → Automation "Notify the team" step (docs/automation.md): in-app notification that
   * opens the CRM contact, live event and push. `actorId` is the person who made the workflow.
   */
  async notifyBusiness(
    tenantId: string,
    input: {
      userIds: string[];
      /** The person of the team, or the client (`client`) who did it. */
      actorId: string;
      /** Said as "<name> <does>" everywhere. */
      client?: { name: string; does: string };
      contactId?: string;
      inboxConversationId?: string;
      orderId?: string;
      bookingId?: string;
      /** "support:<ticket>": the section and what to open there. */
      target?: string;
      title: string;
      preview: string;
    },
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const preview = input.preview.replace(/\s+/g, ' ').trim().slice(0, NOTIFICATION_PREVIEW_LENGTH);
    const now = new Date();
    const about = {
      ...(input.contactId ? { crmContactId: input.contactId } : {}),
      ...(input.orderId ? { shopOrderId: input.orderId } : {}),
      ...(input.bookingId ? { serviceBookingId: input.bookingId } : {}),
      ...(input.target ? { businessTarget: input.target } : {}),
      ...(input.inboxConversationId ? { inboxConversationId: input.inboxConversationId } : {}),
    };
    for (const userId of [...new Set(input.userIds)]) {
      const d = await t.notifications.insertOne({
        userId,
        kind: 'business_alert',
        conversationId: null,
        messageId: newId(),
        actorId: input.actorId,
        ...(input.client
          ? { actorName: input.client.name, headline: input.client.does }
          : input.inboxConversationId
            ? { headline: 'gave you a conversation' }
            : {}),
        ...about,
        preview,
        createdAt: now,
        readAt: null,
      });
      if (!(await this.tell(tenantId, d))) continue;
      void this.pushToUsers(tenantId, [userId], input.title, preview, {
        type: 'business',
        kind: 'business_alert',
        notificationId: d._id,
        messageId: d.messageId,
        actorId: input.actorId,
        ...about,
      }).catch((e) => this.log.warn(`business push failed: ${String(e)}`));
    }
  }

  /**
   * Plan expiry (docs/plan-expiry.md): a stage of the organization's plan (reminder, ended, locked, renewed, or a
   * message from SampConnect). In-app, live and a push, to each person once per `key`.
   */
  async notifyPlanExpiry(
    tenantId: string,
    userIds: string[],
    key: string,
    title: string,
    text: string,
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const preview = `${title}. ${text}`.replace(/\s+/g, ' ').slice(0, NOTIFICATION_PREVIEW_LENGTH);
    const told: string[] = [];
    for (const userId of userIds) {
      if (
        await t.notifications.findOne(
          { userId, kind: 'plan_expiry', messageId: key },
          { projection: { _id: 1 } },
        )
      )
        continue;
      const d = await t.notifications.insertOne({
        userId,
        kind: 'plan_expiry',
        conversationId: null,
        messageId: key,
        actorId: userId,
        preview,
        createdAt: new Date(),
        readAt: null,
      });
      if (await this.tell(tenantId, d)) told.push(userId);
    }
    if (told.length)
      await this.pushToUsers(tenantId, told, title, text.slice(0, NOTIFICATION_PREVIEW_LENGTH), {
        type: 'security',
        kind: 'plan_expiry',
        messageId: key,
      }).catch((e) => this.log.warn(`plan expiry push failed: ${String(e)}`));
  }

  /**
   * Your account signed in on a new device (docs/sign-in.md): in-app, live and a push to your
   * other devices (the new one has no push yet). One per session.
   */
  async notifyNewDevice(
    tenantId: string,
    input: { userId: string; sessionId: string; deviceName: string },
  ): Promise<void> {
    const preview = `${input.deviceName}. If this wasn’t you, sign it out and change your password.`
      .replace(/\s+/g, ' ')
      .slice(0, NOTIFICATION_PREVIEW_LENGTH);
    const d = await this.db.for(tenantId).notifications.insertOne({
      userId: input.userId,
      kind: 'security_sign_in',
      conversationId: null,
      messageId: input.sessionId,
      actorId: input.userId,
      preview,
      createdAt: new Date(),
      readAt: null,
    });
    await this.tell(tenantId, d);
    await this.pushToUsers(tenantId, [input.userId], 'New sign-in to your account', preview, {
      type: 'security',
      kind: 'security_sign_in',
      notificationId: d._id,
      messageId: d.messageId,
      actorId: input.userId,
    });
  }

  /**
   * Security (docs/security.md): a held file or link of yours was decided, or, for the people who
   * decide, one waits. One per incident, replaced as it moves on.
   */
  async notifySecurity(
    tenantId: string,
    userIds: string[],
    input: { incidentId: string; headline: string; preview: string; admin: boolean },
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const preview = input.preview.replace(/\s+/g, ' ').slice(0, NOTIFICATION_PREVIEW_LENGTH);
    const kind = input.admin ? 'security_incident' : 'security_result';
    const messageId = `sec:${input.incidentId}`;
    for (const userId of new Set(userIds)) {
      await t.notifications.deleteMany({ userId, messageId });
      const d = await t.notifications.insertOne({
        userId,
        kind,
        conversationId: null,
        messageId,
        actorId: userId,
        headline: input.headline,
        preview,
        createdAt: new Date(),
        readAt: null,
      });
      if (!(await this.tell(tenantId, d))) continue;
      await this.pushToUsers(tenantId, [userId], input.headline, preview, {
        type: 'security',
        kind,
        notificationId: d._id,
        messageId,
        actorId: userId,
      });
    }
  }

  /**
   * A "Remind me" came due: it points at the message itself (in-app, live event, push). Asked for
   * by the person, so a muted chat still reminds; do-not-disturb holds the push as for any message.
   */
  async notifyReminder(
    tenantId: string,
    about: Pick<MessageDoc, '_id' | 'conversationId'>,
    userId: string,
    preview: string,
  ): Promise<void> {
    const t = this.db.for(tenantId);
    // One notification per message: the reminder takes the place of the one from when it arrived.
    await t.notifications.deleteMany({ userId, messageId: about._id });
    let d: NotificationDoc;
    try {
      d = await t.notifications.insertOne({
        userId,
        kind: 'reminder',
        conversationId: about.conversationId,
        messageId: about._id,
        actorId: userId,
        preview: preview.slice(0, NOTIFICATION_PREVIEW_LENGTH),
        createdAt: new Date(),
        readAt: null,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return;
      throw e;
    }
    if (!(await this.tell(tenantId, d))) return;
    const unreadCount = await t.notifications.countDocuments({ userId, readAt: null });
    const data: PushData = {
      type: 'message',
      conversationId: about.conversationId,
      messageId: about._id,
      kind: 'reminder',
      notificationId: d._id,
      unreadCount,
    };
    void this.pushToUsers(tenantId, [userId], 'Reminder', preview, { ...data }).catch((e) =>
      this.log.warn(`reminder push failed for ${about._id}: ${String(e)}`),
    );
  }

  /**
   * A SampConnect Network event for one person (issue #143): a connection request, an accepted
   * request or a new follower. In-app notification, live event and push. `targetId` (the
   * request or follow) makes it idempotent: the same event never notifies twice.
   */
  async notifyNetwork(
    tenantId: string,
    userId: string,
    kind:
      | 'request'
      | 'connected'
      | 'request_cancelled'
      | 'connection_removed'
      | 'follow'
      | 'follow_request'
      | 'follow_accepted'
      | 'invite_joined'
      | 'prospect_reminder'
      | StreakSocialKind
      | import('@sampledge/contracts').PostNotificationKind,
    actor: { userId: string; displayName: string; avatarUrl?: string | null },
    targetId: string,
    preview: string,
    pushBody: string,
    extra: { postId?: string; self?: boolean } = {},
  ): Promise<void> {
    const actorId = actor.userId;
    if (userId === actorId && !extra.self) return;
    if (!(await this.panel.notified(tenantId, [userId], kind)).length) return;
    const t = this.db.for(tenantId);
    let d: NotificationDoc;
    try {
      d = await t.notifications.insertOne({
        userId,
        kind,
        conversationId: null,
        messageId: targetId,
        actorId,
        actorName: actor.displayName,
        actorAvatarUrl: actor.avatarUrl ?? null,
        ...(extra.postId ? { postId: extra.postId } : {}),
        preview: preview.slice(0, NOTIFICATION_PREVIEW_LENGTH),
        createdAt: new Date(),
        readAt: null,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return;
      throw e;
    }
    if (!(await this.tell(tenantId, d))) return;
    // Several people ask: one notification says so, instead of one for each.
    const more =
      kind === 'request'
        ? (await t.notifications.countDocuments({ userId, kind, readAt: null, doneAt: null })) - 1
        : 0;
    const title = more > 0 ? `${actor.displayName} and ${more} more` : actor.displayName;
    void this.pushToUsers(tenantId, [userId], title, more > 0 ? 'Want to connect' : pushBody, {
      type: 'network',
      kind,
      ...(kind === 'request' ? { tag: 'network-requests' } : {}),
      notificationId: d._id,
      messageId: targetId,
      actorId,
      ...(extra.postId ? { postId: extra.postId } : {}),
    }).catch((e) => this.log.warn(`network push failed: ${String(e)}`));
  }

  /**
   * Status events: someone you can see posted a status (kind `status`, one per status), or
   * someone liked, reacted to or commented on yours. `key` makes it idempotent and lets a
   * later change (a like turning into a 🔥) replace the earlier notification instead of adding
   * one. Callers only pass people allowed to see the status, so nothing leaks to others.
   */
  async notifyStatus(
    userIds: string[],
    kind: 'status' | 'status_like' | 'status_comment',
    actor: { userId: string; displayName: string; avatarUrl?: string | null },
    statusId: string,
    key: string,
    preview: string,
    pushBody: string,
  ): Promise<void> {
    const tenantId = await this.network.id();
    const t = this.db.for(tenantId);
    const now = new Date();
    for (const userId of new Set(await this.panel.notified(tenantId, userIds, kind))) {
      if (userId === actor.userId) continue;
      // Replace any earlier one, so the newest version sits at the top of the inbox.
      await t.notifications.deleteMany({ userId, messageId: key });
      let d: NotificationDoc;
      try {
        d = await t.notifications.insertOne({
          userId,
          kind,
          conversationId: null,
          messageId: key,
          actorId: actor.userId,
          actorName: actor.displayName,
          actorAvatarUrl: actor.avatarUrl ?? null,
          statusId,
          preview: preview.slice(0, NOTIFICATION_PREVIEW_LENGTH),
          createdAt: now,
          readAt: null,
        });
      } catch (e) {
        if (e instanceof MongoServerError && e.code === 11000) continue;
        throw e;
      }
      if (!(await this.tell(tenantId, d))) continue;
      void this.pushToUsers(tenantId, [userId], actor.displayName, pushBody, {
        type: 'network',
        kind,
        notificationId: d._id,
        statusId,
        actorId: actor.userId,
      }).catch((e) => this.log.warn(`status push failed: ${String(e)}`));
    }
  }

  /**
   * Status duration reminders to the author (docs/network.md → Duration and countdown): one per
   * status and kind, replaced, never to anyone else. The caller checks the author's switches.
   */
  async notifyStatusOwner(
    userId: string,
    kind: 'status_expiring' | 'status_expired' | 'status_duration' | 'status_removed',
    me: { userId: string; displayName: string; avatarUrl?: string | null },
    statusId: string,
    title: string,
    preview: string,
  ): Promise<void> {
    const tenantId = await this.network.id();
    const t = this.db.for(tenantId);
    const key = `${kind}.${statusId}`;
    // The reminder before is no longer news once it has ended (and vice versa).
    await t.notifications.deleteMany({
      userId,
      statusId,
      kind: { $in: ['status_expiring', 'status_expired', 'status_duration'] },
    } as never);
    let d: NotificationDoc;
    try {
      d = await t.notifications.insertOne({
        userId,
        kind,
        conversationId: null,
        messageId: key,
        actorId: me.userId,
        // Reads "Your status ends in 30 minutes" in every app's list (actor + verb).
        actorName: 'Your status',
        actorAvatarUrl: me.avatarUrl ?? null,
        statusId,
        preview: preview.slice(0, NOTIFICATION_PREVIEW_LENGTH),
        createdAt: new Date(),
        readAt: null,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return;
      throw e;
    }
    if (!(await this.tell(tenantId, d))) return;
    void this.pushToUsers(tenantId, [userId], title, preview, {
      type: 'network',
      kind,
      notificationId: d._id,
      statusId,
      actorId: me.userId,
    }).catch((e) => this.log.warn(`status reminder push failed: ${String(e)}`));
  }

  /** A status (or a like or comment on it) went away: its notifications go too. */
  async removeStatusNotifications(filter: {
    statusId?: string;
    messageId?: string;
    kind?: NotificationDoc['kind'];
  }) {
    const tenantId = await this.network.id();
    const t = this.db.for(tenantId);
    const rows = await t.notifications
      .find(filter as never, { projection: { userId: 1, readAt: 1 } })
      .toArray();
    if (rows.length === 0) return;
    await t.notifications.deleteMany(filter as never);
    for (const userId of new Set(rows.filter((r) => !r.readAt).map((r) => r.userId))) {
      const unreadCount = await this.unreadCount({ tenantId, userId } as TenantContext);
      this.realtime.toUser(tenantId, userId, 'notification:read', { unreadCount });
    }
  }

  /**
   * A network request was answered: its "wants to connect" notification is no longer new, and
   * no longer asks anything of you (it leaves Home and the active list).
   */
  async markNetworkTargetRead(userId: string, targetId: string): Promise<void> {
    const tenantId = await this.network.id();
    await this.complete(tenantId, { userId, messageId: targetId, conversationId: null });
  }

  /**
   * The notifications matching `filter` were dealt with: you did what they asked (wished the
   * birthday, finished the task, decided the approval, answered the request). They become read
   * and done, so they leave Home and the active list on every device, and stay in history.
   * Every owner's devices refresh through `notification:read`. Idempotent.
   */
  async complete(
    tenantId: string,
    filter: {
      userId?: string | { $in: string[] } | { $nin: string[] };
      messageId?: string | { $in: string[] };
      /** Tasks & Approvals notifications without a chat card (docs/work.md). */
      taskId?: string;
      approvalId?: string;
      calendarEventId?: string;
      actorId?: string;
      conversationId?: null;
      kind?: NotificationKind | { $in: NotificationKind[] };
      _id?: { $in: string[] };
    },
    now = new Date(),
  ): Promise<number> {
    const t = this.db.for(tenantId);
    const q = { ...filter, doneAt: { $in: [null, undefined] } } as never;
    const rows = await t.notifications.find(q, { projection: { userId: 1 } }).toArray();
    if (rows.length === 0) return 0;
    await t.notifications.updateMany({ _id: { $in: rows.map((r) => r._id) } } as never, {
      $set: { doneAt: now },
    });
    await t.notifications.updateMany(
      { _id: { $in: rows.map((r) => r._id) }, readAt: null } as never,
      { $set: { readAt: now } },
    );
    for (const userId of new Set(rows.map((r) => r.userId))) {
      const unreadCount = await this.unreadCount({ tenantId, userId } as TenantContext);
      this.realtime.toUser(tenantId, userId, 'notification:read', { unreadCount });
    }
    return rows.length;
  }

  /** POST /v1/notifications/done: you dealt with these yourself, or dismissed them. */
  async markDone(ctx: TenantContext, body: unknown): Promise<{ unreadCount: number }> {
    const req = parse(MarkNotificationsDoneRequestSchema, body);
    await this.complete(ctx.tenantId, {
      userId: ctx.userId,
      _id: { $in: req.notificationIds },
    });
    return { unreadCount: await this.unreadCount(ctx) };
  }

  /**
   * POST /v1/notifications/delete: some of yours, or all of them (docs/delete-controls.md).
   * Permanent; only ever the caller's own. Every device drops them through `notification:deleted`.
   */
  async deleteMine(ctx: TenantContext, body: unknown): Promise<DeleteNotificationsResult> {
    const req = parse(DeleteNotificationsRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const ids = 'notificationIds' in req ? [...new Set(req.notificationIds)] : null;
    const r = await t.notifications.deleteMany(
      (ids ? { userId: ctx.userId, _id: { $in: ids } } : { userId: ctx.userId }) as never,
    );
    const unreadCount = await this.unreadCount(ctx);
    if (r.deletedCount) {
      this.realtime.toUser(
        ctx.tenantId,
        ctx.userId,
        'notification:deleted',
        ids ? { notificationIds: ids } : { all: true },
      );
      this.realtime.toUser(ctx.tenantId, ctx.userId, 'notification:read', { unreadCount });
    }
    return { deleted: r.deletedCount, unreadCount };
  }

  /**
   * Something that used to be only a push (a missed call, a meeting, being added to a group):
   * now also in the list, live on every device. One per `key` and person, replaced as it
   * changes, so a meeting that moves twice is still one row. The push names each person's own
   * notification, so tapping it marks that one read everywhere.
   */
  async notifyEvent(
    tenantId: string,
    userIds: string[],
    e: {
      kind: NotificationKind;
      /** What it is about (`call:<id>`, `meeting:<id>`, `added:<conversation>`). */
      key: string;
      actorId: string;
      actorName?: string | null;
      conversationId?: string | null;
      callId?: string;
      meetingId?: string;
      voiceId?: string;
      liveId?: string;
      hubPostId?: string;
      hubCommentId?: string;
      hubChannelId?: string;
      actorAvatarUrl?: string | null;
      /** Said after the name, instead of the kind's own words. */
      headline?: string;
      preview: string;
      /** The company's urgent announcements: through do not disturb and quiet times. */
      urgent?: boolean;
      /** null: only in the bell. */
      push: { title: string; body: string; data: Record<string, unknown> } | null;
    },
  ): Promise<void> {
    const targets = await this.panel.notified(
      tenantId,
      [...new Set(userIds)].filter(Boolean),
      e.kind,
    );
    if (!targets.length) return;
    const t = this.db.for(tenantId);
    const now = new Date();
    const idOf = new Map<string, string>();
    /** Only in their bell. */
    const still = new Set<string>();
    try {
      await t.notifications.deleteMany({ userId: { $in: targets }, messageId: e.key } as never);
      for (const userId of targets) {
        try {
          const d = await t.notifications.insertOne({
            userId,
            kind: e.kind,
            conversationId: e.conversationId ?? null,
            messageId: e.key,
            actorId: e.actorId,
            ...(e.actorName ? { actorName: e.actorName } : {}),
            ...(e.callId ? { callId: e.callId } : {}),
            ...(e.meetingId ? { meetingId: e.meetingId } : {}),
            ...(e.voiceId ? { voiceId: e.voiceId } : {}),
            ...(e.liveId ? { liveId: e.liveId } : {}),
            ...(e.hubPostId ? { hubPostId: e.hubPostId } : {}),
            ...(e.hubCommentId ? { hubCommentId: e.hubCommentId } : {}),
            ...(e.hubChannelId ? { hubChannelId: e.hubChannelId } : {}),
            ...(e.actorAvatarUrl ? { actorAvatarUrl: e.actorAvatarUrl } : {}),
            ...(e.headline ? { headline: e.headline } : {}),
            preview: e.preview.slice(0, NOTIFICATION_PREVIEW_LENGTH),
            createdAt: now,
            readAt: null,
          });
          if (await this.tell(tenantId, d)) idOf.set(userId, d._id);
          else still.add(userId);
        } catch (err) {
          // The same event from another replica got there first.
          if (!(err instanceof MongoServerError && err.code === 11000)) throw err;
        }
      }
    } catch (err) {
      // The list is a record of it; a missed call or meeting push must still go out.
      this.log.warn(`${e.kind} not saved for ${e.key}: ${String(err)}`);
    }
    if (!e.push) return;
    const heard = targets.filter((id) => !still.has(id));
    await this.pushToUsers(tenantId, heard, e.push.title, e.push.body, e.push.data, {
      actorId: e.actorId,
      urgent: e.urgent,
      dataFor: (userId) => {
        const notificationId = idOf.get(userId);
        return notificationId ? { notificationId } : {};
      },
    });
  }

  /**
   * The Support Team wrote (docs/panel-network.md): one row in the bell, replaced by the next, and it
   * never says what. `once`: a message to everybody reaches somebody with two panels one time.
   */
  async notifySupport(
    tenantId: string,
    userIds: string[],
    e: { news: boolean; once?: string },
  ): Promise<void> {
    const once = e.once;
    const headline = supportSays(e.news);
    const told = once
      ? await Promise.all(
          userIds.map((id) =>
            this.redis.set(`nsup:${once}:${id}`, '1', 'EX', 7 * 86_400, 'NX').catch(() => 'OK'),
          ),
        )
      : null;
    await this.notifyEvent(tenantId, told ? userIds.filter((_, i) => told[i]) : userIds, {
      kind: 'support_message',
      key: SUPPORT_KEY,
      actorId: 'support',
      actorName: 'Support Team',
      headline,
      preview: '',
      push: {
        title: 'Support Team',
        body: headline[0]!.toUpperCase() + headline.slice(1),
        data: {
          type: 'panel-support',
          tag: 'panel-support',
          space: 'network',
          kind: 'support_message',
          messageId: SUPPORT_KEY,
        },
      },
    });
  }
  /** Opened the chat with the team. */
  async supportRead(tenantId: string, userId: string): Promise<void> {
    await this.complete(tenantId, { userId, messageId: SUPPORT_KEY, kind: 'support_message' });
  }

  /** Someone added people to a group or channel (or created one with them). */
  async notifyGroupAdded(
    tenantId: string,
    conversation: Pick<ConversationDoc, '_id' | 'kind' | 'name'>,
    userIds: string[],
    actor: { userId: string; displayName: string },
  ): Promise<void> {
    const label =
      conversation.kind === 'group'
        ? (conversation.name ?? 'a group')
        : `#${conversation.name ?? 'channel'}`;
    await this.notifyEvent(
      tenantId,
      userIds.filter((id) => id !== actor.userId),
      {
        kind: 'group_added',
        key: `added:${conversation._id}`,
        actorId: actor.userId,
        actorName: actor.displayName,
        conversationId: conversation._id,
        preview: '',
        push: {
          title: actor.displayName,
          body: `Added you to ${label}`,
          data: {
            type: 'message',
            kind: 'group_added',
            conversationId: conversation._id,
            actorId: actor.userId,
          },
        },
      },
    );
  }

  /** Opened Calls: missed calls in the list are read too, on every device. */
  async markMissedCallsRead(ctx: TenantContext): Promise<void> {
    const r = await this.db
      .for(ctx.tenantId)
      .notifications.updateMany(
        { userId: ctx.userId, kind: 'call_missed', readAt: null },
        { $set: { readAt: new Date() } },
      );
    if (r.modifiedCount) await this.tellRead(ctx);
  }

  /**
   * Games hub (docs/games-hub.md): one notification per person per room, replaced as the game
   * moves on (invited → game on → your turn → result), so it never piles up. Newest first:
   * a new active event takes a fresh id. Push goes out in the Games category.
   */
  async notifyGame(
    tenantId: string,
    userIds: string[],
    e: {
      kind: import('@sampledge/contracts').NotificationKind;
      roomId: string;
      actorId: string;
      actorName?: string | null;
      title: string;
      preview: string;
      push?: boolean;
      /** Already dealt with when it lands (a result): read and done. */
      done?: string | null;
      /** A Games preference people can switch off (Games → My preferences). */
      pref?: 'competitionAlerts' | 'cheerAlerts';
    },
  ): Promise<void> {
    let targets = [...new Set(userIds)].filter((u) => u && u !== e.actorId);
    if (!targets.length) return;
    const t = this.db.for(tenantId);
    if (e.pref) {
      const off = await t.game_prefs
        .find(
          { userId: { $in: targets }, [`prefs.${e.pref}`]: false },
          { projection: { userId: 1 } },
        )
        .toArray();
      const skip = new Set(off.map((x) => x.userId));
      targets = targets.filter((u) => !skip.has(u));
      if (!targets.length) return;
    }
    const now = new Date();
    const heard: string[] = [];
    for (const userId of targets) {
      await t.notifications.deleteMany({ userId, messageId: e.roomId });
      let d: NotificationDoc;
      try {
        d = await t.notifications.insertOne({
          userId,
          kind: e.kind,
          conversationId: null,
          messageId: e.roomId,
          actorId: e.actorId,
          actorName: e.actorName ?? null,
          preview: e.preview.slice(0, NOTIFICATION_PREVIEW_LENGTH),
          createdAt: now,
          readAt: e.done ? now : null,
          doneAt: e.done ? now : null,
          doneLabel: e.done ?? null,
        });
      } catch (err) {
        if (err instanceof MongoServerError && err.code === 11000) continue;
        throw err;
      }
      if (await this.tell(tenantId, d)) heard.push(userId);
      if (e.done) {
        const unreadCount = await this.unreadCount({ tenantId, userId } as TenantContext);
        this.realtime.toUser(tenantId, userId, 'notification:read', { unreadCount });
      }
    }
    if (e.push === false || !heard.length) return;
    void this.pushToUsers(
      tenantId,
      heard,
      e.title,
      e.preview,
      { type: 'game', kind: e.kind, roomId: e.roomId, actorId: e.actorId },
      { actorId: e.actorId },
    ).catch((err) => this.log.warn(`game push failed for ${e.roomId}: ${String(err)}`));
  }

  /**
   * Social publishing (docs/social-publishing.md): one notification per publishing job for its
   * owner, replaced as the job moves on (published, some failed, needs you). `done` marks it
   * dealt with when it lands (everything published).
   */
  async notifySocial(
    tenantId: string,
    userId: string,
    e: {
      kind: import('@sampledge/contracts').NotificationKind;
      postId: string;
      title: string;
      preview: string;
      done?: string | null;
    },
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const now = new Date();
    await t.notifications.deleteMany({ userId, messageId: e.postId });
    const d = await t.notifications.insertOne({
      userId,
      kind: e.kind,
      conversationId: null,
      messageId: e.postId,
      actorId: userId,
      actorName: null,
      preview: e.preview.slice(0, NOTIFICATION_PREVIEW_LENGTH),
      createdAt: now,
      readAt: null,
      doneAt: e.done ? now : null,
      doneLabel: e.done ?? null,
    });
    if (!(await this.tell(tenantId, d))) return;
    void this.pushToUsers(
      tenantId,
      [userId],
      e.title,
      e.preview,
      { type: 'social', kind: e.kind, postId: e.postId },
      { category: 'publishing' },
    ).catch((err) => this.log.warn(`social push failed for ${e.postId}: ${String(err)}`));
  }

  /** A "finish in the app" notification was dealt with (marked as posted, or cancelled). */
  async markSocialDone(tenantId: string, userId: string, postId: string, label: string) {
    const t = this.db.for(tenantId);
    const now = new Date();
    const r = await t.notifications.updateMany(
      { userId, messageId: postId, doneAt: null } as never,
      { $set: { doneAt: now, doneLabel: label, readAt: now } } as never,
    );
    if (!r.modifiedCount) return;
    const unreadCount = await this.unreadCount({ tenantId, userId } as TenantContext);
    this.realtime.toUser(tenantId, userId, 'notification:read', { unreadCount });
    this.realtime.toUser(tenantId, userId, 'notification:done', {
      messageId: postId,
      doneLabel: label,
    });
  }

  /**
   * A game notification was dealt with (invite answered, your move made, game over or
   * cancelled): it stops being active. Kept as read history with a label.
   */
  async markGameDone(
    tenantId: string,
    roomId: string,
    userIds: string[] | null,
    label: string,
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const filter = {
      messageId: roomId,
      doneAt: null,
      ...(userIds ? { userId: { $in: userIds } } : {}),
    } as never;
    const rows = await t.notifications
      .find(filter, { projection: { userId: 1, readAt: 1 } })
      .toArray();
    if (!rows.length) return;
    const now = new Date();
    await t.notifications.updateMany(filter, {
      $set: { doneAt: now, doneLabel: label, readAt: now },
    } as never);
    for (const r of rows) {
      const unreadCount = await this.unreadCount({ tenantId, userId: r.userId } as TenantContext);
      this.realtime.toUser(tenantId, r.userId, 'notification:read', { unreadCount });
      this.realtime.toUser(tenantId, r.userId, 'notification:done', {
        messageId: roomId,
        doneLabel: label,
      });
    }
  }

  /**
   * Someone reacted to your chat message: a push in the Likes and reactions category (the
   * message itself shows the reaction in the app). Muted chats ('none') stay quiet. One
   * notification per message: a later reaction replaces the earlier one.
   */
  async onMessageReaction(
    tenantId: string,
    message: MessageDoc,
    reactorId: string,
    emoji: string,
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const [member, conversation, reactor] = await Promise.all([
      t.conversation_members.findOne(
        { conversationId: message.conversationId, userId: message.senderId },
        { projection: { notifyLevel: 1 } },
      ),
      t.conversations.findOne(
        { _id: message.conversationId },
        { projection: { kind: 1, name: 1, app: 1 } },
      ),
      t.users.findOne({ _id: reactorId }, { projection: { displayName: 1 } }),
    ]);
    if (!member || member.notifyLevel === 'none' || !conversation) return;
    if ((await this.contacts.blockersOf(tenantId, reactorId, [message.senderId])).size) return;
    const who = reactor?.displayName ?? 'Someone';
    const where =
      conversation.kind === 'dm'
        ? inApp('', conversation)
        : ` in ${conversation.kind === 'group' ? (conversation.name ?? 'a group') : `#${conversation.name ?? 'channel'}`}`;
    const preview = previewOf(message);
    // Avatar reactions read as their emoji and name: "Reacted 👍 Thumbs up to your message".
    const what = reactionLabel(emoji);
    await this.pushToUsers(
      tenantId,
      [message.senderId],
      `${who}${where}`,
      preview ? `Reacted ${what} to: ${preview}` : `Reacted ${what} to your message`,
      {
        type: 'message',
        kind: 'message_reaction',
        conversationId: message.conversationId,
        messageId: message._id,
        actorId: reactorId,
        tag: `reaction-${message._id}`,
      },
      { category: 'reactions' },
    );
  }

  /** A deleted message no longer notifies anyone. */
  async onMessageDeleted(tenantId: string, messageId: string): Promise<void> {
    await this.db.for(tenantId).notifications.deleteMany({ messageId });
  }

  /** Conversation ids among `ids` that the user is still a member of. */
  private async stillMember(ctx: TenantContext, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.db
      .for(ctx.tenantId)
      .conversation_members.find(
        { userId: ctx.userId, conversationId: { $in: [...new Set(ids)] } },
        { projection: { conversationId: 1 } },
      )
      .toArray();
    const mine = rows.map((r) => r.conversationId);
    const via = ctx.viaApp;
    if (!via || !mine.length) return new Set(mine);
    // Inside a Samp app, another app's chats notify nobody (docs/app-chats.md).
    const dms = await this.db
      .for(ctx.tenantId)
      .conversations.find(
        { _id: { $in: mine }, kind: 'dm' },
        { projection: { app: 1, dmKey: 1, kind: 1 } },
      )
      .toArray();
    const hidden = new Set<string>();
    for (const c of dms) {
      const sharedApps = await this.appLinks.shared(
        ctx.tenantId,
        (c.dmKey ?? '').split(':').slice(0, 2),
      );
      if (hiddenInApp(via, { kind: 'dm', app: c.app, sharedApps })) hidden.add(c._id);
    }
    return new Set(mine.filter((id) => !hidden.has(id)));
  }

  private async unreadCount(ctx: TenantContext): Promise<number> {
    const t = this.db.for(ctx.tenantId);
    const unread = await t.notifications
      .find(
        { userId: ctx.userId, readAt: null },
        { projection: { conversationId: 1 }, limit: 1000 },
      )
      .toArray();
    const ok = await this.stillMember(
      ctx,
      unread.flatMap((n) => (n.conversationId ? [n.conversationId] : [])),
    );
    return unread.filter((n) => !n.conversationId || ok.has(n.conversationId)).length;
  }

  async list(ctx: TenantContext, query: unknown): Promise<NotificationPage> {
    const q = parse(ListNotificationsQuerySchema, query);
    const t = this.db.for(ctx.tenantId);
    const rows = await t.notifications
      .find(
        {
          userId: ctx.userId,
          // Archived ones have their own view, so no other list (or older app) shows them.
          archivedAt: q.view === 'archived' ? { $ne: null } : null,
          ...(q.unread ? { readAt: null } : q.view === 'read' ? { readAt: { $ne: null } } : {}),
          ...(q.topic ? { kind: { $in: notificationKindsOf(q.topic) } } : {}),
          ...(q.before ? { _id: { $lt: q.before } } : {}),
        },
        { sort: { _id: -1 }, limit: q.limit + 1 },
      )
      .toArray();
    const more = rows.length > q.limit;
    const page = rows.slice(0, q.limit);
    const ok = await this.stillMember(
      ctx,
      page.flatMap((n) => (n.conversationId ? [n.conversationId] : [])),
    );
    return {
      // Network notifications (requests, follows) have no conversation and always show.
      items: page.filter((n) => !n.conversationId || ok.has(n.conversationId)).map(toNotification),
      unreadCount: await this.unreadCount(ctx),
      nextBefore: more ? page.at(-1)!._id : null,
    };
  }

  /** Your devices refetch: something about your list or its unread count changed. */
  private async tellRead(ctx: TenantContext): Promise<{ unreadCount: number }> {
    const unreadCount = await this.unreadCount(ctx);
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'notification:read', { unreadCount });
    return { unreadCount };
  }

  /** POST /v1/notifications/unread: only ever the caller's own; archived ones stay read. */
  async markUnread(ctx: TenantContext, body: unknown): Promise<{ unreadCount: number }> {
    const req = parse(MarkNotificationsUnreadRequestSchema, body);
    const r = await this.db.for(ctx.tenantId).notifications.updateMany(
      {
        userId: ctx.userId,
        _id: { $in: req.notificationIds },
        readAt: { $ne: null },
        archivedAt: null,
      },
      { $set: { readAt: null } },
    );
    return r.modifiedCount ? this.tellRead(ctx) : { unreadCount: await this.unreadCount(ctx) };
  }

  /** POST /v1/notifications/archive: put away (and read), or back in the list. */
  async archive(ctx: TenantContext, body: unknown): Promise<{ unreadCount: number }> {
    const req = parse(ArchiveNotificationsRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const mine = { userId: ctx.userId, _id: { $in: req.notificationIds } };
    const now = new Date();
    // Back in the list it counts as read now, so the clean-up starts over.
    if (req.archived)
      await t.notifications.updateMany({ ...mine, readAt: null }, { $set: { readAt: now } });
    const r = await t.notifications.updateMany(
      { ...mine, archivedAt: req.archived ? null : { $ne: null } },
      { $set: req.archived ? { archivedAt: now } : { archivedAt: null, readAt: now } },
    );
    return r.modifiedCount ? this.tellRead(ctx) : { unreadCount: await this.unreadCount(ctx) };
  }

  async markRead(ctx: TenantContext, body: unknown): Promise<{ unreadCount: number }> {
    const req = parse(MarkNotificationsReadRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const scope =
      'notificationIds' in req
        ? { _id: { $in: req.notificationIds } }
        : 'conversationId' in req
          ? { conversationId: req.conversationId }
          : {};
    const r = await t.notifications.updateMany(
      { userId: ctx.userId, readAt: null, ...scope },
      { $set: { readAt: new Date() } },
    );
    const unreadCount = await this.unreadCount(ctx);
    if (r.modifiedCount > 0) {
      this.realtime.toUser(ctx.tenantId, ctx.userId, 'notification:read', { unreadCount });
    }
    return { unreadCount };
  }
}

/** Body for a push when previews are hidden: what happened, without the content. */
function genericBody(category: NotificationCategory, body: string): string {
  switch (category) {
    case 'meetings':
    case 'calls':
    case 'missed_calls':
    case 'reminders':
    case 'support':
    case 'security':
      return body;
    case 'messages':
    case 'groups':
      return 'New message';
    case 'mentions':
      return 'Mentioned you';
    default:
      return 'New activity';
  }
}

const TEST_TEXT: Record<NotificationCategory, string> = {
  messages: 'a new direct message',
  groups: 'a new group message',
  mentions: 'someone mentioned you',
  calls: 'an incoming call',
  missed_calls: 'a missed call',
  connections: 'a connection request',
  reactions: 'someone liked your post',
  comments: 'someone commented on your post',
  shares: 'someone reposted your post',
  posts: 'a new post from someone you follow',
  meetings: 'a meeting invitation',
  work: 'a task for you',
  celebrations: 'a birthday today',
  reminders: 'a reminder',
  games: 'it’s your move in a game',
  jobs: 'a new job fits what you look for',
  community_posts: 'a new post in a community you follow',
  loop: 'someone assigned you a task in a shared task list',
  publishing: 'your post went live on Instagram and YouTube',
  online: 'a colleague or friend is online now',
  followers: 'someone started following you',
  stories: 'a new story from someone you follow',
  live: 'someone you follow is live',
  live_stage: 'you are invited to a broadcast',
  live_events: 'a planned broadcast',
  benefits: 'your reward is ready',
  benefit_offers: 'a new reward you can get with your SampCoins',
  streaks: 'your 7-day streak is waiting for today’s activity',
  achievements: 'you unlocked a new badge',
  communities: 'a new event in your community',
  announcements: 'news from SampConnect',
  support: 'the Support Team answered you',
  security: 'your account signed in on a new device',
};
const TEST_TITLE: Record<NotificationCategory, string> = {
  messages: 'Direct message',
  groups: 'Group message',
  mentions: 'Mention',
  calls: 'Incoming call',
  missed_calls: 'Missed call',
  connections: 'Connection request',
  reactions: 'New like',
  comments: 'New comment',
  shares: 'New repost',
  posts: 'New post',
  meetings: 'Meeting invitation',
  jobs: 'New job for you',
  community_posts: 'Community Posts',
  loop: 'Loop component',
  work: 'Task for you',
  celebrations: 'Birthday today',
  reminders: 'Reminder',
  games: 'Your move',
  publishing: 'Published everywhere',
  online: 'Online now',
  followers: 'New follower',
  stories: 'New story',
  live: 'Live now',
  live_stage: 'Vibe Live invitation',
  live_events: 'Upcoming broadcast',
  benefits: 'Your reward is ready',
  benefit_offers: 'New reward',
  streaks: 'Keep your streak',
  achievements: 'Achievement unlocked',
  communities: 'Community event',
  announcements: 'Announcement',
  support: 'Support Team',
  security: 'New sign-in',
};
/** Pushes that can wait for a phone to wake up (everything else is sent high priority). */
const TEST_GAP_MS = 1500;
/** The settings of the member that go with a switch of MADP. */
const SOFT_CATEGORY: Partial<Record<NotificationRuleId, NotificationCategory>> = {
  community_posts: 'community_posts',
  jobs: 'jobs',
  rewards: 'benefits',
  streaks: 'streaks',
};
/** Takes one of today's less urgent sounds, unless this kind or all of them are used up. */
const TAKE_SOFT = `
if tonumber(redis.call('HGET', KEYS[1], ARGV[1]) or '0') >= tonumber(ARGV[2]) then return 0 end
if tonumber(redis.call('HGET', KEYS[1], 'all') or '0') >= tonumber(ARGV[3]) then return 0 end
redis.call('HINCRBY', KEYS[1], ARGV[1], 1)
redis.call('HINCRBY', KEYS[1], 'all', 1)
redis.call('EXPIRE', KEYS[1], 172800)
return 1`;
const LOW_URGENCY = new Set<NotificationCategory>(['online', 'posts', 'stories', 'announcements']);
/** Kinds whose push text stays as written whatever the preview setting. */
const KEEPS_TEXT = new Set<NotificationCategory>([
  'calls',
  'missed_calls',
  'meetings',
  'reminders',
  // Never says what the team wrote.
  'support',
  'security',
]);
