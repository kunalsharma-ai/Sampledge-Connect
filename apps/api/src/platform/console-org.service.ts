import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  ChatActionSchema,
  DEFAULT_SESSION_POLICY,
  EndSessionsSchema,
  ORG_RESET_AREAS,
  OrgRulesSchema,
  ResetOrgSettingsSchema,
  SessionPolicySchema,
  SubscriptionActionSchema,
  TENANT_PERMISSION_INFO,
  type OrgResetArea,
  type OrgRules,
  type OrgSecurity,
  type OrgStructure,
  type SecurityAlert,
  type SessionPolicy,
  type Subscription,
  type TenantPermission,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { SessionService } from '../auth/session.service.js';
import { BillingService } from '../billing/billing.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { ConversationDeleteService } from '../conversations/conversation-delete.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import type { AuditLogDoc, ConversationDoc, TenantDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { IntegrationHubService } from '../integration-hub/integration-hub.service.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { sessionDto } from '../workspace-admins/account-management.service.js';
import { consoleContext } from './console-context.js';
import { PermissionPolicy } from './permission-policy.service.js';
import { PlatformAdmins } from './platform-admins.js';
import { PlatformAudit } from './platform-audit.service.js';
import { PlatformService } from './platform.service.js';

const DAY = 86_400_000;
const FAILED = ['auth.login_failed', 'auth.mfa_failed'];
/** Failed sign-ins for one address in a day that count as an alert. */
const MANY_FAILED = 10;
const CHATS_SHOWN = 300;

type Field = { field: string; label: string; before: string | null; after: string | null };

/** What each reset area clears, and what has to refresh afterwards. */
const RESET_TENANT: Partial<Record<OrgResetArea, (keyof TenantDoc)[]>> = {
  role_permissions: ['permissions'],
  messages: [
    'chatThemePolicy',
    'gifPolicy',
    'greetingPolicy',
    'iconPolicy',
    'iconDefaults',
    'fileSharing',
    'messageEditing',
  ],
  branding: ['branding'],
  console_rules: ['consoleRules'],
};

/**
 * The console inside one client organization (docs/console-control.md): rules nobody there can
 * undo, its security, teams and chats, subscription and settings. Everything goes through the
 * organization's own data and services, takes effect on people's next request and is written to
 * both audit logs. It never reads what people wrote or shared.
 */
@Injectable()
export class ConsoleOrgService {
  constructor(
    private readonly db: TenantDb,
    private readonly operators: PlatformAdmins,
    private readonly platform: PlatformService,
    private readonly audit: PlatformAudit,
    private readonly orgAudit: AuditService,
    private readonly sessions: SessionService,
    private readonly policy: PermissionPolicy,
    private readonly billing: BillingService,
    private readonly engine: EntitlementsService,
    private readonly hub: IntegrationHubService,
    private readonly conversations: ConversationsService,
    private readonly deletes: ConversationDeleteService,
    private readonly mails: AccountMailService,
    private readonly realtime: RealtimePublisher,
  ) {}

  private async record(
    ctx: TenantContext,
    t: TenantDoc,
    ip: string | null,
    action: string,
    orgAction: string | undefined,
    metadata: Record<string, unknown>,
  ) {
    await this.audit.record({
      ctx,
      action,
      tenantId: t._id,
      target: { type: 'tenant', id: t._id, label: t.name },
      metadata,
      ip,
      ...(orgAction ? { orgAction } : {}),
    });
    this.platform.changed(t._id);
  }

  // ─── rules nobody in the organization can undo ────────────────────────────

  async rules(ctx: TenantContext, tenantId: string): Promise<OrgRules> {
    await this.operators.assert(ctx, 'orgs.view');
    return toRules((await this.platform.tenant(tenantId)).consoleRules);
  }

  async setRules(
    ctx: TenantContext,
    tenantId: string,
    body: unknown,
    ip: string | null,
  ): Promise<OrgRules> {
    await this.operators.assert(ctx, 'orgs.manage');
    const req = parse(OrgRulesSchema, body);
    const t = await this.platform.tenant(tenantId);
    const before = toRules(t.consoleRules);
    const denied = [...new Set(req.denied)];
    const fields = changed([
      ['denied', 'Not allowed for anyone', names(before.denied), names(denied)],
      [
        'lockRolePermissions',
        'What roles may do can only be changed by SampConnect',
        yes(before.lockRolePermissions),
        yes(req.lockRolePermissions),
      ],
      [
        'lockSignIn',
        'Sign-in rules can only be changed by SampConnect',
        yes(before.lockSignIn),
        yes(req.lockSignIn),
      ],
    ]);
    if (fields.length) {
      await this.db.tenants.updateOne(
        { _id: tenantId },
        {
          $set: {
            consoleRules: {
              denied,
              lockRolePermissions: req.lockRolePermissions,
              lockSignIn: req.lockSignIn,
              updatedAt: new Date(),
              byName: await this.platform.myName(ctx),
            },
          },
        },
      );
      await this.accessChanged(tenantId);
      await this.record(
        ctx,
        t,
        ip,
        'platform.org_rules_changed',
        'tenant.rules_changed_by_platform',
        {
          fields,
          reason: req.reason || null,
        },
      );
    }
    return this.rules(ctx, tenantId);
  }

  /** Everyone's permissions are read again on their next request, and open screens refresh. */
  private async accessChanged(tenantId: string) {
    await this.policy.bump();
    this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'access' });
    this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'messages' });
  }

  // ─── back to SampConnect's standard settings ──────────────────────────────

  async reset(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.operators.assert(ctx, 'orgs.manage');
    const req = parse(ResetOrgSettingsSchema, body);
    const t = await this.platform.tenant(tenantId);
    const scoped = this.db.for(tenantId);
    const fields: Field[] = [];
    for (const area of new Set(req.areas)) {
      const keys = RESET_TENANT[area] ?? [];
      let before: unknown = Object.fromEntries(
        keys.filter((k) => t[k]).map((k) => [k, summary(t[k])]),
      );
      if (keys.length)
        await this.db.tenants.updateOne(
          { _id: tenantId },
          { $unset: Object.fromEntries(keys.map((k) => [k, ''])) as never },
        );
      if (area === 'sign_in') {
        before = await this.sessions.sessionPolicy(tenantId);
        await this.sessions.setPolicy(tenantId, 'sampconnect', {
          ...DEFAULT_SESSION_POLICY,
          requireTwoStep: false,
        });
      }
      if (area === 'sharing') {
        const mine: Filter<{ by: string }> = { by: 'workspace' };
        const rows = await scoped.entitlement_overrides.find(mine as never).toArray();
        before = rows.map((r) => ({ for: r.subject, id: r.subjectId, rules: r.rules }));
        await scoped.entitlement_overrides.deleteMany(mine as never);
        await this.engine.bump('override', tenantId);
      }
      fields.push({
        field: area,
        label: ORG_RESET_AREAS[area],
        before: JSON.stringify(before).slice(0, 4000),
        after: 'SampConnect’s standard',
      });
    }
    await this.accessChanged(tenantId);
    for (const area of ['branding', 'chat_themes', 'gifs', 'greetings', 'icons', 'files'] as const)
      this.realtime.toTenant(tenantId, 'tenant:updated', { area });
    await this.record(
      ctx,
      t,
      ip,
      'platform.org_settings_reset',
      'tenant.settings_reset_by_platform',
      {
        reason: req.reason,
        fields,
      },
    );
    return { reset: [...new Set(req.areas)] };
  }

  // ─── security ─────────────────────────────────────────────────────────────

  async security(ctx: TenantContext, tenantId: string): Promise<OrgSecurity> {
    await this.operators.assert(ctx, 'support.view');
    await this.platform.tenant(tenantId);
    const t = this.db.for(tenantId);
    const [devices, total, users, failed, policy, options, alerts] = await Promise.all([
      t.devices.find({ revokedAt: null }, { sort: { lastSeenAt: -1 }, limit: 200 }).toArray(),
      t.devices.countDocuments({ revokedAt: null }),
      t.users
        .find(
          { status: 'active' },
          { projection: { displayName: 1, email: 1, 'mfa.enabledAt': 1 } },
        )
        .toArray(),
      t.audit_logs.countDocuments({
        action: { $in: FAILED },
        at: { $gte: new Date(Date.now() - 7 * DAY) },
      }),
      this.sessions.sessionPolicy(tenantId),
      this.mails.options(),
      this.alerts(tenantId),
    ]);
    const byId = new Map(users.map((u) => [u._id, u]));
    return {
      sessions: devices.map((d) => {
        const u = byId.get(d.userId);
        return sessionDto(d, u?.displayName ?? 'Former member', u?.email ?? '');
      }),
      sessionsTotal: total,
      alerts,
      failedSignIns7Days: failed,
      twoStep: {
        on: users.filter((u) => u.mfa?.enabledAt).length,
        people: users.length,
        required: !!policy.requireTwoStep,
      },
      policy,
      invitationDays: options.inviteDays,
    };
  }

  /** Things worth a look in the last days, for one organization or all of them. */
  async alerts(tenantId?: string, days = 7): Promise<SecurityAlert[]> {
    const since = new Date(Date.now() - days * DAY);
    const only = tenantId ? { tenantId } : {};
    const raw = this.db.raw;
    const console = await this.operators.consoleId();
    const [failed, copied, held, locked] = await Promise.all([
      raw
        .collection<AuditLogDoc>('audit_logs')
        .aggregate<{ _id: { t: string; u: string | null; d: string }; n: number; at: Date }>([
          { $match: { ...only, action: { $in: FAILED }, at: { $gte: since } } },
          {
            $group: {
              _id: {
                t: '$tenantId',
                u: { $ifNull: ['$target.id', '$actorId'] },
                d: { $dateToString: { format: '%Y-%m-%d', date: '$at' } },
              },
              n: { $sum: 1 },
              at: { $max: '$at' },
            },
          },
          { $match: { n: { $gte: MANY_FAILED } } },
          { $sort: { at: -1 } },
          { $limit: 100 },
        ])
        .toArray(),
      raw
        .collection<{ tenantId: string; userId: string; revokedAt: Date }>('devices')
        .find(
          { ...only, revokedReason: 'refresh_token_reuse', revokedAt: { $gte: since } } as never,
          { sort: { revokedAt: -1 }, limit: 100 },
        )
        .toArray(),
      raw
        .collection<{ tenantId: string; userId: string; consoleLock: { at: Date } }>('memberships')
        .find({ ...only, 'consoleLock.at': { $gte: since } } as never, { limit: 100 })
        .toArray(),
      this.db.tenants
        .find({ ...(tenantId ? { _id: tenantId } : {}), lockdown: { $type: 'object' } } as never)
        .toArray(),
    ]);
    const rows: Omit<SecurityAlert, 'orgName' | 'person'>[] = [
      ...failed.map((f) => ({
        kind: 'failed_sign_ins' as const,
        tenantId: f._id.t,
        userId: f._id.u,
        count: f.n,
        lastAt: f.at.toISOString(),
      })),
      ...copied.map((d) => ({
        kind: 'token_reuse' as const,
        tenantId: d.tenantId,
        userId: d.userId,
        count: 1,
        lastAt: d.revokedAt.toISOString(),
      })),
      ...held.map((m) => ({
        kind: 'locked_account' as const,
        tenantId: m.tenantId,
        userId: m.userId,
        count: 1,
        lastAt: m.consoleLock.at.toISOString(),
      })),
      ...locked.map((o) => ({
        kind: 'locked_org' as const,
        tenantId: o._id,
        userId: null,
        count: 1,
        lastAt: o.lockdown!.at.toISOString(),
      })),
    ];
    const [orgs, people] = await Promise.all([
      this.db.tenants
        .find(
          { _id: { $in: [...new Set(rows.map((r) => r.tenantId))] } },
          { projection: { name: 1 } },
        )
        .toArray(),
      raw
        .collection<{ _id: string; displayName: string }>('users')
        .find(
          { _id: { $in: rows.flatMap((r) => (r.userId ? [r.userId] : [])) } },
          { projection: { displayName: 1 } },
        )
        .toArray(),
    ]);
    const org = new Map(orgs.map((o) => [o._id, o.name]));
    const who = new Map(people.map((p) => [p._id, p.displayName]));
    return rows
      .map((r) => ({
        ...r,
        orgName: r.tenantId === console ? 'SampConnect Console' : (org.get(r.tenantId) ?? ''),
        person: r.userId ? (who.get(r.userId) ?? null) : null,
      }))
      .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
      .slice(0, 100);
  }

  async setSignIn(
    ctx: TenantContext,
    tenantId: string,
    body: unknown,
    ip: string | null,
  ): Promise<SessionPolicy> {
    await this.operators.assert(ctx, 'orgs.manage');
    const req = parse(SessionPolicySchema, body);
    const t = await this.platform.tenant(tenantId);
    const before = await this.sessions.sessionPolicy(tenantId);
    const after = await this.sessions.setPolicy(tenantId, 'sampconnect', req);
    const limit = (d: number | null) => (d === null ? 'No limit' : `${d} days`);
    const fields = changed([
      [
        'idleDays',
        'Signed out after not using it for',
        limit(before.idleDays),
        limit(after.idleDays),
      ],
      [
        'maxAgeDays',
        'Signed out at the latest after',
        limit(before.maxAgeDays),
        limit(after.maxAgeDays),
      ],
      [
        'requireTwoStep',
        'Two-step verification required',
        yes(!!before.requireTwoStep),
        yes(!!after.requireTwoStep),
      ],
    ]);
    if (fields.length) {
      // People's cached standing holds the two-step date.
      for (const id of await this.db.for(tenantId).memberships.distinct('userId', {}))
        await this.sessions.invalidateMember(tenantId, id as string);
      await this.record(
        ctx,
        t,
        ip,
        'platform.org_sign_in_changed',
        'tenant.sign_in_changed_by_platform',
        {
          fields,
        },
      );
    }
    return after;
  }

  /** Signs everyone in the organization out, everywhere. They can sign in again. */
  async endAllSessions(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.operators.assert(ctx, 'orgs.manage');
    const { reason } = parse(EndSessionsSchema, body ?? {});
    const t = await this.platform.tenant(tenantId);
    const ended = await this.sessions.revokeAllForTenant(tenantId, 'admin_revoked');
    this.realtime.disconnectTenant(tenantId);
    await this.record(
      ctx,
      t,
      ip,
      'platform.org_sessions_ended',
      'tenant.sessions_ended_by_platform',
      {
        reason: reason || null,
        sessionsEnded: ended,
      },
    );
    return { ended };
  }

  // ─── teams and chats ──────────────────────────────────────────────────────

  async structure(ctx: TenantContext, tenantId: string): Promise<OrgStructure> {
    await this.operators.assert(ctx, 'support.view');
    await this.platform.tenant(tenantId);
    const t = this.db.for(tenantId);
    // Rooms only: one-to-one and personal chats are nobody else's business.
    const rooms = {
      kind: { $in: ['group', 'channel_public', 'channel_private'] },
      deletedAt: null,
    } as never;
    const [teams, removed, users, chats, chatsTotal, gone] = await Promise.all([
      t.member_groups.find({}, { sort: { name: 1 } }).toArray(),
      t.removed_groups.find({}, { sort: { removedAt: -1 }, limit: 100 }).toArray(),
      t.users.find({ status: 'active' }, { projection: { department: 1 } }).toArray(),
      t.conversations
        .find(rooms, {
          sort: { lastMessageAt: -1, _id: -1 },
          limit: CHATS_SHOWN,
          projection: { name: 1, kind: 1, archivedAt: 1, lastMessageAt: 1 },
        })
        .toArray(),
      t.conversations.countDocuments(rooms),
      t.deleted_conversations
        .find({ kind: { $in: ['group', 'channel_public', 'channel_private'] } } as never, {
          sort: { deletedAt: -1 },
          limit: 100,
          projection: { conversationId: 1, name: 1, kind: 1, deletedAt: 1, purgeAfter: 1 },
        })
        .toArray(),
    ]);
    const counts = await t.conversation_members
      .aggregate<{ _id: string; n: number }>([
        { $match: { conversationId: { $in: chats.map((c) => c._id) } } },
        { $group: { _id: '$conversationId', n: { $sum: 1 } } },
      ])
      .toArray();
    const members = new Map(counts.map((c) => [c._id, c.n]));
    const departments = new Map<string, number>();
    for (const u of users)
      if (u.department) departments.set(u.department, (departments.get(u.department) ?? 0) + 1);
    return {
      teams: teams.map((g) => ({
        id: g._id,
        name: g.name,
        description: g.description,
        color: g.color,
        memberIds: g.memberIds,
      })),
      removedTeams: removed.map((r) => ({
        id: r._id,
        name: r.group.name,
        members: r.group.memberIds.length,
        removedAt: r.removedAt.toISOString(),
        byName: r.byName,
      })),
      departments: [...departments]
        .map(([name, people]) => ({ name, people }))
        .sort((a, b) => b.people - a.people || a.name.localeCompare(b.name)),
      chats: chats.map((c) => ({
        id: c._id,
        name: c.name ?? 'Group',
        kind: c.kind as OrgStructure['chats'][number]['kind'],
        members: members.get(c._id) ?? 0,
        archived: !!c.archivedAt,
        lastActivityAt: c.lastMessageAt?.toISOString() ?? null,
      })),
      chatsTotal,
      removedChats: gone.map((r) => ({
        id: r.conversationId,
        name: r.name ?? 'Group',
        kind: r.kind,
        removedAt: r.deletedAt.toISOString(),
        purgeAt: r.purgeAfter.toISOString(),
      })),
    };
  }

  async saveTeam(
    ctx: TenantContext,
    tenantId: string,
    id: string | null,
    body: unknown,
    ip: string | null,
  ) {
    await this.operators.assert(ctx, 'orgs.manage');
    const t = await this.platform.tenant(tenantId);
    const scoped = this.db.for(tenantId);
    const before = id ? await scoped.member_groups.findOne({ _id: id }) : null;
    const team = await this.hub.saveGroup(await consoleContext(this.db, tenantId), id, body);
    const people = (n: number | undefined) =>
      n === undefined ? null : `${n} ${n === 1 ? 'person' : 'people'}`;
    await this.record(ctx, t, ip, 'platform.org_team_saved', undefined, {
      name: team.name,
      fields: changed([
        ['name', 'Team', before?.name ?? null, team.name],
        ['members', 'Members', people(before?.memberIds.length), people(team.memberIds.length)],
      ]),
    });
    return this.structure(ctx, tenantId);
  }

  async removeTeam(ctx: TenantContext, tenantId: string, id: string, ip: string | null) {
    await this.operators.assert(ctx, 'orgs.manage');
    const t = await this.platform.tenant(tenantId);
    const g = await this.db.for(tenantId).member_groups.findOne({ _id: id });
    if (!g) throw notFound('Team');
    await this.hub.deleteGroup(await consoleContext(this.db, tenantId), id);
    await this.record(ctx, t, ip, 'platform.org_team_removed', undefined, {
      name: g.name,
      fields: [{ field: 'team', label: 'Team', before: g.name, after: 'Removed' }],
    });
    return this.structure(ctx, tenantId);
  }

  async restoreTeam(ctx: TenantContext, tenantId: string, id: string, ip: string | null) {
    await this.operators.assert(ctx, 'orgs.manage');
    const t = await this.platform.tenant(tenantId);
    const g = await this.hub.restoreGroup(await consoleContext(this.db, tenantId), id);
    await this.record(ctx, t, ip, 'platform.org_team_restored', undefined, {
      name: g.name,
      fields: [{ field: 'team', label: 'Team', before: 'Removed', after: g.name }],
    });
    return this.structure(ctx, tenantId);
  }

  /** Archives, brings back or restores a group or channel, without opening it. */
  async chat(
    ctx: TenantContext,
    tenantId: string,
    conversationId: string,
    body: unknown,
    ip: string | null,
  ) {
    await this.operators.assert(ctx, 'orgs.manage');
    const { action, reason } = parse(ChatActionSchema, body);
    const t = await this.platform.tenant(tenantId);
    const scoped = this.db.for(tenantId);
    const c = (await scoped.conversations.findOne({
      _id: conversationId,
    })) as ConversationDoc | null;
    if (!c || !['group', 'channel_public', 'channel_private'].includes(c.kind))
      throw notFound('Group or channel');
    const as = await consoleContext(this.db, tenantId);
    const label = { archive: 'Archived', unarchive: 'Active', restore: 'Restored' }[action];
    if (action === 'restore') await this.deletes.restore(as, conversationId);
    else {
      if (c.deletedAt) throw new AppError('CONFLICT', 'This was deleted. Restore it first.');
      const updated = await scoped.conversations.findOneAndUpdate(
        { _id: conversationId },
        { $set: { archivedAt: action === 'archive' ? new Date() : null } },
        { returnDocument: 'after' },
      );
      await this.orgAudit.record({
        tenantId,
        actorId: as.userId,
        action: action === 'archive' ? 'conversation.archived' : 'conversation.unarchived',
        target: { type: 'conversation', id: conversationId },
        metadata: { name: c.name },
      });
      await this.conversations.announce(
        as,
        updated!,
        await this.conversations.memberIds(tenantId, conversationId),
      );
    }
    await this.record(ctx, t, ip, 'platform.org_chat_changed', undefined, {
      name: c.name,
      reason: reason || null,
      fields: [
        {
          field: 'chat',
          label: c.name ?? 'Group',
          before: c.deletedAt ? 'Deleted' : c.archivedAt ? 'Archived' : 'Active',
          after: label,
        },
      ],
    });
    return this.structure(ctx, tenantId);
  }

  // ─── subscription ─────────────────────────────────────────────────────────

  /**
   * The parts of a subscription's life besides choosing its plan (BillingService.assign). An
   * organization that pays online is changed at the payment provider, so the two never disagree;
   * only suspending and resuming what they may use works there too.
   */
  async subscription(
    ctx: TenantContext,
    tenantId: string,
    body: unknown,
    ip: string | null,
  ): Promise<Subscription> {
    await this.operators.assert(ctx, 'billing.manage');
    const req = parse(SubscriptionActionSchema, body);
    const t = await this.platform.tenant(tenantId);
    const sub = await this.billing.subscription(tenantId);
    const online = sub.provider === 'stripe' && !!sub.stripeSubscriptionId;
    if (online && req.action !== 'suspend' && req.action !== 'resume')
      throw new AppError(
        'CONFLICT',
        'This organization pays online. Change or cancel it in the payment provider, so the two don’t disagree.',
        { reason: 'pays_online' },
      );
    const live = ['trialing', 'active', 'past_due'].includes(sub.status);
    if (req.action !== 'trial' && !sub.planId)
      throw new AppError('CONFLICT', 'This organization has no plan yet. Choose one first.');
    const from = new Date(Math.max(Date.now(), sub.currentPeriodEnd?.getTime() ?? 0));
    let set: Parameters<BillingService['setByConsole']>[1];
    switch (req.action) {
      case 'extend':
        set = {
          currentPeriodEnd: new Date(from.getTime() + req.days * DAY),
          ...(live ? {} : { status: 'active' as const }),
          ...(sub.status === 'trialing'
            ? { trialEndsAt: new Date(from.getTime() + req.days * DAY) }
            : {}),
        };
        break;
      case 'renew': {
        const end = new Date(from);
        if (sub.interval === 'year') end.setUTCFullYear(end.getUTCFullYear() + 1);
        else end.setUTCMonth(end.getUTCMonth() + 1);
        set = {
          status: 'active',
          currentPeriodEnd: end,
          trialEndsAt: null,
          cancelAtPeriodEnd: false,
          suspended: null,
        };
        break;
      }
      case 'trial': {
        await this.billing.assertWorkspacePlan(req.planId);
        const end = new Date(Date.now() + req.days * DAY);
        set = {
          planId: req.planId,
          status: 'trialing',
          currentPeriodEnd: end,
          trialEndsAt: end,
          provider: 'manual',
          trialUsed: true,
          suspended: null,
        };
        break;
      }
      case 'suspend':
        set = {
          suspended: {
            at: new Date(),
            reason: req.reason,
            byName: await this.platform.myName(ctx),
          },
        };
        break;
      case 'resume':
        set = { suspended: null };
        break;
      case 'terminate':
        set = { status: 'canceled', cancelAtPeriodEnd: false, suspended: null };
        break;
    }
    const after = await this.billing.setByConsole(tenantId, set);
    const status = (s: { status: string; suspended?: unknown }) =>
      s.suspended ? 'suspended' : s.status;
    const day = (d: Date | string | null) =>
      d ? new Date(d).toISOString().slice(0, 10) : 'No end date';
    await this.record(
      ctx,
      t,
      ip,
      'platform.plan_subscription_changed',
      'tenant.subscription_changed_by_platform',
      {
        what: req.action,
        reason: req.reason || null,
        fields: changed([
          ['status', 'Subscription', status(sub), status(after)],
          ['end', 'Ends', day(sub.currentPeriodEnd), day(after.currentPeriodEnd)],
          ['plan', 'Plan', sub.planId, after.planId],
        ]),
      },
    );
    return after;
  }
}

const yes = (v: boolean) => (v ? 'Yes' : 'No');
const names = (list: readonly TenantPermission[]) =>
  list.map((p) => TENANT_PERMISSION_INFO[p]?.label ?? p).join(', ') || null;

/** Only what is really different, for the audit log. */
const changed = (rows: [string, string, string | null, string | null][]): Field[] =>
  rows
    .filter(([, , before, after]) => before !== after)
    .map(([field, label, before, after]) => ({ field, label, before, after }));

/** Pictures don't belong in a log. */
function summary(v: unknown): unknown {
  if (typeof v === 'string') return v.length > 200 ? `${v.slice(0, 40)}…` : v;
  if (Array.isArray(v)) return v.map(summary);
  if (v && typeof v === 'object' && !(v instanceof Date))
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, summary(x)]));
  return v;
}

function toRules(r: TenantDoc['consoleRules']): OrgRules {
  return {
    denied: r?.denied ?? [],
    lockRolePermissions: !!r?.lockRolePermissions,
    lockSignIn: !!r?.lockSignIn,
    updatedAt: r?.updatedAt.toISOString() ?? null,
    byName: r?.byName ?? null,
  };
}
