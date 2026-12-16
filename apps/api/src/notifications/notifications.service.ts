import { Inject, Injectable, Logger } from '@nestjs/common';
import { MongoBulkWriteError, MongoServerError } from 'mongodb';
import {
  stripFormatting,
  ListNotificationsQuerySchema,
  MarkNotificationsReadRequestSchema,
  NOTIFICATION_PREVIEW_LENGTH,
  type Notification,
  type NotificationPage,
  greetingOf,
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
} from '@sampledge/contracts';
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
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { NetworkTenant } from '../network/network-tenant.js';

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
  preview: n.preview,
  createdAt: n.createdAt.toISOString(),
  readAt: n.readAt?.toISOString() ?? null,
  ...(n.doneAt ? { doneAt: n.doneAt.toISOString(), doneLabel: n.doneLabel ?? null } : {}),
});

export function previewOf(
  m: Pick<MessageDoc, 'content' | 'attachments'> & { metadata?: Record<string, unknown> },
): string {
  const fwd = m.metadata?.forwarded as { text?: string } | undefined;
  const card = greetingOf(m);
  const text = (
    card
      ? greetingPreview(card, m.content.text)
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

/** How one person wants a push of this kind, worked out once per fan-out. */
export interface PushContext {
  category: NotificationCategory;
  tone: NotificationToneId | null;
  /** Message text may be shown (organization and personal setting). */
  showPreviews: boolean;
  /** Breaks through do not disturb (priority person, or a call with calls-bypass on). */
  priority: boolean;
}

type PushBuild = (d: DeviceDoc, c: PushContext) => Omit<PushMessage, 'token'> | null;

@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);

  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly pushProviders: PushProviders,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly network: NetworkTenant,
  ) {}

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
      for (const d of created)
        this.realtime.toUser(tenantId, d.userId, 'notification:new', toNotification(d));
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
        ? senderName
        : `${senderName} in ${conversation.kind === 'group' ? (conversation.name ?? 'a group') : `#${conversation.name ?? 'channel'}`}`;
    const byUser = new Map(created.map((n) => [n.userId, n]));
    const unread = new Map<string, number>();
    // Each kind of target is its own category (messages, groups, mentions).
    const byKind = new Map<string, string[]>();
    for (const [userId, kind] of targets) byKind.set(kind, [...(byKind.get(kind) ?? []), userId]);
    for (const [kind, userIds] of byKind) {
      for (const userId of userIds)
        unread.set(userId, await t.notifications.countDocuments({ userId, readAt: null }));
      await this.deliver(
        tenantId,
        userIds,
        { kind: kind as NotificationSubject['kind'], actorId: message.senderId },
        (d, c) => {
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
        },
      );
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
    subject: NotificationSubject & { actorId?: string | null },
    build: PushBuild,
    opts: { force?: boolean; onlySessionId?: string } = {},
  ): Promise<{ sent: number; devices: number; error?: string }> {
    if (userIds.length === 0) return { sent: 0, devices: 0 };
    const provider = await this.pushProviders.forTenant(tenantId);
    if (provider.name === null) return { sent: 0, devices: 0, error: 'no-provider' };
    const category = notificationCategoryOf(subject);
    const people = await this.audience(tenantId, userIds);
    const ctxFor = new Map<string, Omit<PushContext, 'showPreviews'>>();
    for (const userId of new Set(userIds)) {
      const a = people.get(userId);
      if (!a) continue;
      const priority =
        (!!subject.actorId && a.prefs.priorityUserIds.includes(subject.actorId)) ||
        (category === 'calls' && a.prefs.callsBypassDnd);
      if (!opts.force) {
        if (!a.prefs.categories[category].push) continue;
        if (a.dnd && !priority) continue;
      }
      ctxFor.set(userId, { category, tone: toneFor(a.prefs, category), priority });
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
      const c: PushContext = {
        ...base,
        showPreviews: provider.showPreviewsFor(d.push!.provider) && prefs.showPreviews,
      };
      const m = build(d, c);
      if (!m) continue;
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
              ...(prefs.vibrate ? {} : { vibrate: false }),
            },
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
    const { invalidTokens } = await provider.send(messages);
    if (invalidTokens.length)
      await t.devices.updateMany(
        { 'push.token': { $in: invalidTokens } },
        { $set: { push: null } },
      );
    return { sent: messages.length - invalidTokens.length, devices: devices.length };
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
  ): Promise<void> {
    if (inviteeIds.length === 0) return;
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
    if (!targets.length) return;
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
    await this.deliver(tenantId, targets, { type: 'call', actorId: call.startedBy }, () => {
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
      return { title: callerName, body, data: { ...data }, call: { ttlSeconds } };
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
    opts: { actorId?: string | null } = {},
  ): Promise<void> {
    await this.deliver(
      tenantId,
      userIds,
      {
        type: typeof data.type === 'string' ? data.type : null,
        kind: typeof data.kind === 'string' ? (data.kind as NotificationSubject['kind']) : null,
        actorId: opts.actorId ?? (typeof data.actorId === 'string' ? data.actorId : null),
      },
      (_d, c) => ({
        title,
        // Without previews, keep the headline only (who did it, or the meeting's name).
        body: c.showPreviews ? body : genericBody(c.category, body),
        data,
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
  ): Promise<{ sent: number; devices: number; error?: string }> {
    return this.deliver(
      ctx.tenantId,
      [ctx.userId],
      { kind: TEST_KIND[category] ?? null, type: TEST_TYPE[category] ?? null },
      () => ({
        title: 'SampConnect',
        body: `Test notification: ${TEST_TEXT[category]}`,
        data: { type: 'test', test: true, category },
      }),
      { force: true, ...(allDevices ? {} : { onlySessionId: ctx.sessionId }) },
    );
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
    for (const d of created)
      this.realtime.toUser(tenantId, d.userId, 'notification:new', toNotification(d));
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
        await this.pushToUsers(tenantId, [d.userId], pushTitle, preview, { ...data });
      }
    })().catch((e) => this.log.warn(`push failed for ${message._id}: ${String(e)}`));
  }

  /**
   * A "Remind me" came due: the reminder card in the person's Personal Space notifies them
   * (in-app, live event, push). Muting the Personal Space ('none') keeps the card but sends
   * nothing; do-not-disturb holds the push as for any message. Idempotent per card.
   */
  async notifyReminder(
    tenantId: string,
    card: Pick<MessageDoc, '_id' | 'conversationId' | 'senderId'>,
    userId: string,
    preview: string,
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const member = await t.conversation_members.findOne(
      { conversationId: card.conversationId, userId },
      { projection: { notifyLevel: 1 } },
    );
    if ((member?.notifyLevel ?? 'all') === 'none') return;
    let d: NotificationDoc;
    try {
      d = await t.notifications.insertOne({
        userId,
        kind: 'reminder',
        conversationId: card.conversationId,
        messageId: card._id,
        actorId: userId,
        preview: preview.slice(0, NOTIFICATION_PREVIEW_LENGTH),
        createdAt: new Date(),
        readAt: null,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return;
      throw e;
    }
    this.realtime.toUser(tenantId, userId, 'notification:new', toNotification(d));
    const unreadCount = await t.notifications.countDocuments({ userId, readAt: null });
    const data: PushData = {
      type: 'message',
      conversationId: card.conversationId,
      messageId: card._id,
      kind: 'reminder',
      notificationId: d._id,
      unreadCount,
    };
    void this.pushToUsers(tenantId, [userId], 'Reminder', preview, { ...data }).catch((e) =>
      this.log.warn(`reminder push failed for ${card._id}: ${String(e)}`),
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
      | 'follow'
      | 'follow_request'
      | 'follow_accepted'
      | 'invite_joined'
      | 'prospect_reminder'
      | import('@sampledge/contracts').PostNotificationKind,
    actor: { userId: string; displayName: string; avatarUrl?: string | null },
    targetId: string,
    preview: string,
    pushBody: string,
    extra: { postId?: string; self?: boolean } = {},
  ): Promise<void> {
    const actorId = actor.userId;
    if (userId === actorId && !extra.self) return;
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
    this.realtime.toUser(tenantId, userId, 'notification:new', toNotification(d));
    void this.pushToUsers(tenantId, [userId], actor.displayName, pushBody, {
      type: 'network',
      kind,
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
    for (const userId of new Set(userIds)) {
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
      this.realtime.toUser(tenantId, userId, 'notification:new', toNotification(d));
      void this.pushToUsers(tenantId, [userId], actor.displayName, pushBody, {
        type: 'network',
        kind,
        notificationId: d._id,
        statusId,
        actorId: actor.userId,
      }).catch((e) => this.log.warn(`status push failed: ${String(e)}`));
    }
  }

  /** A status (or a like or comment on it) went away: its notifications go too. */
  async removeStatusNotifications(filter: { statusId?: string; messageId?: string }) {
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

  /** A network request was answered: its "wants to connect" notification is no longer new. */
  async markNetworkTargetRead(userId: string, targetId: string): Promise<void> {
    const tenantId = await this.network.id();
    const t = this.db.for(tenantId);
    const r = await t.notifications.updateMany(
      { userId, messageId: targetId, conversationId: null, readAt: null },
      { $set: { readAt: new Date() } },
    );
    if (r.modifiedCount) {
      const unreadCount = await this.unreadCount({ tenantId, userId } as TenantContext);
      this.realtime.toUser(tenantId, userId, 'notification:read', { unreadCount });
    }
  }

  /**
   * Someone added people to a group or channel (or created one with them): a push in the
   * Group messages category. In the app the new chat (and its "added you" line) shows itself,
   * so there is no inbox entry.
   */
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
    await this.pushToUsers(
      tenantId,
      userIds.filter((id) => id !== actor.userId),
      actor.displayName,
      `Added you to ${label}`,
      {
        type: 'message',
        kind: 'group_added',
        conversationId: conversation._id,
        actorId: actor.userId,
      },
    );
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
    },
  ): Promise<void> {
    const targets = [...new Set(userIds)].filter((u) => u && u !== e.actorId);
    if (!targets.length) return;
    const t = this.db.for(tenantId);
    const now = new Date();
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
      this.realtime.toUser(tenantId, userId, 'notification:new', toNotification(d));
      if (e.done) {
        const unreadCount = await this.unreadCount({ tenantId, userId } as TenantContext);
        this.realtime.toUser(tenantId, userId, 'notification:read', { unreadCount });
      }
    }
    if (e.push === false) return;
    void this.pushToUsers(
      tenantId,
      targets,
      e.title,
      e.preview,
      { type: 'game', kind: e.kind, roomId: e.roomId, actorId: e.actorId },
      { actorId: e.actorId },
    ).catch((err) => this.log.warn(`game push failed for ${e.roomId}: ${String(err)}`));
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
    return new Set(rows.map((r) => r.conversationId));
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
          ...(q.unread ? { readAt: null } : {}),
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
  online: 'a colleague or friend is online now',
  games: 'a game invite',
};
const TEST_KIND: Partial<Record<NotificationCategory, NotificationSubject['kind']>> = {
  messages: 'dm',
  groups: 'group',
  mentions: 'mention',
  connections: 'request',
  reactions: 'post_reaction',
  comments: 'post_comment',
  shares: 'post_repost',
  posts: 'post_new',
  work: 'task',
  celebrations: 'birthday_today',
  reminders: 'reminder',
};
const TEST_TYPE: Partial<Record<NotificationCategory, string>> = {
  calls: 'call',
  missed_calls: 'call.missed',
  meetings: 'meeting',
};
