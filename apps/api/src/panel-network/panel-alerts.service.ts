import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  PanelNewsSchema,
  PanelPushSchema,
  notificationCategoryOf,
  notificationLink,
  notificationSays,
  supportSays,
  notificationTargetOf,
  personalReadCursor,
  planInAppNotification,
  readNotificationPrefs,
  type NotificationCategory,
  type NotificationKind,
  type NotificationPrefs,
  type PanelNews,
  type PanelNewsAlert,
  type PanelNewsItem,
  type PanelPushState,
} from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import { isDnd } from '../auth/auth.service.js';
import type { NotificationDoc } from '../database/documents.js';
import { STRANGER, toPerson } from '../network/discovery-index.js';
import { NetworkService } from '../network/network.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NotificationsService, toNotification } from '../notifications/notifications.service.js';
import { PushProviders } from '../push/push-provider.js';
import { RateLimitService } from '../redis/redis.module.js';
import { PanelAccess, UPDATE_KINDS, sectionsFor } from './panel-access.js';
import { PanelBroadcastService } from './panel-broadcast.service.js';
import { PanelGrievanceService } from './panel-grievance.service.js';
import { PanelStore, type PanelDoc } from './panel-store.js';
import { PanelSupportService } from './panel-support.service.js';

/** The panels write "99+" from here on. */
const NEWS_CAP = 100;
/** A browser that never came back to the dashboard in this time gets nothing more. */
const PUSH_KEEP_MS = 180 * 86_400_000;
/** Something older than this only counts: a pop-up is for what just happened. */
const POPS_UP_MS = 24 * 3_600_000;
/** So many different ones a dashboard may show by themselves. */
const ALERTS_MAX = 5;
const only = (alert: PanelNewsAlert | null) => ({ alert, alerts: alert ? [alert] : [] });
export const PANEL_PUSH = 'panel-push';

interface Viewer {
  userId: string;
  prefs: NotificationPrefs;
  dnd: boolean;
}

/**
 * What the panels' dashboards tell their signed-in member (docs/panel-network.md → Notifications): the
 * bell, the pop-ups with their sound, and the browser's notifications while the dashboard is closed. The member's own
 * settings (Notifications and sounds) decide about all three. A panel gets a name, a photo and a link, never what somebody wrote.
 */
@Injectable()
export class PanelAlertsService {
  constructor(
    private readonly store: PanelStore,
    private readonly access: PanelAccess,
    private readonly tenant: NetworkTenant,
    private readonly network: NetworkService,
    private readonly rateLimit: RateLimitService,
    private readonly support: PanelSupportService,
    private readonly grievances: PanelGrievanceService,
    private readonly notifications: NotificationsService,
    private readonly providers: PushProviders,
    broadcasts: PanelBroadcastService,
  ) {
    broadcasts.announced = (userIds, id) => this.announced(userIds, id);
    support.read = (userId) =>
      void this.tenant
        .id()
        .then((id) => this.notifications.supportRead(id, userId))
        .catch(() => undefined);
    support.answered = (accountId) => void this.teamAnswered(accountId).catch(() => undefined);
    grievances.read = support.read;
    grievances.answered = (accountId) => void this.teamAnswered(accountId).catch(() => undefined);
  }

  /** The member behind a panel's account, while SampConnect is open for them. */
  private async memberOf(panel: PanelDoc, externalUserId: string) {
    const settings = await this.access.settings();
    const account =
      settings.enabled &&
      (await this.store.accounts.findOne({ _id: `${panel._id}:${externalUserId}` }));
    const person = account && (await this.store.people.findOne({ _id: account.personId }));
    const m = person ? await this.access.member(person.userId) : null;
    if (!account || !person || !m || ['off', 'guardian', 'suspended'].includes(m.state))
      return null;
    return { accountId: account._id, userId: person.userId, m, settings };
  }

  // ─── the open dashboard ─────────────────────────────────────────────────────

