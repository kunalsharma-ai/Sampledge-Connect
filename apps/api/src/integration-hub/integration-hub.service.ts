import { Injectable } from '@nestjs/common';
import {
  CALENDAR_LINK_INTEGRATIONS,
  INTEGRATION_CATALOG,
  SAMPFORCE_PROVIDER_ID,
  SaveIntegrationAccessSchema,
  SaveMemberGroupSchema,
  auditLabel,
  catalogEntryFor,
  feedIntegrationId,
  integrationFeatureOf,
  isOffByDefault,
  tenantCan,
  type HubStatus,
  type IntegrationActivity,
  type IntegrationCatalogEntry,
  type IntegrationHub,
  type IntegrationHubCard,
  type IntegrationView,
  type MemberGroup,
  type MyIntegration,
  type MyIntegrationKeyIssued,
  type MyIntegrations,
  type PlatformIntegrationHealth,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { MemberGroupDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { SampforceSyncService } from '../calendar/sampforce-sync.service.js';
import { SessionService } from '../auth/session.service.js';
import { fromConsole } from '../platform/console-context.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { WorkspaceLimitsService } from '../workspace-admins/workspace-limits.service.js';
import { IntegrationAccessService } from './integration-access.service.js';

const groupDto = (g: MemberGroupDoc): MemberGroup => ({
  id: g._id,
  name: g.name,
  description: g.description ?? '',
  color: g.color,
  memberIds: g.memberIds ?? [],
  createdAt: g.createdAt.toISOString(),
  updatedAt: g.updatedAt.toISOString(),
});

/**
 * Integrations hub (docs/integration-hub.md): the cards, who may use each integration, member
 * groups, the activity log, and each person's own connections (My integrations).
 */
@Injectable()
export class IntegrationHubService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    private readonly settings: IntegrationSettingsService,
    private readonly sampforce: SampforceSyncService,
    private readonly limits: WorkspaceLimitsService,
    private readonly access: IntegrationAccessService,
    private readonly engine: EntitlementsService,
    private readonly sessions: SessionService,
  ) {}

  private guard(ctx: TenantContext) {
    if (!tenantCan(ctx, 'integrations.manage'))
      throw forbidden('You can’t manage integrations in this workspace.');
  }

  /** Every integration this hub knows: guided ones first, then the settings providers. */
  private entries(views: IntegrationView[]) {
    const out: { entry: IntegrationCatalogEntry; view: IntegrationView | null }[] = [];
    const seen = new Set<string>();
    for (const e of INTEGRATION_CATALOG) {
      out.push({
        entry: e,
        view: views.find((v) => v.provider.id === e.settingsProviderId) ?? null,
      });
      seen.add(e.id);
    }
    for (const v of views) {
      if (seen.has(v.provider.id) || v.provider.planned) continue;
      out.push({ entry: catalogEntryFor(v.provider.id, v.provider), view: v });
    }
    return out;
  }

  private knownIds(views: IntegrationView[]) {
    return new Set(this.entries(views).map((x) => x.entry.id));
  }

  async hub(ctx: TenantContext): Promise<IntegrationHub> {
    this.guard(ctx);
    return this.hubFor(ctx.tenantId);
  }

  /** Every client workspace's integrations that matter to the console (set up, failing, given). */
  async platformHealth(): Promise<PlatformIntegrationHealth> {
    const tenants = await this.db.tenants
      .find(
        { kind: { $nin: ['network', 'console'] } },
        { projection: { name: 1 }, sort: { name: 1 }, limit: 500 },
      )
      .toArray();
    const totals = { connected: 0, failed: 0, pending: 0, locked: 0 };
    const workspaces: PlatformIntegrationHealth['workspaces'] = [];
    for (const tn of tenants) {
      const h = await this.hubFor(tn._id);
      const integrations = h.cards
        .filter(
          (c) =>
            c.status !== 'available' ||
            c.personalConnections > 0 ||
            (c.entry.assignable && !!c.access.updatedAt),
        )
        .map((c) => ({
          id: c.entry.id,
          name: c.entry.name,
          status: c.status,
          statusText: c.statusText,
          lastSync: c.lastSync,
          assignedCount: c.assignedCount,
          personalConnections: c.personalConnections,
        }));
      for (const i of integrations)
        if (
          i.status === 'connected' ||
          i.status === 'failed' ||
          i.status === 'pending' ||
          i.status === 'locked'
        )
          totals[i.status] += 1;
      workspaces.push({ tenantId: tn._id, name: tn.name, integrations });
    }
    return { workspaces, totals, checkedAt: new Date().toISOString() };
  }

  /** The hub for one workspace, without the caller check (the console's health view uses it). */
  async hubFor(tenantId: string): Promise<IntegrationHub> {
    const ctx = { tenantId };
    const t = this.db.for(ctx.tenantId);
    const [views, limits, usage, rules, groups, feeds] = await Promise.all([
      this.settings.list({ tenantId: ctx.tenantId }),
      this.limits.get(ctx.tenantId),
      this.limits.usage(ctx.tenantId),
      this.access.rules(ctx.tenantId),
      t.member_groups.find({}, { sort: { name: 1 } }).toArray(),
      t.calendar_feeds
        .find({}, { projection: { provider: 1, userId: 1, lastSyncAt: 1, status: 1, error: 1 } })
        .toArray(),
    ]);
    const names = await this.names(
      ctx.tenantId,
      [...rules.values()].map((r) => r.updatedBy ?? ''),
    );
    // What SampConnect allocated (the owner's features): integrations outside it are locked.
    const owner = await this.db
      .for(ctx.tenantId)
      .memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } });
    const allocation = owner
      ? (await this.engine.rules({ tenantId: ctx.tenantId, userId: owner.userId, role: 'owner' }))
          .rules
      : {};
    const inPlan = (id: string) => {
      const key = integrationFeatureOf(id);
      return !key || (allocation[key]?.access ?? 'on') === 'on';
    };
    const cards: IntegrationHubCard[] = [];
    for (const { entry, view } of this.entries(views)) {
      const rule = rules.get(entry.id);
      const access = rule
        ? { ...rule, updatedByName: rule.updatedBy ? (names.get(rule.updatedBy) ?? null) : null }
        : { ...(await this.access.rule(ctx.tenantId, entry.id)), updatedByName: null };
      const { updatedBy: _u, ...accessDto } = access as typeof access & { updatedBy?: unknown };
      const allowed = this.limits.isIntegrationAllowed(limits, entry.id) && inPlan(entry.id);
      // Off-by-default integrations (SampForce) stay hidden until the console turns them on.
      if (isOffByDefault(entry.id) && !this.limits.isIntegrationAllowed(limits, entry.id)) continue;
      const covered = entry.assignable
        ? await this.access.coveredUserIds(ctx.tenantId, access)
        : null;
      const card: IntegrationHubCard = {
        entry,
        view,
        access: accessDto,
        assignedCount: covered === null ? null : covered.length,
        personalConnections: 0,
        lastSync: null,
        allowed,
        status: 'available',
        statusText: '',
      };
      if (entry.id === SAMPFORCE_PROVIDER_ID) await this.sampforceStatus(ctx.tenantId, card);
      else if ((CALENDAR_LINK_INTEGRATIONS as readonly string[]).includes(entry.id))
        this.calendarStatus(
          card,
          feeds.filter((f) => feedIntegrationId(f.provider) === entry.id),
        );
      else this.settingsStatus(card);
      if (!allowed) {
        card.status = 'locked';
        card.statusText = 'Not included for your workspace. Ask SampConnect to allow it.';
      } else if (entry.assignable && !access.enabled && card.status !== 'available') {
        card.status = 'off';
        card.statusText = 'Switched off for everyone.';
      }
      cards.push(card);
    }
    return { cards, limits, usage, groups: groups.map(groupDto) };
  }

  private async sampforceStatus(tenantId: string, card: IntegrationHubCard) {
    const o = await this.sampforce.overview(tenantId);
    const workspaceKeys = o.keys.filter((k) => !k.revokedAt && !k.personal);
    card.personalConnections = new Set(
      o.keys.filter((k) => !k.revokedAt && k.personal).map((k) => k.personal!.userId),
    ).size;
    card.lastSync = o.sync.lastSuccessAt
      ? { at: o.sync.lastSuccessAt, ok: o.sync.failed === 0, message: null }
      : null;
    const test = card.view?.lastTest;
    if (o.sync.failed > 0 || (test && !test.ok)) {
      card.status = 'failed';
      card.statusText =
        o.sync.failed > 0
          ? `${o.sync.failed} update${o.sync.failed === 1 ? '' : 's'} couldn’t reach SampForce.`
          : (test?.message ?? 'The last test failed.');
    } else if (o.connected && (o.sampforceCalledIn || test?.ok)) {
      card.status = 'connected';
      card.statusText = o.sampforceCalledIn
        ? 'Syncing both ways.'
        : 'SampConnect reaches SampForce. Waiting for SampForce’s first call.';
    } else if (workspaceKeys.length || card.personalConnections || o.webhookSaved) {
      card.status = 'pending';
      card.statusText = !o.webhookSaved
        ? 'Key created. Paste SampForce’s webhook address and secret to finish.'
        : 'Saved. Press Test connection to check it.';
    } else {
      card.status = 'available';
      card.statusText = 'Not connected yet. Takes about 3 minutes.';
    }
  }

  private calendarStatus(
    card: IntegrationHubCard,
    feeds: { userId: string; lastSyncAt: Date | null; status: string; error: string | null }[],
  ) {
    card.personalConnections = new Set(feeds.map((f) => f.userId)).size;
    const last = feeds
      .map((f) => f.lastSyncAt)
      .filter((d): d is Date => !!d)
      .sort((a, b) => b.getTime() - a.getTime())[0];
    const failing = feeds.filter((f) => f.status === 'error').length;
    card.lastSync = last ? { at: last.toISOString(), ok: failing === 0, message: null } : null;
    if (card.personalConnections) {
      card.status = failing ? 'failed' : 'connected';
      card.statusText = failing
        ? `${failing} calendar${failing === 1 ? '' : 's'} can’t be read. The people who added them see why.`
        : `${card.personalConnections} ${card.personalConnections === 1 ? 'person has' : 'people have'} connected their calendar.`;
    } else {
      card.status = 'available';
      card.statusText = 'Ready. Each person adds their own calendar link.';
    }
  }

  private settingsStatus(card: IntegrationHubCard) {
    const v = card.view;
    let status: HubStatus = 'available';
    let text = 'Not set up yet.';
    if (v?.source) {
      if (!v.enabled) {
        status = 'off';
        text = 'Saved but switched off.';
      } else if (v.lastTest && !v.lastTest.ok) {
        status = 'failed';
        text = v.lastTest.message;
      } else if (v.lastTest?.ok) {
        status = 'connected';
        text = v.source === 'tenant' ? 'Working.' : 'Using SampConnect’s default settings.';
      } else if (v.source !== 'tenant') {
        status = 'connected';
        text =
          v.source === 'platform'
            ? 'Using SampConnect’s default settings.'
            : 'Using the server settings.';
      } else {
        status = 'pending';
        text = v.provider.testable ? 'On. Press Test connection to check it.' : 'On.';
      }
    }
    card.status = status;
    card.statusText = text;
  }

  private async names(tenantId: string, ids: string[]) {
    const list = [...new Set(ids.filter(Boolean))];
    if (!list.length) return new Map<string, string>();
    const users = await this.db
      .for(tenantId)
      .users.find({ _id: { $in: list } }, { projection: { displayName: 1 } })
      .toArray();
    return new Map(users.map((u) => [u._id, u.displayName]));
  }

  // ---------- access ----------

  async saveAccess(
    ctx: TenantContext,
    integrationId: string,
    body: unknown,
  ): Promise<IntegrationHub> {
    this.guard(ctx);
    const req = parse(SaveIntegrationAccessSchema, body);
    const views = await this.settings.list({ tenantId: ctx.tenantId });
    if (!this.knownIds(views).has(integrationId)) throw notFound('Integration');
    const entry = this.entries(views).find((x) => x.entry.id === integrationId)!.entry;
    if (!entry.assignable)
      throw new AppError(
        'VALIDATION_FAILED',
        `${entry.name} works for the whole workspace, so there’s nobody to choose.`,
      );
    const limits = await this.limits.get(ctx.tenantId);
    if (!this.limits.isIntegrationAllowed(limits, integrationId))
      throw new AppError('FORBIDDEN', 'This integration isn’t included for your workspace.');
    const owner = await this.db
      .for(ctx.tenantId)
      .memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } });
    if (owner && !(await this.access.planAllows(ctx.tenantId, owner.userId, integrationId)))
      throw new AppError('FORBIDDEN', 'This integration isn’t in your workspace’s plan.', {
        reason: 'plan',
      });
    const t = this.db.for(ctx.tenantId);
    const userIds = [...new Set(req.userIds)];
    const groupIds = [...new Set(req.groupIds)];
    const excludedUserIds = [...new Set(req.excludedUserIds)];
    if (excludedUserIds.length) {
      const ex = await t.memberships
        .find({ userId: { $in: excludedUserIds } }, { projection: { userId: 1, role: 1 } })
        .toArray();
      if (ex.length !== excludedUserIds.length)
        throw new AppError('VALIDATION_FAILED', 'Someone in the blocked list isn’t a member');
      if (ex.some((m) => m.role === 'owner'))
        throw new AppError('VALIDATION_FAILED', 'The primary Super Admin can’t be blocked.');
      if (excludedUserIds.includes(ctx.userId) && ctx.role !== 'owner')
        throw new AppError('VALIDATION_FAILED', 'You can’t block yourself.');
    }
    const [found, foundGroups] = await Promise.all([
      userIds.length ? t.memberships.countDocuments({ userId: { $in: userIds } }) : 0,
      groupIds.length ? t.member_groups.countDocuments({ _id: { $in: groupIds } }) : 0,
    ]);
    if (found !== userIds.length)
      throw new AppError('VALIDATION_FAILED', 'Someone in the list isn’t a member');
    if (foundGroups !== groupIds.length)
      throw new AppError('VALIDATION_FAILED', 'A group in the list no longer exists');
    const features = entry.features.map((f) => f.key);
    const disabledFeatures = [...new Set(req.disabledFeatures)].filter((f) => features.includes(f));

    const before = await this.access.rule(ctx.tenantId, integrationId);
    const beforeUsers = await this.access.coveredUserIds(ctx.tenantId, before);
    await t.integration_access.updateOne(
      { integrationId },
      {
        $set: {
          enabled: req.enabled,
          mode: req.mode,
          userIds: userIds.filter((id) => !excludedUserIds.includes(id)),
          groupIds,
          excludedUserIds,
          disabledFeatures,
          updatedBy: ctx.userId,
          updatedAt: new Date(),
        },
      },
      { upsert: true },
    );
    await this.access.invalidate(ctx.tenantId, integrationId);
    const after = await this.access.rule(ctx.tenantId, integrationId);
    const afterUsers = await this.access.coveredUserIds(ctx.tenantId, after);
    await this.revokeLost(ctx, integrationId, beforeUsers, afterUsers);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'integration.access_changed',
      target: { type: 'integration', id: integrationId },
      metadata: {
        enabled: req.enabled,
        mode: req.mode,
        people: userIds.length,
        groups: groupIds.length,
        blocked: excludedUserIds.length,
        disabledFeatures,
      },
    });
    this.notify(ctx.tenantId);
    return this.hub(ctx);
  }

  /** People who lost access lose their personal connection at once. */
  private async revokeLost(
    ctx: TenantContext,
    integrationId: string,
    before: string[] | null,
    after: string[] | null,
  ) {
    if (integrationId !== SAMPFORCE_PROVIDER_ID) return; // calendar links pause on their next read
    if (after === null) return;
    const t = this.db.for(ctx.tenantId);
    const candidates = before ?? [
      ...new Set(
        (
          await t.calendar_keys
            .find({ userId: { $ne: null }, revokedAt: null }, { projection: { userId: 1 } })
            .toArray()
        )
          .map((k) => k.userId)
          .filter((x): x is string => !!x),
      ),
    ];
    const lost = candidates.filter((id) => !after.includes(id));
    const n = await this.sampforce.revokePersonalKeys(ctx.tenantId, lost);
    if (n)
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'integration.access_revoked',
        target: { type: 'integration', id: integrationId },
        metadata: { people: lost.length, keys: n },
      });
  }

  /**
   * A member was deactivated or archived: their own connections end everywhere. They stay in
   * their teams (nobody signed out can use them), so bringing them back needs no repair.
   */
  async memberRemoved(tenantId: string, userId: string) {
    const n = await this.sampforce.revokePersonalKeys(tenantId, [userId]);
    if (n)
      await this.audit.record({
        tenantId,
        actorId: null,
        action: 'integration.access_revoked',
        target: { type: 'integration', id: SAMPFORCE_PROVIDER_ID },
        metadata: { people: 1, keys: n, reason: 'deactivated' },
      });
  }

  private notify(tenantId: string) {
    this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'integrations' });
    this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'access' });
    // Calendar SampForce chips re-check at once: someone who lost access sees it disappear.
    this.realtime.toTenant(tenantId, 'calendar:changed', { area: 'sync' });
  }

  async activity(ctx: TenantContext, integrationId: string): Promise<IntegrationActivity[]> {
    this.guard(ctx);
    const rows = await this.db
      .for(ctx.tenantId)
      .audit_logs.find(
        {
          $or: [
            { 'target.type': 'integration', 'target.id': integrationId },
            { 'metadata.integrationId': integrationId },
          ],
        },
        { sort: { at: -1 }, limit: 100 },
      )
      .toArray();
    const names = await this.names(
      ctx.tenantId,
      rows.map((r) => r.actorId ?? ''),
    );
    return rows.map((r) => ({
      id: r._id,
      at: r.at.toISOString(),
      label: auditLabel(r.action),
      actorName: r.actorId ? (names.get(r.actorId) ?? null) : 'SampConnect',
      detail: describe(r.action, r.metadata ?? {}),
    }));
  }

  // ---------- groups ----------

  async groups(ctx: TenantContext): Promise<MemberGroup[]> {
    if (!tenantCan(ctx, 'integrations.manage') && !tenantCan(ctx, 'members.manage'))
      throw forbidden();
    const docs = await this.db
      .for(ctx.tenantId)
      .member_groups.find({}, { sort: { name: 1 } })
      .toArray();
    return docs.map(groupDto);
  }

  async saveGroup(ctx: TenantContext, id: string | null, body: unknown): Promise<MemberGroup> {
    if (!tenantCan(ctx, 'members.manage') && !tenantCan(ctx, 'integrations.manage'))
      throw forbidden('You can’t manage groups in this workspace.');
    // Teams decide whom an admin of chosen teams manages, so such an admin can't change them.
    if (ctx.teams) throw forbidden('You manage chosen teams, so you can’t change teams yourself.');
    const req = parse(SaveMemberGroupSchema, body);
    const t = this.db.for(ctx.tenantId);
    const memberIds = [...new Set(req.memberIds)];
    if (
      memberIds.length &&
      (await t.memberships.countDocuments({ userId: { $in: memberIds } })) !== memberIds.length
    )
      throw new AppError('VALIDATION_FAILED', 'Someone in the list isn’t a member');
    const now = new Date();
    let doc: MemberGroupDoc | null;
    if (id) {
      doc = await t.member_groups.findOneAndUpdate(
        { _id: id },
        {
          $set: {
            name: req.name,
            description: req.description,
            color: req.color,
            memberIds,
            updatedAt: now,
          },
        },
        { returnDocument: 'after' },
      );
      if (!doc) throw notFound('Group');
    } else {
      if ((await t.member_groups.countDocuments({})) >= 200)
        throw new AppError('VALIDATION_FAILED', 'A workspace can have up to 200 groups');
      doc = await t.member_groups.insertOne({
        name: req.name,
        description: req.description,
        color: req.color,
        memberIds,
        createdBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
      });
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: id ? 'group.updated' : 'group.created',
      target: { type: 'group', id: doc._id },
      metadata: { name: req.name, members: memberIds.length },
    });
    // Group members may have gained or lost integrations.
    for (const integrationId of INTEGRATION_CATALOG.map((e) => e.id))
      await this.access.invalidate(ctx.tenantId, integrationId);
    if (id) await this.afterGroupChange(ctx);
    // Features shared with the group follow its members (docs/feature-allocation.md).
    await this.engine.bump('override', ctx.tenantId);
    this.notify(ctx.tenantId);
    return groupDto(doc);
  }

  async deleteGroup(ctx: TenantContext, id: string) {
    if (!tenantCan(ctx, 'members.manage') && !tenantCan(ctx, 'integrations.manage'))
      throw forbidden();
    if (ctx.teams) throw forbidden('You manage chosen teams, so you can’t change teams yourself.');
    const t = this.db.for(ctx.tenantId);
    const g = await t.member_groups.findOne({ _id: id });
    if (!g) throw notFound('Group');
    // Kept so the console can put the team back as it was.
    const [admins, integrations, overrides] = await Promise.all([
      t.memberships.find({ 'adminAccess.groupIds': id }, { projection: { userId: 1 } }).toArray(),
      t.integration_access.find({ groupIds: id }, { projection: { integrationId: 1 } }).toArray(),
      t.entitlement_overrides.find({ subject: 'group', subjectId: id }).toArray(),
    ]);
    const by = await t.users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    const { _id: _gid, tenantId: _tid, ...group } = g;
    await t.removed_groups.updateOne(
      { _id: id },
      {
        $set: {
          group,
          adminIds: admins.map((m) => m.userId),
          integrationIds: integrations.map((i) => i.integrationId),
          rules: overrides.map(({ _id: _oid, tenantId: _ot, ...o }) => o),
          removedAt: new Date(),
          byName: by?.displayName ?? (fromConsole(ctx) ? 'SampConnect' : null),
        },
        $setOnInsert: { _id: id },
      },
      { upsert: true },
    );
    await t.member_groups.deleteMany({ _id: id });
    // Their admins keep only the teams that are left; with none left they manage nobody.
    await t.memberships.updateMany({ 'adminAccess.groupIds': id }, {
      $pull: { 'adminAccess.groupIds': id },
    } as never);
    await t.integration_access.updateMany({ groupIds: id }, { $pull: { groupIds: id } });
    await t.entitlement_overrides.deleteMany({ subject: 'group', subjectId: id });
    await this.engine.bump('override', ctx.tenantId);
    for (const e of INTEGRATION_CATALOG) await this.access.invalidate(ctx.tenantId, e.id);
    await this.afterGroupChange(ctx);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'group.deleted',
      target: { type: 'group', id },
      metadata: { name: g.name },
    });
    this.notify(ctx.tenantId);
    return { deleted: true as const };
  }

  /** Puts a removed team back: its people, admins, integrations and shared features. */
  async restoreGroup(ctx: TenantContext, id: string): Promise<MemberGroup> {
    if (!tenantCan(ctx, 'members.manage')) throw forbidden();
    const t = this.db.for(ctx.tenantId);
    const r = await t.removed_groups.findOne({ _id: id });
    if (!r) throw notFound('Removed team');
    const still = async (ids: string[]) =>
      (
        await t.memberships.find({ userId: { $in: ids } }, { projection: { userId: 1 } }).toArray()
      ).map((m) => m.userId);
    const doc = await t.member_groups.insertOne({
      ...r.group,
      _id: id,
      memberIds: await still(r.group.memberIds),
      updatedAt: new Date(),
    });
    await t.memberships.updateMany(
      { userId: { $in: r.adminIds }, 'adminAccess.groupIds': { $type: 'array' } } as never,
      { $addToSet: { 'adminAccess.groupIds': id } } as never,
    );
    await t.integration_access.updateMany({ integrationId: { $in: r.integrationIds } } as never, {
      $addToSet: { groupIds: id },
    });
    for (const o of r.rules) await t.entitlement_overrides.insertOne(o as never);
    await t.removed_groups.deleteMany({ _id: id });
    for (const e of INTEGRATION_CATALOG) await this.access.invalidate(ctx.tenantId, e.id);
    await this.engine.bump('override', ctx.tenantId);
    for (const userId of r.adminIds) await this.sessions.invalidateMember(ctx.tenantId, userId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'group.restored',
      target: { type: 'group', id },
      metadata: { name: doc.name, members: doc.memberIds.length },
    });
    this.notify(ctx.tenantId);
    return groupDto(doc);
  }

  /** A group changed: anyone who left SampForce's audience loses their personal key. */
  private async afterGroupChange(ctx: TenantContext) {
    const rule = await this.access.rule(ctx.tenantId, SAMPFORCE_PROVIDER_ID);
    const covered = await this.access.coveredUserIds(ctx.tenantId, rule);
    await this.revokeLost(ctx, SAMPFORCE_PROVIDER_ID, null, covered);
  }

  // ---------- my integrations ----------

  async mine(ctx: TenantContext): Promise<MyIntegrations> {
    const t = this.db.for(ctx.tenantId);
    const [keys, feeds, sfView] = await Promise.all([
      this.sampforce.listKeys(ctx.tenantId, { userId: ctx.userId }),
      t.calendar_feeds.find({ userId: ctx.userId }, { projection: { provider: 1 } }).toArray(),
      this.settings.get(ctx.tenantId, SAMPFORCE_PROVIDER_ID),
    ]);
    const items: MyIntegration[] = [];
    for (const entry of INTEGRATION_CATALOG) {
      const features = await this.access.featuresFor(
        ctx.tenantId,
        ctx.userId,
        entry.id,
        entry.features.map((f) => f.key),
      );
      if (!features.length) continue;
      if (entry.id === SAMPFORCE_PROVIDER_ID) {
        const active = keys.filter((k) => !k.revokedAt);
        items.push({
          entry,
          features,
          workspaceReady: !!sfView?.enabled,
          connection: {
            connected: active.length > 0,
            detail: active.length
              ? active.some((k) => k.lastUsedAt)
                ? 'Your SampForce account is connected.'
                : 'Key created. Paste it into your SampForce account to finish.'
              : 'Create your personal key and paste it into your SampForce account.',
            keys: active,
            calendars: 0,
          },
        });
      } else {
        const mineFeeds = feeds.filter((f) => feedIntegrationId(f.provider) === entry.id).length;
        items.push({
          entry,
          features,
          workspaceReady: true,
          connection: {
            connected: mineFeeds > 0,
            detail: mineFeeds
              ? `${mineFeeds} calendar${mineFeeds === 1 ? '' : 's'} connected.`
              : 'Add your calendar link in Calendar → Other calendars.',
            keys: [],
            calendars: mineFeeds,
          },
        });
      }
    }
    return { items, apiBaseUrl: this.sampforce.apiBase() };
  }

  async issueMyKey(ctx: TenantContext): Promise<MyIntegrationKeyIssued> {
    if (!(await this.access.canUse(ctx.tenantId, ctx.userId, SAMPFORCE_PROVIDER_ID)))
      throw new AppError('FORBIDDEN', 'Your admin hasn’t given you SampForce in SampConnect yet.', {
        reason: 'integration_access',
      });
    const active = await this.db
      .for(ctx.tenantId)
      .calendar_keys.countDocuments({ userId: ctx.userId, revokedAt: null });
    if (active >= 3)
      throw new AppError(
        'VALIDATION_FAILED',
        'You have 3 personal keys. Remove one before making another.',
      );
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    const issued = await this.sampforce.issueKey(
      ctx,
      { name: `${me?.displayName ?? 'My'} · SampForce` },
      { personalFor: ctx.userId },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'integration.personal_connected',
      target: { type: 'integration', id: SAMPFORCE_PROVIDER_ID },
      metadata: { keyPrefix: issued.prefix },
    });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'tenant:updated', { area: 'integrations' });
    const { key, apiBaseUrl, check, ...keyInfo } = issued;
    return { key, apiBaseUrl, check, keyInfo };
  }

  async revokeMyKey(ctx: TenantContext, keyId: string) {
    await this.sampforce.revokeKey(ctx, keyId, { ownBy: ctx.userId });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'integration.personal_disconnected',
      target: { type: 'integration', id: SAMPFORCE_PROVIDER_ID },
      metadata: { keyId },
    });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'tenant:updated', { area: 'integrations' });
    return { revoked: true as const };
  }
}

function describe(action: string, m: Record<string, unknown>): string | null {
  if (action === 'integration.access_changed') {
    const mode =
      m.mode === 'everyone'
        ? 'everyone'
        : m.mode === 'admins'
          ? 'administrators only'
          : `${m.people ?? 0} people, ${m.groups ?? 0} groups`;
    return `${m.enabled === false ? 'Switched off · ' : ''}Access: ${mode}`;
  }
  if (action === 'integration.updated') return m.enabled ? 'Switched on' : 'Switched off';
  if (action === 'integration.access_revoked')
    return `${String(m.keys ?? 0)} personal key(s) stopped`;
  if (action === 'integration.tested') return m.ok === false ? 'Failed' : 'Worked';
  return null;
}
