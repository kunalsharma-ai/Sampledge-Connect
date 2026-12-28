import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Db } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  CompanyDoubleDecisionSchema,
  SAMPFORCE_PROVIDER_ID,
  type CompanyDoubleOrg,
  type CompanyDoubleView,
  type PartnerProduct,
  type SampledgeModule,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { SessionService } from '../auth/session.service.js';
import { BillingService } from '../billing/billing.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { providerId } from '../integrations/module-settings.service.js';
import { AppLinksService } from '../conversations/app-links.service.js';
import { MONGO_DB } from '../database/database.module.js';
import type { TenantDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { SafetyGate } from '../safety/gate.js';
import { WorkspaceLimitsService } from '../workspace-admins/workspace-limits.service.js';
import { possibleCompanies } from './company-match.js';
import { moveOrganization, twinAccounts } from './org-merge.js';
import { partnerLinks } from './partner-links.js';

const LOCK_MS = 30 * 60_000;
const TELL_CHATS = 500;

interface DoubleDoc {
  /** `<into>:<from>` */
  _id: string;
  into: string;
  from: string;
  status: 'separate' | 'moving' | 'done';
  /** Old account → the one the person keeps, as found when the move began. */
  twins?: [string, string][];
  updatedAt: Date;
}

/**
 * One company that is in SampConnect twice (docs/company-chat.md → Here twice). The Console shows the pair and a Console
 * Admin puts them together once: people keep one account, and every chat of both stays.
 */
@Injectable()
export class CompanyDoublesService {
  private readonly log = new Logger(CompanyDoublesService.name);

  constructor(
    @Inject(MONGO_DB) private readonly raw: Db,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly db: TenantDb,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    private readonly realtime: RealtimePublisher,
    private readonly settings: IntegrationSettingsService,
    private readonly limits: WorkspaceLimitsService,
    private readonly billing: BillingService,
    private readonly appLinks: AppLinksService,
    private readonly conversations: ConversationsService,
    private readonly gate: SafetyGate,
  ) {}

  private get docs() {
    return this.raw.collection<DoubleDoc>('company_doubles');
  }

  async list(ctx: TenantContext): Promise<CompanyDoubleView[]> {
    await this.operators.assert(ctx, 'integrations.manage');
    const known = new Map((await this.docs.find().toArray()).map((d) => [d._id, d]));
    const out: CompanyDoubleView[] = [];
    const seen = new Set<string>();
    for (const d of known.values())
      if (d.status === 'moving') {
        seen.add(d._id);
        out.push(await this.view(d.into, d.from, true));
      }
    const linked = await this.raw
      .collection<{ tenantId: string }>('partner_orgs')
      .distinct('tenantId');
    for (const id of linked) {
      const t = await this.open(id);
      if (!t) continue;
      const owner = await this.ownerEmail(id);
      const products = await this.products(id);
      if (!owner || !products.length) continue;
      for (const other of await possibleCompanies(this.raw, products[0]!, {
        name: t.name,
        ownerEmail: owner,
      })) {
        if (other === id) continue;
        const o = await this.open(other);
        if (!o) continue;
        const [into, from] = await this.order(t, o);
        const key = `${into._id}:${from._id}`;
        if (seen.has(key) || known.has(key)) continue;
        if (!(await this.apart(into._id, from._id)) || (await this.toldApart(id, other))) continue;
        seen.add(key);
        out.push(await this.view(into._id, from._id, false));
      }
    }
    return out.slice(0, 100);
  }

  /** `together`: moves everything into the older organization. `separate`: they are two companies; not asked again. */
  async decide(ctx: TenantContext, body: unknown, ip: string | null): Promise<CompanyDoubleView[]> {
    await this.operators.assert(ctx, 'integrations.manage');
    const req = parse(CompanyDoubleDecisionSchema, body);
    const pair = (await this.list(ctx)).find(
      (d) => d.into.tenantId === req.intoTenantId && d.from.tenantId === req.fromTenantId,
    );
    if (!pair) throw notFound('Company');
    const _id = `${pair.into.tenantId}:${pair.from.tenantId}`;
    const target = { type: 'tenant' as const, id: pair.into.tenantId, label: pair.into.name };
    const metadata = { name: pair.from.name, fromTenantId: pair.from.tenantId };
    if (req.decision === 'separate') {
      if (pair.unfinished) throw new AppError('CONFLICT', 'The move has already begun. Finish it.');
      await this.docs.updateOne(
        { _id },
        {
          $set: {
            into: pair.into.tenantId,
            from: pair.from.tenantId,
            status: 'separate',
            updatedAt: new Date(),
          },
        },
        { upsert: true },
      );
      const action = 'platform.company_kept_separate';
      await this.platformAudit.record({ ctx, action, target, metadata, ip });
      return this.list(ctx);
    }
    if (pair.blocked) throw new AppError('CONFLICT', pair.blocked);
    const lock = 'lock:company-doubles';
    if ((await this.redis.set(lock, _id, 'PX', LOCK_MS, 'NX')) !== 'OK')
      throw new AppError('CONFLICT', 'Two organizations are being put together right now. Wait.');
    try {
      const joined = await this.move(ctx, pair);
      await this.platformAudit.record({
        ctx,
        action: 'platform.company_joined',
        target,
        metadata: { ...metadata, joined },
        ip,
      });
    } finally {
      await this.redis.del(lock).catch(() => undefined);
    }
    return this.list(ctx);
  }

  /**
   * Kunal, 2026-12-28 (docs/company-chat.md → Here twice): an app made a second organization for a company before
   * apps joined the one already here. When the app has now proved its owner's email, and that same person runs the
   * other organization here (the rule that joins a new client by itself), the two are put together with no Console
   * step. Anything that would stop a Console Admin (a call, a legal hold, too few places, "a different company") stops
   * this too, and it is tried again the next time the app speaks about that client. Returns whether it was done.
   */
  async putTogetherByItself(into: string, from: string): Promise<boolean> {
    if (into === from) return false;
    if (!(await this.open(into)) || !(await this.open(from))) return false;
    if (!(await this.apart(into, from)) || (await this.toldApart(into, from))) return false;
    const known = await this.docs.findOne({ _id: `${into}:${from}` });
    if (known?.status === 'separate' || known?.status === 'done') return false;
    const pair = await this.view(into, from, known?.status === 'moving');
    if (pair.blocked) {
      this.log.log(`${from} and ${into} wait to be put together: ${pair.blocked}`);
      return false;
    }
    const owner = await this.db.for(into).memberships.findOne({ role: 'owner' });
    if (!owner) return false;
    const lock = 'lock:company-doubles';
    if ((await this.redis.set(lock, pair.into.tenantId, 'PX', LOCK_MS, 'NX')) !== 'OK')
      return false;
    try {
      const ctx = { tenantId: into, userId: owner.userId } as TenantContext;
      const joined = await this.move(ctx, pair);
      await this.platformAudit.record({
        ctx: null,
        action: 'platform.company_joined',
        target: { type: 'tenant', id: into, label: pair.into.name },
        metadata: { name: pair.from.name, fromTenantId: from, joined, by: 'same proved owner' },
        ip: null,
      });
      return true;
    } finally {
      await this.redis.del(lock).catch(() => undefined);
    }
  }

  private async move(ctx: TenantContext, pair: CompanyDoubleView): Promise<number> {
    const into = pair.into.tenantId;
    const from = pair.from.tenantId;
    const _id = `${into}:${from}`;
    const now = new Date();
    const known = await this.docs.findOne({ _id });
    const twins = known?.twins ? new Map(known.twins) : await twinAccounts(this.raw, from, into);
    await this.docs.updateOne(
      { _id },
      { $set: { into, from, status: 'moving', twins: [...twins], updatedAt: now } },
      { upsert: true },
    );
    // Closed first, so nothing new is written there while its rows leave. The app tries again by itself.
    const old = (await this.db.tenants.findOne({ _id: from }))!;
    if (!old.mergedInto)
      await this.db.tenants.updateOne(
        { _id: from },
        {
          $set: {
            status: 'suspended',
            mergedInto: into,
            archive: {
              at: now,
              by: ctx.userId,
              byName: 'SampConnect',
              reason: `Now one organization with ${pair.into.name}`,
              previousStatus: old.status,
            },
          },
        },
      );
    await this.sessions.revokeAllForTenant(from, 'organization_moved');
    await this.sessions.invalidateTenant(from);
    this.realtime.disconnectTenant(from);

    const products = await this.products(from);
    const links = await partnerLinks(this.raw, from);
    const moved = await moveOrganization(
      this.raw,
      { from: { id: from, name: old.name }, into: { id: into }, app: products[0] ?? 'sampforce' },
      twins,
    );
    // A suspension that came along counts at once.
    for (const a of await this.raw
      .collection<{ userId: string }>('safety_accounts')
      .find({ tenantId: into }, { projection: { userId: 1 } })
      .toArray())
      await this.gate.invalidate(into, a.userId);
    await this.moveSettings(from, into, products);
    await this.raw
      .collection<{ tenantId: string; status?: string }>('partner_orgs')
      .updateMany({ tenantId: into, status: { $exists: false } }, { $set: { status: 'active' } });
    for (const l of links)
      await this.raw.collection<{ _id: string }>('partner_orgs').updateOne(
        { _id: l._id },
        {
          $set: { tenantId: into, origin: 'adopted', status: l.status ?? 'active', updatedAt: now },
        },
      );
    const kept = (await this.db.tenants.findOne({ _id: into }))!;
    const granted = old.limits?.grantedIntegrations ?? [];
    await this.db.tenants.updateOne({ _id: into }, {
      $set: {
        updatedAt: new Date(),
        ...(kept.partner || !old.partner ? {} : { partner: old.partner }),
        ...(old.partnerPlans
          ? { partnerPlans: { ...old.partnerPlans, ...kept.partnerPlans } }
          : {}),
      },
      ...(granted.length
        ? { $addToSet: { 'limits.grantedIntegrations': { $each: granted } } }
        : {}),
    } as never);
    await this.docs.updateOne({ _id }, { $set: { status: 'done', updatedAt: new Date() } });

    this.appLinks.forget(into);
    this.appLinks.forget(from);
    const people = await this.db
      .for(into)
      .users.find({}, { projection: { _id: 1 } })
      .toArray();
    for (const u of people) await this.sessions.invalidateMember(into, u._id);
    await this.sessions.invalidateTenant(into);
    void this.billing.syncSeats(into);
    for (const tenantId of [into, from])
      await this.audit.record({
        tenantId,
        actorId: null,
        action: 'tenant.partner_linked',
        target: { type: 'tenant', id: into },
        metadata: { by: 'SampConnect', name: old.name, joined: moved.joined },
      });
    this.realtime.toTenant(into, 'samp-apps:changed');
    for (const userId of new Set(twins.values()))
      this.realtime.toTenant(into, 'directory:updated', { userId });
    await this.tellPeople(ctx, into, [...twins.values()]);
    this.log.log(`${from} is now part of ${into}: ${JSON.stringify(moved)}`);
    return moved.joined;
  }

  /** People who have SampConnect open see the chats that arrived at once; everyone else with their next sync. */
  private async tellPeople(ctx: TenantContext, tenantId: string, userIds: string[]) {
    const t = this.db.for(tenantId);
    const ids = await t.conversation_members.distinct('conversationId', {
      userId: { $in: userIds },
    });
    const chats = await t.conversations
      .find({ _id: { $in: ids as string[] }, deletedAt: null }, { limit: TELL_CHATS })
      .sort({ lastMessageAt: -1 })
      .toArray();
    for (const c of chats) {
      const members = (await t.conversation_members.find({ conversationId: c._id }).toArray()).map(
        (m) => m.userId,
      );
      const { viaApp: _via, ...rest } = ctx;
      await this.conversations.announce(
        { ...rest, tenantId, userId: members[0] ?? ctx.userId, workspaceId: c.workspaceId },
        c,
        members,
      );
    }
  }

  /** The apps' own connection settings; one the staying organization already has is kept. */
  private async moveSettings(from: string, into: string, products: PartnerProduct[]) {
    const col = this.raw.collection<{ _id: unknown; tenantId: string; providerId: string }>(
      'integration_settings',
    );
    const ids = [
      ...products.map((p) => providerId(p as SampledgeModule)),
      ...(products.includes('sampforce') ? [SAMPFORCE_PROVIDER_ID] : []),
    ];
    for (const s of await col.find({ tenantId: from, providerId: { $in: ids } }).toArray()) {
      if (await col.findOne({ tenantId: into, providerId: s.providerId })) continue;
      await col.updateOne({ _id: s._id }, { $set: { tenantId: into } });
      await this.settings.forget(from, s.providerId);
      await this.settings.forget(into, s.providerId);
    }
  }

  private open(id: string): Promise<TenantDoc | null> {
    return this.db.tenants.findOne({
      _id: id,
      archive: null,
      termination: null,
      kind: { $nin: ['network', 'console'] },
    } as never);
  }

  /** The one people signed up in themselves stays; of two that apps made, the older one. */
  private async order(a: TenantDoc, b: TenantDoc): Promise<[TenantDoc, TenantDoc]> {
    const [la, lb] = await Promise.all([
      partnerLinks(this.raw, a._id),
      partnerLinks(this.raw, b._id),
    ]);
    if (!la.length !== !lb.length) return la.length ? [b, a] : [a, b];
    return a.createdAt <= b.createdAt ? [a, b] : [b, a];
  }

  private async products(id: string): Promise<PartnerProduct[]> {
    return [...new Set((await partnerLinks(this.raw, id)).map((l) => l.product))];
  }

  /** Two organizations with the same app are two clients of that app: never one company to us. */
  private async apart(a: string, b: string): Promise<boolean> {
    const theirs = await this.products(b);
    return !(await this.products(a)).some((p) => theirs.includes(p));
  }

  /** A Console Admin already said so when the app made the second one ("A different company"). */
  private async toldApart(a: string, b: string): Promise<boolean> {
    const links = await this.raw
      .collection<{ tenantId: string; partnerId: string; externalOrgId: string }>('partner_orgs')
      .find({ tenantId: { $in: [a, b] } })
      .toArray();
    for (const l of links)
      if (
        await this.raw
          .collection<{ partnerId: string; externalOrgId: string }>('partner_org_requests')
          .findOne({
            partnerId: l.partnerId,
            externalOrgId: l.externalOrgId,
            status: 'separate',
            candidates: l.tenantId === a ? b : a,
          } as never)
      )
        return true;
    return false;
  }

  private async ownerEmail(id: string): Promise<string | null> {
    const t = this.db.for(id);
    const owner = await t.memberships.findOne({ role: 'owner' });
    return owner ? ((await t.users.findOne({ _id: owner.userId }))?.email ?? null) : null;
  }

  private async org(id: string): Promise<CompanyDoubleOrg> {
    const t = await this.db.tenants.findOne({ _id: id });
    return {
      tenantId: id,
      name: t?.name ?? '',
      slug: t?.slug ?? '',
      ownerEmail: await this.ownerEmail(id),
      people: await this.db.for(id).users.countDocuments({ status: 'active' }),
      products: await this.products(id),
    };
  }

  private async view(into: string, from: string, unfinished: boolean): Promise<CompanyDoubleView> {
    const [a, b, twins] = await Promise.all([
      this.org(into),
      this.org(from),
      twinAccounts(this.raw, from, into),
    ]);
    return {
      into: a,
      from: b,
      samePeople: twins.size,
      blocked: unfinished ? null : await this.whyNot(into, from, twins),
      unfinished,
    };
  }

  private async whyNot(into: string, from: string, twins: ReadonlyMap<string, string>) {
    const held = await this.raw
      .collection('legal_holds')
      .countDocuments({ tenantId: { $in: [into, from] }, status: 'active' }, { limit: 1 });
    if (held) return 'One of the two is under a legal hold. Release the hold first.';
    if (await this.db.for(from).calls.findOne({ status: 'live' }))
      return 'Someone there is in a call. Try again when it has ended.';
    const seats = await this.limits.capacity(into);
    const more = await this.db
      .for(from)
      .users.countDocuments({ status: 'active', _id: { $nin: [...twins.keys()] } });
    if (seats.available !== null && more > seats.available)
      return `The organization that stays has ${seats.available} free user places and needs ${more}. Give it more places first.`;
    return null;
  }
}
