import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  CRM_LIST_FILTERS,
  CrmActivityInputSchema,
  CrmContactInputSchema,
  CrmContactPatchSchema,
  CrmDealInputSchema,
  CrmDealPatchSchema,
  DEFAULT_STAGES,
  SetPipelineSchema,
  leadScore,
  type BusinessChangedEvent,
  type CrmActivity,
  type CrmContact,
  type CrmContactDetail,
  type CrmContactList,
  type CrmDeal,
  type CrmFollowUps,
  type CrmListFilter,
  type CrmPersonRef,
  type CrmStage,
  type PipelineView,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  CrmActivityDoc,
  CrmContactDoc,
  CrmDealDoc,
  CrmStageDoc,
} from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { BusinessAccessService, isBusinessManager } from './business-access.service.js';
import { AutomationBus } from './marketing/automation.bus.js';

const PAGE = 50;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * CRM & Leads (docs/business.md): contacts and companies, an editable sales pipeline with
 * deals, and one timeline per customer. Everyone with the CRM module works on the same
 * records (a shared customer workspace); managers edit the pipeline's stages.
 */
@Injectable()
export class CrmService {
  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    private readonly bus: AutomationBus,
  ) {}

  private t(ctx: TenantContext) {
    return this.db.for(ctx.tenantId);
  }

  isManager(ctx: TenantContext) {
    return isBusinessManager(ctx);
  }

  async changed(ctx: TenantContext, e: BusinessChangedEvent) {
    const people = await this.access.holders(ctx.tenantId, 'crm');
    this.realtime.toUsers(ctx.tenantId, people, 'business:changed', e);
  }

  // ─── people ─────────────────────────────────────────────────────────────

  async peopleRefs(tenantId: string, ids: (string | null)[]) {
    const want = [...new Set(ids.filter((x): x is string => !!x))];
    if (!want.length) return new Map<string, CrmPersonRef>();
    const users = await this.db
      .for(tenantId)
      .users.find(
        { _id: { $in: want } },
        { projection: { displayName: 1, avatarKey: 1, linkedAvatarUrl: 1, tenantId: 1 } },
      )
      .toArray();
    return new Map(
      users.map((u) => [
        u._id,
        {
          userId: u._id,
          displayName: u.displayName,
          avatarUrl: u.avatarKey
            ? `/v1/avatars/${u.tenantId}/${u.avatarKey}`
            : (u.linkedAvatarUrl ?? null),
        },
      ]),
    );
  }

  /** Owners and assignees must be people who can open the CRM. */
  private async assertCrmPerson(ctx: TenantContext, userId: string | null | undefined) {
    if (!userId) return;
    const holders = await this.access.holders(ctx.tenantId, 'crm');
    if (!holders.includes(userId))
      throw new AppError('VALIDATION_FAILED', 'Pick someone who has CRM & Leads.');
  }

  /** People who can be owners or assignees (the CRM's people picker). */
  async team(ctx: TenantContext): Promise<CrmPersonRef[]> {
    const ids = await this.access.holders(ctx.tenantId, 'crm');
    const refs = await this.peopleRefs(ctx.tenantId, ids);
    return [...refs.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  // ─── contacts ───────────────────────────────────────────────────────────

  private filterFor(ctx: TenantContext, f: CrmListFilter): Filter<CrmContactDoc> {
    switch (f) {
      case 'mine':
        return { ownerId: ctx.userId };
      case 'leads':
        return { kind: 'person', lifecycle: 'lead' };
      case 'qualified':
        return { lifecycle: 'qualified' };
      case 'customers':
        return { lifecycle: 'customer' };
      case 'unassigned':
        return { ownerId: null, lifecycle: { $nin: ['lost', 'inactive'] } };
      case 'follow_up_due':
        return { nextFollowUpAt: { $lte: new Date(Date.now() + 86_400_000) } };
      case 'companies':
        return { kind: 'company' };
      default:
        return {};
    }
  }

  /** The list as filtered and searched on screen. */
  whereFor(ctx: TenantContext, q: Record<string, string>): Filter<CrmContactDoc> {
    const filter = (CRM_LIST_FILTERS as readonly string[]).includes(q.filter ?? '')
      ? (q.filter as CrmListFilter)
      : 'all';
    const where: Filter<CrmContactDoc> = { ...this.filterFor(ctx, filter) };
    const words = (q.q ?? '').trim().toLowerCase().slice(0, 80);
    if (words) {
      const re = new RegExp(esc(words), 'i');
      Object.assign(where, {
        $or: [
          { nameLower: { $regex: `^${esc(words)}` } },
          { nameLower: { $regex: re } },
          { emails: { $regex: re } },
          { phones: { $regex: esc(words.replace(/\s/g, '')) } },
          { tags: words },
        ],
      });
    }
    if (q.companyId) Object.assign(where, { companyId: q.companyId });
    if (q.kind === 'person' || q.kind === 'company') Object.assign(where, { kind: q.kind });
    return where;
  }

  async listContacts(ctx: TenantContext, q: Record<string, string>): Promise<CrmContactList> {
    const t = this.t(ctx);
    const where = this.whereFor(ctx, q);
    const skip = Math.max(0, Math.min(10_000, Number(q.offset) || 0));
    const limit = Math.max(1, Math.min(200, Number(q.limit) || PAGE));
    const sort: Record<string, 1 | -1> =
      q.sort === 'name'
        ? { nameLower: 1 }
        : q.sort === 'follow_up'
          ? { nextFollowUpAt: 1 }
          : { updatedAt: -1 };
    const [docs, total, counts] = await Promise.all([
      t.crm_contacts.find(where).sort(sort).skip(skip).limit(limit).toArray(),
      t.crm_contacts.countDocuments(where),
      this.counts(ctx),
    ]);
    return { items: await this.toContacts(ctx, docs), total, counts };
  }

  private async counts(ctx: TenantContext): Promise<Record<CrmListFilter, number>> {
    const t = this.t(ctx);
    const out = await Promise.all(
      CRM_LIST_FILTERS.map((f) => t.crm_contacts.countDocuments(this.filterFor(ctx, f))),
    );
    return Object.fromEntries(CRM_LIST_FILTERS.map((f, i) => [f, out[i]])) as Record<
      CrmListFilter,
      number
    >;
  }

  private async toContacts(ctx: TenantContext, docs: CrmContactDoc[]): Promise<CrmContact[]> {
    if (!docs.length) return [];
    const t = this.t(ctx);
    const ids = docs.map((d) => d._id);
    const companyIds = [...new Set(docs.map((d) => d.companyId).filter((x): x is string => !!x))];
    const [companies, deals, refs, creators] = await Promise.all([
      companyIds.length
        ? t.crm_contacts.find({ _id: { $in: companyIds } }, { projection: { name: 1 } }).toArray()
        : Promise.resolve([]),
      t.crm_deals
        .find(
          {
            status: { $in: ['open', 'won'] },
            $or: [{ contactId: { $in: ids } }, { companyId: { $in: ids } }],
          },
          { projection: { contactId: 1, companyId: 1, value: 1, status: 1 } },
        )
        .toArray(),
      this.peopleRefs(
        ctx.tenantId,
        docs.map((d) => d.ownerId),
      ),
      this.peopleRefs(
        ctx.tenantId,
        docs.map((d) => d.createdBy),
      ),
    ]);
    const companyName = new Map(companies.map((c) => [c._id, c.name]));
    return docs.map((d) => {
      const all = deals.filter((x) => x.contactId === d._id || x.companyId === d._id);
      const mine = all.filter((x) => x.status === 'open');
      const openValue = mine.reduce((s, x) => s + (x.value ?? 0), 0);
      return {
        id: d._id,
        kind: d.kind,
        name: d.name,
        title: d.title,
        companyId: d.companyId,
        companyName: d.companyId ? (companyName.get(d.companyId) ?? null) : null,
        emails: d.emails,
        phones: d.phones,
        website: d.website,
        city: d.city,
        country: d.country,
        timezone: d.timezone ?? null,
        source: d.source as CrmContact['source'],
        sourceDetail: d.sourceDetail,
        lifecycle: d.lifecycle as CrmContact['lifecycle'],
        owner: d.ownerId ? (refs.get(d.ownerId) ?? null) : null,
        tags: d.tags,
        customFields: d.customFields ?? {},
        consent: (d.consent ?? {}) as CrmContact['consent'],
        birthday: d.birthday ?? null,
        anniversary: d.anniversary ?? null,
        inboxClientId: d.inboxClientId,
        score: leadScore({
          emails: d.emails.length,
          phones: d.phones.length,
          hasCompany: !!d.companyId || d.kind === 'company',
          hasOwner: !!d.ownerId,
          lifecycle: d.lifecycle as CrmContact['lifecycle'],
          openDeals: mine.length,
          openValue,
          lastActivityAt: d.lastActivityAt,
        }),
        openDeals: mine.length,
        openValue,
        wonDeals: all.length - mine.length,
        nextFollowUpAt: iso(d.nextFollowUpAt),
        lastActivityAt: iso(d.lastActivityAt),
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
        createdByName: creators.get(d.createdBy)?.displayName ?? null,
      };
    });
  }

  async contactDoc(ctx: TenantContext, id: string) {
    const d = await this.t(ctx).crm_contacts.findOne({ _id: id });
    if (!d) throw notFound('Contact');
    return d;
  }

  async contact(ctx: TenantContext, id: string): Promise<CrmContactDetail> {
    const d = await this.contactDoc(ctx, id);
    const t = this.t(ctx);
    const [base] = await this.toContacts(ctx, [d]);
    const [people, deals, acts] = await Promise.all([
      d.kind === 'company'
        ? t.crm_contacts.find({ companyId: d._id }).sort({ nameLower: 1 }).limit(200).toArray()
        : Promise.resolve([]),
      t.crm_deals
        .find({ $or: [{ contactId: d._id }, { companyId: d._id }] })
        .sort({ updatedAt: -1 })
        .limit(100)
        .toArray(),
      t.crm_activities
        .find({
          $or: [
            { contactId: d._id },
            ...(d.kind === 'company'
              ? [
                  {
                    dealId: {
                      $in: (
                        await t.crm_deals
                          .find({ companyId: d._id }, { projection: { _id: 1 } })
                          .toArray()
                      ).map((x) => x._id),
                    },
                  },
                ]
              : []),
          ],
        })
        .sort({ at: -1 })
        .limit(200)
        .toArray(),
    ]);
    return {
      ...base!,
      notes: d.notes,
      people: people.map((p) => ({
        id: p._id,
        name: p.name,
        title: p.title,
        emails: p.emails,
        phones: p.phones,
      })),
      deals: await this.toDeals(ctx, deals),
      activities: await this.toActivities(ctx, acts),
    };
  }

  async contactForInboxClient(ctx: TenantContext, clientId: string): Promise<CrmContact | null> {
    const d = await this.t(ctx).crm_contacts.findOne({ inboxClientId: clientId });
    return d ? ((await this.toContacts(ctx, [d]))[0] ?? null) : null;
  }

  private async assertCompany(ctx: TenantContext, companyId: string | null | undefined) {
    if (!companyId) return;
    const c = await this.t(ctx).crm_contacts.findOne(
      { _id: companyId },
      { projection: { kind: 1 } },
    );
    if (!c || c.kind !== 'company') throw new AppError('VALIDATION_FAILED', 'Pick a company.');
  }

  async createContact(ctx: TenantContext, body: unknown): Promise<CrmContactDetail> {
    const input = parse(CrmContactInputSchema, body);
    await this.assertCrmPerson(ctx, input.ownerId);
    if (input.kind === 'company' && input.companyId)
      throw new AppError('VALIDATION_FAILED', 'A company can’t belong to another company.');
    await this.assertCompany(ctx, input.companyId);
    const t = this.t(ctx);
    if (input.inboxClientId) {
      const client = await t.client_profiles.findOne(
        { _id: input.inboxClientId },
        { projection: { _id: 1 } },
      );
      if (!client) throw notFound('Customer');
      const linked = await t.crm_contacts.findOne(
        { inboxClientId: input.inboxClientId },
        { projection: { _id: 1 } },
      );
      if (linked)
        throw new AppError('CONFLICT', 'This customer is already in the CRM.', {
          contactId: linked._id,
        });
    }
    const now = new Date();
    const doc = await t.crm_contacts.insertOne({
      kind: input.kind,
      name: input.name,
      nameLower: input.name.toLowerCase(),
      title: input.title,
      companyId: input.kind === 'person' ? input.companyId : null,
      emails: [...new Set(input.emails)],
      phones: [...new Set(input.phones)],
      website: input.website,
      city: input.city,
      country: input.country,
      timezone: input.timezone,
      source: input.inboxClientId ? 'inbox' : input.source,
      sourceDetail: input.sourceDetail,
      lifecycle: input.lifecycle,
      ownerId: input.ownerId,
      tags: [...new Set(input.tags)],
      customFields: input.customFields,
      consent: input.consent,
      consentAt: Object.keys(input.consent).length ? now : null,
      notes: input.notes,
      birthday: input.birthday,
      anniversary: input.anniversary,
      inboxClientId: input.inboxClientId,
      lastActivityAt: now,
      nextFollowUpAt: null,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
    });
    await this.log(ctx, {
      kind: input.inboxClientId ? 'conversation' : 'created',
      text: input.inboxClientId
        ? 'Added to the CRM from a Business Inbox conversation'
        : `Added as ${input.kind === 'company' ? 'a company' : input.lifecycle === 'customer' ? 'a customer' : 'a lead'}`,
      contactId: doc._id,
    });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'crm.contact_created',
      target: { type: 'crm_contact', id: doc._id },
      metadata: { kind: input.kind, source: doc.source },
    });
    await this.changed(ctx, { area: 'contacts', id: doc._id });
    this.bus.emit({
      tenantId: ctx.tenantId,
      type: 'contact_added',
      contactId: doc._id,
      source: doc.source,
    });
    for (const tag of doc.tags)
      this.bus.emit({ tenantId: ctx.tenantId, type: 'tag_added', contactId: doc._id, tag });
    return this.contact(ctx, doc._id);
  }

  async updateContact(ctx: TenantContext, id: string, body: unknown): Promise<CrmContactDetail> {
    const d = await this.contactDoc(ctx, id);
    const p = parse(CrmContactPatchSchema, body);
    if (p.ownerId !== undefined) await this.assertCrmPerson(ctx, p.ownerId);
    if (p.companyId !== undefined) {
      if (p.companyId === id) throw new AppError('VALIDATION_FAILED', 'Pick another company.');
      if ((p.kind ?? d.kind) === 'company' && p.companyId)
        throw new AppError('VALIDATION_FAILED', 'A company can’t belong to another company.');
      await this.assertCompany(ctx, p.companyId);
    }
    const now = new Date();
    const set: Partial<CrmContactDoc> = { updatedAt: now };
    const keys = [
      'kind',
      'title',
      'companyId',
      'website',
      'city',
      'country',
      'timezone',
      'source',
      'sourceDetail',
      'lifecycle',
      'ownerId',
      'customFields',
      'notes',
      'birthday',
      'anniversary',
    ] as const;
    for (const k of keys) if (p[k] !== undefined) (set as Record<string, unknown>)[k] = p[k];
    if (p.name !== undefined) {
      set.name = p.name;
      set.nameLower = p.name.toLowerCase();
    }
    if (p.emails !== undefined) set.emails = [...new Set(p.emails)];
    if (p.phones !== undefined) set.phones = [...new Set(p.phones)];
    if (p.tags !== undefined) set.tags = [...new Set(p.tags)];
    if (p.consent !== undefined) {
      set.consent = p.consent;
      set.consentAt = now;
    }
    if (p.inboxClientId !== undefined && p.inboxClientId !== d.inboxClientId) {
      if (p.inboxClientId) {
        const other = await this.t(ctx).crm_contacts.findOne(
          { inboxClientId: p.inboxClientId },
          { projection: { _id: 1 } },
        );
        if (other) throw new AppError('CONFLICT', 'That customer is linked to another contact.');
      }
      set.inboxClientId = p.inboxClientId;
    }
    await this.t(ctx).crm_contacts.updateOne({ _id: id }, { $set: set });
    if (p.lifecycle && p.lifecycle !== d.lifecycle)
      await this.log(ctx, {
        kind: 'lifecycle',
        text: `Marked as ${p.lifecycle === 'qualified' ? 'qualified' : p.lifecycle}`,
        contactId: id,
      });
    if (p.ownerId !== undefined && p.ownerId !== d.ownerId) {
      const ref = p.ownerId
        ? (await this.peopleRefs(ctx.tenantId, [p.ownerId])).get(p.ownerId)
        : null;
      await this.log(ctx, {
        kind: 'assigned',
        text: ref ? `Owner set to ${ref.displayName}` : 'Owner removed',
        contactId: id,
      });
      if (p.ownerId && p.ownerId !== ctx.userId)
        this.realtime.toUser(ctx.tenantId, p.ownerId, 'business:changed', {
          area: 'contacts',
          id,
        });
    }
    await this.changed(ctx, { area: 'contacts', id });
    if (p.lifecycle && p.lifecycle !== d.lifecycle)
      this.bus.emit({
        tenantId: ctx.tenantId,
        type: 'lifecycle_changed',
        contactId: id,
        lifecycle: p.lifecycle,
      });
    for (const tag of set.tags ?? [])
      if (!d.tags.includes(tag))
        this.bus.emit({ tenantId: ctx.tenantId, type: 'tag_added', contactId: id, tag });
    return this.contact(ctx, id);
  }

  async deleteContact(ctx: TenantContext, id: string): Promise<{ deleted: true }> {
    const d = await this.contactDoc(ctx, id);
    if (!this.isManager(ctx) && d.createdBy !== ctx.userId && d.ownerId !== ctx.userId)
      throw forbidden();
    const t = this.t(ctx);
    await Promise.all([
      t.crm_contacts.deleteMany({ _id: id }),
      t.business_form_answers.deleteMany({ contactId: id }),
      t.support_tickets.updateMany({ contactId: id }, { $set: { contactId: null } }),
      t.crm_activities.deleteMany({ contactId: id, dealId: null }),
      t.shop_orders.updateMany({ contactId: id }, { $set: { contactId: null } }),
      t.service_bookings.updateMany({ contactId: id }, { $set: { contactId: null } }),
      t.business_feedback.updateMany(
        { contactId: id },
        { $set: { contactId: null, personId: null, 'customer.email': '' } },
      ),
      t.loyalty_members.findOne({ contactId: id }).then(async (m) => {
        if (!m) return;
        await t.loyalty_entries.deleteMany({ memberId: m._id });
        await t.loyalty_claims.deleteMany({ memberId: m._id });
        await t.loyalty_members.deleteMany({ _id: m._id });
      }),
      t.crm_deals.updateMany({ contactId: id }, { $set: { contactId: null } }),
      t.crm_deals.updateMany({ companyId: id }, { $set: { companyId: null } }),
      t.crm_contacts.updateMany({ companyId: id }, { $set: { companyId: null } }),
    ]);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'crm.contact_deleted',
      target: { type: 'crm_contact', id },
      metadata: { kind: d.kind },
    });
    await this.changed(ctx, { area: 'contacts', id });
    this.bus.emit({ tenantId: ctx.tenantId, type: 'contact_deleted', contactId: id });
    return { deleted: true };
  }

  // ─── pipeline ───────────────────────────────────────────────────────────

  async stages(ctx: TenantContext): Promise<CrmStage[]> {
    const t = this.t(ctx);
    let rows = await t.crm_stages.find({}).sort({ order: 1 }).toArray();
    if (!rows.length) {
      await t.crm_stages.insertMany(DEFAULT_STAGES.map((s) => ({ ...s })));
      rows = await t.crm_stages.find({}).sort({ order: 1 }).toArray();
      // Two people opening the CRM at the same moment could both seed: keep one set.
      if (rows.length > DEFAULT_STAGES.length) {
        const keep = new Set<string>();
        const extra: string[] = [];
        for (const r of rows) {
          if (keep.has(r.name)) extra.push(r._id);
          else keep.add(r.name);
        }
        if (extra.length) await t.crm_stages.deleteMany({ _id: { $in: extra } });
        rows = rows.filter((r) => !extra.includes(r._id));
      }
    }
    return rows.map(toStage);
  }

  async pipeline(ctx: TenantContext, q: Record<string, string>): Promise<PipelineView> {
    const stages = await this.stages(ctx);
    const t = this.t(ctx);
    const where: Filter<CrmDealDoc> = {};
    if (q.owner === 'me') Object.assign(where, { ownerId: ctx.userId });
    // Closed deals stay on the board for 30 days, then leave it (they stay on the customer).
    Object.assign(where, {
      $or: [{ status: 'open' }, { closedAt: { $gte: new Date(Date.now() - 30 * 86_400_000) } }],
    });
    const docs = await t.crm_deals
      .find(where)
      .sort({ order: 1, updatedAt: -1 })
      .limit(2000)
      .toArray();
    const deals = await this.toDeals(ctx, docs);
    const sum = (list: CrmDeal[]) =>
      list.reduce<Record<string, number>>((acc, d) => {
        acc[d.currency] = (acc[d.currency] ?? 0) + d.value;
        return acc;
      }, {});
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    return {
      stages: stages.map((s) => {
        const mine = deals.filter((d) => d.stageId === s.id);
        return { ...s, count: mine.length, total: sum(mine) };
      }),
      deals,
      canEditStages: this.isManager(ctx),
      openTotal: sum(deals.filter((d) => d.status === 'open')),
      wonThisMonth: sum(
        deals.filter((d) => d.status === 'won' && d.closedAt && new Date(d.closedAt) >= monthStart),
      ),
    };
  }

  async setPipeline(ctx: TenantContext, body: unknown): Promise<CrmStage[]> {
    if (!this.isManager(ctx))
      throw new AppError('FORBIDDEN', 'Only the workspace owner can change the pipeline stages.');
    const input = parse(SetPipelineSchema, body);
    const t = this.t(ctx);
    const current = await this.stages(ctx);
    const keepIds = new Set(input.stages.map((s) => s.id).filter(Boolean));
    for (const s of input.stages)
      if (s.id && !current.some((c) => c.id === s.id))
        throw new AppError('VALIDATION_FAILED', 'One of the stages no longer exists. Reload.');
    const removed = current.filter((c) => !keepIds.has(c.id));
    const withDeals = removed.length
      ? await t.crm_deals.countDocuments({ stageId: { $in: removed.map((r) => r.id) } })
      : 0;
    // Save the new list first, so a "move deals to" target can be a stage kept in it.
    const saved: CrmStageDoc[] = [];
    for (const [order, s] of input.stages.entries()) {
      const probability =
        s.kind === 'won'
          ? 100
          : s.kind === 'lost'
            ? 0
            : (s.probability ??
              current.find((c) => c.id === s.id && c.kind === 'open')?.probability ??
              50);
      if (s.id) {
        await t.crm_stages.updateOne(
          { _id: s.id },
          { $set: { name: s.name, color: s.color, kind: s.kind, order, probability } },
        );
        saved.push({
          _id: s.id,
          tenantId: ctx.tenantId,
          name: s.name,
          color: s.color,
          kind: s.kind,
          order,
          probability,
        });
      } else
        saved.push(
          await t.crm_stages.insertOne({
            name: s.name,
            color: s.color,
            kind: s.kind,
            order,
            probability,
          }),
        );
    }
    if (withDeals) {
      const target = saved.find((s) => s._id === input.moveTo);
      if (!target) {
        // Undo nothing destructive yet: removed stages are still there.
        throw new AppError(
          'VALIDATION_FAILED',
          `${withDeals} deal${withDeals === 1 ? ' is' : 's are'} in a stage you removed. Pick where to move them.`,
          { reason: 'move_deals', deals: withDeals },
        );
      }
      await t.crm_deals.updateMany(
        { stageId: { $in: removed.map((r) => r.id) } },
        { $set: { stageId: target._id, status: target.kind, updatedAt: new Date() } },
      );
    }
    if (removed.length) await t.crm_stages.deleteMany({ _id: { $in: removed.map((r) => r.id) } });
    // Kinds may have changed: keep every deal's status in step with its stage.
    for (const s of saved)
      await t.crm_deals.updateMany(
        { stageId: s._id, status: { $ne: s.kind } },
        { $set: { status: s.kind, closedAt: s.kind === 'open' ? null : new Date() } },
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'crm.pipeline_changed',
      target: { type: 'crm_pipeline', id: ctx.tenantId },
      metadata: { stages: input.stages.map((s) => s.name), removed: removed.map((r) => r.name) },
    });
    await this.changed(ctx, { area: 'pipeline' });
    return this.stages(ctx);
  }

  // ─── deals ──────────────────────────────────────────────────────────────

  private async toDeals(ctx: TenantContext, docs: CrmDealDoc[]): Promise<CrmDeal[]> {
    if (!docs.length) return [];
    const t = this.t(ctx);
    const contactIds = [
      ...new Set(docs.flatMap((d) => [d.contactId, d.companyId]).filter((x): x is string => !!x)),
    ];
    const [names, refs, due] = await Promise.all([
      contactIds.length
        ? t.crm_contacts.find({ _id: { $in: contactIds } }, { projection: { name: 1 } }).toArray()
        : Promise.resolve([]),
      this.peopleRefs(
        ctx.tenantId,
        docs.map((d) => d.ownerId),
      ),
      t.crm_activities
        .find(
          { dealId: { $in: docs.map((d) => d._id) }, kind: 'follow_up', done: false },
          { projection: { dealId: 1, dueAt: 1 } },
        )
        .toArray(),
    ]);
    const name = new Map(names.map((n) => [n._id, n.name]));
    return docs.map((d) => {
      const next = due
        .filter((a) => a.dealId === d._id && a.dueAt)
        .sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime())[0];
      return {
        id: d._id,
        title: d.title,
        contactId: d.contactId,
        contactName: d.contactId ? (name.get(d.contactId) ?? null) : null,
        companyId: d.companyId,
        companyName: d.companyId ? (name.get(d.companyId) ?? null) : null,
        value: d.value,
        currency: d.currency,
        stageId: d.stageId,
        status: d.status,
        owner: d.ownerId ? (refs.get(d.ownerId) ?? null) : null,
        expectedCloseAt: iso(d.expectedCloseAt),
        closedAt: iso(d.closedAt),
        lostReason: d.lostReason,
        source: (d.source as CrmDeal['source']) ?? null,
        order: d.order,
        nextFollowUpAt: iso(next?.dueAt),
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
      };
    });
  }

  private async dealDoc(ctx: TenantContext, id: string) {
    const d = await this.t(ctx).crm_deals.findOne({ _id: id });
    if (!d) throw notFound('Deal');
    return d;
  }

  async deal(ctx: TenantContext, id: string): Promise<CrmDeal & { activities: CrmActivity[] }> {
    const d = await this.dealDoc(ctx, id);
    const acts = await this.t(ctx)
      .crm_activities.find({ dealId: id })
      .sort({ at: -1 })
      .limit(200)
      .toArray();
    const [deal] = await this.toDeals(ctx, [d]);
    return { ...deal!, activities: await this.toActivities(ctx, acts) };
  }

  async createDeal(ctx: TenantContext, body: unknown): Promise<CrmDeal> {
    const input = parse(CrmDealInputSchema, body);
    const t = this.t(ctx);
    await this.assertCrmPerson(ctx, input.ownerId);
    let companyId = input.companyId;
    if (input.contactId) {
      const c = await this.contactDoc(ctx, input.contactId);
      if (c.kind === 'company') {
        companyId = companyId ?? c._id;
      } else companyId = companyId ?? c.companyId;
    }
    await this.assertCompany(ctx, companyId);
    const stages = await this.stages(ctx);
    const stage = input.stageId
      ? stages.find((s) => s.id === input.stageId)
      : stages.find((s) => s.kind === 'open');
    if (!stage) throw new AppError('VALIDATION_FAILED', 'Pick a stage.');
    const first = await t.crm_deals
      .find({ stageId: stage.id })
      .sort({ order: 1 })
      .limit(1)
      .toArray();
    const now = new Date();
    const contactId =
      input.contactId && (await t.crm_contacts.findOne({ _id: input.contactId }))?.kind === 'person'
        ? input.contactId
        : null;
    const doc = await t.crm_deals.insertOne({
      title: input.title,
      contactId,
      companyId,
      value: input.value,
      currency: input.currency,
      stageId: stage.id,
      status: stage.kind,
      ownerId: input.ownerId ?? ctx.userId,
      expectedCloseAt: input.expectedCloseAt ? new Date(input.expectedCloseAt) : null,
      closedAt: stage.kind === 'open' ? null : now,
      lostReason: null,
      source: input.source,
      order: (first[0]?.order ?? 1000) - 1,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
    });
    await this.log(ctx, {
      kind: 'created',
      text: `Deal “${doc.title}” created in ${stage.name}`,
      dealId: doc._id,
      contactId: contactId ?? companyId,
    });
    if (stage.kind === 'won') await this.nowCustomers(ctx, [contactId, companyId]);
    await this.touchContacts(ctx, [contactId, companyId]);
    await this.changed(ctx, { area: 'deals', id: doc._id });
    return (await this.toDeals(ctx, [doc]))[0]!;
  }

  /** Workflows hear of it like of a change by hand. */
  private async nowCustomers(ctx: TenantContext, ids: (string | null)[]) {
    const t = this.t(ctx);
    for (const id of new Set(ids.filter((x): x is string => !!x))) {
      const r = await t.crm_contacts.updateOne(
        { _id: id, lifecycle: { $ne: 'customer' } },
        { $set: { lifecycle: 'customer', updatedAt: new Date() } },
      );
      if (r.modifiedCount)
        this.bus.emit({
          tenantId: ctx.tenantId,
          type: 'lifecycle_changed',
          contactId: id,
          lifecycle: 'customer',
        });
    }
  }

  async updateDeal(ctx: TenantContext, id: string, body: unknown): Promise<CrmDeal> {
    const d = await this.dealDoc(ctx, id);
    const p = parse(CrmDealPatchSchema, body);
    const t = this.t(ctx);
    if (p.ownerId !== undefined) await this.assertCrmPerson(ctx, p.ownerId);
    if (p.companyId !== undefined) await this.assertCompany(ctx, p.companyId);
    if (p.contactId) await this.contactDoc(ctx, p.contactId);
    const now = new Date();
    const set: Partial<CrmDealDoc> = { updatedAt: now };
    for (const k of [
      'title',
      'contactId',
      'companyId',
      'value',
      'currency',
      'ownerId',
      'source',
      'lostReason',
      'order',
    ] as const)
      if (p[k] !== undefined) (set as Record<string, unknown>)[k] = p[k];
    if (p.expectedCloseAt !== undefined)
      set.expectedCloseAt = p.expectedCloseAt ? new Date(p.expectedCloseAt) : null;
    let moved: CrmStage | null = null;
    if (p.stageId && p.stageId !== d.stageId) {
      const stage = (await this.stages(ctx)).find((s) => s.id === p.stageId);
      if (!stage) throw new AppError('VALIDATION_FAILED', 'That stage no longer exists. Reload.');
      moved = stage;
      set.stageId = stage.id;
      set.status = stage.kind;
      set.closedAt = stage.kind === 'open' ? null : now;
      if (stage.kind !== 'lost') set.lostReason = null;
    }
    await t.crm_deals.updateOne({ _id: id }, { $set: set });
    if (moved)
      await this.log(ctx, {
        kind: moved.kind === 'won' ? 'won' : moved.kind === 'lost' ? 'lost' : 'stage',
        text:
          moved.kind === 'won'
            ? `Deal “${set.title ?? d.title}” won`
            : moved.kind === 'lost'
              ? `Deal “${set.title ?? d.title}” lost${p.lostReason ? `: ${p.lostReason}` : ''}`
              : `Deal “${set.title ?? d.title}” moved to ${moved.name}`,
        dealId: id,
        contactId: (set.contactId ?? d.contactId) || (set.companyId ?? d.companyId),
      });
    if (moved) {
      const who = (set.contactId ?? d.contactId) || (set.companyId ?? d.companyId);
      this.bus.emit({
        tenantId: ctx.tenantId,
        type: 'deal_stage_changed',
        contactId: who ?? '',
        recordId: id,
        stageId: moved.id,
      });
    }
    if (moved?.kind === 'won') {
      // A won deal makes its contact (and company) a customer.
      await this.nowCustomers(ctx, [set.contactId ?? d.contactId, set.companyId ?? d.companyId]);
    }
    if (p.ownerId && p.ownerId !== d.ownerId && p.ownerId !== ctx.userId)
      this.realtime.toUser(ctx.tenantId, p.ownerId, 'business:changed', { area: 'deals', id });
    await this.touchContacts(ctx, [set.contactId ?? d.contactId, set.companyId ?? d.companyId]);
    await this.changed(ctx, { area: 'deals', id });
    return (await this.toDeals(ctx, [await this.dealDoc(ctx, id)]))[0]!;
  }

  async deleteDeal(ctx: TenantContext, id: string): Promise<{ deleted: true }> {
    const d = await this.dealDoc(ctx, id);
    if (!this.isManager(ctx) && d.createdBy !== ctx.userId && d.ownerId !== ctx.userId)
      throw forbidden();
    const t = this.t(ctx);
    await Promise.all([
      t.crm_deals.deleteMany({ _id: id }),
      t.crm_activities.updateMany({ dealId: id }, { $set: { dealId: null } }),
    ]);
    await t.crm_activities.deleteMany({ dealId: null, contactId: null });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'crm.deal_deleted',
      target: { type: 'crm_deal', id },
      metadata: { title: d.title },
    });
    await this.changed(ctx, { area: 'deals', id });
    return { deleted: true };
  }

  // ─── activities and follow-ups ──────────────────────────────────────────

  private async toActivities(ctx: TenantContext, docs: CrmActivityDoc[]): Promise<CrmActivity[]> {
    const refs = await this.peopleRefs(
      ctx.tenantId,
      docs.flatMap((d) => [d.actorId, d.assigneeId]),
    );
    return docs.map((d) => ({
      id: d._id,
      kind: d.kind as CrmActivity['kind'],
      text: d.text,
      contactId: d.contactId,
      dealId: d.dealId,
      dueAt: iso(d.dueAt),
      done: d.done,
      doneAt: iso(d.doneAt),
      assignee: d.assigneeId ? (refs.get(d.assigneeId) ?? null) : null,
      actorName: d.actorId ? (refs.get(d.actorId)?.displayName ?? null) : null,
      at: d.at.toISOString(),
    }));
  }

  async log(
    ctx: TenantContext,
    a: { kind: string; text: string; contactId?: string | null; dealId?: string | null },
  ) {
    await this.t(ctx).crm_activities.insertOne({
      kind: a.kind,
      text: a.text,
      contactId: a.contactId ?? null,
      dealId: a.dealId ?? null,
      dueAt: null,
      done: true,
      doneAt: null,
      assigneeId: null,
      actorId: ctx.userId,
      at: new Date(),
    });
  }

  /** Last activity and the next open follow-up, kept on the contact for lists and filters. */
  async touchContacts(ctx: TenantContext, ids: (string | null | undefined)[]) {
    const t = this.t(ctx);
    for (const id of new Set(ids.filter((x): x is string => !!x))) {
      const deals = await t.crm_deals
        .find({ $or: [{ contactId: id }, { companyId: id }] }, { projection: { _id: 1 } })
        .toArray();
      const next = await t.crm_activities
        .find({
          kind: 'follow_up',
          done: false,
          $or: [{ contactId: id }, { dealId: { $in: deals.map((d) => d._id) } }],
        })
        .sort({ dueAt: 1 })
        .limit(1)
        .toArray();
      await t.crm_contacts.updateOne(
        { _id: id },
        { $set: { lastActivityAt: new Date(), nextFollowUpAt: next[0]?.dueAt ?? null } },
      );
    }
  }

  async addActivity(ctx: TenantContext, body: unknown): Promise<CrmActivity> {
    const input = parse(CrmActivityInputSchema, body);
    const t = this.t(ctx);
    let contactId = input.contactId;
    if (contactId) await this.contactDoc(ctx, contactId);
    if (input.dealId) {
      const d = await this.dealDoc(ctx, input.dealId);
      contactId = contactId ?? d.contactId ?? d.companyId;
    }
    await this.assertCrmPerson(ctx, input.assigneeId);
    const isFollowUp = input.kind === 'follow_up';
    const doc = await t.crm_activities.insertOne({
      kind: input.kind,
      text: input.text,
      contactId,
      dealId: input.dealId,
      dueAt: input.dueAt ? new Date(input.dueAt) : null,
      done: !isFollowUp,
      doneAt: null,
      assigneeId: isFollowUp ? (input.assigneeId ?? ctx.userId) : null,
      actorId: ctx.userId,
      at: new Date(),
    });
    const deal = input.dealId ? await this.dealDoc(ctx, input.dealId) : null;
    await this.touchContacts(ctx, [contactId, deal?.companyId]);
    if (doc.assigneeId && doc.assigneeId !== ctx.userId)
      this.realtime.toUser(ctx.tenantId, doc.assigneeId, 'business:changed', {
        area: 'activities',
        id: doc._id,
      });
    await this.changed(ctx, { area: 'activities', id: doc._id });
    return (await this.toActivities(ctx, [doc]))[0]!;
  }

  async setActivityDone(ctx: TenantContext, id: string, done: boolean): Promise<CrmActivity> {
    const t = this.t(ctx);
    const a = await t.crm_activities.findOne({ _id: id });
    if (!a) throw notFound('Follow-up');
    if (a.kind !== 'follow_up')
      throw new AppError('VALIDATION_FAILED', 'Only follow-ups can be done.');
    await t.crm_activities.updateOne(
      { _id: id },
      { $set: { done, doneAt: done ? new Date() : null } },
    );
    const deal = a.dealId ? await t.crm_deals.findOne({ _id: a.dealId }) : null;
    await this.touchContacts(ctx, [a.contactId, deal?.contactId, deal?.companyId]);
    await this.changed(ctx, { area: 'activities', id });
    return (await this.toActivities(ctx, [(await t.crm_activities.findOne({ _id: id }))!]))[0]!;
  }

  async deleteActivity(ctx: TenantContext, id: string): Promise<{ deleted: true }> {
    const t = this.t(ctx);
    const a = await t.crm_activities.findOne({ _id: id });
    if (!a) throw notFound('Note');
    if (!['note', 'follow_up', 'call', 'meeting', 'email'].includes(a.kind))
      throw new AppError('VALIDATION_FAILED', 'History entries can’t be deleted.');
    if (a.actorId !== ctx.userId && !this.isManager(ctx)) throw forbidden();
    await t.crm_activities.deleteMany({ _id: id });
    await this.touchContacts(ctx, [a.contactId]);
    await this.changed(ctx, { area: 'activities', id });
    return { deleted: true };
  }

  /** Open follow-ups: assigned to me, or everyone's for managers with `all=1`. */
  async followUps(
    ctx: TenantContext,
    q: Record<string, string>,
  ): Promise<CrmFollowUps & { names: Record<string, string> }> {
    const t = this.t(ctx);
    const where: Filter<CrmActivityDoc> = { kind: 'follow_up', done: false };
    if (!(q.all === '1' && this.isManager(ctx))) Object.assign(where, { assigneeId: ctx.userId });
    const docs = await t.crm_activities.find(where).sort({ dueAt: 1 }).limit(300).toArray();
    const list = await this.toActivities(ctx, docs);
    const today = startOfDay(new Date());
    const tomorrow = new Date(today.getTime() + 86_400_000);
    const ids = [
      ...new Set(docs.flatMap((d) => [d.contactId, d.dealId]).filter((x): x is string => !!x)),
    ];
    const [contacts, deals] = await Promise.all([
      t.crm_contacts.find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray(),
      t.crm_deals.find({ _id: { $in: ids } }, { projection: { title: 1 } }).toArray(),
    ]);
    const names: Record<string, string> = {};
    for (const c of contacts) names[c._id] = c.name;
    for (const d of deals) names[d._id] = d.title;
    return {
      overdue: list.filter((a) => a.dueAt && new Date(a.dueAt) < today),
      today: list.filter(
        (a) => a.dueAt && new Date(a.dueAt) >= today && new Date(a.dueAt) < tomorrow,
      ),
      upcoming: list.filter((a) => a.dueAt && new Date(a.dueAt) >= tomorrow),
      names,
    };
  }
}

function toStage(s: CrmStageDoc): CrmStage {
  return {
    id: s._id,
    name: s.name,
    color: s.color,
    kind: s.kind,
    order: s.order,
    probability: s.kind === 'won' ? 100 : s.kind === 'lost' ? 0 : (s.probability ?? 50),
  };
}
