import { Injectable } from '@nestjs/common';
import {
  WorldModerateSchema,
  type WorldModeration,
  type WorldModerationItem,
  type WorldPage,
} from '@sampledge/contracts';
import type { Filter } from 'mongodb';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { WorldEventDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { CalendarPolicyService } from './calendar-policy.service.js';
import { WorldEventsService, type WorldViewer } from './world-events.service.js';
import { WorldNotices } from './world-notices.service.js';

const PAGE = 30;

/**
 * Console → Global calendar. SampConnect decides about events published to everyone, and only
 * those: every query here carries `scope: 'public'`, so nobody's own, team or company event can
 * be opened from the console.
 */
@Injectable()
export class WorldModerationService {
  constructor(
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
    private readonly policy: CalendarPolicyService,
    private readonly events: WorldEventsService,
    private readonly notices: WorldNotices,
  ) {}

  private async reported(): Promise<string[]> {
    return (await this.db.world.reports.distinct('eventId', {
      openAt: { $type: 'date' },
    })) as string[];
  }

  async overview(ctx: TenantContext): Promise<WorldModeration> {
    await this.admins.assert(ctx, 'content.manage');
    const count = (f: Filter<WorldEventDoc>) =>
      this.db.world.events.countDocuments({ scope: 'public', ...f }, { limit: 10_000 });
    const ids = await this.reported();
    const [policy, review, reported, live] = await Promise.all([
      this.policy.platform(),
      count({ status: 'review' }),
      count({ _id: { $in: ids }, status: 'live' }),
      count({ status: 'live', nextStart: { $ne: null } }),
    ]);
    return { policy, counts: { review, reported, live } };
  }

  async list(
    ctx: TenantContext,
    q: { status?: unknown; cursor?: unknown },
  ): Promise<WorldPage<WorldModerationItem>> {
    await this.admins.assert(ctx, 'content.manage');
    const filter: Filter<WorldEventDoc> =
      q.status === 'reported'
        ? { _id: { $in: await this.reported() }, status: 'live' }
        : q.status === 'live'
          ? { status: 'live', nextStart: { $ne: null } }
          : q.status === 'closed'
            ? { status: { $in: ['refused', 'removed'] } }
            : { status: 'review' };
    const skip = Math.max(0, Math.min(10_000, Number(q.cursor) || 0));
    const rows = await this.db.world.events
      .find({ scope: 'public', ...filter })
      .sort(q.status === 'live' ? { nextStart: 1, _id: 1 } : { updatedAt: -1, _id: 1 })
      .skip(skip)
      .limit(PAGE + 1)
      .toArray();
    const page = rows.slice(0, PAGE);
    const [events, reports] = await Promise.all([
      this.events.out(this.nobody(ctx), page),
      this.db.world.reports
        .find({ eventId: { $in: page.map((e) => e._id) }, openAt: { $type: 'date' } })
        .sort({ openAt: -1 })
        .limit(300)
        .toArray(),
    ]);
    return {
      items: events.map((event) => ({
        event,
        reports: reports
          .filter((r) => r.eventId === event.eventId)
          .map((r) => ({ reason: r.reason, at: r.createdAt.toISOString() })),
      })),
      next: rows.length > PAGE ? String(skip + PAGE) : null,
    };
  }

  /** The console has no calendar of its own: nothing is "mine" here. */
  private nobody(ctx: TenantContext): WorldViewer {
    return {
      me: { tenantId: ctx.tenantId, userId: ctx.userId },
      ids: [],
      tenantId: ctx.tenantId,
      member: false,
      admin: false,
      groupIds: [],
      department: null,
      closed: false,
      blocked: [],
    };
  }

  async decide(
    ctx: TenantContext,
    id: string,
    body: unknown,
    ip: string | null,
  ): Promise<WorldModeration> {
    await this.admins.assert(ctx, 'content.manage');
    const { action, reason } = parse(WorldModerateSchema, body);
    const e = await this.db.world.events.findOne({ _id: id, scope: 'public' });
    if (!e) throw notFound('Event');
    const now = new Date();
    const set: Partial<WorldEventDoc> | null =
      action === 'approve'
        ? { status: 'live', note: '' }
        : action === 'refuse'
          ? { status: 'refused', note: reason }
          : action === 'remove'
            ? { status: 'removed', note: reason, featured: false }
            : action === 'feature' || action === 'unfeature'
              ? { featured: action === 'feature' }
              : null;
    const from: WorldEventDoc['status'][] =
      action === 'approve'
        ? ['review', 'refused', 'removed']
        : action === 'refuse'
          ? ['review']
          : ['live'];
    if (set) {
      const saved = await this.db.world.events.findOneAndUpdate(
        { _id: id, scope: 'public', status: { $in: from } },
        { $set: { ...set, updatedAt: now } },
        { returnDocument: 'after' },
      );
      if (!saved) throw new AppError('CONFLICT', 'Somebody decided about this event already');
      if (set.status) {
        if (saved.status === 'live') {
          this.events.publish(saved);
          await this.events.reschedule(saved);
        } else
          await this.db.world.people.updateMany(
            { eventId: id, nextRemindAt: { $ne: null } },
            { $set: { nextRemindAt: null } },
          );
        await this.notices.tell(
          [{ tenantId: e.tenantId, userId: e.ownerId }],
          'calendar_update',
          { userId: ctx.userId, name: 'SampConnect', avatarUrl: null },
          saved,
          () =>
            saved.status === 'live'
              ? 'Approved. Everyone can see it now'
              : `${saved.status === 'refused' ? 'Not approved' : 'Taken down'}${reason ? `: ${reason}` : ''}`,
        );
      }
      this.events.changed(saved);
    }
    // Any decision answers the reports about it, except choosing it for the front page.
    if (action !== 'feature' && action !== 'unfeature')
      await this.db.world.reports.updateMany({ eventId: id }, { $set: { openAt: null } });
    await this.audit.record({
      ctx,
      action: 'platform.moderation_calendar_event',
      metadata: { action, eventId: id, title: e.title, ...(reason ? { reason } : {}) },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    return this.overview(ctx);
  }
}
