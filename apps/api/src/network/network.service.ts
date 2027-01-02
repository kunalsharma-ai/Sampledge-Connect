import { StreaksService } from '../streaks/streaks.service.js';
import { Inject, Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { MongoServerError } from 'mongodb';
import {
  audienceSees,
  shortName,
  type MutualConnectionsPage,
  type RequestHistory,
  type ProfilePeopleKind,
  type ProfilePeopleList,
  CreateNetworkInviteSchema,
  DEFAULT_NETWORK_PRIVACY,
  MAX_WITHDRAWALS,
  LinkNetworkRequestSchema,
  NetworkSearchQuerySchema,
  NetworkSignupRequestSchema,
  RespondConnectionRequestSchema,
  SendConnectionRequestSchema,
  SetCircleSchema,
  NetworkLookSchema,
  UpdateNetworkProfileSchema,
  inviteMessages,
  type Connection,
  type NetworkColleague,
  type InviteJoin,
  type PersonalInvite,
  type ConnectionRequest,
  type MyNetworkProfile,
  type NetworkChangedEvent,
  type NetworkInvite,
  type NetworkInvitePreview,
  type NetworkLinkStatus,
  type NetworkPerson,
  type NetworkPrivacy,
  type NetworkProfile,
  type PersonWithRelationship,
  type Relationship,
  type Session,
  toE164,
  ClaimPersonalNetworkSchema,
  readNotificationPrefs,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  NetworkInviteDoc,
  NetworkProfileDoc,
  NetworkRequestDoc,
} from '../database/documents.js';
import { TenantDb, newId, type ScopedDb } from '../database/tenant-db.js';
import { connectInviteMail } from '../mail/account-mail.js';
import { MailerService } from '../mail/mailer.service.js';
import { AuditService } from '../audit/audit.service.js';
import { ARGON2_OPTIONS, toUserSummary, type RequestMeta } from '../auth/auth.service.js';
import { SessionService } from '../auth/session.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { InsightsService } from '../insights/insights.service.js';
import * as insight from '../insights/insight-events.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { sendSms } from '../integration-settings/sms.js';
import { NetworkTenant } from './network-tenant.js';
import { SAMPCONNECT_BRAND, renderMail } from '../mail/layout.js';
import { EmailKeys, type EmailKeyDoc } from './email-keys.service.js';
import { AccountMerge } from './account-merge.service.js';
import { NetworkPolicyService } from './network-policy.service.js';
import { NetworkGate, closedReason } from './network-gate.js';
import { SafetyService } from '../safety/safety.service.js';
import {
  DiscoveryIndexer,
  OUTSIDER,
  STRANGER,
  toPerson,
  type ViewerRelation,
  withPick,
} from './discovery-index.js';
import { NetworkSettingsService } from './network-settings.service.js';
import { PanelAccess } from '../panel-network/panel-access.js';
import { ReadyLinesService } from '../ready-lines/ready-lines.service.js';
import { AppSwitches } from '../system/app-switches.service.js';

const AVATAR_COLORS = ['#5B8CFF', '#8B5CF6', '#0D9488', '#D97706', '#DB2777', '#059669', '#2563EB'];
/**
 * Work identities never sign in with a password. One hash of a secret nobody keeps serves all of
 * them, so listing a whole organization doesn't cost a slow hash per person.
 */
let noPassword: Promise<string> | null = null;
const unusablePassword = () =>
  (noPassword ??= argon2.hash(randomBytes(32).toString('base64url'), ARGON2_OPTIONS));

export const colorFor = (id: string) =>
  AVATAR_COLORS[parseInt(id.slice(-4), 16) % AVATAR_COLORS.length] ?? AVATAR_COLORS[0]!;

const sha256 = (s: string) => createHash('sha256').update(s).digest('base64url');
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pairKey = (a: string, b: string) => [a, b].sort().join(':');
const INVITE_DAYS = 30;
const DAY_MS = 86_400_000;
const SELF: ViewerRelation = { self: true, connection: true, following: true };
const MUTUAL_PAGE = 30;
/** Muted people, and restricted ones. */
const MAX_QUIET = 200;

export { toPerson };

/** Words that went with a request, on their way into the chat (ready-lines/request-greetings). */
export interface RequestGreeting {
  key: string;
  fromUserId: string;
  toUserId: string;
  text: string;
}

/**
 * Identity, people search, connection requests, follows, blocks, reports and invites.
 * Statuses and communities have their own services. Every mutation is idempotent
 * (clientActionId or a natural key) and tells all affected devices with `network:changed`.
 */
@Injectable()
export class NetworkService {
  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly safety: SafetyService,
    private readonly policy: NetworkPolicyService,
    private readonly gate: NetworkGate,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
    private readonly realtime: RealtimePublisher,
    private readonly settings: IntegrationSettingsService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly notifications: NotificationsService,
    private readonly insights: InsightsService,
    private readonly indexer: DiscoveryIndexer,
    private readonly streaks: StreaksService,
    private readonly mailer: MailerService,
    private readonly panel: PanelAccess,
    private readonly console: NetworkSettingsService,
    private readonly ready: ReadyLinesService,
    private readonly emails: EmailKeys,
    private readonly merger: AccountMerge,
    private readonly switches: AppSwitches,
  ) {}

  private greeted: (g: RequestGreeting) => Promise<void> = async () => undefined;
  /** Called when a request with words is accepted (chats depend on this service, not it on them). */
  onGreeting(f: (g: RequestGreeting) => Promise<void>) {
    this.greeted = f;
  }

  // ─── helpers ────────────────────────────────────────────────────────────────

  get webBase(): string {
    return (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  }

  async net(): Promise<ScopedDb> {
    return this.network.scoped();
  }

  async ids() {
    return this.network.get();
  }

  async isNetworkTenant(tenantId: string) {
    return this.network.isNetwork(tenantId);
  }

  /** Only network sessions may call network-side endpoints. */
  async assertNetwork(ctx: TenantContext): Promise<ScopedDb> {
    if (!(await this.network.isNetwork(ctx.tenantId)))
      throw forbidden('Open SampConnect Network to do this');
    return this.net();
  }

  async profileOf(userId: string): Promise<NetworkProfileDoc | null> {
    return (await this.net()).network_profiles.findOne({ userId });
  }

  async requireProfile(userId: string): Promise<NetworkProfileDoc> {
    const p = await this.profileOf(userId);
    if (!p) throw notFound('Person');
    return p;
  }

  /** A network event in someone's notification inbox (issue #143). Never fails the action. */
  private async notify(
    userId: string,
    kind:
      | 'request'
      | 'connected'
      | 'request_cancelled'
      | 'connection_removed'
      | 'follow'
      | 'follow_request'
      | 'follow_accepted',
    actor: NetworkProfileDoc,
    targetId: string,
    preview: string,
  ) {
    const on = (await this.console.current()).notifications;
    if (
      (kind === 'request' && !on.request) ||
      (kind === 'connected' && !on.accepted) ||
      (kind === 'request_cancelled' && !on.cancelled) ||
      (kind === 'connection_removed' && !on.removed)
    )
      return;
    const push = {
      request: preview ? `Wants to connect: ${preview}` : 'Wants to connect with you',
      connected: 'Accepted your connection request',
      request_cancelled: 'Withdrew their connection request',
      connection_removed: 'Removed you as a connection',
      follow: 'Started following you',
      follow_request: 'Asked to follow you',
      follow_accepted: 'Accepted your follow request',
    }[kind];
    await this.notifications
      .notifyNetwork(
        await this.network.id(),
        userId,
        kind,
        // The name and photo in the notification follow their privacy too.
        toPerson(
          actor,
          kind === 'connected' ? { ...STRANGER, connection: true } : STRANGER,
          userId,
        ),
        targetId,
        preview,
        push,
      )
      .catch(() => undefined);
  }

  /**
   * Recomputes the photo a network profile shows after either of its accounts changed theirs:
   * the network account's own photo, else the organization photo (issue #143). Called with the
   * account that changed (an organization account or the network one). Returns the photo, or
   * undefined when there is no network profile.
   */
  async syncAvatar(tenantId: string, userId: string): Promise<string | null | undefined> {
    const netId = await this.network.id();
    const net = await this.net();
    const profile =
      tenantId === netId
        ? await net.network_profiles.findOne({ userId })
        : await net.network_profiles.findOne({ homeTenantId: tenantId, homeUserId: userId });
    if (!profile) return undefined;
    const own = await net.users.findOne({ _id: profile.userId }, { projection: { avatarKey: 1 } });
    const home =
      !own?.avatarKey && profile.homeTenantId && profile.homeUserId
        ? await this.db
            .for(profile.homeTenantId)
            .users.findOne({ _id: profile.homeUserId }, { projection: { avatarKey: 1 } })
        : null;
    const linked = home?.avatarKey ? `/v1/avatars/${profile.homeTenantId}/${home.avatarKey}` : null;
    const avatarUrl = own?.avatarKey ? `/v1/avatars/${netId}/${own.avatarKey}` : linked;
    if (profile.avatarUrl === avatarUrl) return avatarUrl;
    await net.network_profiles.updateOne(
      { _id: profile._id },
      { $set: { avatarUrl, updatedAt: new Date() } },
    );
    // Network chats, people lists and the session show it too.
    await net.users.updateOne({ _id: profile.userId }, { $set: { linkedAvatarUrl: linked } });
    this.realtime.toTenant(netId, 'directory:updated', { userId: profile.userId });
    // Everyone who shows this person: their own devices, connections and followers.
    const [conns, followers] = await Promise.all([
      net.network_connections
        .find({ userId: profile.userId }, { projection: { otherUserId: 1 }, limit: 5000 })
        .toArray(),
      net.network_follows
        .find(
          { targetType: 'user', targetId: profile.userId },
          { projection: { followerId: 1 }, limit: 5000 },
        )
        .toArray(),
    ]);
    const others = [...conns.map((c) => c.otherUserId), ...followers.map((f) => f.followerId)];
    await this.changed([profile.userId], { scope: 'profile' });
    for (const scope of ['connections', 'statuses'] as const)
      await this.changed([profile.userId, ...others], { scope });
    return avatarUrl;
  }

  /** Tell every device of these people that `scope` changed. */
  async changed(userIds: string[], e: NetworkChangedEvent) {
    const tenantId = await this.network.id();
    for (const id of new Set(userIds)) this.realtime.toUser(tenantId, id, 'network:changed', e);
  }

  /** Runs a mutation once per clientActionId; a replay returns the first result. */
  async once<T>(ctx: TenantContext, clientActionId: string, fn: () => Promise<T>): Promise<T> {
    const net = await this.net();
    const prior = await net.network_actions.findOne({ userId: ctx.userId, clientActionId });
    if (prior) return prior.result as T;
    const result = await fn();
    await net.network_actions
      .insertOne({
        userId: ctx.userId,
        clientActionId,
        result: JSON.parse(JSON.stringify(result ?? null)),
        createdAt: new Date(),
      })
      .catch((e) => {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      });
    return result;
  }

  async auditBoth(
    actor: NetworkProfileDoc,
    action: string,
    target: { type: string; id: string } | null,
    metadata: Record<string, unknown> = {},
  ) {
    const netId = await this.network.id();
    await this.audit.record({ tenantId: netId, actorId: actor.userId, action, target, metadata });
    // The organization sees that its member acted on the network, never the content.
    if (actor.homeTenantId && actor.homeUserId)
      await this.audit.record({
        tenantId: actor.homeTenantId,
        actorId: actor.homeUserId,
        action,
        target,
        metadata: { ...metadata, network: true },
      });
  }

  async uniqueHandle(net: ScopedDb, base: string): Promise<string> {
    let root = base
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^[^a-z]+/, '')
      .slice(0, 22)
      // After the cut: a long name cut at a space ended in a dot, which no Connect ID may.
      .replace(/\.+$/, '');
    if (root.length < 3) root = `user${root}`;
    for (let i = 0; i < 20; i++) {
      const candidate = i === 0 ? root : `${root}.${Math.floor(1000 + Math.random() * 9000)}`;
      if (!(await net.network_profiles.findOne({ handle: candidate }))) return candidate;
    }
    return `${root}.${randomBytes(3).toString('hex')}`.replace(/[^a-z0-9.]/g, '');
  }

  private async assertHandleFree(net: ScopedDb, handle: string, self?: string) {
    const taken = await net.network_profiles.findOne({ handle });
    if (taken && taken.userId !== self) throw new AppError('CONFLICT', 'That Connect ID is taken');
  }

  // ─── work account ↔ network identity ───────────────────────────────────────

  async linkStatus(ctx: TenantContext): Promise<NetworkLinkStatus> {
    if (await this.network.isNetwork(ctx.tenantId))
      return {
        allowed: true,
        reason: null,
        linked: true,
        handle: (await this.profileOf(ctx.userId))?.handle ?? null,
        section: await this.console.section(await this.profileOf(ctx.userId)),
      };
    const net = await this.net();
    const linked = await net.network_profiles.findOne({
      homeTenantId: ctx.tenantId,
      homeUserId: ctx.userId,
    });
    // Switched off in the console or suspended: say so instead of offering a Join that can't work.
    const reason =
      (await this.notForMembers(ctx)) ??
      (linked && !(await this.wronglyOff(net, linked)) ? closedReason(linked) : null);
    return {
      allowed: !reason,
      reason,
      linked: !!linked,
      handle: linked?.handle ?? null,
      listing: await this.listing(ctx.tenantId, ctx.userId),
      section: await this.console.section({
        homeTenantId: ctx.tenantId,
        homeUserId: ctx.userId,
      }),
    };
  }

  /** Why the organization's own rules keep this person out, or null. */
  private async notForMembers(ctx: TenantContext): Promise<string | null> {
    if (ctx.role === 'guest') return 'Guests of an organization cannot use SampConnect Network';
    return (await this.policy.get(ctx.tenantId)).enabled
      ? null
      : 'Your organization turned off external connections';
  }

  /** Still marked off although the account is active again (a restore that was cut short). */
  private async wronglyOff(net: ScopedDb, p: NetworkProfileDoc): Promise<boolean> {
    if (!p.accountOff) return false;
    const u = await net.users.findOne({ _id: p.userId }, { projection: { status: 1 } });
    return u?.status === 'active';
  }

  /**
   * Exchanges an organization session for a network session on the same device, creating the
   * network identity on first use. The organization token itself never works in the network.
   */
  async link(ctx: TenantContext, input: unknown, meta: RequestMeta): Promise<Session> {
    if (await this.network.isNetwork(ctx.tenantId))
      throw forbidden('Already in SampConnect Network');
    const req = parse(LinkNetworkRequestSchema, input);
    const refused = await this.notForMembers(ctx);
    if (refused) throw forbidden(refused);
    const profile = await this.ensureIdentity(ctx.tenantId, ctx.userId, req.handle);
    const { tenantId: netId, workspaceId } = await this.network.get();
    const net = await this.net();
    // Made earlier only so colleagues could find them: opening it themselves gives the usual
    // privacy (unless their organization lists members and they opted out, kept as it was).
    if (profile.colleaguesOnly) {
      const optedOut = (await this.listing(ctx.tenantId, ctx.userId)).optedOut;
      profile.privacy = optedOut ? profile.privacy : await this.startingPrivacy(profile.privacy);
      await net.network_profiles.updateOne(
        { _id: profile._id },
        {
          $set: { privacy: profile.privacy, updatedAt: new Date() },
          $unset: { colleaguesOnly: '' },
        },
      );
      await this.indexer.reindex(profile.userId);
    }
    // No console button could lift that mark, so opening it does.
    if (await this.wronglyOff(net, profile)) {
      await net.network_profiles.updateOne(
        { _id: profile._id, accountOff: true },
        { $set: { suspendedAt: null, suspendedReason: '', accountOff: false } },
      );
      this.gate.forget(profile.userId);
      Object.assign(profile, { suspendedAt: null, accountOff: false });
    }
    const closed = closedReason(profile);
    if (closed) throw forbidden(closed);
    // Pick up the organization profile photo (first link, or changed since).
    profile.avatarUrl = (await this.syncAvatar(ctx.tenantId, ctx.userId)) ?? profile.avatarUrl;
    // Opened from a Sampledge sign-in: ends with it (docs/sampledge-account.md).
    const from = await this.db
      .for(ctx.tenantId)
      .devices.findOne({ _id: ctx.sessionId }, { projection: { idp: 1 } });
    const issued = await this.sessions.create({
      tenantId: netId,
      userId: profile.userId,
      role: 'guest',
      device: req.device,
      ...(from?.idp ? { idp: from.idp } : {}),
      continues: true,
    });
    await this.audit.record({
      tenantId: netId,
      actorId: profile.userId,
      action: 'auth.login',
      target: { type: 'device', id: issued.sessionId },
      metadata: { method: 'organization-link' },
      ...meta,
    });
    const netUser = (await net.users.findOne({ _id: profile.userId }))!;
    const summary = toUserSummary(netUser, 'guest');
    return {
      ...issued,
      user: (() => {
        const self = toUserSummary(netUser, 'guest', { self: true });
        return { ...self, avatarUrl: self.avatarUrl ?? profile.avatarUrl ?? null };
      })(),
      tenant: {
        tenantId: netId,
        slug: (await this.db.tenants.findOne({ _id: netId }))!.slug,
        name: 'SampConnect Network',
      },
      workspaceId,
    };
  }

  /**
   * Uses a personal SampConnect Network account the person already had as this work account's
   * Network identity, so their connections, chats, communities, posts and settings come along.
   * Proof is the personal account's own email and password (never a matching email alone). Allowed
   * only while the work account has no Network identity of its own, or one with no connections,
   * requests, follows, chats, communities or status updates. Nothing of the personal account is
   * changed or copied.
   */
  async claimPersonal(ctx: TenantContext, input: unknown, meta: RequestMeta): Promise<Session> {
    if (await this.network.isNetwork(ctx.tenantId))
      throw forbidden('Already in SampConnect Network');
    const req = parse(ClaimPersonalNetworkSchema, input);
    await this.rateLimit.consume('login_ip', meta.ip ?? 'unknown');
    await this.rateLimit.assertNotBlocked('login_account', `network:${req.email}`);
    const refused = await this.notForMembers(ctx);
    if (refused) throw forbidden(refused);
    const net = await this.net();
    const wrong = async () => {
      await this.rateLimit.penalize('login_account', `network:${req.email}`);
      return new AppError(
        'UNAUTHENTICATED',
        'That email and password do not match a personal SampConnect account',
      );
    };
    const personalUser = await net.users.findOne({ email: req.email });
    const personal = personalUser
      ? await net.network_profiles.findOne({ userId: personalUser._id })
      : null;
    if (
      !personalUser ||
      !personal ||
      personal.kind !== 'personal' ||
      personalUser.status !== 'active' ||
      !(await argon2.verify(personalUser.passwordHash, req.password).catch(() => false))
    )
      throw await wrong();
    await this.rateLimit.clear('login_account', `network:${req.email}`);
    if (personal.homeTenantId && personal.homeUserId) {
      if (personal.homeTenantId === ctx.tenantId && personal.homeUserId === ctx.userId)
        return this.link(ctx, { device: req.device }, meta);
      throw new AppError(
        'CONFLICT',
        'That personal account is already linked to another work account. Unlink it there first.',
      );
    }
    if (personal.suspendedAt) throw forbidden('That SampConnect Network account is suspended');
    const netId = await this.network.id();
    const own = await net.network_profiles.findOne({
      homeTenantId: ctx.tenantId,
      homeUserId: ctx.userId,
    });
    if (own) {
      const used = (
        await Promise.all([
          net.network_connections.countDocuments({ userId: own.userId }),
          net.network_requests.countDocuments({
            $or: [{ fromUserId: own.userId }, { toUserId: own.userId }],
          } as never),
          net.network_follows.countDocuments({
            $or: [{ followerId: own.userId }, { targetType: 'user', targetId: own.userId }],
          } as never),
          net.conversation_members.countDocuments({ userId: own.userId }),
          net.community_members.countDocuments({ userId: own.userId } as never),
          net.network_statuses.countDocuments({ userId: own.userId } as never),
        ])
      ).some((n) => n > 0);
      const same =
        !!own.email &&
        (await this.emails.keyOf(own.email)) === (await this.emails.keyOf(personal.email ?? ''));
      if (used && !same)
        throw new AppError(
          'CONFLICT',
          'Your work account already has its own SampConnect Network identity with connections or chats, so it cannot be swapped for your personal account.',
        );
      if (used) {
        // One e-mail, one account. Both are in use, and both are shown to be theirs: this work session, and the other password.
        await this.merger.merge(
          personal.userId,
          own.userId,
          { kind: 'member', id: personal.userId },
          'The person signed in to both',
          personal.userId,
        );
      } else {
        // Opened (or made for colleague listing) but never used: replaced by the personal one, and
        // its open Network sessions end so the app switches to the personal identity.
        const sessions = await net.devices.find({ userId: own.userId, revokedAt: null }).toArray();
        for (const d of sessions)
          await this.sessions.revoke(netId, d._id, 'network_identity_replaced');
        await Promise.all([
          net.network_profiles.deleteMany({ _id: own._id }),
          net.memberships.deleteMany({ userId: own.userId }),
          net.users.deleteMany({ _id: own.userId }),
          this.emails.move(own.userId, personal.userId),
        ]);
      }
    }
    const tenant = await this.db.tenants.findOne({ _id: ctx.tenantId });
    try {
      await net.network_profiles.updateOne(
        { _id: personal._id, homeTenantId: null } as never,
        {
          $set: {
            homeTenantId: ctx.tenantId,
            homeUserId: ctx.userId,
            organizationName: tenant?.name ?? null,
            claimedAt: new Date(),
            updatedAt: new Date(),
          },
        } as never,
      );
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError('CONFLICT', 'Your work account was linked a moment ago. Try again.');
      throw e;
    }
    const claimed = await net.network_profiles.findOne({ _id: personal._id });
    if (claimed?.homeUserId !== ctx.userId)
      throw new AppError('CONFLICT', 'That personal account was linked a moment ago elsewhere.');
    this.gate.forget(claimed.userId);
    await this.auditBoth(
      claimed,
      'network.personal_claimed',
      { type: 'user', id: claimed.userId },
      { handle: claimed.handle },
    );
    await this.indexer.reindex(claimed.userId);
    return this.link(ctx, { device: req.device }, meta);
  }

  /**
   * The Network identity of an organization account, made on first use: when the person opens
   * SampConnect Network, or when their organization lists its members (docs/discovery.md).
   */
  async ensureIdentity(
    homeTenantId: string,
    homeUserId: string,
    handleWish?: string,
    opts: { autoListed?: boolean; colleaguesOnly?: boolean } = {},
  ): Promise<NetworkProfileDoc> {
    const ctx = { tenantId: homeTenantId, userId: homeUserId };
    const req = { handle: handleWish };
    const home = this.db.for(ctx.tenantId);
    const [user, tenant] = await Promise.all([
      home.users.findOne({ _id: ctx.userId }),
      this.db.tenants.findOne({ _id: ctx.tenantId }),
    ]);
    if (!user || !tenant) throw notFound('User');
    const { workspaceId } = await this.network.get();
    const net = await this.net();
    let profile = await net.network_profiles.findOne({
      homeTenantId: ctx.tenantId,
      homeUserId: ctx.userId,
    });
    if (!profile) {
      if (req.handle) await this.assertHandleFree(net, req.handle);
      const key = await this.emails.keyOf(user.email);
      const owner = await this.emails.owner(key);
      // They have an account of their own with this e-mail: that one is opened, not a second one.
      if (owner?.source === 'signup')
        throw new AppError(
          'CONFLICT',
          'You already have a personal SampConnect account with this email. Open Settings, then Privacy, and choose “Link my personal account”.',
          { reason: 'same_person' },
        );
      const handle = req.handle ?? (await this.uniqueHandle(net, user.displayName));
      const now = new Date();
      const netUser = await net.users.insertOne({
        // Not a sign-in address: work identities sign in through their organization.
        email: `${ctx.userId}.${ctx.tenantId}@linked.invalid`,
        passwordHash: await unusablePassword(),
        displayName: user.displayName,
        title: null,
        status: 'active',
        createdAt: now,
      });
      try {
        await net.memberships.insertOne({
          userId: netUser._id,
          workspaceId,
          role: 'guest',
          createdAt: now,
        });
        const email = user.email.toLowerCase();
        profile = await net.network_profiles.insertOne({
          userId: netUser._id,
          handle,
          displayName: user.displayName,
          // The job title at work stays at work: people write their own headline.
          headline: '',
          bio: '',
          kind: 'work',
          homeTenantId: ctx.tenantId,
          homeUserId: ctx.userId,
          organizationName: tenant.name,
          email,
          emailDomain: email.split('@')[1] ?? null,
          phone: null,
          // Colleagues-only: nobody outside the organization finds them by name, details or
          // suggestions until they open SampConnect Network themselves.
          privacy: opts.colleaguesOnly
            ? {
                ...DEFAULT_NETWORK_PRIVACY,
                discoverableByName: false,
                discoverableInSearch: false,
                showInSuggestions: false,
              }
            : await this.startingPrivacy(),
          avatarColor: colorFor(netUser._id),
          createdAt: now,
          updatedAt: now,
          ...(opts.autoListed ? { autoListed: true } : {}),
          ...(opts.colleaguesOnly ? { colleaguesOnly: true } : {}),
        });
      } catch (e) {
        await Promise.allSettled([
          net.users.deleteMany({ _id: netUser._id }),
          net.memberships.deleteMany({ userId: netUser._id }),
        ]);
        if (e instanceof MongoServerError && e.code === 11000) {
          const raced = await net.network_profiles.findOne({
            homeTenantId: ctx.tenantId,
            homeUserId: ctx.userId,
          });
          // Somebody with the same name joined at this very moment: take the next free ID.
          if (!raced && !req.handle && e.keyPattern?.handle)
            return this.ensureIdentity(homeTenantId, homeUserId, undefined, opts);
          if (!raced) throw new AppError('CONFLICT', 'That Connect ID is taken');
          profile = raced;
        } else throw e;
      }
      const same = await this.emails.claim(key, profile.userId, 'work');
      if (same) await this.emails.noteTwin(same.userId, profile.userId);
      await this.auditBoth(
        profile,
        'network.linked',
        { type: 'user', id: profile.userId },
        { handle, autoListed: !!opts.autoListed },
      );
      // The photo they already have, also for somebody who never opened the Network.
      await this.syncAvatar(ctx.tenantId, ctx.userId);
      await this.indexer.reindex(profile.userId);
    }
    return profile;
  }

  /** Free personal account for people outside any organization. */
  async signup(input: unknown, meta: RequestMeta): Promise<Session> {
    const req = parse(NetworkSignupRequestSchema, input);
    await this.rateLimit.consume('register_ip', meta.ip ?? 'unknown');
    const net = await this.net();
    if (req.handle) await this.assertHandleFree(net, req.handle);
    const invite = req.inviteToken
      ? await net.network_invites.findOne({ tokenHash: sha256(req.inviteToken) })
      : null;
    const { session, ctx, profile } = await this.createPersonalAccount({
      email: req.email,
      passwordHash: await argon2.hash(req.password, ARGON2_OPTIONS),
      displayName: req.displayName,
      phone: req.phone ?? null,
      country: req.country ?? null,
      legalVersion: req.legalVersion,
      handle: req.handle ?? null,
      device: req.device,
      audit: { invited: !!invite },
    });
    const now = new Date();
    if (invite && invite.expiresAt > now) await this.completeInvite(ctx, profile, invite, true);
    await this.matchProspects(ctx.userId, req.email);
    if (req.follow) await this.follow(ctx, req.follow.type, req.follow.id).catch(() => undefined);
    return session;
  }

  /**
   * Creates a personal SampConnect Network account and its first device session. Used by the
   * sign-up form and by social sign-in (docs/social-login.md), which passes an unusable
   * password and `passwordUnset` until the person sets one.
   */
  async createPersonalAccount(a: {
    email: string;
    passwordHash: string;
    passwordUnset?: boolean;
    displayName: string;
    phone: string | null;
    country: string | null;
    legalVersion?: number;
    handle: string | null;
    device: { deviceId: string; name: string; platform: string };
    audit: Record<string, unknown>;
  }): Promise<{ session: Session; ctx: TenantContext; profile: NetworkProfileDoc }> {
    this.switches.assertRegistration();
    const { tenantId: netId, workspaceId } = await this.network.get();
    const net = await this.net();
    const now = new Date();
    let user;
    try {
      user = await net.users.insertOne({
        email: a.email,
        passwordHash: a.passwordHash,
        ...(a.passwordUnset ? { passwordUnset: true } : {}),
        displayName: a.displayName,
        title: null,
        status: 'active',
        createdAt: now,
        phone: a.phone,
        country: a.country,
        ...(a.legalVersion ? { legal: { version: a.legalVersion, at: now } } : {}),
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError(
          'CONFLICT',
          'An account with that email already exists. Sign in instead.',
        );
      throw e;
    }
    // The same mailbox in another spelling is the same account. After the row, so of two sign-ups at
    // the same moment one always sees the other.
    const key = await this.emails.keyOf(a.email);
    const taken = await this.emails.claim(key, user._id, 'signup').catch(async (e: unknown) => {
      await net.users.deleteMany({ _id: user._id });
      throw e;
    });
    if (taken) {
      await net.users.deleteMany({ _id: user._id });
      if (taken.source === 'panel') await this.tellMemberOf(taken, a.email, a.displayName);
      // Never says what kind of account it is: whoever types an address must not learn that.
      throw new AppError(
        'CONFLICT',
        'An account with that email already exists. Sign in instead.',
        { reason: 'account_exists' },
      );
    }
    await net.memberships.insertOne({
      userId: user._id,
      workspaceId,
      role: 'guest',
      createdAt: now,
    });
    const profile = await net.network_profiles.insertOne({
      userId: user._id,
      handle: a.handle ?? (await this.uniqueHandle(net, a.displayName)),
      displayName: a.displayName,
      headline: '',
      bio: '',
      kind: 'personal',
      homeTenantId: null,
      homeUserId: null,
      organizationName: null,
      email: a.email,
      emailDomain: a.email.split('@')[1] ?? null,
      phone: a.phone,
      privacy: await this.startingPrivacy(),
      avatarColor: colorFor(user._id),
      createdAt: now,
      updatedAt: now,
    });
    await this.auditBoth(profile, 'network.signup', { type: 'user', id: user._id }, a.audit);
    const issued = await this.sessions.create({
      tenantId: netId,
      userId: user._id,
      role: 'guest',
      device: a.device,
    });
    const ctx: TenantContext = {
      tenantId: netId,
      userId: user._id,
      sessionId: issued.sessionId,
      deviceId: a.device.deviceId,
      role: 'guest',
      workspaceId,
    };
    await this.indexer.reindex(user._id);
    const session: Session = {
      ...issued,
      user: toUserSummary(user, 'guest', { self: true }),
      tenant: {
        tenantId: netId,
        slug: (await this.db.tenants.findOne({ _id: netId }))!.slug,
        name: 'SampConnect Network',
      },
      workspaceId,
    };
    return { session, ctx, profile };
  }

  /**
   * Somebody signs up with the e-mail of an account that a panel opens and that has no password. Only
   * the mailbox is told how to get in, at most once a day, and no panel is named.
   */
  private async tellMemberOf(key: EmailKeyDoc, email: string, name: string): Promise<void> {
    if (!(await this.mailer.enabled(null)) || !(await this.emails.mayTell(key._id))) return;
    await this.mailer
      .send(
        null,
        renderMail({ name, email }, 'You already have a SampConnect account', SAMPCONNECT_BRAND, {
          art: 'code',
          tone: 'security',
          eyebrow: 'SampConnect',
          preview: 'It opens from your member dashboard, without another password.',
          title: 'You already have an account',
          paragraphs: [
            'Somebody, probably you, tried to sign up for SampConnect with this email address. It already has an account, so no second one was made.',
            'Open SampConnect from the dashboard of the website where you are a member. You don’t need another password.',
          ],
          note: 'If this wasn’t you, you don’t have to do anything.',
        }),
        { category: 'email_verification' },
      )
      .catch(() => undefined);
  }

  // ─── profile ───────────────────────────────────────────────────────────────

  publicUrl(p: NetworkProfileDoc): string | null {
    return p.privacy.profileVisibility === 'public' && !p.panel
      ? `${this.webBase}/n/${p.handle}`
      : null;
  }

  async counts(userId: string) {
    const net = await this.net();
    const [connections, followers, following] = await Promise.all([
      net.network_connections.countDocuments({ userId }),
      net.network_follows.countDocuments({ targetType: 'user', targetId: userId }),
      net.network_follows.countDocuments({ followerId: userId }),
    ]);
    return { connections, followers, following };
  }

  /** `rel` says who is looking; a public page asks for somebody without an account. */
  async toProfile(
    p: NetworkProfileDoc,
    rel: ViewerRelation = OUTSIDER,
    viewerId: string | null = null,
  ): Promise<NetworkProfile> {
    const person = toPerson(p, rel, viewerId);
    const counts = await this.counts(p.userId);
    const aboutOpen =
      rel.self ||
      (audienceSees(p.discovery?.aud.about ?? 'everyone', rel) &&
        !(p.privacy.privateAccount && !rel.connection && !rel.following) &&
        (p.discovery?.vis ?? 'everyone') !== 'selected' &&
        !(p.discovery?.vis === 'connections' && !rel.connection));
    return {
      ...person,
      bio: aboutOpen ? p.bio : '',
      counts: this.shownCounts(p, counts, withPick(p.discovery, rel, viewerId)),
      publicUrl: this.publicUrl(p),
    };
  }

  async me(ctx: TenantContext): Promise<MyNetworkProfile> {
    await this.assertNetwork(ctx);
    const p = await this.requireProfile(ctx.userId);
    const home = p.homeTenantId ? await this.db.tenants.findOne({ _id: p.homeTenantId }) : null;
    return {
      ...(await this.toProfile(p, SELF, p.userId)),
      organizationName: p.organizationName,
      email: p.email,
      phone: p.phone,
      privacy: p.privacy,
      look: NetworkLookSchema.parse(p.look ?? {}),
      home: home ? { tenantName: home.name } : null,
    };
  }

  async updateMe(ctx: TenantContext, input: unknown): Promise<MyNetworkProfile> {
    const net = await this.assertNetwork(ctx);
    const req = parse(UpdateNetworkProfileSchema, input);
    await this.safety.check(ctx, {
      surface: 'profile',
      texts: [req.handle, req.displayName, req.headline, req.bio],
    });
    const p = await this.requireProfile(ctx.userId);
    if (p.panel && req.phone) throw forbidden('Contact details can’t be added to a profile here');
    if (req.handle && req.handle !== p.handle)
      await this.assertHandleFree(net, req.handle, ctx.userId);
    if (req.privacy)
      await this.console.assertAudiences({ ...DEFAULT_NETWORK_PRIVACY, ...p.privacy }, req.privacy);
    const $set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ['handle', 'displayName', 'headline', 'bio'] as const)
      if (req[k] !== undefined) $set[k] = req[k];
    // E.164 so Contacts and phone search compare like with like (docs/contacts.md).
    if (req.phone !== undefined) $set.phone = req.phone ? (toE164(req.phone) ?? req.phone) : null;
    if (req.privacy) $set.privacy = { ...p.privacy, ...req.privacy };
    if (req.look) $set.look = { ...NetworkLookSchema.parse(p.look ?? {}), ...req.look };
    try {
      await net.network_profiles.updateOne({ userId: ctx.userId }, { $set });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError('CONFLICT', 'That Connect ID is taken');
      throw e;
    }
    if (req.displayName)
      await net.users.updateOne({ _id: ctx.userId }, { $set: { displayName: req.displayName } });
    // Going public approves everyone who asked to follow (like Instagram).
    if (p.privacy.privateAccount && req.privacy?.privateAccount === false) {
      const waiting = await net.network_follow_requests.find({ targetId: ctx.userId }).toArray();
      for (const r of waiting) {
        await net.network_follow_requests.deleteMany({ _id: r._id });
        await this.approve(net, ctx.userId, r.followerId);
      }
      if (waiting.length)
        await this.notifications
          .complete(net.notifications.tenantId, { userId: ctx.userId, kind: 'follow_request' })
          .catch(() => undefined);
      if (waiting.length)
        await this.changed([ctx.userId, ...waiting.map((r) => r.followerId)], { scope: 'follows' });
    }
    if (req.handle && req.handle !== p.handle)
      await this.auditBoth(
        p,
        'network.handle_changed',
        { type: 'user', id: p.userId },
        { from: p.handle, to: req.handle },
      );
    await this.indexer.reindex(ctx.userId);
    await this.changed([ctx.userId], { scope: 'profile' });
    return this.me(ctx);
  }

  // ─── relationships ─────────────────────────────────────────────────────────

  async relationships(
    meId: string,
    others: NetworkProfileDoc[],
  ): Promise<Map<string, Relationship>> {
    const net = await this.net();
    const ids = others.map((o) => o.userId);
    const [conns, reqs, iFollow, followMe, blocks, me, followReqs] = await Promise.all([
      net.network_connections.find({ userId: meId, otherUserId: { $in: ids } }).toArray(),
      net.network_requests
        .find({ pairKey: { $in: ids.map((id) => pairKey(meId, id)) }, status: 'pending' })
        .toArray(),
      net.network_follows
        .find({ followerId: meId, targetType: 'user', targetId: { $in: ids } })
        .toArray(),
      net.network_follows
        .find({ followerId: { $in: ids }, targetType: 'user', targetId: meId })
        .toArray(),
      net.network_blocks.find({ userId: meId, blockedUserId: { $in: ids } }).toArray(),
      net.network_profiles.findOne({ userId: meId }),
      net.network_follow_requests
        .find({
          $or: [
            { followerId: meId, targetId: { $in: ids } },
            { followerId: { $in: ids }, targetId: meId },
          ],
        })
        .toArray(),
    ]);
    const [self, degrees, waits, mine] = await Promise.all([
      net.users.findOne(
        { _id: meId },
        { projection: { 'notificationPrefs.content.hiddenSenderIds': 1, restrictedIds: 1 } },
      ),
      this.degrees(meId, ids),
      this.askAgain(meId, ids),
      me ? this.console.partsOf(me) : null,
    ]);
    const quiet = (self?.notificationPrefs as { content?: { hiddenSenderIds?: string[] } } | null)
      ?.content?.hiddenSenderIds;
    const out = new Map<string, Relationship>();
    for (const o of others) {
      const c = conns.find((x) => x.otherUserId === o.userId);
      const r = reqs.find((x) => x.pairKey === pairKey(meId, o.userId));
      const blocked = blocks.some((b) => b.blockedUserId === o.userId);
      const policyReason = me ? await this.policy.pairBlockedReason(me, o) : 'x';
      const connection = c
        ? 'connected'
        : r
          ? r.fromUserId === meId
            ? 'outgoing'
            : 'incoming'
          : 'none';
      out.set(o.userId, {
        connection,
        requestId: r?._id ?? null,
        circle: c?.circle ?? null,
        following: iFollow.some((f) => f.targetId === o.userId),
        followRequested: followReqs.some((f) => f.followerId === meId && f.targetId === o.userId),
        wantsToFollowYou: followReqs.some((f) => f.followerId === o.userId && f.targetId === meId),
        privateAccount: !!o.privacy.privateAccount,
        degree: c ? 1 : (degrees.get(o.userId)?.degree ?? null),
        mutualConnections: degrees.get(o.userId)?.mutual ?? 0,
        followsYou: followMe.some((f) => f.followerId === o.userId),
        blocked,
        muted: !!quiet?.includes(o.userId),
        restricted: !!self?.restrictedIds?.includes(o.userId),
        canRequest:
          !!mine?.enabled &&
          !(connection === 'none' && waits.has(o.userId)) &&
          connection === 'none' &&
          !blocked &&
          !policyReason &&
          o.privacy.allowRequestsFrom === 'everyone',
        // Members of a panel never exchange a note before they are connected.
        needsMessage:
          !!mine?.parts.requiredMessages && !!o.privacy.requireMessage && !me?.panel && !o.panel,
        askAgainAt: connection === 'none' ? (waits.get(o.userId)?.toISOString() ?? null) : null,
        canFollow:
          !!mine?.parts.follow && !blocked && o.privacy.allowFollowers && o.userId !== meId,
        // Connections, and your followers (network-rules.ts assertCanDm, issue #199).
        canMessage:
          (connection === 'connected' ||
            // With a member of a panel only a connection counts (panel-access.ts).
            (!me?.panel && !o.panel && followMe.some((f) => f.followerId === o.userId))) &&
          !blocked &&
          !policyReason,
        colleague: !!me?.homeTenantId && o.homeTenantId === me.homeTenantId && o.userId !== meId,
        workUserId:
          me?.homeTenantId && o.homeTenantId === me.homeTenantId ? (o.homeUserId ?? null) : null,
      });
    }
    return out;
  }

  /**
   * LinkedIn-style degrees for a set of people: 2nd = connected to one of my connections (with the
   * number of shared connections), 3rd = connected to a 2nd-degree person. Bounded so a large
   * network stays fast; anyone further away is out of network (null).
   */
  async degrees(
    meId: string,
    ids: string[],
  ): Promise<Map<string, { degree: 1 | 2 | 3; mutual: number }>> {
    const out = new Map<string, { degree: 1 | 2 | 3; mutual: number }>();
    const targets = ids.filter((id) => id !== meId);
    if (!targets.length) return out;
    const net = await this.net();
    const [me, shy, part] = await Promise.all([
      net.network_profiles.findOne({ userId: meId }),
      net.network_profiles
        .find(
          {
            userId: { $in: targets },
            'privacy.mutualConnections': { $nin: ['everyone', 'members', null] },
          } as never,
          { projection: { userId: 1, 'privacy.mutualConnections': 1 } },
        )
        .toArray(),
      this.console.current(),
    ]);
    const target = new Map(shy.map((p) => [p.userId, p.privacy.mutualConnections]));
    const mineOpen = me?.privacy.mutualConnections ?? 'everyone';
    /** Both have to be fine with it, or neither is told what they have in common. */
    const open = (id: string, connection: boolean) =>
      part.parts.mutual.on &&
      audienceSees(mineOpen, { connection }) &&
      audienceSees(target.get(id) ?? 'everyone', { connection });
    const mine = (
      await net.network_connections
        .find({ userId: meId }, { projection: { otherUserId: 1 }, limit: 5000 })
        .toArray()
    ).map((c) => c.otherUserId);
    if (!mine.length) return out;
    const firsts = new Set(mine);
    for (const id of targets) if (firsts.has(id)) out.set(id, { degree: 1, mutual: 0 });
    const between = await this.connectors(mine);
    const rest = targets.filter((id) => open(id, firsts.has(id)));
    if (!rest.length) return out;
    const links = await net.network_connections
      .find(
        { userId: { $in: rest }, otherUserId: { $in: between } },
        { projection: { userId: 1 }, limit: 20000 },
      )
      .toArray();
    for (const l of links) {
      const cur = out.get(l.userId);
      out.set(l.userId, { degree: cur?.degree ?? 2, mutual: (cur?.mutual ?? 0) + 1 });
    }
    const third = rest.filter((id) => !out.has(id));
    if (!third.length) return out;
    const seconds = [
      ...new Set(
        (
          await net.network_connections
            .find(
              { userId: { $in: between }, otherUserId: { $nin: [meId] } },
              { projection: { otherUserId: 1 }, limit: 20000 },
            )
            .toArray()
        )
          .map((c) => c.otherUserId)
          .filter((id) => !firsts.has(id)),
      ),
    ];
    if (!seconds.length) return out;
    const far = await net.network_connections
      .find(
        { userId: { $in: third }, otherUserId: { $in: seconds } },
        { projection: { userId: 1 }, limit: 20000 },
      )
      .toArray();
    for (const l of far) if (!out.has(l.userId)) out.set(l.userId, { degree: 3, mutual: 0 });
    return out;
  }

  async withRelationships(
    meId: string,
    ps: NetworkProfileDoc[],
  ): Promise<PersonWithRelationship[]> {
    const rel = await this.relationships(meId, ps);
    return ps.map((p) => {
      const r = rel.get(p.userId)!;
      return { person: toPerson(p, this.viewOf(meId, p, r), meId), relationship: r };
    });
  }

  private viewOf(meId: string, p: NetworkProfileDoc, r: Relationship): ViewerRelation {
    return {
      self: p.userId === meId,
      connection: r.connection === 'connected',
      following: r.following,
    };
  }

  /** People who show who they are connected with; the others never appear as a link between two. */
  private async connectors(ids: string[]): Promise<string[]> {
    const off = await (
      await this.net()
    ).network_profiles
      .find(
        {
          userId: { $in: ids },
          $or: [
            { 'privacy.mutualConnections': { $in: ['nobody', 'hidden'] } },
            { suspendedAt: { $type: 'date' } },
          ],
        } as never,
        { projection: { userId: 1 } },
      )
      .toArray();
    const skip = new Set(off.map((p) => p.userId));
    return skip.size ? ids.filter((id) => !skip.has(id)) : ids;
  }

  /** Whether this viewer may open the list of somebody's connections (and see how many). */
  showsConnections(p: NetworkProfileDoc, r: ViewerRelation): boolean {
    return audienceSees(p.privacy.connectionList ?? 'everyone', r);
  }

  /** How many connections, followers and followed people this viewer may know of; null = private. */
  shownCounts<T extends { connections: number; followers: number; following: number }>(
    p: NetworkProfileDoc,
    counts: T,
    r: ViewerRelation,
  ) {
    const follows = audienceSees(p.privacy.followLists ?? 'everyone', r);
    return {
      ...counts,
      connections: this.showsConnections(p, r) ? counts.connections : null,
      followers: follows ? counts.followers : null,
      following: follows ? counts.following : null,
    };
  }

  /** GET /v1/network/people/:id/mutual: the people you and somebody else both know. */
  async mutual(ctx: TenantContext, otherId: string, after: string): Promise<MutualConnectionsPage> {
    const net = await this.assertNetwork(ctx);
    await this.console.assertPart(ctx.userId, 'mutual');
    if (!/^[a-f0-9]{24}$/.test(otherId) || (after && !/^[a-f0-9]{24}$/.test(after)))
      throw notFound('Person');
    const [me, other, hidden] = await Promise.all([
      this.requireProfile(ctx.userId),
      this.requireProfile(otherId),
      this.hiddenFor(ctx.userId),
    ]);
    if (hidden.has(otherId)) throw notFound('Person');
    if (otherId === ctx.userId) return { items: [], total: 0, nextCursor: null };
    const mine = (
      await net.network_connections
        .find({ userId: ctx.userId }, { projection: { otherUserId: 1 }, limit: 5000 })
        .toArray()
    ).map((c) => c.otherUserId);
    const connection = mine.includes(otherId);
    if (
      !audienceSees(me.privacy.mutualConnections ?? 'everyone', { connection }) ||
      !audienceSees(other.privacy.mutualConnections ?? 'everyone', { connection })
    )
      throw forbidden('This list is private');
    const between = (await this.connectors(mine)).filter((id) => !hidden.has(id));
    const both = { userId: otherId, otherUserId: { $in: between } };
    const [total, rows] = await Promise.all([
      net.network_connections.countDocuments(both),
      net.network_connections
        .find(after ? ({ $and: [both, { otherUserId: { $gt: after } }] } as never) : both, {
          sort: { otherUserId: 1 },
          limit: MUTUAL_PAGE + 1,
          projection: { otherUserId: 1 },
        })
        .toArray(),
    ]);
    const page = rows.slice(0, MUTUAL_PAGE).map((r) => r.otherUserId);
    const people = await net.network_profiles.find({ userId: { $in: page } }).toArray();
    people.sort((a, b) => a.userId.localeCompare(b.userId));
    return {
      items: await this.withRelationships(ctx.userId, people),
      total,
      nextCursor: rows.length > MUTUAL_PAGE ? page.at(-1)! : null,
    };
  }

  /**
   * People you have to wait to ask again, and until when: they declined, or you withdrew more
   * than once (docs/network.md → Asking again).
   */
  private async askAgain(meId: string, ids: string[]): Promise<Map<string, Date>> {
    const { antiSpam } = await this.console.current();
    const out = new Map<string, Date>();
    if (!antiSpam.on || !antiSpam.askAgainDays || !ids.length) return out;
    const wait = antiSpam.askAgainDays * DAY_MS;
    const rows = await (
      await this.net()
    ).network_requests
      .find(
        {
          fromUserId: meId,
          toUserId: { $in: ids },
          status: { $in: ['declined', 'cancelled'] },
          respondedAt: { $gt: new Date(Date.now() - wait) },
        },
        { projection: { toUserId: 1, status: 1, respondedAt: 1 } },
      )
      .toArray();
    const withdrawn = new Map<string, number>();
    for (const r of rows)
      if (r.status === 'cancelled') withdrawn.set(r.toUserId, (withdrawn.get(r.toUserId) ?? 0) + 1);
    for (const r of rows) {
      if (r.status === 'cancelled' && withdrawn.get(r.toUserId)! < MAX_WITHDRAWALS) continue;
      const until = new Date(r.respondedAt!.getTime() + wait);
      if (until > (out.get(r.toUserId) ?? new Date(0))) out.set(r.toUserId, until);
    }
    return out;
  }

  /**
   * Ids I blocked or who blocked me, plus suspended accounts: hidden everywhere (search,
   * profiles, statuses, requests, follows, community members).
   */
  async hiddenFor(meId: string): Promise<Set<string>> {
    const net = await this.net();
    const [rows, suspended] = await Promise.all([
      net.network_blocks.find({ $or: [{ userId: meId }, { blockedUserId: meId }] }).toArray(),
      net.network_profiles
        .find({ suspendedAt: { $type: 'date' } } as never, { projection: { userId: 1 } })
        .toArray(),
    ]);
    const out = new Set(rows.map((r) => (r.userId === meId ? r.blockedUserId : r.userId)));
    for (const p of suspended) if (p.userId !== meId) out.add(p.userId);
    return out;
  }

  async search(ctx: TenantContext, query: unknown): Promise<PersonWithRelationship[]> {
    const net = await this.assertNetwork(ctx);
    const { q } = parse(NetworkSearchQuerySchema, query);
    await this.console.assertPart(ctx.userId, 'discovery');
    await this.rateLimit.consume('network_search', `${ctx.userId}`);
    const hidden = await this.hiddenFor(ctx.userId);
    const term = q.replace(/^@/, '').toLowerCase();
    const or: object[] = [{ handle: term }];
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(q))
      or.push({ email: q.toLowerCase(), 'privacy.findableByEmail': true });
    const digits = q.replace(/[^\d+]/g, '');
    if (/^\+?\d{7,15}$/.test(digits) && /^[\d\s+().-]+$/.test(q))
      or.push({
        phone: { $in: [...new Set([toE164(q) ?? digits, digits])] },
        'privacy.findableByPhone': true,
      });
    if (term.length >= 2 && !q.includes('@')) {
      const re = new RegExp(`(^|\\s)${escapeRe(q.trim())}`, 'i');
      or.push({ displayName: re, 'privacy.discoverableByName': true });
      or.push({ handle: new RegExp(`^${escapeRe(term)}`), 'privacy.discoverableByName': true });
    }
    const rows = await net.network_profiles
      .find({ $or: or, userId: { $nin: [ctx.userId, ...hidden] } } as never, { limit: 25 })
      .toArray();
    // A surname only connections see doesn't find anybody for others.
    const wordRe = new RegExp(`(^|\\s)${escapeRe(q.trim())}`, 'i');
    const found = await this.withRelationships(ctx.userId, rows);
    const keep = new Set(
      found
        .filter(({ person }) => {
          const p = rows.find((r) => r.userId === person.userId)!;
          return (
            person.displayName === p.displayName ||
            wordRe.test(person.displayName) ||
            p.handle.startsWith(term) ||
            (q.includes('@') && p.email === q.toLowerCase()) ||
            /^\+?\d{7,15}$/.test(digits)
          );
        })
        .map((x) => x.person.userId),
    );
    rows.splice(0, rows.length, ...rows.filter((r) => keep.has(r.userId)));
    // Exact Connect ID first, then by name.
    rows.sort(
      (a, b) =>
        Number(b.handle === term) - Number(a.handle === term) ||
        a.displayName.localeCompare(b.displayName),
    );
    void this.insights.record(rows.map((r) => insight.searchAppearance(r.userId, ctx.userId)));
    return this.withRelationships(ctx.userId, rows);
  }

  async person(
    ctx: TenantContext,
    idOrHandle: string,
  ): Promise<{ profile: NetworkProfile; relationship: Relationship }> {
    const net = await this.assertNetwork(ctx);
    const p = await net.network_profiles.findOne({
      $or: [{ userId: idOrHandle }, { handle: idOrHandle.toLowerCase().replace(/^@/, '') }],
    });
    if (!p || (await this.hiddenFor(ctx.userId)).has(p.userId)) {
      // You can still open someone *you* blocked (to unblock them), like Instagram.
      const mine =
        p &&
        !p.suspendedAt &&
        (await net.network_blocks.findOne({ userId: ctx.userId, blockedUserId: p.userId })) &&
        !(await net.network_blocks.findOne({ userId: p.userId, blockedUserId: ctx.userId }));
      if (!mine) throw notFound('Person');
    }
    if (p.userId !== ctx.userId)
      void this.insights.record(insight.profileVisit(p.userId, ctx.userId));
    const rel = await this.relationships(ctx.userId, [p]);
    const r = rel.get(p.userId)!;
    return {
      profile: await this.toProfile(p, this.viewOf(ctx.userId, p, r), ctx.userId),
      relationship: r,
    };
  }

  // ─── connection requests ───────────────────────────────────────────────────

  private async toRequest(meId: string, r: NetworkRequestDoc): Promise<ConnectionRequest | null> {
    const otherId = r.fromUserId === meId ? r.toUserId : r.fromUserId;
    const [other, following] = await Promise.all([
      this.profileOf(otherId),
      (await this.net()).network_follows.findOne({
        followerId: meId,
        targetType: 'user',
        targetId: otherId,
      }),
    ]);
    if (!other) return null;
    const view = { self: false, connection: r.status === 'accepted', following: !!following };
    return {
      requestId: r._id,
      direction: r.fromUserId === meId ? 'outgoing' : 'incoming',
      person: toPerson(other, view, meId),
      // Whoever wrote it sees it; the other person only reads what may go with a request.
      message: r.fromUserId === meId ? (r.held ?? r.message) : r.message,
      circle: r.circle,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      respondedAt: r.respondedAt?.toISOString() ?? null,
    };
  }

  async sendRequest(ctx: TenantContext, input: unknown): Promise<ConnectionRequest | Connection> {
    const net = await this.assertNetwork(ctx);
    const req = parse(SendConnectionRequestSchema, input);
    const noNote = await this.panel.assertMayAsk(ctx.userId, req.toUserId);
    const line = await this.ready.requestLine(ctx.userId, req.message);
    // With a member of a panel own words would be a message to someone who hasn't accepted yet:
    // only an unchanged ready-made line goes along (Kunal, 30 December 2026). A member sends no
    // other; somebody else's words wait for the yes, and they are not told, because that would
    // say where the other person comes from.
    let held = '';
    if (noNote && !line) {
      if (!(await this.panel.isMember(ctx.userId))) held = req.message;
      req.message = '';
    }
    return this.once(ctx, req.clientActionId, async () => {
      if (req.toUserId === ctx.userId)
        throw new AppError('VALIDATION_FAILED', "You can't connect with yourself");
      const [me, other] = await Promise.all([
        this.requireProfile(ctx.userId),
        this.requireProfile(req.toUserId),
      ]);
      if ((await this.hiddenFor(ctx.userId)).has(other.userId)) throw notFound('Person');
      const reason = await this.policy.pairBlockedReason(me, other);
      if (reason) throw forbidden(reason);
      const existing = await net.network_connections.findOne({
        userId: ctx.userId,
        otherUserId: other.userId,
      });
      if (existing) return this.toConnection(existing.circle, existing.connectedAt, other);
      const key = pairKey(ctx.userId, other.userId);
      const pending = await net.network_requests.findOne({ pairKey: key, status: 'pending' });
      // They already asked me: sending one back accepts theirs.
      if (pending && pending.toUserId === ctx.userId)
        return this.accept(ctx, me, other, pending, req.circle, held || req.message);
      if (pending) return (await this.toRequest(ctx.userId, pending))!;
      if (other.privacy.allowRequestsFrom !== 'everyone')
        throw forbidden('This person is not accepting connection requests');
      await this.assertMayRequest(me, other, held || req.message, noNote, !!line);
      await this.rateLimit.consume('network_request', ctx.userId);
      const giveBack = await this.console.take(me);
      let doc: NetworkRequestDoc;
      let created = false;
      try {
        doc = await net.network_requests.insertOne({
          fromUserId: ctx.userId,
          toUserId: other.userId,
          pairKey: key,
          circle: me.panel ? 'friends' : req.circle,
          message: req.message,
          ...(held && { held }),
          status: 'pending',
          createdAt: new Date(),
          respondedAt: null,
        });
        created = true;
      } catch (e) {
        await giveBack();
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        doc = (await net.network_requests.findOne({ pairKey: key, status: 'pending' }))!;
      }
      if (created) void this.insights.record(insight.requestReceived(doc));
      await this.auditBoth(me, 'network.request_sent', { type: 'user', id: other.userId });
      await this.changed([ctx.userId, other.userId], { scope: 'requests', id: doc._id });
      await this.changed([ctx.userId], { scope: 'config' });
      if (created) await this.notify(other.userId, 'request', me, doc._id, req.message ?? '');
      return (await this.toRequest(ctx.userId, doc))!;
    });
  }

  /**
   * Everything the Console and the other person ask of a new request: the section is on, they are
   * not paused, waited long enough, wrote the message this person asks for, and don't send the
   * same words around. Every way to send a request ends up here.
   */
  private async assertMayRequest(
    me: NetworkProfileDoc,
    other: NetworkProfileDoc,
    message: string,
    noNote: boolean,
    /** An unchanged ready-made line: many people may get the same one. */
    ready: boolean,
  ): Promise<void> {
    const net = await this.net();
    const [s, mine] = await Promise.all([this.console.current(), this.console.partsOf(me)]);
    if (!mine.enabled) throw forbidden('Connection requests are switched off');
    if (me.requestsPausedUntil && me.requestsPausedUntil > new Date())
      throw new AppError(
        'FORBIDDEN',
        'Your connection requests are paused because of unusual activity',
        { reason: 'paused', until: me.requestsPausedUntil.toISOString() },
      );
    if (message.length > s.message.max)
      throw new AppError(
        'VALIDATION_FAILED',
        `Keep your message to ${s.message.max} characters or fewer`,
        { reason: 'message_too_long' },
      );
    if (!noNote && mine.parts.requiredMessages && other.privacy.requireMessage) {
      const length = message.trim().length;
      if (length < s.message.min)
        throw new AppError(
          'VALIDATION_FAILED',
          length
            ? `Write at least ${s.message.min} characters to connect with this person`
            : 'This person asks for a message with a connection request',
          { reason: 'message_required', min: s.message.min, max: s.message.max },
        );
    }
    if (!s.antiSpam.on) return;
    const until = (await this.askAgain(me.userId, [other.userId])).get(other.userId);
    if (until)
      throw new AppError('FORBIDDEN', 'You asked this person before. Give them some time.', {
        reason: 'ask_again',
        until: until.toISOString(),
      });
    const hour = await net.network_requests.countDocuments({
      fromUserId: me.userId,
      createdAt: { $gt: new Date(Date.now() - 3_600_000) },
    });
    // MADP may allow its members fewer than the Console allows everybody.
    const most = me.panel
      ? Math.min(s.antiSpam.perHour, (await this.panel.settings()).requestsPerHour)
      : s.antiSpam.perHour;
    if (hour >= most) {
      await this.console.flag(me.userId, 'too_fast');
      throw new AppError(
        'FORBIDDEN',
        'You sent many requests in a short time. Try again in an hour.',
        { reason: 'too_fast' },
      );
    }
    const text = message.trim().toLowerCase().replace(/\s+/g, ' ');
    if (s.antiSpam.sameMessage && !ready && text.length >= 20) {
      const day = await net.network_requests
        .find(
          { fromUserId: me.userId, createdAt: { $gt: new Date(Date.now() - DAY_MS) } },
          { projection: { message: 1, held: 1 }, limit: 1000 },
        )
        .toArray();
      const same = day.filter(
        (r) => (r.held ?? r.message).trim().toLowerCase().replace(/\s+/g, ' ') === text,
      ).length;
      if (same >= s.antiSpam.sameMessage) {
        await this.console.flag(me.userId, 'same_message');
        throw new AppError(
          'VALIDATION_FAILED',
          'You sent this exact message to several people today. Write a personal one.',
          { reason: 'same_message' },
        );
      }
    }
  }

  private toConnection(
    circle: 'business' | 'friends',
    at: Date,
    other: NetworkProfileDoc,
  ): Connection {
    return {
      person: toPerson(other, { self: false, connection: true, following: true }),
      circle,
      connectedAt: at.toISOString(),
    };
  }

  private async accept(
    ctx: TenantContext,
    me: NetworkProfileDoc,
    other: NetworkProfileDoc,
    request: NetworkRequestDoc,
    myCircle: 'business' | 'friends',
    /** What I wrote, when I asked somebody who had asked me already. */
    mine = '',
  ): Promise<Connection> {
    const net = await this.net();
    await this.panel.assertMayAsk(me.userId, other.userId);
    const reason = await this.policy.pairBlockedReason(me, other);
    if (reason) throw forbidden(reason);
    const now = new Date();
    await net.network_requests.updateOne(
      { _id: request._id, status: 'pending' },
      { $set: { status: 'accepted', respondedAt: now } },
    );
    await this.connect(me.userId, other.userId, myCircle, request.circle, now);
    await this.auditBoth(me, 'network.request_accepted', { type: 'user', id: other.userId });
    await this.changed([me.userId, other.userId], { scope: 'connections' });
    await this.changed([me.userId, other.userId], { scope: 'requests', id: request._id });
    await this.notify(request.fromUserId, 'connected', me, request._id, '');
    // The same for everybody, so a chat never shows whose words had to wait.
    const said = [
      { from: request.fromUserId, to: me.userId, text: request.held ?? request.message, key: '' },
      { from: me.userId, to: request.fromUserId, text: mine, key: ':answer' },
    ];
    for (const s of said)
      if (s.text.trim())
        await this.greeted({
          key: `${request._id}${s.key}`,
          fromUserId: s.from,
          toUserId: s.to,
          text: s.text.trim(),
        });
    // The request itself has been dealt with: it no longer counts as new.
    await this.notifications.markNetworkTargetRead(request.toUserId, request._id);
    return this.toConnection(myCircle, now, other);
  }

  /** Would the organizations of these two let them meet (NetworkPolicyService)? */
  async mayMeet(a: string, b: string): Promise<boolean> {
    const [x, y] = await Promise.all([this.profileOf(a), this.profileOf(b)]);
    return !!x && !!y && !(await this.policy.pairBlockedReason(x, y));
  }

  /**
   * Two players who both pressed Connect after their match (docs/multiplayer.md): the same rules
   * as an accepted request. Throws when one of them may not connect.
   */
  async connectPlayers(a: string, b: string): Promise<void> {
    await this.panel.assertMayAsk(a, b);
    const [x, y] = await Promise.all([this.requireProfile(a), this.requireProfile(b)]);
    if ((await this.hiddenFor(a)).has(b)) throw notFound('Person');
    const reason = await this.policy.pairBlockedReason(x, y);
    if (reason) throw forbidden(reason);
    const net = await this.net();
    const now = new Date();
    await this.connect(a, b, 'friends', 'friends', now);
    await net.network_requests.updateMany(
      { pairKey: pairKey(a, b), status: 'pending' },
      { $set: { status: 'accepted', respondedAt: now } },
    );
    await this.auditBoth(x, 'network.request_accepted', { type: 'user', id: b });
    await this.changed([a, b], { scope: 'connections' });
    await this.changed([a, b], { scope: 'requests' });
  }

  /** Both directions; idempotent. */
  private async connect(
    a: string,
    b: string,
    aCircle: 'business' | 'friends',
    bCircle: 'business' | 'friends',
    at: Date,
  ) {
    const net = await this.net();
    // A member of a panel has one personal account: nobody is a business contact there.
    const members = new Set(
      (
        await net.network_profiles
          .find({ userId: { $in: [a, b] }, panel: { $exists: true, $ne: null } } as never, {
            projection: { userId: 1 },
          })
          .toArray()
      ).map((p) => p.userId),
    );
    for (const [userId, otherUserId, wanted] of [
      [a, b, aCircle],
      [b, a, bCircle],
    ] as const) {
      const circle = members.has(userId) ? 'friends' : wanted;
      const res = await net.network_connections.updateOne(
        { userId, otherUserId },
        { $setOnInsert: { userId, otherUserId, circle, connectedAt: at } as never },
        { upsert: true },
      );
      if (res.upsertedCount)
        void this.insights.record(insight.connectionGained(userId, otherUserId, at));
    }
  }

  async listRequests(
    ctx: TenantContext,
  ): Promise<{ incoming: ConnectionRequest[]; outgoing: ConnectionRequest[] }> {
    const net = await this.assertNetwork(ctx);
    const rows = await net.network_requests
      .find(
        { status: 'pending', $or: [{ toUserId: ctx.userId }, { fromUserId: ctx.userId }] },
        { sort: { createdAt: -1 }, limit: 500 },
      )
      .toArray();
    const hidden = await this.hiddenFor(ctx.userId);
    const all = (
      await Promise.all(
        rows
          .filter((r) => !hidden.has(r.fromUserId) && !hidden.has(r.toUserId))
          .map((r) => this.toRequest(ctx.userId, r)),
      )
    ).filter((r): r is ConnectionRequest => !!r);
    return {
      incoming: all.filter((r) => r.direction === 'incoming'),
      outgoing: all.filter((r) => r.direction === 'outgoing'),
    };
  }

  /**
   * GET /v1/network/requests/history: requests you declined and the ones you withdrew, of the
   * last 90 days. Whoever asked is never told that it was a no.
   */
  async requestHistory(ctx: TenantContext): Promise<RequestHistory> {
    const net = await this.assertNetwork(ctx);
    const since = { $gt: new Date(Date.now() - 90 * DAY_MS) };
    const [rows, hidden] = await Promise.all([
      net.network_requests
        .find(
          {
            respondedAt: since,
            $or: [
              { toUserId: ctx.userId, status: 'declined' },
              { fromUserId: ctx.userId, status: 'cancelled' },
            ],
          },
          { sort: { respondedAt: -1 }, limit: 200 },
        )
        .toArray(),
      this.hiddenFor(ctx.userId),
    ]);
    const all = (
      await Promise.all(
        rows
          .filter((r) => !hidden.has(r.fromUserId) && !hidden.has(r.toUserId))
          .map((r) => this.toRequest(ctx.userId, r)),
      )
    ).filter((r): r is ConnectionRequest => !!r);
    return {
      declined: all.filter((r) => r.status === 'declined'),
      cancelled: all.filter((r) => r.status === 'cancelled'),
    };
  }

  async respond(
    ctx: TenantContext,
    requestId: string,
    input: unknown,
  ): Promise<ConnectionRequest | Connection> {
    const net = await this.assertNetwork(ctx);
    const req = parse(RespondConnectionRequestSchema, input);
    return this.once(ctx, req.clientActionId, async () => {
      const r = await net.network_requests.findOne({ _id: requestId, toUserId: ctx.userId });
      if (!r) throw notFound('Request');
      const [me, other] = await Promise.all([
        this.requireProfile(ctx.userId),
        this.requireProfile(r.fromUserId),
      ]);
      if (r.status === 'accepted') {
        const c = await net.network_connections.findOne({
          userId: ctx.userId,
          otherUserId: other.userId,
        });
        if (c) return this.toConnection(c.circle, c.connectedAt, other);
      }
      if (r.status !== 'pending') return (await this.toRequest(ctx.userId, r))!;
      if (req.accept) return this.accept(ctx, me, other, r, req.circle);
      await net.network_requests.updateOne(
        { _id: r._id },
        { $set: { status: 'declined', respondedAt: new Date() } },
      );
      await this.auditBoth(me, 'network.request_declined', { type: 'user', id: other.userId });
      // The sender only sees their request disappear: declines are not announced.
      await this.changed([ctx.userId, other.userId], { scope: 'requests', id: r._id });
      await this.notifications.markNetworkTargetRead(ctx.userId, r._id).catch(() => undefined);
      const { antiSpam } = await this.console.current();
      const no = await net.network_requests.countDocuments({
        fromUserId: other.userId,
        status: 'declined',
        respondedAt: { $gt: new Date(Date.now() - 30 * DAY_MS) },
      });
      if (antiSpam.on && no >= antiSpam.declines)
        await this.console.flag(other.userId, 'many_declines');
      return (await this.toRequest(ctx.userId, { ...r, status: 'declined' }))!;
    });
  }

  async cancelRequest(ctx: TenantContext, requestId: string): Promise<void> {
    const net = await this.assertNetwork(ctx);
    const r = await net.network_requests.findOne({ _id: requestId, fromUserId: ctx.userId });
    if (!r) throw notFound('Request');
    if (r.status !== 'pending') return;
    await net.network_requests.updateOne(
      { _id: r._id },
      { $set: { status: 'cancelled', respondedAt: new Date() } },
    );
    await this.changed([ctx.userId, r.toUserId], { scope: 'requests', id: r._id });
    // Nothing left to answer: "wants to connect" goes, and they hear that it was withdrawn.
    await this.notifications
      .complete(net.notifications.tenantId, {
        userId: r.toUserId,
        actorId: ctx.userId,
        kind: 'request',
      })
      .catch(() => undefined);
    const me = await this.requireProfile(ctx.userId);
    await this.notify(r.toUserId, 'request_cancelled', me, `${r._id}:cancelled`, '');
  }

  /**
   * People in SampConnect Network who belong to your own organization (their identity is linked
   * from the same workspace). The app files chats with them as internal, not external.
   */
  async colleagues(ctx: TenantContext): Promise<{ colleagues: NetworkColleague[] }> {
    const net = await this.assertNetwork(ctx);
    const me = await net.network_profiles.findOne(
      { userId: ctx.userId },
      { projection: { homeTenantId: 1 } },
    );
    if (!me?.homeTenantId) return { colleagues: [] };
    const rows = await net.network_profiles
      .find(
        {
          homeTenantId: me.homeTenantId,
          userId: { $ne: ctx.userId },
          suspendedAt: { $in: [null] },
        },
        { projection: { userId: 1, homeUserId: 1 }, limit: 20_000 },
      )
      .toArray();
    // Social mode needs a connection with no block either way.
    const [links, blocks] = await Promise.all([
      net.network_connections
        .find({ userId: ctx.userId }, { projection: { otherUserId: 1 }, limit: 20_000 })
        .toArray(),
      net.network_blocks
        .find({ $or: [{ userId: ctx.userId }, { blockedUserId: ctx.userId }] })
        .toArray(),
    ]);
    const connected = new Set(links.map((l) => l.otherUserId));
    for (const b of blocks) {
      connected.delete(b.userId);
      connected.delete(b.blockedUserId);
    }
    return {
      colleagues: rows
        .filter((r) => !!r.homeUserId)
        .map((r) => ({
          userId: r.userId,
          workUserId: r.homeUserId!,
          connected: connected.has(r.userId),
        })),
    };
  }

  async connections(ctx: TenantContext): Promise<Connection[]> {
    const net = await this.assertNetwork(ctx);
    const rows = await net.network_connections
      .find({ userId: ctx.userId }, { limit: 5000 })
      .toArray();
    const profiles = await net.network_profiles
      .find({ userId: { $in: rows.map((r) => r.otherUserId) } })
      .toArray();
    // Suspended accounts drop out of lists until a platform operator restores them.
    const byId = new Map(profiles.filter((p) => !p.suspendedAt).map((p) => [p.userId, p]));
    return rows
      .filter((r) => byId.has(r.otherUserId))
      .map((r) => this.toConnection(r.circle, r.connectedAt, byId.get(r.otherUserId)!))
      .sort((a, b) => a.person.displayName.localeCompare(b.person.displayName));
  }

  async setCircle(ctx: TenantContext, userId: string, input: unknown): Promise<Connection> {
    const net = await this.assertNetwork(ctx);
    const { circle } = parse(SetCircleSchema, input);
    const c = await net.network_connections.findOneAndUpdate(
      { userId: ctx.userId, otherUserId: userId },
      { $set: { circle } },
      { returnDocument: 'after' },
    );
    if (!c) throw notFound('Connection');
    await this.changed([ctx.userId], { scope: 'connections' });
    return this.toConnection(c.circle, c.connectedAt, await this.requireProfile(userId));
  }

  async removeConnection(ctx: TenantContext, userId: string): Promise<void> {
    const net = await this.assertNetwork(ctx);
    const pair = {
      $or: [
        { userId: ctx.userId, otherUserId: userId },
        { userId, otherUserId: ctx.userId },
      ],
    };
    const gone = await net.network_connections.find(pair).toArray();
    const res = await net.network_connections.deleteMany(pair);
    if (res.deletedCount) {
      void this.insights.record(gone.map(insight.connectionLost));
      await this.auditBoth(await this.requireProfile(ctx.userId), 'network.connection_removed', {
        type: 'user',
        id: userId,
      });
      await this.changed([ctx.userId, userId], { scope: 'connections' });
      const me = await this.requireProfile(ctx.userId);
      await this.notify(userId, 'connection_removed', me, `${gone[0]!._id}:removed`, '');
    }
  }

  // ─── follows ───────────────────────────────────────────────────────────────

  async follow(
    ctx: TenantContext,
    targetType: 'user' | 'community',
    targetId: string,
  ): Promise<void> {
    const net = await this.assertNetwork(ctx);
    if (targetType === 'user') {
      if (targetId === ctx.userId)
        throw new AppError('VALIDATION_FAILED', "You can't follow yourself");
      await this.console.assertPart(ctx.userId, 'follow');
      const [me, other] = await Promise.all([
        this.requireProfile(ctx.userId),
        this.requireProfile(targetId),
      ]);
      if ((await this.hiddenFor(ctx.userId)).has(targetId)) throw notFound('Person');
      if (!other.privacy.allowFollowers) throw forbidden('This person does not accept followers');
      const reason = await this.policy.pairBlockedReason(me, other);
      if (reason) throw forbidden(reason);
      // A private account approves each follower: ask instead (unless already following).
      if (
        other.privacy.privateAccount &&
        !(await net.network_follows.findOne({
          followerId: ctx.userId,
          targetType: 'user',
          targetId,
        }))
      ) {
        const r = await net.network_follow_requests.updateOne(
          { followerId: ctx.userId, targetId },
          { $setOnInsert: { followerId: ctx.userId, targetId, createdAt: new Date() } as never },
          { upsert: true },
        );
        if (r.upsertedCount) {
          await this.changed([ctx.userId, targetId], { scope: 'follows' });
          if (r.upsertedId)
            await this.notify(targetId, 'follow_request', me, String(r.upsertedId), '');
        }
        return;
      }
    } else {
      const c = await net.communities.findOne({ _id: targetId });
      if (!c) throw notFound('Community');
      const m = await net.community_members.findOne({ communityId: c._id, userId: ctx.userId });
      if (m?.status === 'banned' || (c.visibility !== 'public' && m?.status !== 'active'))
        throw notFound('Community');
    }
    const createdAt = new Date();
    const res = await net.network_follows.updateOne(
      { followerId: ctx.userId, targetType, targetId },
      {
        $setOnInsert: {
          followerId: ctx.userId,
          targetType,
          targetId,
          createdAt,
        } as never,
      },
      { upsert: true },
    );
    if (res.upsertedCount && targetType === 'user')
      void this.insights.record(
        insight.followerGained({ followerId: ctx.userId, targetId, createdAt }),
      );
    if (res.upsertedCount) {
      await this.changed(targetType === 'user' ? [ctx.userId, targetId] : [ctx.userId], {
        scope: 'follows',
      });
      if (targetType === 'user' && res.upsertedId)
        await this.notify(
          targetId,
          'follow',
          await this.requireProfile(ctx.userId),
          String(res.upsertedId),
          '',
        );
    }
  }

  async unfollow(
    ctx: TenantContext,
    targetType: 'user' | 'community',
    targetId: string,
  ): Promise<void> {
    const net = await this.assertNetwork(ctx);
    const filter = { followerId: ctx.userId, targetType, targetId };
    const gone = targetType === 'user' ? await net.network_follows.find(filter).toArray() : [];
    const [res, req] = await Promise.all([
      net.network_follows.deleteMany(filter),
      targetType === 'user'
        ? net.network_follow_requests.deleteMany({ followerId: ctx.userId, targetId })
        : Promise.resolve({ deletedCount: 0 }),
    ]);
    if (res.deletedCount) void this.insights.record(gone.map(insight.followerLost));
    if (res.deletedCount || req.deletedCount)
      await this.changed(targetType === 'user' ? [ctx.userId, targetId] : [ctx.userId], {
        scope: 'follows',
      });
  }

  async follows(
    ctx: TenantContext,
  ): Promise<{ followers: PersonWithRelationship[]; following: PersonWithRelationship[] }> {
    const net = await this.assertNetwork(ctx);
    const [followers, following] = await Promise.all([
      net.network_follows
        .find({ targetType: 'user', targetId: ctx.userId }, { limit: 5000 })
        .toArray(),
      net.network_follows
        .find({ followerId: ctx.userId, targetType: 'user' }, { limit: 5000 })
        .toArray(),
    ]);
    const hidden = await this.hiddenFor(ctx.userId);
    const load = async (ids: string[]) =>
      this.withRelationships(
        ctx.userId,
        await net.network_profiles
          .find({ userId: { $in: ids.filter((i) => !hidden.has(i)) } })
          .toArray(),
      );
    return {
      followers: await load(followers.map((f) => f.followerId)),
      following: await load(following.map((f) => f.targetId)),
    };
  }

  /**
   * Someone's followers, following or connections (Instagram / LinkedIn lists), newest first,
   * each with the viewer's own relationship, so the list can say "Follow back", mutuals and
   * Message. People hidden for the viewer (blocks, suspended) never appear.
   */
  async peopleOf(
    ctx: TenantContext,
    ownerId: string,
    kind: ProfilePeopleKind,
    q: string,
  ): Promise<ProfilePeopleList> {
    const net = await this.assertNetwork(ctx);
    const rows: { id: string; since: Date }[] =
      kind === 'connections'
        ? (
            await net.network_connections
              .find({ userId: ownerId }, { sort: { connectedAt: -1 }, limit: 5000 })
              .toArray()
          ).map((c) => ({ id: c.otherUserId, since: c.connectedAt }))
        : (
            await net.network_follows
              .find(
                kind === 'followers'
                  ? { targetType: 'user', targetId: ownerId }
                  : { followerId: ownerId, targetType: 'user' },
                { sort: { createdAt: -1 }, limit: 5000 },
              )
              .toArray()
          ).map((f) => ({
            id: kind === 'followers' ? f.followerId : f.targetId,
            since: f.createdAt,
          }));
    const hidden = await this.hiddenFor(ctx.userId);
    const since = new Map(rows.map((r) => [r.id, r.since]));
    let profiles = await net.network_profiles
      .find({ userId: { $in: rows.map((r) => r.id).filter((id) => !hidden.has(id)) } })
      .toArray();
    // Somebody who keeps their connections private isn't given away by a friend's open list.
    if (kind === 'connections' && ownerId !== ctx.userId) {
      const conns = await net.network_connections
        .find({ userId: ctx.userId }, { projection: { otherUserId: 1 }, limit: 5000 })
        .toArray();
      const mine = new Set(conns.map((c) => c.otherUserId));
      profiles = profiles.filter((p) =>
        this.showsConnections(p, {
          self: p.userId === ctx.userId,
          connection: mine.has(p.userId),
          following: false,
        }),
      );
    }
    const total = profiles.length;
    const term = q.trim().replace(/^@/, '').toLowerCase();
    const people = (await this.withRelationships(ctx.userId, profiles)).filter(
      ({ person }) =>
        !term ||
        person.displayName.toLowerCase().includes(term) ||
        person.handle.toLowerCase().includes(term) ||
        person.headline.toLowerCase().includes(term),
    );
    const items = people
      .map((x) => ({
        ...x,
        since: (since.get(x.person.userId) ?? new Date(0)).toISOString(),
        mutual:
          x.person.userId !== ctx.userId &&
          (x.relationship.connection === 'connected' || x.relationship.following),
        isSelf: x.person.userId === ctx.userId,
      }))
      .sort((a, b) => b.since.localeCompare(a.since));
    return { kind, total, items };
  }

  /** People waiting for you to approve them as followers (private accounts). */
  async followRequests(ctx: TenantContext): Promise<{ incoming: PersonWithRelationship[] }> {
    const net = await this.assertNetwork(ctx);
    const rows = await net.network_follow_requests
      .find({ targetId: ctx.userId }, { sort: { createdAt: -1 }, limit: 1000 })
      .toArray();
    const hidden = await this.hiddenFor(ctx.userId);
    const ids = rows.map((r) => r.followerId).filter((id) => !hidden.has(id));
    const people = await net.network_profiles.find({ userId: { $in: ids } }).toArray();
    const order = new Map(ids.map((id, i) => [id, i]));
    people.sort((a, b) => order.get(a.userId)! - order.get(b.userId)!);
    return { incoming: await this.withRelationships(ctx.userId, people) };
  }

  /** Approve (they become a follower and are told) or decline (quietly) a follow request. */
  async answerFollowRequest(ctx: TenantContext, followerId: string, accept: boolean) {
    const net = await this.assertNetwork(ctx);
    const gone = await net.network_follow_requests.deleteMany({ followerId, targetId: ctx.userId });
    // Answered (now or on another device): "asked to follow you" no longer waits on you.
    await this.notifications
      .complete(net.notifications.tenantId, {
        userId: ctx.userId,
        actorId: followerId,
        kind: 'follow_request',
      })
      .catch(() => undefined);
    if (!gone.deletedCount) return;
    if (accept && !(await this.hiddenFor(ctx.userId)).has(followerId))
      await this.approve(net, ctx.userId, followerId);
    await this.changed([ctx.userId, followerId], { scope: 'follows' });
  }

  private async approve(net: ScopedDb, targetId: string, followerId: string) {
    const res = await net.network_follows.updateOne(
      { followerId, targetType: 'user', targetId },
      {
        $setOnInsert: { followerId, targetType: 'user', targetId, createdAt: new Date() } as never,
      },
      { upsert: true },
    );
    if (res.upsertedId)
      await this.notify(
        followerId,
        'follow_accepted',
        await this.requireProfile(targetId),
        String(res.upsertedId),
        '',
      );
  }

  // ─── blocks and reports ────────────────────────────────────────────────────

  async block(ctx: TenantContext, userId: string): Promise<void> {
    const net = await this.assertNetwork(ctx);
    if (userId === ctx.userId) throw new AppError('VALIDATION_FAILED', "You can't block yourself");
    // Business accounts (docs/broadcasts.md → SampConnect) can be blocked too and have no profile.
    if (!(await net.users.countDocuments({ _id: userId, businessOf: { $type: 'string' } })))
      await this.requireProfile(userId);
    await net.network_blocks.updateOne(
      { userId: ctx.userId, blockedUserId: userId },
      {
        $setOnInsert: { userId: ctx.userId, blockedUserId: userId, createdAt: new Date() } as never,
      },
      { upsert: true },
    );
    // Blocking ends everything between the two: connection, follows both ways, pending requests.
    const [goneConns, goneFollows] = await Promise.all([
      net.network_connections
        .find({
          $or: [
            { userId: ctx.userId, otherUserId: userId },
            { userId, otherUserId: ctx.userId },
          ],
        })
        .toArray(),
      net.network_follows
        .find({
          targetType: 'user',
          $or: [
            { followerId: ctx.userId, targetId: userId },
            { followerId: userId, targetId: ctx.userId },
          ],
        })
        .toArray(),
    ]);
    await Promise.all([
      net.network_connections.deleteMany({
        $or: [
          { userId: ctx.userId, otherUserId: userId },
          { userId, otherUserId: ctx.userId },
        ],
      }),
      net.network_follows.deleteMany({
        targetType: 'user',
        $or: [
          { followerId: ctx.userId, targetId: userId },
          { followerId: userId, targetId: ctx.userId },
        ],
      }),
      net.network_requests.updateMany(
        { pairKey: pairKey(ctx.userId, userId), status: 'pending' },
        { $set: { status: 'cancelled', respondedAt: new Date() } },
      ),
      net.network_follow_requests.deleteMany({
        $or: [
          { followerId: ctx.userId, targetId: userId },
          { followerId: userId, targetId: ctx.userId },
        ],
      }),
    ]);
    void this.insights.record([
      ...goneConns.map(insight.connectionLost),
      ...goneFollows.map(insight.followerLost),
    ]);
    await this.auditBoth(await this.requireProfile(ctx.userId), 'network.blocked', {
      type: 'user',
      id: userId,
    });
    await this.changed([ctx.userId], { scope: 'blocks' });
    // The other person's lists refresh without saying why.
    await this.changed([ctx.userId, userId], { scope: 'connections' });
  }

  async unblock(ctx: TenantContext, userId: string): Promise<void> {
    const net = await this.assertNetwork(ctx);
    const res = await net.network_blocks.deleteMany({ userId: ctx.userId, blockedUserId: userId });
    if (res.deletedCount) await this.changed([ctx.userId], { scope: 'blocks' });
  }

  /**
   * Mute: no notifications from somebody, by the same list as Settings → Notifications → hidden
   * people. Restrict: muted, and they don't see you online, typing or reading. Neither is told.
   */
  async quiet(
    ctx: TenantContext,
    userId: string,
    kind: 'mute' | 'restrict',
    on: boolean,
  ): Promise<void> {
    const net = await this.assertNetwork(ctx);
    if (userId === ctx.userId) throw new AppError('VALIDATION_FAILED', 'That is you');
    if (on) await this.requireProfile(userId);
    const u = await net.users.findOne(
      { _id: ctx.userId },
      { projection: { notificationPrefs: 1, restrictedIds: 1 } },
    );
    if (!u) throw notFound('Person');
    const prefs = readNotificationPrefs(u.notificationPrefs);
    const muted = new Set(prefs.content.hiddenSenderIds);
    if (on) muted.add(userId);
    else muted.delete(userId);
    if (muted.size > MAX_QUIET || (on && (u.restrictedIds?.length ?? 0) >= MAX_QUIET))
      throw new AppError('VALIDATION_FAILED', `You can do this for up to ${MAX_QUIET} people`);
    prefs.content.hiddenSenderIds = [...muted];
    const list = { restrictedIds: userId };
    await net.users.updateOne({ _id: ctx.userId }, {
      $set: { notificationPrefs: prefs },
      // Taking the mute away from a restricted person lifts the restriction as well.
      ...(on ? (kind === 'restrict' ? { $addToSet: list } : {}) : { $pull: list }),
    } as never);
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'notification-prefs:changed', { prefs });
    await this.changed([ctx.userId], { scope: 'connections' });
  }

  async blocks(ctx: TenantContext): Promise<NetworkPerson[]> {
    const net = await this.assertNetwork(ctx);
    const rows = await net.network_blocks.find({ userId: ctx.userId }).toArray();
    const ps = await net.network_profiles
      .find({ userId: { $in: rows.map((r) => r.blockedUserId) } })
      .toArray();
    return ps.map((p) => toPerson(p, STRANGER, ctx.userId));
  }

  // ─── invites for people not on the platform ────────────────────────────────

  private toInvite(i: NetworkInviteDoc, token: string | null): NetworkInvite {
    token ??= i.token ?? null;
    const url = token ? `${this.webBase}/join/n/${token}` : `${this.webBase}/join/n/…`;
    const now = new Date();
    return {
      inviteId: i._id,
      channel: i.channel,
      email: i.email,
      phone: i.phone,
      name: i.name,
      url,
      smsUrl:
        i.channel === 'sms' && i.phone && token
          ? `sms:${i.phone}?&body=${encodeURIComponent(`Join me on SampConnect: ${url}`)}`
          : null,
      delivery: i.delivery,
      status: i.status === 'accepted' ? 'accepted' : i.expiresAt < now ? 'expired' : 'pending',
      createdAt: i.createdAt.toISOString(),
      expiresAt: i.expiresAt.toISOString(),
    };
  }

  async createInvite(
    ctx: TenantContext,
    input: unknown,
    extra: { prospectId?: string } = {},
  ): Promise<NetworkInvite> {
    const net = await this.assertNetwork(ctx);
    const req = parse(CreateNetworkInviteSchema, input);
    return this.once(ctx, req.clientActionId, async () => {
      await this.rateLimit.consume('network_invite', ctx.userId);
      const me = await this.requireProfile(ctx.userId);
      if (me.homeTenantId && !(await this.policy.get(me.homeTenantId)).enabled)
        throw forbidden('Your organization turned off external connections');
      const token = randomBytes(24).toString('base64url');
      const now = new Date();
      const doc = await net.network_invites.insertOne({
        inviterId: ctx.userId,
        tokenHash: sha256(token),
        channel: req.channel,
        email: req.email ?? null,
        phone: req.phone ?? null,
        name: req.name ?? null,
        circle: req.circle,
        delivery: req.channel === 'link' ? null : 'not_configured',
        status: 'pending',
        acceptedBy: [],
        createdAt: now,
        expiresAt: new Date(now.getTime() + INVITE_DAYS * 86_400_000),
        // A link made for someone on your To invite list stays visible there to share again.
        ...(extra.prospectId ? { prospectId: extra.prospectId, token } : {}),
      });
      if (req.channel === 'email' && req.email) {
        const delivery = await this.sendInviteEmail(
          me,
          req.email,
          req.name ?? '',
          `${this.webBase}/join/n/${token}`,
        );
        doc.delivery = delivery;
        await net.network_invites.updateOne({ _id: doc._id }, { $set: { delivery } });
      }
      if (req.channel === 'sms' && req.phone) {
        const delivery = await this.sendInviteSms(me, req.phone, `${this.webBase}/join/n/${token}`);
        doc.delivery = delivery;
        await net.network_invites.updateOne({ _id: doc._id }, { $set: { delivery } });
      }
      await this.auditBoth(
        me,
        'network.invite_created',
        { type: 'invite', id: doc._id },
        { channel: req.channel },
      );
      await this.changed([ctx.userId], { scope: 'invites' });
      return this.toInvite(doc, token);
    });
  }

  /** Through the SMTP server set up in Integrations (the inviter's organization, else the platform). */
  private async sendInviteEmail(
    inviter: NetworkProfileDoc,
    email: string,
    name: string,
    url: string,
  ): Promise<'sent' | 'not_configured' | 'failed'> {
    if (!(await this.mailer.enabled(inviter.homeTenantId, 'network_invite')))
      return 'not_configured';
    const who =
      inviter.displayName +
      (inviter.organizationName && inviter.privacy.showOrganization
        ? ` (${inviter.organizationName})`
        : '');
    try {
      await this.mailer.send(
        inviter.homeTenantId,
        connectInviteMail({ to: { name, email }, from: inviter.displayName, who, link: url }),
        { category: 'network_invite' },
      );
      return 'sent';
    } catch {
      return 'failed';
    }
  }

  /**
   * Through the SMS provider set up in Integrations → Text messages (the inviter's organization,
   * else the platform). When nothing is set up the invite still carries an sms: link to send
   * from the person's own phone.
   */
  private async sendInviteSms(
    inviter: NetworkProfileDoc,
    phone: string,
    url: string,
  ): Promise<'sent' | 'not_configured' | 'failed'> {
    const sms = await this.settings.get(inviter.homeTenantId, 'sms').catch(() => null);
    if (!sms?.enabled || !sms.values.secret) return 'not_configured';
    try {
      await this.rateLimit.consume('network_sms', phone);
    } catch {
      return 'failed';
    }
    const text = `${inviter.displayName} invited you to connect on SampConnect: ${url}`;
    try {
      await sendSms(sms.values, phone, text);
      return 'sent';
    } catch {
      return 'failed';
    }
  }

  async invites(ctx: TenantContext): Promise<NetworkInvite[]> {
    const net = await this.assertNetwork(ctx);
    const rows = await net.network_invites
      .find({ inviterId: ctx.userId, personal: { $ne: true } } as never, {
        sort: { createdAt: -1 },
        limit: 200,
      })
      .toArray();
    return rows.map((r) => this.toInvite(r, null));
  }

  async invitePreview(token: string): Promise<NetworkInvitePreview> {
    const net = await this.net();
    const i = await net.network_invites.findOne({ tokenHash: sha256(token) });
    if (!i) throw notFound('Invite');
    const inviter = await this.requireProfile(i.inviterId);
    return { inviter: toPerson(inviter, OUTSIDER), valid: i.expiresAt > new Date() };
  }

  /** An existing account opens an invite link: connect straight away. */
  async acceptInvite(ctx: TenantContext, token: string): Promise<Connection> {
    const net = await this.assertNetwork(ctx);
    const i = await net.network_invites.findOne({ tokenHash: sha256(token) });
    if (!i || i.expiresAt < new Date()) throw notFound('Invite');
    if (i.inviterId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'This is your own invite');
    const me = await this.requireProfile(ctx.userId);
    return this.completeInvite(ctx, me, i);
  }

  private async completeInvite(
    ctx: TenantContext,
    me: NetworkProfileDoc,
    i: NetworkInviteDoc,
    newAccount = false,
  ): Promise<Connection> {
    const net = await this.net();
    const inviter = await this.requireProfile(i.inviterId);
    if (await this.hiddenFor(me.userId).then((h) => h.has(inviter.userId)))
      throw notFound('Invite');
    const reason = await this.policy.pairBlockedReason(me, inviter);
    if (reason) throw forbidden(reason);
    const now = new Date();
    await this.connect(me.userId, inviter.userId, i.circle, i.circle, now);
    await net.network_requests.updateMany(
      { pairKey: pairKey(me.userId, inviter.userId), status: 'pending' },
      { $set: { status: 'accepted', respondedAt: now } },
    );
    const first = !i.acceptedBy.includes(me.userId);
    await net.network_invites.updateOne({ _id: i._id }, {
      $set: { status: 'accepted' },
      $addToSet: { acceptedBy: me.userId },
      ...(first ? { $push: { joins: { userId: me.userId, at: now, newAccount } } } : {}),
    } as never);
    if (i.prospectId)
      await net.network_prospects.updateOne(
        { _id: i.prospectId, ownerId: inviter.userId },
        { $set: { joinedUserId: me.userId, updatedAt: now } },
      );
    if (first) {
      await this.notifications
        .notifyNetwork(
          await this.network.id(),
          inviter.userId,
          'invite_joined',
          toPerson(me, { ...STRANGER, connection: true }, inviter.userId),
          i._id,
          newAccount ? 'Joined SampConnect from your invite' : 'Connected through your invite',
          newAccount
            ? 'Joined SampConnect from your invite. You are connected.'
            : 'Accepted your invite. You are connected.',
        )
        .catch(() => undefined);
      await this.changed([inviter.userId], { scope: 'prospects' });
      // Referral reward: a new SampConnect account from the inviter's link (once per person).
      if (newAccount)
        void this.streaks.trackReferral(await this.network.id(), inviter.userId, me.userId);
    }
    await this.auditBoth(me, 'network.invite_accepted', { type: 'user', id: inviter.userId });
    await this.changed([me.userId, inviter.userId], { scope: 'connections' });
    await this.changed([inviter.userId], { scope: 'invites' });
    void ctx;
    return this.toConnection(i.circle, now, inviter);
  }

  // ─── personal invite link and who joined (docs/discovery.md) ─────────────────

  /** Your own invite link: one per person, never expires, works for everyone you share it with. */
  async personalInvite(ctx: TenantContext): Promise<PersonalInvite> {
    const net = await this.assertNetwork(ctx);
    const me = await this.requireProfile(ctx.userId);
    let doc = await net.network_invites.findOne({
      inviterId: ctx.userId,
      personal: true,
      expiresAt: { $gt: new Date() },
    } as never);
    if (!doc?.token) doc = await this.newPersonalInvite(ctx.userId);
    const url = `${this.webBase}/join/n/${doc.token}`;
    const all = await net.network_invites
      .find(
        { inviterId: ctx.userId },
        { projection: { personal: 1, channel: 1, joins: 1, acceptedBy: 1 } },
      )
      .toArray();
    const rows: { userId: string; at: Date | null; newAccount: boolean; via: InviteJoin['via'] }[] =
      [];
    const seen = new Set<string>();
    for (const i of all) {
      const via: InviteJoin['via'] = i.personal ? 'personal' : i.channel;
      for (const j of i.joins ?? [])
        if (!seen.has(j.userId)) {
          seen.add(j.userId);
          rows.push({ ...j, via });
        }
      // Invites accepted before joins were recorded.
      for (const id of i.acceptedBy)
        if (!seen.has(id)) {
          seen.add(id);
          rows.push({ userId: id, at: null, newAccount: false, via });
        }
    }
    const hidden = await this.hiddenFor(ctx.userId);
    const visible = rows.filter((r) => !hidden.has(r.userId));
    const [people, conns] = await Promise.all([
      net.network_profiles.find({ userId: { $in: visible.map((r) => r.userId) } }).toArray(),
      net.network_connections
        .find(
          { userId: ctx.userId, otherUserId: { $in: visible.map((r) => r.userId) } },
          { projection: { otherUserId: 1, connectedAt: 1 } },
        )
        .toArray(),
    ]);
    const connected = new Map(conns.map((c) => [c.otherUserId, c.connectedAt]));
    const joins: InviteJoin[] = visible
      .map((r) => {
        const p = people.find((x) => x.userId === r.userId);
        if (!p) return null;
        const at = r.at ?? connected.get(r.userId) ?? p.createdAt;
        return {
          person: toPerson(p),
          via: r.via,
          newAccount: r.newAccount,
          connected: connected.has(r.userId),
          joinedAt: at.toISOString(),
        };
      })
      .filter((x): x is InviteJoin => !!x)
      .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));
    return {
      url,
      messages: inviteMessages(me.displayName, url),
      stats: {
        sent: all.filter((i) => !i.personal).length,
        joined: joins.filter((j) => j.newAccount).length,
        connected: joins.filter((j) => j.connected).length,
      },
      joins,
    };
  }

  /** A new personal link; the old one stops working (for a link shared too widely). */
  async resetPersonalInvite(ctx: TenantContext): Promise<PersonalInvite> {
    const net = await this.assertNetwork(ctx);
    await net.network_invites.updateMany({ inviterId: ctx.userId, personal: true } as never, {
      $set: { expiresAt: new Date() },
    });
    await this.newPersonalInvite(ctx.userId);
    await this.changed([ctx.userId], { scope: 'invites' });
    return this.personalInvite(ctx);
  }

  private async newPersonalInvite(userId: string): Promise<NetworkInviteDoc> {
    const net = await this.net();
    const token = randomBytes(18).toString('base64url');
    const now = new Date();
    return net.network_invites.insertOne({
      inviterId: userId,
      tokenHash: sha256(token),
      token,
      personal: true,
      channel: 'link',
      email: null,
      phone: null,
      name: null,
      circle: 'business',
      delivery: null,
      status: 'pending',
      acceptedBy: [],
      joins: [],
      createdAt: now,
      expiresAt: new Date(now.getTime() + 100 * 365 * 86_400_000),
    });
  }

  /** Someone signed up with an email that is on To invite lists: mark them joined there. */
  private async matchProspects(userId: string, email: string) {
    const net = await this.net();
    const rows = await net.network_prospects
      .find({ email: email.toLowerCase(), joinedUserId: null }, { projection: { ownerId: 1 } })
      .toArray();
    if (!rows.length) return;
    await net.network_prospects.updateMany(
      { _id: { $in: rows.map((r) => r._id) } },
      { $set: { joinedUserId: userId, updatedAt: new Date() } },
    );
    await this.changed([...new Set(rows.map((r) => r.ownerId))], { scope: 'prospects' });
  }

  // ─── organizations listing their members (docs/discovery.md) ─────────────────

  /** Whether this work account is listed in SampConnect Network, and whether it opted out. */
  async listing(tenantId: string, userId: string) {
    const [policy, user, profile] = await Promise.all([
      this.policy.get(tenantId),
      this.db.for(tenantId).users.findOne({ _id: userId }, { projection: { networkUnlisted: 1 } }),
      this.net().then((n) =>
        n.network_profiles.findOne({ homeTenantId: tenantId, homeUserId: userId }),
      ),
    ]);
    const optedOut = !!user?.networkUnlisted;
    return {
      orgListsMembers: await this.listsMembers(tenantId),
      optedOut,
      listed: !!profile && !optedOut && profile.privacy.discoverableInSearch !== false,
    };
  }

  /** PUT /v1/network/link/listing from a work session: show me in the Network, or hide me. */
  async setListing(ctx: TenantContext, listed: boolean) {
    if (await this.network.isNetwork(ctx.tenantId)) throw forbidden('Use your privacy settings');
    await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: ctx.userId }, { $set: { networkUnlisted: !listed } });
    const net = await this.net();
    let p = await net.network_profiles.findOne({
      homeTenantId: ctx.tenantId,
      homeUserId: ctx.userId,
    });
    const policy = await this.policy.get(ctx.tenantId);
    if (!p && listed && policy.enabled && ctx.role !== 'guest')
      p = await this.ensureIdentity(ctx.tenantId, ctx.userId, undefined, { autoListed: true });
    if (p) {
      const privacy = {
        ...p.privacy,
        discoverableByName: listed,
        discoverableInSearch: listed,
        showInSuggestions: listed,
      };
      await net.network_profiles.updateOne(
        { userId: p.userId },
        { $set: { privacy, updatedAt: new Date() } },
      );
      await this.changed([p.userId], { scope: 'profile' });
    }
    return this.listing(ctx.tenantId, ctx.userId);
  }

  /**
   * Whether this workspace's people are listed: the Console lists everybody (docs/network.md →
   * Everybody is here), or the workspace chose to. Never when it turned the Network off.
   */
  private async listsMembers(tenantId: string): Promise<boolean> {
    const [policy, s] = await Promise.all([this.policy.get(tenantId), this.console.current()]);
    if (!policy.enabled) return false;
    if (s.workspaces.find((w) => w.tenantId === tenantId)?.off) return false;
    return s.listEveryone || policy.listMembers;
  }

  /**
   * A Network profile for every full member who hasn't
   * opted out, and the usual visibility for those only colleagues could find so far. Idempotent; runs when an admin turns it on and on a schedule for new members.
   */
  async listMembers(tenantId: string, limit = 1000): Promise<number> {
    if (!(await this.listsMembers(tenantId))) return 0;
    const t = this.db.for(tenantId);
    const members = await t.memberships
      .find({ role: { $ne: 'guest' } }, { projection: { userId: 1 }, limit: 20000 })
      .toArray();
    const net = await this.net();
    const have = new Set(
      (
        await net.network_profiles
          .find({ homeTenantId: tenantId }, { projection: { homeUserId: 1 } })
          .toArray()
      ).map((p) => p.homeUserId),
    );
    let made = await this.openToEveryone(tenantId);
    // Listed before photos came along with it.
    const bare = await net.network_profiles
      .find(
        { homeTenantId: tenantId, avatarUrl: { $exists: false } },
        { projection: { homeUserId: 1 }, limit: 5000 },
      )
      .toArray();
    for (const p of bare) await this.syncAvatar(tenantId, p.homeUserId!);
    const todo = [...new Set(members.map((m) => m.userId))].filter((id) => !have.has(id));
    if (!todo.length) return made;
    const users = await t.users
      .find({ _id: { $in: todo }, status: 'active', networkUnlisted: { $ne: true } } as never, {
        projection: { _id: 1 },
        limit,
      })
      .toArray();
    for (const u of users) {
      try {
        await this.ensureIdentity(tenantId, u._id, undefined, { autoListed: true });
        made += 1;
      } catch {
        // A member who can't be listed (deleted meanwhile) doesn't stop the rest.
      }
    }
    return made;
  }

  /** Profiles made so only colleagues could find them get the usual privacy. */
  private async openToEveryone(tenantId: string): Promise<number> {
    const net = await this.net();
    const rows = await net.network_profiles
      .find({ homeTenantId: tenantId, colleaguesOnly: true }, { limit: 5000 })
      .toArray();
    if (!rows.length) return 0;
    const out = new Set(
      (
        await this.db
          .for(tenantId)
          .users.find(
            {
              _id: { $in: rows.map((r) => r.homeUserId!) },
              $or: [{ networkUnlisted: true }, { status: { $ne: 'active' } }],
            } as never,
            { projection: { _id: 1 } },
          )
          .toArray()
      ).map((u) => u._id),
    );
    let n = 0;
    for (const p of rows) {
      if (out.has(p.homeUserId!)) continue;
      await net.network_profiles.updateOne(
        { _id: p._id },
        {
          $set: {
            privacy: await this.startingPrivacy(p.privacy),
            autoListed: true,
            updatedAt: new Date(),
          },
          $unset: { colleaguesOnly: '' },
        },
      );
      await this.indexer.reindex(p.userId);
      n += 1;
    }
    return n;
  }

  /** What a new profile starts with; the Console can start people with "ask for a message" on. */
  private async startingPrivacy(before?: NetworkPrivacy): Promise<NetworkPrivacy> {
    const { message } = await this.console.current();
    return {
      ...before,
      ...DEFAULT_NETWORK_PRIVACY,
      requireMessage: message.requiredByDefault,
    };
  }

  /**
   * People search from inside an organization (docs/discovery.md → Colleagues): members of your
   * own organization whose names match the search words get a colleagues-only Network identity,
   * so you find them in People even if they never opened the Social side. They stay hidden from
   * everyone outside the organization. Guests, deactivated members and members who turned off
   * "Show me in SampConnect Network" are left out. At most `limit` are made per search.
   */
  async ensureColleagues(homeTenantId: string, words: string[], limit = 10): Promise<number> {
    if (!words.length) return 0;
    const policy = await this.policy.get(homeTenantId);
    if (!policy.enabled) return 0;
    const t = this.db.for(homeTenantId);
    const users = await t.users
      .find(
        {
          status: 'active',
          networkUnlisted: { $ne: true },
          $and: words.map((w) => ({
            displayName: new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(w)}`, 'iu'),
          })),
        } as never,
        { projection: { _id: 1 }, limit: 50 },
      )
      .toArray();
    if (!users.length) return 0;
    const ids = users.map((u) => u._id);
    const net = await this.net();
    const [have, guests] = await Promise.all([
      net.network_profiles
        .find({ homeTenantId, homeUserId: { $in: ids } }, { projection: { homeUserId: 1 } })
        .toArray(),
      t.memberships
        .find({ userId: { $in: ids }, role: 'guest' }, { projection: { userId: 1 } })
        .toArray(),
    ]);
    const skip = new Set([...have.map((p) => p.homeUserId), ...guests.map((g) => g.userId)]);
    let made = 0;
    for (const id of ids) {
      if (made >= limit) break;
      if (skip.has(id)) continue;
      try {
        await this.ensureIdentity(homeTenantId, id, undefined, { colleaguesOnly: true });
        made += 1;
      } catch {
        // Deleted meanwhile, or a handle race: the next search tries again.
      }
    }
    return made;
  }

  // ─── directory for network sessions ────────────────────────────────────────

  /**
   * What GET /v1/users returns in the network: you, your connections and the people in your
   * conversations, with no email addresses. Never the whole network.
   */
  async directory(ctx: TenantContext) {
    const net = await this.net();
    const [conns, mine] = await Promise.all([
      net.network_connections
        .find({ userId: ctx.userId }, { projection: { otherUserId: 1 } })
        .toArray(),
      net.conversation_members
        .find({ userId: ctx.userId }, { projection: { conversationId: 1 } })
        .toArray(),
    ]);
    const coMembers = mine.length
      ? await net.conversation_members
          .find(
            { conversationId: { $in: mine.map((m) => m.conversationId) } },
            { projection: { userId: 1 }, limit: 20_000 },
          )
          .toArray()
      : [];
    const ids = [
      ...new Set([
        ctx.userId,
        ...conns.map((c) => c.otherUserId),
        ...coMembers.map((m) => m.userId),
      ]),
    ];
    const [users, profiles] = await Promise.all([
      net.users.find({ _id: { $in: ids } }).toArray(),
      net.network_profiles.find({ userId: { $in: ids } }).toArray(),
    ]);
    const byId = new Map(profiles.map((p) => [p.userId, p]));
    const connected = new Set(conns.map((c) => c.otherUserId));
    return users.map((u) => {
      const p = byId.get(u._id);
      const self = u._id === ctx.userId;
      const seen = p
        ? toPerson(p, { self, connection: connected.has(u._id), following: false }, ctx.userId)
        : null;
      const summary = toUserSummary(u, 'member', { self });
      return {
        ...summary,
        displayName: seen?.displayName ?? u.displayName,
        email: self ? (p?.email ?? '') : '',
        title: seen ? seen.headline || seen.organizationName : null,
        // A chat shows the photo and the words about somebody only to who may see them.
        ...(self
          ? {}
          : {
              avatarUrl: seen?.avatarUrl ? (summary.avatarUrl ?? null) : null,
              bio: null,
              phone: null,
              department: null,
            }),
        handle: p?.handle ?? null,
      };
    });
  }

  /** Audit a community action in the network and in the actor's organization. */
  async audit_(
    ctx: TenantContext,
    action: string,
    communityId: string,
    metadata: Record<string, unknown>,
  ) {
    await this.auditBoth(
      await this.requireProfile(ctx.userId),
      action,
      { type: 'community', id: communityId },
      metadata,
    );
  }

  async newId() {
    return newId();
  }
}