  async news(panel: PanelDoc, body: unknown): Promise<PanelNews> {
    const req = parse(PanelNewsSchema, body);
    await this.rateLimit.consume('panel_news', panel._id);
    const who = await this.memberOf(panel, req.externalUserId);
    if (!who) return { items: [] };
    const { userId, m, settings } = who;
    const net = await this.tenant.scoped();
    const user = await net.users.findOne(
      { _id: userId },
      { projection: { notificationPrefs: 1, userStatus: 1, dndSchedule: 1 } },
    );
    const viewer: Viewer = {
      userId,
      prefs: readNotificationPrefs(user?.notificationPrefs),
      dnd: !!user && isDnd(user),
    };
    // The team's answers reach everybody who can open SampConnect, joined or not.
    const answers = (
      await Promise.all([
        this.support.waitingFor(who.accountId),
        this.grievances.waitingFor([who.accountId]),
      ])
    ).filter((x) => !!x);
    const items: (PanelNewsItem | null)[] = [];
    if (answers.length) {
      const newest = answers.reduce((x, y) => (y.at > x.at ? y : x));
      const { at } = newest;
      items.push({
        kind: 'support',
        count: answers.reduce((n, a) => n + a.count, 0),
        at,
        ...only(
          await this.alert(viewer, 'support', {
            at,
            actorId: null,
            open: null,
            as: 'Support Team',
            says: () => supportSays(!!newest.news),
          }),
        ),
      });
    }
    const sections = sectionsFor(settings, m);
    const adult = m.state === 'listed';
    const people = adult && sections.includes('network');
    if (sections.length)
      items.push(
        ...(await Promise.all([
          adult && settings.messaging && sections.includes('messages') ? this.unread(viewer) : null,
          people ? this.requests(viewer) : null,
          people ? this.newest(viewer, 'connected', ['connected', 'follow_accepted']) : null,
          this.newest(viewer, 'updates', UPDATE_KINDS()),
        ])),
      );
    return { items: items.filter((x) => !!x) };
  }

  private async requests(viewer: Viewer): Promise<PanelNewsItem | null> {
    const net = await this.tenant.scoped();
    const [rows, note] = await Promise.all([
      net.network_requests
        .find(
          { toUserId: viewer.userId, status: 'pending' },
          { projection: { fromUserId: 1, createdAt: 1 }, sort: { createdAt: -1 }, limit: NEWS_CAP },
        )
        .toArray(),
      net.notifications.findOne(
        { userId: viewer.userId, kind: 'request', readAt: null },
        { sort: { _id: -1 } },
      ),
    ]);
    const last = rows[0];
    if (!last) return null;
    const at = last.createdAt.toISOString();
    return {
      kind: 'requests',
      count: rows.length,
      at,
      // Read in the bell of SampConnect, or only for the bell: nothing to pop up about.
      ...only(
        note?.actorId === last.fromUserId && !note.quiet
          ? await this.alert(viewer, 'connections', {
              at,
              actorId: last.fromUserId,
              open: linkOf(note),
              says: (name) =>
                name ? 'wants to connect with you' : 'Somebody wants to connect with you',
            })
          : null,
      ),
    };
  }

  private async newest(
    viewer: Viewer,
    kind: PanelNewsItem['kind'],
    kinds: NotificationKind[],
  ): Promise<PanelNewsItem | null> {
    const net = await this.tenant.scoped();
    const rows = await net.notifications
      .find(
        {
          userId: viewer.userId,
          readAt: null,
          archivedAt: null,
          doneAt: null,
          kind: { $in: kinds },
        },
        { sort: { _id: -1 }, limit: NEWS_CAP },
      )
      .toArray();
    const last = rows[0];
    if (!last) return null;
    // What only waits in the bell counts, and never pops up.
    const alerts = await Promise.all(
      rows
        .filter((n) => !n.quiet)
        .slice(0, ALERTS_MAX)
        .map((n) =>
          this.alert(viewer, notificationCategoryOf({ kind: n.kind }), {
            at: n.createdAt.toISOString(),
            actorId: n.actorId,
            open: linkOf(n),
            always: notificationCategoryOf({ kind: n.kind }) === 'security',
            says: (name) =>
              kind === 'connected'
                ? name
                  ? 'accepted your request'
                  : 'Somebody accepted your request'
                : notificationSays(n, name),
          }),
        ),
    );
    const shown = alerts.filter((a) => !!a);
    return {
      kind,
      count: rows.length,
      at: last.createdAt.toISOString(),
      alert: shown[0] ?? null,
      alerts: shown,
    };
  }

