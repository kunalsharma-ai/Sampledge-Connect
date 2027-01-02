import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import argon2 from 'argon2';
import type { Redis } from 'ioredis';
import { decodeJwt, jwtVerify, type JWTPayload } from 'jose';
import {
  API_PREFIX,
  CONSOLE_TENANT_SLUG,
  SAMPLEDGE_ACCOUNT,
  SAMPLEDGE_PROVIDER,
  SampledgeInvitationSchema,
  ClientIdSchema,
  DeviceInfoSchema,
  NETWORK_TENANT_SLUG,
  SetPrimarySignInSchema,
  SocialChooseRequestSchema,
  SocialClaimRequestSchema,
  SocialEmailCodeRequestSchema,
  SocialLinkStartRequestSchema,
  SocialOverridesSchema,
  SocialRegisterRequestSchema,
  signInGlyphKey,
  type AuthActivityItem,
  type LinkedIdentity,
  type LoginWorkspaceChoice,
  type MyIdentitiesResponse,
  type PlatformLinkedIdentitiesResponse,
  type PlatformSocialEventsResponse,
  type PlatformSocialOverview,
  type PlatformSocialPerson,
  SOCIAL_EVENT_RESULTS,
  type SocialEventResult,
  type Session,
  type SocialIntent,
  type SocialOutcome,
  type SocialOverrides,
  type SocialProvider,
  type SocialProvidersResponse,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import type { SocialIdentityDoc, UserDoc } from '../database/documents.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { verificationCodeMail } from '../mail/account-mail.js';
import { MailerService } from '../mail/mailer.service.js';
import { NetworkService } from '../network/network.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { ARGON2_OPTIONS, AuthService, type RequestMeta } from './auth.service.js';
import { encryptSecret } from '../integration-settings/cipher.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { SampledgeAccounts } from './sampledge-accounts.service.js';
import { MfaService } from './mfa.service.js';
import { SessionService } from './session.service.js';
import { passwordLoginAllowed } from './sso-settings.js';
import { SocialProviderDirectory, basicAuth } from './social-providers.js';
import { SOCIAL_PROVIDER_DEF, readSocialSettings, type SocialSettings } from './social-settings.js';

/** App returns (`sampledge://social`) must prove PKCE on exchange; see SsoService. */
const APP_RETURN_SCHEMES = ['sampledge:'];
const DEV_APP_RETURN_SCHEMES = ['exp:'];
const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;

const STATE_TTL_S = 600;
const EXCHANGE_TTL_S = 60;
const TICKET_TTL_S = 900;
const b64url = (b: Buffer) => b.toString('base64url');
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

interface Pending {
  intent: SocialIntent | 'link';
  /** The button pressed; null for "More ways to sign in". */
  provider: string | null;
  verifier: string;
  nonce: string;
  redirectUri: string;
  returnTo: string;
  appChallenge?: string;
  device: { deviceId: string; name: string; platform: string };
  /** intent 'link': the signed-in account. */
  link?: { tenantId: string; userId: string };
  /** Handled by SampledgeAccounts (docs/sampledge-account.md). */
  sampledge?: boolean;
  /** The emailed invitation this sign-in accepts. */
  invitation?: string;
}

/** A verified identity waiting for the person to pick, create or link an account. */
interface Ticket {
  issuer: string;
  subject: string;
  provider: string;
  providerName: string;
  email: string | null;
  emailVerified: boolean;
  name: string;
  picture: string | null;
  device: { deviceId: string; name: string; platform: string };
  /** Code sent to confirm an email the provider didn't verify. */
  emailCode?: { email: string; hash: string; tries: number };
}

const OVERRIDES_ID = 'social' as const;

/**
 * Social sign-in through the platform's own OIDC server (docs/social-login.md).
 *
 * The OIDC server brokers Google, LinkedIn, Facebook, X, Apple, Microsoft…; SampConnect is one
 * client of it (authorization code + PKCE, ID token checked for issuer, audience, signature,
 * expiry and nonce). The person's identity is the server's issuer + subject; it's linked to a
 * SampConnect account explicitly, never matched by email. Sessions are SampConnect's own.
 */
@Injectable()
export class SocialService implements OnModuleInit {
  private readonly log = new Logger('Social');

  constructor(
    private readonly db: TenantDb,
    private readonly settings: IntegrationSettingsService,
    private readonly directory: SocialProviderDirectory,
    private readonly auth: AuthService,
    private readonly mfa: MfaService,
    private readonly sampledge: SampledgeAccounts,
    private readonly invitations: InvitationsService,
    private readonly sessions: SessionService,
    private readonly network: NetworkService,
    private readonly mailer: MailerService,
    private readonly mails: AccountMailService,
    private readonly audit: AuditService,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly rateLimit: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    this.settings.register(SOCIAL_PROVIDER_DEF, {
      test: async (v) => {
        const d = await this.directory.discover(String(v.issuer), true);
        const s = await readSocialSettings(this.settings);
        const probe: SocialSettings = {
          ...(s ?? ({} as SocialSettings)),
          issuer: String(v.issuer).replace(/\/+$/, ''),
          clientId: String(v.clientId ?? ''),
          clientSecret: v.clientSecret ? String(v.clientSecret) : (s?.clientSecret ?? null),
          listSource: String(v.listSource ?? 'keycloak') as SocialSettings['listSource'],
          listUrl: v.listUrl ? String(v.listUrl) : null,
          listToken: v.listToken ? String(v.listToken) : (s?.listToken ?? null),
          manualProviders: (await import('./social-settings.js')).parseManualProviders(
            String(v.manualProviders ?? ''),
          ),
          hintParam: String(v.hintParam || 'kc_idp_hint'),
          providerClaim: String(v.providerClaim || 'identity_provider'),
          scopes: String(v.scopes || 'openid email profile'),
          otherLabel: null,
          allowSignUp: true,
          sampledge: false,
          endProviderSession: false,
          termsUrl: null,
          privacyUrl: null,
        };
        const list = await this.directory.providers(probe, true);
        this.directory.invalidate();
        if (list.error)
          return {
            ok: false,
            message: `Found ${new URL(d.authorization_endpoint).host}, but the provider list failed: ${list.error}`,
          };
        return {
          ok: true,
          message: `Found ${new URL(d.authorization_endpoint).host} with ${list.providers.length} provider${list.providers.length === 1 ? '' : 's'}${list.providers.length ? ` (${list.providers.map((p) => p.name).join(', ')})` : ''}. Register this redirect URI on the client: ${this.redirectUri(null)}`,
        };
      },
    });
    this.settings.onChange(SOCIAL_PROVIDER_DEF.id, () => this.directory.invalidate());
  }

  // ── Public: sign-in screens ────────────────────────────────────────────────

  async publicProviders(): Promise<SocialProvidersResponse> {
    const s = await this.config();
    const web = this.webBase();
    if (!s)
      return {
        enabled: false,
        providers: [],
        otherLabel: null,
        signUp: false,
        termsUrl: `${web}/terms`,
        privacyUrl: `${web}/terms#privacy`,
        sampledge: false,
        registerUrl: null,
      };
    return {
      enabled: true,
      providers: await this.visibleProviders(s),
      otherLabel: s.otherLabel,
      signUp: s.allowSignUp,
      termsUrl: s.termsUrl ?? `${web}/terms`,
      privacyUrl: s.privacyUrl ?? `${web}/terms#privacy`,
      sampledge: s.sampledge,
      registerUrl: s.sampledge ? this.sampledge.registerUrl() : null,
    };
  }

  /** Builds the OIDC server's authorization URL for a sign-in or sign-up. */
  async start(
    q: {
      provider?: string;
      intent?: string;
      returnTo?: string;
      deviceId?: string;
      deviceName?: string;
      platform?: string;
      codeChallenge?: string;
    },
    requestOrigin: string,
  ): Promise<string> {
    const s = await this.requireConfig();
    const appReturn = this.appReturn(q.returnTo);
    if (appReturn && !CHALLENGE_RE.test(q.codeChallenge ?? ''))
      throw new AppError(
        'VALIDATION_FAILED',
        'Returning to the app needs codeChallenge (S256 of a code verifier, base64url)',
      );
    const provider = q.provider?.trim() || null;
    if (provider) await this.assertOffered(s, provider);
    // In the browser its buttons are ways into the Sampledge account, which has its own page. The
    // phone app keeps its own steps.
    if (s.sampledge && !appReturn)
      return `${this.sampledge.startUrl}${provider ? `?button=${encodeURIComponent(provider)}` : ''}`;
    return this.authorizeUrl(s, requestOrigin, {
      intent: q.intent === 'signup' ? 'signup' : 'login',
      provider,
      returnTo: appReturn ?? this.safeReturn(q.returnTo),
      ...(appReturn ? { appChallenge: q.codeChallenge } : {}),
      device: {
        deviceId: ClientIdSchema.safeParse(q.deviceId).success ? q.deviceId! : randomUUID(),
        name: (q.deviceName ?? 'Web browser').slice(0, 120),
        platform: DeviceInfoSchema.shape.platform.catch('web').parse(q.platform),
      },
    });
  }

  /** The OIDC server sends the browser back here. Always answers with a redirect. */
  async callback(
    q: { code?: string; state?: string; error?: string; error_description?: string },
    meta: RequestMeta,
  ): Promise<string> {
    const raw = q.state ? await this.redis.getdel(`social:st:${q.state}`) : null;
    if (!raw) return this.fail(this.defaultReturn(), 'This sign-in link expired. Try again.');
    const p = JSON.parse(raw) as Pending;
    try {
      if (q.error)
        throw new AppError(
          'UNAUTHENTICATED',
          q.error === 'access_denied'
            ? 'Sign-in was cancelled, or the permission was declined. Try again or use another way.'
            : q.error_description || `The sign-in server said: ${q.error}`,
        );
      if (!q.code) throw new AppError('UNAUTHENTICATED', 'The sign-in server sent no code');
      const s = await this.requireConfig();
      const { claims, idToken } = await this.exchangeCode(s, p, q.code);
      const ticket = await this.toTicket(s, p, claims);
      await this.sampledge.assertActive(ticket);
      if (p.sampledge) return await this.viaSampledge(s, p, ticket, claims, idToken, meta);
      if (p.intent === 'link') {
        const linked = await this.link(p.link!.tenantId, p.link!.userId, ticket, meta);
        return `${p.returnTo}#social_linked=${encodeURIComponent(linked.providerName)}`;
      }
      const outcome = await this.resolve(ticket, meta);
      const code = b64url(randomBytes(24));
      await this.redis.set(
        `social:x:${code}`,
        JSON.stringify({ outcome, appChallenge: p.appChallenge ?? null }),
        'EX',
        EXCHANGE_TTL_S,
      );
      return `${p.returnTo}#social=${code}`;
    } catch (e) {
      const msg = e instanceof AppError ? e.message : 'Sign-in failed. Try again.';
      if (!(e instanceof AppError))
        this.log.warn(`Social callback failed: ${(e as Error).message}`);
      await this.event({
        provider: p.provider,
        result: 'failure',
        reason: msg,
        tenantId: p.link?.tenantId ?? null,
        userId: p.link?.userId ?? null,
        meta,
        device: p.device.name,
      });
      return this.fail(p.returnTo, msg);
    }
  }

  /** One Sampledge account for every Samp app: its own rules, and its own page after it. */
  private async viaSampledge(
    s: SocialSettings,
    p: Pending,
    t: Ticket,
    claims: JWTPayload,
    idToken: string,
    meta: RequestMeta,
  ): Promise<string> {
    if (!s.sampledge) throw new AppError('FORBIDDEN', 'This way to sign in was switched off.');
    const arrival = {
      issuer: t.issuer,
      subject: t.subject,
      email: t.emailVerified ? t.email : null,
      button: p.provider,
      sid: typeof claims.sid === 'string' ? claims.sid : null,
      idToken: encryptSecret(idToken),
      device: p.device,
    };
    if (p.link) {
      // Connected by the signed-in browser itself, so nobody can be sent here to connect theirs.
      const ticket = await this.sampledge.saveTicket({ ...arrival, by: p.link });
      return `${p.returnTo}#sampledge_claim=${ticket}`;
    }
    const outcome = await this.sampledge.arrived(arrival, meta, p.invitation);
    const code = b64url(randomBytes(24));
    await this.redis.set(
      `social:x:${code}`,
      JSON.stringify({ outcome, appChallenge: p.appChallenge }),
      'EX',
      EXCHANGE_TTL_S,
    );
    return `${p.returnTo}#social=${code}`;
  }

  /** "Continue with Sampledge account", in the browser. */
  async startSampledge(
    q: {
      device: Partial<Ticket['device']>;
      /** S256 of a secret that stays in the browser, so only the browser that started can finish. */
      codeChallenge?: string;
      provider?: string;
      loginHint?: string;
      invitation?: string;
    },
    requestOrigin: string,
  ): Promise<string> {
    const s = await this.requireConfig();
    if (!s.sampledge) throw new AppError('NOT_FOUND', 'Sampledge accounts aren’t set up here yet');
    if (!CHALLENGE_RE.test(q.codeChallenge ?? ''))
      throw new AppError('VALIDATION_FAILED', 'Starting needs codeChallenge (S256, base64url)');
    const provider = q.provider?.trim() || null;
    if (provider) await this.assertOffered(s, provider);
    return this.authorizeUrl(
      s,
      requestOrigin,
      {
        intent: 'login',
        provider,
        sampledge: true,
        appChallenge: q.codeChallenge,
        returnTo: this.sampledge.startUrl,
        ...(q.invitation ? { invitation: q.invitation } : {}),
        device: {
          deviceId: ClientIdSchema.safeParse(q.device.deviceId).success
            ? q.device.deviceId!
            : randomUUID(),
          name: (q.device.name ?? 'Web browser').slice(0, 120),
          platform: 'web',
        },
      },
      q.loginHint,
    );
  }

  /** From the invitation page; the emailed link stays out of every address. */
  async startInvitation(input: unknown, requestOrigin: string) {
    const req = parse(SampledgeInvitationSchema, input);
    const { doc } = await this.invitations.open(req.token);
    const url = await this.startSampledge(
      {
        device: req.device,
        codeChallenge: req.codeChallenge,
        loginHint: doc.email,
        invitation: req.token,
      },
      requestOrigin,
    );
    return { url };
  }

  /** Swaps the one-time code from the redirect for what happened. */
  async exchange(code: string, codeVerifier?: string): Promise<SocialOutcome> {
    const raw = await this.redis.getdel(`social:x:${code}`);
    if (!raw) throw new AppError('UNAUTHENTICATED', 'This sign-in expired. Try again.');
    const x = JSON.parse(raw) as { outcome: SocialOutcome; appChallenge: string | null };
    if (x.appChallenge) {
      const proof = codeVerifier ? b64url(createHash('sha256').update(codeVerifier).digest()) : '';
      const a = Buffer.from(proof);
      const b = Buffer.from(x.appChallenge);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        if (x.outcome.kind === 'session') {
          const sid = decodeJwt(x.outcome.session.accessToken).sid;
          if (typeof sid === 'string')
            await this.sessions.revoke(
              x.outcome.session.tenant.tenantId,
              sid,
              'social_pkce_failed',
            );
        } else if ('ticket' in x.outcome) await this.redis.del(this.ticketKey(x.outcome.ticket));
        throw new AppError('UNAUTHENTICATED', 'This sign-in could not be verified. Try again.');
      }
    }
    return x.outcome;
  }

  /** The identity is linked in several spaces: sign in to the one picked. */
  async choose(input: unknown, meta: RequestMeta): Promise<SocialOutcome> {
    const req = parse(SocialChooseRequestSchema, input);
    const t = await this.readTicket(req.ticket);
    const tenant = await this.db.tenants.findOne({ slug: req.slug, status: 'active' });
    const id = tenant
      ? await this.db.socialIdentities.findOne({
          issuer: t.issuer,
          subject: t.subject,
          tenantId: tenant._id,
        })
      : null;
    if (!id) throw new AppError('NOT_FOUND', 'That account isn’t linked to this sign-in');
    await this.redis.del(this.ticketKey(req.ticket));
    return this.signInLinked(id, { ...t, device: req.device }, meta);
  }

  /** Sends a 6-digit code to confirm an email the provider didn't verify. */
  async sendEmailCode(input: unknown, meta: RequestMeta) {
    const req = parse(SocialEmailCodeRequestSchema, input);
    await this.rateLimit.consume('register_ip', meta.ip ?? 'unknown');
    const t = await this.readTicket(req.ticket);
    if (!(await this.mailer.enabled(null)))
      throw new AppError(
        'UNAVAILABLE',
        'Email isn’t set up on this server, so the address can’t be confirmed. Sign in another way.',
      );
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    t.emailCode = { email: req.email, hash: sha256(`${req.ticket}:${code}`), tries: 0 };
    await this.saveTicket(req.ticket, t);
    await this.mailer.send(
      null,
      verificationCodeMail({
        to: { name: t.name || 'there', email: req.email },
        brand: await this.mails.brand(null),
        code,
        minutes: 15,
      }),
      { category: 'email_verification' },
    );
    return { sent: true };
  }

  /** Creates a personal account for a new social identity (the person accepted the terms). */
  async register(input: unknown, meta: RequestMeta): Promise<Session> {
    const req = parse(SocialRegisterRequestSchema, input);
    await this.rateLimit.consume('register_ip', meta.ip ?? 'unknown');
    const s = await this.requireConfig();
    if (!s.allowSignUp)
      throw new AppError(
        'FORBIDDEN',
        'New accounts can’t be created this way right now. Sign in with an existing account.',
      );
    const t = await this.readTicket(req.ticket);
    let email = t.emailVerified ? t.email : null;
    if (!email) {
      if (!req.email || !req.emailCode || t.emailCode?.email !== req.email)
        throw new AppError('VALIDATION_FAILED', 'Confirm your email address with the code we send');
      if (t.emailCode.tries >= 5) {
        await this.redis.del(this.ticketKey(req.ticket));
        throw new AppError('UNAUTHENTICATED', 'Too many wrong codes. Start again.');
      }
      if (t.emailCode.hash !== sha256(`${req.ticket}:${req.emailCode}`)) {
        t.emailCode.tries += 1;
        await this.saveTicket(req.ticket, t);
        throw new AppError('VALIDATION_FAILED', 'That code isn’t right');
      }
      email = req.email;
    }
    const net = await this.db.tenants.findOne({ slug: NETWORK_TENANT_SLUG });
    if (net && (await this.db.for(net._id).users.findOne({ email })))
      throw new AppError(
        'CONFLICT',
        `You already have a SampConnect account with ${email}. Sign in to it once to connect ${t.providerName}.`,
        { reason: 'account_exists' },
      );
    await this.redis.del(this.ticketKey(req.ticket));
    const { session, ctx } = await this.network.createPersonalAccount({
      email,
      passwordHash: await argon2.hash(b64url(randomBytes(32)), ARGON2_OPTIONS),
      passwordUnset: true,
      displayName: req.displayName,
      phone: null,
      country: null,
      legalVersion: req.legalVersion,
      handle: null,
      device: req.device,
      audit: { via: `social:${t.provider}` },
    });
    await this.insertIdentity(ctx.tenantId, ctx.userId, t, true);
    await this.event({
      provider: t.provider,
      result: 'signup',
      reason: null,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      meta,
      device: req.device.name,
    });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.identity_linked',
      metadata: { provider: t.provider, providerName: t.providerName, how: 'signup' },
      ...meta,
    });
    return session;
  }

  /** Signed in with a password after an unlinked social sign-in: link it to this account. */
  async claim(ctx: TenantContext, input: unknown, meta: RequestMeta): Promise<LinkedIdentity> {
    const req = parse(SocialClaimRequestSchema, input);
    const t = await this.readTicket(req.ticket);
    await this.redis.del(this.ticketKey(req.ticket));
    const doc = await this.link(ctx.tenantId, ctx.userId, t, meta);
    return this.toLinked(doc, await this.offeredIds());
  }

  /** Optional: where to send the browser to end the OIDC server session too. */
  async logoutUrl(): Promise<{ url: string | null }> {
    const s = await this.config();
    if (!s?.endProviderSession) return { url: null };
    const d = await this.directory.discover(s.issuer).catch(() => null);
    if (!d?.end_session_endpoint) return { url: null };
    const u = new URL(d.end_session_endpoint);
    u.searchParams.set('client_id', s.clientId);
    u.searchParams.set('post_logout_redirect_uri', `${this.webBase()}/login`);
    return { url: u.toString() };
  }

  // ── Signed in: Settings → Sign-in methods ─────────────────────────────────

  async mine(ctx: TenantContext): Promise<MyIdentitiesResponse> {
    const [user, docs, offered, audit] = await Promise.all([
      this.db.for(ctx.tenantId).users.findOne({ _id: ctx.userId }),
      this.db.socialIdentities
        .find({ tenantId: ctx.tenantId, userId: ctx.userId })
        .sort({ linkedAt: 1 })
        .toArray(),
      this.config().then((s) => (s ? this.connectable(s, ctx) : [])),
      this.db
        .for(ctx.tenantId)
        .audit_logs.find({
          actorId: ctx.userId,
          action: {
            $in: [
              'auth.login',
              'auth.login_failed',
              'auth.identity_linked',
              'auth.identity_unlinked',
              'auth.password_changed',
              'auth.password_reset_by_email',
            ],
          },
        })
        .sort({ at: -1 })
        .limit(20)
        .toArray(),
    ]);
    const ids = new Set(offered.map((p) => p.id));
    const names = new Map<string, string>([
      ...offered.map((p) => [p.id, p.name] as [string, string]),
      ...docs.map((d) => [d.provider, d.providerName] as [string, string]),
    ]);
    const primary = docs.find((d) => d.primary);
    const activity: AuthActivityItem[] = audit.map((a) => {
      const m = a.metadata as {
        method?: string;
        provider?: string;
        providerName?: string;
        reason?: string;
        device?: string;
      };
      return {
        at: a.at.toISOString(),
        method:
          a.action === 'auth.identity_linked' || a.action === 'auth.identity_unlinked'
            ? `social:${m.provider ?? 'oidc'}`
            : a.action.startsWith('auth.password')
              ? 'password-change'
              : (m.method ?? 'password'),
        result:
          a.action === 'auth.login'
            ? 'success'
            : a.action === 'auth.identity_linked'
              ? 'linked'
              : a.action === 'auth.identity_unlinked'
                ? 'unlinked'
                : a.action === 'auth.login_failed'
                  ? 'failure'
                  : 'success',
        providerName:
          m.providerName ??
          (m.method?.startsWith('social:') ? (names.get(m.method.slice(7)) ?? null) : null),
        reason: m.reason ?? null,
        ip: a.ip,
        device: a.userAgent,
      };
    });
    return {
      identities: docs.map((d) => this.toLinked(d, ids)),
      hasPassword: !user?.passwordUnset,
      primary: primary?._id ?? 'password',
      available: offered,
      activity,
    };
  }

  /** Settings → Connect another: the URL to send the browser (or app) to. */
  async linkStart(ctx: TenantContext, input: unknown, requestOrigin: string) {
    const req = parse(SocialLinkStartRequestSchema, input);
    const s = await this.requireConfig();
    const sampledge = s.sampledge && req.provider === SAMPLEDGE_PROVIDER;
    if (sampledge) await this.sampledge.assertLinkable(ctx);
    else await this.assertOffered(s, req.provider);
    const appReturn = this.appReturn(req.returnTo);
    if (appReturn && !CHALLENGE_RE.test(req.codeChallenge ?? ''))
      throw new AppError('VALIDATION_FAILED', 'Returning to the app needs codeChallenge');
    const url = await this.authorizeUrl(s, requestOrigin, {
      intent: 'link',
      provider: sampledge ? null : req.provider,
      ...(sampledge ? { sampledge } : {}),
      returnTo: appReturn ?? this.safeReturn(req.returnTo, true),
      device: { deviceId: ctx.deviceId, name: 'Settings', platform: 'web' },
      link: { tenantId: ctx.tenantId, userId: ctx.userId },
    });
    return { url };
  }

  async unlink(ctx: TenantContext, id: string, meta: RequestMeta) {
    const doc = await this.db.socialIdentities.findOne({
      _id: id,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
    });
    if (!doc) throw new AppError('NOT_FOUND', 'That sign-in method isn’t linked');
    const [user, count] = await Promise.all([
      this.db.for(ctx.tenantId).users.findOne({ _id: ctx.userId }),
      this.db.socialIdentities.countDocuments({ tenantId: ctx.tenantId, userId: ctx.userId }),
    ]);
    // Without the identity server, a password is the way back in (docs/sampledge-account.md).
    if (user?.passwordUnset && (count <= 1 || doc.provider === SAMPLEDGE_PROVIDER))
      throw new AppError(
        'CONFLICT',
        'This is your only way to sign in. Set a password or connect another provider first.',
        { reason: 'last_method' },
      );
    await this.db.socialIdentities.deleteOne({ _id: doc._id });
    if (doc.primary && user?.passwordUnset) {
      const next = await this.db.socialIdentities.findOne({
        tenantId: ctx.tenantId,
        userId: ctx.userId,
      });
      if (next)
        await this.db.socialIdentities.updateOne({ _id: next._id }, { $set: { primary: true } });
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.identity_unlinked',
      metadata: { provider: doc.provider, providerName: doc.providerName },
      ...meta,
    });
    await this.event({
      provider: doc.provider,
      result: 'unlinked',
      reason: null,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      meta,
      device: null,
    });
    return { ok: true };
  }

  async setPrimary(ctx: TenantContext, input: unknown) {
    const req = parse(SetPrimarySignInSchema, input);
    const mine = { tenantId: ctx.tenantId, userId: ctx.userId };
    if (req.primary === 'password') {
      const user = await this.db.for(ctx.tenantId).users.findOne({ _id: ctx.userId });
      if (user?.passwordUnset)
        throw new AppError(
          'CONFLICT',
          'Set a password first, then make it your main way to sign in',
        );
    } else if (!(await this.db.socialIdentities.findOne({ ...mine, _id: req.primary })))
      throw new AppError('NOT_FOUND', 'That sign-in method isn’t linked');
    await this.db.socialIdentities.updateMany(mine, { $set: { primary: false } });
    if (req.primary !== 'password')
      await this.db.socialIdentities.updateOne(
        { ...mine, _id: req.primary },
        { $set: { primary: true } },
      );
    return { primary: req.primary };
  }

  // ── Console → Social sign-in ──────────────────────────────────────────

  async overview(ctx: TenantContext, fresh: boolean): Promise<PlatformSocialOverview> {
    await this.operators.assert(ctx, 'integrations.manage');
    const raw = await this.settings.get(null, SOCIAL_PROVIDER_DEF.id).catch(() => null);
    const s = await this.config();
    const overrides = await this.overrides();
    const list = s ? await this.directory.providers(s, fresh) : null;
    const since30 = new Date(Date.now() - 30 * 86_400_000);
    const since24 = new Date(Date.now() - 86_400_000);
    const [stats, errors] = await Promise.all([
      this.db.socialAuthEvents
        .aggregate<{ _id: string | null; last: Date | null; ok30: number; fail24: number }>([
          { $match: { at: { $gte: since30 } } },
          {
            $group: {
              _id: '$provider',
              last: { $max: { $cond: [{ $in: ['$result', ['success', 'signup']] }, '$at', null] } },
              ok30: { $sum: { $cond: [{ $in: ['$result', ['success', 'signup']] }, 1, 0] } },
              fail24: {
                $sum: {
                  $cond: [
                    { $and: [{ $eq: ['$result', 'failure'] }, { $gte: ['$at', since24] }] },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      this.db.socialAuthEvents.find({ result: 'failure' }).sort({ at: -1 }).limit(15).toArray(),
    ]);
    const byProvider = new Map(stats.map((x) => [x._id, x]));
    const providers = (list?.providers ?? []).map((p) => {
      const st = byProvider.get(p.id);
      return {
        ...p,
        enabledOnServer: true,
        hiddenHere: overrides.hidden.includes(p.id),
        lastSuccessAt: st?.last?.toISOString() ?? null,
        signIns30d: st?.ok30 ?? 0,
        failures24h: st?.fail24 ?? 0,
      };
    });
    const ordered = this.applyOrder(providers, overrides.order);
    return {
      configured: !!raw,
      enabled: !!s,
      source: s?.listSource ?? null,
      issuer: s?.issuer ?? null,
      redirectUri: this.redirectUri(null),
      postLogoutRedirectUri: `${this.webBase()}/login`,
      appRedirectUri: 'sampledge://social',
      listError: list?.error ?? null,
      listFetchedAt: list?.fetchedAt.toISOString() ?? null,
      providers: ordered,
      recentErrors: errors.map((e) => ({
        at: e.at.toISOString(),
        provider: e.provider,
        reason: e.reason ?? 'Unknown',
      })),
      overrides,
    };
  }

  async setOverrides(
    ctx: TenantContext,
    input: unknown,
    ip: string | null,
  ): Promise<SocialOverrides> {
    await this.operators.assert(ctx, 'integrations.manage');
    const o = parse(SocialOverridesSchema, input);
    await this.db.socialPrefs.updateOne(
      { _id: OVERRIDES_ID },
      { $set: { hidden: o.hidden, order: o.order, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    await this.platformAudit.record({
      ctx,
      action: 'platform.integration.social_overrides',
      target: { type: 'integration', id: SOCIAL_PROVIDER_DEF.id, label: 'Social sign-in' },
      metadata: { hidden: o.hidden, order: o.order },
      ip,
    });
    return o;
  }

  // ── Console → Social sign-in: sign-in log and linked accounts ───────────

  /** Every social sign-in attempt on the platform (kept 180 days), newest first. */
  async platformEvents(
    ctx: TenantContext,
    q: { provider?: string; result?: string; q?: string; before?: string; limit?: string },
  ): Promise<PlatformSocialEventsResponse> {
    await this.operators.assert(ctx, 'activity.view');
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    const filter: Record<string, unknown> = {};
    if (q.provider) filter.provider = q.provider.slice(0, 64);
    if (q.result && (SOCIAL_EVENT_RESULTS as readonly string[]).includes(q.result))
      filter.result = q.result as SocialEventResult;
    if (q.before) {
      const d = new Date(q.before);
      if (!Number.isNaN(d.getTime())) filter.at = { $lt: d };
    }
    if (q.q?.trim()) {
      const people = await this.findPeople(q.q);
      if (!people.length) return { events: [], next: null };
      filter.$or = people.map((p) => ({ tenantId: p.tenantId, userId: p.userId }));
    }
    const rows = await this.db.socialAuthEvents
      .find(filter)
      .sort({ at: -1 })
      .limit(limit + 1)
      .toArray();
    const page = rows.slice(0, limit);
    const [people, names] = await Promise.all([
      this.people(
        page.filter((e) => e.tenantId && e.userId) as { tenantId: string; userId: string }[],
      ),
      this.providerNames(),
    ]);
    return {
      events: page.map((e) => ({
        id: e._id,
        at: e.at.toISOString(),
        provider: e.provider,
        providerName: e.provider ? (names.get(e.provider) ?? e.provider) : null,
        result: e.result,
        reason: e.reason,
        person: e.tenantId && e.userId ? (people.get(`${e.tenantId}:${e.userId}`) ?? null) : null,
        ip: e.ip,
        device: e.device,
      })),
      next: rows.length > limit ? page[page.length - 1]!.at.toISOString() : null,
    };
  }

  /** Who has which provider linked, across every organization and the Network. */
  async platformIdentities(
    ctx: TenantContext,
    q: { provider?: string; q?: string; limit?: string; skip?: string },
  ): Promise<PlatformLinkedIdentitiesResponse> {
    await this.operators.assert(ctx, 'activity.view');
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    const skip = Math.max(Number(q.skip) || 0, 0);
    const filter: Record<string, unknown> = {};
    if (q.provider) filter.provider = q.provider.slice(0, 64);
    if (q.q?.trim()) {
      const people = await this.findPeople(q.q);
      filter.$or = [
        { email: { $regex: escapeRegex(q.q.trim().slice(0, 80)), $options: 'i' } },
        ...people.map((p) => ({ tenantId: p.tenantId, userId: p.userId })),
      ];
    }
    const [docs, total] = await Promise.all([
      this.db.socialIdentities
        .find(filter)
        .sort({ linkedAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      this.db.socialIdentities.countDocuments(filter),
    ]);
    const people = await this.people(docs);
    return {
      total,
      identities: docs.map((d) => ({
        id: d._id,
        provider: d.provider,
        providerName: d.providerName,
        providerEmail: d.email,
        emailVerified: d.emailVerified,
        primary: d.primary,
        linkedAt: d.linkedAt.toISOString(),
        lastUsedAt: d.lastUsedAt?.toISOString() ?? null,
        person: people.get(`${d.tenantId}:${d.userId}`) ?? null,
      })),
    };
  }

  /** Accounts in any space whose name or email contains the text (at most 200). */
  private async findPeople(text: string) {
    const re = { $regex: escapeRegex(text.trim().slice(0, 80)), $options: 'i' };
    return this.db.raw
      .collection<UserDoc>('users')
      .find({ $or: [{ email: re }, { displayName: re }] }, { projection: { tenantId: 1 } })
      .limit(200)
      .toArray()
      .then((r) => r.map((u) => ({ tenantId: u.tenantId, userId: u._id })));
  }

  private async people(refs: { tenantId: string; userId: string }[]) {
    const out = new Map<string, PlatformSocialPerson>();
    if (!refs.length) return out;
    const tenantIds = [...new Set(refs.map((r) => r.tenantId))];
    const tenants = new Map(
      (await this.db.tenants.find({ _id: { $in: tenantIds } }).toArray()).map((t) => [t._id, t]),
    );
    const users = await this.db.raw
      .collection<UserDoc>('users')
      .find(
        { $or: refs.map((r) => ({ _id: r.userId, tenantId: r.tenantId })) },
        { projection: { tenantId: 1, email: 1, displayName: 1 } },
      )
      .toArray();
    for (const u of users) {
      const t = tenants.get(u.tenantId);
      const personal = t?.slug === NETWORK_TENANT_SLUG;
      out.set(`${u.tenantId}:${u._id}`, {
        tenantId: u.tenantId,
        userId: u._id,
        name: u.displayName,
        email: u.email,
        space: personal ? 'SampConnect Network' : (t?.name ?? 'Deleted organization'),
        personal,
      });
    }
    return out;
  }

  /** Provider display names: what the server offers now, then names stored on links. */
  private async providerNames() {
    const names = new Map<string, string>();
    const linked = await this.db.socialIdentities
      .aggregate<{ _id: string; name: string }>([
        { $group: { _id: '$provider', name: { $last: '$providerName' } } },
      ])
      .toArray();
    for (const l of linked) names.set(l._id, l.name);
    const s = await this.config();
    const list = s ? await this.directory.providers(s).catch(() => null) : null;
    for (const p of list?.providers ?? []) names.set(p.id, p.name);
    return names;
  }

  // ── internals ──────────────────────────────────────────────────────────────

  private config() {
    return readSocialSettings(this.settings);
  }

  private async requireConfig(): Promise<SocialSettings> {
    const s = await this.config();
    if (!s) throw new AppError('NOT_FOUND', 'Social sign-in isn’t set up on this server');
    return s;
  }

  private async overrides(): Promise<SocialOverrides> {
    const d = await this.db.socialPrefs.findOne({ _id: OVERRIDES_ID });
    return { hidden: d?.hidden ?? [], order: d?.order ?? [] };
  }

  private applyOrder<T extends { id: string }>(list: T[], order: string[]): T[] {
    const rank = new Map(order.map((id, i) => [id, i]));
    return list
      .map((p, i) => ({ p, r: rank.get(p.id) ?? order.length + i }))
      .sort((a, b) => a.r - b.r)
      .map((x) => x.p);
  }

  /** What the sign-in screens show: the server's enabled providers minus any hidden here. */
  private async visibleProviders(s: SocialSettings): Promise<SocialProvider[]> {
    const [list, o] = await Promise.all([this.directory.providers(s), this.overrides()]);
    return this.applyOrder(
      list.providers.filter((p) => !o.hidden.includes(p.id)),
      o.order,
    );
  }

  /** What a signed-in account can connect. Google and the rest lead into the Sampledge account then. */
  private async connectable(s: SocialSettings, ctx: TenantContext): Promise<SocialProvider[]> {
    if (!s.sampledge) return this.visibleProviders(s);
    const ok = await this.sampledge.assertLinkable(ctx).then(
      () => true,
      () => false,
    );
    return ok
      ? [{ id: SAMPLEDGE_PROVIDER, name: SAMPLEDGE_ACCOUNT, icon: 'generic', iconUrl: null }]
      : [];
  }

  private async offeredIds(): Promise<Set<string>> {
    const s = await this.config();
    return new Set(s ? (await this.visibleProviders(s)).map((p) => p.id) : []);
  }

  private async assertOffered(s: SocialSettings, provider: string) {
    const list = await this.visibleProviders(s);
    if (!list.some((p) => p.id === provider))
      throw new AppError(
        'NOT_FOUND',
        `Signing in with ${provider} is turned off. Use another way to sign in.`,
        { reason: 'provider_disabled' },
      );
  }

  private async authorizeUrl(
    s: SocialSettings,
    requestOrigin: string,
    p: Omit<Pending, 'verifier' | 'nonce' | 'redirectUri'>,
    loginHint?: string,
  ): Promise<string> {
    const d = await this.directory.discover(s.issuer);
    const verifier = b64url(randomBytes(32));
    const state = b64url(randomBytes(24));
    const nonce = b64url(randomBytes(16));
    const redirectUri = this.redirectUri(requestOrigin);
    const pending: Pending = { ...p, verifier, nonce, redirectUri };
    await this.redis.set(`social:st:${state}`, JSON.stringify(pending), 'EX', STATE_TTL_S);
    const u = new URL(d.authorization_endpoint);
    const q = new URLSearchParams({
      response_type: 'code',
      client_id: s.clientId,
      redirect_uri: redirectUri,
      scope: s.scopes,
      state,
      nonce,
      code_challenge: b64url(createHash('sha256').update(verifier).digest()),
      code_challenge_method: 'S256',
    });
    if (p.provider) q.set(s.hintParam, p.provider);
    if (p.intent === 'link') q.set('prompt', 'login');
    if (loginHint) q.set('login_hint', loginHint);
    u.search = q.toString();
    return u.toString();
  }

  private async exchangeCode(
    s: SocialSettings,
    p: Pending,
    code: string,
  ): Promise<{ claims: JWTPayload; idToken: string }> {
    const d = await this.directory.discover(s.issuer);
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: p.redirectUri,
      code_verifier: p.verifier,
    });
    if (!s.clientSecret) body.set('client_id', s.clientId);
    const res = await fetch(d.token_endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
        ...(s.clientSecret ? { authorization: basicAuth(s.clientId, s.clientSecret) } : {}),
      },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    const tb = (await res.json().catch(() => ({}))) as {
      id_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!res.ok || !tb.id_token)
      throw new AppError(
        'UNAUTHENTICATED',
        `The sign-in server refused (${tb.error_description || tb.error || `HTTP ${res.status}`})`,
      );
    const { payload } = await jwtVerify(tb.id_token, this.directory.keys(d.jwks_uri), {
      issuer: d.issuer,
      audience: s.clientId,
      clockTolerance: 60,
      requiredClaims: ['sub', 'exp', 'iat'],
    }).catch((e: Error) => {
      throw new AppError('UNAUTHENTICATED', `The identity token didn’t verify: ${e.message}`);
    });
    if (payload.nonce !== p.nonce)
      throw new AppError('UNAUTHENTICATED', 'The identity token didn’t match this sign-in');
    if (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== s.clientId)
      throw new AppError('UNAUTHENTICATED', 'The identity token was issued to another app');
    return { claims: payload, idToken: tb.id_token };
  }

  private async toTicket(s: SocialSettings, p: Pending, c: JWTPayload): Promise<Ticket> {
    const claimed = c[s.providerClaim];
    const provider =
      (typeof claimed === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(claimed) ? claimed : null) ??
      p.provider ??
      'oidc';
    const offered = await this.visibleProviders(s);
    const known = offered.find((x) => x.id === provider);
    // The button pressed was turned off on the server (or hidden here) since the page loaded.
    if (p.provider && !offered.some((x) => x.id === p.provider))
      throw new AppError('FORBIDDEN', `Signing in with ${p.provider} is turned off.`, {
        reason: 'provider_disabled',
      });
    const email = typeof c.email === 'string' ? c.email.trim().toLowerCase() : null;
    const name =
      (typeof c.name === 'string' && c.name.trim()) ||
      [c.given_name, c.family_name].filter((x) => typeof x === 'string' && x).join(' ') ||
      (typeof c.preferred_username === 'string' ? c.preferred_username : '') ||
      (email ? email.split('@')[0]! : '');
    return {
      issuer: String(c.iss),
      subject: String(c.sub),
      provider,
      providerName: known?.name ?? (provider === 'oidc' ? 'your sign-in provider' : provider),
      email,
      emailVerified: !!email && c.email_verified === true,
      name: name.slice(0, 80),
      picture:
        typeof c.picture === 'string' && c.picture.startsWith('https://')
          ? c.picture.slice(0, 500)
          : null,
      device: p.device,
    };
  }

  /** Signed in already? One space, several, or none (create or link). */
  private async resolve(t: Ticket, meta: RequestMeta): Promise<SocialOutcome> {
    const s = await this.requireConfig();
    const linked = await this.db.socialIdentities
      .find({ issuer: t.issuer, subject: t.subject })
      .toArray();
    const tenants = new Map(
      (
        await this.db.tenants
          .find({ _id: { $in: linked.map((l) => l.tenantId) }, status: 'active' })
          .toArray()
      ).map((x) => [x._id, x]),
    );
    const usable = [];
    for (const l of linked) {
      const tenant = tenants.get(l.tenantId);
      if (!tenant || (s.sampledge && tenant.slug === CONSOLE_TENANT_SLUG)) continue;
      const user = await this.db.for(l.tenantId).users.findOne({ _id: l.userId, status: 'active' });
      if (user) usable.push({ l, tenant });
    }
    if (usable.length === 1) return this.signInLinked(usable[0]!.l, t, meta);
    const ticket = b64url(randomBytes(32));
    await this.saveTicket(ticket, t);
    if (usable.length > 1) {
      const workspaces: LoginWorkspaceChoice[] = usable.map(({ tenant }) => ({
        slug: tenant.slug,
        name: tenant.slug === NETWORK_TENANT_SLUG ? 'SampConnect Network' : tenant.name,
        personal: tenant.slug === NETWORK_TENANT_SLUG,
      }));
      return { kind: 'choose', ticket, provider: t.provider, workspaces };
    }
    return {
      kind: 'signup',
      ticket,
      provider: t.provider,
      providerName: t.providerName,
      profile: {
        name: t.name,
        email: t.email,
        emailVerified: t.emailVerified,
        pictureUrl: t.picture,
      },
      signUpAllowed: s.allowSignUp,
      emailNeedsCode: !t.emailVerified,
    };
  }

  private async signInLinked(
    l: SocialIdentityDoc,
    t: Ticket,
    meta: RequestMeta,
  ): Promise<SocialOutcome> {
    const t2 = this.db.for(l.tenantId);
    const [user, membership] = await Promise.all([
      t2.users.findOne({ _id: l.userId, status: 'active' }),
      t2.memberships.findOne({ userId: l.userId }),
    ]);
    if (!user || !membership)
      throw new AppError('FORBIDDEN', 'The account linked to this sign-in is deactivated');
    if (!(await passwordLoginAllowed(this.settings, l.tenantId, membership.role)))
      throw new AppError(
        'FORBIDDEN',
        'Your organization requires its own single sign-on. Use “Continue with single sign-on”.',
      );
    if (this.mfa.enabled(user)) {
      // Two-step verification still applies: finish with the authenticator code.
      const challenge = await this.mfa.challenge({
        tenantId: l.tenantId,
        userId: l.userId,
        role: membership.role,
        workspaceId: membership.workspaceId,
        device: t.device,
      });
      await this.touch(l, t, meta);
      return { kind: 'mfa', challenge };
    }
    const session = await this.auth.finishLogin(
      l.tenantId,
      l.userId,
      t.device,
      meta,
      `social:${l.provider}`,
    );
    await this.touch(l, t, meta);
    return { kind: 'session', session };
  }

  private async touch(l: SocialIdentityDoc, t: Ticket, meta: RequestMeta) {
    await this.db.socialIdentities.updateOne(
      { _id: l._id },
      {
        $set: {
          lastUsedAt: new Date(),
          ...(t.email ? { email: t.email, emailVerified: t.emailVerified } : {}),
        },
      },
    );
    await this.event({
      provider: l.provider,
      result: 'success',
      reason: null,
      tenantId: l.tenantId,
      userId: l.userId,
      meta,
      device: t.device.name,
    });
  }

  private async link(tenantId: string, userId: string, t: Ticket, meta: RequestMeta) {
    if ((await this.config())?.sampledge) await this.sampledge.assertLinkable({ tenantId, userId });
    const existing = await this.db.socialIdentities.findOne({
      issuer: t.issuer,
      subject: t.subject,
      tenantId,
    });
    if (existing && existing.userId !== userId)
      throw new AppError(
        'CONFLICT',
        `This ${t.providerName} account is already linked to another SampConnect account.`,
      );
    const doc = existing ?? (await this.insertIdentity(tenantId, userId, t, false));
    if (!existing) {
      await this.audit.record({
        tenantId,
        actorId: userId,
        action: 'auth.identity_linked',
        metadata: { provider: t.provider, providerName: t.providerName, how: 'connect' },
        ...meta,
      });
      await this.event({
        provider: t.provider,
        result: 'linked',
        reason: null,
        tenantId,
        userId,
        meta,
        device: t.device.name,
      });
    }
    return doc;
  }

  private async insertIdentity(tenantId: string, userId: string, t: Ticket, primary: boolean) {
    const doc: SocialIdentityDoc = {
      _id: newId(),
      issuer: t.issuer,
      subject: t.subject,
      provider: t.provider,
      providerName: t.providerName,
      tenantId,
      userId,
      email: t.email,
      emailVerified: t.emailVerified,
      primary,
      linkedAt: new Date(),
      lastUsedAt: new Date(),
    };
    try {
      await this.db.socialIdentities.insertOne(doc);
    } catch (e) {
      if ((e as { code?: number }).code === 11000)
        throw new AppError('CONFLICT', `This ${t.providerName} account is already linked.`);
      throw e;
    }
    return doc;
  }

  private toLinked(d: SocialIdentityDoc, offered: Set<string>): LinkedIdentity {
    return {
      id: d._id,
      provider: d.provider,
      providerName: d.providerName,
      icon: signInGlyphKey(d.provider, d.providerName),
      email: d.email,
      linkedAt: d.linkedAt.toISOString(),
      lastUsedAt: d.lastUsedAt?.toISOString() ?? null,
      primary: d.primary,
      available:
        d.provider === 'oidc' || d.provider === SAMPLEDGE_PROVIDER || offered.has(d.provider),
    };
  }

  private ticketKey(ticket: string) {
    return `social:t:${sha256(ticket)}`;
  }

  private async saveTicket(ticket: string, t: Ticket) {
    await this.redis.set(this.ticketKey(ticket), JSON.stringify(t), 'EX', TICKET_TTL_S);
  }

  private async readTicket(ticket: string): Promise<Ticket> {
    const raw = await this.redis.get(this.ticketKey(ticket));
    if (!raw) throw new AppError('UNAUTHENTICATED', 'This sign-in expired. Start again.');
    return JSON.parse(raw) as Ticket;
  }

  private async event(e: {
    provider: string | null;
    result: 'success' | 'failure' | 'signup' | 'linked' | 'unlinked';
    reason: string | null;
    tenantId: string | null;
    userId: string | null;
    meta: RequestMeta;
    device: string | null;
  }) {
    await this.db.socialAuthEvents
      .insertOne({
        _id: newId(),
        at: new Date(),
        provider: e.provider,
        result: e.result,
        reason: e.reason?.slice(0, 300) ?? null,
        tenantId: e.tenantId,
        userId: e.userId,
        ip: e.meta.ip,
        device: e.device?.slice(0, 120) ?? null,
      })
      .catch(() => undefined);
  }

  private redirectUri(requestOrigin: string | null) {
    const base =
      this.cfg.PUBLIC_API_URL ??
      (requestOrigin ? `${requestOrigin}${API_PREFIX}` : `https://<your-host>${API_PREFIX}`);
    return `${base.replace(/\/+$/, '')}/v1/auth/social/callback`;
  }

  private appReturn(returnTo: string | undefined): string | null {
    if (!returnTo) return null;
    try {
      const u = new URL(returnTo);
      const schemes =
        this.cfg.NODE_ENV === 'production'
          ? APP_RETURN_SCHEMES
          : [...APP_RETURN_SCHEMES, ...DEV_APP_RETURN_SCHEMES];
      return schemes.includes(u.protocol) ? `${u.protocol}//${u.host}${u.pathname}` : null;
    } catch {
      return null;
    }
  }

  /** Only the web app's own sign-in pages (or, for linking, its settings pages). */
  private safeReturn(returnTo: string | undefined, settings = false): string {
    const fallback = this.defaultReturn();
    if (!returnTo) return fallback;
    try {
      const u = new URL(returnTo);
      const okPath = settings
        ? u.pathname.startsWith('/app')
        : ['/login', '/signup'].includes(u.pathname);
      return u.origin === new URL(this.webBase()).origin && okPath
        ? `${u.origin}${u.pathname}${settings ? u.search : ''}`
        : fallback;
    } catch {
      return fallback;
    }
  }

  private webBase() {
    try {
      return new URL((this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').trim()).origin;
    } catch {
      return 'http://localhost:3000';
    }
  }

  private defaultReturn() {
    return `${this.webBase()}/login`;
  }

  private fail(returnTo: string, message: string) {
    return `${returnTo}#social_error=${encodeURIComponent(message)}`;
  }
}

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
