import { Inject, Injectable } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import { MongoServerError, type Db } from 'mongodb';
import {
  CLIENT_APP_KEY_PREFIX,
  CLIENT_APP_REF,
  ClientAppSignInSchema,
  CONSOLE_TENANT_SLUG,
  ConnectClientAppSchema,
  EmailClientAppSchema,
  OpenClientAppSchema,
  UpdateClientAppSchema,
  clientAppLine,
  clientAppOrigin,
  clientAppOrigins,
  partnerAppName,
  type ClientAppKey,
  type ClientAppTicket,
  type ClientAppView,
  type ClientAppWelcome,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { MONGO_DB } from '../database/database.module.js';
import type { TenantDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { hashKey } from '../integrations/signing.js';
import { clientAppMail } from '../mail/account-mail.js';
import { SAMPCONNECT_BRAND } from '../mail/layout.js';
import { MailerService } from '../mail/mailer.service.js';
import { partnerLinks } from '../partner/partner-links.js';
import { AppLayoutsService } from '../partner/app-layouts.service.js';
import { SampAppsService } from '../partner/samp-apps.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';

interface ClientAppDoc {
  _id: string;
  tenantId: string;
  kind: 'own' | 'samp';
  /** In the client's pages, so it is public: it opens nothing by itself. */
  publicId: string;
  name: string;
  origin: string | null;
  product?: string;
  on: boolean;
  lastSeenAt: Date | null;
  /** Absent until an automatic sign-in key is made. */
  keyHash?: string;
  keyPrefix?: string;
  createdAt: Date;
  createdBy: string;
}

/** How long a sign-in code works. */
const CODE_TTL_S = 60;
const MAX_PER_CLIENT = 10;
/** A client that works: not suspended, archived, terminated or locked down. */
const OPEN = {
  status: 'active',
  archive: null,
  termination: null,
  lockdown: null,
} as const;
const SEEN_EVERY_MS = 60_000;
type ConnectInput = z.output<typeof ConnectClientAppSchema>;

/**
 * Clients' own apps (docs/client-apps.md): one connection belongs to one client. Its address may show SampConnect in
 * its pages, its people sign in there, and nothing about it reaches another client.
 */
@Injectable()
export class ClientAppsService {
  constructor(
    @Inject(MONGO_DB) private readonly raw: Db,
    private readonly db: TenantDb,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly mailer: MailerService,
    private readonly realtime: RealtimePublisher,
    private readonly sampApps: SampAppsService,
    private readonly layouts: AppLayoutsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private get docs() {
    return this.raw.collection<ClientAppDoc>('client_apps');
  }
  private get web() {
    return (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  }

  // ─── Console ──────────────────────────────────────────────────────────────

  async list(ctx: TenantContext, tenantId: string): Promise<ClientAppView[]> {
    await this.operators.assert(ctx, 'orgs.view');
    await this.client(tenantId);
    return this.views(tenantId);
  }

  async connect(
    ctx: TenantContext,
    tenantId: string,
    body: unknown,
    ip: string | null,
  ): Promise<ClientAppView> {
    await this.operators.assert(ctx, 'orgs.manage');
    const req = parse(ConnectClientAppSchema, body);
    const tenant = await this.client(tenantId);
    return this.add(ctx, tenant, req, ip);
  }

  /** Also used by New client, which already checked who asks. */
  async add(
    ctx: TenantContext,
    tenant: Pick<TenantDoc, '_id' | 'name'>,
    req: ConnectInput,
    ip: string | null,
  ): Promise<ClientAppView> {
    const tenantId = tenant._id;
    if ((await this.docs.countDocuments({ tenantId })) >= MAX_PER_CLIENT)
      throw new AppError('CONFLICT', `One client can have ${MAX_PER_CLIENT} connected apps`);
    if (req.kind === 'samp') {
      if (!(await this.sampApps.exists(req.product))) throw notFound('App');
      if ((await partnerLinks(this.raw, tenantId)).some((l) => l.product === req.product))
        throw new AppError('CONFLICT', `${partnerAppName(req.product)} is already connected`);
    }
    const doc: ClientAppDoc = {
      _id: randomUUID(),
      tenantId,
      kind: req.kind,
      publicId: randomBytes(9).toString('base64url'),
      name: req.kind === 'own' ? req.name : partnerAppName(req.product),
      origin: req.kind === 'own' ? req.address : null,
      ...(req.kind === 'samp' ? { product: req.product } : {}),
      on: true,
      lastSeenAt: null,
      createdAt: new Date(),
      createdBy: ctx.userId,
    };
    try {
      await this.docs.insertOne(doc);
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError('CONFLICT', `${doc.name} is already connected`);
      throw e;
    }
    await this.record(ctx, 'platform.client_app_connected', doc, ip, {
      kind: doc.kind,
      address: doc.origin,
    });
    return this.one(tenantId, doc._id);
  }

  async update(
    ctx: TenantContext,
    tenantId: string,
    id: string,
    body: unknown,
    ip: string | null,
  ): Promise<ClientAppView> {
    await this.operators.assert(ctx, 'orgs.manage');
    const req = parse(UpdateClientAppSchema, body);
    const before = await this.own(tenantId, id);
    const moved = req.address !== undefined && req.address !== before.origin;
    const set: Partial<ClientAppDoc> = {
      ...(req.name !== undefined ? { name: req.name } : {}),
      ...(req.on !== undefined ? { on: req.on } : {}),
      // Another address has to show the chat once before it counts as connected.
      ...(moved ? { origin: req.address, lastSeenAt: null } : {}),
    };
    if (Object.keys(set).length) {
      await this.docs.updateOne({ _id: before._id, tenantId }, { $set: set });
      await this.record(ctx, 'platform.client_app_changed', { ...before, ...set }, ip, req);
    }
    return this.one(tenantId, id);
  }

  async remove(ctx: TenantContext, tenantId: string, id: string, ip: string | null) {
    await this.operators.assert(ctx, 'orgs.manage');
    const doc = await this.docs.findOneAndDelete({ _id: id, tenantId });
    if (!doc) throw notFound('App connection');
    await this.layouts.forget(doc._id);
    await this.record(ctx, 'platform.client_app_removed', doc, ip, {});
  }

  /** The key for automatic sign-in, shown once. Making a new one stops the old one. */
  async makeKey(
    ctx: TenantContext,
    tenantId: string,
    id: string,
    ip: string | null,
  ): Promise<ClientAppKey> {
    await this.operators.assert(ctx, 'orgs.manage');
    const doc = await this.own(tenantId, id);
    const key = `${CLIENT_APP_KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
    const keyPrefix = key.slice(0, CLIENT_APP_KEY_PREFIX.length + 6);
    await this.docs.updateOne(
      { _id: doc._id, tenantId },
      { $set: { keyHash: hashKey(key), keyPrefix } },
    );
    await this.record(ctx, 'platform.client_app_key_made', doc, ip, { prefix: keyPrefix });
    return { app: await this.one(tenantId, id), key };
  }

  async removeKey(
    ctx: TenantContext,
    tenantId: string,
    id: string,
    ip: string | null,
  ): Promise<ClientAppView> {
    await this.operators.assert(ctx, 'orgs.manage');
    const doc = await this.own(tenantId, id);
    await this.docs.updateOne(
      { _id: doc._id, tenantId },
      { $unset: { keyHash: '', keyPrefix: '' } },
    );
    await this.record(ctx, 'platform.client_app_key_removed', doc, ip, {});
    return this.one(tenantId, id);
  }

  /** Emails the line, with where it goes, to whoever looks after the client's app. */
  async email(ctx: TenantContext, tenantId: string, id: string, body: unknown, ip: string | null) {
    await this.operators.assert(ctx, 'orgs.manage');
    const { to } = parse(EmailClientAppSchema, body);
    const doc = await this.own(tenantId, id);
    const tenant = await this.client(tenantId);
    const sent = await this.mailer.deliver(
      null,
      clientAppMail({
        to: { name: '', email: to },
        brand: SAMPCONNECT_BRAND,
        client: tenant.name,
        app: doc.name,
        address: doc.origin!,
        line: clientAppLine(this.web, doc.publicId),
      }),
      { category: 'client_app' },
    );
    if (sent.status !== 'sent')
      throw new AppError(
        'CONFLICT',
        `The email wasn’t sent. ${sent.failureReason ?? 'Copy the line and send it yourself.'}`,
      );
    await this.record(ctx, 'platform.client_app_emailed', doc, ip, { to });
  }

  // ─── Inside the client's page ─────────────────────────────────────────────

  /** The frame opened in the client's page: what to greet people with. The first time marks it connected. */
  async open(publicId: string, body: unknown): Promise<ClientAppWelcome> {
    const { origin } = parse(OpenClientAppSchema, body);
    const { doc, tenant } = await this.live({ publicId });
    const from = clientAppOrigin(origin);
    if (!from || !clientAppOrigins(doc.origin!).includes(from))
      throw new AppError(
        'FORBIDDEN',
        'This page’s address is not the one saved for this app in the SampConnect Console.',
      );
    const now = Date.now();
    if (!doc.lastSeenAt || now - doc.lastSeenAt.getTime() > SEEN_EVERY_MS) {
      await this.docs.updateOne({ _id: doc._id }, { $set: { lastSeenAt: new Date(now) } });
      if (!doc.lastSeenAt) this.changed(doc.tenantId);
    }
    return {
      appName: doc.name,
      organizationName: tenant.name,
      organizationSlug: tenant.slug,
      full: (await this.layouts.resolve(CLIENT_APP_REF + doc._id, doc.tenantId)).open,
    };
  }

  /** The sign-in window: somebody signed in to SampConnect lets the frame in their app use their account. */
  async approve(ctx: TenantContext, publicId: string): Promise<ClientAppTicket> {
    // A session that only reaches part of SampConnect can't be turned into one that reaches more.
    if (ctx.context || ctx.viaApp || ctx.preview)
      throw new AppError('FORBIDDEN', 'Sign in to SampConnect itself first.');
    const { doc, tenant } = await this.live({ publicId });
    if (doc.tenantId !== ctx.tenantId)
      throw new AppError(
        'FORBIDDEN',
        `This chat is for ${tenant.name}. Sign in with your ${tenant.name} account.`,
        { reason: 'other_organization' },
      );
    return this.ticket(doc, ctx.userId);
  }

  /** Automatic sign-in: the client's server says who is signed in to its app. */
  async signIn(authorization: string | undefined, body: unknown): Promise<ClientAppTicket> {
    if (!authorization?.startsWith(`Bearer ${CLIENT_APP_KEY_PREFIX}`))
      throw new AppError('UNAUTHENTICATED', 'Missing app key');
    const { doc } = await this.live({ keyHash: hashKey(authorization.slice(7).trim()) }).catch(
      () => {
        throw new AppError('UNAUTHENTICATED', 'Invalid app key, or the app is switched off');
      },
    );
    const { email } = parse(ClientAppSignInSchema, body);
    const user = await this.db
      .for(doc.tenantId)
      .users.findOne({ email, status: 'active' }, { projection: { _id: 1 } });
    if (!user)
      throw notFound('An active SampConnect member with this email in the client’s workspace');
    return this.ticket(doc, user._id);
  }

  private async ticket(doc: ClientAppDoc, userId: string): Promise<ClientAppTicket> {
    const code = randomBytes(32).toString('base64url');
    // Swapped by POST /v1/auth/launch/exchange, like a launch from a Samp app.
    await this.redis.set(
      `launch:x:${code}`,
      JSON.stringify({
        tenantId: doc.tenantId,
        userId,
        module: `client-app:${doc._id}`,
        deviceName: `${doc.name} (inside the app)`,
        context: 'workplace',
      }),
      'EX',
      CODE_TTL_S,
    );
    return {
      code,
      userId,
      expiresAt: new Date(Date.now() + CODE_TTL_S * 1000).toISOString(),
    };
  }

  // ─── Used by partner links ────────────────────────────────────────────────

  /** Every address a switched-on app of an open client may show SampConnect in. */
  async origins(): Promise<string[]> {
    const rows = await this.docs
      .find({ kind: 'own', on: true }, { projection: { origin: 1, tenantId: 1 } })
      .toArray();
    if (!rows.length) return [];
    const open = new Set(
      (
        await this.db.tenants
          .find(
            { _id: { $in: [...new Set(rows.map((r) => r.tenantId))] }, ...OPEN },
            { projection: { _id: 1 } },
          )
          .toArray()
      ).map((t) => t._id),
    );
    return rows.filter((r) => open.has(r.tenantId)).flatMap((r) => clientAppOrigins(r.origin!));
  }

  async hasOwnApp(tenantId: string): Promise<boolean> {
    return !!(await this.docs.findOne({ tenantId, kind: 'own', on: true }));
  }

  /**
   * The client somebody connected this Samp app to in the Console, once the app itself adds a client with the same
   * Super Admin. Only an exact email counts; anything less is asked under Partner links → Same company?
   */
  async expected(product: string, ownerEmail: string): Promise<string | null> {
    const rows = await this.docs.find({ kind: 'samp', product }).toArray();
    const email = ownerEmail.trim().toLowerCase();
    const found: string[] = [];
    for (const r of rows) {
      const tenant = await this.db.tenants.findOne({ _id: r.tenantId, ...OPEN });
      if (!tenant) continue;
      const owner = await this.db.for(r.tenantId).memberships.findOne({ role: 'owner' });
      const user =
        owner &&
        (await this.db
          .for(r.tenantId)
          .users.findOne({ _id: owner.userId, status: 'active' }, { projection: { email: 1 } }));
      if (user?.email === email) found.push(r.tenantId);
    }
    // The same person can own several clients: then the Console is asked which one it is.
    return found.length === 1 ? found[0]! : null;
  }

  /** The app is linked now: the partner link itself says so from here on. */
  async arrived(product: string, tenantId: string) {
    const r = await this.docs.deleteOne({ kind: 'samp', product, tenantId });
    if (r.deletedCount) this.changed(tenantId);
  }

  // ─── helpers ──────────────────────────────────────────────────────────────

  private async views(tenantId: string): Promise<ClientAppView[]> {
    const [docs, links, keys] = await Promise.all([
      this.docs.find({ tenantId }, { sort: { createdAt: 1 } }).toArray(),
      partnerLinks(this.raw, tenantId),
      this.raw
        .collection<{ product?: string }>('partners')
        .find({ revokedAt: null }, { projection: { product: 1 } })
        .toArray(),
    ]);
    const ready = new Set(keys.map((k) => k.product ?? 'sampforce'));
    const linked = links.map((l): ClientAppView => ({
      id: l._id,
      kind: 'samp',
      name: partnerAppName(l.product),
      product: l.product,
      address: null,
      line: null,
      state: l.status === 'suspended' ? 'off' : 'connected',
      lastSeenAt: null,
      keyPrefix: null,
      appReady: ready.has(l.product),
    }));
    return [
      ...linked,
      ...docs
        .filter((d) => !links.some((l) => l.product === d.product))
        .map((d): ClientAppView => ({
          id: d._id,
          kind: d.kind,
          name: d.product ? partnerAppName(d.product) : d.name,
          product: d.product ?? null,
          address: d.origin,
          line: d.kind === 'own' ? clientAppLine(this.web, d.publicId) : null,
          state: !d.on ? 'off' : d.lastSeenAt ? 'connected' : 'waiting',
          lastSeenAt: d.lastSeenAt?.toISOString() ?? null,
          keyPrefix: d.keyPrefix ?? null,
          appReady: d.product ? ready.has(d.product) : true,
        })),
    ];
  }

  private async one(tenantId: string, id: string): Promise<ClientAppView> {
    const v = (await this.views(tenantId)).find((x) => x.id === id);
    if (!v) throw notFound('App connection');
    return v;
  }

  private async own(tenantId: string, id: string): Promise<ClientAppDoc> {
    const doc = await this.docs.findOne({ _id: id, tenantId, kind: 'own' });
    if (!doc) throw notFound('App connection');
    return doc;
  }

  /** A client organization: never the Console's own space or the Network. */
  private async client(tenantId: string): Promise<TenantDoc> {
    const t = await this.db.tenants.findOne({ _id: tenantId });
    if (!t || (t as { kind?: string }).kind === 'network' || t.slug === CONSOLE_TENANT_SLUG)
      throw notFound('Organization');
    return t;
  }

  /** A switched-on connection of an open client; everything else is simply not found. */
  private async live(by: { publicId: string } | { keyHash: string }) {
    const doc = await this.docs.findOne({ ...by, kind: 'own', on: true });
    const tenant = doc && (await this.db.tenants.findOne({ _id: doc.tenantId, ...OPEN }));
    if (!doc || !tenant) throw notFound('App connection');
    return { doc, tenant };
  }

  private changed(tenantId: string) {
    this.realtime.toPlatform('platform:changed', { area: 'orgs', tenantId });
  }

  private async record(
    ctx: TenantContext,
    action: `platform.client_app_${string}`,
    doc: Pick<ClientAppDoc, '_id' | 'tenantId' | 'name'>,
    ip: string | null,
    metadata: Record<string, unknown>,
  ) {
    const tenant = await this.db.tenants.findOne({ _id: doc.tenantId });
    await this.platformAudit.record({
      ctx,
      action: action as never,
      tenantId: doc.tenantId,
      // The client's own audit log says so too.
      orgAction: action.replace('platform.', 'tenant.'),
      target: { type: 'tenant', id: doc.tenantId, label: tenant?.name ?? doc.tenantId },
      metadata: { app: doc.name, ...metadata },
      ip,
    });
    this.changed(doc.tenantId);
  }
}
