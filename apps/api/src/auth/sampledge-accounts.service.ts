import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import argon2 from 'argon2';
import type { Redis } from 'ioredis';
import { jwtVerify } from 'jose';
import {
  LOGIN_MESSAGES,
  NETWORK_TENANT_SLUG,
  SAMPLEDGE_ACCOUNT,
  SAMPLEDGE_PROVIDER,
  SampledgeChooseSchema,
  SampledgeClaimSchema,
  SampledgeConfirmSchema,
  orgState,
  type LoginWorkspaceChoice,
  type SampledgeOutcome,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  IdentitySession,
  MembershipDoc,
  SocialAuthEventDoc,
  SocialIdentityDoc,
  TenantDoc,
  UserDoc,
} from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { decryptSecret } from '../integration-settings/cipher.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { sampledgeLinkedMail } from '../mail/account-mail.js';
import { MailerService } from '../mail/mailer.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { SafetyGate } from '../safety/gate.js';
import { AuthService, loginFailure, type RequestMeta } from './auth.service.js';
import { MfaService } from './mfa.service.js';
import {
  ARCHIVED_MESSAGE,
  LOCKED_MESSAGE,
  SUSPENDED_MESSAGE,
  SessionService,
  TERMINATED_MESSAGE,
  activeHold,
} from './session.service.js';
import { passwordLoginAllowed } from './sso-settings.js';
import { SocialProviderDirectory } from './social-providers.js';
import { readSocialSettings } from './social-settings.js';

type Device = { deviceId: string; name: string; platform: string };
/** On the identity server. `email` only when it is confirmed there; it is never the link. */
export interface SampledgePerson {
  issuer: string;
  subject: string;
  email: string | null;
}
/** Somebody who came back from the identity server. */
export interface SampledgeArrival extends SampledgePerson {
  /** For the audit log: a button such as google on the identity server, or null. */
  button: string | null;
  sid: string | null;
  /** Encrypted. */
  idToken: string | null;
  device: Device;
  /** Started from this signed-in account's settings: only it can be connected. */
  by?: { tenantId: string; userId: string };
}

interface Account {
  tenant: TenantDoc;
  user: UserDoc;
  membership: MembershipDoc;
  /** `confirmed`: this account's own email was confirmed in SampConnect too. */
  state: 'linked' | 'confirmed' | 'unconfirmed';
  link: SocialIdentityDoc | null;
  /** Why it can't be opened this way, in SampConnect's own words. */
  refused: string | null;
  /** Its organization wants its own login provider. */
  sso: boolean;
}
type How = 'email' | 'password' | 'connect' | 'invitation' | 'trial';

const TICKET_TTL_S = 900;
const MAX = 50;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const ticketKey = (t: string) => `sampledge:t:${sha256(t)}`;
const personId = (issuer: string, subject: string) => sha256(`${issuer} ${subject}`);
const BACKCHANNEL = 'http://schemas.openid.net/event/backchannel-logout';
const sameIssuer = (a: string, b: string) => a.replace(/\/+$/, '') === b.replace(/\/+$/, '');

/**
 * One Sampledge account for every Samp app (docs/sampledge-account.md): which SampConnect accounts
 * somebody may open with it, connecting them, and ending their sessions. The identity server keeps
 * the email and password; SampConnect keeps its accounts, roles and its own passwords.
 *
 * Console accounts are left out of everything here, as if they did not exist.
 */
@Injectable()
export class SampledgeAccounts {
  private readonly log = new Logger('Sampledge');

