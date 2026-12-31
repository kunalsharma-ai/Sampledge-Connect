import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { MongoServerError } from 'mongodb';
import {
  AccountActionSchema,
  CONSOLE_DECISION_MESSAGE,
  ConsoleCreateAccountSchema,
  EndSessionsSchema,
  PersonRulesSchema,
  TENANT_PERMISSION_INFO,
  DeleteAccountSchema,
  DeletePersonChatsRequestSchema,
  TransferOwnershipSchema,
  accountState,
  orgRoleOf,
  tenantCan,
  type AccountAction,
  type AccountHold,
  type ConsoleAccountDetail,
  type ConsoleSession,
  type InvitedMember,
  type AllocationFieldChange,
  type DeletePersonChatsResult,
  type ManagedAccount,
  type ManagedAccounts,
  type PersonActivity,
  type PersonChatList,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { ARGON2_OPTIONS, unusablePasswordHash } from '../auth/auth.service.js';
import { activeHold, SessionService } from '../auth/session.service.js';
import { AdminService } from '../admin/admin.service.js';
import { BillingService } from '../billing/billing.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { DeviceDoc, MembershipDoc, UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { complianceStore } from '../compliance/store.js';
import { ConversationDeleteService } from '../conversations/conversation-delete.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { IntegrationHubService } from '../integration-hub/integration-hub.service.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { SocialAccounts } from '../network/social-accounts.service.js';
import { EmailKeys } from '../network/email-keys.service.js';
import { AccountMerge } from '../network/account-merge.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { CONSOLE_ACTOR, consoleContext } from '../platform/console-context.js';
import {
  WorkspaceAdminsService,
  consoleLocked,
  mayManagePeople,
} from './workspace-admins.service.js';
import { WorkspaceLimitsService } from './workspace-limits.service.js';

/** Who is acting: SampConnect's console, or someone inside the workspace. */
export type AccountActor =
  | { kind: 'console'; ctx: TenantContext; ip: string | null }
  | { kind: 'workspace'; ctx: TenantContext; ip: string | null };

/** Never for the organization itself. */
const CONSOLE_ONLY: readonly string[] = ['terminate', 'reset_two_step'];
/** What would undo a role the console fixed. */
const UNDOES_ROLE: readonly string[] = [
  'set_role',
  'suspend',
  'lock',
  'deactivate',
  'archive',
  'delete',
];

const PRIMARY_BLOCK =
  'This is the primary Super Admin. Name another one first, so the organization is never left without one.';

/**
 * Account management for both levels (docs/account-management.md): add, suspend, lock, deactivate,
 * archive, permanently delete, sign out everywhere, edit details and roles. The console can also
 * end someone's access, reset two-step verification, name a new primary Super Admin and fix a
 * decision so the organization can't undo it (docs/console-control.md). Every action ends the person's sessions where it should,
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
    private readonly invitations: InvitationsService,
    private readonly accountMail: AccountMailService,
    private readonly social: SocialAccounts,
    private readonly emailKeys: EmailKeys,
    private readonly merges: AccountMerge,
  ) {}

  // ─── who may act ──────────────────────────────────────────────────────────

  private async assertActor(a: AccountActor, tenantId: string, permanent = false) {
    if (a.kind === 'console') {
      await this.operators.assert(a.ctx, permanent ? 'orgs.delete' : 'orgs.manage');
      const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { kind: 1 } });
      // Console Admins themselves are managed in Console → Console Admins, never here.
      if (!t || t.kind === 'console') throw notFound('Organization');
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
      if (m.role === 'owner' && action && ['deactivate', 'terminate', 'delete'].includes(action))
        return PRIMARY_BLOCK;
      return null;
    }
    if (m.userId === a.ctx.userId) return 'You can’t change your own account here.';
    if (action && CONSOLE_ONLY.includes(action)) return 'Only SampConnect can do this.';
    if (action && m.roleLock && UNDOES_ROLE.includes(action)) return CONSOLE_DECISION_MESSAGE;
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
          : consoleLocked(m)
            ? CONSOLE_DECISION_MESSAGE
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
    const manage = !inside && (await this.operators.can(a.ctx, 'orgs.manage'));
    const org = inside || (await this.isOrganization(tenantId));
    return {
      accounts,
      capacity,
      can: {
        add: inside ? mayManagePeople(a.ctx, 'members.invite') : manage && org,
        assignRoles: inside ? tenantCan(a.ctx, 'admins.delegate') : manage && org,
        deleteForGood: inside
          ? this.admins.isFull(a.ctx)
          : await this.operators.can(a.ctx, 'orgs.delete'),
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
        terminated: u.terminated,
        signedIn: devices.length > 0,
      }),
      hold,
      devices: devices.filter((d) => !d.revokedAt).length,
      lastSeenAt: last?.toISOString() ?? null,
      console: {
        account: consoleLocked(m),
        role: !!m.roleLock,
        denied: m.denied ?? [],
        reason: consoleLocked(m) ? m.consoleLock!.reason || null : null,
      },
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
    const [u, found] = await Promise.all([
      t.users.findOne({ _id: userId }),
      t.memberships.findOne({ userId }),
    ]);
    if (!u || !found || u.deletedAt) throw notFound('Person');
    let m = found;
    const block = await this.blockFor(a, m, req.action);
    if (block) throw forbidden(block);
    if (req.action === 'archive' && a.kind === 'console') {
      assertReason(req.reason);
      if (m.role === 'owner') {
        await this.replacePrimary(a, tenantId, req.replacementId, req.reason);
        m = (await t.memberships.findOne({ userId }))!;
      }
    }

    const byName = await this.actorName(a);
    const fields: AllocationFieldChange[] = [];
    const state = (x: UserDoc) =>
      accountState({
        status: x.status,
        hold: activeHold(x.hold) ? holdDto(x.hold!) : null,
        removedAt: x.removedAt,
        terminated: x.terminated,
      });
    const before = state(u);
    let signOut = false;
    let seats = false;
    const console = a.kind === 'console';
    // What the console switches off, only the console switches on again.
    const keepOff = async (until: Date | null = null) => {
      if (!console) return;
      const reason = 'reason' in req ? (req.reason ?? '') : '';
      await t.memberships.updateOne(
        { userId },
        { $set: { consoleLock: { at: new Date(), byName, reason, until } } },
      );
    };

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
        await keepOff(until);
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
                terminated: null,
              },
            },
          );
        if (seats && m.role !== 'guest') await this.limits.withUserSlot(tenantId, save);
        else await save();
        if (console) await t.memberships.updateOne({ userId }, { $set: { consoleLock: null } });
        break;
      }
      case 'deactivate':
      case 'terminate':
      case 'archive': {
        if (req.action !== 'archive' && u.status !== 'active' && !activeHold(u.hold))
          throw new AppError('VALIDATION_FAILED', 'This account is already inactive.');
        if (req.action === 'terminate' && before === 'terminated')
          throw new AppError('VALIDATION_FAILED', 'This person’s access was already ended.');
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
              ...(req.action === 'terminate'
                ? { terminated: { at: new Date(), byName, reason: req.reason } }
                : {}),
            },
          },
        );
        await keepOff();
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
        if (console) return this.consoleRole(a, tenantId, u, m, req);
        await this.admins.assign(a.ctx, userId, req.assign);
        if (m.role === 'guest') void this.billing.syncSeats(tenantId);
        return this.one(a, tenantId, userId);
      }
      case 'reset_two_step':
        if (!u.mfa) throw new AppError('VALIDATION_FAILED', 'Two-step verification isn’t set up.');
        await t.users.updateOne({ _id: userId }, { $set: { mfa: null } });
        fields.push({ field: 'mfa', label: 'Two-step verification', before: 'On', after: 'Off' });
        signOut = true;
        break;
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
        if (req.department !== undefined && (req.department || null) !== (u.department ?? null)) {
          set.department = req.department || null;
          fields.push({
            field: 'department',
            label: 'Department',
            before: u.department ?? null,
            after: req.department || null,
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
    if (after!.status !== u.status)
      await this.social.setOff(tenantId, userId, after!.status !== 'active');
    const now = state(after!);
    if (before !== now)
      fields.unshift({ field: 'state', label: 'Account', before: cap(before), after: cap(now) });
    if ('reason' in req && req.reason)
      fields.push({ field: 'reason', label: 'Reason', before: null, after: req.reason });
    const action = req.action === 'reactivate' && before === 'archived' ? 'restore' : req.action;
    await this.record(a, tenantId, userId, `member.${action}`, fields, u.displayName);
    await this.changed(tenantId, userId, seats);
    const by = { userId: a.kind === 'console' ? null : a.ctx.userId, name: byName };
    if ((req.action === 'suspend' || req.action === 'lock') && !u.pendingInvite)
      void this.accountMail.accessChanged(tenantId, userId, 'suspended');
    if (req.action === 'reactivate') void this.invitations.reactivated(tenantId, userId, by);
    // The old address must not be able to activate the account.
    if (req.action === 'edit' && u.pendingInvite && after!.email !== u.email)
      void this.invitations.create({ tenantId, userId, invitedBy: by, ip: a.ip });
    return this.one(a, tenantId, userId);
  }

  /**
   * GET /v1/platform/orgs/:tenantId/accounts/:userId: one account of anyone, found from the
   * console's Users search, with who could take over when it is the primary Super Admin.
   */
  async consoleDetail(
    a: AccountActor,
    tenantId: string,
    userId: string,
  ): Promise<ConsoleAccountDetail> {
    if (a.kind !== 'console') throw forbidden();
    await this.assertActor(a, tenantId);
    const t = this.db.for(tenantId);
    const [u, m] = await Promise.all([
      t.users.findOne({ _id: userId }, { projection: { deletedAt: 1 } }),
      t.memberships.findOne({ userId }),
    ]);
    if (!u || !m || u.deletedAt) throw notFound('Person');
    const personal = await this.social.isNetwork(tenantId);
    return {
      account: await this.one(a, tenantId, userId),
      personal,
      socialSideOf: personal
        ? ((await this.social.workAccountsOf([userId])).get(userId) ?? null)
        : null,
      canErase: await this.operators.can(a.ctx, 'orgs.delete'),
      onHold: await this.onHold(await this.sides(tenantId, userId)),
      replacements:
        m.role === 'owner'
          ? (await this.list(a, tenantId)).accounts
              .filter((x) => !x.primary && x.role !== 'guest' && x.state === 'active')
              .map((x) => ({
                userId: x.userId,
                displayName: x.displayName,
                email: x.email,
                role: x.role,
              }))
          : [],
    };
  }

  /** Deleting the primary Super Admin hands the role over first, in the same step. */
  private async replacePrimary(
    a: AccountActor,
    tenantId: string,
    replacementId: string | undefined,
    reason: string,
  ) {
    if (!replacementId)
      throw new AppError(
        'CONFLICT',
        'This is the primary Super Admin. Choose who takes over, so the organization is never left without one.',
        { reason: 'replacement_required' },
      );
    await this.transferOwnership(a, tenantId, { userId: replacementId, reason, lock: false });
  }

  /** The account and, for a work account, the Social identity that goes with it. */
  private async sides(tenantId: string, userId: string) {
    const social = await this.social.identityOf(tenantId, userId);
    return {
      social,
      all: [
        { tenantId, userId },
        ...(social && social !== userId
          ? [{ tenantId: await this.social.networkId(), userId: social }]
          : []),
      ],
    };
  }

  /** Legal holds keep a person's records (docs/compliance.md). */
  private async onHold({ all }: { all: { tenantId: string; userId: string }[] }) {
    for (const x of all) {
      const holds = await complianceStore(this.db, x.tenantId)
        .holds.find({ status: 'active' })
        .toArray();
      if (holds.some((h) => h.scope.all || h.scope.userIds.includes(x.userId))) return true;
    }
    return false;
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
    if (a.kind === 'console') assertReason(req.reason);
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
    const sides = await this.sides(tenantId, userId);
    if (await this.onHold(sides))
      throw new AppError(
        'CONFLICT',
        'A legal hold covers this person, so their account can’t be deleted. It stays in the archive.',
        { reason: 'legal_hold' },
      );

    await this.signOutEverywhere(tenantId, userId);
    await this.strip(tenantId, userId, m);
    await this.integrationHub.memberRemoved(tenantId, userId);
    if (sides.social) {
      const net = await this.social.networkId();
      if (sides.social !== userId) await this.signOutEverywhere(net, sides.social);
      await this.social.erase(sides.social);
      if (sides.social !== userId) await this.eraseUser(net, sides.social);
    }
    await this.social.unlink(tenantId, userId);
    await this.eraseUser(tenantId, userId);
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

  /** A member of MADP's panels deletes their own account in the Network (docs/panel-network.md). */
  async eraseMember(userId: string): Promise<void> {
    const net = await this.social.networkId();
    await this.signOutEverywhere(net, userId);
    await this.social.erase(userId);
    await this.eraseUser(net, userId);
    await this.changed(net, userId, false);
  }

  /** Whether a legal hold keeps this Network account from being deleted. */
  async memberOnHold(userId: string): Promise<boolean> {
    return this.onHold({ all: [{ tenantId: await this.social.networkId(), userId }] });
  }

  /** The account row stays as an empty "Deleted user", so old messages and records still resolve. */
  private async eraseUser(tenantId: string, userId: string) {
    const t = this.db.for(tenantId);
    const u = await t.users.findOne({ _id: userId });
    if (!u) return;
    const mine = { tenantId, userId };
    await Promise.all([
      t.user_avatars.deleteMany({ userId, conversationId: { $in: [null] } } as never),
      t.user_characters.deleteMany({ userId }),
      t.shown_avatars.deleteMany({ userId }),
      t.shown_avatar_likes.deleteMany({ userId }),
      // Otherwise the same Google or other account could never sign up again.
      this.db.socialIdentities.deleteMany(mine),
      // What they learned and saved is about them alone (docs/learning-hub.md → Yours).
      this.db.learning.me.deleteOne({ _id: userId }),
      this.db.learning.rounds.deleteMany({ owner: userId }),
      this.db.learning.reading.deleteMany({ owner: userId }),
      this.db.learning.notes.deleteMany({ owner: userId }),
      this.db.learning.lists.deleteMany({ owner: userId }),
      this.db.learning.reports.updateMany({ userId }, { $set: { userId: '' } }),
      this.db.languageUniverse.me.deleteOne({ _id: userId }),
      this.db.languageUniverse.cards.deleteMany({ owner: userId }),
      this.db.languageUniverse.rounds.deleteMany({ owner: userId }),
      this.db.languageUniverse.reports.updateMany({ owner: userId }, { $set: { owner: '' } }),
      this.db.raw.collection('account_invitations').deleteMany(mine),
    ]);
    const now = new Date();
    const kept = {
      displayName: 'Deleted user',
      email: `deleted+${userId}@deleted.invalid`,
      passwordHash: await argon2.hash(randomBytes(32).toString('base64url'), ARGON2_OPTIONS),
      passwordUnset: true,
      title: null,
      status: 'deactivated' as const,
      removedAt: now,
      deletedAt: now,
    };
    // Everything else on the row is about the person, whatever profile fields exist by now.
    const gone = Object.keys(u).filter(
      (k) => !(k in kept) && !['_id', 'tenantId', 'createdAt'].includes(k),
    );
    await t.users.updateOne({ _id: userId }, {
      $set: kept,
      ...(gone.length ? { $unset: Object.fromEntries(gone.map((k) => [k, ''])) } : {}),
    } as never);
    await t.memberships.deleteMany({ userId });
    // The mailbox is free for a new account.
    await this.emailKeys.release(userId);
    // Accounts that were joined into this one go with it, and so does the record to undo that.
    for (const id of await this.merges.forget(userId)) await this.eraseUser(tenantId, id);
  }

  // ─── console only ─────────────────────────────────────────────────────────

  private async isOrganization(tenantId: string) {
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { kind: 1 } });
    return !!t && t.kind !== 'network' && t.kind !== 'console';
  }

  /** Personal accounts (SampConnect Network) have no roles or Super Admins. */
  private async assertOrganization(tenantId: string) {
    if (!(await this.isOrganization(tenantId)))
      throw new AppError('VALIDATION_FAILED', 'Personal accounts don’t have organization roles.');
  }

  /** The console adds someone with any role; they get an invitation to choose a password. */
  async create(a: AccountActor, tenantId: string, body: unknown): Promise<InvitedMember> {
    if (a.kind !== 'console') throw forbidden();
    await this.assertActor(a, tenantId);
    await this.assertOrganization(tenantId);
    const req = parse(ConsoleCreateAccountSchema, body);
    const t = this.db.for(tenantId);
    const ctx = await consoleContext(this.db, tenantId);
    const role = await this.admins.resolveRole(ctx, req.assign, null);
    const byName = await this.actorName(a);
    const now = new Date();
    const user = await this.limits.withUserSlot(tenantId, async () => {
      let u;
      try {
        u = await t.users.insertOne({
          email: req.email,
          passwordHash: await unusablePasswordHash(),
          displayName: req.displayName,
          title: req.title || null,
          ...(req.department ? { department: req.department } : {}),
          status: 'active',
          createdAt: now,
        });
      } catch (e) {
        if (e instanceof MongoServerError && e.code === 11000)
          throw new AppError('CONFLICT', 'Someone in this organization already uses that email.');
        throw e;
      }
      await t.memberships.insertOne({
        userId: u._id,
        workspaceId: ctx.workspaceId,
        ...role,
        ...(req.lockRole ? { roleLock: { at: now, byName } } : {}),
        createdAt: now,
      });
      return u;
    });
    // New people join #general, like anyone the organization adds.
    const general = await t.conversations.findOne({
      workspaceId: ctx.workspaceId,
      kind: 'channel_public',
      name: 'general',
      deletedAt: null,
    });
    if (general)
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
        { field: 'role', label: 'Role', before: null, after: this.admins.describeRole(role) },
        ...(req.lockRole ? [lockField(false, true)] : []),
        ...reasonField(req.reason),
      ],
      user.displayName,
    );
    await this.changed(tenantId, user._id, true);
    const invite = await this.invitations.create({
      tenantId,
      userId: user._id,
      invitedBy: { userId: null, name: byName },
      ip: a.ip,
    });
    return {
      userId: user._id,
      displayName: user.displayName,
      email: user.email,
      role: role.role,
      title: user.title,
      status: user.status,
      invite,
    } as InvitedMember;
  }

  /** The console gives a role: the same rules as inside, except nothing there can undo it. */
  private async consoleRole(
    a: AccountActor,
    tenantId: string,
    u: UserDoc,
    m: MembershipDoc,
    req: Extract<AccountAction, { action: 'set_role' }>,
  ): Promise<ManagedAccount> {
    await this.assertOrganization(tenantId);
    const lock = req.lock ?? true;
    const t = this.db.for(tenantId);
    const before = this.admins.describeRole(m);
    await this.admins.assign(await consoleContext(this.db, tenantId), u._id, req.assign);
    await t.memberships.updateOne(
      { userId: u._id },
      { $set: { roleLock: lock ? { at: new Date(), byName: await this.actorName(a) } : null } },
    );
    if (m.role === 'guest') void this.billing.syncSeats(tenantId);
    const after = await t.memberships.findOne({ userId: u._id });
    // `assign` already wrote the organization's own log.
    await this.recordConsole(a, tenantId, u._id, 'member.set_role', u.displayName, [
      { field: 'role', label: 'Role', before, after: this.admins.describeRole(after!) },
      ...(!!m.roleLock !== lock ? [lockField(!!m.roleLock, lock)] : []),
      ...reasonField(req.reason),
    ]);
    await this.changed(tenantId, u._id, false);
    return this.one(a, tenantId, u._id);
  }

  /** Permissions one person never has, and whether the organization may change their role. */
  async setRules(a: AccountActor, tenantId: string, userId: string, body: unknown) {
    if (a.kind !== 'console') throw forbidden();
    await this.assertActor(a, tenantId);
    await this.assertOrganization(tenantId);
    const req = parse(PersonRulesSchema, body);
    const t = this.db.for(tenantId);
    const [u, m] = await Promise.all([
      t.users.findOne({ _id: userId }),
      t.memberships.findOne({ userId }),
    ]);
    if (!u || !m || u.deletedAt) throw notFound('Person');
    const denied = [...new Set(req.denied)];
    const names = (list: readonly (keyof typeof TENANT_PERMISSION_INFO)[]) =>
      list.map((p) => TENANT_PERMISSION_INFO[p].label).join(', ') || null;
    const fields: AllocationFieldChange[] = [];
    if (names(m.denied ?? []) !== names(denied))
      fields.push({
        field: 'denied',
        label: 'Not allowed',
        before: names(m.denied ?? []),
        after: names(denied),
      });
    if (!!m.roleLock !== req.lockRole) fields.push(lockField(!!m.roleLock, req.lockRole));
    if (fields.length) {
      await t.memberships.updateOne(
        { userId },
        {
          $set: {
            denied: denied.length ? denied : null,
            roleLock: req.lockRole
              ? (m.roleLock ?? { at: new Date(), byName: await this.actorName(a) })
              : null,
          },
        },
      );
      await this.record(
        a,
        tenantId,
        userId,
        'member.rules_changed',
        [...fields, ...reasonField(req.reason)],
        u.displayName,
      );
      await this.changed(tenantId, userId, false);
    }
    return this.one(a, tenantId, userId);
  }

  /** Where one person is signed in now. */
  async sessionsOf(a: AccountActor, tenantId: string, userId: string): Promise<ConsoleSession[]> {
    await this.assertActor(a, tenantId);
    const t = this.db.for(tenantId);
    const u = await t.users.findOne({ _id: userId }, { projection: { displayName: 1, email: 1 } });
    if (!u) throw notFound('Person');
    const rows = await t.devices
      .find({ userId, revokedAt: null }, { sort: { lastSeenAt: -1 }, limit: 100 })
      .toArray();
    return rows.map((d) => sessionDto(d, u.displayName, u.email));
  }

  /** Ends one session of anyone in the organization. */
  async endSession(a: AccountActor, tenantId: string, sessionId: string, body: unknown) {
    if (a.kind !== 'console') throw forbidden();
    await this.assertActor(a, tenantId);
    const { reason } = parse(EndSessionsSchema, body ?? {});
    const t = this.db.for(tenantId);
    const d = await t.devices.findOne({ _id: sessionId, revokedAt: null });
    if (!d) throw notFound('Session');
    const u = await t.users.findOne({ _id: d.userId }, { projection: { displayName: 1 } });
    await this.sessions.revoke(tenantId, sessionId, 'admin_revoked');
    this.realtime.disconnectSession(tenantId, d.userId, sessionId);
    const metadata = {
      name: u?.displayName ?? '',
      fields: [
        { field: 'session', label: 'Session', before: d.name, after: 'Ended' },
        ...reasonField(reason),
      ],
    };
    await this.platformAudit.record({
      ctx: a.ctx,
      action: 'platform.org_session_ended',
      tenantId,
      target: { type: 'person', id: d.userId, label: u?.displayName ?? 'Former member' },
      metadata,
      ip: a.ip,
      orgAction: 'tenant.session_ended_by_platform',
    });
    return { ended: true as const };
  }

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
    await this.assertOrganization(tenantId);
    const now = new Date();
    await t.memberships.updateOne(
      { userId: req.userId },
      {
        $set: {
          role: 'owner',
          adminAccess: null,
          roleLock: req.lock ? { at: now, byName: await this.actorName(a) } : null,
        },
      },
    );
    if (old)
      await t.memberships.updateOne(
        { userId: old.userId },
        {
          $set: {
            role: 'admin',
            adminAccess: {
              level: 'full',
              permissions: [],
              grantedBy: CONSOLE_ACTOR,
              grantedAt: now,
            },
            roleLock: null,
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
    // Personal accounts share one space: only the people around someone hear about them
    // (SocialAccounts), never everybody on SampConnect.
    if (!(await this.social.isNetwork(tenantId))) {
      if (seats) void this.billing.syncSeats(tenantId);
      this.realtime.toTenant(tenantId, 'directory:updated', { userId });
      this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'access' });
    }
    this.realtime.toPlatform('platform:changed', { area: 'orgs', tenantId });
  }

  /** Inside the organization the console is always "SampConnect"; who it was is in our log. */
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
      await this.recordConsole(a, tenantId, userId, action, name, fields);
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

  /** The console's own log only. */
  private async recordConsole(
    a: AccountActor,
    tenantId: string,
    userId: string,
    action: string,
    name: string,
    fields: AllocationFieldChange[],
  ) {
    const tenant = await this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } });
    await this.platformAudit.record({
      ctx: a.ctx,
      action: `platform.${action.replace('.', '_')}`,
      tenantId,
      target: { type: 'person', id: userId, label: `${name} (${tenant?.name ?? tenantId})` },
      metadata: { fields, name },
      ip: a.ip,
    });
  }
}

