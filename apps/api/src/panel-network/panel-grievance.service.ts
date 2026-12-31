import { Inject, Injectable } from '@nestjs/common';
import { MongoServerError, type Collection, type Db, type Filter } from 'mongodb';
import {
  AnswerGrievanceSchema,
  GRIEVANCE_ACK_HOURS,
  GRIEVANCE_RESOLVE_DAYS,
  GrievanceListSchema,
  SendGrievanceSchema,
  type AdminGrievance,
  type AdminGrievancePage,
  type Grievance,
  type GrievanceKind,
  type GrievanceState,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MONGO_DB } from '../database/database.module.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RateLimitService } from '../redis/redis.module.js';
import { PanelStore } from './panel-store.js';
import { PanelSupportService } from './panel-support.service.js';

interface GrievanceDoc {
  /** The ticket number. */
  _id: string;
  /** The panel account it came from, `<panel>:<member id on the panel>`. */
  accountId: string;
  panel: string;
  clientId: string;
  kind: GrievanceKind;
  text: string;
  state: GrievanceState;
  createdAt: Date;
  ackDueAt: Date;
  dueAt: Date;
  acknowledgedAt: Date | null;
  resolvedAt: Date | null;
  replies: { clientId: string; text: string; by: string; at: Date }[];
  memberUnread: number;
}

const HOUR_MS = 3_600_000;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const iso = (d: Date | null) => d?.toISOString() ?? null;

/**
 * Complaints to the Grievance Officer (docs/panel-network.md → Complaints). A member writes one in
 * Settings and gets a ticket number; the team answers in MADP. Kept apart from the support chat, so
 * the time limits can be seen and nothing gets lost in a conversation.
 */
@Injectable()
export class PanelGrievanceService {
  /** Told when a complaint is answered (PanelAlertsService). */
  answered: (accountId: string) => void = () => undefined;
  /** Told when the member read the answers. */
  read: (userId: string) => void = () => undefined;

  private readonly rows: Collection<GrievanceDoc>;
  private readonly counters: Collection<{ _id: string; last: number }>;

  constructor(
    @Inject(MONGO_DB) db: Db,
    private readonly store: PanelStore,
    private readonly support: PanelSupportService,
    private readonly network: NetworkTenant,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
  ) {
    this.rows = db.collection('panel_grievances');
    this.counters = db.collection('panel_grievance_counters');
  }

  // ─── the member ─────────────────────────────────────────────────────────────

  async list(ctx: TenantContext): Promise<{ items: Grievance[] }> {
    const ids = (await this.support.mine(ctx)).map((a) => a._id);
    const rows = await this.rows
      .find({ accountId: { $in: ids } }, { sort: { createdAt: -1 }, limit: 50 })
      .toArray();
    const read = rows.filter((r) => r.memberUnread).map((r) => r._id);
    if (read.length) {
      this.read(ctx.userId);
      await this.rows.updateMany({ _id: { $in: read } }, { $set: { memberUnread: 0 } });
    }
    return { items: rows.map((r) => this.view(r)) };
  }

  async send(ctx: TenantContext, body: unknown): Promise<Grievance> {
    const req = parse(SendGrievanceSchema, body);
    const mine = await this.support.mine(ctx);
    // Somebody on several panels writes from the one they came in through last.
    const account = [...mine].sort(
      (a, b) => (b.openedAt?.getTime() ?? 0) - (a.openedAt?.getTime() ?? 0),
    )[0];
    if (!account)
      throw new AppError('CONFLICT', 'Write to the Grievance Officer by e-mail', {
        reason: 'no_panel',
      });
    const once = { accountId: account._id, clientId: req.clientId };
    const again = await this.rows.findOne({
      accountId: { $in: mine.map((a) => a._id) },
      clientId: req.clientId,
    });
    if (again) return this.view(again);
    await this.rateLimit.consume('grievance', ctx.userId);
    const now = new Date();
    const doc: GrievanceDoc = {
      _id: await this.ticket(now),
      ...once,
      panel: account.panel,
      kind: req.kind,
      text: req.text,
      state: 'new',
      createdAt: now,
      ackDueAt: new Date(now.getTime() + GRIEVANCE_ACK_HOURS * HOUR_MS),
      dueAt: new Date(now.getTime() + GRIEVANCE_RESOLVE_DAYS * 24 * HOUR_MS),
      acknowledgedAt: null,
      resolvedAt: null,
      replies: [],
      memberUnread: 0,
    };
    try {
      await this.rows.insertOne(doc);
    } catch (e) {
      // The same complaint a moment ago, from a second press.
      const first =
        e instanceof MongoServerError && e.code === 11000 ? await this.rows.findOne(once) : null;
      if (first) return this.view(first);
      throw e;
    }
    await this.record('self', 'sent', doc);
    return this.view(doc);
  }