  /** Unread messages as the chat list counts them (docs/read-unread.md), over the newest chats. */
  private async unread(viewer: Viewer): Promise<PanelNewsItem | null> {
    const { userId } = viewer;
    const t = await this.tenant.scoped();
    const members = await t.conversation_members
      .find({ userId, archivedAt: null, deletedAt: null } as never)
      .toArray();
    if (!members.length) return null;
    const ids = members.map((m) => m.conversationId);
    const [chats, receipts] = await Promise.all([
      t.conversations
        .find(
          { _id: { $in: ids }, deletedAt: null, gameRoomId: null, lastMessageAt: { $ne: null } },
          { projection: { lastChangeSequence: 1 }, sort: { lastMessageAt: -1 }, limit: 50 },
        )
        .toArray(),
      t.message_receipts.find({ userId, conversationId: { $in: ids } }).toArray(),
    ]);
    const mine = new Map(members.map((m) => [m.conversationId, m]));
    const readTo = new Map(receipts.map((r) => [r.conversationId, r.readUpTo]));
    let count = 0;
    let at = 0;
    /** The newest one of a chat that isn't muted. */
    let last: { conversationId: string; messageId: string; senderId: string; at: Date } | null =
      null;
    await Promise.all(
      chats.map(async (c) => {
        const m = mine.get(c._id)!;
        const cursor = Math.max(
          personalReadCursor(readTo.get(c._id) ?? 0, m.unreadFrom),
          m.clearedThrough ?? 0,
        );
        if (c.lastChangeSequence <= cursor) return;
        const rows = await t.messages
          .find(
            {
              conversationId: c._id,
              serverSequence: { $gt: cursor },
              senderId: { $ne: userId },
              deletedAt: null,
              messageType: { $ne: 'system' },
            },
            {
              projection: { createdAt: 1, senderId: 1 },
              sort: { serverSequence: -1 },
              limit: NEWS_CAP,
            },
          )
          .toArray();
        count += rows.length;
        const top = rows[0];
        if (!top) return;
        at = Math.max(at, top.createdAt.getTime());
        if ((m.notifyLevel ?? 'all') === 'all' && (!last || top.createdAt > last.at))
          last = {
            conversationId: c._id,
            messageId: top._id,
            senderId: top.senderId,
            at: top.createdAt,
          };
      }),
    );
    if (!count) return null;
    const l = last as {
      conversationId: string;
      messageId: string;
      senderId: string;
      at: Date;
    } | null;
    return {
      kind: 'messages',
      count: Math.min(count, NEWS_CAP),
      at: new Date(at).toISOString(),
      ...only(
        l &&
          (await this.alert(viewer, 'messages', {
            at: l.at.toISOString(),
            actorId: l.senderId,
            open: notificationLink({
              type: 'message',
              space: 'network',
              conversationId: l.conversationId,
              messageId: l.messageId,
            }),
            says: (name) => (name ? 'sent you a message' : 'You have a new message'),
          })),
      ),
    };
  }

  /** Whether and how something may pop up, by the same rules as inside SampConnect. */
  private async alert(
    viewer: Viewer,
    category: NotificationCategory,
    n: {
      at: string;
      actorId: string | null;
      open: string | null;
      /** A name that is no member's. */
      as?: string;
      says: (name: string | null) => string;
      always?: boolean;
    },
  ): Promise<PanelNewsAlert | null> {
    if (Date.now() - Date.parse(n.at) > POPS_UP_MS) return null;
    const plan = planInAppNotification(
      viewer.prefs,
      { category, title: '', body: '', actorId: n.actorId },
      { dnd: viewer.dnd, always: n.always },
    );
    if (!plan.banner) return null;
    const by = n.actorId && n.actorId !== viewer.userId ? await this.seen(viewer, n.actorId) : null;
    const base = this.network.webBase;
    const tone = plan.sound;
    return {
      at: n.at,
      name: n.as ?? by?.name ?? null,
      photo: by?.photo ?? null,
      open: n.open,
      sound: !tone
        ? null
        : 'tone' in tone
          ? `${base}/sounds/${tone.tone}.mp3`
          : new URL(tone.url.startsWith('/v1/') ? `/api${tone.url}` : tone.url, base).href,
      volume: viewer.prefs.volume,
      seconds: plan.durationMs === null ? null : Math.round(plan.durationMs / 1000),
      text: n.says(n.as ?? by?.name ?? null),
    };
  }

