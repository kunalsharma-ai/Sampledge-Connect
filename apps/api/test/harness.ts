import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { MongoClient, ObjectId } from 'mongodb';
import { Redis } from 'ioredis';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io, type Socket } from 'socket.io-client';
import {
  DEFAULT_TENANT_POLICY,
  SecurityPolicySchema,
  TENANT_PERMISSIONS,
  TENANT_ROLES,
  socketTarget,
  uuidv7,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type InvitedMember,
  type Session,
} from '@sampledge/contracts';
import { createApp } from '../src/bootstrap.js';
import { SecurityGate } from '../src/security/security-gate.service.js';
import { SecuritySettings } from '../src/security/security-settings.service.js';
import { loadConfig } from '../src/config/config.js';

export interface Harness {
  app: INestApplication;
  url: string;
  dbName: string;
  mongoUrl: string;
  close(drop?: boolean): Promise<void>;
}

/** Boots the real API against real MongoDB + Redis (docker or CI services) on a throwaway database. */
export async function startHarness(
  overrides: Record<string, string> = {},
  opts: {
    port?: number;
    dbName?: string;
    /** The security gate as it ships. Other suites send made-up bytes and links to nowhere. */
    strictSecurity?: boolean;
  } = {},
): Promise<Harness> {
  const dbName = opts.dbName ?? `sc_test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const cfg = loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    MONGO_DB: dbName,
    RATE_LIMIT_DISABLED: 'true',
    LOG_LEVEL: 'error',
    // A throwaway folder store per run (docs/storage-quotas.md).
    FILES_DIR: join(tmpdir(), `sc-files-${dbName}`),
    ...overrides,
  });
  const app = await createApp(cfg);
  if (!opts.strictSecurity) {
    // Nothing on the internet is opened in tests: "unreachable" and made-up bytes are let through.
    app.get(SecurityGate).opener = () => Promise.reject(new Error('no network in tests'));
    const rules = { unreachable: 'allow', damaged: 'allow', unknown: 'allow' } as const;
    await app
      .get(SecuritySettings)
      .save('platform', SecurityPolicySchema.parse({ rules }), 'tests');
  }
  await app.listen(opts.port ?? 0, '127.0.0.1');
  const addr = app.getHttpServer().address() as { port: number };
  // The API answers under /api (issue #128); `url` is that base, so `url + '/v1/...'` works.
  const url = `http://127.0.0.1:${addr.port}/api`;
  return {
    app,
    url,
    dbName,
    mongoUrl: cfg.MONGO_URL,
    async close(drop = true) {
      await app.close();
      if (!drop) return;
      if (cfg.FILES_DIR) await rm(cfg.FILES_DIR, { recursive: true, force: true });
      const c = await MongoClient.connect(cfg.MONGO_URL);
      await c.db(dbName).dropDatabase();
      // The compliance key store (docs/compliance.md) lives in its own database.
      await c.db(`${dbName}_keys`).dropDatabase();
      await c.close();
    },
  };
}

/**
 * The AI assistant is the workspace owner's by default ('ai.use'). Tests that exercise it as
 * members grant it to every role, as a super admin can in Permissions. Call before any sign-in.
 */
export async function letEveryoneUseAi(h: Harness) {
  const c = await MongoClient.connect(h.mongoUrl);
  const policy = Object.fromEntries(
    TENANT_ROLES.map((r) => [r, [...DEFAULT_TENANT_POLICY[r], 'ai.use']]),
  );
  await c
    .db(h.dbName)
    .collection<{ _id: string }>('platform_settings')
    .updateOne(
      { _id: 'permissions' },
      {
        $set: {
          policy: { ...policy, _known: [...TENANT_PERMISSIONS] },
          updatedAt: new Date(),
          updatedBy: null,
        },
      },
      { upsert: true },
    );
  await c.close();
}

export async function api<T = unknown>(
  h: Harness,
  method: string,
  path: string,
  opts: { token?: string; body?: unknown } = {},
): Promise<{ status: number; body: T }> {
  const res = await fetch(h.url + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : undefined) as T };
}

export const device = (name = 'Test device') => ({
  deviceId: uuidv7(),
  name,
  platform: 'web' as const,
});

