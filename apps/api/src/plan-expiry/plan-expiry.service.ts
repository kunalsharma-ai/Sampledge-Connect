import { Inject, Injectable, Logger } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  PLAN_EXPIRY_STAGES,
  PLAN_LOCKED,
  PartnerPlanSchema,
  PlanExpiryExtendSchema,
  PlanExpiryMessageSchema,
  PlanExpiryOverrideRequestSchema,
  PlanExpiryRenewSchema,
  PlanExpiryRulesSchema,
  PlanExpiryUnlockSchema,
  allowedWhilePlanEnded,
  effectivePlanExpiryRules,
  messageSendTarget,
  orgRoleOf,
  parsePlanExpiryRules,
  partnerAppName,
  planExpiryOf,
  tenantCan,
  type MyPlanExpiry,
  type PartnerProduct,
  type PlanExpiryConsoleView,
  type PlanExpiryEventKind,
  type PlanExpiryOrgRow,
  type PlanExpiryRules,
  type PlanExpiryStage,
  type PlanExpiryState,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { longestPlan, partnerLinks } from '../partner/partner-links.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import type { PlanExpiryEventDoc, TenantDoc } from '../database/documents.js';
import { AuditService } from '../audit/audit.service.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { MailerService } from '../mail/mailer.service.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { planExpiryMail, type PlanMailKind } from './plan-expiry.mail.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const DAY = 86_400_000;
/** Every request reads this: the dates are read again at most this often per organization and server. */
const FRESH_MS = 5_000;

interface Known {
  at: number;
  tenant: Pick<
    TenantDoc,
    '_id' | 'name' | 'kind' | 'partner' | 'partnerPlan' | 'planExpiry' | 'archive' | 'termination'
  >;
  planName: string | null;
  input: Parameters<typeof planExpiryOf>[0];
}

const when = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const dateText = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : '';

/**
 * Plan expiry (docs/plan-expiry.md): works out each organization's stage from its dates on every request, refuses
 * what a locked organization may not do, and lets the Console Admin set the rules and act on organizations. The
 * sweep (PlanExpiryWorker) records each stage once and sends the notices.
 */
@Injectable()
export class PlanExpiryService {
  private readonly log = new Logger('PlanExpiry');
  private readonly known = new Map<string, Known>();
  private rulesCache: { at: number; rules: PlanExpiryRules } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly platformAudit: PlatformAudit,
    private readonly admins: PlatformAdmins,
    private readonly notifications: NotificationsService,
    private readonly mailer: MailerService,
    private readonly accountMail: AccountMailService,
    private readonly realtime: RealtimePublisher,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private get events() {
    return this.db.raw.collection<PlanExpiryEventDoc>('plan_expiry_events');
  }

  // ─── Reading the dates ─────────────────────────────────────────────────────

  async rules(): Promise<PlanExpiryRules> {
    if (this.rulesCache && Date.now() - this.rulesCache.at < FRESH_MS) return this.rulesCache.rules;
    const doc = await this.db.platformSettings.findOne({ _id: 'plan-expiry' });
    const rules = parsePlanExpiryRules(doc?.planExpiry);
    this.rulesCache = { at: Date.now(), rules };
    return rules;
  }

  /** Another part of SampConnect changed the dates (a plan assigned in Billing): read them again now. */
  forget(tenantId?: string) {
    if (tenantId) this.known.delete(tenantId);
    else this.known.clear();
    this.rulesCache = null;
  }

