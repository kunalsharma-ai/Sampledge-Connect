import { Injectable, type OnModuleInit } from '@nestjs/common';
import { accountStatusNews, type AccountStatusCard } from '@sampledge/contracts';
import type { Filter } from 'mongodb';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { LinkedIdentity, type Identity } from '../network/linked-identity.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { SystemNoticesService } from '../system/system-notices.service.js';
import { restrictionsOf, shownStatus } from './enforcement.js';
import { SafetyService } from './safety.service.js';
import { accountId, type SafetyAccountDoc } from './store.js';

const DAY = 86_400_000;
const MAX_TOLD = 500;

/**
 * "Suspended by SampConnect" (docs/safety.md): what other people see of a restricted account, and
 * who is told. Only status, dates and an approved general reason ever leave this file.
 */
@Injectable()
export class AccountStatusService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly safety: SafetyService,
    private readonly linked: LinkedIdentity,
    private readonly networkTenant: NetworkTenant,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly announcements: SystemNoticesService,
  ) {}

  private get accounts() {
    return this.safety.collections.accounts;
  }

  onModuleInit() {
    this.safety.onStatusChange((o) => this.changed(o));
  }

  /** The Console's view: exactly what other people see. */
  async card(a: SafetyAccountDoc): Promise<AccountStatusCard | null> {
    const { settings } = await this.safety.settings();
    const s = shownStatus(a, settings.visibility.liftedDays);
    return s && settings.visibility.enabled ? { ids: [a.userId], ...s } : null;
  }

  private flagged(liftedDays: number): Filter<SafetyAccountDoc> {
    const now = new Date();
    return {
      $or: [
        { banned: { $ne: null } },
        { lock: { $ne: null } },
        { 'restrictions.suspendedUntil': { $gt: now } },
        { 'restrictions.messageUntil': { $gt: now } },
        { 'restrictions.publishUntil': { $gt: now } },
        { restoredAt: { $gt: new Date(now.getTime() - liftedDays * DAY) } },
      ],
    } as Filter<SafetyAccountDoc>;
  }

  /**
   * Colleagues, and in the personal network only people the caller has a chat or connection with:
   * nobody gets a list of strangers. `ids`: profiles the caller has open.
   */
  async list(ctx: TenantContext, ids: string[]): Promise<AccountStatusCard[]> {
    const { settings } = await this.safety.settings();
    const v = settings.visibility;
    if (!v.enabled) return [];
    const netId = await this.networkTenant.id().catch(() => null);
    const out = new Map<string, AccountStatusCard>();
    for (const me of await this.linked.of(ctx)) {
      const rows = await this.accounts
        .find({ tenantId: me.tenantId, userId: { $ne: me.userId }, ...this.flagged(v.liftedDays) })
        .limit(2000)
        .toArray();
      if (!rows.length) continue;
      const known =
        me.tenantId === netId
          ? await this.known(
              me,
              rows.map((a) => a.userId),
            )
          : null;
      for (const a of rows) {
        const asked = me.tenantId === ctx.tenantId && ids.slice(0, 50).includes(a.userId);
        if (known && !known.has(a.userId) && !asked) continue;
        const s = shownStatus(a, v.liftedDays);
        // That it is over only interests those who heard about it.
        if (!s || (s.status === 'lifted' && !a.told?.includes(me.userId))) continue;
        out.set(a._id, { ids: [a.userId], ...s });
      }
    }
    return [...out.values()];
  }

  private async known(me: Identity, ids: string[]): Promise<Set<string>> {
    const t = this.db.for(me.tenantId);
    const [mine, connected] = await Promise.all([
      t.conversation_members
        .find({ userId: me.userId }, { projection: { conversationId: 1 } })
        .toArray(),
      t.network_connections
        .find({ userId: me.userId, otherUserId: { $in: ids } }, { projection: { otherUserId: 1 } })
        .toArray(),
    ]);
    const shared = await t.conversation_members
      .find(
        { conversationId: { $in: mine.map((m) => m.conversationId) }, userId: { $in: ids } },
        { projection: { userId: 1 } },
      )
      .toArray();
    return new Set([...connected.map((c) => c.otherUserId), ...shared.map((m) => m.userId)]);
  }

  /** People who had a direct chat with messages in it lately. */
  private async affected(who: Identity, days: number): Promise<string[]> {
    const t = this.db.for(who.tenantId);
    const mine = await t.conversation_members
      .find({ userId: who.userId }, { projection: { conversationId: 1 } })
      .toArray();
    const chats = await t.conversations
      .find(
        {
          _id: { $in: mine.map((m) => m.conversationId) },
          kind: 'dm',
          lastMessageAt: { $gte: new Date(Date.now() - days * DAY) },
        },
        { projection: { _id: 1 } },
      )
      .sort({ lastMessageAt: -1 })
      .limit(MAX_TOLD)
      .toArray();
    const others = await t.conversation_members
      .find(
        { conversationId: { $in: chats.map((c) => c._id) }, userId: { $ne: who.userId } },
        { projection: { userId: 1 } },
      )
      .toArray();
    return [...new Set(others.map((m) => m.userId))];
  }

  /** A restriction started, changed or ended. `quiet`: only the badge changes, no notification. */
  private async changed(o: { ids: Identity[]; notify?: boolean; quiet?: boolean }) {
    const { settings } = await this.safety.settings();
    const v = settings.visibility;
    // Given back: an announcement that still says otherwise would be wrong.
    const all = await this.accounts
      .find({ _id: { $in: o.ids.map((w) => accountId(w.tenantId, w.userId)) } })
      .toArray();
    const stale = all.filter((a) => a.announced?.length && !restrictionsOf(a).length);
    if (stale.length) {
      await this.announcements.endAnnouncements(stale.flatMap((a) => a.announced!));
      await this.accounts.updateMany(
        { _id: { $in: stale.map((a) => a._id) } },
        { $set: { announced: [] } },
      );
    }
    if (!v.enabled) return;
    const netId = await this.networkTenant.id().catch(() => null);
    for (const who of o.ids) {
      const a = await this.accounts.findOne({ _id: accountId(who.tenantId, who.userId) });
      if (!a) continue;
      const s = shownStatus(a, v.liftedDays);
      const over = !s || s.status === 'lifted';
      const near = await this.affected(who, v.days);
      // The end is told to exactly the ones who heard of the start.
      const to = over ? (a.told ?? []) : near;
      if (!o.quiet && (o.notify ?? v.notify) && to.length) {
        await this.accounts.updateOne({ _id: a._id }, { $set: { told: to } });
        await this.notifications.notifyEvent(who.tenantId, to, {
          kind: 'account_status',
          // One line per person: the newest status replaces the one before.
          key: `account:${who.userId}`,
          actorId: who.userId,
          preview: accountStatusNews(s?.status ?? 'lifted'),
          push: null,
        });
      } else if (!over && !o.quiet)
        await this.accounts.updateOne({ _id: a._id }, { $set: { told: [] } });
      if (who.tenantId === netId)
        this.realtime.toUsers(who.tenantId, [...new Set([...near, ...to])], 'safety:changed', {
          kind: 'statuses',
        });
      else this.realtime.toTenant(who.tenantId, 'safety:changed', { kind: 'statuses' });
    }
  }
}