let slugCounter = 0;
export async function registerTenant(h: Harness, name = 'Acme Research') {
  const slug = `acme-${Date.now().toString(36)}-${slugCounter++}`;
  const password = 'correct horse battery staple';
  const res = await api<Session>(h, 'POST', '/v1/auth/register', {
    body: {
      organizationName: name,
      tenantSlug: slug,
      ownerName: 'Priya Owner',
      ownerEmail: `priya@${slug}.test`,
      password,
      device: device(),
    },
  });
  if (res.status !== 201)
    throw new Error(`register failed ${res.status} ${JSON.stringify(res.body)}`);
  return { session: res.body, slug, password };
}

/** Opens an invitation's link and chooses the password, as the activation page does. */
export async function activate(
  h: Harness,
  invite: { link: string | null },
  newPassword = 'temporary password 123',
) {
  const token = /token=([^&]+)/.exec(invite.link ?? '')?.[1];
  if (!token) throw new Error('the invitation was emailed, so there is no link to open');
  const r = await api<{ tenantSlug: string; email: string }>(
    h,
    'POST',
    '/v1/auth/invitation/accept',
    { body: { token, newPassword } },
  );
  if (r.status !== 200) throw new Error(`activation failed ${JSON.stringify(r.body)}`);
  return r.body;
}

export async function inviteAndLogin(
  h: Harness,
  owner: Session,
  slug: string,
  displayName: string,
  role: 'member' | 'admin' | 'guest' = 'member',
) {
  const email = `${displayName.toLowerCase().replace(/\s+/g, '.')}@${slug}.test`;
  const temporaryPassword = 'temporary password 123';
  const inv = await api<InvitedMember>(h, 'POST', '/v1/users', {
    token: owner.accessToken,
    body: { email, displayName, role },
  });
  if (inv.status !== 201)
    throw new Error(`invite failed ${inv.status} ${JSON.stringify(inv.body)}`);
  if (inv.body.invite.link) await activate(h, inv.body.invite, temporaryPassword);
  else await setPassword(h, email, temporaryPassword);
  const login = await api<Session>(h, 'POST', '/v1/auth/login', {
    body: { tenantSlug: slug, email, password: temporaryPassword, device: device() },
  });
  if (login.status !== 200) throw new Error(`login failed ${login.status}`);
  return login.body;
}

/** When a test sets up email, the link only goes to the mailbox: set the password directly. */
async function setPassword(h: Harness, email: string, password: string) {
  const argon2 = (await import('argon2')).default;
  const c = await MongoClient.connect(h.mongoUrl);
  await c
    .db(h.dbName)
    .collection('users')
    .updateOne(
      { email },
      { $set: { passwordHash: await argon2.hash(password), pendingInvite: false } },
    );
  await c.close();
}

export type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function connect(h: Harness, token: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const t = socketTarget(h.url);
    const s: ClientSocket = io(t.url, {
      path: t.path,
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    s.once('connect', () => resolve(s));
    s.once('connect_error', (e) => reject(e));
  });
}

export function nextEvent<E extends keyof ServerToClientEvents>(
  s: ClientSocket,
  event: E,
  predicate: (...args: Parameters<ServerToClientEvents[E]>) => boolean = () => true,
  timeoutMs = 4000,
): Promise<Parameters<ServerToClientEvents[E]>[0]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    const handler = (...args: Parameters<ServerToClientEvents[E]>) => {
      if (!predicate(...args)) return;
      clearTimeout(timer);
      s.off(event, handler as never);
      resolve(args[0]);
    };
    s.on(event, handler as never);
  });
}

/** Makes a signed-in person a platform admin, as the console's "Add platform admin" would. */
/**
 * Makes `s` a platform admin. Platform roles belong to SampConnect Console accounts only, so
 * this creates a console account with the same email and role, signs it in at the console and
 * swaps `s` over to that session (tests keep using the same variable).
 */
export async function grantPlatformRole<
  S extends {
    tenant: { tenantId: string };
    user: { userId: string; email: string; displayName?: string };
    accessToken?: string;
  },
