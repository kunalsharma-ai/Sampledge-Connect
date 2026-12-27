import { Injectable } from '@nestjs/common';
import { LiveStopSchema, LiveSuspendSchema, type LiveConsoleView } from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { LiveService } from './live.service.js';
import { LiveSettingsService } from './live-settings.service.js';

/** The Console's VibeLive page: limits, what is on air, stopping it (docs/vibelive.md). */
@Injectable()
export class LiveConsoleService {
  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkService,
    private readonly live: LiveService,
    private readonly settings: LiveSettingsService,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
  ) {}

  async view(ctx: TenantContext): Promise<LiveConsoleView> {
    await this.admins.assert(ctx, 'content.manage');
    const net = await this.network.net();
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [stored, media, now, sums, suspended] = await Promise.all([
      this.settings.stored(),
      this.live.media(),
      net.live_sessions.find({ state: 'live' }, { sort: { viewers: -1 }, limit: 200 }).toArray(),
      net.live_sessions
        .aggregate<{ n: number; hosts: string[]; viewers: number; seconds: number }>([
          { $match: { startedAt: { $gte: since } } },
          {
            $group: {
              _id: null,
              n: { $sum: 1 },
              hosts: { $addToSet: '$hostId' },
              viewers: { $sum: { $ifNull: ['$totals.uniqueViewers', 0] } },
              seconds: { $sum: { $ifNull: ['$totals.watchSeconds', 0] } },
            },
          },
        ])
        .toArray(),
      net.live_suspensions.find({}, { sort: { at: -1 }, limit: 200 }).toArray(),
    ]);
    const [people, reports] = await Promise.all([
      net.network_profiles
        .find({
          userId: { $in: [...now.map((l) => l.hostId), ...suspended.map((s) => s.userId)] },
        })
        .toArray(),
      net.network_reports
        .aggregate<{ _id: string; n: number }>([
          {
            $match: {
              targetType: 'live',
              status: 'open',
              targetId: { $in: now.map((l) => l._id) },
            },
          },
          { $group: { _id: '$targetId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const person = new Map(people.map((p) => [p.userId, toPerson(p)]));
    const open = new Map(reports.map((r) => [r._id, r.n]));
    const s = sums[0];
    return {
      ...stored,
      mediaReady: !!media,
      now: now.flatMap((l) => {
        const host = person.get(l.hostId);
        return host
          ? [
              {
                liveId: l._id,
                title: l.title,
                host,
                audience: l.audience,
                startedAt: l.startedAt!.toISOString(),
                viewers: l.viewers,
                peakViewers: l.peakViewers,
                openReports: open.get(l._id) ?? 0,
              },
            ]
          : [];
      }),
      last30Days: {
        broadcasts: s?.n ?? 0,
        hosts: s?.hosts.length ?? 0,
        viewers: s?.viewers ?? 0,
        watchHours: Math.round((s?.seconds ?? 0) / 360) / 10,
      },
      suspended: suspended.flatMap((x) => {
        const p = person.get(x.userId);
        return p ? [{ person: p, reason: x.reason, at: x.at.toISOString(), byName: x.byName }] : [];
      }),
    };
  }

  async setSettings(ctx: TenantContext, body: unknown, ip: string | null) {
    await this.settings.set(ctx, body, ip);
    return this.view(ctx);
  }

  async stop(ctx: TenantContext, liveId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'content.manage');
    const { reason } = parse(LiveStopSchema, body);
    const net = await this.network.net();
    const l = await net.live_sessions.findOne({ _id: liveId });
    if (!l) throw notFound('Broadcast');
    if (!(await this.live.finish(net, liveId, 'moderator')))
      throw new AppError('CONFLICT', 'This broadcast has already ended');
    await this.audit.record({
      ctx,
      action: 'platform.moderation_live_stopped',
      metadata: { liveId, title: l.title, hostId: l.hostId, reason },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    return this.view(ctx);
  }

  async suspend(ctx: TenantContext, userId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'content.manage');
    const req = parse(LiveSuspendSchema, body);
    const net = await this.network.net();
    const p = await this.network.requireProfile(userId);
    if (req.suspended) {
      const me = await this.db
        .for(ctx.tenantId)
        .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
      await net.live_suspensions.updateOne(
        { userId },
        {
          $set: {
            reason: req.reason,
            at: new Date(),
            byName: me?.displayName ?? 'Console Admin',
          },
        },
        { upsert: true },
      );
      const open = await net.live_sessions.findOne({ hostId: userId, open: true });
      if (open) await this.live.finish(net, open._id, 'moderator');
    } else await net.live_suspensions.deleteMany({ userId });
    await this.audit.record({
      ctx,
      action: req.suspended
        ? 'platform.moderation_live_suspended'
        : 'platform.moderation_live_restored',
      metadata: { userId, handle: p.handle, reason: req.reason },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    return this.view(ctx);
  }
}