  /** Name and photo as this member sees them everywhere else: a hidden photo stays hidden. */
  private async seen(viewer: Viewer, userId: string) {
    const net = await this.tenant.scoped();
    const [p, link, follow] = await Promise.all([
      net.network_profiles.findOne({ userId }),
      net.network_connections.findOne({ userId: viewer.userId, otherUserId: userId }),
      net.network_follows.findOne({
        followerId: viewer.userId,
        targetType: 'user',
        targetId: userId,
      }),
    ]);
    if (!p) return null;
    const x = toPerson(p, { ...STRANGER, connection: !!link, following: !!follow }, viewer.userId);
    return {
      name: x.displayName,
      photo: x.avatarUrl?.startsWith('/v1/') ? `${this.network.webBase}/api${x.avatarUrl}` : null,
    };
  }

  // ─── the closed dashboard ───────────────────────────────────────────────────

  /**
   * One browser of a member is a device of theirs, like any other: they see and remove it in their device list, signing
   * out everywhere, a suspension and deleting the account end it, and every notification takes the one way out
   * (NotificationsService.deliver) with their settings.
   */
  async push(panel: PanelDoc, body: unknown): Promise<PanelPushState> {
    const req = parse(PanelPushSchema, body);
    await this.rateLimit.consume('panel_news', panel._id);
    const net = await this.tenant.scoped();
    const who = await this.memberOf(panel, req.externalUserId);
    if (req.action === 'stop') {
      if (who)
        await net.devices.updateOne(
          { _id: deviceOf(req.endpoint), userId: who.userId },
          { $set: { push: null, revokedAt: new Date(), revokedReason: 'signed_out' } },
        );
      return { available: true, key: null, on: false };
    }
    const vapid = who && (await this.providers.webVapid(await this.tenant.id()).catch(() => null));
    if (!who || !vapid) return { available: false, key: null, on: false };
    if (req.action === 'key') return { available: true, key: vapid.publicKey, on: false };
    const now = new Date();
    const _id = deviceOf(req.subscription.endpoint);
    const set = {
      userId: who.userId,
      name: `${panel.name} dashboard${req.browser ? `, ${req.browser}` : ''}`,
      push: {
        provider: 'webpush' as const,
        token: JSON.stringify(req.subscription),
        platform: 'web',
        updatedAt: now,
      },
      refreshExpiresAt: new Date(now.getTime() + PUSH_KEEP_MS),
      lastSeenAt: now,
    };
    if (req.action === 'keep') {
      // Somebody else signed in to the dashboard in this browser, or the member removed it: not theirs to keep.
      const r = await net.devices.updateOne(
        { _id, userId: who.userId, revokedAt: null },
        { $set: set },
      );
      return { available: true, key: vapid.publicKey, on: r.matchedCount > 0 };
    }
    await net.devices.updateOne(
      { _id },
      {
        $set: { ...set, revokedAt: null, revokedReason: null },
        $setOnInsert: {
          _id,
          deviceId: _id,
          platform: 'web',
          signInMethod: PANEL_PUSH,
          // Nobody can sign in with this row: the secret is thrown away here.
          refreshTokenHash: createHash('sha256').update(randomBytes(32)).digest('hex'),
          previousRefreshTokenHash: null,
          createdAt: now,
        },
      },
      { upsert: true },
    );
    return { available: true, key: vapid.publicKey, on: true };
  }

  /** The support team wrote to everybody. The screen of a phone never says what. */
  private async announced(userIds: string[], broadcastId: string) {
    await this.notifications.notifySupport(await this.tenant.id(), userIds, {
      news: true,
      once: broadcastId,
    });
  }

  /** The support team wrote back, or answered a complaint. */
  private async teamAnswered(accountId: string) {
    const account = await this.store.accounts.findOne({ _id: accountId });
    const person = account && (await this.store.people.findOne({ _id: account.personId }));
    if (!person || person.deletedAt) return;
    await this.notifications.notifySupport(await this.tenant.id(), [person.userId], {
      news: false,
    });
  }
}

const deviceOf = (endpoint: string) =>
  `pp_${createHash('sha256').update(endpoint).digest('hex').slice(0, 40)}`;

const linkOf = (n: NotificationDoc) =>
  notificationLink(notificationTargetOf(toNotification(n), 'network'));