>(h: Harness, s: S, role: 'owner' | 'admin' | 'billing' | 'support' | 'moderator' = 'owner') {
  const { TenantDb } = await import('../src/database/tenant-db.js');
  const { PlatformAdmins } = await import('../src/platform/platform-admins.js');
  const { upsertConsoleAccount } = await import('../src/platform/console-tenant.js');
  const argon2 = (await import('argon2')).default;
  const password = 'console password for tests';
  const r = await upsertConsoleAccount(h.app.get(TenantDb).raw, {
    name: s.user.displayName ?? 'Console admin',
    email: s.user.email,
    role,
    passwordHash: await argon2.hash(password),
    mustChangePassword: false,
    addedBy: null,
  });
  h.app.get(PlatformAdmins).forget();
  const res = await fetch(`${h.url}/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      console: true,
      email: s.user.email,
      password,
      device: { deviceId: crypto.randomUUID(), name: 'Console', platform: 'web' },
    }),
  });
  const session = (await res.json()) as S;
  if (!res.ok) throw new Error(`console login failed: ${JSON.stringify(session)}`);
  Object.assign(s, session);
  await enableTwoStepFor(h, r.tenantId, r.userId);
  return session;
}

/**
 * Console accounts must have two-step verification on to use their role. Tests mark it on
 * directly (after signing in, so the sign-in itself isn't challenged).
 */
export async function enableTwoStepFor(h: Harness, tenantId: string, userId: string) {
  const { TenantDb } = await import('../src/database/tenant-db.js');
  const { PlatformAdmins } = await import('../src/platform/platform-admins.js');
  await h.app
    .get(TenantDb)
    .for(tenantId)
    .users.updateOne(
      { _id: userId },
      {
        $set: {
          mfa: {
            totpSecret: 'test',
            pendingSecret: null,
            enabledAt: new Date(),
            recoveryCodeHashes: [],
            lastStep: 0,
          },
        },
      },
    );
  h.app.get(PlatformAdmins).forget(tenantId, userId);
}

/**
 * Turns SampConnect Business on for a workspace (docs/business.md), as the console's Business
 * card does, and gives `userIds` a seat with every built module. Tests of the customer
 * conversation engine (Business Inbox) call this first.
 */
export async function enableBusiness(h: Harness, tenantId: string, userIds: string[] = []) {
  const { TenantDb } = await import('../src/database/tenant-db.js');
  const { EntitlementsService } = await import('../src/entitlements/entitlements.service.js');
  const { BUSINESS_HUB_FEATURE, BUSINESS_MODULES, BUILT_BUSINESS_MODULES } =
    await import('@sampledge/contracts');
  const t = h.app.get(TenantDb).for(tenantId);
  const on = { access: 'on', limits: [], allow: null };
  const rules: Record<string, unknown> = { [BUSINESS_HUB_FEATURE]: on };
  for (const m of BUSINESS_MODULES) if (m.built) rules[m.feature] = on;
  await t.entitlement_overrides.updateOne(
    { subject: 'workspace', subjectId: null, by: 'platform' },
    {
      $set: {
        rules: rules as never,
        note: 'tests',
        updatedAt: new Date(),
        updatedBy: null,
        updatedByName: 'SampConnect',
      },
    },
    { upsert: true },
  );
  for (const userId of userIds)
    await t.business_access.updateOne(
      { userId },
      {
        $set: { modules: [...BUILT_BUSINESS_MODULES], updatedAt: new Date() },
        $setOnInsert: { grantedBy: userId, grantedAt: new Date() },
      },
      { upsert: true },
    );
  await h.app.get(EntitlementsService).bump('override', tenantId);
}

/**
 * SampForce is off by default (docs/integration-hub.md → Off by default). Tests that use it
 * turn it on as SampConnect's console would and, unless `people` says otherwise, give it to
 * everyone in the workspace, as its owner could in Integrations → SampForce → People.
 */
export async function grantSampforce(
  h: Harness,
  tenantId: string,
  people: 'everyone' | 'nobody' = 'everyone',
) {
  const c = await MongoClient.connect(h.mongoUrl);
  const db = c.db(h.dbName);
  await db
    .collection<{ _id: string }>('tenants')
    .updateOne(
      { _id: tenantId },
      { $set: { 'limits.grantedIntegrations': ['sampforce.calendar'] } },
    );
  if (people === 'everyone')
    await db.collection('integration_access').updateOne(
      { tenantId, integrationId: 'sampforce.calendar' },
      {
        $set: {
          enabled: true,
          mode: 'everyone',
          userIds: [],
          groupIds: [],
          disabledFeatures: [],
          updatedBy: 'test',
          updatedAt: new Date(),
        },
        $setOnInsert: { _id: new ObjectId().toHexString() },
      },
      { upsert: true },
    );
  await c.close();
  // Drop the 30-second caches so the very next request sees it.
  const r = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  await r.del(`ws-limits:${tenantId}`, `int-access:${tenantId}:sampforce.calendar`);
  r.disconnect();
}
