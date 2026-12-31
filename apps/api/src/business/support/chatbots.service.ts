import { Inject, Injectable } from '@nestjs/common';
import {
  BOT_TEMPLATES,
  BotFlowSchema,
  ChatbotSwitchSchema,
  CreateChatbotSchema,
  SaveChatbotSchema,
  botProblems,
  type BotNumbers,
  type BotStatus,
  type Chatbot,
  type ChatbotDetail,
  type ChatbotHome,
} from '@sampledge/contracts';
import { AuditService } from '../../audit/audit.service.js';
import { InboxService } from '../../client-inbox/inbox.service.js';
import { AppError, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type { ChatbotDoc } from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { BusinessReachService } from '../reach/business-reach.service.js';
import { BusinessAccessService } from '../business-access.service.js';
import { SupportDesk } from './support-desk.service.js';

const KEEP_VERSIONS = 50;
const DAYS_30 = 30 * 86_400_000;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Business → Chatbot (docs/chatbot.md): editing, publishing and the numbers. */
@Injectable()
export class ChatbotsService {
  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly reach: BusinessReachService,
    private readonly inbox: InboxService,
    private readonly desk: SupportDesk,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private async changed(ctx: TenantContext, id: string, action: string, name: string) {
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: `chatbot.${action}`,
      target: { type: 'chatbot', id },
      metadata: { name },
    });
    const people = await this.access.holders(ctx.tenantId, 'chatbot');
    this.realtime.toUsers(ctx.tenantId, people, 'business:changed', { area: 'chatbots', id });
  }

  private async load(ctx: TenantContext, id: string): Promise<ChatbotDoc> {
    const b = await this.db.for(ctx.tenantId).chatbots.findOne({ _id: id });
    if (!b) throw notFound('Chatbot');
    return b;
  }

  private async view(tenantId: string, docs: ChatbotDoc[]): Promise<Chatbot[]> {
    const t = this.db.for(tenantId);
    const [users, live, widgets] = await Promise.all([
      t.users
        .find({ _id: { $in: docs.map((d) => d.updatedBy) } }, { projection: { displayName: 1 } })
        .toArray(),
      t.chatbot_versions
        .find({ $or: [{ botId: '-' }, ...docs.map((d) => ({ botId: d._id, version: d.version }))] })
        .toArray(),
      t.web_widgets.find({}, { projection: { settings: 1 } }).toArray(),
    ]);
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    const flow = new Map(live.map((v) => [v.botId, v.flow]));
    return docs.map((d) => ({
      id: d._id,
      name: d.name,
      status: d.status,
      flow: d.flow,
      version: d.version,
      publishedAt: d.publishedAt?.toISOString() ?? null,
      changed: !same(flow.get(d._id), d.flow),
      onSampConnect: d.onSampConnect,
      websites: widgets.filter((w) => w.settings.botId === d._id).map((w) => w.settings.name),
      problems: botProblems(d.flow),
      updatedAt: d.updatedAt.toISOString(),
      updatedByName: name.get(d.updatedBy) ?? null,
    }));
  }

  /** Chats of the last 30 days, per chatbot. */
  private async totals(tenantId: string) {
    const rows = await this.db
      .for(tenantId)
      .chatbot_sessions.aggregate<{ _id: { botId: string; outcome: string }; n: number }>([
        {
          $match: {
            startedAt: { $gte: new Date(Date.now() - DAYS_30) },
            conversationId: { $ne: null },
          },
        },
        { $group: { _id: { botId: '$botId', outcome: '$outcome' }, n: { $sum: 1 } } },
      ])
      .toArray();
    const out = new Map<string, Omit<BotNumbers, 'steps'>>();
    for (const r of rows) {
      const n = out.get(r._id.botId) ?? { chats: 0, solved: 0, human: 0, left: 0 };
      n.chats += r.n;
      if (r._id.outcome !== 'open') n[r._id.outcome as 'solved' | 'human' | 'left'] += r.n;
      out.set(r._id.botId, n);
    }
    return out;
  }

  async home(ctx: TenantContext): Promise<ChatbotHome> {
    const t = this.db.for(ctx.tenantId);
    const [docs, limits, settings, connector, agentFree, openNow, totals] = await Promise.all([
      t.chatbots.find({}, { sort: { updatedAt: -1 } }).toArray(),
      this.access.supportLimits(ctx.tenantId),
      this.inbox.settings(ctx.tenantId),
      this.reach.connector(ctx.tenantId),
      this.inbox.someoneFree(ctx.tenantId),
      this.desk.openNow(ctx.tenantId),
      this.totals(ctx.tenantId),
    ]);
    const none = { chats: 0, solved: 0, human: 0, left: 0 };
    return {
      bots: (await this.view(ctx.tenantId, docs)).map(({ flow, problems, ...b }) => ({
        ...b,
        steps: flow.steps.length,
        problems: problems.length,
        numbers: totals.get(b.id) ?? none,
      })),
      max: limits.maxChatbots,
      chatLink: `${(this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '')}/b/${connector.webhookKey}`,
      teams: settings.teams.map((x) => ({ teamId: x.teamId, name: x.name })),
      agentFree,
      openNow,
    };
  }

  async detail(ctx: TenantContext, id: string): Promise<ChatbotDetail> {
    const doc = await this.load(ctx, id);
    const t = this.db.for(ctx.tenantId);
    const [[bot], versions, totals, steps] = await Promise.all([
      this.view(ctx.tenantId, [doc]),
      t.chatbot_versions
        .find({ botId: id }, { sort: { version: -1 }, limit: 20, projection: { flow: 0 } })
        .toArray(),
      this.totals(ctx.tenantId),
      t.chatbot_sessions
        .aggregate<{ _id: string; n: number }>([
          {
            $match: {
              botId: id,
              startedAt: { $gte: new Date(Date.now() - DAYS_30) },
              conversationId: { $ne: null },
            },
          },
          { $unwind: '$visited' },
          { $group: { _id: '$visited', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const users = await t.users
      .find(
        { _id: { $in: versions.map((v) => v.publishedBy) } },
        { projection: { displayName: 1 } },
      )
      .toArray();
    return {
      bot: bot!,
      numbers: {
        ...(totals.get(id) ?? { chats: 0, solved: 0, human: 0, left: 0 }),
        steps: Object.fromEntries(steps.map((s) => [s._id, s.n])),
      },
      versions: versions.map((v) => ({
        version: v.version,
        at: v.createdAt.toISOString(),
        byName: users.find((u) => u._id === v.publishedBy)?.displayName ?? null,
      })),
    };
  }

  private async assertRoom(tenantId: string) {
    const { maxChatbots } = await this.access.supportLimits(tenantId);
    if (maxChatbots === null) return;
    if ((await this.db.for(tenantId).chatbots.countDocuments({})) >= maxChatbots)
      throw new AppError(
        'CONFLICT',
        `Your workspace can have ${maxChatbots} chatbots. Ask SampConnect for more.`,
        { reason: 'limit', limit: 'maxChatbots', max: maxChatbots },
      );
  }

  private async add(ctx: TenantContext, name: string, flow: ChatbotDoc['flow']) {
    await this.assertRoom(ctx.tenantId);
    const now = new Date();
    const b = await this.db.for(ctx.tenantId).chatbots.insertOne({
      name,
      status: 'draft',
      flow,
      version: 0,
      publishedAt: null,
      onSampConnect: false,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
      updatedBy: ctx.userId,
    });
    await this.changed(ctx, b._id, 'created', name);
    return this.detail(ctx, b._id);
  }

  async create(ctx: TenantContext, body: unknown) {
    const { name, template } = parse(CreateChatbotSchema, body);
    const tpl = BOT_TEMPLATES.find((x) => x.id === template);
    if (!tpl) throw notFound('Template');
    return this.add(ctx, name, BotFlowSchema.parse(tpl.flow));
  }

  async copy(ctx: TenantContext, id: string) {
    const b = await this.load(ctx, id);
    return this.add(ctx, `${b.name} (copy)`.slice(0, 80), b.flow);
  }

  async save(ctx: TenantContext, id: string, body: unknown) {
    const { name, flow, basedOn } = parse(SaveChatbotSchema, body);
    const b = await this.load(ctx, id);
    if (basedOn && basedOn !== b.updatedAt.toISOString())
      throw new AppError(
        'CONFLICT',
        'Somebody else changed this chatbot meanwhile. Reload it to go on.',
        { reason: 'changed' },
      );
    const r = await this.db.for(ctx.tenantId).chatbots.updateOne(
      { _id: id, updatedAt: b.updatedAt },
      {
        $set: {
          ...(name ? { name } : {}),
          ...(flow ? { flow } : {}),
          updatedAt: new Date(Math.max(Date.now(), b.updatedAt.getTime() + 1)),
          updatedBy: ctx.userId,
        },
      },
    );
    if (!r.matchedCount)
      throw new AppError(
        'CONFLICT',
        'Somebody else changed this chatbot meanwhile. Reload it to go on.',
        { reason: 'changed' },
      );
    await this.changed(ctx, id, 'edited', name ?? b.name);
    return this.detail(ctx, id);
  }

  /** What people get from now on. Chats that are going on finish with the version they began. */
  async publish(ctx: TenantContext, id: string) {
    const b = await this.load(ctx, id);
    const problems = botProblems(b.flow);
    if (problems.length)
      throw new AppError('VALIDATION_FAILED', problems[0]!.text, { reason: 'flow', problems });
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    const last = await t.chatbot_versions.findOne({ botId: id }, { sort: { version: -1 } });
    const version = (last?.version ?? 0) + 1;
    await t.chatbot_versions.insertOne({
      botId: id,
      version,
      flow: b.flow,
      publishedBy: ctx.userId,
      createdAt: now,
    });
    await t.chatbots.updateOne(
      { _id: id },
      { $set: { status: 'live', version, publishedAt: now } },
    );
    await t.chatbot_versions.deleteMany({ botId: id, version: { $lte: version - KEEP_VERSIONS } });
    await this.changed(ctx, id, 'published', b.name);
    return this.detail(ctx, id);
  }

  async setLive(ctx: TenantContext, id: string, body: unknown) {
    const { on } = parse(ChatbotSwitchSchema, body);
    const b = await this.load(ctx, id);
    if (on && !b.version) return this.publish(ctx, id);
    const status: BotStatus = on ? 'live' : b.version ? 'paused' : 'draft';
    await this.db.for(ctx.tenantId).chatbots.updateOne({ _id: id }, { $set: { status } });
    await this.changed(ctx, id, on ? 'resumed' : 'paused', b.name);
    return this.detail(ctx, id);
  }

  /** The one chatbot that answers people who write to the business on SampConnect. */
  async setSampConnect(ctx: TenantContext, id: string, body: unknown) {
    const { on } = parse(ChatbotSwitchSchema, body);
    const b = await this.load(ctx, id);
    const t = this.db.for(ctx.tenantId);
    if (on)
      await t.chatbots.updateMany(
        { onSampConnect: true, _id: { $ne: id } },
        { $set: { onSampConnect: false } },
      );
    await t.chatbots.updateOne({ _id: id }, { $set: { onSampConnect: on } });
    if (on) await this.reach.refresh(ctx.tenantId);
    await this.changed(ctx, id, on ? 'on_sampconnect' : 'off_sampconnect', b.name);
    return this.detail(ctx, id);
  }

  /** An earlier published version becomes the draft again. */
  async restore(ctx: TenantContext, id: string, version: number) {
    const b = await this.load(ctx, id);
    const v = await this.db.for(ctx.tenantId).chatbot_versions.findOne({ botId: id, version });
    if (!v) throw notFound('Version');
    await this.db.for(ctx.tenantId).chatbots.updateOne(
      { _id: id },
      {
        $set: {
          flow: v.flow,
          updatedAt: new Date(Math.max(Date.now(), b.updatedAt.getTime() + 1)),
          updatedBy: ctx.userId,
        },
      },
    );
    await this.changed(ctx, id, 'restored', b.name);
    return this.detail(ctx, id);
  }

  async remove(ctx: TenantContext, id: string) {
    const b = await this.load(ctx, id);
    const t = this.db.for(ctx.tenantId);
    const used = await t.web_widgets.countDocuments({ 'settings.botId': id } as never);
    if (used)
      throw new AppError(
        'CONFLICT',
        'A website uses this chatbot. Choose another one in Website Chat first.',
      );
    await t.chatbots.deleteMany({ _id: id });
    await t.chatbot_versions.deleteMany({ botId: id });
    await this.changed(ctx, id, 'deleted', b.name);
    return this.home(ctx);
  }
}
