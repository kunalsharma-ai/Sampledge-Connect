import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  LaunchTicket,
  PartnerCredentials,
  PartnerOrgResult,
  PartnerSafetyNotice,
  PartnerSafetyNoticeSaved,
  PartnerSafetyNoticeView,
  PartnerSafetyStatus,
  Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { verifySignature } from '../src/integrations/signing.js';
import {
  api,
  device,
  grantPlatformRole,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Connected Samp apps lock and open the same person (docs/safety.md → Connected apps). */
let h: Harness;
let admin: Session;
let partnerId: string;
let key: string;
let org: PartnerOrgResult;
let app: Server;
let url: string;
let secret: string;
let answer = 200;
const got: { body: string; signature?: string; notice: PartnerSafetyNotice }[] = [];

const con = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: admin.accessToken, body });
const call = async <T>(k: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(h.url + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${k}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json().catch(() => null)) as T };
};
const act = (body: object) =>
  con('POST', `/v1/platform/safety/accounts/${org.tenantId}/${org.ownerUserId}/action`, body);
const status = () =>
  call<PartnerSafetyStatus>(key, 'GET', '/v1/partner/orgs/bidx-1/people/u_owner/safety');
const launch = () =>
  call<LaunchTicket>(org.moduleKey!.connectApiKey, 'POST', '/v1/integration/launch', {
    user: { externalUserId: 'u_owner' },
  });
async function until<T>(fn: () => T | undefined | Promise<T | undefined>): Promise<T> {
  for (let i = 0; i < 100; i++) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`nothing came: ${JSON.stringify(got.map((g) => g.notice))}`);
}
const told = (access: string) => until(() => got.find((g) => g.notice.person?.access === access));

beforeAll(async () => {
  app = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (answer === 200)
        got.push({
          body,
          signature: req.headers['sampledge-signature'] as string,
          notice: JSON.parse(body) as PartnerSafetyNotice,
        });
      res.writeHead(answer).end();
    });
  });
  await new Promise<void>((r) => app.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(app.address() as AddressInfo).port}/safety`;
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  admin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, admin);
  const made = await con<PartnerCredentials>('POST', '/v1/platform/partners', {
    product: 'sampbidx',
    origins: ['https://bidx.example.com'],
  });
  partnerId = made.body.partner.partnerId;
  key = made.body.partnerKey;
  org = (
    await call<PartnerOrgResult>(key, 'PUT', '/v1/partner/orgs/bidx-1', {
      name: 'Acme Research',
      owner: { externalUserId: 'u_owner', email: 'owner@acme.test', name: 'Asha Rao' },
    })
  ).body;
}, 60_000);
afterAll(async () => {
  await h?.close();
  app?.close();
});

describe('platform safety in connected apps', () => {
  it('saves the address once with a secret, and tests it', async () => {
    const path = `/v1/platform/partners/${partnerId}/safety-notice`;
    expect((await con('PUT', path, { url: 'http://bidx.example.com/x' })).status).toBe(400);
    expect((await call(key, 'PUT', path, { url })).status).toBe(401);
    const r = await con<PartnerSafetyNoticeSaved>('PUT', path, { url });
    expect(r.status).toBe(200);
    secret = r.body.secret!;
    expect(secret).toMatch(/^whsec_/);
    expect((await con<PartnerSafetyNoticeSaved>('PUT', path, { url })).body.secret).toBeNull();
    const t = await con<PartnerSafetyNoticeView>('POST', `${path}/test`);
    expect(t.body).toMatchObject({ url, lastOk: true, lastError: null, waiting: 0 });
    expect(got.shift()!.notice.event).toBe('test');
    const list = await con<unknown>('GET', '/v1/platform/partners');
    expect(JSON.stringify(list.body)).not.toContain(secret);
  });

  it('tells the app about a suspension, signed, without the reason or the text', async () => {
    expect((await status()).body.access).toBe('active');
    const r = await act({ action: 'suspend', hours: 48, note: 'secret console note' });
    expect(r.status).toBeLessThan(300);
    const g = await told('suspended');
    expect(verifySignature(secret, g.body, g.signature)).toBe('ok');
    expect(g.notice).toMatchObject({
      event: 'account.access_changed',
      externalOrgId: 'bidx-1',
      person: { externalUserId: 'u_owner', access: 'suspended' },
    });
    expect(Object.keys(g.notice.person!).sort()).toEqual([
      'access',
      'caseNo',
      'externalUserId',
      'until',
    ]);
    expect(g.body).not.toContain('secret console note');
    expect((await status()).body).toEqual(g.notice.person);
    const all = await call<{ locked: PartnerSafetyStatus[] }>(
      key,
      'GET',
      '/v1/partner/orgs/bidx-1/safety',
    );
    expect(all.body.locked).toEqual([g.notice.person]);
  });

  it('does not let the person in through the app while suspended', async () => {
    const t = await launch();
    if (t.status === 201) {
      const s = await api(h, 'POST', '/v1/auth/launch/exchange', {
        body: { code: t.body.code, device: device() },
      });
      expect(s.status).toBe(403);
    } else expect(t.status).toBe(403);
    // The app saying the person is active changes nothing here.
    await call(key, 'PUT', '/v1/partner/orgs/bidx-1/people', {
      people: [{ externalUserId: 'u_owner', email: 'owner@acme.test', name: 'Asha Rao' }],
    });
    expect((await status()).body.access).toBe('suspended');
  });

  it('keeps trying while the app is down, then says what is true now', async () => {
    answer = 503;
    got.length = 0;
    await act({ action: 'lift', note: 'Reviewed' });
    const outbox = h.app.get(TenantDb).raw.collection('partner_safety_outbox');
    const row = await until(async () => (await outbox.findOne({ attempts: 1 })) ?? undefined);
    expect(row).toMatchObject({ status: 'pending', lastError: 'The app answered 503' });
    answer = 200;
    await outbox.updateOne({ _id: row._id }, { $set: { nextAttemptAt: new Date() } });
    const g = await told('active');
    expect(g.notice.person).toMatchObject({ access: 'active', until: null });
    const t = await launch();
    expect(t.status).toBe(201);
    const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device() },
    });
    expect(s.status).toBe(200);
  });

  it('only shows an app its own organizations', async () => {
    const other = await con<PartnerCredentials>('POST', '/v1/platform/partners', {
      product: 'sampforce',
      origins: ['https://force.example.com'],
    });
    const r = await call(other.body.partnerKey, 'GET', '/v1/partner/orgs/bidx-1/safety');
    expect(r.status).toBe(404);
  });
});