/** Deleting from the console always says why (docs/console-control.md). */
function assertReason(reason: string) {
  if (reason.length < 3)
    throw new AppError(
      'VALIDATION_FAILED',
      'Say why, in a few words. It is kept in the audit log.',
    );
}

const reasonField = (reason: string | undefined): AllocationFieldChange[] =>
  reason ? [{ field: 'reason', label: 'Reason', before: null, after: reason }] : [];

const lockField = (before: boolean, after: boolean): AllocationFieldChange => ({
  field: 'roleLock',
  label: 'Role can only be changed by SampConnect',
  before: before ? 'Yes' : 'No',
  after: after ? 'Yes' : 'No',
});

export function sessionDto(d: DeviceDoc, userName: string, email: string): ConsoleSession {
  return {
    sessionId: d._id,
    userId: d.userId,
    userName,
    email,
    device: d.name,
    platform: d.platform,
    signInMethod: d.signInMethod ?? null,
    createdAt: d.createdAt.toISOString(),
    lastSeenAt: d.lastSeenAt.toISOString(),
  };
}

type DeviceSeen = { lastSeenAt: Date; revokedAt?: Date | null };

function holdDto(h: NonNullable<UserDoc['hold']>): AccountHold {
  return { ...h, at: h.at.toISOString(), until: h.until?.toISOString() ?? null };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