  /** SC-2026-000042: one row of numbers per year, never the same one twice. */
  private async ticket(now: Date): Promise<string> {
    const year = String(now.getUTCFullYear());
    const c = await this.counters.findOneAndUpdate(
      { _id: year },
      { $inc: { last: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    return `SC-${year}-${String(c!.last).padStart(6, '0')}`;
  }

  /** Answers these accounts have not seen, for the badge and the bell of the dashboard. */
  async waitingFor(
    accountIds: string[],
  ): Promise<{ count: number; at: string; news?: boolean } | null> {
    const rows = await this.rows
      .find(
        { accountId: { $in: accountIds }, memberUnread: { $gt: 0 } },
        { projection: { memberUnread: 1, replies: { $slice: -1 } } },
      )
      .toArray();
    const at = Math.max(0, ...rows.map((r) => r.replies[0]?.at.getTime() ?? 0));
    return rows.length
      ? {
          count: rows.reduce((n, r) => n + r.memberUnread, 0),
          at: new Date(at).toISOString(),
        }
      : null;
  }

  private view(d: GrievanceDoc): Grievance {
    return {
      ticket: d._id,
      kind: d.kind,
      text: d.text,
      state: d.state,
      createdAt: d.createdAt.toISOString(),
      ackDueAt: d.ackDueAt.toISOString(),
      dueAt: d.dueAt.toISOString(),
      acknowledgedAt: iso(d.acknowledgedAt),
      resolvedAt: iso(d.resolvedAt),
      replies: d.replies.map((r) => ({ text: r.text, at: r.at.toISOString() })),
    };
  }

  // ─── MADP ───────────────────────────────────────────────────────────────────

  async adminList(query: unknown): Promise<AdminGrievancePage> {
    const q = parse(GrievanceListSchema, query);
    const base: Filter<GrievanceDoc> = {
      accountId: { $nin: await this.store.closedTeens() },
      ...(q.panels !== undefined
        ? { panel: { $in: q.panels.split(',').filter((p) => /^[a-z0-9-]{2,40}$/.test(p)) } }
        : {}),
    };
    if (q.q) {
      const re = { $regex: escapeRe(q.q), $options: 'i' };
      const people = await this.store.people
        .find({ displayName: re }, { projection: { _id: 1 }, limit: 500 })
        .toArray();
      const accounts = await this.store.accounts
        .find({ personId: { $in: people.map((p) => p._id) } }, { projection: { _id: 1 } })
        .toArray();
      base.$or = [{ _id: re }, { accountId: { $in: accounts.map((a) => a._id) } }];
    }
    const now = new Date();
    const late = {
      $and: [
        {
          $or: [
            { state: 'new' as const, ackDueAt: { $lt: now } },
            { state: { $ne: 'resolved' as const }, dueAt: { $lt: now } },
          ],
        },
      ],
    };
    const where = (s: string): Filter<GrievanceDoc> =>
      s === 'open'
        ? { ...base, state: { $ne: 'resolved' } }
        : s === 'overdue'
          ? { ...base, ...late }
          : s === 'resolved'
            ? { ...base, state: 'resolved' }
            : base;
    const [rows, open, overdue, resolved] = await Promise.all([
      this.rows
        .find(where(q.state))
        // What is due first comes first; finished ones the newest first.
        .sort(q.state === 'open' || q.state === 'overdue' ? { dueAt: 1 } : { createdAt: -1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .toArray(),
      this.rows.countDocuments(where('open')),
      this.rows.countDocuments(where('overdue')),
      this.rows.countDocuments(where('resolved')),
    ]);
    const counts = { open, overdue, resolved };
    return {
      items: await this.forTeam(rows),
      total: q.state === 'all' ? open + resolved : counts[q.state],
      page: q.page,
      limit: q.limit,
      counts,
    };
  }

  private async forTeam(rows: GrievanceDoc[]): Promise<AdminGrievance[]> {
    const accounts = await this.store.accounts
      .find({ _id: { $in: rows.map((r) => r.accountId) } })
      .toArray();
    const people = await this.store.people
      .find({ _id: { $in: accounts.map((a) => a.personId) } })
      .toArray();
    const account = new Map(accounts.map((a) => [a._id, a]));
    const person = new Map(people.map((p) => [p._id, p]));
    const now = new Date();
    return rows.map((d) => {
      const a = account.get(d.accountId);
      const p = a && person.get(a.personId);
      return {
        ...this.view(d),
        panel: d.panel,
        externalUserId: d.accountId.slice(d.panel.length + 1),
        personId: a?.personId ?? '',
        displayName: p?.displayName ?? 'Member',
        overdue:
          d.state !== 'resolved' && (d.dueAt < now || (d.state === 'new' && d.ackDueAt < now)),
        replies: d.replies.map((r) => ({ text: r.text, at: r.at.toISOString(), by: r.by })),
      };
    });
  }

  async adminOpen(ticket: string): Promise<AdminGrievance> {
    const d = await this.rows.findOne({ _id: ticket });
    if (!d) throw notFound('Complaint');
    return (await this.forTeam([d]))[0]!;
  }

  /** The first answer acknowledges it. A solved one can be answered again; it stays solved. */
  async adminAnswer(ticket: string, body: unknown, by: string): Promise<AdminGrievance> {
    const req = parse(AnswerGrievanceSchema, body);
    const d = await this.rows.findOne({ _id: ticket });
    if (!d) throw notFound('Complaint');
    const at = new Date();
    const state = req.resolve || d.state === 'resolved' ? 'resolved' : 'acknowledged';
    const r = await this.rows.updateOne(
      { _id: ticket, 'replies.clientId': { $ne: req.clientId } },
      {
        $set: {
          state,
          acknowledgedAt: d.acknowledgedAt ?? at,
          resolvedAt: state === 'resolved' ? (d.resolvedAt ?? at) : null,
        },
        $push: { replies: { clientId: req.clientId, text: req.text, by, at } },
        $inc: { memberUnread: 1 },
      },
    );
    if (r.modifiedCount) {
      await this.record(by, req.resolve ? 'resolved' : 'answered', d);
      this.answered(d.accountId);
    }
    return this.adminOpen(ticket);
  }

  private async record(by: string, action: string, d: GrievanceDoc) {
    await this.audit.record({
      tenantId: await this.network.id(),
      actorId: null,
      action: `panel_network.grievance.${action}`,
      target: { type: 'grievance', id: d._id },
      metadata: { by, kind: d.kind },
    });
  }
}