  private async read(tenantId: string): Promise<Known | null> {
    const hit = this.known.get(tenantId);
    if (hit && Date.now() - hit.at < FRESH_MS) return hit;
    const tenant = await this.db.tenants.findOne(
      { _id: tenantId },
      {
        projection: {
          name: 1,
          kind: 1,
          partner: 1,
          partnerPlan: 1,
          planExpiry: 1,
          archive: 1,
          termination: 1,
        },
      },
    );
    if (!tenant) return null;
    let input: Known['input'] = { source: null, endsAt: null };
    let planName: string | null = null;
    if (tenant.partnerPlan) {
      planName = tenant.partnerPlan.planName;
      input = {
        source: 'partner',
        endsAt: tenant.partnerPlan.endsAt,
        graceEndsAt: tenant.partnerPlan.graceEndsAt,
      };
    } else if (!tenant.kind || tenant.kind === 'organization') {
      const sub = await this.db.for(tenantId).billing_subscriptions.findOne({});
      if (sub?.planId) {
        planName =
          (await this.db.billingPlans.findOne({ _id: sub.planId }, { projection: { name: 1 } }))
            ?.name ?? null;
        // Only plans the Console Admin assigned by hand follow the dates; Stripe and trials have their own rules.
        if (sub.provider === 'manual' && sub.status !== 'trialing' && sub.currentPeriodEnd)
          input = { source: 'manual', endsAt: sub.currentPeriodEnd };
      }
    }
    input.extendedUntil = tenant.planExpiry?.extendedUntil ?? null;
    input.unlockedUntil = tenant.planExpiry?.unlockedUntil ?? null;
    const k: Known = { at: Date.now(), tenant, planName, input };
    this.known.set(tenantId, k);
    return k;
  }

  /** The organization's stage and access now. */
  async stateOf(tenantId: string, now = new Date()): Promise<PlanExpiryState | null> {
    const k = await this.read(tenantId);
    if (!k) return null;
    const rules = effectivePlanExpiryRules(await this.rules(), k.tenant.planExpiry?.override);
    return planExpiryOf(k.input, rules, now);
  }

  // ─── The lock ──────────────────────────────────────────────────────────────

  private refusal(state: PlanExpiryState) {
    return new AppError(
      'FORBIDDEN',
      state.access === 'locked'
        ? 'Your organization’s plan has ended, so SampConnect is locked. Renew to carry on; Chat with Support still works.'
        : 'Your organization’s plan has ended. You can still read everything, but calls and new messages are paused until it is renewed.',
      { reason: PLAN_LOCKED, access: state.access, endsAt: state.endsAt },
    );
  }

  /** From AuthGuard, after the session is known: refuses what a locked organization may not do. */
  async check(ctx: TenantContext, method: string, url: string): Promise<void> {
    if (method === 'OPTIONS') return;
    const state = await this.stateOf(ctx.tenantId);
    if (!state || state.access === 'full') return;
    if (allowedWhilePlanEnded(state.access, method, url)) return;
    const conv = messageSendTarget(method, url);
    if (conv && (await this.isSupportChat(ctx.tenantId, conv))) return;
    throw this.refusal(state);
  }

  /** For the live connection, which passes no guard: sending a message (support chats still work). */
  async assertCanSend(ctx: TenantContext, conversationId: unknown): Promise<void> {
    const state = await this.stateOf(ctx.tenantId);
    if (!state || state.access === 'full') return;
    if (
      typeof conversationId === 'string' &&
      (await this.isSupportChat(ctx.tenantId, conversationId))
    )
      return;
    throw this.refusal(state);
  }

  /**
   * Chat with Support keeps working while locked: a partner's support conversation, or any chat with a guest from
   * support in it (SampForce's Console Admins come in as guests, docs/sampforce-partner.md).
   */
  async isSupportChat(tenantId: string, conversationId: string): Promise<boolean> {
    if (
      await this.db.raw
        .collection('partner_conversations')
        .findOne({ tenantId, conversationId }, { projection: { _id: 1 } })
    )
      return true;
    const t = this.db.for(tenantId);
    const guests = await t.memberships
      .find({ role: 'guest' }, { projection: { userId: 1 } })
      .limit(200)
      .toArray();
    if (!guests.length) return false;
    return !!(await t.conversation_members.findOne(
      { conversationId, userId: { $in: guests.map((g) => g.userId) } },
      { projection: { _id: 1 } },
    ));
  }

