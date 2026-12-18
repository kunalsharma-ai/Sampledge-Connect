import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  importJWK,
  jwtVerify,
  type JWK,
  type KeyObject,
} from 'jose';
import { OIDC_SCOPES, type OidcRequestInfo, type TenantRole } from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { ApplicationDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { decryptSecret, encryptSecret } from '../integration-settings/cipher.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { REDIS } from '../redis/redis.module.js';
import { ApplicationsService, handoffKey, oidcReady, sha256 } from './applications.service.js';

export const ACCESS_TOKEN_TTL_S = 600;
export const ID_TOKEN_TTL_S = 600;
export const REFRESH_TTL_DAYS = 30;
const REQUEST_TTL_S = 600;
const CODE_TTL_S = 60;
export const HANDOFF_COOKIE = 'sc_app_handoff';
export const HANDOFF_COOKIE_TTL_S = 600;

const reqKey = (rid: string) => `oidc:req:${rid}`;
const codeKey = (code: string) => `oidc:code:${sha256(code)}`;
const cookieKey = (v: string) => `oidc:hc:${sha256(v)}`;
const b64url = (b: Buffer) => b.toString('base64url');

/** OAuth error that goes back to the app (or onto the token endpoint's JSON body). */
export class OAuthError extends Error {
  constructor(
    readonly error: string,
    readonly description: string,
    readonly status = 400,
  ) {
    super(description);
  }
}

interface PendingRequest {
  tenantId: string;
  appId: string;
  clientId: string;
  redirectUri: string;
  state: string | null;
  nonce: string | null;
  codeChallenge: string;
  scope: string;
}

interface IssuedCode {
  tenantId: string;
  appId: string;
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  nonce: string | null;
  scope: string;
  authTime: number;
}

interface SigningKey {
  kid: string;
  key: KeyObject | CryptoKey | Uint8Array;
}

/**
 * SampConnect as an OpenID Connect identity provider for the workspace's applications
 * (docs/applications.md → Single sign-on). Authorization code flow only, PKCE (S256) always
 * required, exact redirect addresses, single-use 60-second codes, 10-minute access tokens and
 * rotating refresh tokens with reuse detection.
 *
 * There is no sign-in cookie: SampConnect's own sessions are bearer tokens, so the browser is
 * sent to SampConnect's /oidc/continue page, which approves with the person's existing session
 * (or, from the phone app, a one-time hand-off for that one app).
 */
@Injectable()
export class OidcService {
  private keys: { signing: SigningKey; jwks: JWK[] } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly apps: ApplicationsService,
    private readonly engine: EntitlementsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  issuer() {
    return this.apps.issuer();
  }

  discovery() {
    const iss = this.issuer();
    return {
      issuer: iss,
      authorization_endpoint: `${iss}/authorize`,
      token_endpoint: `${iss}/token`,
      userinfo_endpoint: `${iss}/userinfo`,
      jwks_uri: `${iss}/jwks`,
      revocation_endpoint: `${iss}/revoke`,
      end_session_endpoint: `${iss}/logout`,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['ES256'],
      scopes_supported: [...OIDC_SCOPES],
      token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'none'],
      revocation_endpoint_auth_methods_supported: [
        'client_secret_basic',
        'client_secret_post',
        'none',
      ],
      code_challenge_methods_supported: ['S256'],
      claims_supported: ['sub', 'name', 'email', 'org_id', 'org_name', 'role', 'title'],
      authorization_response_iss_parameter_supported: true,
      request_parameter_supported: false,
      claims_parameter_supported: false,
    };
  }

  // ─── keys ─────────────────────────────────────────────────────────────────

  /** The signing key: created on first use, private half encrypted in the database. */
  private async loadKeys() {
    if (this.keys) return this.keys;
    let docs = await this.db.oidcKeys.find({ retiredAt: null }).sort({ createdAt: -1 }).toArray();
    if (!docs.length) {
      const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true });
      const kid = `sc-${newId()}`;
      const pub = { ...(await exportJWK(publicKey)), kid, alg: 'ES256', use: 'sig' };
      try {
        await this.db.oidcKeys.insertOne({
          _id: 'primary',
          alg: 'ES256',
          privateJwk: encryptSecret(JSON.stringify(await exportJWK(privateKey))),
          publicJwk: pub,
          createdAt: new Date(),
          retiredAt: null,
        });
      } catch {
        /* another server created it first; use that one */
      }
      docs = await this.db.oidcKeys.find({ retiredAt: null }).sort({ createdAt: -1 }).toArray();
    }
    const d = docs[0]!;
    const priv = JSON.parse(decryptSecret(d.privateJwk)) as JWK;
    this.keys = {
      signing: { kid: String(d.publicJwk.kid), key: await importJWK(priv, 'ES256') },
      jwks: docs.map((x) => x.publicJwk as JWK),
    };
    return this.keys;
  }

  async jwks() {
    return { keys: (await this.loadKeys()).jwks };
  }

  private async sign(claims: Record<string, unknown>, ttl: number, typ = 'JWT') {
    const { signing } = await this.loadKeys();
    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'ES256', kid: signing.kid, typ })
      .setIssuer(this.issuer())
      .setIssuedAt()
      .setExpirationTime(`${ttl}s`)
      .sign(signing.key);
  }

  private async verify(token: string, typ: string | null, opts: { expired?: boolean } = {}) {
    const set = createLocalJWKSet(await this.jwks());
    const { payload, protectedHeader } = await jwtVerify(token, set, {
      issuer: this.issuer(),
      algorithms: ['ES256'],
      currentDate: opts.expired ? new Date(0) : undefined,
    });
    if (typ && protectedHeader.typ !== typ) throw new Error('wrong token type');
    return payload;
  }

  // ─── clients ──────────────────────────────────────────────────────────────

  private async client(clientId: string | undefined): Promise<ApplicationDoc | null> {
    if (!clientId || clientId.length > 80) return null;
    return this.db.applicationsByClient.findOne({ 'oidc.clientId': clientId, authType: 'oidc' });
  }

  /** client_secret_basic, client_secret_post, or none (public clients with PKCE). */
  async authenticateClient(
    authorization: string | undefined,
    body: Record<string, string | undefined>,
  ): Promise<ApplicationDoc> {
    let id = body.client_id;
    let secret = body.client_secret;
    if (authorization?.startsWith('Basic ')) {
      const raw = Buffer.from(authorization.slice(6), 'base64').toString('utf8');
      const i = raw.indexOf(':');
      if (i < 0) throw new OAuthError('invalid_client', 'Malformed client credentials.', 401);
      id = decodeURIComponent(raw.slice(0, i));
      secret = decodeURIComponent(raw.slice(i + 1));
    }
    const app = await this.client(id);
    if (!app?.oidc) throw new OAuthError('invalid_client', 'Unknown client.', 401);
    if (app.oidc.publicClient) {
      if (secret)
        throw new OAuthError('invalid_client', 'Public clients don’t send a secret.', 401);
      return app;
    }
    if (!secret || !app.oidc.secretHash || !safeEqual(sha256(secret), app.oidc.secretHash)) {
      await this.apps.log(app.tenantId, {
        app,
        userId: null,
        kind: 'sign_in_failed',
        ip: null,
        detail: 'Wrong client secret',
      });
      throw new OAuthError('invalid_client', 'Client authentication failed.', 401);
    }
    return app;
  }

  // ─── authorize ────────────────────────────────────────────────────────────

  /**
   * Checks the request and parks it for the /oidc/continue page. Returns where the browser goes
   * next. Problems with the client or redirect address never redirect to the app (it can't be
   * trusted yet); everything else goes back to the app as an OAuth error.
   */
  async authorize(q: Record<string, string | undefined>): Promise<string> {
    const web = this.apps.webBase();
    const app = await this.client(q.client_id);
    if (!app?.oidc) return `${web}/oidc/continue?error=unknown_client`;
    if (!q.redirect_uri || !app.oidc.redirectUris.includes(q.redirect_uri))
      return `${web}/oidc/continue?error=bad_redirect`;
    const back = (error: string, description: string) =>
      this.redirectWith(q.redirect_uri!, { error, error_description: description, state: q.state });
    if (q.request || q.request_uri)
      return back('request_not_supported', 'Request objects are not supported.');
    if (q.response_type !== 'code')
      return back('unsupported_response_type', 'Only response_type=code is supported.');
    if (q.response_mode && q.response_mode !== 'query')
      return back('invalid_request', 'Only response_mode=query is supported.');
    const scopes = (q.scope ?? '').split(' ').filter(Boolean);
    if (!scopes.includes('openid')) return back('invalid_scope', 'The openid scope is required.');
    if (!q.code_challenge || q.code_challenge_method !== 'S256')
      return back('invalid_request', 'PKCE with code_challenge_method=S256 is required.');
    if (!/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge))
      return back('invalid_request', 'Malformed code_challenge.');
    if (!app.enabled || app.maintenance)
      return back('temporarily_unavailable', `${app.name} is switched off or under maintenance.`);
    if (!oidcReady(app))
      return back(
        'unauthorized_client',
        'Single sign-on for this app isn’t finished in SampConnect.',
      );
    if ((q.state?.length ?? 0) > 1024 || (q.nonce?.length ?? 0) > 512)
      return back('invalid_request', 'state or nonce is too long.');
    const rid = b64url(randomBytes(24));
    const pending: PendingRequest = {
      tenantId: app.tenantId,
      appId: app._id,
      clientId: app.oidc.clientId,
      redirectUri: q.redirect_uri,
      state: q.state ?? null,
      nonce: q.nonce ?? null,
      codeChallenge: q.code_challenge,
      scope: scopes.filter((s) => (OIDC_SCOPES as readonly string[]).includes(s)).join(' '),
    };
    await this.redis.set(reqKey(rid), JSON.stringify(pending), 'EX', REQUEST_TTL_S);
    return `${web}/oidc/continue?rid=${rid}`;
  }

  private redirectWith(uri: string, params: Record<string, string | null | undefined>) {
    const u = new URL(uri);
    for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
    u.searchParams.set('iss', this.issuer());
    return u.toString();
  }

  private async pending(rid: string, take: boolean): Promise<PendingRequest> {
    if (!/^[A-Za-z0-9_-]{32}$/.test(rid))
      throw new AppError('NOT_FOUND', 'This sign-in link has expired. Open the app again.');
    const raw = take ? await this.redis.getdel(reqKey(rid)) : await this.redis.get(reqKey(rid));
    if (!raw) throw new AppError('NOT_FOUND', 'This sign-in link has expired. Open the app again.');
    return JSON.parse(raw) as PendingRequest;
  }

  async requestInfo(ctx: { tenantId: string }, rid: string): Promise<OidcRequestInfo> {
    const p = await this.pending(rid, false);
    const app = await this.db.for(p.tenantId).applications.findOne({ _id: p.appId });
    const tenant = await this.db.tenants.findOne({ _id: p.tenantId }, { projection: { name: 1 } });
    if (ctx.tenantId !== p.tenantId)
      throw new AppError(
        'FORBIDDEN',
        `${app?.name ?? 'This app'} belongs to the ${tenant?.name ?? 'other'} workspace. Sign in to that workspace to continue.`,
        { reason: 'wrong_workspace' },
      );
    return {
      appName: app?.name ?? 'Application',
      appLogo: app?.logo || null,
      workspaceName: (tenant as { name?: string } | null)?.name ?? '',
    };
  }

  /** The person (signed in to SampConnect) approves: a one-time code goes back to the app. */
  async approve(ctx: TenantContext, rid: string, ip: string | null): Promise<{ redirect: string }> {
    const peek = await this.pending(rid, false);
    if (ctx.tenantId !== peek.tenantId) await this.requestInfo(ctx, rid); // throws wrong_workspace
    const p = await this.pending(rid, true);
    return this.finish(ctx, p, ip);
  }

  async cancel(ctx: { tenantId: string }, rid: string): Promise<{ redirect: string }> {
    const p = await this.pending(rid, true);
    if (ctx.tenantId !== p.tenantId) throw new AppError('FORBIDDEN', 'Not your sign-in.');
    return {
      redirect: this.redirectWith(p.redirectUri, {
        error: 'access_denied',
        error_description: 'The person cancelled.',
        state: p.state,
      }),
    };
  }

  private async finish(ctx: TenantContext, p: PendingRequest, ip: string | null) {
    const app = await this.db.for(p.tenantId).applications.findOne({ _id: p.appId });
    const deny = (error: string, d: string) => ({
      redirect: this.redirectWith(p.redirectUri, { error, error_description: d, state: p.state }),
    });
    if (
      !app?.oidc ||
      app.oidc.clientId !== p.clientId ||
      !app.oidc.redirectUris.includes(p.redirectUri)
    )
      return deny('unauthorized_client', 'This app’s single sign-on settings changed.');
    if (!app.enabled || app.maintenance)
      return deny('temporarily_unavailable', `${app.name} is switched off or under maintenance.`);
    if (!(await this.apps.allowed(p.tenantId, ctx.userId, app))) {
      await this.apps.log(p.tenantId, {
        app,
        userId: ctx.userId,
        kind: 'denied',
        ip,
        detail: 'Single sign-on',
      });
      return deny('access_denied', 'You don’t have access to this app in SampConnect.');
    }
    try {
      await this.engine.check(ctx, 'apps.hub');
    } catch {
      return deny('access_denied', 'My Applications isn’t included in this workspace’s plan.');
    }
    const code = b64url(randomBytes(32));
    const issued: IssuedCode = {
      tenantId: p.tenantId,
      appId: p.appId,
      clientId: p.clientId,
      userId: ctx.userId,
      redirectUri: p.redirectUri,
      codeChallenge: p.codeChallenge,
      nonce: p.nonce,
      scope: p.scope,
      authTime: Math.floor(Date.now() / 1000),
    };
    await this.redis.set(codeKey(code), JSON.stringify(issued), 'EX', CODE_TTL_S);
    await this.apps.log(p.tenantId, { app, userId: ctx.userId, kind: 'approved', ip });
    return { redirect: this.redirectWith(p.redirectUri, { code, state: p.state }) };
  }

  // ─── phone hand-off ───────────────────────────────────────────────────────

  /**
   * The phone app's one-time code (from the address fragment) becomes an httpOnly cookie that
   * only the sign-in server reads, for that one app, for 10 minutes. Returns where to go next.
   */
  async redeemHandoff(code: string): Promise<{ cookie: string; redirect: string }> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(code))
      throw new AppError(
        'NOT_FOUND',
        'This link has expired. Open the app again from SampConnect.',
      );
    const raw = await this.redis.getdel(handoffKey(code));
    if (!raw)
      throw new AppError(
        'NOT_FOUND',
        'This link has expired. Open the app again from SampConnect.',
      );
    const h = JSON.parse(raw) as {
      tenantId: string;
      userId: string;
      appId: string;
      target: string;
    };
    const cookie = b64url(randomBytes(32));
    await this.redis.set(
      cookieKey(cookie),
      JSON.stringify({ tenantId: h.tenantId, userId: h.userId, appId: h.appId }),
      'EX',
      HANDOFF_COOKIE_TTL_S,
    );
    return { cookie, redirect: h.target };
  }

  /** Approve with the hand-off cookie (phone): only for the app it was made for. */
  async approveWithHandoff(cookie: string | undefined, rid: string, ip: string | null) {
    if (!cookie) throw new AppError('UNAUTHENTICATED', 'Sign in to SampConnect to continue.');
    const raw = await this.redis.get(cookieKey(cookie));
    if (!raw) throw new AppError('UNAUTHENTICATED', 'Sign in to SampConnect to continue.');
    const h = JSON.parse(raw) as { tenantId: string; userId: string; appId: string };
    const peek = await this.pending(rid, false);
    if (peek.tenantId !== h.tenantId || peek.appId !== h.appId)
      throw new AppError('UNAUTHENTICATED', 'Sign in to SampConnect to continue.');
    const m = await this.db
      .for(h.tenantId)
      .memberships.findOne({ userId: h.userId }, { projection: { role: 1 } });
    if (!m) throw new AppError('UNAUTHENTICATED', 'Sign in to SampConnect to continue.');
    const p = await this.pending(rid, true);
    await this.redis.del(cookieKey(cookie));
    const ctx: TenantContext = {
      tenantId: h.tenantId,
      userId: h.userId,
      role: m.role as TenantRole,
      sessionId: 'handoff',
      deviceId: 'handoff',
      workspaceId: '',
    };
    return this.finish(ctx, p, ip);
  }

  // ─── token endpoint ───────────────────────────────────────────────────────

  async token(
    authorization: string | undefined,
    body: Record<string, string | undefined>,
    ip: string | null,
  ) {
    const app = await this.authenticateClient(authorization, body);
    if (body.grant_type === 'authorization_code') return this.codeGrant(app, body, ip);
    if (body.grant_type === 'refresh_token') return this.refreshGrant(app, body, ip);
    throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token.');
  }

  private async userFor(app: ApplicationDoc, userId: string) {
    const t = this.db.for(app.tenantId);
    const [u, m, tenant] = await Promise.all([
      t.users.findOne({ _id: userId }),
      t.memberships.findOne({ userId }, { projection: { role: 1 } }),
      this.db.tenants.findOne({ _id: app.tenantId }, { projection: { name: 1 } }),
    ]);
    if (!u || !m || u.status !== 'active' || u.hold) return null;
    return {
      u,
      role: m.role as TenantRole,
      orgName: (tenant as { name?: string } | null)?.name ?? '',
    };
  }

  private async stillAllowed(app: ApplicationDoc, userId: string) {
    const fresh = await this.db.for(app.tenantId).applications.findOne({ _id: app._id });
    if (!fresh?.enabled || fresh.maintenance) return null;
    if (!(await this.apps.allowed(app.tenantId, userId, fresh))) return null;
    return this.userFor(fresh, userId);
  }

  private claims(
    scope: string,
    who: NonNullable<Awaited<ReturnType<OidcService['userFor']>>>,
    tenantId: string,
  ) {
    const s = scope.split(' ');
    const c: Record<string, unknown> = { org_id: tenantId, org_name: who.orgName, role: who.role };
    if (s.includes('profile')) {
      c.name = who.u.displayName;
      if (who.u.title) c.title = who.u.title;
    }
    if (s.includes('email')) c.email = who.u.email;
    return c;
  }

  private async issue(
    app: ApplicationDoc,
    userId: string,
    scope: string,
    authTime: number,
    nonce: string | null,
    familyId: string,
    who: NonNullable<Awaited<ReturnType<OidcService['userFor']>>>,
  ) {
    const clientId = app.oidc!.clientId;
    const extra = this.claims(scope, who, app.tenantId);
    const access = await this.sign(
      { sub: userId, aud: clientId, client_id: clientId, scope, tid: app.tenantId, jti: newId() },
      ACCESS_TOKEN_TTL_S,
      'at+jwt',
    );
    const atHash = b64url(createHash('sha256').update(access).digest().subarray(0, 16));
    const idToken = await this.sign(
      {
        sub: userId,
        aud: clientId,
        auth_time: authTime,
        at_hash: atHash,
        ...(nonce ? { nonce } : {}),
        ...extra,
      },
      ID_TOKEN_TTL_S,
    );
    const refresh = `scr_${b64url(randomBytes(32))}`;
    const now = new Date();
    await this.db.for(app.tenantId).oidc_refresh_tokens.insertOne({
      _id: sha256(refresh),
      appId: app._id,
      clientId,
      userId,
      familyId,
      scope,
      authTime,
      createdAt: now,
      expiresAt: new Date(now.getTime() + REFRESH_TTL_DAYS * 86_400_000),
      usedAt: null,
      revokedAt: null,
    });
    return {
      access_token: access,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_S,
      id_token: idToken,
      refresh_token: refresh,
      scope,
    };
  }

  private async codeGrant(
    app: ApplicationDoc,
    body: Record<string, string | undefined>,
    ip: string | null,
  ) {
    const fail = async (d: string) => {
      await this.apps.log(app.tenantId, {
        app,
        userId: null,
        kind: 'sign_in_failed',
        ip,
        detail: d,
      });
      return new OAuthError('invalid_grant', d);
    };
    if (!body.code || body.code.length > 100) throw await fail('Missing code.');
    const raw = await this.redis.getdel(codeKey(body.code));
    if (!raw) throw await fail('The code is invalid, expired or already used.');
    const c = JSON.parse(raw) as IssuedCode;
    if (c.clientId !== app.oidc!.clientId)
      throw await fail('The code was issued to another client.');
    if (body.redirect_uri !== c.redirectUri) throw await fail('redirect_uri doesn’t match.');
    const v = body.code_verifier ?? '';
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(v))
      throw await fail('Missing or malformed code_verifier.');
    if (!safeEqual(b64url(createHash('sha256').update(v).digest()), c.codeChallenge))
      throw await fail('PKCE verification failed.');
    const who = await this.stillAllowed(app, c.userId);
    if (!who) throw await fail('The person no longer has access to this app.');
    const out = await this.issue(app, c.userId, c.scope, c.authTime, c.nonce, newId(), who);
    await this.db
      .for(app.tenantId)
      .applications.updateOne(
        { _id: app._id },
        { $set: { 'connection.lastSignInAt': new Date(), 'connection.lastError': null } },
      );
    await this.apps.log(app.tenantId, { app, userId: c.userId, kind: 'signed_in', ip });
    return out;
  }

  private async refreshGrant(
    app: ApplicationDoc,
    body: Record<string, string | undefined>,
    ip: string | null,
  ) {
    const t = this.db.for(app.tenantId);
    const token = body.refresh_token ?? '';
    const row =
      token.length < 200 ? await t.oidc_refresh_tokens.findOne({ _id: sha256(token) }) : null;
    if (!row || row.appId !== app._id || row.expiresAt < new Date())
      throw new OAuthError('invalid_grant', 'The refresh token is invalid or expired.');
    if (row.revokedAt) throw new OAuthError('invalid_grant', 'This session was signed out.');
    // Rotation: each refresh token works once. Seeing a used one again means it leaked, so the
    // whole family (every token from that sign-in) is ended.
    const claim = await t.oidc_refresh_tokens.updateOne(
      { _id: row._id, usedAt: null },
      { $set: { usedAt: new Date() } },
    );
    if (!claim.modifiedCount) {
      await t.oidc_refresh_tokens.updateMany(
        { familyId: row.familyId, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
      await this.apps.log(app.tenantId, { app, userId: row.userId, kind: 'token_reuse', ip });
      throw new OAuthError('invalid_grant', 'This refresh token was already used.');
    }
    const who = await this.stillAllowed(app, row.userId);
    if (!who) {
      await t.oidc_refresh_tokens.updateMany(
        { familyId: row.familyId, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
      throw new OAuthError('invalid_grant', 'The person no longer has access to this app.');
    }
    const requested = (body.scope ?? row.scope).split(' ').filter(Boolean);
    const scope = requested.filter((s) => row.scope.split(' ').includes(s)).join(' ') || row.scope;
    return this.issue(app, row.userId, scope, row.authTime, null, row.familyId, who);
  }

  // ─── userinfo, revoke, logout ─────────────────────────────────────────────

  async userinfo(authorization: string | undefined) {
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
    let p: Awaited<ReturnType<OidcService['verify']>>;
    try {
      p = await this.verify(token, 'at+jwt');
    } catch {
      throw new OAuthError('invalid_token', 'The access token is invalid or expired.', 401);
    }
    const app = await this.client(String(p.client_id ?? ''));
    if (!app || app.tenantId !== p.tid)
      throw new OAuthError('invalid_token', 'Unknown client.', 401);
    const who = await this.stillAllowed(app, String(p.sub));
    if (!who) throw new OAuthError('invalid_token', 'Access was removed.', 401);
    return { sub: p.sub, ...this.claims(String(p.scope ?? ''), who, app.tenantId) };
  }

  /** RFC 7009: always "ok". Revoking a refresh token ends its whole family. */
  async revoke(
    authorization: string | undefined,
    body: Record<string, string | undefined>,
    ip: string | null,
  ) {
    const app = await this.authenticateClient(authorization, body);
    const token = body.token ?? '';
    if (!token || token.length > 200) return;
    const t = this.db.for(app.tenantId);
    const row = await t.oidc_refresh_tokens.findOne({ _id: sha256(token) });
    if (!row || row.appId !== app._id) return;
    await t.oidc_refresh_tokens.updateMany(
      { familyId: row.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    await this.apps.log(app.tenantId, {
      app,
      userId: row.userId,
      kind: 'signed_out',
      ip,
      detail: 'By the app',
    });
  }

  /**
   * RP-initiated logout. With an id_token_hint, that person's sessions with that app end.
   * Goes back to the app only to a registered post-logout address.
   */
  async logout(q: Record<string, string | undefined>, ip: string | null): Promise<string> {
    const web = this.apps.webBase();
    let app = await this.client(q.client_id);
    if (q.id_token_hint) {
      try {
        const p = await this.verify(q.id_token_hint, null, { expired: true });
        const hinted = await this.client(String(p.aud ?? ''));
        if (hinted && (!app || app._id === hinted._id)) {
          app = hinted;
          await this.db
            .for(app.tenantId)
            .oidc_refresh_tokens.updateMany(
              { appId: app._id, userId: String(p.sub), revokedAt: null },
              { $set: { revokedAt: new Date() } },
            );
          await this.apps.log(app.tenantId, {
            app,
            userId: String(p.sub),
            kind: 'signed_out',
            ip,
            detail: 'From the app',
          });
        }
      } catch {
        /* a bad hint just means nothing is revoked */
      }
    }
    const back = q.post_logout_redirect_uri;
    if (back && app?.oidc?.postLogoutRedirectUris.includes(back)) {
      const u = new URL(back);
      if (q.state) u.searchParams.set('state', q.state);
      return u.toString();
    }
    return `${web}/app?s=apps`;
  }
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
