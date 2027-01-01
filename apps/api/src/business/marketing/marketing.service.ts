import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  AudienceInputSchema,
  AudienceMembersSchema,
  AudiencePatchSchema,
  BROADCAST_CHANNELS,
  BroadcastInputSchema,
  BroadcastPatchSchema,
  CHANNEL_GUIDES,
  CONSENT_CHANNELS,
  EMPTY_NETWORK_RULES,
  ContactImportSchema,
  MESSAGE_VARIABLES,
  MarketingSettingsSchema,
  MarketingTemplateSchema,
  ReviewSchema,
  SuppressionInputSchema,
  emptyBroadcastStats,
  isEmail,
  maskAddress,
  networkContactId,
  networkUserIdOf,
  metaTemplateName,
  normalizePhone,
  readContactCsv,
  toPositional,
  localMoment,
  type AudienceMember,
  type AudienceRules,
  type Broadcast,
  type BroadcastChannel,
  type BroadcastEstimate,
  type BroadcastRecipient,
  type BusinessChangedEvent,
  type BusinessPurpose,
  type ConsentChannel,
  type ChannelStatus,
  type ContactImportResult,
  type MarketingAudience,
  type MarketingOverview,
  type MarketingSettings,
  type MarketingSettingsView,
  type MarketingTemplate,
  type SkipReason,
  type Suppression,
  type SuppressionReason,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import { AppError, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import type {
  BroadcastDoc,
  CrmContactDoc,
  MarketingAudienceDoc,
  MarketingSendDoc,
  MarketingSettingsDoc,
  MarketingSuppressionDoc,
  MarketingTemplateDoc,
  MarketingWorkflowDoc,
} from '../../database/documents.js';
import { TenantDb, newId } from '../../database/tenant-db.js';
import { AuditService } from '../../audit/audit.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { IntegrationSettingsService } from '../../integration-settings/integration-settings.service.js';
import { BusinessAccessService, isBusinessManager } from '../business-access.service.js';
import { AutomationBus } from './automation.bus.js';
import {
  WHATSAPP_PROVIDER,
  WA_TEMPLATE_STATUS,
  submitWaTemplate,
  waTemplateStatuses,
  type FetchLike,
} from './whatsapp.js';
import { BusinessReachService, NETWORK_MEMBER } from '../reach/business-reach.service.js';
import { SafetyService } from '../../safety/safety.service.js';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const BATCH = 1000;
const DEFAULT_SETTINGS = MarketingSettingsSchema.parse({});

/** First address a channel can use for a contact. */
export function addressFor(c: Pick<CrmContactDoc, 'emails' | 'phones'>, ch: BroadcastChannel) {
  // People of the network are reached by their account, never by an address of the CRM.
  if (ch === 'sampconnect') return null;
  if (ch === 'email') return c.emails.find((e) => isEmail(e)) ?? null;
  for (const p of c.phones) {
    const n = normalizePhone(p);
    if (n) return n;
  }
  return null;
}

export interface PlannedSend {
  contact: Pick<CrmContactDoc, '_id' | 'name' | 'timezone'>;
  channel: BroadcastChannel | null;
  to: string | null;
  skip: SkipReason | null;
  /** SampConnect offers: asked first whether they want them. */
  ask?: boolean;
}

/**
 * Business → Broadcasts (docs/broadcasts.md): audiences, templates, broadcasts with approval,
 * consent and suppression, settings. Sending itself is MarketingSender.
 */
@Injectable()
export class MarketingService {
  /** Swapped in tests to talk to a fake Meta. */
  fetch: FetchLike = (...a) => fetch(...a);

  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    private readonly settingsStore: IntegrationSettingsService,
    private readonly bus: AutomationBus,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly safety: SafetyService,
    private readonly reach: BusinessReachService,
    private readonly notifications: NotificationsService,
  ) {}

  private t(tenantId: string) {
    return this.db.for(tenantId);
  }

  isManager(ctx: TenantContext) {
    return isBusinessManager(ctx);
  }

  async changed(tenantId: string, e: BusinessChangedEvent) {
    const people = await this.access.holders(tenantId, 'broadcasts');
    this.realtime.toUsers(tenantId, people, 'business:changed', e);
  }

  private log(
    ctx: TenantContext,
    action: string,
    target: { type: string; id: string } | null,
    metadata: Record<string, unknown> = {},
  ) {
    return this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action,
      target,
      metadata,
    });
  }

  private async names(tenantId: string, ids: (string | null)[]) {
    const want = [...new Set(ids.filter((x): x is string => !!x))];
    if (!want.length) return new Map<string, string>();
    const rows = await this.t(tenantId)
      .users.find({ _id: { $in: want } }, { projection: { displayName: 1 } })
      .toArray();
    return new Map(rows.map((u) => [u._id, u.displayName]));
  }

  // ─── settings ───────────────────────────────────────────────────────────

  async settingsDoc(tenantId: string) {
    const t = this.t(tenantId);
    const found = await t.marketing_settings.findOne({});
    if (found) return found;
    await t.marketing_settings.updateOne(
      {},
      {
        $setOnInsert: {
          settings: DEFAULT_SETTINGS,
          webhookKey: randomBytes(18).toString('base64url'),
          updatedAt: new Date(),
          updatedBy: null,
        },
      },
      { upsert: true },
    );
    return (await t.marketing_settings.findOne({}))!;
  }

  async settings(tenantId: string): Promise<MarketingSettings> {
    return this.filled(await this.settingsDoc(tenantId));
  }

  /** Stored settings with whatever was added since filled in. */
  private filled(doc: MarketingSettingsDoc): MarketingSettings {
    return {
      ...DEFAULT_SETTINGS,
      ...doc.settings,
      rate: { ...DEFAULT_SETTINGS.rate, ...doc.settings.rate },
    };
  }

  private apiBase() {
    return (this.cfg.PUBLIC_API_URL ?? '').replace(/\/+$/, '');
  }

  async settingsView(ctx: TenantContext): Promise<MarketingSettingsView> {
    const doc = await this.settingsDoc(ctx.tenantId);
    return {
      ...this.filled(doc),
      whatsappWebhookUrl: `${this.apiBase() || 'https://<your-address>/api'}/v1/m/whatsapp/${doc.webhookKey}`,
      doneUrl: `${this.apiBase() || 'https://<your-address>/api'}/v1/m/d/{ref}`,
      dailyLimit: (await this.reach.policy(ctx.tenantId)).dailyMessages,
      canEdit: this.isManager(ctx),
    };
  }

  async setSettings(ctx: TenantContext, body: unknown) {
    if (!this.isManager(ctx))
      throw new AppError(
        'FORBIDDEN',
        'Only the owner or a Business manager can change these settings.',
      );
    const before = await this.settings(ctx.tenantId);
    // Apps that don't know a setting yet leave it as it is.
    const s = parse(MarketingSettingsSchema, { ...before, ...(body as object) });
    if (s.sampconnect) await this.reach.refresh(ctx.tenantId);
    await this.t(ctx.tenantId).marketing_settings.updateOne(
      {},
      { $set: { settings: s, updatedAt: new Date(), updatedBy: ctx.userId } },
    );
    await this.log(ctx, 'broadcasts.settings_changed', null, { ...s });
    await this.changed(ctx.tenantId, { area: 'marketing' });
    return this.settingsView(ctx);
  }

  // ─── channels ───────────────────────────────────────────────────────────

  /** Whether each channel can send for this workspace (its own account, switched on). */
  async channels(tenantId: string): Promise<ChannelStatus[]> {
    const out: ChannelStatus[] = [];
    for (const ch of BROADCAST_CHANNELS) {
      const g = CHANNEL_GUIDES[ch];
      if (!g.provider) {
        const on = (await this.settings(tenantId)).sampconnect;
        out.push({
          channel: ch,
          connected: on,
          sender: on ? await this.reach.businessName(tenantId) : null,
          problem: on ? null : 'Switch it on in Broadcasts → Channels & rules',
        });
        continue;
      }
      const r = await this.settingsStore.get(tenantId, g.provider);
      let problem: string | null = null;
      let sender: string | null = null;
      if (!r) problem = `Set up ${g.label} in Settings → Integrations`;
      else if (!r.enabled) problem = `${g.label} is switched off in Settings → Integrations`;
      else if (r.source !== 'tenant')
        problem = `Broadcasts use your workspace's own ${g.label === 'Email' ? 'mail server' : `${g.label} account`}, not SampConnect's shared one. Add yours in Settings → Integrations`;
      if (r) {
        const v = r.values;
        sender =
          ch === 'email'
            ? v.from
              ? String(v.from)
              : null
            : ch === 'sms'
              ? v.from
                ? String(v.from)
                : null
              : v.phoneNumberId
                ? `Phone number ID ${String(v.phoneNumberId)}`
                : null;
      }
      if (!problem && ch !== 'whatsapp' && !this.apiBase())
        problem =
          'The server address (PUBLIC_WEB_URL) is not set, so unsubscribe links cannot work';
      out.push({ channel: ch, connected: !problem, sender, problem });
    }
    return out;
  }

  // ─── audiences ──────────────────────────────────────────────────────────

  segmentFilter(rules: AudienceRules): Filter<CrmContactDoc> {
    const f: Filter<CrmContactDoc> = {};
    const and: Filter<CrmContactDoc>[] = [];
    if (rules.lifecycle.length) f.lifecycle = { $in: rules.lifecycle };
    if (rules.sources.length) f.source = { $in: rules.sources };
    if (rules.tagsAny.length) and.push({ tags: { $in: rules.tagsAny } });
    if (rules.tagsNone.length) and.push({ tags: { $nin: rules.tagsNone } });
    if (rules.countries.length) f.country = { $in: rules.countries };
    if (rules.cities.length) f.city = { $in: rules.cities };
    if (rules.ownerIds.length) f.ownerId = { $in: rules.ownerIds };
    if (rules.addedWithinDays)
      f.createdAt = { $gte: new Date(Date.now() - rules.addedWithinDays * 86_400_000) };
    if (and.length) f.$and = and;
    return f;
  }

  private async audienceDoc(tenantId: string, id: string) {
    const a = await this.t(tenantId).marketing_audiences.findOne({ _id: id });
    if (!a) throw notFound('Audience');
    return a;
  }

  /** Contact ids in the audiences, minus those in the excluded ones. */
  async contactIds(tenantId: string, include: string[], exclude: string[] = []): Promise<string[]> {
    const t = this.t(tenantId);
    const collect = async (ids: string[]) => {
      const set = new Set<string>();
      for (const id of ids) {
        const a = await t.marketing_audiences.findOne({ _id: id });
        if (!a) continue;
        if (a.kind === 'list') {
          const rows = await t.marketing_audience_members
            .find({ audienceId: id }, { projection: { contactId: 1 } })
            .toArray();
          for (const r of rows) set.add(r.contactId);
        } else if (a.kind === 'network') {
          const { ids: people } = await this.reach.people(
            tenantId,
            a.createdBy,
            a.network ?? EMPTY_NETWORK_RULES,
          );
          for (const p of people) set.add(networkContactId(p));
        } else {
          const rows = await t.crm_contacts
            .find(this.segmentFilter(a.rules), { projection: { _id: 1 } })
            .toArray();
          for (const r of rows) set.add(r._id);
        }
      }
      return set;
    };
    const inc = await collect(include);
    if (exclude.length) for (const id of await collect(exclude)) inc.delete(id);
    return [...inc];
  }

  private async suppressedSet(tenantId: string, ch: BroadcastChannel, addresses: string[]) {
    if (!addresses.length || ch === 'sampconnect') return new Set<string>();
    const rows = await this.t(tenantId)
      .marketing_suppressions.find(
        { channel: ch, address: { $in: addresses } },
        { projection: { address: 1 } },
      )
      .toArray();
    return new Set(rows.map((r) => r.address));
  }

  private async reachable(
    tenantId: string,
    ids: string[],
  ): Promise<Record<BroadcastChannel, number>> {
    const out: Record<BroadcastChannel, number> = { sampconnect: 0, whatsapp: 0, email: 0, sms: 0 };
    for (let i = 0; i < ids.length; i += BATCH) {
      const contacts = await this.t(tenantId)
        .crm_contacts.find(
          { _id: { $in: ids.slice(i, i + BATCH) } },
          { projection: { emails: 1, phones: 1, consent: 1 } },
        )
        .toArray();
      for (const ch of CONSENT_CHANNELS) {
        const ok = contacts
          .filter((c) => c.consent?.[ch] === 'opted_in')
          .map((c) => addressFor(c, ch))
          .filter((a): a is string => !!a);
        const sup = await this.suppressedSet(tenantId, ch, ok);
        out[ch] += ok.filter((a) => !sup.has(a)).length;
      }
    }
    return out;
  }

  private async audienceView(
    tenantId: string,
    a: MarketingAudienceDoc,
    names: Map<string, string>,
  ): Promise<MarketingAudience> {
    const base = {
      id: a._id,
      name: a.name,
      description: a.description,
      kind: a.kind,
      rules: a.rules,
      network: a.kind === 'network' ? (a.network ?? EMPTY_NETWORK_RULES) : null,
      createdAt: a.createdAt.toISOString(),
      createdByName: names.get(a.createdBy) ?? null,
    };
    if (a.kind === 'network') {
      const { ids, sources } = await this.reach.people(tenantId, a.createdBy, base.network!);
      const owners = await this.networkOwners(tenantId, [a._id]);
      const free = async (purpose: BusinessPurpose) =>
        [...(await this.reach.gate(tenantId, owners, ids, purpose)).values()].filter((g) => !g.why)
          .length;
      return {
        ...base,
        size: ids.length,
        sources,
        reachable: { sampconnect: await free('updates'), whatsapp: 0, email: 0, sms: 0 },
        offersReachable: await free('offers'),
      };
    }
    const ids = await this.contactIds(tenantId, [a._id]);
    return { ...base, size: ids.length, reachable: await this.reachable(tenantId, ids) };
  }

  /** The network accounts whose connections, followers and communities these audiences use. */
  async networkOwners(tenantId: string, audienceIds: string[]): Promise<string[]> {
    const rows = await this.t(tenantId)
      .marketing_audiences.find(
        { _id: { $in: audienceIds }, kind: 'network' },
        { projection: { createdBy: 1 } },
      )
      .toArray();
    const ids = await Promise.all(
      [...new Set(rows.map((r) => r.createdBy))].map((u) => this.reach.networkId(tenantId, u)),
    );
    return ids.filter((x): x is string => !!x);
  }

  /** For a workflow: the network of who made it, and of the audience it starts for. */
  async workflowOwners(
    w: Pick<MarketingWorkflowDoc, 'tenantId' | 'createdBy' | 'trigger'>,
  ): Promise<string[]> {
    const [me, owners] = await Promise.all([
      this.reach.networkId(w.tenantId, w.createdBy),
      w.trigger.type === 'date' && w.trigger.audienceId
        ? this.networkOwners(w.tenantId, [w.trigger.audienceId])
        : [],
    ]);
    return [...new Set([...(me ? [me] : []), ...owners])];
  }

  /** SampConnect messages of this workspace since midnight (UTC). */
  async sentToday(tenantId: string): Promise<number> {
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    return this.t(tenantId).marketing_sends.countDocuments({
      channel: 'sampconnect',
      sentAt: { $gte: day },
    });
  }

  async networkOptions(ctx: TenantContext) {
    return this.reach.options(ctx, await this.sentToday(ctx.tenantId));
  }

  async audiences(ctx: TenantContext): Promise<MarketingAudience[]> {
    const rows = await this.t(ctx.tenantId)
      .marketing_audiences.find({}, { sort: { createdAt: -1 }, limit: 200 })
      .toArray();
    const names = await this.names(
      ctx.tenantId,
      rows.map((r) => r.createdBy),
    );
    return Promise.all(rows.map((r) => this.audienceView(ctx.tenantId, r, names)));
  }

  async audience(ctx: TenantContext, id: string) {
    const a = await this.audienceDoc(ctx.tenantId, id);
    // People of the network are counted, never listed: the business does not get to know them here.
    if (a.kind === 'network')
      return {
        audience: await this.audienceView(
          ctx.tenantId,
          a,
          await this.names(ctx.tenantId, [a.createdBy]),
        ),
        members: [],
        more: 0,
      };
    const ids = await this.contactIds(ctx.tenantId, [id]);
    const contacts = await this.t(ctx.tenantId)
      .crm_contacts.find(
        { _id: { $in: ids.slice(0, 500) } },
        {
          projection: { name: 1, emails: 1, phones: 1, consent: 1, tags: 1 },
          sort: { nameLower: 1 },
        },
      )
      .toArray();
    const members: AudienceMember[] = contacts.map((c) => ({
      id: c._id,
      name: c.name,
      emails: c.emails,
      phones: c.phones,
      consent: c.consent as AudienceMember['consent'],
      tags: c.tags,
    }));
    const names = await this.names(ctx.tenantId, [a.createdBy]);
    return {
      audience: await this.audienceView(ctx.tenantId, a, names),
      members,
      more: Math.max(0, ids.length - 500),
    };
  }

  async createAudience(ctx: TenantContext, body: unknown) {
    const input = parse(AudienceInputSchema, body);
    if (input.kind === 'network' && !input.network?.sources.length)
      throw new AppError('VALIDATION_FAILED', 'Pick at least one group of people');
    if (input.kind !== 'network') input.network = null;
    const now = new Date();
    const doc = await this.t(ctx.tenantId).marketing_audiences.insertOne({
      ...input,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
    });
    await this.log(
      ctx,
      'broadcasts.audience_created',
      { type: 'audience', id: doc._id },
      { kind: doc.kind },
    );
    await this.changed(ctx.tenantId, { area: 'audiences', id: doc._id });
    return this.audienceView(ctx.tenantId, doc, await this.names(ctx.tenantId, [ctx.userId]));
  }

  async updateAudience(ctx: TenantContext, id: string, body: unknown) {
    const p = parse(AudiencePatchSchema, body);
    const a = await this.audienceDoc(ctx.tenantId, id);
    const set: Partial<MarketingAudienceDoc> = { updatedAt: new Date() };
    if (p.name !== undefined) set.name = p.name;
    if (p.description !== undefined) set.description = p.description || null;
    if (p.rules !== undefined) {
      if (a.kind !== 'segment')
        throw new AppError('VALIDATION_FAILED', 'Only segments have rules.');
      set.rules = p.rules;
    }
    if (p.network !== undefined) {
      if (a.kind !== 'network')
        throw new AppError('VALIDATION_FAILED', 'This audience is made of CRM contacts.');
      // The connections used are its author's, so nobody else decides which of them.
      if (a.createdBy !== ctx.userId)
        throw new AppError(
          'FORBIDDEN',
          'Only the person who made this audience can change it: it uses their own network.',
        );
      if (!p.network.sources.length)
        throw new AppError('VALIDATION_FAILED', 'Pick at least one group of people');
      set.network = p.network;
    }
    await this.t(ctx.tenantId).marketing_audiences.updateOne({ _id: id }, { $set: set });
    await this.changed(ctx.tenantId, { area: 'audiences', id });
    return this.audience(ctx, id);
  }

  async deleteAudience(ctx: TenantContext, id: string) {
    await this.audienceDoc(ctx.tenantId, id);
    const t = this.t(ctx.tenantId);
    const inUse = await t.broadcasts.countDocuments({
      status: { $in: ['pending_approval', 'scheduled', 'sending', 'paused'] },
      $or: [{ audienceIds: id }, { excludeAudienceIds: id }],
    });
    if (inUse)
      throw new AppError('CONFLICT', 'A broadcast that is waiting or sending uses this audience.');
    await t.marketing_audience_members.deleteMany({ audienceId: id });
    await t.marketing_audiences.deleteMany({ _id: id });
    await this.log(ctx, 'broadcasts.audience_deleted', { type: 'audience', id });
    await this.changed(ctx.tenantId, { area: 'audiences', id });
    return { ok: true };
  }

  async setMembers(ctx: TenantContext, id: string, body: unknown) {
    const a = await this.audienceDoc(ctx.tenantId, id);
    if (a.kind !== 'list')
      throw new AppError('VALIDATION_FAILED', 'Segments fill themselves from their rules.');
    const { add, remove } = parse(AudienceMembersSchema, body);
    const t = this.t(ctx.tenantId);
    if (add.length) {
      const real = await t.crm_contacts
        .find({ _id: { $in: add } }, { projection: { _id: 1 } })
        .toArray();
      await this.addToList(
        ctx.tenantId,
        id,
        real.map((r) => r._id),
      );
    }
    if (remove.length)
      await t.marketing_audience_members.deleteMany({ audienceId: id, contactId: { $in: remove } });
    await this.changed(ctx.tenantId, { area: 'audiences', id });
    return this.audience(ctx, id);
  }

  async addToList(tenantId: string, audienceId: string, contactIds: string[]) {
    const now = new Date();
    for (let i = 0; i < contactIds.length; i += BATCH) {
      const docs = contactIds
        .slice(i, i + BATCH)
        .map((contactId) => ({ audienceId, contactId, addedAt: now }));
      try {
        await this.t(tenantId).marketing_audience_members.insertMany(docs, { ordered: false });
      } catch (e) {
        // Already in the list: the unique index skips them, the rest are added.
        if ((e as { code?: number }).code !== 11000) throw e;
      }
    }
  }

  /** CSV import into the CRM (deduplicated by email, then phone), optionally into a list. */
  async importContacts(ctx: TenantContext, body: unknown): Promise<ContactImportResult> {
    const input = parse(ContactImportSchema, body);
    if (input.audienceId) {
      const a = await this.audienceDoc(ctx.tenantId, input.audienceId);
      if (a.kind !== 'list')
        throw new AppError('VALIDATION_FAILED', 'Import into a list, not a segment.');
    }
    const { contacts, errors } = readContactCsv(input.csv);
    const t = this.t(ctx.tenantId);
    const now = new Date();
    const result: ContactImportResult = {
      rows: contacts.length + errors.length,
      created: 0,
      updated: 0,
      duplicates: 0,
      errors,
    };
    const seen = new Set<string>();
    const ids: string[] = [];
    const consent: Record<string, string> = {};
    for (const ch of input.optIn) consent[ch] = 'opted_in';
    const companies = new Map<string, string>();
    const companyId = async (name: string | null) => {
      if (!name) return null;
      const key = name.toLowerCase();
      if (companies.has(key)) return companies.get(key)!;
      const found = await t.crm_contacts.findOne(
        { kind: 'company', nameLower: key },
        { projection: { _id: 1 } },
      );
      const id =
        found?._id ??
        (
          await t.crm_contacts.insertOne({
            kind: 'company',
            name,
            nameLower: key,
            title: null,
            companyId: null,
            emails: [],
            phones: [],
            website: null,
            city: null,
            country: null,
            timezone: null,
            source: 'import',
            sourceDetail: null,
            lifecycle: 'lead',
            ownerId: null,
            tags: [],
            customFields: {},
            consent: {},
            consentAt: null,
            notes: null,
            inboxClientId: null,
            lastActivityAt: null,
            nextFollowUpAt: null,
            createdBy: ctx.userId,
            createdAt: now,
            updatedAt: now,
          })
        )._id;
      companies.set(key, id);
      return id;
    };
    for (const c of contacts) {
      const key = c.email ?? c.phone!;
      if (seen.has(key)) {
        result.duplicates++;
        continue;
      }
      seen.add(key);
      const existing =
        (c.email ? await t.crm_contacts.findOne({ kind: 'person', emails: c.email }) : null) ??
        (c.phone ? await t.crm_contacts.findOne({ kind: 'person', phones: c.phone }) : null);
      const tags = [...new Set([...c.tags, ...input.tags])].slice(0, 20);
      if (existing) {
        if (!input.updateExisting) {
          ids.push(existing._id);
          result.duplicates++;
          continue;
        }
        const set: Partial<CrmContactDoc> = { updatedAt: now };
        for (const k of ['title', 'city', 'country', 'timezone'] as const) if (c[k]) set[k] = c[k];
        if (c.company) set.companyId = await companyId(c.company);
        if (input.optIn.length) {
          // Never re-subscribe someone who opted out: their "no" wins over an imported list.
          const merged = { ...existing.consent };
          for (const ch of input.optIn) if (merged[ch] !== 'opted_out') merged[ch] = 'opted_in';
          set.consent = merged;
          set.consentAt = now;
        }
        await t.crm_contacts.updateOne(
          { _id: existing._id },
          {
            $set: { ...set, customFields: { ...existing.customFields, ...c.customFields } },
            $addToSet: {
              tags: { $each: tags },
              ...(c.email ? { emails: c.email } : {}),
              ...(c.phone ? { phones: c.phone } : {}),
            },
          },
        );
        ids.push(existing._id);
        result.updated++;
      } else {
        const doc = await t.crm_contacts.insertOne({
          kind: 'person',
          name: c.name,
          nameLower: c.name.toLowerCase(),
          title: c.title,
          companyId: await companyId(c.company),
          emails: c.email ? [c.email] : [],
          phones: c.phone ? [c.phone] : [],
          website: null,
          city: c.city,
          country: c.country,
          timezone: c.timezone,
          source: 'import',
          sourceDetail: input.consentSource,
          lifecycle: 'lead',
          ownerId: null,
          tags,
          customFields: c.customFields,
          consent: { ...consent },
          consentAt: input.optIn.length ? now : null,
          notes: null,
          inboxClientId: null,
          lastActivityAt: now,
          nextFollowUpAt: null,
          createdBy: ctx.userId,
          createdAt: now,
          updatedAt: now,
        });
        ids.push(doc._id);
        result.created++;
        this.bus.emit({
          tenantId: ctx.tenantId,
          type: 'contact_added',
          contactId: doc._id,
          source: 'import',
        });
      }
    }
    if (input.optIn.length && ids.length)
      await t.crm_activities.insertMany(
        ids.map((contactId) => ({
          kind: 'note',
          text: `Opted in to ${input.optIn.map((ch) => CHANNEL_GUIDES[ch].label).join(', ')} (${input.consentSource}), recorded by CSV import`,
          contactId,
          dealId: null,
          dueAt: null,
          done: true,
          doneAt: null,
          assigneeId: null,
          actorId: ctx.userId,
          at: now,
        })),
      );
    if (input.audienceId) await this.addToList(ctx.tenantId, input.audienceId, ids);
    await this.log(
      ctx,
      'broadcasts.contacts_imported',
      input.audienceId ? { type: 'audience', id: input.audienceId } : null,
      {
        created: result.created,
        updated: result.updated,
        errors: errors.length,
        optIn: input.optIn,
        consentSource: input.consentSource,
      },
    );
    await this.changed(ctx.tenantId, { area: 'audiences' });
    this.realtime.toUsers(
      ctx.tenantId,
      await this.access.holders(ctx.tenantId, 'crm'),
      'business:changed',
      { area: 'contacts' },
    );
    return result;
  }

  // ─── suppressions and consent ────────────────────────────────────────────

  /** Stops every future message to an address on a channel and records the "no" on contacts. */
  async suppress(
    tenantId: string,
    ch: ConsentChannel,
    rawAddress: string,
    reason: SuppressionReason,
    by: string | null,
    note: string | null = null,
  ) {
    const address = ch === 'email' ? rawAddress.trim().toLowerCase() : normalizePhone(rawAddress);
    if (!address || (ch === 'email' && !isEmail(address)))
      throw new AppError(
        'VALIDATION_FAILED',
        ch === 'email' ? 'Enter an email address' : 'Enter a phone number in +country format',
      );
    const t = this.t(tenantId);
    const contacts = await t.crm_contacts
      .find(ch === 'email' ? { emails: address } : { phones: address }, {
        projection: { _id: 1, consent: 1 },
      })
      .toArray();
    await t.marketing_suppressions.updateOne(
      { channel: ch, address },
      { $setOnInsert: { reason, note, contactId: contacts[0]?._id ?? null, by, at: new Date() } },
      { upsert: true },
    );
    const now = new Date();
    for (const c of contacts) {
      if (c.consent?.[ch] === 'opted_out') continue;
      this.bus.emit({ tenantId, type: 'unsubscribed', contactId: c._id, channel: ch });
      await t.crm_contacts.updateOne(
        { _id: c._id },
        { $set: { [`consent.${ch}`]: 'opted_out', consentAt: now, updatedAt: now } },
      );
      await t.crm_activities.insertOne({
        kind: 'note',
        text: `Opted out of ${CHANNEL_GUIDES[ch].label} messages (${reason.replace('_', ' ')})`,
        contactId: c._id,
        dealId: null,
        dueAt: null,
        done: true,
        doneAt: null,
        assigneeId: null,
        actorId: by,
        at: now,
      });
    }
    // Anything still queued for this address stops now.
    await t.marketing_sends.updateMany(
      { channel: ch, to: address, status: { $in: ['queued', 'paused'] } },
      { $set: { status: 'skipped', skipReason: 'suppressed', updatedAt: now } },
    );
    return address;
  }

  async suppressions(ctx: TenantContext, q: Record<string, string>): Promise<Suppression[]> {
    const f: Filter<MarketingSuppressionDoc> = {};
    if (q.channel && (CONSENT_CHANNELS as readonly string[]).includes(q.channel))
      f.channel = q.channel as ConsentChannel;
    if (q.q)
      f.address = {
        $regex: q.q
          .trim()
          .toLowerCase()
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      };
    const rows = await this.t(ctx.tenantId)
      .marketing_suppressions.find(f, { sort: { at: -1 }, limit: 300 })
      .toArray();
    const contacts = await this.t(ctx.tenantId)
      .crm_contacts.find(
        { _id: { $in: rows.map((r) => r.contactId).filter((x): x is string => !!x) } },
        { projection: { name: 1 } },
      )
      .toArray();
    const cn = new Map(contacts.map((c) => [c._id, c.name]));
    return rows.map((r) => ({
      id: r._id,
      channel: r.channel,
      address: r.address,
      reason: r.reason,
      note: r.note,
      contactName: r.contactId ? (cn.get(r.contactId) ?? null) : null,
      at: r.at.toISOString(),
    }));
  }

  async addSuppression(ctx: TenantContext, body: unknown) {
    const s = parse(SuppressionInputSchema, body);
    const address = await this.suppress(
      ctx.tenantId,
      s.channel,
      s.address,
      'manual',
      ctx.userId,
      s.note || null,
    );
    await this.log(ctx, 'broadcasts.suppressed', null, {
      channel: s.channel,
      address: maskAddress(address),
    });
    await this.changed(ctx.tenantId, { area: 'marketing' });
    return { ok: true };
  }

  /** Taking someone off the list does not opt them back in: that needs their new consent in the CRM. */
  async removeSuppression(ctx: TenantContext, id: string) {
    if (!this.isManager(ctx))
      throw new AppError(
        'FORBIDDEN',
        'Only the owner or a Business manager can take an address off the list.',
      );
    const row = await this.t(ctx.tenantId).marketing_suppressions.findOne({ _id: id });
    if (!row) throw notFound('Address');
    await this.t(ctx.tenantId).marketing_suppressions.deleteMany({ _id: id });
    await this.log(ctx, 'broadcasts.unsuppressed', null, {
      channel: row.channel,
      address: maskAddress(row.address),
    });
    await this.changed(ctx.tenantId, { area: 'marketing' });
    return { ok: true };
  }

  // ─── templates ──────────────────────────────────────────────────────────

  private templateView(d: MarketingTemplateDoc, names: Map<string, string>): MarketingTemplate {
    return {
      id: d._id,
      name: d.name,
      channel: d.channel,
      language: d.language as MarketingTemplate['language'],
      category: d.category,
      subject: d.subject,
      body: d.body,
      footer: d.footer,
      imageUrl: d.imageUrl,
      buttons: d.buttons,
      whatsapp: d.whatsapp
        ? {
            status: d.whatsapp.status,
            metaName: d.whatsapp.metaName,
            reason: d.whatsapp.reason,
            checkedAt: iso(d.whatsapp.checkedAt),
          }
        : null,
      usable: d.channel !== 'whatsapp' || d.whatsapp?.status === 'approved',
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
      createdByName: names.get(d.createdBy) ?? null,
    };
  }

  async templates(ctx: TenantContext): Promise<MarketingTemplate[]> {
    const rows = await this.t(ctx.tenantId)
      .marketing_templates.find({}, { sort: { updatedAt: -1 }, limit: 300 })
      .toArray();
    const names = await this.names(
      ctx.tenantId,
      rows.map((r) => r.createdBy),
    );
    return rows.map((r) => this.templateView(r, names));
  }

  async templateDoc(tenantId: string, id: string) {
    const d = await this.t(tenantId).marketing_templates.findOne({ _id: id });
    if (!d) throw notFound('Template');
    return d;
  }

  async createTemplate(ctx: TenantContext, body: unknown) {
    const input = parse(MarketingTemplateSchema, body);
    await this.checkWords(ctx, input);
    const now = new Date();
    const _id = newId();
    const doc = await this.t(ctx.tenantId).marketing_templates.insertOne({
      _id,
      ...input,
      whatsapp:
        input.channel === 'whatsapp'
          ? {
              status: 'not_submitted',
              metaName: metaTemplateName(input.name, _id),
              metaId: null,
              order: [],
              reason: null,
              checkedAt: null,
            }
          : null,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
    } as never);
    await this.log(
      ctx,
      'broadcasts.template_created',
      { type: 'template', id: doc._id },
      { channel: doc.channel },
    );
    await this.changed(ctx.tenantId, { area: 'templates', id: doc._id });
    return this.templateView(doc, await this.names(ctx.tenantId, [ctx.userId]));
  }

  async updateTemplate(ctx: TenantContext, id: string, body: unknown) {
    const d = await this.templateDoc(ctx.tenantId, id);
    const input = parse(MarketingTemplateSchema, { ...d, ...(body as object), channel: d.channel });
    await this.checkWords(ctx, input);
    // An approved WhatsApp template is Meta's copy: a change makes a new one to approve again.
    const whatsapp = d.whatsapp
      ? {
          status: 'not_submitted' as const,
          metaName: metaTemplateName(input.name, `${id}${Date.now().toString(36)}`),
          metaId: null,
          order: [],
          reason: null,
          checkedAt: null,
        }
      : null;
    await this.t(ctx.tenantId).marketing_templates.updateOne(
      { _id: id },
      { $set: { ...input, whatsapp, updatedAt: new Date() } },
    );
    await this.changed(ctx.tenantId, { area: 'templates', id });
    const names = await this.names(ctx.tenantId, [d.createdBy]);
    return this.templateView(await this.templateDoc(ctx.tenantId, id), names);
  }

  async deleteTemplate(ctx: TenantContext, id: string) {
    await this.templateDoc(ctx.tenantId, id);
    const inUse = await this.t(ctx.tenantId).broadcasts.countDocuments({
      status: { $in: ['pending_approval', 'scheduled', 'sending', 'paused'] },
      $or: [{ 'content.templateId': id }, { 'reminders.content.templateId': id }],
    });
    if (inUse)
      throw new AppError('CONFLICT', 'A broadcast that is waiting or sending uses this template.');
    await this.t(ctx.tenantId).marketing_templates.deleteMany({ _id: id });
    await this.log(ctx, 'broadcasts.template_deleted', { type: 'template', id });
    await this.changed(ctx.tenantId, { area: 'templates', id });
    return { ok: true };
  }

  private async waValues(tenantId: string) {
    const r = await this.settingsStore.get(tenantId, WHATSAPP_PROVIDER);
    if (!r?.enabled || r.source !== 'tenant')
      throw new AppError(
        'VALIDATION_FAILED',
        'Connect WhatsApp first: Settings → Integrations → WhatsApp Business (Cloud API).',
      );
    return r.values;
  }

  /** Sends a WhatsApp template to Meta for review. */
  async submitTemplate(ctx: TenantContext, id: string) {
    const d = await this.templateDoc(ctx.tenantId, id);
    if (d.channel !== 'whatsapp' || !d.whatsapp)
      throw new AppError('VALIDATION_FAILED', 'Only WhatsApp templates need Meta’s approval.');
    const values = await this.waValues(ctx.tenantId);
    const { text, order } = toPositional(d.body);
    const example = (k: string) => MESSAGE_VARIABLES.find((v) => v.key === k)?.example ?? 'Sample';
    try {
      const r = await submitWaTemplate(this.fetch, values, {
        metaName: d.whatsapp.metaName,
        language: d.language,
        category: d.category === 'utility' ? 'UTILITY' : 'MARKETING',
        body: text,
        examples: order.map(example),
        footer: d.footer,
        buttons: d.buttons as Parameters<typeof submitWaTemplate>[2]['buttons'],
      });
      await this.t(ctx.tenantId).marketing_templates.updateOne(
        { _id: id },
        {
          $set: {
            whatsapp: {
              ...d.whatsapp,
              status: WA_TEMPLATE_STATUS[r.status] ?? 'pending',
              metaId: r.metaId,
              order,
              reason: null,
              checkedAt: new Date(),
            },
            updatedAt: new Date(),
          },
        },
      );
    } catch (e) {
      throw new AppError('VALIDATION_FAILED', (e as Error).message);
    }
    await this.log(ctx, 'broadcasts.template_submitted', { type: 'template', id });
    await this.changed(ctx.tenantId, { area: 'templates', id });
    return this.templateView(
      await this.templateDoc(ctx.tenantId, id),
      await this.names(ctx.tenantId, [d.createdBy]),
    );
  }

  /** Asks Meta for the review result of every submitted WhatsApp template. */
  async syncTemplates(ctx: TenantContext) {
    const values = await this.waValues(ctx.tenantId);
    const t = this.t(ctx.tenantId);
    const rows = await t.marketing_templates
      .find({ channel: 'whatsapp', 'whatsapp.status': { $ne: 'not_submitted' } })
      .toArray();
    let statuses: Map<string, { status: string; reason: string | null }>;
    try {
      statuses = await waTemplateStatuses(
        this.fetch,
        values,
        rows.map((r) => r.whatsapp!.metaName),
      );
    } catch (e) {
      throw new AppError('VALIDATION_FAILED', (e as Error).message);
    }
    for (const r of rows) {
      const s = statuses.get(r.whatsapp!.metaName);
      if (!s) continue;
      await t.marketing_templates.updateOne(
        { _id: r._id },
        {
          $set: {
            'whatsapp.status': WA_TEMPLATE_STATUS[s.status] ?? 'pending',
            'whatsapp.reason': s.reason,
            'whatsapp.checkedAt': new Date(),
          },
        },
      );
    }
    await this.changed(ctx.tenantId, { area: 'templates' });
    return this.templates(ctx);
  }

  // ─── broadcasts ─────────────────────────────────────────────────────────

  async broadcastDoc(tenantId: string, id: string) {
    const b = await this.t(tenantId).broadcasts.findOne({ _id: id });
    if (!b) throw notFound('Broadcast');
    return b;
  }

  async broadcastView(
    ctx: TenantContext,
    b: BroadcastDoc,
    names?: Map<string, string>,
  ): Promise<Broadcast> {
    const n = names ?? (await this.names(ctx.tenantId, [b.createdBy, b.approvedBy]));
    const manager = this.isManager(ctx);
    const mine = b.createdBy === ctx.userId;
    return {
      id: b._id,
      name: b.name,
      audienceIds: b.audienceIds,
      excludeAudienceIds: b.excludeAudienceIds,
      content: b.content,
      schedule: b.schedule,
      fallback: b.fallback,
      utmCampaign: b.utmCampaign,
      batch: b.batch ?? null,
      reminders: b.reminders ?? [],
      askFirst: b.askFirst ?? false,
      trackDone: b.trackDone ?? false,
      status: b.status,
      run: b.run,
      nextRunAt: iso(b.nextRunAt),
      startedAt: iso(b.startedAt),
      completedAt: iso(b.completedAt),
      stats: { ...emptyBroadcastStats(), ...b.stats },
      createdBy: { userId: b.createdBy, displayName: n.get(b.createdBy) ?? 'Someone' },
      approvedBy: b.approvedBy
        ? { userId: b.approvedBy, displayName: n.get(b.approvedBy) ?? 'Someone' }
        : null,
      approvedAt: iso(b.approvedAt),
      rejectedNote: b.rejectedNote,
      problem: b.problem ?? null,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
      can: {
        edit: (mine || manager) && b.status === 'draft',
        approve: manager && b.status === 'pending_approval',
        control:
          (mine || manager) &&
          ['scheduled', 'sending', 'paused', 'pending_approval'].includes(b.status),
      },
    };
  }

  async broadcasts(ctx: TenantContext, q: Record<string, string>) {
    const f: Filter<BroadcastDoc> = {};
    if (q.status === 'active')
      f.status = { $in: ['pending_approval', 'scheduled', 'sending', 'paused'] };
    else if (q.status === 'drafts') f.status = 'draft';
    else if (q.status === 'done') f.status = { $in: ['completed', 'cancelled'] };
    const rows = await this.t(ctx.tenantId)
      .broadcasts.find(f, { sort: { updatedAt: -1 }, limit: 200 })
      .toArray();
    const names = await this.names(
      ctx.tenantId,
      rows.flatMap((r) => [r.createdBy, r.approvedBy]),
    );
    return Promise.all(rows.map((r) => this.broadcastView(ctx, r, names)));
  }

  async broadcast(ctx: TenantContext, id: string) {
    return this.broadcastView(ctx, await this.broadcastDoc(ctx.tenantId, id));
  }

  async createBroadcast(ctx: TenantContext, body: unknown) {
    const input = parse(BroadcastInputSchema, body);
    await this.checkWords(ctx, input);
    const now = new Date();
    const doc = await this.t(ctx.tenantId).broadcasts.insertOne({
      ...input,
      status: 'draft',
      run: 0,
      nextRunAt: null,
      materialized: false,
      leaseUntil: null,
      snapshot: {},
      stats: emptyBroadcastStats(),
      startedAt: null,
      completedAt: null,
      createdBy: ctx.userId,
      approvedBy: null,
      approvedAt: null,
      rejectedNote: null,
      createdAt: now,
      updatedAt: now,
    });
    await this.log(ctx, 'broadcasts.created', { type: 'broadcast', id: doc._id });
    await this.changed(ctx.tenantId, { area: 'broadcasts', id: doc._id });
    return this.broadcastView(ctx, doc);
  }

  /** Platform safety: every text in it, before it can reach a customer. */
  private async checkWords(ctx: TenantContext, input: unknown) {
    const texts: string[] = [];
    const walk = (v: unknown) => {
      // Ids are not words.
      if (typeof v === 'string') {
        if (!/^[\w-]{16,}$/.test(v)) texts.push(v);
      } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(input);
    await this.safety.check(ctx, { surface: 'broadcast', texts });
  }

  private assertEditable(ctx: TenantContext, b: BroadcastDoc) {
    if (b.createdBy !== ctx.userId && !this.isManager(ctx))
      throw new AppError(
        'FORBIDDEN',
        'Only its author or a Business manager can change this broadcast.',
      );
  }

  async updateBroadcast(ctx: TenantContext, id: string, body: unknown) {
    const b = await this.broadcastDoc(ctx.tenantId, id);
    this.assertEditable(ctx, b);
    if (b.status !== 'draft')
      throw new AppError(
        'CONFLICT',
        'Only drafts can be changed. Cancel it or duplicate it instead.',
      );
    const p = parse(BroadcastPatchSchema, body);
    await this.checkWords(ctx, p);
    const set: Partial<BroadcastDoc> = { updatedAt: new Date() };
    for (const [k, v] of Object.entries(p))
      if (v !== undefined) (set as Record<string, unknown>)[k] = v;
    await this.t(ctx.tenantId).broadcasts.updateOne({ _id: id }, { $set: set });
    await this.changed(ctx.tenantId, { area: 'broadcasts', id });
    return this.broadcast(ctx, id);
  }

  async duplicateBroadcast(ctx: TenantContext, id: string) {
    const b = await this.broadcastDoc(ctx.tenantId, id);
    return this.createBroadcast(ctx, {
      name: `${b.name} (copy)`.slice(0, 100),
      audienceIds: b.audienceIds,
      excludeAudienceIds: b.excludeAudienceIds,
      content: b.content,
      schedule: { kind: 'now' },
      fallback: b.fallback,
      utmCampaign: b.utmCampaign,
      batch: b.batch ?? null,
      reminders: b.reminders ?? [],
      askFirst: b.askFirst ?? false,
      trackDone: b.trackDone ?? false,
    });
  }

  async deleteBroadcast(ctx: TenantContext, id: string) {
    const b = await this.broadcastDoc(ctx.tenantId, id);
    this.assertEditable(ctx, b);
    if (b.status !== 'draft')
      throw new AppError(
        'CONFLICT',
        'Only drafts can be deleted; sent broadcasts stay for your records.',
      );
    await this.t(ctx.tenantId).broadcasts.deleteMany({ _id: id });
    await this.log(ctx, 'broadcasts.deleted', { type: 'broadcast', id });
    await this.changed(ctx.tenantId, { area: 'broadcasts', id });
    return { ok: true };
  }

  /**
   * Who would get it, on which channel, and why the rest would not: the one rule used both for
   * the estimate and for the real send.
   */
  async plan(
    tenantId: string,
    b: Pick<BroadcastDoc, 'audienceIds' | 'excludeAudienceIds' | 'content' | 'askFirst'>,
    contactIds?: string[],
    /** Whose network it is (default: whoever made the audiences). */
    owners?: string[],
  ) {
    const everyone =
      contactIds ?? (await this.contactIds(tenantId, b.audienceIds, b.excludeAudienceIds));
    const s = await this.settings(tenantId);
    const t = this.t(tenantId);
    const people = everyone.map(networkUserIdOf).filter((x): x is string => !!x);
    const ids = people.length ? everyone.filter((id) => !networkUserIdOf(id)) : everyone;
    const out: PlannedSend[] = people.length ? await this.planNetwork(tenantId, b, people, s, owners) : []; // prettier-ignore
    const used = new Set<string>();
    for (let i = 0; i < ids.length; i += BATCH) {
      const contacts = await t.crm_contacts
        .find({ _id: { $in: ids.slice(i, i + BATCH) } })
        .toArray();
      const recent = await this.recentTo(
        tenantId,
        contacts.map((c) => c._id),
        s,
      );
      const sup = new Map<BroadcastChannel, Set<string>>();
      for (const { channel } of b.content)
        sup.set(
          channel,
          await this.suppressedSet(
            tenantId,
            channel,
            contacts.map((c) => addressFor(c, channel)).filter((a): a is string => !!a),
          ),
        );
      for (const c of contacts) {
        let first: SkipReason | null = null;
        let pick: { channel: BroadcastChannel; to: string } | null = null;
        for (const { channel } of b.content) {
          const to = addressFor(c, channel);
          const why: SkipReason | null = !to
            ? 'no_address'
            : sup.get(channel)!.has(to)
              ? 'suppressed'
              : c.consent?.[channel as ConsentChannel] !== 'opted_in'
                ? 'no_consent'
                : used.has(`${channel}:${to}`)
                  ? 'duplicate_address'
                  : null;
          if (!why) {
            pick = { channel, to: to! };
            break;
          }
          const rank: SkipReason[] = [
            'suppressed',
            'no_consent',
            'duplicate_address',
            'no_address',
          ];
          if (!first || rank.indexOf(why) < rank.indexOf(first)) first = why;
        }
        if (pick && s.capPerContact && (recent.get(c._id) ?? 0) >= s.capPerContact) {
          out.push({ contact: c, channel: null, to: null, skip: 'frequency_cap' });
          continue;
        }
        if (pick) used.add(`${pick.channel}:${pick.to}`);
        out.push({
          contact: c,
          channel: pick?.channel ?? null,
          to: pick?.to ?? null,
          skip: pick ? null : (first ?? 'no_address'),
        });
      }
    }
    return out;
  }

  /** Sent to each of these contacts within the cap's days. */
  private async recentTo(tenantId: string, contactIds: string[], s: MarketingSettings) {
    const recent = new Map<string, number>();
    if (!s.capPerContact) return recent;
    const since = new Date(Date.now() - s.capDays * 86_400_000);
    const rows = await this.t(tenantId)
      .marketing_sends.aggregate<{ _id: string; n: number }>([
        { $match: { contactId: { $in: contactIds }, sentAt: { $gte: since } } },
        { $group: { _id: '$contactId', n: { $sum: 1 } } },
      ])
      .toArray();
    for (const r of rows) recent.set(r._id, r.n);
    return recent;
  }

  /** The people of network audiences: SampConnect only, by their own consent. */
  private async planNetwork(
    tenantId: string,
    b: Pick<BroadcastDoc, 'audienceIds' | 'content' | 'askFirst'>,
    people: string[],
    s: MarketingSettings,
    from?: string[],
  ): Promise<PlannedSend[]> {
    const templateId = b.content.find((c) => c.channel === 'sampconnect')?.templateId;
    const tpl = templateId
      ? await this.t(tenantId).marketing_templates.findOne(
          { _id: templateId },
          { projection: { category: 1 } },
        )
      : null;
    const purpose: BusinessPurpose = tpl?.category === 'utility' ? 'updates' : 'offers';
    const owners = from ?? (await this.networkOwners(tenantId, b.audienceIds));
    const out: PlannedSend[] = [];
    for (let i = 0; i < people.length; i += BATCH) {
      const part = people.slice(i, i + BATCH);
      const [gate, recent, wrote] = await Promise.all([
        this.reach.gate(tenantId, owners, part, purpose),
        this.recentTo(tenantId, part.map(networkContactId), s),
        this.reach.wroteTo(tenantId, part),
      ]);
      const names = await this.reach.namesOf([...wrote]);
      for (const id of part) {
        const contact = {
          _id: networkContactId(id),
          name: names.get(id) ?? NETWORK_MEMBER,
          timezone: null,
        };
        const g = gate.get(id)!;
        const ask = !!b.askFirst && (g.askable || g.waiting);
        const skip: SkipReason | null = !templateId
          ? 'no_address'
          : g.why && !ask
            ? g.why
            : s.capPerContact && (recent.get(contact._id) ?? 0) >= s.capPerContact
              ? 'frequency_cap'
              : null;
        out.push({
          contact,
          channel: skip ? null : 'sampconnect',
          to: skip ? null : id,
          skip,
          ...(ask && !skip ? { ask } : {}),
        });
      }
    }
    return out;
  }

  /** Problems that stop a broadcast from going out, in words. */
  async blockers(
    tenantId: string,
    b: Pick<BroadcastDoc, 'audienceIds' | 'content' | 'schedule' | 'batch' | 'reminders'>,
  ): Promise<string[]> {
    const out: string[] = [];
    if (!b.audienceIds.length) out.push('Pick at least one audience');
    if (!b.content.length) out.push('Pick at least one channel and its template');
    const channels = await this.channels(tenantId);
    for (const c of b.content) {
      const st = channels.find((x) => x.channel === c.channel)!;
      if (st.problem) out.push(`${CHANNEL_GUIDES[c.channel].label}: ${st.problem}`);
      const tpl = await this.t(tenantId).marketing_templates.findOne({ _id: c.templateId });
      if (!tpl || tpl.channel !== c.channel)
        out.push(
          `${CHANNEL_GUIDES[c.channel].label}: pick a ${CHANNEL_GUIDES[c.channel].label} template`,
        );
      else if (tpl.channel === 'whatsapp' && tpl.whatsapp?.status !== 'approved')
        out.push(`WhatsApp: “${tpl.name}” is not approved by Meta yet`);
    }
    if (
      (b.schedule.kind === 'at' || b.schedule.kind === 'repeat') &&
      b.schedule.at &&
      new Date(b.schedule.at).getTime() < Date.now() - 60_000
    )
      out.push('The send time has passed');
    if (b.reminders?.length && b.schedule.kind === 'repeat')
      out.push('Reminders go with a single sending: a repeating broadcast comes back by itself');
    if (b.batch && b.schedule.kind === 'local')
      out.push('Batches can’t be combined with sending at everyone’s local time');
    const onNetwork = await this.t(tenantId).marketing_audiences.countDocuments({
      _id: { $in: b.audienceIds },
      kind: 'network',
    });
    if (onNetwork && b.content.length && !b.content.some((c) => c.channel === 'sampconnect'))
      out.push('One of the audiences is people on SampConnect: add the SampConnect channel');
    for (const [i, r] of (b.reminders ?? []).entries())
      for (const c of r.content) {
        const tpl = await this.t(tenantId).marketing_templates.findOne({ _id: c.templateId });
        if (!tpl || tpl.channel !== c.channel)
          out.push(`Reminder ${i + 1}: pick a ${CHANNEL_GUIDES[c.channel].label} template`);
        else if (tpl.channel === 'whatsapp' && tpl.whatsapp?.status !== 'approved')
          out.push(`Reminder ${i + 1}: “${tpl.name}” is not approved by Meta yet`);
      }
    return out;
  }

  async estimate(ctx: TenantContext, id: string): Promise<BroadcastEstimate> {
    const b = await this.broadcastDoc(ctx.tenantId, id);
    const plan = await this.plan(ctx.tenantId, b);
    const perChannel: BroadcastEstimate['perChannel'] = {};
    const skipped: BroadcastEstimate['skipped'] = {};
    for (const p of plan) {
      if (p.channel) perChannel[p.channel] = (perChannel[p.channel] ?? 0) + 1;
      else if (p.skip) skipped[p.skip] = (skipped[p.skip] ?? 0) + 1;
    }
    const blockers = await this.blockers(ctx.tenantId, b);
    if (plan.length && !Object.keys(perChannel).length)
      blockers.push('No one in these audiences can get it yet (see why below)');
    return {
      audience: plan.length,
      perChannel,
      skipped,
      ask: plan.filter((p) => p.ask).length,
      blockers,
    };
  }

  /** First moment of the next run. */
  firstRunAt(b: Pick<BroadcastDoc, 'schedule'>): Date {
    const s = b.schedule;
    if (s.kind === 'at' || s.kind === 'repeat') return new Date(s.at!);
    // Local time: start when the earliest time zone (UTC+14) reaches the time.
    if (s.kind === 'local') return localMoment(s.localDate!, s.localTime!, 'Pacific/Kiritimati');
    return new Date();
  }

  /** Ready to go: needs approval, or goes on the schedule. */
  async submit(ctx: TenantContext, id: string) {
    const b = await this.broadcastDoc(ctx.tenantId, id);
    this.assertEditable(ctx, b);
    if (b.status !== 'draft')
      throw new AppError('CONFLICT', 'This broadcast was already sent for approval or scheduled.');
    const blockers = await this.blockers(ctx.tenantId, b);
    if (blockers.length) throw new AppError('VALIDATION_FAILED', blockers[0]!, { blockers });
    const s = await this.settings(ctx.tenantId);
    const now = new Date();
    if (s.requireApproval && !this.isManager(ctx)) {
      await this.t(ctx.tenantId).broadcasts.updateOne(
        { _id: id },
        { $set: { status: 'pending_approval', rejectedNote: null, updatedAt: now } },
      );
      await this.log(ctx, 'broadcasts.submitted', { type: 'broadcast', id });
      await this.tellOf(ctx, b, await this.access.managers(ctx.tenantId, 'broadcasts'), `sent “${b.name}” for your approval`); // prettier-ignore
    } else {
      await this.schedule(ctx.tenantId, b, ctx.userId);
      await this.log(
        ctx,
        'broadcasts.scheduled',
        { type: 'broadcast', id },
        { schedule: b.schedule.kind },
      );
    }
    await this.changed(ctx.tenantId, { area: 'broadcasts', id });
    return this.broadcast(ctx, id);
  }

  private async schedule(tenantId: string, b: BroadcastDoc, approver: string) {
    const now = new Date();
    await this.t(tenantId).broadcasts.updateOne(
      { _id: b._id },
      {
        $set: {
          status: 'scheduled',
          nextRunAt: this.firstRunAt(b),
          approvedBy: approver,
          approvedAt: now,
          rejectedNote: null,
          updatedAt: now,
        },
      },
    );
  }

  /** Approvals are not found by luck: whoever is waited for hears of it. */
  private async tellOf(ctx: TenantContext, b: BroadcastDoc, to: string[], does: string) {
    const u = await this.t(ctx.tenantId).users.findOne(
      { _id: ctx.userId },
      { projection: { displayName: 1 } },
    );
    const name = u?.displayName ?? 'Somebody';
    const userIds = to.filter((x) => x !== ctx.userId);
    if (userIds.length)
      await this.notifications.notifyBusiness(ctx.tenantId, {
        userIds,
        actorId: ctx.userId,
        client: { name, does },
        target: `broadcasts:${b._id}`,
        title: `${name} ${does}`,
        preview: b.name,
      });
  }

  async review(ctx: TenantContext, id: string, body: unknown) {
    if (!this.isManager(ctx))
      throw new AppError(
        'FORBIDDEN',
        'Only the owner or a Business manager can approve broadcasts.',
      );
    const r = parse(ReviewSchema, body);
    const b = await this.broadcastDoc(ctx.tenantId, id);
    if (b.status !== 'pending_approval')
      throw new AppError('CONFLICT', 'This broadcast is not waiting for approval.');
    if (r.approve) {
      const blockers = await this.blockers(ctx.tenantId, b);
      if (blockers.length) throw new AppError('VALIDATION_FAILED', blockers[0]!, { blockers });
      await this.schedule(ctx.tenantId, b, ctx.userId);
    } else {
      if (!r.note) throw new AppError('VALIDATION_FAILED', 'Say what to change');
      await this.t(ctx.tenantId).broadcasts.updateOne(
        { _id: id },
        { $set: { status: 'draft', rejectedNote: r.note, updatedAt: new Date() } },
      );
    }
    await this.tellOf(ctx, b, [b.createdBy], r.approve ? `approved “${b.name}”` : `sent “${b.name}” back: ${r.note}`); // prettier-ignore
    await this.log(
      ctx,
      r.approve ? 'broadcasts.approved' : 'broadcasts.sent_back',
      { type: 'broadcast', id },
      r.note ? { note: r.note } : {},
    );
    await this.changed(ctx.tenantId, { area: 'broadcasts', id });
    return this.broadcast(ctx, id);
  }

  async control(ctx: TenantContext, id: string, action: 'pause' | 'resume' | 'cancel') {
    const b = await this.broadcastDoc(ctx.tenantId, id);
    this.assertEditable(ctx, b);
    const t = this.t(ctx.tenantId);
    const now = new Date();
    if (action === 'pause') {
      if (!['scheduled', 'sending'].includes(b.status))
        throw new AppError('CONFLICT', 'Only a scheduled or sending broadcast can be paused.');
      await t.broadcasts.updateOne(
        { _id: id },
        { $set: { status: 'paused', pausedAt: now, updatedAt: now } },
      );
      await t.marketing_sends.updateMany(
        { broadcastId: id, status: 'queued' },
        { $set: { status: 'paused', updatedAt: now } },
      );
    } else if (action === 'resume') {
      if (b.status !== 'paused') throw new AppError('CONFLICT', 'This broadcast is not paused.');
      // A run that had started goes on; one that had not started waits for its time.
      await t.broadcasts.updateOne(
        { _id: id },
        {
          $set: {
            status: b.materialized && b.run > 0 && !b.completedAt ? 'sending' : 'scheduled',
            pausedAt: null,
            updatedAt: now,
          },
        },
      );
      // Batches keep their distance: what was planned moves on by as long as the pause took. Local
      // times stay what they are.
      const waited =
        b.batch && b.pausedAt && b.schedule.kind !== 'local'
          ? now.getTime() - b.pausedAt.getTime()
          : 0;
      await t.marketing_sends.updateMany({ broadcastId: id, status: 'paused' }, [
        { $set: { status: 'queued', updatedAt: now, dueAt: { $add: ['$dueAt', waited] } } },
      ] as never);
    } else {
      if (!['pending_approval', 'scheduled', 'sending', 'paused'].includes(b.status))
        throw new AppError('CONFLICT', 'This broadcast has already finished.');
      await t.broadcasts.updateOne(
        { _id: id },
        { $set: { status: 'cancelled', nextRunAt: null, completedAt: now, updatedAt: now } },
      );
      await t.marketing_sends.updateMany(
        { broadcastId: id, status: { $in: ['queued', 'paused', 'asked'] } },
        { $set: { status: 'cancelled', updatedAt: now } },
      );
    }
    await this.log(
      ctx,
      { pause: 'broadcasts.paused', resume: 'broadcasts.resumed', cancel: 'broadcasts.cancelled' }[
        action
      ],
      { type: 'broadcast', id },
    );
    await this.changed(ctx.tenantId, { area: 'broadcasts', id });
    return this.broadcast(ctx, id);
  }

  async recipients(
    ctx: TenantContext,
    id: string,
    q: Record<string, string>,
  ): Promise<{ items: BroadcastRecipient[]; total: number }> {
    await this.broadcastDoc(ctx.tenantId, id);
    const f: Filter<MarketingSendDoc> = { broadcastId: id };
    if (q.status === 'failed') f.status = 'failed';
    else if (q.status === 'skipped') f.status = 'skipped';
    else if (q.status === 'clicked') f.clickedAt = { $ne: null };
    else if (q.status === 'replied') f.repliedAt = { $ne: null };
    else if (q.status === 'delivered') f.status = { $in: ['delivered', 'read'] };
    else if (q.status === 'sent') f.status = { $in: ['sent', 'delivered', 'read'] };
    else if (q.status === 'waiting') f.status = { $in: ['queued', 'sending', 'paused'] };
    else if (q.status === 'asked') f.status = 'asked';
    else if (q.status === 'done') f.doneAt = { $ne: null };
    // One line per person; reminders have their own list.
    f.reminder = q.status === 'reminders' ? { $gt: 0 } : { $not: { $gt: 0 } };
    const page = Math.max(0, Number(q.page ?? 0) || 0);
    const t = this.t(ctx.tenantId);
    const [rows, total] = await Promise.all([
      t.marketing_sends
        .find(f, { sort: { run: -1, contactName: 1 }, skip: page * 100, limit: 100 })
        .toArray(),
      t.marketing_sends.countDocuments(f),
    ]);
    return {
      total,
      items: rows.map((r) => ({
        id: r._id,
        contactId: r.contactId,
        contactName: r.contactName,
        channel: r.channel,
        to: r.channel === 'sampconnect' ? '' : maskAddress(r.to),
        status: r.status,
        skipReason: r.skipReason,
        error: r.error,
        attempts: r.attempts,
        sentAt: iso(r.sentAt),
        deliveredAt: iso(r.deliveredAt),
        readAt: iso(r.readAt),
        clickedAt: iso(r.clickedAt),
        repliedAt: iso(r.repliedAt),
        doneAt: iso(r.doneAt),
        answer: r.answer ?? null,
        reminder: r.reminder ?? 0,
      })),
    };
  }

  // ─── overview ───────────────────────────────────────────────────────────

  async overview(ctx: TenantContext): Promise<MarketingOverview> {
    const t = this.t(ctx.tenantId);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [channels, contacts, suppressed, recentDocs, waiting, agg, ...opted] = await Promise.all([
      this.channels(ctx.tenantId),
      t.crm_contacts.countDocuments({ kind: 'person' }),
      t.marketing_suppressions.countDocuments({}),
      t.broadcasts.find({}, { sort: { updatedAt: -1 }, limit: 5 }).toArray(),
      this.isManager(ctx)
        ? t.broadcasts.countDocuments({ status: 'pending_approval' })
        : Promise.resolve(0),
      t.marketing_sends
        .aggregate<{
          _id: null;
          sent: number;
          delivered: number;
          read: number;
          clicked: number;
          replied: number;
          unsubscribed: number;
          failed: number;
        }>([
          { $match: { createdAt: { $gte: since } } },
          {
            $group: {
              _id: null,
              sent: {
                $sum: { $cond: [{ $in: ['$status', ['sent', 'delivered', 'read']] }, 1, 0] },
              },
              delivered: { $sum: { $cond: [{ $in: ['$status', ['delivered', 'read']] }, 1, 0] } },
              read: { $sum: { $cond: [{ $eq: ['$status', 'read'] }, 1, 0] } },
              clicked: { $sum: { $cond: [{ $ne: ['$clickedAt', null] }, 1, 0] } },
              replied: { $sum: { $cond: [{ $ne: ['$repliedAt', null] }, 1, 0] } },
              unsubscribed: { $sum: { $cond: [{ $ne: ['$unsubscribedAt', null] }, 1, 0] } },
              failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
            },
          },
        ])
        .toArray(),
      ...BROADCAST_CHANNELS.map((ch) =>
        ch === 'sampconnect'
          ? this.reach.optedIn(ctx.tenantId)
          : t.crm_contacts.countDocuments({ [`consent.${ch}`]: 'opted_in' }),
      ),
    ]);
    const a = agg[0];
    const optedIn = Object.fromEntries(
      BROADCAST_CHANNELS.map((ch, i) => [ch, opted[i] as number]),
    ) as Record<BroadcastChannel, number>;
    const names = await this.names(
      ctx.tenantId,
      recentDocs.flatMap((r) => [r.createdBy, r.approvedBy]),
    );
    return {
      channels,
      contacts,
      optedIn,
      suppressed,
      last30: {
        broadcasts: await t.broadcasts.countDocuments({ startedAt: { $gte: since } }),
        sent: a?.sent ?? 0,
        delivered: a?.delivered ?? 0,
        read: a?.read ?? 0,
        clicked: a?.clicked ?? 0,
        replied: a?.replied ?? 0,
        unsubscribed: a?.unsubscribed ?? 0,
        failed: a?.failed ?? 0,
      },
      recent: await Promise.all(recentDocs.map((r) => this.broadcastView(ctx, r, names))),
      waitingForYou: waiting,
    };
  }
}