  // ─── What the organization's people see ────────────────────────────────────

  async mine(ctx: TenantContext): Promise<MyPlanExpiry> {
    const k = await this.read(ctx.tenantId);
    if (!k) throw notFound('Organization');
    const rules = effectivePlanExpiryRules(await this.rules(), k.tenant.planExpiry?.override);
    const state = planExpiryOf(k.input, rules, new Date());
    const owner = await this.db.for(ctx.tenantId).memberships.findOne({ role: 'owner' });
    const ownerUser = owner
      ? await this.db
          .for(ctx.tenantId)
          .users.findOne({ _id: owner.userId }, { projection: { displayName: 1 } })
      : null;
    const msg =
      state.stage === 'reminder'
        ? rules.messages.reminder
        : state.stage === 'grace'
          ? rules.messages.expired
          : state.stage === 'locked'
            ? rules.messages.locked
            : '';
    const renewedAt = k.tenant.planExpiry?.renewedAt ?? null;
    return {
      ...state,
      planName: k.planName,
      canRenew: tenantCan(ctx, 'tenant.manage'),
      ownerName: ownerUser?.displayName ?? null,
      message: msg,
      // "Welcome back!" is offered for a week after a renewal.
      renewedAt:
        renewedAt && Date.now() - renewedAt.getTime() < 7 * DAY ? renewedAt.toISOString() : null,
      renewIn:
        k.input.source !== 'partner'
          ? 'sampconnect'
          : await this.renewIn(ctx.tenantId, k.tenant.partnerPlan?.product),
    };
  }

  // ─── The sweep ─────────────────────────────────────────────────────────────

  /** Organizations whose dates may matter: SampForce dates, or a plan assigned by hand with an end date. */
  private async candidates(): Promise<string[]> {
    const [partner, manual, touched] = await Promise.all([
      this.db.tenants
        .find({ 'partnerPlan.endsAt': { $type: 'date' } }, { projection: { _id: 1 } })
        .toArray(),
      this.db.raw
        .collection<{ tenantId: string }>('billing_subscriptions')
        .find(
          { provider: 'manual', currentPeriodEnd: { $type: 'date' } },
          { projection: { tenantId: 1 } },
        )
        .toArray(),
      // Locked or in grace last time: a renewal (or a removed end date) must still be noticed.
      this.db.tenants
        .find({ 'planExpiry.lastStage': { $in: ['grace', 'locked'] } }, { projection: { _id: 1 } })
        .toArray(),
    ]);
    return [
      ...new Set([
        ...partner.map((t) => t._id),
        ...manual.map((s) => s.tenantId),
        ...touched.map((t) => t._id),
      ]),
    ];
  }

  /** Records each stage once and sends its notices. Returns what was recorded. */
  async sweep(
    now = new Date(),
    only?: string,
  ): Promise<{ tenantId: string; kind: PlanExpiryEventKind }[]> {
    this.forget();
    const done: { tenantId: string; kind: PlanExpiryEventKind }[] = [];
    for (const tenantId of only ? [only] : await this.candidates()) {
      try {
        const k = await this.read(tenantId);
        if (!k || k.tenant.kind === 'network' || k.tenant.kind === 'console') continue;
        // Nobody can sign in to an archived or terminated client, so it gets no notices
        // (docs/console-control.md → Lifecycle).
        if (k.tenant.archive || k.tenant.termination) continue;
        const state = await this.stateOf(tenantId, now);
        if (!state) continue;
        const last = k.tenant.planExpiry?.lastStage ?? 'none';
        const end = state.endsAt;
        let kind: PlanExpiryEventKind | null = null;
        let key = '';
        if (state.stage === 'reminder' && state.reminderDay !== null) {
          kind = 'reminder';
          key = `reminder:${end}:${state.reminderDay}`;
        } else if (state.stage === 'grace') {
          kind = 'expired';
          key = `expired:${end}`;
        } else if (state.stage === 'locked') {
          kind = 'locked';
          key = `locked:${end}`;
        } else if (last === 'grace' || last === 'locked') {
          kind = 'renewed';
          key = `renewed:${end ?? 'none'}`;
        }
        if (state.stage !== last)
          await this.db.tenants.updateOne(
            { _id: tenantId },
            {
              $set: {
                'planExpiry.lastStage': state.stage,
                ...(kind === 'renewed' ? { 'planExpiry.renewedAt': now } : {}),
              },
            },
          );
        if (!kind) continue;
        if (!(await this.record(tenantId, key, kind, end, now))) continue;
        await this.announce(tenantId, k, state, kind);
        done.push({ tenantId, kind });
      } catch (e) {
        this.log.warn(`plan expiry sweep for ${tenantId}: ${(e as Error).message}`);
      }
    }
    if (done.length) this.realtime.toPlatform('platform:changed', { area: 'billing' });
    return done;
  }

