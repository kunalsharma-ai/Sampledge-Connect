import { createHash, randomBytes } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import argon2 from 'argon2';
import type { Collection, Db } from 'mongodb';
import {
  AcceptInvitationSchema,
  CONSOLE_TENANT_SLUG,
  INVITATION_RESEND_SECONDS,
  INVITATION_ROLE_LABELS,
  InvitationPreviewSchema,
  type AccountInvitation,
  type EmailCategory,
  type InvitationKind,
  type InvitationPreview,
  type InvitationResult,
  type InvitationStatus,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { ARGON2_OPTIONS, type RequestMeta } from '../auth/auth.service.js';
import { assertPasswordAllowed } from '../auth/password-policy.js';
import { AppError, notFound, parse } from '../common/errors.js';
import { MONGO_DB } from '../database/database.module.js';
import type { MembershipDoc, TenantDoc, UserDoc } from '../database/documents.js';
import { newId, TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import {
  accountActivatedMail,
  activationReminderMail,
  invitationExpiredMail,
  invitationMail,
  invitationResentMail,
  welcomeMail,
} from '../mail/account-mail.js';
import { MailerService, type EmailDeliveryDoc, type OutgoingMail } from '../mail/mailer.service.js';
import { consoleDecision } from '../platform/console-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

export interface InvitationDoc {
  _id: string;
  tenantId: string;
  userId: string;
  email: string;
  /** sha256 of each link that still works; the links themselves are never stored. */
  tokenHashes: string[];
  status: InvitationStatus;
  invitedBy: { userId: string | null; name: string };
  createdAt: Date;
  expiresAt: Date;
  lastSentAt: Date | null;
  sentCount: number;
  lastDeliveryId: string | null;
  remindedAt: Date | null;
  acceptedAt: Date | null;
}

export interface CreateInvitationInput {
  tenantId: string;
  userId: string;
  invitedBy: { userId: string | null; name: string };
  ip?: string | null;
  /** false: make the link without emailing it (the console's "send it myself"). */
  send?: boolean;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SWEEP_MS = 5 * 60_000;
/** An expired invitation can still be renewed by its owner for this long. */
const RENEW_DAYS = 30;
/** Creating an account waits this long for the mail server; sending goes on after that. */
const WAIT_MS = 8000;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export function invitationKind(
  tenant: Pick<TenantDoc, 'slug'>,
  m: Pick<MembershipDoc, 'role' | 'adminAccess'>,
): InvitationKind {
  if (tenant.slug === CONSOLE_TENANT_SLUG) return 'console_admin';
  if (m.role === 'owner') return 'super_admin_primary';
  if (m.role === 'admin') return m.adminAccess?.level === 'full' ? 'super_admin' : 'admin';
  return m.role;
}

/**
 * Account invitations (docs/email.md → Invitations). Whoever creates an account, in the console
 * or in an organization, calls `create` once: the person gets an email with a one-time link,
 * confirms the address by opening it and chooses their own password. Until then nobody knows a
 * password for the account. There is one invitation per account; sending it again replaces the
 * link.
 */
@Injectable()
export class InvitationsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger(InvitationsService.name);
  private readonly col: Collection<InvitationDoc>;
  private readonly deliveries: Collection<EmailDeliveryDoc>;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly mailer: MailerService,
    private readonly mails: AccountMailService,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
    private readonly realtime: RealtimePublisher,
    @Inject(MONGO_DB) mongo: Db,
  ) {
    this.col = mongo.collection<InvitationDoc>('account_invitations');
    this.deliveries = mongo.collection<EmailDeliveryDoc>('email_deliveries');
  }

  onModuleInit() {
    this.timer = setInterval(() => void runJob('invitations.sweep', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------- creating and sending ----------

  /** Call once, after the account and its membership exist. */
  async create(input: CreateInvitationInput): Promise<InvitationResult> {
    const { tenantId, userId } = input;
    const user = await this.db.for(tenantId).users.findOne({ _id: userId });
    if (!user) throw notFound('Person');
    await this.db.for(tenantId).users.updateOne({ _id: userId }, { $set: { pendingInvite: true } });
    const { token, hash } = this.newToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + (await this.mails.options()).inviteDays * DAY);
    const doc = (await this.col.findOneAndUpdate(
      { tenantId, userId },
      {
        $set: {
          email: user.email,
          tokenHashes: [hash],
          status: 'pending',
          invitedBy: input.invitedBy,
          expiresAt,
          lastSentAt: input.send === false ? null : now,
          sentCount: input.send === false ? 0 : 1,
          lastDeliveryId: null,
          remindedAt: null,
          acceptedAt: null,
        },
        $setOnInsert: { _id: newId(), createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    ))!;
    await this.mailer.supersede(doc._id);
    await this.record(doc, 'member.invitation_sent', input.invitedBy.userId, input.ip ?? null, {
      email: user.email,
      emailed: input.send !== false,
    });
    return this.issue(doc, token, input.send === false ? null : 'first');
  }

  /**
   * Instead of `create`, for somebody who already signs in with a Sampledge account
   * (docs/sampledge-account.md → Trials): the account is active, and the email leads to `link`,
   * where there is no password to choose.
   */
  async welcome(input: Omit<CreateInvitationInput, 'send'> & { link: string }): Promise<void> {
    const { tenantId, userId } = input;
    const now = new Date();
    const user = await this.db.for(tenantId).users.findOne({ _id: userId });
    if (!user) throw notFound('Person');
    const doc = (await this.col.findOneAndUpdate(
      { tenantId, userId },
      {
        $set: {
          email: user.email,
          tokenHashes: [],
          status: 'accepted',
          invitedBy: input.invitedBy,
          expiresAt: now,
          lastSentAt: now,
          sentCount: 1,
          lastDeliveryId: null,
          remindedAt: null,
          acceptedAt: now,
        },
        $setOnInsert: { _id: newId(), createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    ))!;
    await this.mailer.supersede(doc._id);
    await this.record(doc, 'member.invitation_sent', input.invitedBy.userId, input.ip ?? null, {
      email: user.email,
      emailed: true,
    });
    const who = (await this.person(doc))!;
    const sending = this.mailer
      .deliver(
        tenantId,
        welcomeMail({
          to: { name: user.displayName, email: user.email },
          brand: await this.mails.brand(who.tenant),
          link: input.link,
        }),
        {
          category: `invite_${who.kind}`,
          userId,
          invitationId: doc._id,
          retry: true,
          validUntil: new Date(now.getTime() + 3 * DAY),
        },
      )
      .then((d) =>
        this.col.updateOne({ _id: doc._id }, { $set: { lastDeliveryId: d._id } }).then(() => d),
      );
    await Promise.race([sending, new Promise((r) => setTimeout(r, WAIT_MS).unref())]);
    this.changed(tenantId, userId);
  }

  /**
   * Sends the invitation again with a new link; earlier links stop working. Repeated clicks
   * within a minute send nothing.
   */
  async resend(
    tenantId: string,
    userId: string,
    by: { userId: string | null; name: string } | null,
    ip: string | null = null,
  ): Promise<InvitationResult> {
    const now = new Date();
    const { token, hash } = this.newToken();
    const expiresAt = new Date(now.getTime() + (await this.mails.options()).inviteDays * DAY);
    const doc = await this.col.findOneAndUpdate(
      {
        tenantId,
        userId,
        status: { $in: ['pending', 'expired'] },
        $or: [
          { lastSentAt: null },
          { lastSentAt: { $lte: new Date(now.getTime() - INVITATION_RESEND_SECONDS * 1000) } },
        ],
      },
      {
        $set: {
          tokenHashes: [hash],
          status: 'pending',
          expiresAt,
          lastSentAt: now,
          remindedAt: null,
          ...(by ? { invitedBy: by } : {}),
        },
        $inc: { sentCount: 1 },
      },
      { returnDocument: 'after' },
    );
    if (!doc) {
      const cur = await this.col.findOne({ tenantId, userId });
      if (!cur) throw notFound('Invitation');
      if (cur.status === 'accepted')
        throw new AppError('CONFLICT', 'This person has already activated their account.');
      if (cur.status === 'revoked')
        throw new AppError(
          'CONFLICT',
          'This invitation was cancelled. Reactivate the account to invite them again.',
        );
      const wait = cur.lastSentAt!.getTime() + INVITATION_RESEND_SECONDS * 1000 - now.getTime();
      throw new AppError(
        'RATE_LIMITED',
        `This invitation was sent moments ago. You can send it again in ${Math.max(1, Math.ceil(wait / 1000))} seconds.`,
        { reason: 'invitation_resend_wait' },
        Math.max(1000, wait),
      );
    }
    await this.mailer.supersede(doc._id);
    await this.record(doc, 'member.invitation_resent', by?.userId ?? null, ip, {
      email: doc.email,
    });
    return this.issue(doc, token, 'again');
  }

  /**
   * Cancels the invitation: its links stop working and the unused account is deactivated, which
   * frees its place. An organization's Super Admin account stays, so they can be invited again.
   */
  async revoke(tenantId: string, userId: string, byUserId: string | null, ip: string | null) {
    // `byUserId` null = the console. Nobody inside undoes an account whose role it fixed.
    if (byUserId) {
      const held = await this.db.for(tenantId).memberships.findOne({ userId });
      if (held?.roleLock || held?.consoleLock) throw consoleDecision();
    }
    const doc = await this.col.findOneAndUpdate(
      { tenantId, userId, status: { $in: ['pending', 'expired'] } },
      { $set: { status: 'revoked', tokenHashes: [] } },
      { returnDocument: 'after' },
    );
    if (!doc) throw notFound('Open invitation');
    await this.mailer.supersede(doc._id);
    const t = this.db.for(tenantId);
    const m = await t.memberships.findOne({ userId });
    if (m?.role !== 'owner')
      await t.users.updateOne(
        { _id: userId, pendingInvite: true },
        { $set: { status: 'deactivated' } },
      );
    await this.record(doc, 'member.invitation_revoked', byUserId, ip, { email: doc.email });
    this.changed(tenantId, userId);
    return this.toDto(doc);
  }

  /** A deactivated account is back: someone who never activated it is invited again. */
  async reactivated(
    tenantId: string,
    userId: string,
    by: { userId: string | null; name: string },
  ): Promise<void> {
    const u = await this.db.for(tenantId).users.findOne({ _id: userId });
    if (u?.pendingInvite) await this.create({ tenantId, userId, invitedBy: by });
    else await this.mails.accessChanged(tenantId, userId, 'reactivated');
  }

  private newToken() {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: sha256(token) };
  }

  private async issue(
    doc: InvitationDoc,
    token: string,
    how: 'first' | 'again' | null,
  ): Promise<InvitationResult> {
    let delivery: EmailDeliveryDoc | null = null;
    if (how) {
      const sending = this.email(doc, token, how);
      delivery = await Promise.race([
        sending,
        new Promise<null>((r) => setTimeout(() => r(null), WAIT_MS).unref()),
      ]);
    }
    this.changed(doc.tenantId, doc.userId);
    const emailed = delivery?.status === 'sent';
    const invitation = await this.toDto(
      (await this.col.findOne({ _id: doc._id })) ?? doc,
      delivery ?? undefined,
    );
    return {
      invitation,
      emailed,
      // Only when it didn't go out: otherwise opening it would prove nothing about the address.
      link: how && (!delivery || emailed) ? null : this.link(token),
      expiresAt: doc.expiresAt.toISOString(),
    };
  }

  private link(token: string) {
    // In the fragment, so it never reaches server logs or referrers.
    return `${this.mails.webBase}/activate#token=${token}`;
  }

  private async email(
    doc: InvitationDoc,
    token: string,
    how: 'first' | 'again' | 'reminder' | 'expired',
  ): Promise<EmailDeliveryDoc | null> {
    const who = await this.person(doc);
    if (!who) return null;
    const input = {
      to: { name: who.user.displayName, email: doc.email },
      brand: await this.mails.brand(who.tenant),
      kind: who.kind,
      invitedBy: doc.invitedBy.name,
      link: this.link(token),
      loginUrl: this.mails.loginUrl(who.tenant),
      expiresAt: doc.expiresAt,
    };
    const [mail, category]: [OutgoingMail, EmailCategory] =
      how === 'first'
        ? [invitationMail(input), `invite_${who.kind}`]
        : how === 'again'
          ? [invitationResentMail(input), 'invite_resent']
          : how === 'reminder'
            ? [activationReminderMail(input), 'account_activation']
            : [invitationExpiredMail(input), 'invite_expired'];
    const delivery = await this.mailer.deliver(doc.tenantId, mail, {
      category,
      userId: doc.userId,
      invitationId: doc._id,
      retry: true,
      validUntil: how === 'expired' ? new Date(Date.now() + 3 * DAY) : doc.expiresAt,
    });
    // A newer link may have replaced this one while the mail server was slow to answer.
    const current = await this.col.updateOne(
      { _id: doc._id, tokenHashes: sha256(token) },
      { $set: { lastDeliveryId: delivery._id } },
    );
    if (!current.matchedCount && delivery.sealed) await this.mailer.supersede(doc._id);
    return delivery;
  }

  private async person(doc: Pick<InvitationDoc, 'tenantId' | 'userId'>) {
    const t = this.db.for(doc.tenantId);
    const [tenant, user, m] = await Promise.all([
      this.db.tenants.findOne({ _id: doc.tenantId }),
      t.users.findOne({ _id: doc.userId }),
      t.memberships.findOne({ userId: doc.userId }),
    ]);
    if (!tenant || !user || !m) return null;
    return { tenant, user, kind: invitationKind(tenant, m) };
  }

  // ---------- the invited person ----------

  private async byToken(token: string): Promise<InvitationDoc | null> {
    return this.col.findOne({ tokenHashes: sha256(token) });
  }

  private invalid() {
    return new AppError(
      'NOT_FOUND',
      'This invitation link is no longer valid. A newer one may be in your inbox; otherwise ask your administrator to send it again.',
    );
  }

  private statusOf(doc: InvitationDoc): InvitationStatus {
    return doc.status === 'pending' && doc.expiresAt <= new Date() ? 'expired' : doc.status;
  }

  private usable(who: { tenant: TenantDoc; user: UserDoc } | null, doc: InvitationDoc) {
    return (
      !!who &&
      who.tenant.status === 'active' &&
      who.user.status === 'active' &&
      !who.user.deletedAt &&
      !(who.user.hold && (!who.user.hold.until || who.user.hold.until > new Date())) &&
      who.user.email === doc.email
    );
  }

  async preview(body: unknown, meta: RequestMeta): Promise<InvitationPreview> {
    const { token } = parse(InvitationPreviewSchema, body);
    await this.rateLimit.consume('invitation_ip', meta.ip ?? 'unknown');
    const doc = await this.byToken(token);
    const who = doc && (await this.person(doc));
    if (!doc || !who || !this.usable(who, doc)) throw this.invalid();
    const brand = await this.mails.brand(who.tenant);
    return {
      status: this.statusOf(doc),
      name: who.user.displayName,
      email: doc.email,
      roleLabel: INVITATION_ROLE_LABELS[who.kind],
      organizationName: brand.organizationName ?? `${brand.appName} console`,
      appName: brand.appName,
      invitedByName: doc.invitedBy.name,
      expiresAt: doc.expiresAt.toISOString(),
      supportEmail: brand.supportEmail,
      // A Console Admin never signs in this way (docs/sampledge-account.md).
      sampledge: who.kind !== 'console_admin',
    };
  }

  /** Who an open invitation is for. Throws when its link no longer works. */
  async open(token: string) {
    const doc = await this.byToken(token);
    const who = doc && (await this.person(doc));
    if (!doc || !who || !this.usable(who, doc)) throw this.invalid();
    if (this.statusOf(doc) === 'expired')
      throw new AppError('CONFLICT', 'This invitation has expired. Ask for a new one.', {
        reason: 'invitation_expired',
      });
    if (doc.status !== 'pending')
      throw new AppError('CONFLICT', 'This account is already active. Sign in instead.', {
        reason: 'invitation_accepted',
      });
    return { doc, who };
  }

  /** Sets the password and switches the account on. The link works once. */
  async accept(body: unknown, meta: RequestMeta): Promise<{ tenantSlug: string; email: string }> {
    const req = parse(AcceptInvitationSchema, body);
    await this.rateLimit.consume('invitation_ip', meta.ip ?? 'unknown');
    await this.open(req.token);
    await assertPasswordAllowed(this.db, req.newPassword);
    return this.activate(req.token, req.newPassword, meta);
  }

  /** `password` null: the person signs in with a Sampledge account instead (docs/sampledge-account.md). */
  async activate(
    token: string,
    password: string | null,
    meta: RequestMeta,
  ): Promise<{ tenantSlug: string; email: string }> {
    const { doc, who } = await this.open(token);
    const passwordHash = password === null ? null : await argon2.hash(password, ARGON2_OPTIONS);
    // Two clicks at once: only one of them gets past this line.
    const claimed = await this.col.findOneAndUpdate(
      {
        _id: doc._id,
        status: 'pending',
        tokenHashes: sha256(token),
        expiresAt: { $gt: new Date() },
      },
      { $set: { status: 'accepted', acceptedAt: new Date() } },
    );
    if (!claimed) throw this.invalid();
    const t = this.db.for(doc.tenantId);
    await t.users.updateOne(
      { _id: doc.userId },
      {
        $set: {
          ...(passwordHash ? { passwordHash, passwordChangedAt: new Date() } : {}),
          mustChangePassword: false,
          passwordUnset: !passwordHash,
          pendingInvite: false,
          emailVerifiedAt: new Date(),
        },
      },
    );
    await this.mailer.supersede(doc._id);
    await this.audit.record({
      tenantId: doc.tenantId,
      actorId: doc.userId,
      action: 'member.account_activated',
      target: { type: 'user', id: doc.userId },
      ...meta,
    });
    this.changed(doc.tenantId, doc.userId);
    void this.mailer
      .deliver(
        doc.tenantId,
        accountActivatedMail({
          to: { name: who.user.displayName, email: doc.email },
          brand: await this.mails.brand(who.tenant),
          role: INVITATION_ROLE_LABELS[who.kind],
          loginUrl: this.mails.loginUrl(who.tenant),
        }),
        {
          category: 'account_activated',
          userId: doc.userId,
          retry: true,
          validUntil: new Date(Date.now() + 3 * DAY),
        },
      )
      .catch((e: Error) => this.log.warn(`activated email: ${e.message}`));
    return { tenantSlug: who.tenant.slug, email: doc.email };
  }

  /** "Get a new invitation" on an expired link: goes to the same address, never to the page. */
  async renew(body: unknown, meta: RequestMeta): Promise<{ sent: true }> {
    const { token } = parse(InvitationPreviewSchema, body);
    await this.rateLimit.consume('invitation_ip', meta.ip ?? 'unknown');
    const doc = await this.byToken(token);
    const who = doc && (await this.person(doc));
    if (
      !doc ||
      !who ||
      !this.usable(who, doc) ||
      this.statusOf(doc) !== 'expired' ||
      doc.expiresAt.getTime() < Date.now() - RENEW_DAYS * DAY
    )
      throw this.invalid();
    await this.rateLimit.consume('invitation_renew', doc._id);
    const r = await this.resend(doc.tenantId, doc.userId, null, meta.ip ?? null);
    if (r.invitation.delivery?.status === 'failed')
      throw new AppError(
        'UNAVAILABLE',
        'The email couldn’t be sent. Ask your administrator to send the invitation again.',
      );
    return { sent: true };
  }

  // ---------- lists ----------

  async list(tenantId: string): Promise<AccountInvitation[]> {
    const rows = await this.col
      .find({ tenantId, status: { $in: ['pending', 'expired'] } })
      .sort({ createdAt: -1 })
      .limit(1000)
      .toArray();
    return Promise.all(rows.map((r) => this.toDto(r)));
  }

  private async toDto(doc: InvitationDoc, known?: EmailDeliveryDoc): Promise<AccountInvitation> {
    const who = await this.person(doc);
    const d =
      known ??
      (doc.lastDeliveryId ? await this.deliveries.findOne({ _id: doc.lastDeliveryId }) : null);
    return {
      id: doc._id,
      userId: doc.userId,
      name: who?.user.displayName ?? doc.email,
      email: doc.email,
      roleLabel: who ? INVITATION_ROLE_LABELS[who.kind] : 'Member',
      status: this.statusOf(doc),
      expiresAt: doc.expiresAt.toISOString(),
      createdAt: doc.createdAt.toISOString(),
      lastSentAt: doc.lastSentAt?.toISOString() ?? null,
      invitedByName: doc.invitedBy.name,
      delivery: d ? { status: d.status, failureReason: d.failureReason } : null,
    };
  }

  // ---------- reminders and expiry ----------

  /** A reminder a day before the end, and an email when an invitation has ended. */
  async sweep(): Promise<void> {
    const now = new Date();
    for (let i = 0; i < 100; i++) {
      const { token, hash } = this.newToken();
      const doc = await this.col.findOneAndUpdate(
        { status: 'pending', expiresAt: { $lte: now } },
        // The new link can only ask for a new invitation: accepting needs a pending one.
        { $set: { status: 'expired' }, $push: { tokenHashes: { $each: [hash], $slice: -4 } } },
        { returnDocument: 'after' },
      );
      if (!doc) break;
      this.changed(doc.tenantId, doc.userId);
      await this.notify(doc, token, 'expired');
    }
    for (let i = 0; i < 100; i++) {
      const { token, hash } = this.newToken();
      const doc = await this.col.findOneAndUpdate(
        {
          status: 'pending',
          remindedAt: null,
          expiresAt: { $gt: now, $lte: new Date(now.getTime() + DAY) },
          // Not when it was only just sent (invitations that last a day).
          lastSentAt: { $lte: new Date(now.getTime() - DAY) },
        },
        {
          $set: { remindedAt: now },
          $push: { tokenHashes: { $each: [hash], $slice: -4 } },
        },
        { returnDocument: 'after' },
      );
      if (!doc) break;
      await this.notify(doc, token, 'reminder');
    }
  }

  private async notify(doc: InvitationDoc, token: string, how: 'reminder' | 'expired') {
    const who = await this.person(doc);
    if (!who || !this.usable(who, doc)) return;
    await this.email(doc, token, how).catch((e: Error) =>
      this.log.warn(`invitation ${how} email: ${e.message}`),
    );
  }

  // ---------- helpers ----------

  private changed(tenantId: string, userId: string) {
    this.realtime.toTenant(tenantId, 'directory:updated', { userId });
    this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'access' });
    this.realtime.toPlatform('platform:changed', { area: 'orgs', tenantId });
  }

  private record(
    doc: InvitationDoc,
    action: string,
    actorId: string | null,
    ip: string | null,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.record({
      tenantId: doc.tenantId,
      actorId,
      action,
      target: { type: 'user', id: doc.userId },
      ip,
      metadata,
    });
  }
}
