import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  NAV_SECTIONS,
  type ApiError,
  type ConfigCompare,
  type ConfigDraft,
  type ConfigPreview,
  type ConfigView,
  type MyEntitlements,
  type PlatformAuditPage,
  type Session,
  type StudioPlan,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { EntitlementsService } from '../src/entitlements/entitlements.service.js';
import { api, grantPlatformRole, registerTenant, startHarness, type Harness } from './harness.js';

/** Drafts, preview, saved versions and rollback (docs/configuration.md). */
type Err = { error?: ApiError };
let h: Harness;
let owner: Session;
let billing: Session;
let support: Session;
let acme: Session;
let pro: string;

const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T & Err>(h, method, `/v1/${path}`, { token: s.accessToken, body });
const cfg = <T>(method: string, path = '', body?: unknown, s = owner) =>
  as<T>(s, method, `platform/config${path}`, body);
const view = async (s = owner) => (await cfg<ConfigView>('GET', '', undefined, s)).body;
const draftFeature = (keys: string[], x: object) =>
  cfg<ConfigDraft>('POST', '/draft', {
    kind: 'features',
    body: { keys, target: { kind: 'everyone' }, ...x },
  });
const planBody = (rules: object, x: object = {}) => ({
  audience: 'workspace',
  isDefault: true,
  highlight: null,
  color: null,
  rules,
  ...x,
});
const off = { access: 'off', limits: [], allow: null };
const draftPlan = (rules: object, x: object = {}) =>
  cfg<ConfigDraft>('POST', '/draft', { kind: 'plan', planId: pro, body: planBody(rules, x) });
const plan = async () =>
  (await as<StudioPlan[]>(owner, 'GET', 'platform/plans')).body.find((p) => p.planId === pro)!;
const access = async (key: string) =>
  (await as<MyEntitlements>(acme, 'GET', 'me/entitlements')).body.features[key]?.access ?? 'on';
const actions = async () =>
  (await as<PlatformAuditPage>(owner, 'GET', 'platform/audit')).body.items.map((i) => i.action);

beforeAll(async () => {
  h = await startHarness();
  acme = (await registerTenant(h, 'Acme Research')).session;
  owner = (await registerTenant(h, 'HQ')).session;
  billing = (await registerTenant(h, 'Money')).session;
  support = (await registerTenant(h, 'Help')).session;
  await grantPlatformRole(h, owner, 'owner');
  await grantPlatformRole(h, billing, 'billing');
  await grantPlatformRole(h, support, 'support');
}, 60_000);

beforeEach(async () => {
  const db = h.app.get(TenantDb);
  for (const c of [
    'platform_settings',
    'platform_config_drafts',
    'platform_config_versions',
    'section_layout',
    'feature_catalogue',
    'billing_plans',
  ])
    await db.raw.collection(c).deleteMany({});
  await h.app.get(EntitlementsService).bump('plan');
  pro = (
    await as<StudioPlan>(owner, 'POST', 'platform/billing/plans', {
      name: 'Pro',
      currency: 'usd',
      monthlyPerSeat: 500,
      yearlyPerSeat: null,
      limits: { seats: null, storageGb: null, recordingHours: null },
    })
  ).body.planId;
  await as(owner, 'PUT', `platform/plans/${pro}/entitlements`, planBody({}));
});

afterAll(async () => {
  await h?.close();
});

