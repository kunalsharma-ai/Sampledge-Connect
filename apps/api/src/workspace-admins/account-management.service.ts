import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { MongoServerError } from 'mongodb';
import {
  AccountActionSchema,
  ConsoleCreateMemberSchema,
  DELEGABLE_PERMISSIONS,
  DeleteAccountSchema,
  DeletePersonChatsRequestSchema,
  TransferOwnershipSchema,
  accountState,
  tenantCan,
  type AccountHold,
  type AllocationFieldChange,
  type CreatedAccount,
  type DeletePersonChatsResult,
  type ManagedAccount,
  type ManagedAccounts,
  type PersonChatList,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { ARGON2_OPTIONS, unusablePasswordHash } from '../auth/auth.service.js';
import { activeHold, SessionService } from '../auth/session.service.js';
import { BillingService } from '../billing/billing.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { MembershipDoc, UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { complianceStore } from '../compliance/store.js';
import { ConversationDeleteService } from '../conversations/conversation-delete.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { IntegrationHubService } from '../integration-hub/integration-hub.service.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { effectivePermissions } from './workspace-admins.service.js';
import { WorkspaceLimitsService } from './workspace-limits.service.js';

/** Who is acting: SampConnect's console, or someone inside the workspace. */
export type AccountActor =
  | { kind: 'console'; ctx: TenantContext; ip: string | null }
  | { kind: 'workspace'; ctx: TenantContext; ip: string | null };

const ROLE_LABEL = { owner: 'Owner', admin: 'Admin', member: 'Member', guest: 'Guest' } as const;
const OWNER_BLOCK =
  'This is the workspace owner. Hand the workspace to someone else first (Transfer ownership), so it is never left without an owner.';

/**
 * Account management for both levels (docs/account-management.md): suspend, lock, deactivate,
 * remove, permanently delete, sign out everywhere, change role, edit details, and (console only)
 * add people and transfer ownership. Every action ends the person's sessions where it should,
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
    private readonly invitations: InvitationsService,
    private readonly accountMail: AccountMailService,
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
    if (!tenantCan(a.ctx, 'members.manage')) throw forbidden('You can’t manage people here.');
    if (permanent && !this.isFull(a.ctx))
      throw forbidden(
        'Only the owner or a super admin with full access can delete accounts permanently.',
      );
  }

  private isFull(ctx: TenantContext) {
    return ctx.role === 'owner' || DELEGABLE_PERMISSIONS.every((p) => tenantCan(ctx, p));
  }

  /** Why `a` can't act on this person, or null. */
  private blockFor(a: AccountActor, m: MembershipDoc, action?: string): string | null {
    if (a.kind === 'console') {
      if (
        m.role === 'owner' &&
        action &&
        ['deactivate', 'remove', 'delete', 'set_role'].includes(action)
      )
        return OWNER_BLOCK;
      return null;
    }
    if (m.userId === a.ctx.userId) return 'You can’t change your own account here.';
    if (m.role === 'owner') return 'Only SampConnect can change the workspace owner’s account.';
    if (m.adminAccess && a.ctx.role !== 'owner') {
      const mine = effectivePermissions(a.ctx);
      const theirs =
        m.adminAccess.level === 'full' ? DELEGABLE_PERMISSIONS : m.adminAccess.permissions;
      if (m.adminAccess.level === 'full' && !this.isFull(a.ctx))
        return 'This super admin has full access, which you don’t have.';
      if (!theirs.every((p) => mine.includes(p)))
        return 'This super admin has powers you don’t have.';
    }
    return null;
  }

  // ─── list ─────────────────────────────────────────────────────────────────

  async list(a: AccountActor, tenantId: string): Promise<ManagedAccounts> {
    if (a.kind === 'console') await this.operators.assert(a.ctx, 'orgs.view');
    else if (
      a.ctx.tenantId !== tenantId ||
      !(tenantCan(a.ctx, 'members.manage') || tenantCan(a.ctx, 'members.invite'))
    )
      throw forbidden();
    const t = this.db.for(tenantId);
    const [ms, users, devices] = await Promise.all([
      t.memberships.find({}).toArray(),
      t.users.find({ deletedAt: { $in: [null, undefined] } } as never).toArray(),
      t.devices.find({ revokedAt: null }, { projection: { userId: 1, lastSeenAt: 1 } }).toArray(),
    ]);
    const accounts: ManagedAccount[] = [];
    for (const m of ms) {
      const u = users.find((x) => x._id === m.userId);
      if (!u) continue;
      const mine = devices.filter((d) => d.userId === u._id);
      const block = this.blockFor(a, m);
      accounts.push(this.toAccount(u, m, mine.length, mine, block));
    }
    accounts.sort(
      (x, y) =>
        Number(x.role !== 'owner') - Number(y.role !== 'owner') ||
        Number(x.state !== 'active') - Number(y.state !== 'active') ||
        x.displayName.localeCompare(y.displayName),
    );
    return { accounts };
  }

  private toAccount(
    u: UserDoc,
    m: MembershipDoc,
    deviceCount: number,
    devices: { lastSeenAt: Date }[],
    block: string | null,
  ): ManagedAccount {
    const hold = activeHold(u.hold) ? holdDto(u.hold!) : null;
    const last = devices.reduce<Date | null>(
      (acc, d) => (!acc || d.lastSeenAt > acc ? d.lastSeenAt : acc),
      null,
    );
    return {
      userId: u._id,
      displayName: u.displayName,
      email: u.email,
      title: u.title,
      role: m.role,
      superAdmin: m.adminAccess?.level ?? null,
      state: accountState({ status: u.status, hold, removedAt: u.removedAt ?? null }),
      hold,
      devices: deviceCount,
      lastSeenAt: last?.toISOString() ?? null,
      manageable: !block,
      blockedReason: block,
    };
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
    const block = this.blockFor(a, m, req.action);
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
        if (u.status !== 'active') {
          if (m.role !== 'guest') {
            await this.limits.assertMemberSlot(tenantId);
            await this.billing.assertSeatAvailable(tenantId);
          }
          seats = true;
        }
        await t.users.updateOne(
          { _id: userId },
          { $set: { status: 'active', hold: null, removedAt: null } },
        );
        break;
      }
      case 'deactivate':
      case 'remove': {
        if (req.action === 'deactivate' && u.status !== 'active' && !activeHold(u.hold))
          throw new AppError('VALIDATION_FAILED', 'This account is already deactivated.');
        await t.users.updateOne(
          { _id: userId },
          {
            $set: {
              status: 'deactivated',
              hold: null,
              ...(req.action === 'remove' ? { removedAt: new Date() } : {}),
            },
          },
        );
        if (req.action === 'remove') await this.strip(tenantId, userId, m);
        await this.integrationHub.memberRemoved(tenantId, userId);
        signOut = true;
        seats = true;
        break;
      }
      case 'sign_out':
        signOut = true;
        break;
      case 'set_role': {
        if (req.role === m.role) break;
        if (req.role === 'admin') await this.limits.assertAdminSlot(tenantId);
        if (m.role === 'guest' && u.status === 'active') {
          await this.limits.assertMemberSlot(tenantId);
          await this.billing.assertSeatAvailable(tenantId);
        }
        await t.memberships.updateOne(
          { userId },
          { $set: { role: req.role, ...(req.role !== 'admin' ? { adminAccess: null } : {}) } },
        );
        fields.push({
          field: 'role',
          label: 'Role',
          before: ROLE_LABEL[m.role],
          after: ROLE_LABEL[req.role],
        });
        seats = true;
        break;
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
    await this.record(a, tenantId, userId, `member.${req.action}`, fields, u.displayName);
    await this.changed(tenantId, userId, seats);
    const by = { userId: a.kind === 'console' ? null : a.ctx.userId, name: byName };
    if ((req.action === 'suspend' || req.action === 'lock') && !u.pendingInvite)
      void this.accountMail.accessChanged(tenantId, userId, 'suspended');
    if (req.action === 'reactivate') void this.invitations.reactivated(tenantId, userId, by);
    // The old address must not be able to activate the account.
    if (req.action === 'edit' && u.pendingInvite && after!.email !== u.email)
      void this.invitations.create({ tenantId, userId, invitedBy: by, ip: a.ip });
    const m2 = (await t.memberships.findOne({ userId }))!;
    const devs = await t.devices.find({ userId, revokedAt: null }).toArray();
    return this.toAccount(after!, m2, devs.length, devs, this.blockFor(a, m2));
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
    const block = this.blockFor(a, m, 'chats');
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
    const block = this.blockFor(a, m, 'delete');
    if (block) throw forbidden(block);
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
        'A legal hold covers this person, so their account can’t be deleted. Deactivate it instead.',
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

  /** The console adds someone to a workspace; they get an invitation by email. */
  async create(a: AccountActor, tenantId: string, body: unknown): Promise<CreatedAccount> {
    if (a.kind !== 'console') throw forbidden();
    await this.assertActor(a, tenantId);
    const req = parse(ConsoleCreateMemberSchema, body);
    if (req.role !== 'guest') {
      await this.limits.assertMemberSlot(tenantId);
      await this.billing.assertSeatAvailable(tenantId);
    }
    if (req.role === 'admin') await this.limits.assertAdminSlot(tenantId);
    const t = this.db.for(tenantId);
    const owner = await t.memberships.findOne({ role: 'owner' });
    const general = owner
      ? await t.conversations.findOne({
          workspaceId: owner.workspaceId,
          kind: 'channel_public',
          name: 'general',
          deletedAt: null,
        })
      : null;
    const now = new Date();
    let user: UserDoc;
    try {
      user = await t.users.insertOne({
        email: req.email,
        passwordHash: await unusablePasswordHash(),
        displayName: req.displayName,
        title: null,
        status: 'active',
        createdAt: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError('CONFLICT', 'Someone in this workspace already uses that email.');
      throw e;
    }
    const membership = await t.memberships.insertOne({
      userId: user._id,
      workspaceId: owner?.workspaceId ?? tenantId,
      role: req.role,
      createdAt: now,
    });
    if (general && req.role !== 'guest')
      await t.conversation_members.insertOne({
        conversationId: general._id,
        userId: user._id,
        role: 'member',
        joinedAt: now,
      });
    await this.record(
      a,
      tenantId,
      user._id,
      'member.created',
      [
        { field: 'role', label: 'Role', before: null, after: ROLE_LABEL[req.role] },
        { field: 'email', label: 'Email', before: null, after: req.email },
      ],
      req.displayName,
    );
    await this.changed(tenantId, user._id, true);
    const me = await this.db
      .for(a.ctx.tenantId)
      .users.findOne({ _id: a.ctx.userId }, { projection: { displayName: 1 } });
    return {
      account: this.toAccount(user, membership, 0, [], null),
      invite: await this.invitations.create({
        tenantId,
        userId: user._id,
        invitedBy: { userId: null, name: me?.displayName ?? 'SampConnect' },
        ip: a.ip,
      }),
    };
  }

  /**
   * The console hands a workspace to someone else. The old owner stays a super admin with full
   * access, so there is never a moment without an owner.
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
      throw new AppError('VALIDATION_FAILED', 'This person already owns the workspace.');
    if (m.role === 'guest')
      throw new AppError('VALIDATION_FAILED', 'Make this guest a member first.');
    if (u.status !== 'active' || activeHold(u.hold))
      throw new AppError(
        'VALIDATION_FAILED',
        'Reactivate this person before handing them the workspace.',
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
        { field: 'owner', label: 'Workspace owner', before: oldName || null, after: u.displayName },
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

  /** Admin access, groups, feature rules: what "remove" and "delete" take away. */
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

function holdDto(h: NonNullable<UserDoc['hold']>): AccountHold {
  return { ...h, at: h.at.toISOString(), until: h.until?.toISOString() ?? null };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