  constructor(
    private readonly db: TenantDb,
    private readonly settings: IntegrationSettingsService,
    private readonly directory: SocialProviderDirectory,
    private readonly auth: AuthService,
    private readonly mfa: MfaService,
    private readonly sessions: SessionService,
    private readonly gate: SafetyGate,
    private readonly operators: PlatformAdmins,
    private readonly invitations: InvitationsService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
    private readonly mails: AccountMailService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    @Inject(APP_CONFIG) private readonly env: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async config() {
    const s = await readSocialSettings(this.settings);
    return s?.sampledge ? s : null;
  }

  async enabled() {
    return !!(await this.config());
  }

  /** The page that starts the sign-in at once. */
  get startUrl() {
    return `${this.mails.webBase}/sampledge`;
  }

  // ─── whose accounts ───────────────────────────────────────────────────────

  /** Linked accounts, and accounts with this confirmed email that could be linked. */
  private async accounts(p: SampledgePerson): Promise<Account[]> {
    const hidden = await this.operators.consoleId();
    const links = await this.db.socialIdentities
      .find({ issuer: p.issuer, subject: p.subject, tenantId: { $ne: hidden } })
      .limit(MAX)
      .toArray();
    const users = this.db.raw.collection<UserDoc>('users');
    const [mine, same] = await Promise.all([
      users.find({ _id: { $in: links.map((l) => l.userId) } }).toArray(),
      p.email
        ? users
            .find({
              email: p.email,
              // One account of a workspace at most, and the linked one comes first.
              tenantId: { $nin: [hidden, ...links.map((l) => l.tenantId)] },
              removedAt: null,
              deletedAt: null,
            })
            .limit(MAX)
            .toArray()
        : [],
    ]);
    const others = await this.db.socialIdentities
      .find({ userId: { $in: same.map((u) => u._id) } })
      .toArray();
    const found = await Promise.all(
      [...mine, ...same].map(async (user): Promise<Account | null> => {
        const link =
          links.find((l) => l.userId === user._id && l.tenantId === user.tenantId) ?? null;
        const theirs = others.filter((o) => o.userId === user._id && o.tenantId === user.tenantId);
        // It belongs to somebody else's Sampledge account already.
        if (!link && theirs.some((o) => o.provider === SAMPLEDGE_PROVIDER)) return null;
        const [tenant, membership, operator] = await Promise.all([
          this.db.tenants.findOne({ _id: user.tenantId }),
          this.db.for(user.tenantId).memberships.findOne({ userId: user._id }),
          this.db.platformAdmins.findOne({ tenantId: user.tenantId, userId: user._id }),
        ]);
        if (!tenant || !membership || operator) return null;
        const confirmed =
          !!user.emailVerifiedAt ||
          theirs.some((o) => o.emailVerified && o.email?.toLowerCase() === user.email);
        const sso = !(await passwordLoginAllowed(this.settings, tenant._id, membership.role));
        return {
          tenant,
          user,
          membership,
          link,
          state: link ? 'linked' : confirmed ? 'confirmed' : 'unconfirmed',
          refused: await this.refusal(tenant, user),
          sso,
        };
      }),
    );
    return found.filter((a) => a !== null).slice(0, MAX);
  }

  private async refusal(tenant: TenantDoc, user: UserDoc): Promise<string | null> {
    const org = orgState(tenant);
    if (org !== 'active')
      return { archived: ARCHIVED_MESSAGE, terminated: TERMINATED_MESSAGE, locked: LOCKED_MESSAGE, suspended: SUSPENDED_MESSAGE }[org]; // prettier-ignore
    if (user.status !== 'active') return LOGIN_MESSAGES.account_deactivated;
    const hold = activeHold(user.hold);
    if (hold)
      return hold.kind === 'locked'
        ? LOGIN_MESSAGES.account_locked
        : LOGIN_MESSAGES.account_suspended;
    const b = await this.gate.signInBlock(tenant._id, user._id);
    return b ? LOGIN_MESSAGES[b.reason] : null;
  }

  private choice(a: Account): LoginWorkspaceChoice {
    const personal = a.tenant.slug === NETWORK_TENANT_SLUG;
    return {
      slug: a.tenant.slug,
      name: personal ? 'SampConnect Network' : a.tenant.name,
      personal,
    };
  }

  /** Suspended in every app. Checked before anything else, also when nothing is linked yet. */
  async assertActive(p: Pick<SampledgePerson, 'issuer' | 'subject'>) {
    const d = await this.db.sampledgePeople.findOne({ _id: personId(p.issuer, p.subject) });
    if (d && !d.active) throw loginFailure('sampledge_suspended');
  }

  // ─── signing in ───────────────────────────────────────────────────────────

  /** Back from the identity server (SocialService.callback). */
  async arrived(
    p: SampledgeArrival,
    meta: RequestMeta,
    invitation?: string,
  ): Promise<SampledgeOutcome> {
    await this.assertActive(p);
    if (invitation) return this.acceptInvitation(p, invitation, meta);
    const all = await this.accounts(p);
    const open = all.filter((a) => !a.refused && !a.sso);
    if (open.length === 1) return this.enter(open[0]!, p, meta);
    if (open.length)
      return {
        kind: 'choose',
        ticket: await this.saveTicket(p),
        workspaces: open.map((a) => this.choice(a)),
      };
    if (!all.length)
      return {
        kind: 'no_access',
        ticket: await this.saveTicket(p),
        email: p.email,
        registerUrl: this.registerUrl(),
      };
    const sso = all.find((a) => a.sso && !a.refused);
    throw new AppError(
      'FORBIDDEN',
      sso
        ? `${sso.tenant.name} uses its own single sign-on. On the sign-in page, enter the workspace “${sso.tenant.slug}” and use its single sign-on button.`
        : all[0]!.refused!,
    );
  }

  private async pick(ticket: string, slug: string) {
    const p = await this.readTicket(ticket);
    await this.assertActive(p);
    const a = (await this.accounts(p)).find((x) => x.tenant.slug === slug && !x.refused && !x.sso);
    if (!a) throw new AppError('NOT_FOUND', 'That account can’t be opened with this sign-in');
    return { p, a };
  }

  async choose(input: unknown, meta: RequestMeta): Promise<SampledgeOutcome> {
    const req = parse(SampledgeChooseSchema, input);
    const { p, a } = await this.pick(req.ticket, req.slug);
    await this.redis.del(ticketKey(req.ticket));
    return this.enter(a, { ...p, device: req.device }, meta);
  }

  private async enter(
    a: Account,
    p: SampledgeArrival,
    meta: RequestMeta,
  ): Promise<SampledgeOutcome> {
    if (a.state === 'unconfirmed')
      return {
        kind: 'confirm',
        ticket: await this.saveTicket(p),
        workspace: this.choice(a),
        email: a.user.email,
        hasPassword: !a.user.passwordUnset && !a.user.pendingInvite,
      };
    if (a.state === 'confirmed') await this.link(a.tenant._id, a.user._id, p, 'email', meta);
    return this.signIn(a.tenant._id, a.user._id, p, meta, a.state === 'confirmed');
  }

  /** Same email, never confirmed here: its password, once, shows that the account is theirs. */
  async confirm(input: unknown, meta: RequestMeta): Promise<SampledgeOutcome> {
    const req = parse(SampledgeConfirmSchema, input);
    const { p, a } = await this.pick(req.ticket, req.slug);
    await this.rateLimit.assertNotBlocked('login_account', a.user.email);
    if (!(await argon2.verify(a.user.passwordHash, req.password).catch(() => false))) {
      await this.rateLimit.penalize('login_account', a.user.email);
      await this.audit.record({
        tenantId: a.tenant._id,
        actorId: a.user._id,
        action: 'auth.login_failed',
        metadata: { reason: 'wrong_password', method: 'social:sampledge' },
        ...meta,
      });
      throw loginFailure('wrong_password');
    }
    await this.rateLimit.clear('login_account', a.user.email);
    await this.redis.del(ticketKey(req.ticket));
    const arrival = { ...p, device: req.device };
    if (!a.link) await this.link(a.tenant._id, a.user._id, arrival, 'password', meta);
    return this.signIn(a.tenant._id, a.user._id, arrival, meta, !a.link);
  }

  /** The emailed link proves the address, so with the same email the account is linked at once. */
  private async acceptInvitation(p: SampledgeArrival, token: string, meta: RequestMeta) {
    const { doc, who } = await this.invitations.open(token);
    if (who.kind === 'console_admin')
      throw new AppError('FORBIDDEN', 'Choose a password for this account on the invitation page.');
    if (p.email !== doc.email)
      throw new AppError(
        'FORBIDDEN',
        `This invitation is for ${doc.email}, and your Sampledge account has another email. Open the link in the email again and choose a password, or use the Sampledge account with that address.`,
      );
    const m = (await this.db.for(doc.tenantId).memberships.findOne({ userId: doc.userId }))!;
    if (!(await passwordLoginAllowed(this.settings, doc.tenantId, m.role)))
      throw new AppError('FORBIDDEN', 'Your organization requires its own single sign-on.');
    await this.assertFree(doc.tenantId, doc.userId, p);
    await this.invitations.activate(token, null, meta);
    await this.link(doc.tenantId, doc.userId, p, 'invitation', meta);
    return this.signIn(doc.tenantId, doc.userId, p, meta, true);
  }

  private async signIn(
    tenantId: string,
    userId: string,
    p: SampledgeArrival,
    meta: RequestMeta,
    linked: boolean,
  ): Promise<SampledgeOutcome> {
    const t = this.db.for(tenantId);
    const [user, m] = await Promise.all([
      t.users.findOne({ _id: userId, status: 'active' }),
      t.memberships.findOne({ userId }),
    ]);
    if (!user || !m) throw loginFailure('account_deactivated');
    const idp: IdentitySession = {
      issuer: p.issuer,
      subject: p.subject,
      sid: p.sid,
      idToken: p.idToken,
    };
    const used = () =>
      Promise.all([
        this.db.socialIdentities.updateOne(
          { issuer: p.issuer, subject: p.subject, tenantId },
          {
            $set: {
              lastUsedAt: new Date(),
              ...(p.email ? { email: p.email, emailVerified: true } : {}),
            },
          },
        ),
        this.event(p, 'success', { tenantId, userId }, meta),
      ]);
    if (this.mfa.enabled(user)) {
      const challenge = await this.mfa.challenge({
        tenantId,
        userId,
        role: m.role,
        workspaceId: m.workspaceId,
        device: p.device,
        idp,
      });
      await used();
      return { kind: 'mfa', challenge, linked };
    }
    const session = await this.auth.finishLogin(
      tenantId,
      userId,
      p.device,
      meta,
      `social:${SAMPLEDGE_PROVIDER}`,
      { idp },
    );
    await used();
    return { kind: 'session', session, linked };
  }

  // ─── linking ──────────────────────────────────────────────────────────────

  /**
   * From somebody's own signed-in session (Settings, or the old way in after "no access"), so the
   * email does not have to be the same: this Sampledge account opens that account from now on.
   */
  /** "Create a Sampledge account": only once the website's address is set on this server. */
  registerUrl(): string | null {
    const site = this.env.SAMPLEDGE_WEBSITE_URL;
    return site ? new URL('/register?product=sampconnect', site).href : null;
  }

  async claim(ctx: TenantContext, input: unknown, meta: RequestMeta) {
    const { ticket, fromSettings } = parse(SampledgeClaimSchema, input);
    const p = await this.readTicket(ticket);
    // The ticket of a link somebody sent must never connect their Sampledge account to this one.
    if (fromSettings && !p.by) throw new AppError('FORBIDDEN', 'Start again from Settings.');
    if (p.by && (p.by.userId !== ctx.userId || p.by.tenantId !== ctx.tenantId))
      throw new AppError('FORBIDDEN', 'This was started from another account. Start again.');
    await this.redis.del(ticketKey(ticket));
    await this.assertLinkable(ctx);
    await this.assertActive(p);
    await this.link(ctx.tenantId, ctx.userId, p, 'connect', meta);
    return { providerName: SAMPLEDGE_ACCOUNT };
  }

  async assertLinkable(ctx: Pick<TenantContext, 'tenantId' | 'userId'>) {
    if (ctx.tenantId === (await this.operators.consoleId()))
      throw new AppError('FORBIDDEN', 'Console accounts can’t be connected to a Sampledge account');
    const m = await this.db.for(ctx.tenantId).memberships.findOne({ userId: ctx.userId });
    if (m && !(await passwordLoginAllowed(this.settings, ctx.tenantId, m.role)))
      throw new AppError('FORBIDDEN', 'Your organization requires its own single sign-on.');
  }

  private async assertFree(tenantId: string, userId: string, p: SampledgePerson) {
    const rows = await this.db.socialIdentities
      .find({
        tenantId,
        $or: [
          { issuer: p.issuer, subject: p.subject },
          { userId, provider: SAMPLEDGE_PROVIDER },
        ],
      })
      .toArray();
    for (const r of rows) {
      if (r.userId !== userId)
        throw new AppError(
          'CONFLICT',
          'This Sampledge account already opens another account of this workspace.',
        );
      if (r.issuer !== p.issuer || r.subject !== p.subject)
        throw new AppError(
          'CONFLICT',
          'This SampConnect account is already connected to another Sampledge account.',
        );
    }
    return rows.length > 0;
  }

  /** Two tabs at once: the second finds the link of the first, and nothing is made twice. */
  async link(
    tenantId: string,
    userId: string,
    p: SampledgePerson & Partial<SampledgeArrival>,
    how: How,
    meta: RequestMeta,
  ): Promise<void> {
    if (await this.assertFree(tenantId, userId, p)) return;
    const now = new Date();
    const doc: SocialIdentityDoc = {
      _id: newId(),
      issuer: p.issuer,
      subject: p.subject,
      provider: SAMPLEDGE_PROVIDER,
      providerName: SAMPLEDGE_ACCOUNT,
      tenantId,
      userId,
      email: p.email,
      emailVerified: !!p.email,
      primary: false,
      linkedAt: now,
      lastUsedAt: null,
    };
    try {
      await this.db.socialIdentities.insertOne(doc);
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
      if (await this.assertFree(tenantId, userId, p)) return;
      throw e;
    }
    // Suspended at this very moment: the message found no account to block yet.
    try {
      await this.assertActive(p);
    } catch (e) {
      await this.db.socialIdentities.updateOne({ _id: doc._id }, { $set: { blocked: true } });
      await this.gate.invalidate(tenantId, userId);
      throw e;
    }
    await this.audit.record({
      tenantId,
      actorId: userId,
      action: 'auth.identity_linked',
      metadata: { provider: SAMPLEDGE_PROVIDER, providerName: SAMPLEDGE_ACCOUNT, how },
      ...meta,
    });
    await this.event(p, 'linked', { tenantId, userId }, meta);
    if (how !== 'trial' && how !== 'invitation') void this.tell(tenantId, userId, p.email);
  }

  private async tell(tenantId: string, userId: string, sampledgeEmail: string | null) {
    try {
      const [tenant, user] = await Promise.all([
        this.db.tenants.findOne({ _id: tenantId }),
        this.db.for(tenantId).users.findOne({ _id: userId }),
      ]);
      if (!tenant || !user || !(await this.mailer.enabled(tenantId, 'sign_in_alert'))) return;
      await this.mailer.send(
        tenantId,
        sampledgeLinkedMail({
          to: { name: user.displayName, email: user.email },
          brand: await this.mails.brand(tenant),
          sampledgeEmail,
          link: `${this.mails.webBase}/app?s=settings-security`,
        }),
        { category: 'sign_in_alert', userId },
      );
    } catch (e) {
      this.log.warn(`Notice about a connected account: ${(e as Error).message}`);
    }
  }

  // ─── the Master Console ───────────────────────────────────────────────────

  /** Only the saved identity server may be asked about, or say something about, a person. */
  async assertIssuer(issuer: string) {
    const s = await this.config();
    if (!s || !sameIssuer(s.issuer, issuer))
      throw new AppError('VALIDATION_FAILED', 'SampConnect uses another identity server.');
  }

  /** Changes nothing and links nothing. */
  async find(p: SampledgePerson) {
    await this.assertIssuer(p.issuer);
    const person = await this.db.sampledgePeople.findOne({ _id: personId(p.issuer, p.subject) });
    const all = (await this.accounts(p)).filter((a) => a.link || !a.sso);
    return all.map((a) => ({
      id: a.user._id,
      client:
        a.tenant.slug === NETWORK_TENANT_SLUG ? null : { id: a.tenant._id, name: a.tenant.name },
      status: a.refused || person?.active === false ? ('suspended' as const) : ('active' as const),
      linked: !!a.link,
    }));
  }

  /**
   * Suspends or reactivates somebody in SampConnect, whatever they sign in with. Remembered also
   * when nothing is linked yet. Somebody suspended by SampConnect itself stays suspended.
   */
  async setState(p: Pick<SampledgePerson, 'issuer' | 'subject'>, active: boolean, at: Date) {
    await this.assertIssuer(p.issuer);
    const { issuer, subject } = p;
    const _id = personId(issuer, subject);
    const before = await this.db.sampledgePeople.findOne({ _id });
    await this.db.sampledgePeople
      .updateOne(
        { _id, at: { $lte: at } },
        { $set: { issuer, subject, active, at } },
        { upsert: true },
      )
      .catch((e: { code?: number }) => {
        // There is a newer message already.
        if (e.code !== 11000) throw e;
      });
    // Read back, so messages that arrive together all end with the newest one.
    const now = (await this.db.sampledgePeople.findOne({ _id }))!;
    const mine = { issuer, subject, tenantId: { $ne: await this.operators.consoleId() } };
    await this.db.socialIdentities.updateMany(mine, { $set: { blocked: !now.active } });
    const links = await this.db.socialIdentities.find(mine).toArray();
    for (const l of links) {
      await this.gate.invalidate(l.tenantId, l.userId);
      if (!now.active) await this.signOut(l.tenantId, l.userId);
    }
    const users = await this.db.raw
      .collection<UserDoc>('users')
      .find({ _id: { $in: links.map((l) => l.userId) } }, { projection: { displayName: 1 } })
      .toArray();
    return {
      active: now.active,
      changed: (before?.active ?? true) !== now.active,
      people: links.map((l) => ({
        tenantId: l.tenantId,
        userId: l.userId,
        name: users.find((u) => u._id === l.userId)?.displayName ?? '',
      })),
    };
  }

  /** Every session, also of the work account's own identity in the Network, and other apps' tokens. */
  private async signOut(tenantId: string, userId: string) {
    const net = await this.db.tenants.findOne({ slug: NETWORK_TENANT_SLUG });
    const twin = net
      ? await this.db
          .for(net._id)
          .network_profiles.findOne({ homeTenantId: tenantId, homeUserId: userId })
      : null;
    for (const [t, u] of [[tenantId, userId], ...(twin ? [[net!._id, twin.userId]] : [])] as [
      string,
      string,
    ][]) {
      await this.sessions.revokeAllForUser(t, u, 'sampledge_suspended');
      this.realtime.disconnectUser(t, u);
      await this.db
        .for(t)
        .oidc_refresh_tokens.updateMany(
          { userId: u, revokedAt: null },
          { $set: { revokedAt: new Date() } },
        );
    }
  }

  // ─── logging out ──────────────────────────────────────────────────────────

  /** The identity server says that somebody logged out, or got a new password there. */
  async backchannel(token: unknown): Promise<void> {
    const bad = () => new AppError('VALIDATION_FAILED', 'This log-out message is not valid');
    const s = await this.config();
    if (!s || typeof token !== 'string' || token.length > 10_000) throw bad();
    const d = await this.directory.discover(s.issuer);
    const { payload: c } = await jwtVerify(token, this.directory.keys(d.jwks_uri), {
      issuer: d.issuer,
      audience: s.clientId,
      maxTokenAge: '2m',
      requiredClaims: ['iat', 'jti'],
    }).catch(() => {
      throw bad();
    });
    const events = c.events as Record<string, unknown> | undefined;
    const sid = typeof c.sid === 'string' && c.sid ? c.sid : null;
    if (typeof events?.[BACKCHANNEL] !== 'object' || 'nonce' in c || !(sid || c.sub)) throw bad();
    const once = `sampledge:jti:${sha256(`${d.issuer} ${c.jti}`)}`;
    if ((await this.redis.set(once, '1', 'EX', 600, 'NX')) !== 'OK') throw bad();
    const rows = await this.db.raw
      .collection<{ _id: string; tenantId: string; userId: string }>('devices')
      .find({
        'idp.issuer': d.issuer,
        'idp.subject': c.sub ?? { $exists: true },
        ...(sid ? { 'idp.sid': sid } : {}),
        revokedAt: null,
      })
      .toArray();
    for (const r of rows) {
      await this.sessions.revoke(r.tenantId, r._id, 'sampledge_logout');
      this.realtime.disconnectSession(r.tenantId, r.userId, r._id);
    }
  }

  /** Where to go after signing out here, so a shared computer does not sign straight in again. */
  async logoutUrl(ctx: TenantContext): Promise<{ url: string | null }> {
    const [s, device] = await Promise.all([
      this.config(),
      this.db.for(ctx.tenantId).devices.findOne({ _id: ctx.sessionId }),
    ]);
    const idp = device?.idp;
    if (!s || !idp || !sameIssuer(s.issuer, idp.issuer)) return { url: null };
    const d = await this.directory.discover(s.issuer).catch(() => null);
    if (!d?.end_session_endpoint) return { url: null };
    const u = new URL(d.end_session_endpoint);
    try {
      if (idp.idToken) u.searchParams.set('id_token_hint', decryptSecret(idp.idToken));
    } catch {
      /* the encryption key changed: the identity server asks the person instead */
    }
    u.searchParams.set('client_id', s.clientId);
    u.searchParams.set('post_logout_redirect_uri', `${this.mails.webBase}/login`);
    return { url: u.toString() };
  }

  // ─── internals ────────────────────────────────────────────────────────────

  async saveTicket(p: SampledgeArrival) {
    const ticket = randomBytes(32).toString('base64url');
    await this.redis.set(ticketKey(ticket), JSON.stringify(p), 'EX', TICKET_TTL_S);
    return ticket;
  }

  private async readTicket(ticket: string): Promise<SampledgeArrival> {
    const raw = await this.redis.get(ticketKey(ticket));
    if (!raw) throw new AppError('UNAUTHENTICATED', 'This sign-in expired. Start again.');
    return JSON.parse(raw) as SampledgeArrival;
  }

  private async event(
    p: Partial<SampledgeArrival>,
    result: SocialAuthEventDoc['result'],
    who: { tenantId: string; userId: string },
    meta: RequestMeta,
  ) {
    await this.db.socialAuthEvents
      .insertOne({
        _id: newId(),
        at: new Date(),
        provider: p.button ?? SAMPLEDGE_PROVIDER,
        result,
        reason: null,
        ...who,
        ip: meta.ip,
        device: p.device?.name.slice(0, 120) ?? null,
      })
      .catch(() => undefined);
  }
}
