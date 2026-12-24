import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { MongoServerError } from 'mongodb';
import {
  AccountActionSchema,
  DeleteAccountSchema,
  DeletePersonChatsRequestSchema,
  TransferOwnershipSchema,
  accountState,
  orgRoleOf,
  tenantCan,
  type AccountHold,
  type AllocationFieldChange,
  type DeletePersonChatsResult,
  type ManagedAccount,
  type ManagedAccounts,
  type PersonActivity,
  type PersonChatList,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { ARGON2_OPTIONS } from '../auth/auth.service.js';
import { activeHold, SessionService } from '../auth/session.service.js';
import { AdminService } from '../admin/admin.service.js';
import { BillingService } from '../billing/billing.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { MembershipDoc, UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { complianceStore } from '../compliance/store.js';
import { ConversationDeleteService } from '../conversations/conversation-delete.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { IntegrationHubService } from '../integration-hub/integration-hub.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { WorkspaceAdminsService, mayManagePeople } from './workspace-admins.service.js';
import { WorkspaceLimitsService } from './workspace-limits.service.js';

/** Who is acting: SampConnect's console, or someone inside the workspace. */
export type AccountActor =
  | { kind: 'console'; ctx: TenantContext; ip: string | null }
  | { kind: 'workspace'; ctx: TenantContext; ip: string | null };

const PRIMARY_BLOCK =
  'This is the primary Super Admin. Name another one first, so the organization is never left without one.';

/**
 * Account management for both levels (docs/account-management.md): suspend, lock, deactivate,
 * archive, permanently delete, sign out everywhere, edit details; inside the organization also
 * roles, and in the console only naming a new primary super admin (recovery). Every action ends the person's sessions where it should,
 * takes effect on their next request, is audited with before and after, and reaches every
 * device live.
 */
@Injectable()
export class AccountManagementService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly platformAudit: PlatformAudit,
    private readonly operators: PlatformAdmins,
    private readonly sessions: SessionService,
    private readonly realtime: RealtimePublisher,
    private readonly limits: WorkspaceLimitsService,
    private readonly billing: BillingService,
    private readonly integrationHub: IntegrationHubService,
    private readonly engine: EntitlementsService,
    private readonly chatDeletes: ConversationDeleteService,
    private readonly admins: WorkspaceAdminsService,
    private readonly adminLog: AdminService,
  ) {}

  // ─── who may act ──────────────────────────────────────────────────────────

  private async assertActor(a: AccountActor, tenantId: string, permanent = false) {
    if (a.kind === 'console') {
      await this.operators.assert(a.ctx, permanent ? 'orgs.delete' : 'orgs.manage');
      const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { _id: 1 } });
      if (!t) throw notFound('Organization');
      return;
    }
    if (a.ctx.tenantId !== tenantId) throw forbidden();
    if (!mayManagePeople(a.ctx, 'members.manage')) throw forbidden('You can’t manage people here.');
    if (permanent && !this.admins.isFull(a.ctx)) throw forbidden('Only a Super Admin can do this.');
  }

  /** Why `a` can't act on this person, or null. */
  private async blockFor(
    a: AccountActor,
    m: MembershipDoc,
    action?: string,
  ): Promise<string | null> {
    if (a.kind === 'console') {
      if (action === 'set_role')
        return 'Roles are up to the organization: its Super Admins give them.';
      if (m.role === 'owner' && action && ['deactivate', 'archive', 'delete'].includes(action))
        return PRIMARY_BLOCK;
      return null;
    }
    if (m.userId === a.ctx.userId) return 'You can’t change your own account here.';
    return this.admins.peopleBlock(a.ctx, m, 'members.manage');
  }

  // ─── list ─────────────────────────────────────────────────────────────────

  async list(a: AccountActor, tenantId: string): Promise<ManagedAccounts> {
    if (a.kind === 'console') await this.operators.assert(a.ctx, 'orgs.view');
    else if (
      a.ctx.tenantId !== tenantId ||
      !(mayManagePeople(a.ctx, 'members.manage') || mayManagePeople(a.ctx, 'members.invite'))
    )
      throw forbidden();
    const t = this.db.for(tenantId);
    const [ms, users, devices, groups, capacity] = await Promise.all([
      t.memberships.find({}).toArray(),
      t.users.find({ deletedAt: { $in: [null, undefined] } } as never).toArray(),
      t.devices.find({}, { projection: { userId: 1, lastSeenAt: 1, revokedAt: 1 } }).toArray(),
      t.member_groups.find({}, { projection: { name: 1, memberIds: 1 } }).toArray(),
      this.limits.capacity(tenantId),
    ]);
    // An admin of chosen teams sees the people in them.
    const orgWide =
      a.kind === 'console' ||
      tenantCan(a.ctx, 'members.manage') ||
      tenantCan(a.ctx, 'members.invite');
    const mine = new Set(
      orgWide
        ? []
        : groups.filter((g) => a.ctx.teams?.groupIds.includes(g._id)).flatMap((g) => g.memberIds),
    );
    const byId = new Map(users.map((u) => [u._id, u]));
    const devicesOf = new Map<string, DeviceSeen[]>();
    for (const d of devices) devicesOf.set(d.userId, [...(devicesOf.get(d.userId) ?? []), d]);
    const groupsOf = new Map<string, { id: string; name: string }[]>();
    for (const g of groups)
      for (const id of g.memberIds)
        groupsOf.set(id, [...(groupsOf.get(id) ?? []), { id: g._id, name: g.name }]);
    const accounts: ManagedAccount[] = [];
    for (const m of ms) {
      const u = byId.get(m.userId);
      if (!u || (!orgWide && !mine.has(m.userId))) continue;
      // Who they see was settled above, so this only looks at powers (no query per person).
      const block = orgWide
        ? await this.blockFor(a, m)
        : m.userId === a.ctx.userId
          ? 'You can’t change your own account here.'
          : m.role === 'owner' || m.adminAccess
            ? 'This person has admin powers you don’t have.'
            : null;
      accounts.push(
        this.toAccount(u, m, devicesOf.get(u._id) ?? [], groupsOf.get(u._id) ?? [], block),
      );
    }
    accounts.sort(
      (x, y) => Number(y.primary) - Number(x.primary) || x.displayName.localeCompare(y.displayName),
    );
    const inside = a.kind === 'workspace';
    return {
      accounts,
      capacity,
      can: {
        add: inside && mayManagePeople(a.ctx, 'members.invite'),
        assignRoles: inside && tenantCan(a.ctx, 'admins.delegate'),
        deleteForGood: inside && this.admins.isFull(a.ctx),
      },
    };
  }

  private toAccount(
    u: UserDoc,
    m: MembershipDoc,
    devices: DeviceSeen[],
    groups: { id: string; name: string }[],
    block: string | null,
  ): ManagedAccount {
    const hold = activeHold(u.hold) ? holdDto(u.hold!) : null;
    const last = devices.reduce<Date | null>(
      (acc, d) => (!acc || d.lastSeenAt > acc ? d.lastSeenAt : acc),
      null,
    );
    const role = orgRoleOf(m);
    const custom = role === 'admin' ? m.adminAccess : null;
    return {
      userId: u._id,
      displayName: u.displayName,
      email: u.email,
      title: u.title,
      role,
      primary: m.role === 'owner',
      powers: [...(custom?.permissions ?? [])],
      manages: custom?.groupIds ?? null,
      groups,
      department: u.department ?? null,
      createdAt: u.createdAt.toISOString(),
      archived:
        u.status !== 'active' && u.removedAt
          ? {
              at: u.removedAt.toISOString(),
              byName: u.archivedByName ?? null,
              reason: u.archiveReason ?? null,
            }
          : null,
      state: accountState({
        status: u.status,
        hold,
        removedAt: u.removedAt ?? null,
        signedIn: devices.length > 0,
      }),
      hold,
      devices: devices.filter((d) => !d.revokedAt).length,
      lastSeenAt: last?.toISOString() ?? null,
      manageable: !block,
      blockedReason: block,
    };
  }

  /** GET …/people/:userId/activity: what they did and what was done to their account. */
  async activity(a: AccountActor, tenantId: string, userId: string): Promise<PersonActivity> {
    await this.assertActor(a, tenantId);
    if (a.kind === 'workspace' && userId !== a.ctx.userId)
      await this.admins.assertManages(a.ctx, userId, 'members.manage');
    const rows = await this.db
      .for(tenantId)
      .audit_logs.find(
        { $or: [{ actorId: userId }, { 'target.type': 'user', 'target.id': userId }] },
        { sort: { at: -1, _id: -1 }, limit: 100 },
      )
      .toArray();
    return { items: await this.adminLog.entries(tenantId, rows) };
  }

  // ─── actions ──────────────────────────────────────────────────────────────

  async act(
    a: AccountActor,
    tenantId: string,
    userId: string,
    body: unknown,
  ): Promise<ManagedAccount> {
    // Who may act first: people without the right get 403, not a validation error.
    await this.assertActor(a, tenantId);
    const req = parse(AccountActionSchema, body);
    const t = this.db.for(tenantId);
    const [u, m] = await Promise.all([
      t.users.findOne({ _id: userId }),
      t.memberships.findOne({ userId }),
    ]);
    if (!u || !m || u.deletedAt) throw notFound('Person');
    const block = await this.blockFor(a, m, req.action);
    if (block) throw forbidden(block);

    const byName = await this.actorName(a);
    const fields: AllocationFieldChange[] = [];
    const state = (x: UserDoc) =>
      accountState({
        status: x.status,
        hold: activeHold(x.hold) ? holdDto(x.hold!) : null,
        removedAt: x.removedAt,
      });
    const before = state(u);
    let signOut = false;
    let seats = false;

    switch (req.action) {
      case 'suspend':
      case 'lock': {
        if (u.status !== 'active')
          throw new AppError('VALIDATION_FAILED', 'This account is already switched off.');
        const until =
          req.action === 'lock' && req.minutes ? new Date(Date.now() + req.minutes * 60_000) : null;
        await t.users.updateOne(
          { _id: userId },
          {
            $set: {
              hold: {
                kind: req.action === 'lock' ? 'locked' : 'suspended',
                reason: req.reason,
                by: a.kind === 'console' ? 'sampconnect' : 'workspace',
                byName,
                at: new Date(),
                until,
              },
            },
          },
        );
        signOut = true;
        break;
      }
      case 'reactivate': {
        if (before === 'active')
          throw new AppError('VALIDATION_FAILED', 'This account is already active.');
        seats = u.status !== 'active';
        const save = () =>
          t.users.updateOne(
            { _id: userId },
            {
              $set: {
                status: 'active',
                hold: null,
                removedAt: null,
                archivedByName: null,
                archiveReason: null,
              },
            },
          );
        if (seats && m.role !== 'guest') await this.limits.withUserSlot(tenantId, save);
        else await save();
        break;
      }
      case 'deactivate':
      case 'archive': {
        if (req.action === 'deactivate' && u.status !== 'active' && !activeHold(u.hold))
          throw new AppError('VALIDATION_FAILED', 'This account is already inactive.');
        if (before === 'archived')
          throw new AppError('VALIDATION_FAILED', 'This account is already archived.');
        await t.users.updateOne(
          { _id: userId },
          {
            $set: {
              status: 'deactivated',
              hold: null,
              // Archiving keeps the role, teams and feature rules, so Restore brings it all back.
              ...(req.action === 'archive'
                ? {
                    removedAt: new Date(),
                    archivedByName: byName,
                    archiveReason: req.reason || null,
                  }
                : {}),
            },
          },
        );
        await this.integrationHub.memberRemoved(tenantId, userId);
        signOut = true;
        seats = true;
        break;
      }
      case 'sign_out':
        signOut = true;
        break;
      case 'set_role': {
        // Its own rules, audit entry and live update.
        await this.admins.assign(a.ctx, userId, req.assign);
        if (m.role === 'guest') void this.billing.syncSeats(tenantId);
        return this.one(a, tenantId, userId);
      }
      case 'edit': {
        const set: Partial<UserDoc> = {};
        if (req.displayName !== undefined && req.displayName !== u.displayName) {
          set.displayName = req.displayName;
          fields.push({
            field: 'displayName',
            label: 'Name',
            before: u.displayName,
            after: req.displayName,
          });
        }
        if (req.title !== undefined && req.title !== u.title) {
          set.title = req.title || null;
          fields.push({
            field: 'title',
            label: 'Job title',
            before: u.title,
            after: req.title || null,
          });
        }
        if (req.email !== undefined && req.email !== u.email) {
          set.email = req.email;
          fields.push({ field: 'email', label: 'Email', before: u.email, after: req.email });
        }
        if (!fields.length) break;
        try {
          await t.users.updateOne({ _id: userId }, { $set: set });
        } catch (e) {
          if (e instanceof MongoServerError && e.code === 11000)
            throw new AppError('CONFLICT', 'Someone in this workspace already uses that email.');
          throw e;
        }
        break;
      }
    }

    if (signOut) await this.signOutEverywhere(tenantId, userId);
    const after = await t.users.findOne({ _id: userId });
    const now = state(after!);
    if (before !== now)
      fields.unshift({ field: 'state', label: 'Account', before: cap(before), after: cap(now) });
    if ('reason' in req && req.reason)
      fields.push({ field: 'reason', label: 'Reason', before: null, after: req.reason });
    const action = req.action === 'reactivate' && before === 'archived' ? 'restore' : req.action;
    await this.record(a, tenantId, userId, `member.${action}`, fields, u.displayName);
    await this.changed(tenantId, userId, seats);
    return this.one(a, tenantId, userId);
  }

  private async one(a: AccountActor, tenantId: string, userId: string): Promise<ManagedAccount> {
    const t = this.db.for(tenantId);
    const [u, m, devices, groups] = await Promise.all([
      t.users.findOne({ _id: userId }),
      t.memberships.findOne({ userId }),
      t.devices.find({ userId }).toArray(),
      t.member_groups.find({ memberIds: userId }).toArray(),
    ]);
    return this.toAccount(
      u!,
      m!,
      devices,
      groups.map((g) => ({ id: g._id, name: g.name })),
      await this.blockFor(a, m!),
    );
  }

  // ─── delete chats, keep the account ───────────────────────────────────────

  /**
   * Members → Manage → Delete chats. Only inside the workspace (the console never reaches
   * chats), and only the owner or a full super admin, like Delete permanently. The account is
   * never touched: role, groups, seat and sign-in stay as they are.
   */
  private async chatTarget(a: AccountActor, tenantId: string, userId: string) {
    if (a.kind === 'console')
      throw forbidden(
        'Chats belong to the workspace. Its owner deletes them in Settings → Members.',
      );
    await this.assertActor(a, tenantId, true);
    const t = this.db.for(tenantId);
    const [u, m] = await Promise.all([
      t.users.findOne({ _id: userId }, { projection: { displayName: 1 } }),
      t.memberships.findOne({ userId }),
    ]);
    if (!u || !m) throw notFound('Person');
    const block = await this.blockFor(a, m, 'chats');
    if (block) throw forbidden(block);
    return u.displayName;
  }

  /** GET /v1/admin/people/:userId/chats: their one-to-one chats, newest first. */
  async chats(a: AccountActor, tenantId: string, userId: string): Promise<PersonChatList> {
    const name = await this.chatTarget(a, tenantId, userId);
    return this.chatDeletes.personChats(tenantId, userId, name);
  }

  /** POST /v1/admin/people/:userId/chats/delete: for both people; restorable for 30 days. */
  async deleteChats(
    a: AccountActor,
    tenantId: string,
    userId: string,
    body: unknown,
  ): Promise<DeletePersonChatsResult> {
    const name = await this.chatTarget(a, tenantId, userId);
    const req = parse(DeletePersonChatsRequestSchema, body);
    const out = await this.chatDeletes.deletePersonChats(
      a.ctx,
      userId,
      name,
      req.conversationIds,
      req.reason,
    );
    if (out.deleted.length)
      await this.record(
        a,
        tenantId,
        userId,
        'member.chats_deleted',
        [
          {
            field: 'chats',
            label: 'One-to-one chats deleted (account kept)',
            before: null,
            after: out.deleted.length,
          },
        ],
        name,
      );
    return out;
  }

  /** Deletes an account for good: personal details erased, records kept. Can't be undone. */
  async remove(a: AccountActor, tenantId: string, userId: string, body: unknown) {
    await this.assertActor(a, tenantId, true);
    const req = parse(DeleteAccountSchema, body);
    const t = this.db.for(tenantId);
    const [u, m] = await Promise.all([
      t.users.findOne({ _id: userId }),
      t.memberships.findOne({ userId }),
    ]);
    if (!u || !m || u.deletedAt) throw notFound('Person');
    const block = await this.blockFor(a, m, 'delete');
    if (block) throw forbidden(block);
    // Two separate steps on purpose: Delete only archives; erasing starts from the archive.
    if (u.status === 'active' || !u.removedAt)
      throw new AppError(
        'CONFLICT',
        'Archive this account first. Only archived accounts can be deleted permanently.',
        { reason: 'not_archived' },
      );
    const typed = req.confirm.toLowerCase();
    if (typed !== u.displayName.toLowerCase() && typed !== u.email.toLowerCase())
      throw new AppError(
        'VALIDATION_FAILED',
        `Type ${u.displayName}’s name or email exactly to confirm.`,
      );
    // Legal holds keep a person's records (docs/compliance.md).
    const holds = await complianceStore(this.db, tenantId)
      .holds.find({ status: 'active' })
      .toArray();
    if (holds.some((h) => h.scope.all || h.scope.userIds.includes(userId)))
      throw new AppError(
        'CONFLICT',
        'A legal hold covers this person, so their account can’t be deleted. It stays in the archive.',
        { reason: 'legal_hold' },
      );

    await this.signOutEverywhere(tenantId, userId);
    await this.strip(tenantId, userId, m);
    await this.integrationHub.memberRemoved(tenantId, userId);
    await t.users.updateOne(
      { _id: userId },
      {
        $set: {
          displayName: 'Deleted user',
          email: `deleted+${userId}@deleted.invalid`,
          passwordHash: await argon2.hash(randomBytes(32).toString('base64url'), ARGON2_OPTIONS),
          passwordUnset: true,
          title: null,
          status: 'deactivated',
          hold: null,
          removedAt: new Date(),
          deletedAt: new Date(),
          avatarKey: null,
          linkedAvatarUrl: null,
          phone: null,
          bio: null,
          department: null,
          country: null,
          mfa: null,
        } as never,
        $unset: { userStatus: '', mood: '', dndSchedule: '' } as never,
      },
    );
    await t.memberships.deleteMany({ userId });
    // Their analytics are about them alone (docs/insights.md).
    await Promise.all([
      t.insight_days.deleteMany({ userId }),
      t.insight_goals.deleteMany({ userId }),
      t.insight_reports.deleteMany({ userId }),
    ]);
    await this.record(
      a,
      tenantId,
      userId,
      'member.deleted_permanently',
      [
        {
          field: 'state',
          label: 'Account',
          before: cap(accountState({ status: u.status, hold: null, removedAt: u.removedAt })),
          after: 'Deleted permanently',
        },
        { field: 'displayName', label: 'Name', before: u.displayName, after: 'Deleted user' },
        ...(req.reason
          ? [{ field: 'reason', label: 'Reason', before: null, after: req.reason }]
          : []),
      ],
      u.displayName,
    );
    await this.changed(tenantId, userId, true);
    return { deleted: true as const };
  }

  // ─── console only ─────────────────────────────────────────────────────────

  /**
   * Recovery: the console names a new primary super admin, for example when the old one left.
   * The old one stays a super admin, so there is never a moment without one.
   */
  async transferOwnership(a: AccountActor, tenantId: string, body: unknown) {
    if (a.kind !== 'console') throw forbidden();
    await this.assertActor(a, tenantId);
    const req = parse(TransferOwnershipSchema, body);
    const t = this.db.for(tenantId);
    const [u, m, old] = await Promise.all([
      t.users.findOne({ _id: req.userId }),
      t.memberships.findOne({ userId: req.userId }),
      t.memberships.findOne({ role: 'owner' }),
    ]);
    if (!u || !m || u.deletedAt) throw notFound('Person');
    if (m.role === 'owner')
      throw new AppError('VALIDATION_FAILED', 'This person is already the primary Super Admin.');
    if (m.role === 'guest')
      throw new AppError('VALIDATION_FAILED', 'An outside guest can’t be the primary Super Admin.');
    if (u.status !== 'active' || activeHold(u.hold))
      throw new AppError(
        'VALIDATION_FAILED',
        'Bring this person back before making them the primary Super Admin.',
      );
    const now = new Date();
    await t.memberships.updateOne(
      { userId: req.userId },
      { $set: { role: 'owner', adminAccess: null } },
    );
    if (old)
      await t.memberships.updateOne(
        { userId: old.userId },
        {
          $set: {
            role: 'admin',
            adminAccess: { level: 'full', permissions: [], grantedBy: req.userId, grantedAt: now },
          },
        },
      );
    const oldName = old
      ? ((await t.users.findOne({ _id: old.userId }, { projection: { displayName: 1 } }))
          ?.displayName ?? '')
      : '';
    await this.record(
      a,
      tenantId,
      req.userId,
      'admin.primary_transferred',
      [
        {
          field: 'owner',
          label: 'Primary Super Admin',
          before: oldName || null,
          after: u.displayName,
        },
        ...(req.reason
          ? [{ field: 'reason', label: 'Reason', before: null, after: req.reason }]
          : []),
      ],
      u.displayName,
    );
    if (old) await this.sessions.invalidateMember(tenantId, old.userId);
    await this.changed(tenantId, req.userId, false);
    return this.list(a, tenantId);
  }

  // ─── helpers ──────────────────────────────────────────────────────────────

  /** Admin powers, groups, feature rules: what deleting for good takes away. */
  private async strip(tenantId: string, userId: string, m: MembershipDoc) {
    const t = this.db.for(tenantId);
    if (m.role === 'admin' || m.adminAccess)
      await t.memberships.updateOne({ userId }, { $set: { role: 'member', adminAccess: null } });
    await t.member_groups.updateMany({ memberIds: userId }, { $pull: { memberIds: userId } });
    await t.entitlement_overrides.deleteMany({ subject: 'member', subjectId: userId });
  }

  private async signOutEverywhere(tenantId: string, userId: string) {
    const live = await this.db.for(tenantId).devices.find({ userId, revokedAt: null }).toArray();
    await this.sessions.revokeAllForUser(tenantId, userId, 'admin_revoked');
    for (const s of live) this.realtime.disconnectSession(tenantId, userId, s._id);
  }

  private async changed(tenantId: string, userId: string, seats: boolean) {
    await this.sessions.invalidateMember(tenantId, userId);
    await this.engine.bump('override', tenantId);
    if (seats) void this.billing.syncSeats(tenantId);
    this.realtime.toTenant(tenantId, 'directory:updated', { userId });
    this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'access' });
    this.realtime.toPlatform('platform:changed', { area: 'orgs', tenantId });
  }

  private async actorName(a: AccountActor) {
    if (a.kind === 'console') return 'SampConnect';
    return (
      (
        await this.db
          .for(a.ctx.tenantId)
          .users.findOne({ _id: a.ctx.userId }, { projection: { displayName: 1 } })
      )?.displayName ?? 'An admin'
    );
  }

  private async record(
    a: AccountActor,
    tenantId: string,
    userId: string,
    action: string,
    fields: AllocationFieldChange[],
    name: string,
  ) {
    if (a.kind === 'console') {
      const tenant = await this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } });
      await this.platformAudit.record({
        ctx: a.ctx,
        action: `platform.${action.replace('.', '_')}`,
        tenantId,
        target: { type: 'person', id: userId, label: `${name} (${tenant?.name ?? tenantId})` },
        metadata: { fields, name },
        ip: a.ip,
      });
      await this.audit.record({
        tenantId,
        actorId: null,
        action,
        target: { type: 'user', id: userId },
        ip: a.ip,
        metadata: { by: 'SampConnect', name, fields },
      });
      return;
    }
    await this.audit.record({
      tenantId,
      actorId: a.ctx.userId,
      action,
      target: { type: 'user', id: userId },
      ip: a.ip,
      metadata: { name, fields },
    });
  }
}

type DeviceSeen = { lastSeenAt: Date; revokedAt?: Date | null };

function holdDto(h: NonNullable<UserDoc['hold']>): AccountHold {
  return { ...h, at: h.at.toISOString(), until: h.until?.toISOString() ?? null };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
