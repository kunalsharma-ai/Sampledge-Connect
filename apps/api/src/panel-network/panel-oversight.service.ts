import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import {
  MadpMembersQuerySchema,
  PANEL_STATES,
  PanelReportActionSchema,
  type ActiveCount,
  type MadpMembersPage,
  type PanelActivity,
  type PanelAnalytics,
  type PanelAuditEntry,
  type PanelReportQueue,
} from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import { MONGO_DB } from '../database/database.module.js';
import { ModerationService } from '../network/moderation.service.js';
import { AUTO_REPORTER, StatusService } from '../network/status.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PanelNetworkService } from './panel-network.service.js';
import { PANEL_PUSH } from './panel-alerts.service.js';
import { PanelStore } from './panel-store.js';

const DAY_MS = 86_400_000;
const DAYS = 30;
const MEMBERS_PAGE = 50;

/** Reports, the log and the numbers MADP shows (docs/panel-network.md → MADP's screens). */
@Injectable()
export class PanelOversightService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    private readonly store: PanelStore,
    private readonly tenant: NetworkTenant,
    private readonly moderation: ModerationService,
    private readonly people: PanelNetworkService,
    private readonly statuses: StatusService,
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
    const net = await this.tenant.scoped();
    const ofStatus = q.reports.filter((r) => r.targetType === 'status').map((r) => r.targetId);
    const [media, auto, before] = await Promise.all([
      this.statuses.reviewMedia(ofStatus),
      net.network_reports
        .find(
          { targetId: { $in: ofStatus }, reporterId: AUTO_REPORTER },
          { projection: { targetId: 1 } },
        )
        .toArray(),
      net.network_reports
        .aggregate<{ _id: string; things: string[] }>([
          { $match: { subjectUserId: { $in: ids }, 'resolution.action': 'remove_content' } },
          { $group: { _id: '$subjectUserId', things: { $addToSet: '$targetId' } } },
        ])
        .toArray(),
    ]);
    const automatic = new Set(auto.map((r) => r.targetId));
    const removed = new Map(before.map((r) => [r._id, r.things]));
    return {
      counts: q.counts,
      reports: q.reports.map((r) => ({
        ...r,
        subjectPersonId: r.subject ? (person.get(r.subject.userId) ?? null) : null,
        automatic: automatic.has(r.targetId),
        media: media.get(r.targetId) ?? null,
        removedBefore: r.subject
          ? (removed.get(r.subject.userId) ?? []).filter((t) => t !== r.targetId).length
          : 0,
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

  /** When each member last used SampConnect. A browser that only gets notifications is no use of it. */
  private async lastSeen(userIds?: string[]): Promise<Map<string, number>> {
    const tenantId = await this.tenant.id();
    const rows = await this.db
      .collection('devices')
      .aggregate<{ _id: string; at: Date }>([
        {
          $match: {
            tenantId,
            userId: { $in: userIds ?? (await this.members()) },
            signInMethod: { $ne: PANEL_PUSH },
          },
        },
        { $group: { _id: '$userId', at: { $max: '$lastSeenAt' } } },
      ])
      .toArray();
    return new Map(rows.map((r) => [r._id, r.at.getTime()]));
  }

  /** Everybody who came from MADP and was not merged into somebody else, with their panels. */
  private async everyone() {
    const [people, accounts, panels, seen] = await Promise.all([
      this.store.people
        .find(
          { mergedInto: null },
          {
            projection: {
              userId: 1,
              displayName: 1,
              audience: 1,
              state: 1,
              deletedAt: 1,
              createdAt: 1,
            },
          },
        )
        .toArray(),
      this.store.accounts.find({}, { projection: { panel: 1, personId: 1 } }).toArray(),
      this.store.panels.find({}, { sort: { _id: 1 } }).toArray(),
      this.lastSeen(),
    ]);
    const of = new Map<string, Set<string>>();
    for (const a of accounts) of.set(a.personId, (of.get(a.personId) ?? new Set()).add(a.panel));
    return {
      panels,
      rows: people.map((p) => ({
        ...p,
        state: p.deletedAt ? ('deleted' as const) : p.state,
        panels: [...(of.get(p._id) ?? [])].sort(),
        seen: seen.get(p.userId) ?? null,
      })),
    };
  }

  async activity(now = new Date()): Promise<PanelActivity> {
    const { panels, rows } = await this.everyone();
    const here = rows.filter((r) => r.state !== 'deleted');
    const tally = (list: typeof rows): ActiveCount => {
      const since = (days: number) =>
        list.filter((r) => r.seen && r.seen > now.getTime() - days * DAY_MS).length;
      return { accounts: list.length, day: since(1), week: since(7), month: since(30) };
    };
    return {
      at: now.toISOString(),
      all: tally(here),
      panels: panels.map((p) => ({
        panel: p._id,
        name: p.name,
        ...tally(here.filter((r) => r.panels.includes(p._id))),
      })),
      audiences: {
        adult: tally(here.filter((r) => r.audience === 'adult')),
        teen: tally(here.filter((r) => r.audience === 'teen')),
      },
      never: here.filter((r) => !r.seen).length,
      states: Object.fromEntries(
        PANEL_STATES.map((s) => [s, here.filter((r) => r.state === s).length]),
      ) as PanelActivity['states'],
      deleted: rows.length - here.length,
    };
  }

  /** The Console's list. Names, panels and dates; never a contact detail or anything written. */
  async memberList(query: unknown, now = Date.now()): Promise<MadpMembersPage> {
    const q = parse(MadpMembersQuerySchema, query);
    const words = q.q.toLowerCase();
    const limit = { day: 1, week: 7, month: 30 };
    const rows = (await this.everyone()).rows
      .filter(
        (r) =>
          (!words || r.displayName.toLowerCase().includes(words)) &&
          (!q.panel || r.panels.includes(q.panel)) &&
          (!q.audience || r.audience === q.audience) &&
          (!q.state || r.state === q.state) &&
          (!q.active ||
            (q.active === 'never' ? !r.seen : !!r.seen && r.seen > now - limit[q.active] * DAY_MS)),
      )
      .sort((a, b) => (b.seen ?? 0) - (a.seen ?? 0) || +b.createdAt - +a.createdAt);
    return {
      total: rows.length,
      pageSize: MEMBERS_PAGE,
      items: rows.slice((q.page - 1) * MEMBERS_PAGE, q.page * MEMBERS_PAGE).map((r) => ({
        userId: r.userId,
        name: r.state === 'deleted' ? 'Deleted account' : r.displayName,
        audience: r.audience,
        panels: r.panels,
        state: r.state,
        createdAt: r.createdAt.toISOString(),
        lastActiveAt: r.seen ? new Date(r.seen).toISOString() : null,
      })),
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
    const [opened, connections, messages, ...totals] = await Promise.all([
      // Every launch signs in a device of its own.
      byDay(
        'devices',
        'createdAt',
        { tenantId, userId: who, signInMethod: { $ne: PANEL_PUSH } },
        { user: '$userId' },
      ),
      byDay('network_connections', 'connectedAt', { tenantId, userId: who }, pair),
      byDay('messages', 'createdAt', { tenantId, senderId: who }, perDoc),
      count('network_profiles', { tenantId, 'panel.state': 'listed' }),
      pairs(),
      count('network_requests', {
        tenantId,
        status: 'pending',
        $or: [{ fromUserId: who }, { toUserId: who }],
      }),
      count('messages', { tenantId, senderId: who }),
      count('network_reports', {
        tenantId,
        status: 'open',
        $or: [{ subjectUserId: who }, { reporterId: who }],
      }),
    ]);
    const [listed, rows, pendingRequests, sent, openReports] = totals as number[];
    return {
      days: Array.from({ length: DAYS }, (_, i) => {
        const day = new Date(from.getTime() + i * DAY_MS).toISOString().slice(0, 10);
        return {
          day,
          opened: opened.get(day) ?? 0,
          connections: connections.get(day) ?? 0,
          messages: messages.get(day) ?? 0,
        };
      }),
      totals: {
        listed: listed!,
        connections: rows!,
        pendingRequests: pendingRequests!,
        messages: sent!,
        openReports: openReports!,
      },
      activity: await this.activity(now),
    };
  }
}
