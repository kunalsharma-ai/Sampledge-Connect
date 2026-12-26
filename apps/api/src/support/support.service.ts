import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  CreateSupportQuerySchema,
  SupportListQuerySchema,
  SupportReplySchema,
  UpdateSupportQuerySchema,
  type SupportQuery,
  type SupportQueryList,
  type SupportStatus,
  type SupportTopic,
  type VoiceStatus,
} from '@sampledge/contracts';
import { forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { SupportQueryDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { VoiceDeskService } from '../voice/voice-desk.service.js';
import { VoiceSettingsService, type VoiceDesk } from '../voice/voice-settings.service.js';
import { VoiceService } from '../voice/voice.service.js';

const LIST_LIMIT = 200;
const CATEGORY: Record<SupportTopic, string> = {
  question: 'question',
  problem: 'technical',
  idea: 'feature',
  account: 'account',
  other: 'other',
};
/** Phones with an older app know four statuses. */
const OLD_STATUS: Record<VoiceStatus, SupportStatus> = {
  open: 'open',
  in_progress: 'in_progress',
  needs_info: 'answered',
  answered: 'answered',
  resolved: 'resolved',
  closed: 'resolved',
};

/**
 * The Help center's older routes (docs/help-center.md), kept for phones that haven't updated.
 * A question is a Your Voice submission (docs/your-voice.md): the same records, rules, history
 * and notifications, in the shape those apps read.
 */
@Injectable()
export class SupportService {
  constructor(
    private readonly db: TenantDb,
    private readonly voice: VoiceService,
    private readonly desks: VoiceDeskService,
    private readonly settings: VoiceSettingsService,
  ) {}

  async create(ctx: TenantContext, body: unknown): Promise<SupportQuery> {
    const b = parse(CreateSupportQuerySchema, body);
    const { doc } = await this.voice.add(ctx, {
      clientId: b.clientId,
      categoryId: await this.category(ctx, b.route, b.topic),
      title: b.subject,
      body: b.body,
      topic: b.topic,
      route: b.route,
      featureId: b.featureId ?? null,
      priority: 'normal',
      attachmentIds: [],
      share: 'private',
    });
    return this.one(doc);
  }

  /** The matching category, or the first one left when a team switched it off. */
  private async category(ctx: TenantContext, route: 'org' | 'platform', topic: SupportTopic) {
    const { categories } = await this.settings.rules(ctx, route);
    return (categories.find((c) => c.id === CATEGORY[topic]) ?? categories[0])?.id ?? 'other';
  }

  async listMine(ctx: TenantContext, q: unknown): Promise<SupportQueryList> {
    return this.list({ tenantId: ctx.tenantId, requesterId: ctx.userId }, q);
  }

  async listOrg(ctx: TenantContext, q: unknown): Promise<SupportQueryList> {
    await this.settings.desk(ctx, 'org');
    return this.list({ tenantId: ctx.tenantId, $or: [{ route: 'org' }, { viaOrg: true }] }, q);
  }

  async listPlatform(ctx: TenantContext, q: unknown): Promise<SupportQueryList> {
    await this.settings.desk(ctx, 'platform');
    return this.list({ route: 'platform' }, q, true);
  }

  private async list(
    who: Filter<SupportQueryDoc>,
    q: unknown,
    withOrg = false,
  ): Promise<SupportQueryList> {
    const { status } = parse(SupportListQuerySchema, q ?? {});
    const wanted = (Object.keys(OLD_STATUS) as VoiceStatus[]).filter((s) =>
      status === 'all'
        ? true
        : status === 'active'
          ? OLD_STATUS[s] !== 'resolved'
          : OLD_STATUS[s] === status,
    );
    const rows = await this.db.supportQueriesAllTenants
      .find({ $and: [who, { status: { $in: wanted } }] } as Filter<SupportQueryDoc>)
      .sort({ updatedAt: -1 })
      .limit(LIST_LIMIT)
      .toArray();
    return { items: await this.toViews(rows, withOrg) };
  }

  async get(ctx: TenantContext, id: string): Promise<SupportQuery> {
    return this.one((await this.load(ctx, id)).doc);
  }

  async reply(ctx: TenantContext, id: string, body: unknown): Promise<SupportQuery> {
    const b = parse(SupportReplySchema, body);
    const { doc, desk } = await this.load(ctx, id);
    return this.one(
      await this.voice.addReply(ctx, doc, desk ? 'org' : 'requester', {
        ...b,
        attachmentIds: [],
        needsInfo: false,
      }),
    );
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<SupportQuery> {
    const b = parse(UpdateSupportQuerySchema, body);
    const { desk } = await this.load(ctx, id);
    if (desk) {
      await this.desks.update(desk, id, b);
    } else {
      // The asker may only close or reopen their own.
      if (b.route || (b.status !== 'resolved' && b.status !== 'open')) throw forbidden();
      await this.voice.update(ctx, id, { status: b.status });
    }
    return this.one((await this.load(ctx, id)).doc);
  }

  async platformReply(
    ctx: TenantContext,
    tenantId: string,
    id: string,
    body: unknown,
  ): Promise<SupportQuery> {
    const desk = await this.settings.desk(ctx, 'platform');
    const b = parse(SupportReplySchema, body);
    const doc = await this.platformDoc(desk, tenantId, id);
    return this.one(
      await this.voice.addReply(ctx, doc, 'platform', {
        ...b,
        attachmentIds: [],
        needsInfo: false,
      }),
      true,
    );
  }

  async platformUpdate(
    ctx: TenantContext,
    tenantId: string,
    id: string,
    body: unknown,
  ): Promise<SupportQuery> {
    const desk = await this.settings.desk(ctx, 'platform');
    const { status } = parse(UpdateSupportQuerySchema, body);
    await this.platformDoc(desk, tenantId, id);
    if (status) await this.desks.update(desk, id, { status });
    return this.one(await this.platformDoc(desk, tenantId, id), true);
  }

  private async platformDoc(desk: VoiceDesk, tenantId: string, id: string) {
    const doc = await this.desks.load(desk, id);
    if (doc.tenantId !== tenantId) throw notFound('Query');
    return doc;
  }

  /** The asker's own, or one on the desk of the person asking. */
  private async load(
    ctx: TenantContext,
    id: string,
  ): Promise<{ doc: SupportQueryDoc; desk: VoiceDesk | null }> {
    const doc = await this.db.for(ctx.tenantId).support_queries.findOne({ _id: id });
    if (!doc) throw notFound('Query');
    if (doc.requesterId === ctx.userId) return { doc, desk: null };
    const desk = await this.settings.desk(ctx, 'org').catch(() => null);
    if (!desk || (doc.route !== 'org' && !doc.viaOrg)) throw notFound('Query');
    return { doc, desk };
  }

  private async one(doc: SupportQueryDoc, withOrg = false): Promise<SupportQuery> {
    return (await this.toViews([doc], withOrg))[0]!;
  }

  private async toViews(docs: SupportQueryDoc[], withOrg: boolean): Promise<SupportQuery[]> {
    if (!docs.length) return [];
    const [users, orgs] = await Promise.all([
      this.db.raw
        .collection<{ _id: string; displayName: string; email: string }>('users')
        .find(
          { _id: { $in: [...new Set(docs.map((d) => d.requesterId))] } },
          { projection: { displayName: 1, email: 1 } },
        )
        .toArray(),
      withOrg
        ? this.db.tenants
            .find(
              { _id: { $in: [...new Set(docs.map((d) => d.tenantId))] } },
              { projection: { name: 1 } },
            )
            .toArray()
        : [],
    ]);
    const byId = new Map(users.map((u) => [u._id, u]));
    const orgName = new Map(orgs.map((o) => [o._id, o.name]));
    return docs.map((d) => ({
      queryId: d._id,
      tenantId: d.tenantId,
      ...(withOrg ? { organizationName: orgName.get(d.tenantId) ?? '' } : {}),
      requesterId: d.requesterId,
      requesterName: byId.get(d.requesterId)?.displayName ?? 'Former member',
      requesterEmail: byId.get(d.requesterId)?.email ?? '',
      subject: d.subject,
      body: d.body,
      topic: d.topic,
      featureId: d.featureId,
      route: d.route,
      status: OLD_STATUS[d.status],
      replies: d.replies.map((r) => ({
        replyId: r._id,
        side: r.side,
        authorId: r.authorId,
        authorName: r.authorName,
        text: r.text || (r.files?.length ? r.files.map((f) => f.fileName).join(', ') : ''),
        createdAt: r.createdAt.toISOString(),
      })),
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
      lastReplyAt: d.lastReplyAt?.toISOString() ?? null,
      lastReplySide: d.lastReplySide,
    }));
  }
}