  /** true the first time this key is seen for the organization. */
  private async record(
    tenantId: string,
    key: string,
    kind: PlanExpiryEventKind,
    endsAt: string | null,
    at: Date,
  ): Promise<boolean> {
    try {
      await this.events.insertOne({
        _id: newId(),
        tenantId,
        key,
        kind,
        endsAt: endsAt ? new Date(endsAt) : null,
        at,
      });
      return true;
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return false;
      throw e;
    }
  }

  private words(k: Known, state: PlanExpiryState, kind: PlanExpiryEventKind) {
    const plan = k.planName ?? 'Your plan';
    const end = dateText(state.endsAt);
    switch (kind) {
      case 'reminder':
        return {
          title: `${plan} ends in ${state.reminderDay} day${state.reminderDay === 1 ? '' : 's'}`,
          text: `${plan} for ${k.tenant.name} ends on ${end}. Renew before then so chats, calls and meetings carry on without a pause.`,
        };
      case 'expired':
        return {
          title: 'Your subscription has expired',
          text: `${plan} for ${k.tenant.name} ended on ${end}. Everything keeps working for ${state.graceDaysLeft} more day${state.graceDaysLeft === 1 ? '' : 's'} (grace period). Renew to avoid a pause.`,
        };
      case 'locked':
        return {
          title: 'SampConnect is paused for your organization',
          text:
            state.lockMode === 'read_only'
              ? `${plan} for ${k.tenant.name} has ended. History stays readable; calls and new messages are paused until it is renewed. Chat with Support still works. Nothing has been deleted.`
              : `${plan} for ${k.tenant.name} has ended, so SampConnect is locked until it is renewed. Chat with Support still works. Nothing has been deleted.`,
        };
      case 'renewed':
        return {
          title: 'Welcome back!',
          text: `${plan} for ${k.tenant.name} is renewed. Everything is unlocked again.`,
        };
    }
  }

