import { Injectable } from '@nestjs/common';
import {
  AnnouncementInputSchema,
  MaintenanceSettingsSchema,
  NETWORK_TENANT_SLUG,
  CONSOLE_TENANT_SLUG,
  type Announcement,
  type AnnouncementInput,
  type ConsoleNotices,
  type SystemNotices,
  type SystemStatus,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { AnnouncementDismissalDoc, SystemAnnouncementDoc } from '../database/documents.js';
import { newId, TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { copyProtection } from './copy-protection.js';
import { MaintenanceService } from './maintenance.service.js';

/** Apps hear about an announcement this long before it starts, so it appears on time. */
const AHEAD_MS = 24 * 3600_000;
const MAX_ANNOUNCEMENTS = 200;

/** Announcements and the maintenance switch (docs/maintenance.md). */
@Injectable()
export class SystemNoticesService {
  constructor(
    private readonly db: TenantDb,
    private readonly maintenance: MaintenanceService,
    private readonly entitlements: EntitlementsService,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
  ) {}

  private get announcements() {
    return this.db.raw.collection<SystemAnnouncementDoc>('platform_announcements');
  }
  private get dismissals() {
    return this.db.raw.collection<AnnouncementDismissalDoc>('announcement_dismissals');
  }

  // ── everyone ──────────────────────────────────────────────────────────────

  async status(): Promise<SystemStatus> {
    const [maintenance, protect] = await Promise.all([
      this.maintenance.notice(),
      copyProtection(this.db),
    ]);
    return { maintenance, copyProtection: protect };
  }

  async mine(ctx: TenantContext): Promise<SystemNotices> {
    const [maintenance, exempt, announcements, protect] = await Promise.all([
      this.maintenance.notice(),
      this.maintenance.exempt(ctx.tenantId),
      this.announcementsFor(ctx),
      copyProtection(this.db),
    ]);
    return { maintenance, exempt, announcements, copyProtection: protect };
  }

  private async announcementsFor(ctx: TenantContext): Promise<Announcement[]> {
    const now = Date.now();
    const docs = await this.announcements
      .find({
        $and: [
          { $or: [{ endsAt: null }, { endsAt: { $gt: new Date(now) } }] },
          { $or: [{ startsAt: null }, { startsAt: { $lte: new Date(now + AHEAD_MS) } }] },
        ],
      })
      .sort({ createdAt: -1 })
      .limit(MAX_ANNOUNCEMENTS)
      .toArray();
    if (!docs.length) return [];
    // The plan is only looked up when an announcement asks for it.
    const planId = docs.some((d) => d.audience === 'plans')
      ? ((await this.entitlements.planFor(ctx.tenantId, ctx.userId)).plan?._id ?? null)
      : null;
    const personal = (await this.entitlements.audienceOf(ctx.tenantId)) === 'personal';
    const forMe = docs.filter((d) => {
      switch (d.audience) {
        case 'everyone':
          return true;
        case 'work':
          return !personal;
        case 'personal':
          return personal;
        case 'workspaces':
          return d.tenantIds.includes(ctx.tenantId);
        case 'plans':
          return !!planId && d.planIds.includes(planId);
      }
    });
    if (!forMe.length) return [];
    const closed = new Set(
      (
        await this.dismissals.find({ _id: { $in: forMe.map((d) => key(d._id, ctx)) } }).toArray()
      ).map((c) => c.announcementId),
    );
    return forMe
      .filter((d) => !d.dismissible || !closed.has(d._id))
      .map((d) => ({
        id: d._id,
        title: d.title,
        text: d.text,
        tone: d.tone,
        link: d.link,
        startsAt: d.startsAt?.toISOString() ?? null,
        endsAt: d.endsAt?.toISOString() ?? null,
        dismissible: d.dismissible,
      }));
  }

  /** Closed on one device, gone on all of the person's devices. */
  async dismiss(ctx: TenantContext, id: string): Promise<void> {
    const a = await this.announcements.findOne({ _id: id }, { projection: { dismissible: 1 } });
    if (!a?.dismissible) throw notFound('Announcement');
    await this.dismissals.updateOne(
      { _id: key(id, ctx) },
      {
        $setOnInsert: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          announcementId: id,
          at: new Date(),
        },
      },
      { upsert: true },
    );
    this.realtime.toUsers(ctx.tenantId, [ctx.userId], 'system:changed', { announcements: true });
  }

  // ── the console ───────────────────────────────────────────────────────────

  async view(ctx: TenantContext): Promise<ConsoleNotices> {
    await this.admins.assert(ctx, 'overview.view');
    const [saved, maintenance, docs, tenants, plans, counts] = await Promise.all([
      this.db.platformSettings.findOne({ _id: 'maintenance' }),
      this.maintenance.settings(),
      this.announcements.find().sort({ createdAt: -1 }).limit(MAX_ANNOUNCEMENTS).toArray(),
      this.db.tenants
        .find({ slug: { $nin: [NETWORK_TENANT_SLUG, CONSOLE_TENANT_SLUG] } })
        .project<{ _id: string; name: string }>({ name: 1 })
        .sort({ name: 1 })
        .toArray(),
      this.db.billingPlans
        .find()
        .project<{ _id: string; name: string }>({ name: 1 })
        .sort({ name: 1 })
        .toArray(),
      this.dismissals
        .aggregate<{ _id: string; n: number }>([
          { $group: { _id: '$announcementId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const by = saved?.updatedBy ? await this.nameOf(ctx.tenantId, saved.updatedBy) : null;
    return {
      maintenance,
      maintenanceChanged: saved ? { at: saved.updatedAt.toISOString(), by } : null,
      announcements: docs.map((d) => ({
        id: d._id,
        ...plain(d),
        createdAt: d.createdAt.toISOString(),
        createdBy: d.createdByName,
        dismissed: counts.find((c) => c._id === d._id)?.n ?? 0,
      })),
      workspaces: tenants.map((t) => ({ tenantId: t._id, name: t.name })),
      plans: plans.map((p) => ({ planId: p._id, name: p.name })),
    };
  }

  async setMaintenance(ctx: TenantContext, body: unknown, ip: string | null, reason?: string) {
    await this.admins.assert(ctx, 'system.manage');
    const next = parse(MaintenanceSettingsSchema, body);
    if (next.on && next.endsAt && Date.parse(next.endsAt) <= Date.now())
      throw new AppError('VALIDATION_FAILED', 'The end is in the past');
    next.allowTenants = await this.knownTenants(next.allowTenants);
    const before = await this.maintenance.settings();
    await this.db.platformSettings.updateOne(
      { _id: 'maintenance' },
      { $set: { maintenance: next, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    await this.maintenance.changed();
    await this.audit.record({
      ctx,
      action: 'platform.system_maintenance_changed',
      metadata: { ...(reason ? { reason } : {}), before, after: next },
      ip,
    });
    this.realtime.toEveryone('system:changed', { maintenance: await this.maintenance.notice() });
    this.realtime.toPlatform('platform:changed', { area: 'system' });
    return this.view(ctx);
  }

  async saveAnnouncement(
    ctx: TenantContext,
    id: string | null,
    body: unknown,
    ip: string | null,
    savedId = id ?? newId(),
  ) {
    await this.admins.assert(ctx, 'system.manage');
    const next = parse(AnnouncementInputSchema, body);
    next.tenantIds = next.audience === 'workspaces' ? await this.knownTenants(next.tenantIds) : [];
    if (next.audience !== 'plans') next.planIds = [];
    if (next.audience === 'workspaces' && !next.tenantIds.length)
      throw new AppError('VALIDATION_FAILED', 'Those workspaces no longer exist');
    const fields = {
      ...next,
      startsAt: next.startsAt ? new Date(next.startsAt) : null,
      endsAt: next.endsAt ? new Date(next.endsAt) : null,
    };
    let before: SystemAnnouncementDoc | null = null;
    if (id) {
      before = await this.announcements.findOneAndUpdate({ _id: id }, { $set: fields });
      if (!before) throw notFound('Announcement');
      // New words are news again for people who closed the old ones.
      if (before.title !== next.title || before.text !== next.text)
        await this.dismissals.deleteMany({ announcementId: id });
    } else {
      if ((await this.announcements.countDocuments()) >= MAX_ANNOUNCEMENTS)
        throw new AppError('CONFLICT', 'Delete an old announcement first');
      await this.announcements.insertOne({
        _id: savedId,
        ...fields,
        createdAt: new Date(),
        createdBy: ctx.userId,
        createdByName: await this.nameOf(ctx.tenantId, ctx.userId),
      });
    }
    await this.audit.record({
      ctx,
      action: id ? 'platform.system_announcement_changed' : 'platform.system_announcement_created',
      tenantId: next.tenantIds.length === 1 ? next.tenantIds[0]! : null,
      metadata: { title: next.title, before: before ? plain(before) : null, after: next },
      ip,
    });
    this.announcementsChanged();
    return this.view(ctx);
  }

  async deleteAnnouncement(ctx: TenantContext, id: string, ip: string | null) {
    await this.admins.assert(ctx, 'system.manage');
    const doc = await this.announcements.findOneAndDelete({ _id: id });
    if (!doc) throw notFound('Announcement');
    await this.dismissals.deleteMany({ announcementId: id });
    await this.audit.record({
      ctx,
      action: 'platform.system_announcement_deleted',
      metadata: { title: doc.title, before: plain(doc) },
      ip,
    });
    this.announcementsChanged();
    return this.view(ctx);
  }

  /** What it said is over (a restricted account was given back): nobody sees it any more. */
  async endAnnouncements(ids: string[]) {
    const now = new Date();
    const r = await this.announcements.updateMany(
      { _id: { $in: ids }, $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
      { $set: { endsAt: now } },
    );
    if (r.modifiedCount) this.announcementsChanged();
  }

  private announcementsChanged() {
    this.realtime.toEveryone('system:changed', { announcements: true });
    this.realtime.toPlatform('platform:changed', { area: 'system' });
  }

  private async knownTenants(ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const found = await this.db.tenants
      .find({ _id: { $in: ids } })
      .project<{ _id: string }>({ _id: 1 })
      .toArray();
    return found.map((t) => t._id);
  }

  private async nameOf(tenantId: string, userId: string): Promise<string | null> {
    const u = await this.db
      .for(tenantId)
      .users.findOne({ _id: userId }, { projection: { displayName: 1 } });
    return u?.displayName ?? null;
  }
}

const key = (id: string, ctx: Pick<TenantContext, 'tenantId' | 'userId'>) =>
  `${id}:${ctx.tenantId}:${ctx.userId}`;

const plain = (d: SystemAnnouncementDoc): AnnouncementInput => ({
  title: d.title,
  text: d.text,
  tone: d.tone,
  link: d.link,
  audience: d.audience,
  tenantIds: d.tenantIds,
  planIds: d.planIds,
  startsAt: d.startsAt?.toISOString() ?? null,
  endsAt: d.endsAt?.toISOString() ?? null,
  dismissible: d.dismissible,
});
