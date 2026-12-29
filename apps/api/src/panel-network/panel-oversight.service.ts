import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import {
  PanelReportActionSchema,
  type PanelAnalytics,
  type PanelAuditEntry,
  type PanelReportQueue,
} from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import { MONGO_DB } from '../database/database.module.js';
import { ModerationService } from '../network/moderation.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PanelNetworkService } from './panel-network.service.js';
import { PanelStore } from './panel-store.js';

const DAY_MS = 86_400_000;
const DAYS = 30;

/** Reports, the log and the numbers MADP shows (docs/panel-network.md → MADP's screens). */
@Injectable()
export class PanelOversightService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    private readonly store: PanelStore,
    private readonly tenant: NetworkTenant,
    private readonly moderation: ModerationService,
    private readonly people: PanelNetworkService,
  ) {}

  /** The accounts of the panels' members; everything here is about them. */
  private async members(): Promise<string[]> {
    const rows = await this.store.people.find({}, { projection: { userId: 1 } }).toArray();
    return [...new Set(rows.map((r) => r.userId))];
  }

  async reports(query: unknown): Promise<PanelReportQueue> {
    const q = await this.moderation.madpQueue(query, await this.members());
    const ids = q.reports.flatMap((r) => (r.subject ? [r.subject.userId] : []));
    const rows = await this.store.people
      .find({ userId: { $in: ids }, mergedInto: null }, { projection: { userId: 1 } })
      .toArray();
    const person = new Map(rows.map((r) => [r.userId, r._id]));
    return {
      counts: q.counts,
      reports: q.reports.map((r) => ({
        ...r,
        subjectPersonId: r.subject ? (person.get(r.subject.userId) ?? null) : null,
      })),
    };
  }

  async act(reportId: string, body: unknown, by: string): Promise<{ ok: true }> {
    const { action, note } = parse(PanelReportActionSchema, body);
    if (action !== 'suspend_user') {
      await this.moderation.madpAct(
        by,
        reportId,
        { action, note, clientActionId: randomUUID() },
        await this.members(),
      );
      return { ok: true };
    }
    const net = await this.tenant.scoped();
    const report = await net.network_reports.findOne({ _id: reportId });
    const person =
      report?.subjectUserId &&
      (await this.store.people.findOne({ userId: report.subjectUserId, mergedInto: null }));
    if (!person)
      throw new AppError(
        'VALIDATION_FAILED',
        'This person is not a member of a panel. SampConnect’s own moderators decide about them.',
      );
    // The person first: a report must never be closed while they are still there.
    await this.people.suspend(person._id, { reason: note }, by);
    await this.moderation.madpSuspended(by, reportId, note);
    return { ok: true };
  }

  /** What was done in Connect by MADP and by moderation, newest first. */
  async auditLog(before?: string): Promise<{ items: PanelAuditEntry[]; next: string | null }> {
    const tenantId = await this.tenant.id();
    const rows = await this.db
      .collection('audit_logs')
      .find(
        {
          tenantId,
          $or: [
            { action: { $regex: '^panel_network\\.' } },
            // `by` is MADP's admin: what SampConnect's own moderators did stays there.
            { action: { $regex: '^network\\.moderation\\.' }, 'metadata.by': { $type: 'string' } },
            { action: 'network.reported', actorId: { $in: await this.members() } },
          ],
          ...(before && !Number.isNaN(Date.parse(before)) ? { at: { $lt: new Date(before) } } : {}),
        },
        { sort: { at: -1 }, limit: 51 },
      )
      .toArray();
    const page = rows.slice(0, 50);
    return {
      items: page.map((r) => {
        const { by, ...detail } = (r.metadata ?? {}) as Record<string, unknown>;
        return {
          id: String(r._id),
          at: (r.at as Date).toISOString(),
          action: r.action as string,
          by: typeof by === 'string' ? by : null,
          target: (r.target ?? null) as PanelAuditEntry['target'],
          detail,
        };
      }),
      next: rows.length > 50 ? (page.at(-1)!.at as Date).toISOString() : null,
    };
  }

  async analytics(now = new Date()): Promise<PanelAnalytics> {
    const tenantId = await this.tenant.id();
    const members = await this.members();
    const who = { $in: members };
    const from = new Date(Math.floor(now.getTime() / DAY_MS) * DAY_MS - (DAYS - 1) * DAY_MS);
    const byDay = async (collection: string, field: string, match: object = {}, count?: object) => {
      const rows = await this.db
        .collection(collection)
        .aggregate<{ _id: string; n: number }>([
          { $match: { ...match, [field]: { $gte: from } } },
          {
            $group: {
              _id: { day: { $dateToString: { date: `$${field}`, format: '%Y-%m-%d' } }, ...count },
            },
          },
          { $group: { _id: '$_id.day', n: { $sum: 1 } } },
        ])
        .toArray();
      return new Map(rows.map((r) => [r._id, r.n]));
    };
    const perDoc = { id: '$_id' };
    // One row per direction, and with somebody outside the panels only one of them is a member's.
    const pair = {
      a: { $min: ['$userId', '$otherUserId'] },
      b: { $max: ['$userId', '$otherUserId'] },
    };
    const pairs = async () =>
      (
        await this.db
          .collection('network_connections')
          .aggregate<{ n: number }>([
            { $match: { tenantId, userId: who } },
            { $group: { _id: pair } },
            { $count: 'n' },
          ])
          .toArray()
      )[0]?.n ?? 0;
    const count = (c: string, f: object) => this.db.collection(c).countDocuments(f);
    const [opened, connections, messages, reactions, ...totals] = await Promise.all([
      // Every launch signs in a device of its own.
      byDay('devices', 'createdAt', { tenantId, userId: who }, { user: '$userId' }),
      byDay('network_connections', 'connectedAt', { tenantId, userId: who }, pair),
      byDay('messages', 'createdAt', { tenantId, senderId: who }, perDoc),
      byDay('connect_post_marks', 'reactedAt', {}, perDoc),
      count('network_profiles', { tenantId, 'panel.state': 'listed' }),
      pairs(),
      count('network_requests', {
        tenantId,
        status: 'pending',
        $or: [{ fromUserId: who }, { toUserId: who }],
      }),
      count('messages', { tenantId, senderId: who }),
      count('connect_posts', { status: 'published' }),
      count('connect_communities', { open: true }),
      count('network_reports', {
        tenantId,
        status: 'open',
        $or: [{ subjectUserId: who }, { reporterId: who }],
      }),
    ]);
    const [listed, rows, pendingRequests, sent, posts, communities, openReports] =
      totals as number[];
    return {
      days: Array.from({ length: DAYS }, (_, i) => {
        const day = new Date(from.getTime() + i * DAY_MS).toISOString().slice(0, 10);
        return {
          day,
          opened: opened.get(day) ?? 0,
          connections: connections.get(day) ?? 0,
          messages: messages.get(day) ?? 0,
          reactions: reactions.get(day) ?? 0,
        };
      }),
      totals: {
        listed: listed!,
        connections: rows!,
        pendingRequests: pendingRequests!,
        messages: sent!,
        posts: posts!,
        communities: communities!,
        openReports: openReports!,
      },
    };
  }
}