describe('draft and publish', () => {
  it('changes nothing until it is published, then everything, with a version to go back to', async () => {
    await draftFeature(['calls.voice'], { hidden: true });
    const r = await draftPlan({ 'calls.video': off });
    expect(r.status).toBe(200);
    await cfg('POST', '/draft', {
      kind: 'menus',
      body: { sections: [{ id: 'contacts', label: 'Clients', order: 1, hidden: false }] },
    });
    expect(await access('calls.video')).toBe('on');
    const d = (await view()).draft!;
    expect(d.items.map((i) => i.part).sort()).toEqual(['features', 'menus', 'plans']);
    expect(d.items.find((i) => i.part === 'plans')!.fields).toEqual(
      [{ field: 'HD video calls', before: 'Not set', after: 'Off' }].map((f) => ({
        ...f,
        field: expect.any(String),
      })),
    );

    const done = await cfg<ConfigView>('POST', '/draft/publish', { stamp: d.stamp, note: 'July' });
    expect(done.status).toBe(200);
    expect(done.body.draft!.items).toEqual([]);
    expect(done.body.versions).toHaveLength(1);
    expect(done.body.versions[0]).toMatchObject({ reason: 'publish' });
    expect(await access('calls.video')).toBe('off');
    const me = (await as<MyEntitlements>(acme, 'GET', 'me/entitlements')).body;
    expect(me.sections.contacts).toMatchObject({ label: 'Clients', order: 1 });

    // Going back: seen first, then done.
    const id = done.body.versions[0]!.id;
    const c = (await cfg<ConfigCompare>('GET', `/versions/${id}`)).body;
    expect(c.parts.filter((p) => p.changes.length).map((p) => p.part)).toEqual([
      'plans',
      'features',
      'menus',
    ]);
    expect(c.parts[0]!.changes[0]!.fields[0]).toMatchObject({ before: 'Off', opens: true });
    const back = await cfg<ConfigView>('POST', `/versions/${id}/restore`, {
      stamp: c.stamp,
      parts: ['plans', 'menus'],
    });
    expect(back.status).toBe(200);
    expect(back.body.versions[0]).toMatchObject({ reason: 'restore' });
    expect(await access('calls.video')).toBe('on');
    // Only the chosen parts.
    const left = (await cfg<ConfigCompare>('GET', `/versions/${id}`)).body;
    expect(left.parts.filter((p) => p.changes.length).map((p) => p.part)).toEqual(['features']);
    const log = await actions();
    for (const a of ['drafted', 'published', 'restored'])
      expect(log).toContain(`platform.system_config_${a}`);
    expect(log).toContain('platform.plan_entitlements_changed');
  });

  it('adds up changes to the same plan and drops what is back to normal', async () => {
    await draftPlan({ 'calls.video': off });
    await cfg('POST', '/draft', {
      kind: 'features',
      body: { keys: ['calls.voice'], target: { kind: 'plans', ids: [pro] }, access: 'locked' },
    });
    expect((await view()).draft!.items).toHaveLength(1);
    expect((await view()).draft!.items[0]!.fields).toHaveLength(2);
    expect((await draftPlan({})).body.items).toEqual([]);
  });

  it('never overwrites what another admin changed without asking', async () => {
    const seen = (await draftPlan({ 'calls.video': off })).body;
    await as(owner, 'PUT', `platform/plans/${pro}/entitlements`, planBody({ 'calls.voice': off }));
    const stale = await cfg('POST', '/draft/publish', { stamp: seen.stamp });
    expect(stale.status).toBe(409);
    const d = (await view()).draft!;
    expect(d.items[0]).toMatchObject({ conflict: true });
    expect((await cfg('POST', '/draft/publish', { stamp: d.stamp })).status).toBe(409);
    expect(Object.keys((await plan()).rules)).toEqual(['calls.voice']);

    const kept = (await cfg<ConfigDraft>('POST', `/draft/plans:${pro}/keep`)).body;
    expect(kept.items[0]).toMatchObject({ conflict: false });
    expect((await cfg('POST', '/draft/publish', { stamp: kept.stamp })).status).toBe(200);
    expect(Object.keys((await plan()).rules)).toEqual(['calls.video']);
  });

  it('checks a change when it is drafted', async () => {
    expect((await draftPlan({ 'no.such': off })).status).toBe(400);
    expect((await draftFeature(['no.such'], { hidden: true })).status).toBe(400);
    expect(
      (
        await cfg('POST', '/draft', {
          kind: 'features',
          body: {
            keys: ['calls.voice'],
            target: { kind: 'clients', ids: [acme.tenant.tenantId] },
            access: 'off',
          },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await cfg('POST', '/draft', {
          kind: 'menus',
          body: { sections: [{ id: 'messages', hidden: true }] },
        })
      ).status,
    ).toBe(400);
    expect((await view()).draft!.items).toEqual([]);
  });
});

describe('preview', () => {
  it('shows one workspace’s menu and features before and after, by role', async () => {
    const need = NAV_SECTIONS.find((s) => s.id === 'calls')!.features;
    await draftPlan(Object.fromEntries(need.map((k) => [k, off])));
    const p = (await cfg<ConfigPreview>('GET', `/preview?tenantId=${acme.tenant.tenantId}`)).body;
    expect(p).toMatchObject({ name: 'Acme Research', plan: { before: 'Pro', after: 'Pro' } });
    expect(p.menu.before.map((s) => s.id)).toContain('calls');
    expect(p.menu.after.map((s) => s.id)).not.toContain('calls');
    expect(p.features.find((f) => f.key === need[0])).toMatchObject({ effect: 'lost' });

    // The workspace already keeps calls from its members: nothing changes for them.
    await h.app
      .get(TenantDb)
      .for(acme.tenant.tenantId)
      .entitlement_overrides.insertOne({
        _id: 'o1',
        subject: 'role',
        subjectId: 'member',
        by: 'workspace',
        rules: Object.fromEntries(need.map((k) => [k, off])),
        note: '',
        updatedAt: new Date(),
        updatedBy: null,
      } as never);
    const m = (
      await cfg<ConfigPreview>('GET', `/preview?tenantId=${acme.tenant.tenantId}&role=member`)
    ).body;
    expect(m.features.filter((f) => need.includes(f.key))).toEqual([]);
    expect((await cfg('GET', '/preview')).status).toBe(400);
    expect(await access(need[0]!)).toBe('on');
  });
});

describe('versions', () => {
  const save = async () =>
    (await cfg<ConfigView>('POST', '/versions', { name: 'Before July' })).body.versions[0]!.id;

  it('brings back rules and defaults, but not permissions, safety or deleting posts', async () => {
    await as(owner, 'PUT', 'platform/signup-policy', { workspaceSignup: true });
    const id = await save();
    await as(owner, 'PUT', 'platform/signup-policy', { workspaceSignup: false });
    const policy = (await as<{ policy: never }>(owner, 'GET', 'platform/permissions')).body.policy;
    expect(policy).toBeTruthy();
    const c = (await cfg<ConfigCompare>('GET', `/versions/${id}`)).body;
    expect(c.parts.find((p) => p.part === 'signup')!.changes[0]!.fields).toEqual([
      { field: 'Anyone can create a workspace', before: 'No', after: 'Yes', opens: true },
    ]);
    for (const part of ['permissions', 'safety'])
      expect(
        (await cfg('POST', `/versions/${id}/restore`, { stamp: c.stamp, parts: [part] })).status,
      ).toBe(400);
    const saved = await h.app
      .get(TenantDb)
      .raw.collection<{ _id: string; state: Record<string, object> }>('platform_config_versions')
      .findOne({ _id: id });
    expect(Object.keys(saved!.state.content!)).not.toContain('retention');
    expect(JSON.stringify(saved)).not.toMatch(/secret|password|apiKey|token"/i);
  });

  it('needs each part’s own permission, on the server', async () => {
    const id = await save();
    expect((await cfg('POST', '/versions', { name: 'x' }, billing)).status).toBe(403);
    expect((await cfg('GET', '', undefined, acme)).status).toBe(403);
    const mine = (await cfg<ConfigCompare>('GET', `/versions/${id}`, undefined, billing)).body;
    expect(mine.parts.filter((p) => p.allowed).map((p) => p.part)).toEqual([
      'plans',
      'features',
      'menus',
    ]);
    const r = await cfg(
      'POST',
      `/versions/${id}/restore`,
      { stamp: mine.stamp, parts: ['plans', 'signup'] },
      billing,
    );
    expect(r.status).toBe(403);
    expect((await view(support)).draft).toBeNull();
    for (const [m, p, b] of [
      ['POST', '/draft', { kind: 'plan', planId: pro, body: planBody({}) }],
      ['POST', '/draft/publish', { stamp: 'x' }],
      ['DELETE', '/draft', undefined],
      ['GET', `/preview?tenantId=${acme.tenant.tenantId}`, undefined],
      ['DELETE', `/versions/${id}`, undefined],
    ] as const)
      expect((await cfg(m, p, b, support)).status, `${m} ${p}`).toBe(403);
  });

  it('leaves deleted plans deleted and keeps a default plan', async () => {
    const db = h.app.get(TenantDb);
    const p = (await db.billingPlans.findOne({ _id: pro }))!;
    await db.billingPlans.insertOne({ ...p, _id: 'old', name: 'Old', isDefault: false });
    const id = await save();
    await db.billingPlans.deleteOne({ _id: 'old' });
    const c = (await cfg<ConfigCompare>('GET', `/versions/${id}`)).body;
    expect(c.parts[0]).toMatchObject({ part: 'plans', changes: [], missing: ['Old'] });
    expect((await cfg('DELETE', `/versions/${id}`)).status).toBe(200);
    expect((await cfg('GET', `/versions/${id}`)).status).toBe(404);
  });
});
