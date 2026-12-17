import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  CampaignDuplicateSchema,
  CampaignInputSchema,
  CampaignItemSchema,
  CampaignPatchSchema,
  PREVIEW_BOT,
  TrackedLinkInputSchema,
  TrackedLinkPatchSchema,
  campaignChannels,
  emptyCampaignResults,
  utmSlug,
  withUtmTags,
  type BroadcastChannel,
  type BusinessChangedEvent,
  type BusinessModuleKey,
  type Campaign,
  type CampaignCalendar,
  type CampaignControlResult,
  type CampaignItem,
  type CampaignOptions,
  type CampaignResults,
  type TrackedLink,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import { AppError, forbidden, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import type {
  BroadcastDoc,
  MarketingCampaignDoc,
  MarketingLinkDoc,
  MarketingWorkflowDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { AuditService } from '../../audit/audit.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { BusinessAccessService } from '../business-access.service.js';
import { AutomationService } from './automation.service.js';
import { MarketingService } from './marketing.service.js';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const MAX_CAMPAIGNS = 500;
const MAX_LINKS = 1000;
const CODE_CHARS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const day = (d: Date) => d.toISOString().slice(0, 10);

function newCode(): string {
  const bytes = randomBytes(8);
  let s = '';
  for (const b of bytes) s += CODE_CHARS[b % CODE_CHARS.length];
  return s;
}

type BroadcastRow = Pick<
  BroadcastDoc,
  '_id' | 'name' | 'status' | 'content' | 'nextRunAt' | 'startedAt' | 'campaignId'
>;
type WorkflowRow = Pick<MarketingWorkflowDoc, '_id' | 'name' | 'status' | 'steps' | 'campaignId'>;

/**
 * Business → Campaigns (docs/campaigns.md): campaigns that group broadcasts and workflows,
 * their results (added up from the same send rows Broadcasts and Automation use), the
 * calendar, and tracked links with QR codes.
 */
@Injectable()
export class CampaignsService {
  constructor(
    private readonly db: TenantDb,
    private readonly mkt: MarketingService,
    private readonly auto: AutomationService,
    private readonly access: BusinessAccessService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private t(tenantId: string) {
    return this.db.for(tenantId);
  }

  private log(ctx: TenantContext, action: string, type: string, id: string, metadata = {}) {
    return this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action,
      target: { type, id },
      metadata,
    });
  }

  private async changed(tenantId: string, e: BusinessChangedEvent) {
    const people = await this.access.holders(tenantId, 'campaigns');
    this.realtime.toUsers(tenantId, people, 'business:changed', e);
  }

  private async names(tenantId: string, ids: (string | null | undefined)[]) {
    const want = [...new Set(ids.filter((x): x is string => !!x))];
    if (!want.length) return new Map<string, string>();
    const rows = await this.t(tenantId)
      .users.find({ _id: { $in: want } }, { projection: { displayName: 1 } })
      .toArray();
    return new Map(rows.map((u) => [u._id, u.displayName]));
  }

  private async modules(ctx: TenantContext): Promise<Set<BusinessModuleKey>> {
    return new Set((await this.access.me(ctx)).modules);
  }

  private canEdit(ctx: TenantContext, c: Pick<MarketingCampaignDoc, 'createdBy' | 'ownerId'>) {
    return c.createdBy === ctx.userId || c.ownerId === ctx.userId || this.mkt.isManager(ctx);
  }

  private async doc(tenantId: string, id: string) {
    const c = await this.t(tenantId).marketing_campaigns.findOne({ _id: id });
    if (!c) throw notFound('Campaign');
    return c;
  }

  private assertEdit(ctx: TenantContext, c: MarketingCampaignDoc) {
    if (!this.canEdit(ctx, c))
      throw forbidden('Only its creator, its owner or a Business manager can change this campaign');
  }

  private async assertOwner(tenantId: string, ownerId: string | null | undefined) {
    if (!ownerId) return;
    const people = await this.access.holders(tenantId, 'campaigns');
    if (!people.includes(ownerId))
      throw new AppError('VALIDATION_FAILED', 'The owner must be someone with Campaigns');
  }

  // ─── results ────────────────────────────────────────────────────────────

  /** Results per campaign, from their send rows and their tracked links. */
  private async results(
    tenantId: string,
    campaignIds: string[],
    broadcasts: BroadcastRow[],
    workflows: WorkflowRow[],
  ) {
    const out = new Map<string, CampaignResults>(
      campaignIds.map((id) => [id, emptyCampaignResults()]),
    );
    const owner = new Map<string, string>();
    for (const b of broadcasts) if (b.campaignId) owner.set(`b:${b._id}`, b.campaignId);
    for (const w of workflows) if (w.campaignId) owner.set(`w:${w._id}`, w.campaignId);
    const t = this.t(tenantId);
    const bIds = broadcasts.filter((b) => b.campaignId).map((b) => b._id);
    const wIds = workflows.filter((w) => w.campaignId).map((w) => w._id);
    if (bIds.length || wIds.length) {
      const rows = await t.marketing_sends
        .aggregate<{
          _id: { b: string | null; w: string | null; s: string; c: BroadcastChannel };
          n: number;
          clicked: number;
          replied: number;
          unsub: number;
        }>([
          {
            $match: {
              $or: [
                ...(bIds.length ? [{ broadcastId: { $in: bIds } }] : []),
                ...(wIds.length ? [{ workflowId: { $in: wIds } }] : []),
              ],
            },
          },
          {
            $group: {
              _id: {
                b: '$broadcastId',
                w: { $ifNull: ['$workflowId', null] },
                s: '$status',
                c: '$channel',
              },
              n: { $sum: 1 },
              clicked: { $sum: { $cond: [{ $ne: ['$clickedAt', null] }, 1, 0] } },
              replied: { $sum: { $cond: [{ $ne: ['$repliedAt', null] }, 1, 0] } },
              unsub: { $sum: { $cond: [{ $ne: ['$unsubscribedAt', null] }, 1, 0] } },
            },
          },
        ])
        .toArray();
      for (const r of rows) {
        const cid = r._id.b ? owner.get(`b:${r._id.b}`) : owner.get(`w:${r._id.w}`);
        const res = cid ? out.get(cid) : undefined;
        if (!res) continue;
        const ch = (res.byChannel[r._id.c] ??= { sent: 0, read: 0, clicked: 0, replied: 0 });
        const s = r._id.s;
        if (s === 'sent' || s === 'delivered' || s === 'read') {
          res.sent += r.n;
          ch.sent += r.n;
        }
        if (s === 'delivered' || s === 'read') res.delivered += r.n;
        if (s === 'read') {
          res.read += r.n;
          ch.read += r.n;
        }
        if (s === 'failed') res.failed += r.n;
        if (s === 'skipped') res.skipped += r.n;
        if (s === 'queued' || s === 'sending' || s === 'paused') res.queued += r.n;
        res.clicked += r.clicked;
        ch.clicked += r.clicked;
        res.replied += r.replied;
        ch.replied += r.replied;
        res.unsubscribed += r.unsub;
      }
    }
    const links = await t.marketing_links
      .aggregate<{ _id: string; visits: number; scans: number; n: number }>([
        { $match: { campaignId: { $in: campaignIds } } },
        {
          $group: {
            _id: '$campaignId',
            visits: { $sum: '$visits' },
            scans: { $sum: '$scans' },
            n: { $sum: 1 },
          },
        },
      ])
      .toArray();
    const linkCount = new Map<string, number>();
    for (const l of links) {
      const res = out.get(l._id);
      if (!res) continue;
      res.visits += l.visits;
      res.scans += l.scans;
      linkCount.set(l._id, l.n);
    }
    return { out, linkCount };
  }

  private broadcastItem(b: BroadcastRow): CampaignItem {
    return {
      kind: 'broadcast',
      id: b._id,
      name: b.name,
      status: b.status,
      channels: b.content.map((c) => c.channel),
      at: iso(b.nextRunAt ?? b.startedAt),
      sent: 0,
    };
  }

  private workflowItem(w: WorkflowRow): CampaignItem {
    const channels = new Set<BroadcastChannel>();
    for (const s of w.steps)
      if (s.type === 'send') for (const c of s.content) channels.add(c.channel);
    return {
      kind: 'workflow',
      id: w._id,
      name: w.name,
      status: w.status,
      channels: [...channels],
      at: null,
      sent: 0,
    };
  }

  private async views(ctx: TenantContext, docs: MarketingCampaignDoc[]): Promise<Campaign[]> {
    if (!docs.length) return [];
    const t = this.t(ctx.tenantId);
    const ids = docs.map((d) => d._id);
    const [broadcasts, workflows] = await Promise.all([
      t.broadcasts
        .find(
          { campaignId: { $in: ids } },
          {
            projection: {
              name: 1,
              status: 1,
              content: 1,
              nextRunAt: 1,
              startedAt: 1,
              campaignId: 1,
              stats: 1,
            },
          },
        )
        .toArray(),
      t.marketing_workflows
        .find(
          { campaignId: { $in: ids } },
          { projection: { name: 1, status: 1, steps: 1, campaignId: 1 } },
        )
        .toArray(),
    ]);
    const { out, linkCount } = await this.results(ctx.tenantId, ids, broadcasts, workflows);
    const names = await this.names(
      ctx.tenantId,
      docs.flatMap((d) => [d.createdBy, d.ownerId]),
    );
    const person = (id: string | null) =>
      id ? { userId: id, displayName: names.get(id) ?? 'Someone' } : null;
    return docs.map((c) => {
      const items = [
        ...broadcasts
          .filter((b) => b.campaignId === c._id)
          .map((b) => ({ ...this.broadcastItem(b), sent: b.stats?.sent ?? 0 })),
        ...workflows.filter((w) => w.campaignId === c._id).map((w) => this.workflowItem(w)),
      ];
      return {
        id: c._id,
        name: c.name,
        kind: c.kind,
        description: c.description,
        startDate: c.startDate,
        endDate: c.endDate,
        goal: c.goal,
        utmCampaign: c.utmCampaign,
        budget: c.budget,
        color: c.color,
        owner: person(c.ownerId ?? c.createdBy),
        isTemplate: c.isTemplate,
        archived: c.archived,
        items,
        channels: campaignChannels(items),
        links: linkCount.get(c._id) ?? 0,
        results: out.get(c._id)!,
        createdBy: person(c.createdBy),
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        can: { edit: this.canEdit(ctx, c) },
      };
    });
  }

  // ─── reading ────────────────────────────────────────────────────────────

  async options(ctx: TenantContext): Promise<CampaignOptions> {
    const t = this.t(ctx.tenantId);
    const mods = await this.modules(ctx);
    const canBroadcasts = mods.has('broadcasts');
    const canWorkflows = mods.has('automation');
    const [people, broadcasts, workflows] = await Promise.all([
      this.access.holders(ctx.tenantId, 'campaigns'),
      canBroadcasts
        ? t.broadcasts
            .find(
              {},
              {
                sort: { updatedAt: -1 },
                limit: 300,
                projection: { name: 1, status: 1, campaignId: 1 },
              },
            )
            .toArray()
        : [],
      canWorkflows
        ? t.marketing_workflows
            .find(
              {},
              {
                sort: { updatedAt: -1 },
                limit: 300,
                projection: { name: 1, status: 1, campaignId: 1 },
              },
            )
            .toArray()
        : [],
    ]);
    const names = await this.names(ctx.tenantId, people);
    return {
      team: people
        .map((userId) => ({ userId, displayName: names.get(userId) ?? 'Someone' }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
      broadcasts: broadcasts.map((b) => ({
        id: b._id,
        name: b.name,
        status: b.status,
        campaignId: b.campaignId ?? null,
      })),
      workflows: workflows.map((w) => ({
        id: w._id,
        name: w.name,
        status: w.status,
        campaignId: w.campaignId ?? null,
      })),
      canBroadcasts,
      canWorkflows,
    };
  }

  async list(ctx: TenantContext, q: Record<string, string>): Promise<Campaign[]> {
    const f: Filter<MarketingCampaignDoc> = {};
    if (q.view === 'templates') f.isTemplate = true;
    else {
      f.isTemplate = false;
      f.archived = q.view === 'archived';
    }
    const docs = await this.t(ctx.tenantId)
      .marketing_campaigns.find(f, { sort: { updatedAt: -1 }, limit: MAX_CAMPAIGNS })
      .toArray();
    return this.views(ctx, docs);
  }

  async get(ctx: TenantContext, id: string): Promise<Campaign> {
    return (await this.views(ctx, [await this.doc(ctx.tenantId, id)]))[0]!;
  }

  /** Campaigns and broadcast sends between two dates (inclusive), for the calendar. */
  async calendar(ctx: TenantContext, q: Record<string, string>): Promise<CampaignCalendar> {
    const re = /^\d{4}-\d{2}-\d{2}$/;
    const from = re.test(q.from ?? '') ? q.from! : day(new Date());
    const to = re.test(q.to ?? '') ? q.to! : from;
    if (to < from) throw new AppError('VALIDATION_FAILED', 'The range ends before it starts');
    if (Date.parse(to) - Date.parse(from) > 100 * 86_400_000)
      throw new AppError('VALIDATION_FAILED', 'Up to 100 days at a time');
    const t = this.t(ctx.tenantId);
    const campaigns = await t.marketing_campaigns
      .find(
        {
          isTemplate: false,
          archived: false,
          startDate: { $ne: null, $lte: to },
          $or: [{ endDate: null }, { endDate: { $gte: from } }],
        },
        { limit: 300 },
      )
      .toArray();
    let sends: CampaignCalendar['sends'] = [];
    if ((await this.modules(ctx)).has('broadcasts')) {
      const start = new Date(`${from}T00:00:00.000Z`);
      // A day's sends in the far-east time zones start up to 14 h before UTC midnight.
      start.setUTCHours(-14);
      const end = new Date(`${to}T23:59:59.999Z`);
      end.setUTCHours(end.getUTCHours() + 14);
      const rows = await t.broadcasts
        .find(
          {
            $or: [
              { nextRunAt: { $gte: start, $lte: end } },
              { startedAt: { $gte: start, $lte: end } },
            ],
          },
          {
            limit: 500,
            projection: { name: 1, status: 1, nextRunAt: 1, startedAt: 1, campaignId: 1 },
          },
        )
        .toArray();
      sends = rows.flatMap((b) => {
        const at = [b.startedAt, b.nextRunAt].filter(
          (d): d is Date => !!d && d >= start && d <= end,
        );
        return at.map((d) => ({
          id: b._id,
          name: b.name,
          at: d.toISOString(),
          status: b.status,
          campaignId: b.campaignId ?? null,
        }));
      });
    }
    return {
      campaigns: campaigns.map((c) => ({
        id: c._id,
        name: c.name,
        color: c.color,
        kind: c.kind,
        startDate: c.startDate!,
        endDate: c.endDate ?? c.startDate!,
      })),
      sends,
    };
  }

  // ─── changes ────────────────────────────────────────────────────────────

  async create(ctx: TenantContext, body: unknown): Promise<Campaign> {
    const input = parse(CampaignInputSchema, body);
    await this.assertOwner(ctx.tenantId, input.ownerId);
    const t = this.t(ctx.tenantId);
    if ((await t.marketing_campaigns.countDocuments({ archived: false })) >= MAX_CAMPAIGNS)
      throw new AppError(
        'VALIDATION_FAILED',
        `Up to ${MAX_CAMPAIGNS} campaigns: archive ones that are over`,
      );
    const now = new Date();
    const doc = await t.marketing_campaigns.insertOne({
      ...input,
      utmCampaign: input.utmCampaign || utmSlug(input.name) || 'campaign',
      archived: false,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
    });
    await this.log(ctx, 'campaigns.created', 'campaign', doc._id, { name: doc.name });
    await this.changed(ctx.tenantId, { area: 'campaigns', id: doc._id });
    return this.get(ctx, doc._id);
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<Campaign> {
    const c = await this.doc(ctx.tenantId, id);
    this.assertEdit(ctx, c);
    const p = parse(CampaignPatchSchema, body);
    if (p.ownerId !== undefined) await this.assertOwner(ctx.tenantId, p.ownerId);
    const next = { ...c, ...p };
    const check = CampaignInputSchema.safeParse({
      ...next,
      utmCampaign: next.utmCampaign,
    });
    if (!check.success)
      throw new AppError('VALIDATION_FAILED', check.error.issues[0]?.message ?? 'Check the form');
    const set: Partial<MarketingCampaignDoc> = { updatedAt: new Date() };
    for (const [k, v] of Object.entries(p))
      if (v !== undefined) (set as Record<string, unknown>)[k] = v;
    if (set.utmCampaign === '') set.utmCampaign = utmSlug(next.name) || 'campaign';
    await this.t(ctx.tenantId).marketing_campaigns.updateOne({ _id: id }, { $set: set });
    if (p.archived !== undefined)
      await this.log(ctx, p.archived ? 'campaigns.archived' : 'campaigns.restored', 'campaign', id);
    else await this.log(ctx, 'campaigns.updated', 'campaign', id);
    await this.changed(ctx.tenantId, { area: 'campaigns', id });
    return this.get(ctx, id);
  }

  /** Its broadcasts, workflows and links stay (links may be printed): they just lose the campaign. */
  async remove(ctx: TenantContext, id: string) {
    const c = await this.doc(ctx.tenantId, id);
    this.assertEdit(ctx, c);
    const t = this.t(ctx.tenantId);
    await Promise.all([
      t.broadcasts.updateMany({ campaignId: id }, { $set: { campaignId: null } }),
      t.marketing_workflows.updateMany({ campaignId: id }, { $set: { campaignId: null } }),
      t.marketing_links.updateMany({ campaignId: id }, { $set: { campaignId: null } }),
    ]);
    await t.marketing_campaigns.deleteMany({ _id: id });
    await this.log(ctx, 'campaigns.deleted', 'campaign', id, { name: c.name });
    await this.changed(ctx.tenantId, { area: 'campaigns', id });
    return { deleted: true as const };
  }

  private async assertItemAccess(ctx: TenantContext, kind: 'broadcast' | 'workflow') {
    const mods = await this.modules(ctx);
    if (kind === 'broadcast' && !mods.has('broadcasts'))
      throw forbidden('You need Broadcasts to add broadcasts to a campaign');
    if (kind === 'workflow' && !mods.has('automation'))
      throw forbidden('You need Automation to add workflows to a campaign');
  }

  /**
   * Adds a broadcast or workflow (moving it from another campaign). A draft broadcast or a
   * workflow that isn't on takes the campaign's utm_campaign tag; sent ones keep theirs.
   */
  async addItem(ctx: TenantContext, id: string, body: unknown): Promise<Campaign> {
    const c = await this.doc(ctx.tenantId, id);
    this.assertEdit(ctx, c);
    const item = parse(CampaignItemSchema, body);
    await this.assertItemAccess(ctx, item.kind);
    const t = this.t(ctx.tenantId);
    if (item.kind === 'broadcast') {
      const b = await t.broadcasts.findOne({ _id: item.id });
      if (!b) throw notFound('Broadcast');
      const set: Partial<BroadcastDoc> = { campaignId: id };
      if (b.status === 'draft') set.utmCampaign = c.utmCampaign;
      await t.broadcasts.updateOne({ _id: b._id }, { $set: set });
      await this.mkt.changed(ctx.tenantId, { area: 'broadcasts', id: b._id });
    } else {
      const w = await t.marketing_workflows.findOne({ _id: item.id });
      if (!w) throw notFound('Workflow');
      const set: Partial<MarketingWorkflowDoc> = { campaignId: id };
      if (w.status !== 'active') set.utmCampaign = c.utmCampaign;
      await t.marketing_workflows.updateOne({ _id: w._id }, { $set: set });
    }
    await t.marketing_campaigns.updateOne({ _id: id }, { $set: { updatedAt: new Date() } });
    await this.log(ctx, 'campaigns.item_added', 'campaign', id, item);
    await this.changed(ctx.tenantId, { area: 'campaigns', id });
    return this.get(ctx, id);
  }

  async removeItem(
    ctx: TenantContext,
    id: string,
    kind: string,
    itemId: string,
  ): Promise<Campaign> {
    const c = await this.doc(ctx.tenantId, id);
    this.assertEdit(ctx, c);
    const item = parse(CampaignItemSchema, { kind, id: itemId });
    const t = this.t(ctx.tenantId);
    const col = item.kind === 'broadcast' ? t.broadcasts : t.marketing_workflows;
    await (col as typeof t.broadcasts).updateOne(
      { _id: item.id, campaignId: id },
      { $set: { campaignId: null } },
    );
    await this.log(ctx, 'campaigns.item_removed', 'campaign', id, item);
    await this.changed(ctx.tenantId, { area: 'campaigns', id });
    return this.get(ctx, id);
  }

  /** Pauses or resumes everything in it, each through its own rules (and permissions). */
  async control(
    ctx: TenantContext,
    id: string,
    action: 'pause' | 'resume',
  ): Promise<CampaignControlResult> {
    const c = await this.doc(ctx.tenantId, id);
    this.assertEdit(ctx, c);
    const mods = await this.modules(ctx);
    const t = this.t(ctx.tenantId);
    let done = 0;
    const failed: CampaignControlResult['failed'] = [];
    const run = async (name: string, f: () => Promise<unknown>) => {
      try {
        await f();
        done++;
      } catch (e) {
        failed.push({ name, error: e instanceof Error ? e.message : String(e) });
      }
    };
    if (mods.has('broadcasts')) {
      const want = action === 'pause' ? ['scheduled', 'sending'] : ['paused'];
      const rows = await t.broadcasts
        .find({ campaignId: id, status: { $in: want as BroadcastDoc['status'][] } })
        .toArray();
      for (const b of rows) await run(b.name, () => this.mkt.control(ctx, b._id, action));
    }
    if (mods.has('automation')) {
      const rows = await t.marketing_workflows
        .find({ campaignId: id, status: action === 'pause' ? 'active' : 'paused' })
        .toArray();
      for (const w of rows)
        await run(w.name, () =>
          action === 'pause' ? this.auto.pause(ctx, w._id) : this.auto.activate(ctx, w._id),
        );
    }
    await this.log(ctx, `campaigns.${action}d`, 'campaign', id, { done, failed: failed.length });
    await this.changed(ctx.tenantId, { area: 'campaigns', id });
    return { campaign: await this.get(ctx, id), done, failed };
  }

  /**
   * A copy (or a template, or a campaign from a template). With items, its broadcasts and
   * workflows are copied as drafts: nothing is sent until someone schedules or turns them on.
   */
  async duplicate(ctx: TenantContext, id: string, body: unknown): Promise<Campaign> {
    const c = await this.doc(ctx.tenantId, id);
    const opt = parse(CampaignDuplicateSchema, body ?? {});
    const name = opt.name ?? (c.isTemplate ? c.name : `${c.name} (copy)`).slice(0, 100);
    const copy = await this.create(ctx, {
      name,
      kind: c.kind,
      description: c.description,
      startDate: opt.template || c.isTemplate ? null : c.startDate,
      endDate: opt.template || c.isTemplate ? null : c.endDate,
      goal: c.goal,
      utmCampaign: utmSlug(name),
      budget: c.budget,
      color: c.color,
      ownerId: null,
      isTemplate: opt.template,
    });
    if (opt.withItems) {
      const mods = await this.modules(ctx);
      const t = this.t(ctx.tenantId);
      if (mods.has('broadcasts'))
        for (const b of await t.broadcasts.find({ campaignId: id }).toArray()) {
          const n = await this.mkt.duplicateBroadcast(ctx, b._id);
          await t.broadcasts.updateOne(
            { _id: n.id },
            { $set: { name: b.name, campaignId: copy.id, utmCampaign: copy.utmCampaign } },
          );
        }
      if (mods.has('automation'))
        for (const w of await t.marketing_workflows.find({ campaignId: id }).toArray()) {
          const n = await this.auto.duplicate(ctx, w._id);
          await t.marketing_workflows.updateOne(
            { _id: n.id },
            { $set: { name: w.name, campaignId: copy.id, utmCampaign: copy.utmCampaign } },
          );
        }
    }
    await this.log(ctx, 'campaigns.duplicated', 'campaign', copy.id, { from: id });
    return this.get(ctx, copy.id);
  }

  // ─── tracked links ──────────────────────────────────────────────────────

  private base() {
    return (this.cfg.PUBLIC_API_URL ?? '').replace(/\/+$/, '');
  }

  private linkView(
    ctx: TenantContext,
    l: MarketingLinkDoc,
    names: Map<string, string>,
  ): TrackedLink {
    const short = `${this.base()}/v1/m/l/${l.code}`;
    const days: TrackedLink['days'] = [];
    const now = Date.now();
    for (let i = 29; i >= 0; i--) {
      const d = day(new Date(now - i * 86_400_000));
      days.push({ date: d, visits: l.days?.[d]?.v ?? 0, scans: l.days?.[d]?.s ?? 0 });
    }
    return {
      id: l._id,
      name: l.name,
      url: l.url,
      utm: l.utm,
      landingUrl: withUtmTags(l.url, l.utm),
      campaignId: l.campaignId,
      code: l.code,
      shortUrl: short,
      qrUrl: `${short}?via=qr`,
      visits: l.visits,
      scans: l.scans,
      lastAt: iso(l.lastAt),
      days,
      createdBy: { userId: l.createdBy, displayName: names.get(l.createdBy) ?? 'Someone' },
      createdAt: l.createdAt.toISOString(),
      can: { edit: l.createdBy === ctx.userId || this.mkt.isManager(ctx) },
    };
  }

  async links(ctx: TenantContext, q: Record<string, string>): Promise<TrackedLink[]> {
    const f: Filter<MarketingLinkDoc> = {};
    if (q.campaignId) f.campaignId = q.campaignId === 'none' ? null : q.campaignId;
    const rows = await this.t(ctx.tenantId)
      .marketing_links.find(f, { sort: { createdAt: -1 }, limit: MAX_LINKS })
      .toArray();
    const names = await this.names(
      ctx.tenantId,
      rows.map((r) => r.createdBy),
    );
    return rows.map((l) => this.linkView(ctx, l, names));
  }

  private async linkDoc(tenantId: string, id: string) {
    const l = await this.t(tenantId).marketing_links.findOne({ _id: id });
    if (!l) throw notFound('Link');
    return l;
  }

  private async assertCampaign(tenantId: string, campaignId: string | null | undefined) {
    if (campaignId) await this.doc(tenantId, campaignId);
  }

  async createLink(ctx: TenantContext, body: unknown): Promise<TrackedLink> {
    const input = parse(TrackedLinkInputSchema, body);
    await this.assertCampaign(ctx.tenantId, input.campaignId);
    const t = this.t(ctx.tenantId);
    if ((await t.marketing_links.countDocuments({})) >= MAX_LINKS)
      throw new AppError('VALIDATION_FAILED', `Up to ${MAX_LINKS} tracked links`);
    const now = new Date();
    for (let attempt = 0; ; attempt++) {
      try {
        const doc = await t.marketing_links.insertOne({
          ...input,
          code: newCode(),
          visits: 0,
          scans: 0,
          days: {},
          lastAt: null,
          createdBy: ctx.userId,
          createdAt: now,
          updatedAt: now,
        });
        await this.log(ctx, 'campaigns.link_created', 'tracked_link', doc._id, {
          name: doc.name,
        });
        await this.changed(ctx.tenantId, { area: 'links', id: doc._id });
        return this.linkView(ctx, doc, await this.names(ctx.tenantId, [ctx.userId]));
      } catch (e) {
        if ((e as { code?: number }).code !== 11000 || attempt >= 4) throw e;
      }
    }
  }

  async updateLink(ctx: TenantContext, id: string, body: unknown): Promise<TrackedLink> {
    const l = await this.linkDoc(ctx.tenantId, id);
    if (l.createdBy !== ctx.userId && !this.mkt.isManager(ctx))
      throw forbidden('Only its creator or a Business manager can change this link');
    const p = parse(TrackedLinkPatchSchema, body);
    if (p.campaignId !== undefined) await this.assertCampaign(ctx.tenantId, p.campaignId);
    const set: Partial<MarketingLinkDoc> = { updatedAt: new Date() };
    for (const [k, v] of Object.entries(p))
      if (v !== undefined) (set as Record<string, unknown>)[k] = v;
    const t = this.t(ctx.tenantId);
    await t.marketing_links.updateOne({ _id: id }, { $set: set });
    await this.log(ctx, 'campaigns.link_updated', 'tracked_link', id);
    await this.changed(ctx.tenantId, { area: 'links', id });
    const doc = await this.linkDoc(ctx.tenantId, id);
    return this.linkView(ctx, doc, await this.names(ctx.tenantId, [doc.createdBy]));
  }

  async removeLink(ctx: TenantContext, id: string) {
    const l = await this.linkDoc(ctx.tenantId, id);
    if (l.createdBy !== ctx.userId && !this.mkt.isManager(ctx))
      throw forbidden('Only its creator or a Business manager can delete this link');
    await this.t(ctx.tenantId).marketing_links.deleteMany({ _id: id });
    await this.log(ctx, 'campaigns.link_deleted', 'tracked_link', id, { name: l.name });
    await this.changed(ctx.tenantId, { area: 'links', id });
    return { deleted: true as const };
  }

  /**
   * Public: where a short link goes. Counts a visit (or a QR scan) per day; link-preview bots
   * are sent on without counting. Nothing about the visitor is stored.
   */
  async follow(code: string, via: string | undefined, userAgent: string | undefined) {
    if (!/^[A-Za-z0-9]{6,16}$/.test(code)) return null;
    const col = this.db.marketingDue.links;
    const l = await col.findOne({ code });
    if (!l) return null;
    if (!PREVIEW_BOT.test(userAgent ?? '')) {
      const now = new Date();
      const scan = via === 'qr';
      await col.updateOne(
        { _id: l._id },
        {
          $inc: scan
            ? { scans: 1, [`days.${day(now)}.s`]: 1 }
            : { visits: 1, [`days.${day(now)}.v`]: 1 },
          $set: { lastAt: now },
        },
      );
    }
    return withUtmTags(l.url, l.utm);
  }
}