  /** In-app notice to everyone, an email to the Super Admins, the audit. */
  private async announce(
    tenantId: string,
    k: Known,
    state: PlanExpiryState,
    kind: PlanExpiryEventKind,
  ) {
    const rules = effectivePlanExpiryRules(await this.rules(), k.tenant.planExpiry?.override);
    const { title, text } = this.words(k, state, kind);
    await this.tell(
      tenantId,
      kind,
      `${kind}:${state.endsAt ?? 'none'}:${state.reminderDay ?? ''}`,
      title,
      text,
      {
        email: rules.emails,
        extra:
          kind === 'reminder'
            ? rules.messages.reminder
            : kind === 'expired'
              ? rules.messages.expired
              : kind === 'locked'
                ? rules.messages.locked
                : '',
      },
    );
    const action =
      kind === 'reminder'
        ? 'plan.reminder_sent'
        : kind === 'expired'
          ? 'plan.expired'
          : kind === 'locked'
            ? 'plan.locked'
            : 'plan.renewed';
    await this.audit.record({
      tenantId,
      actorId: null,
      action,
      metadata: { endsAt: state.endsAt, reminderDay: state.reminderDay, access: state.access },
    });
    if (kind === 'locked')
      await this.platformAudit.record({
        ctx: null,
        action: 'platform.plan_locked',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: k.tenant.name },
        metadata: { endsAt: state.endsAt, lockMode: state.lockMode },
      });
  }

  /** Notifies everyone in the organization in the app, and emails its Super Admins. */
  private async tell(
    tenantId: string,
    kind: PlanMailKind,
    key: string,
    title: string,
    text: string,
    opts: { email: boolean; extra: string },
  ) {
    const t = this.db.for(tenantId);
    const members = await t.memberships
      .find(
        { role: { $in: ['owner', 'admin', 'member'] } },
        { projection: { userId: 1, role: 1, adminAccess: 1 } },
      )
      .toArray();
    const active = await t.users
      .find(
        { _id: { $in: members.map((m) => m.userId) }, status: 'active' },
        { projection: { _id: 1, email: 1, displayName: 1 } },
      )
      .toArray();
    const ids = active.map((u) => u._id);
    await this.notifications.notifyPlanExpiry(tenantId, ids, key, title, text);
    if (!opts.email || !(await this.mailer.enabled(tenantId).catch(() => false))) return;
    const admins = new Set(
      members.filter((m) => orgRoleOf(m) === 'super_admin').map((m) => m.userId),
    );
    const link = `${this.cfg.PUBLIC_WEB_URL ?? ''}/app`;
    const brand = await this.accountMail.brand(await this.db.tenants.findOne({ _id: tenantId }));
    for (const u of active) {
      if (!admins.has(u._id) || !u.email) continue;
      await this.mailer
        .send(
          tenantId,
          planExpiryMail({
            to: { name: u.displayName, email: u.email },
            brand,
            kind,
            title,
            text,
            extra: opts.extra,
            link,
          }),
          { category: 'plan', userId: u._id },
        )
        .catch((e) => this.log.warn(`plan expiry email to ${tenantId}: ${(e as Error).message}`));
    }
  }

  // ─── Console Admin ─────────────────────────────────────────────────────────

  async consoleView(ctx: TenantContext): Promise<PlanExpiryConsoleView> {
    await this.admins.assert(ctx, 'billing.manage');
    this.forget();
    const rules = await this.rules();
    const ids = await this.candidates();
    const orgs: PlanExpiryOrgRow[] = [];
    const counts = Object.fromEntries(PLAN_EXPIRY_STAGES.map((s) => [s, 0])) as Record<
      PlanExpiryStage,
      number
    >;
    for (const id of ids) {
      const k = await this.read(id);
      if (!k || k.tenant.kind === 'network' || k.tenant.kind === 'console') continue;
      const state = planExpiryOf(
        k.input,
        effectivePlanExpiryRules(rules, k.tenant.planExpiry?.override),
      );
      counts[state.stage]++;
      const owner = await this.db.for(id).memberships.findOne({ role: 'owner' });
      const ownerUser = owner
        ? await this.db.for(id).users.findOne({ _id: owner.userId }, { projection: { email: 1 } })
        : null;
      orgs.push({
        tenantId: id,
        name: k.tenant.name,
        planName: k.planName,
        state,
        override: k.tenant.planExpiry?.override ?? null,
        extendedUntil: when(k.tenant.planExpiry?.extendedUntil),
        partner: k.tenant.partner?.name ?? null,
        ownerEmail: ownerUser?.email ?? null,
      });
    }
    orgs.sort((a, b) => (a.state.endsAt ?? '9').localeCompare(b.state.endsAt ?? '9'));
    return { rules, orgs, counts };
  }

  async setRules(ctx: TenantContext, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'billing.manage');
    const rules = parse(PlanExpiryRulesSchema, body);
    await this.db.platformSettings.updateOne(
      { _id: 'plan-expiry' },
      { $set: { planExpiry: rules, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    this.forget();
    await this.platformAudit.record({
      ctx,
      action: 'platform.plan_expiry_rules_changed',
      target: { type: 'settings', id: 'plan-expiry', label: 'Plan expiry rules' },
      metadata: { rules },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'billing' });
    return this.consoleView(ctx);
  }

  private async org(tenantId: string) {
    const t = await this.db.tenants.findOne({ _id: tenantId });
    if (!t || t.kind === 'network' || t.kind === 'console') throw notFound('Organization');
    return t;
  }

  private async done(
    ctx: TenantContext,
    t: TenantDoc,
    action: string,
    orgAction: string,
    metadata: Record<string, unknown>,
    ip: string | null,
  ) {
    this.forget(t._id);
    await this.platformAudit.record({
      ctx,
      action,
      tenantId: t._id,
      target: { type: 'tenant', id: t._id, label: t.name },
      metadata,
      ip,
    });
    await this.audit.record({ tenantId: t._id, actorId: null, action: orgAction, metadata });
    this.realtime.toPlatform('platform:changed', { area: 'billing', tenantId: t._id });
    // Renewing, extending or unlocking takes effect at once: the sweep records "renewed" now.
    await this.sweep(new Date(), t._id);
    return this.consoleView(ctx);
  }

  async setOverride(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'billing.manage');
    const t = await this.org(tenantId);
    const { override } = parse(PlanExpiryOverrideRequestSchema, body);
    await this.db.tenants.updateOne(
      { _id: tenantId },
      { $set: { 'planExpiry.override': override } },
    );
    return this.done(
      ctx,
      t,
      'platform.plan_expiry_override_changed',
      'plan.rules_changed',
      { override },
      ip,
    );
  }

  async extend(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'billing.manage');
    const t = await this.org(tenantId);
    const { until } = parse(PlanExpiryExtendSchema, body);
    if (Date.parse(until) <= Date.now())
      throw new AppError('VALIDATION_FAILED', 'Pick a date in the future.');
    await this.db.tenants.updateOne(
      { _id: tenantId },
      { $set: { 'planExpiry.extendedUntil': new Date(until) } },
    );
    return this.done(ctx, t, 'platform.plan_extended', 'plan.extended', { until }, ip);
  }

  /** A new term for a plan assigned by hand. Organizations made by SampForce renew in SampForce. */
  async renew(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'billing.manage');
    const t = await this.org(tenantId);
    const { endsAt } = parse(PlanExpiryRenewSchema, body);
    if (Date.parse(endsAt) <= Date.now())
      throw new AppError('VALIDATION_FAILED', 'Pick an end date in the future.');
    const partner = partnerAppName(await this.renewIn(tenantId, t.partnerPlan?.product));
    if (t.partnerPlan)
      throw new AppError(
        'CONFLICT',
        `${t.name} follows its ${partner} plan. Renew it in ${partner}, or use Extend here for a few days.`,
      );
    const sub = await this.db.for(tenantId).billing_subscriptions.findOne({});
    if (!sub?.planId || sub.provider !== 'manual')
      throw new AppError(
        'CONFLICT',
        'This organization has no plan assigned by hand. Assign one in Plans & billing first.',
      );
    await this.db
      .for(tenantId)
      .billing_subscriptions.updateOne(
        {},
        { $set: { currentPeriodEnd: new Date(endsAt), status: 'active', updatedAt: new Date() } },
      );
    await this.db.tenants.updateOne(
      { _id: tenantId },
      { $set: { 'planExpiry.extendedUntil': null, 'planExpiry.unlockedUntil': null } },
    );
    return this.done(ctx, t, 'platform.plan_renewed', 'plan.renewed', { endsAt }, ip);
  }

  async unlock(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'billing.manage');
    const t = await this.org(tenantId);
    const { until } = parse(PlanExpiryUnlockSchema, body);
    if (until && Date.parse(until) <= Date.now())
      throw new AppError('VALIDATION_FAILED', 'Pick a time in the future.');
    await this.db.tenants.updateOne(
      { _id: tenantId },
      { $set: { 'planExpiry.unlockedUntil': until ? new Date(until) : null } },
    );
    return this.done(ctx, t, 'platform.plan_unlocked', 'plan.unlocked', { until }, ip);
  }

  async message(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'billing.manage');
    const t = await this.org(tenantId);
    const { text } = parse(PlanExpiryMessageSchema, body);
    await this.tell(tenantId, 'message', `message:${newId()}`, 'A message about your plan', text, {
      email: true,
      extra: '',
    });
    return this.done(
      ctx,
      t,
      'platform.plan_expiry_message_sent',
      'plan.message_sent',
      { text },
      ip,
    );
  }

  // ─── SampForce ─────────────────────────────────────────────────────────────

  /** Where the plan that rules now is renewed. */
  private async renewIn(tenantId: string, product?: PartnerProduct) {
    const p = product ?? (await partnerLinks(this.db.raw, tenantId))[0]?.product;
    // SampCrew's plans are SampForce's to renew.
    return !p || p === 'sampcrew' ? 'sampforce' : p;
  }

  /** Of the plans of all the company's apps the longest rules: the chat locks only when every one has ended. */
  async refreshPartnerPlan(tenantId: string) {
    const t = await this.db.tenants.findOne({ _id: tenantId });
    if (!t) return;
    const links = await partnerLinks(this.db.raw, tenantId);
    const plans = { ...t.partnerPlans };
    // Dates sent before several apps could share an organization belong to its first app.
    if (t.partnerPlan && !t.partnerPlan.product && links[0] && !plans[links[0].partnerId])
      plans[links[0].partnerId] = t.partnerPlan;
    const known = links
      .filter((l) => plans[l.partnerId])
      .map((l) => ({ ...plans[l.partnerId]!, product: l.product, off: l.status === 'suspended' }));
    const live = known.filter((x) => !x.off);
    const best = longestPlan(live.length ? live : known);
    if (best) {
      const { off: _off, ...partnerPlan } = best;
      await this.db.tenants.updateOne(
        { _id: tenantId },
        {
          $set: { partnerPlan, partnerPlans: plans },
        },
      );
    }
    this.forget(tenantId);
    await this.sweep(new Date(), tenantId);
  }

  /** `PUT /v1/partner/orgs/{id}/plan`: SampForce's plan dates now rule this organization's expiry. */
  async setPartnerPlan(partnerId: string, externalOrgIdRaw: string, body: unknown) {
    const externalOrgId = String(externalOrgIdRaw ?? '').trim();
    if (!/^[A-Za-z0-9._:@-]{1,128}$/.test(externalOrgId)) throw notFound('Organization');
    const req = parse(PartnerPlanSchema, body);
    const link = await this.db.raw
      .collection<{ tenantId: string }>('partner_orgs')
      .findOne({ partnerId, externalOrgId });
    if (!link) throw notFound('Organization');
    await this.db.tenants.updateOne(
      { _id: link.tenantId },
      {
        $set: {
          [`partnerPlans.${partnerId}`]: {
            planName: req.planName,
            endsAt: req.endsAt ? new Date(req.endsAt) : null,
            graceEndsAt: req.graceEndsAt ? new Date(req.graceEndsAt) : null,
            updatedAt: new Date(),
          },
          // SampForce renewed or moved the date: a Console extension or unlock here no longer applies.
          'planExpiry.extendedUntil': null,
          'planExpiry.unlockedUntil': null,
        },
      },
    );
    await this.refreshPartnerPlan(link.tenantId);
    const state = (await this.stateOf(link.tenantId))!;
    return {
      tenantId: link.tenantId,
      stage: state.stage,
      access: state.access,
      endsAt: state.endsAt,
    };
  }
}
