import { Injectable } from '@nestjs/common';
import {
  CRM_REPORT_DAYS,
  CONSENT_CHANNELS,
  LEAD_SOURCE_LABELS,
  LEAD_SOURCES,
  LIFECYCLE_LABELS,
  LOST_REASONS,
  MergeContactsSchema,
  type CrmContactDetail,
  type CrmDuplicateGroup,
  type CrmReport,
  type LeadSource,
  type LifecycleStage,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { CrmContactDoc, CrmDealDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { LoyaltyPoints } from './loyalty/loyalty-points.service.js';
import { CrmService } from './crm.service.js';

type Money = Record<string, number>;
const add = (m: Money, currency: string, value: number) => {
  m[currency] = Math.round(((m[currency] ?? 0) + value) * 100) / 100;
};
const MAX_GROUPS = 100;
const MAX_EXPORT = 50_000;

/** Text a spreadsheet would run as a formula is made plain text. */
const cell = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v);
  // Phone numbers keep their plus.
  if (/^[=+\-@\t\r]/.test(s) && !/^\+[\d ]+$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CRM reports and forecast, duplicates and export (docs/business.md). */
@Injectable()
export class CrmToolsService {
  constructor(
    private readonly db: TenantDb,
    private readonly crm: CrmService,
    private readonly loyalty: LoyaltyPoints,
    private readonly audit: AuditService,
  ) {}

  // ─── reports ────────────────────────────────────────────────────────────

  async report(ctx: TenantContext, q: Record<string, string>): Promise<CrmReport> {
    const days = CRM_REPORT_DAYS.find((d) => d === Number(q.days)) ?? 30;
    const since = new Date(Date.now() - days * 86_400_000);
    const t = this.db.for(ctx.tenantId);
    const manager = this.crm.isManager(ctx);
    const stages = await this.crm.stages(ctx);
    const [added, deals, owned, overdue] = await Promise.all([
      t.crm_contacts
        .aggregate<{ _id: { source: LeadSource; lifecycle: LifecycleStage }; n: number }>([
          { $match: { kind: 'person', createdAt: { $gte: since } } },
          { $group: { _id: { source: '$source', lifecycle: '$lifecycle' }, n: { $sum: 1 } } },
        ])
        .toArray(),
      // What is open now, and what was made or closed in the period.
      t.crm_deals
        .find(
          {
            $or: [
              { status: 'open' },
              { closedAt: { $gte: since } },
              { createdAt: { $gte: since } },
            ],
          },
          {
            projection: {
              contactId: 1,
              companyId: 1,
              value: 1,
              currency: 1,
              stageId: 1,
              status: 1,
              ownerId: 1,
              expectedCloseAt: 1,
              closedAt: 1,
              createdAt: 1,
              lostReason: 1,
              source: 1,
            },
          },
        )
        .toArray(),
      t.crm_contacts
        .aggregate<{ _id: string | null; n: number }>([
          { $group: { _id: '$ownerId', n: { $sum: 1 } } },
        ])
        .toArray(),
      t.crm_activities
        .aggregate<{ _id: string | null; n: number }>([
          { $match: { kind: 'follow_up', done: false, dueAt: { $lt: new Date() } } },
          { $group: { _id: '$assigneeId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const closed = (d: CrmDealDoc) => !!d.closedAt && d.closedAt >= since;
    const won = deals.filter((d) => d.status === 'won' && closed(d));
    const lost = deals.filter((d) => d.status === 'lost' && closed(d));
    const open = deals.filter((d) => d.status === 'open');
    const chance = new Map(stages.map((s) => [s.id, s.probability / 100]));
    const weigh = (d: CrmDealDoc) => d.value * (chance.get(d.stageId) ?? 0);

    const buyers = [
      ...new Set(won.map((d) => d.contactId ?? d.companyId).filter((x): x is string => !!x)),
    ];
    const wins = buyers.length
      ? await t.crm_deals
          .aggregate<{ _id: string; n: number }>([
            { $match: { status: 'won' } },
            { $group: { _id: { $ifNull: ['$contactId', '$companyId'] }, n: { $sum: 1 } } },
            { $match: { _id: { $in: buyers }, n: { $gte: 2 } } },
          ])
          .toArray()
      : [];

    // Where the won deals came from: the deal's own source, else its contact's.
    const asked = await t.crm_contacts
      .find({ _id: { $in: buyers } }, { projection: { source: 1 } })
      .toArray();
    const sourceOf = new Map(asked.map((c) => [c._id, c.source]));
    const sources = new Map<string, CrmReport['sources'][number]>();
    const source = (s: string | null | undefined) => {
      const key = ((LEAD_SOURCES as readonly string[]).includes(s ?? '') ? s : 'other') as LeadSource; // prettier-ignore
      if (!sources.has(key))
        sources.set(key, { source: key, added: 0, customers: 0, wonValue: {} });
      return sources.get(key)!;
    };
    const leads = { added: 0, qualified: 0, customers: 0, repeat: wins.length };
    for (const r of added) {
      const row = source(r._id.source);
      row.added += r.n;
      leads.added += r.n;
      if (r._id.lifecycle === 'customer') {
        row.customers += r.n;
        leads.customers += r.n;
      }
      if (r._id.lifecycle === 'customer' || r._id.lifecycle === 'qualified') leads.qualified += r.n;
    }
    const wonValue: Money = {};
    for (const d of won) {
      add(wonValue, d.currency, d.value);
      const from = d.source ?? sourceOf.get(d.contactId ?? d.companyId ?? '');
      add(source(from).wonValue, d.currency, d.value);
    }

    const months = new Map<string | null, CrmReport['forecast'][number]>();
    for (const d of open) {
      const month = d.expectedCloseAt ? d.expectedCloseAt.toISOString().slice(0, 7) : null;
      const m = months.get(month) ?? { month, count: 0, value: {}, weighted: {} };
      months.set(month, m);
      m.count++;
      add(m.value, d.currency, d.value);
      add(m.weighted, d.currency, weigh(d));
    }

    const reasons = new Map<string, number>();
    for (const d of lost) {
      const said = d.lostReason?.trim() || 'No reason given';
      // A note can follow one of the known reasons ("Price: ...").
      const reason = LOST_REASONS.find((x) => said === x || said.startsWith(`${x}: `)) ?? said;
      reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
    }

    // Managers see everybody, others themselves.
    const team = new Map<string | null, CrmReport['team'][number]>();
    const refs = await this.crm.peopleRefs(ctx.tenantId, [
      ...owned.map((o) => o._id),
      ...deals.map((d) => d.ownerId),
      ...overdue.map((o) => o._id),
    ]);
    const member = (id: string | null) => {
      const key = id && refs.has(id) ? id : null;
      if (!team.has(key))
        team.set(key, {
          person: key ? refs.get(key)! : null,
          contacts: 0,
          open: 0,
          won: 0,
          lost: 0,
          wonValue: {},
          overdue: 0,
        });
      return team.get(key)!;
    };
    for (const o of owned) member(o._id).contacts += o.n;
    for (const o of overdue) member(o._id).overdue += o.n;
    for (const d of open) member(d.ownerId).open++;
    for (const d of lost) member(d.ownerId).lost++;
    for (const d of won) {
      const m = member(d.ownerId);
      m.won++;
      add(m.wonValue, d.currency, d.value);
    }

    const ends = won.length + lost.length;
    return {
      days,
      leads,
      deals: {
        created: deals.filter((d) => d.createdAt >= since).length,
        won: won.length,
        lost: lost.length,
        winRate: ends ? Math.round((won.length / ends) * 100) : null,
        wonValue,
        daysToWin: won.length
          ? Math.round(
              won.reduce((s, d) => s + (d.closedAt!.getTime() - d.createdAt.getTime()), 0) /
                won.length /
                8_640_000,
            ) / 10
          : null,
      },
      stages: stages
        .filter((s) => s.kind === 'open')
        .map((s) => {
          const mine = open.filter((d) => d.stageId === s.id);
          const value: Money = {};
          const weighted: Money = {};
          for (const d of mine) {
            add(value, d.currency, d.value);
            add(weighted, d.currency, weigh(d));
          }
          const { id, name, color, probability } = s;
          return { id, name, color, probability, count: mine.length, value, weighted };
        }),
      forecast: [...months.values()].sort((a, b) =>
        a.month === null ? 1 : b.month === null ? -1 : a.month.localeCompare(b.month),
      ),
      lostReasons: [...reasons]
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count),
      sources: [...sources.values()].sort((a, b) => b.added - a.added),
      team: [...team]
        .filter(([id]) => manager || id === ctx.userId)
        .map(([, v]) => v)
        .sort((a, b) => b.won - a.won || b.open - a.open || b.contacts - a.contacts),
    };
  }

  // ─── duplicates ─────────────────────────────────────────────────────────

  /** Contacts that share an email, a phone number or their full name. */
  async duplicates(ctx: TenantContext): Promise<CrmDuplicateGroup[]> {
    const t = this.db.for(ctx.tenantId);
    const by = (field: 'emails' | 'phones' | 'nameLower') =>
      t.crm_contacts
        .aggregate<{ _id: { v: string }; ids: string[] }>([
          ...(field === 'nameLower' ? [] : [{ $unwind: `$${field}` }]),
          { $group: { _id: { v: `$${field}`, kind: '$kind' }, ids: { $addToSet: '$_id' } } },
          { $match: { 'ids.1': { $exists: true } } },
          { $sort: { '_id.v': 1 } },
          { $limit: MAX_GROUPS },
        ])
        .toArray();
    const [emails, phones, names] = await Promise.all([
      by('emails'),
      by('phones'),
      by('nameLower'),
    ]);
    const seen = new Set<string>();
    const groups: { why: CrmDuplicateGroup['why']; value: string; ids: string[] }[] = [];
    for (const [why, rows] of [
      ['email', emails],
      ['phone', phones],
      ['name', names],
    ] as const)
      for (const r of rows) {
        const key = [...r.ids].sort().join();
        if (seen.has(key)) continue;
        seen.add(key);
        groups.push({ why, value: r._id.v, ids: r.ids.slice(0, 20) });
      }
    const shown = groups.slice(0, MAX_GROUPS);
    const docs = await t.crm_contacts
      .find({ _id: { $in: [...new Set(shown.flatMap((g) => g.ids))] } })
      .toArray();
    const companies = await t.crm_contacts
      .find(
        { _id: { $in: docs.map((d) => d.companyId).filter((x): x is string => !!x) } },
        { projection: { name: 1 } },
      )
      .toArray();
    const company = new Map(companies.map((c) => [c._id, c.name]));
    const byId = new Map(docs.map((d) => [d._id, d]));
    return shown
      .map((g) => ({
        why: g.why,
        value: g.why === 'name' ? (byId.get(g.ids[0]!)?.name ?? g.value) : g.value,
        contacts: g.ids
          .map((id) => byId.get(id))
          .filter((d): d is CrmContactDoc => !!d)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map((d) => ({
            id: d._id,
            kind: d.kind,
            name: d.name,
            emails: d.emails,
            phones: d.phones,
            companyName: d.companyId ? (company.get(d.companyId) ?? null) : null,
            lifecycle: d.lifecycle as LifecycleStage,
            updatedAt: d.updatedAt.toISOString(),
          })),
      }))
      .filter((g) => g.contacts.length > 1);
  }

  /** Two contacts become one: nothing of the second is lost, and a "no" to messages stays a no. */
  async merge(ctx: TenantContext, body: unknown): Promise<CrmContactDetail> {
    const { keepId, mergeId } = parse(MergeContactsSchema, body);
    if (keepId === mergeId) throw new AppError('VALIDATION_FAILED', 'Pick two different contacts.');
    const [keep, gone] = [
      await this.crm.contactDoc(ctx, keepId),
      await this.crm.contactDoc(ctx, mergeId),
    ];
    if (!this.crm.isManager(ctx) && gone.createdBy !== ctx.userId && gone.ownerId !== ctx.userId)
      throw forbidden('Only its owner or a Business manager can merge this contact');
    if (keep.kind !== gone.kind)
      throw new AppError('VALIDATION_FAILED', 'A person and a company can’t be merged.');
    if (keep.inboxClientId && gone.inboxClientId && keep.inboxClientId !== gone.inboxClientId)
      throw new AppError(
        'CONFLICT',
        'Both are linked to a different customer of the Business Inbox. Merge those two in the inbox first.',
      );
    const t = this.db.for(ctx.tenantId);
    const both = (a: string[], b: string[], max: number) =>
      [...new Set([...a, ...b])].slice(0, max);
    const emails = [...new Set([...keep.emails, ...gone.emails])];
    const phones = [...new Set([...keep.phones, ...gone.phones])];
    if (emails.length > 10 || phones.length > 10)
      throw new AppError(
        'VALIDATION_FAILED',
        'Together they have more than 10 emails or phones. Remove some first.',
      );
    const consent = { ...gone.consent, ...keep.consent };
    for (const ch of CONSENT_CHANNELS) {
      const said = [keep.consent?.[ch], gone.consent?.[ch]];
      if (said.includes('opted_out')) consent[ch] = 'opted_out';
      // Somebody who never answered is not a yes, unless the other contact holds one.
      else if (said.includes('opted_in')) consent[ch] = 'opted_in';
    }
    const now = new Date();
    const stages = ['lost', 'inactive', 'lead', 'qualified', 'customer'];
    const further =
      stages.indexOf(gone.lifecycle) > stages.indexOf(keep.lifecycle)
        ? gone.lifecycle
        : keep.lifecycle;

    // Everything of the second contact moves first; it goes last, so a stop halfway loses nothing.
    await Promise.all([
      t.crm_deals.updateMany({ contactId: mergeId }, { $set: { contactId: keepId } }),
      t.crm_deals.updateMany({ companyId: mergeId }, { $set: { companyId: keepId } }),
      t.crm_contacts.updateMany({ companyId: mergeId }, { $set: { companyId: keepId } }),
      t.shop_orders.updateMany({ contactId: mergeId }, { $set: { contactId: keepId } }),
      t.service_bookings.updateMany({ contactId: mergeId }, { $set: { contactId: keepId } }),
      t.business_feedback.updateMany({ contactId: mergeId }, { $set: { contactId: keepId } }),
      t.business_form_answers.updateMany({ contactId: mergeId }, { $set: { contactId: keepId } }),
      t.support_tickets.updateMany({ contactId: mergeId }, { $set: { contactId: keepId } }),
      this.loyalty.merge(ctx.tenantId, keepId, mergeId),
      t.crm_activities.updateMany({ contactId: mergeId }, { $set: { contactId: keepId } }),
      t.marketing_workflow_logs.updateMany({ contactId: mergeId }, { $set: { contactId: keepId } }),
      t.marketing_suppressions.updateMany({ contactId: mergeId }, { $set: { contactId: keepId } }),
    ]);
    // These allow a contact once per list, broadcast and workflow: what is there already stays.
    const lists = await t.marketing_audience_members.find({ contactId: mergeId }).toArray();
    for (const m of lists)
      if (
        !(await this.moved(() =>
          t.marketing_audience_members.updateOne({ _id: m._id }, { $set: { contactId: keepId } }),
        ))
      )
        // prettier-ignore
        await t.marketing_audience_members.deleteMany({ _id: m._id });
    const runs = await t.marketing_enrollments.find({ contactId: mergeId }).toArray();
    for (const r of runs) {
      const move = { contactId: keepId, updatedAt: now };
      if (await this.moved(() => t.marketing_enrollments.updateOne({ _id: r._id }, { $set: move }))) continue; // prettier-ignore
      await t.marketing_enrollments.updateOne(
        { _id: r._id },
        {
          $set: {
            ...move,
            status: 'exited',
            note: 'Merged with a contact who is already in the workflow',
            stepId: null,
            nextAt: null,
            waitFor: null,
            endedAt: now,
          },
        },
      );
    }
    const sends = await t.marketing_sends
      .find({ contactId: mergeId }, { projection: { status: 1 } })
      .toArray();
    for (const s of sends)
      if (
        !(await this.moved(() =>
          t.marketing_sends.updateOne({ _id: s._id }, { $set: { contactId: keepId } }),
        ))
      )
        // prettier-ignore
        // The other one gets this message already.
        await t.marketing_sends.updateOne(
          { _id: s._id, status: { $in: ['queued', 'paused'] } },
          { $set: { status: 'cancelled', updatedAt: now } },
        );

    // The inbox link is unique: it leaves the old contact before the kept one takes it.
    if (gone.inboxClientId && !keep.inboxClientId)
      await t.crm_contacts.updateOne({ _id: mergeId }, { $set: { inboxClientId: null } });
    await t.crm_contacts.updateOne(
      { _id: keepId },
      {
        $set: {
          title: keep.title ?? gone.title,
          companyId: keep.companyId ?? gone.companyId,
          emails,
          phones,
          website: keep.website ?? gone.website,
          city: keep.city ?? gone.city,
          country: keep.country ?? gone.country,
          timezone: keep.timezone ?? gone.timezone ?? null,
          sourceDetail: keep.sourceDetail ?? gone.sourceDetail,
          lifecycle: further,
          ownerId: keep.ownerId ?? gone.ownerId,
          tags: both(keep.tags, gone.tags, 20),
          customFields: { ...gone.customFields, ...keep.customFields },
          consent,
          consentAt: keep.consentAt ?? gone.consentAt,
          notes: [keep.notes, gone.notes].filter(Boolean).join('\n\n').slice(0, 8000) || null,
          birthday: keep.birthday ?? gone.birthday ?? null,
          anniversary: keep.anniversary ?? gone.anniversary ?? null,
          inboxClientId: keep.inboxClientId ?? gone.inboxClientId,
          createdAt: keep.createdAt < gone.createdAt ? keep.createdAt : gone.createdAt,
          updatedAt: now,
        },
      },
    );
    await t.crm_contacts.deleteMany({ _id: mergeId });
    await this.crm.log(ctx, {
      kind: 'created',
      text: `Merged with “${gone.name}”`,
      contactId: keepId,
    });
    await this.crm.touchContacts(ctx, [keepId]);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'crm.contacts_merged',
      target: { type: 'crm_contact', id: keepId },
      metadata: { merged: mergeId, name: gone.name },
    });
    await this.crm.changed(ctx, { area: 'contacts', id: mergeId });
    await this.crm.changed(ctx, { area: 'contacts', id: keepId });
    return this.crm.contact(ctx, keepId);
  }

  /** false = the kept contact has one already. */
  private async moved(write: () => Promise<unknown>) {
    try {
      await write();
      return true;
    } catch (e) {
      if ((e as { code?: number }).code === 11000) return false;
      throw e;
    }
  }

  // ─── export ─────────────────────────────────────────────────────────────

  /** The list as filtered on screen, as CSV. For Business managers; every export is logged. */
  async export(ctx: TenantContext, q: Record<string, string>): Promise<string> {
    if (!this.crm.isManager(ctx)) throw forbidden('Only a Business manager can export contacts');
    const t = this.db.for(ctx.tenantId);
    const docs = await t.crm_contacts
      .find(this.crm.whereFor(ctx, q), { sort: { nameLower: 1 }, limit: MAX_EXPORT })
      .toArray();
    const companyIds = [...new Set(docs.map((d) => d.companyId).filter((x): x is string => !!x))];
    const [companies, people, deals] = await Promise.all([
      t.crm_contacts.find({ _id: { $in: companyIds } }, { projection: { name: 1 } }).toArray(),
      this.crm.peopleRefs(
        ctx.tenantId,
        docs.map((d) => d.ownerId),
      ),
      t.crm_deals
        .aggregate<{ _id: string; n: number }>([
          { $match: { status: 'won', contactId: { $ne: null } } },
          { $group: { _id: '$contactId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const company = new Map(companies.map((c) => [c._id, c.name]));
    const won = new Map(deals.map((d) => [d._id, d.n]));
    const fields = [...new Set(docs.flatMap((d) => Object.keys(d.customFields ?? {})))].sort();
    const head = [
      'Name',
      'Kind',
      'Job title',
      'Company',
      'Emails',
      'Phones',
      'Website',
      'City',
      'Country',
      'Source',
      'Lifecycle',
      'Owner',
      'Tags',
      'Birthday',
      'Anniversary',
      ...CONSENT_CHANNELS.map((c) => `Consent: ${c}`),
      'Deals won',
      'Added',
      'Last activity',
      ...fields,
    ];
    const lines = docs.map((d) => [
      d.name,
      d.kind,
      d.title,
      d.companyId ? company.get(d.companyId) : '',
      d.emails.join('; '),
      d.phones.join('; '),
      d.website,
      d.city,
      d.country,
      LEAD_SOURCE_LABELS[d.source as LeadSource] ?? d.source,
      LIFECYCLE_LABELS[d.lifecycle as LifecycleStage] ?? d.lifecycle,
      d.ownerId ? people.get(d.ownerId)?.displayName : '',
      d.tags.join('; '),
      d.birthday,
      d.anniversary,
      ...CONSENT_CHANNELS.map((c) => d.consent?.[c] ?? 'unknown'),
      won.get(d._id) ?? 0,
      d.createdAt.toISOString().slice(0, 10),
      d.lastActivityAt?.toISOString().slice(0, 10),
      ...fields.map((f) => d.customFields?.[f]),
    ]);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'crm.contacts_exported',
      target: { type: 'crm', id: ctx.tenantId },
      metadata: { rows: docs.length, filter: q.filter ?? 'all' },
    });
    return [head, ...lines].map((l) => l.map(cell).join(',')).join('\r\n');
  }
}
