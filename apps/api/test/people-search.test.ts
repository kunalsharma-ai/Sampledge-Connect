import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SAM_TERMS_VERSION,
  type ConnectPeoplePage,
  type PanelLaunchTicket,
  type PeopleOption,
  type PeopleSetup,
  type ProvisionResult,
  type SavedSearch,
  type Session,
} from '@sampledge/contracts';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

/** Search, tabs and filters of the Network (docs/discovery.md → Search). */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const AGREED = { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' };
let h: Harness;
let key = '';
const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const as = <T = { error?: { message: string; details?: { reason?: string } } }>(
  s: Session,
  method: string,
  path: string,
  body?: unknown,
) => api<T>(h, method, path, { token: s.accessToken, body });

async function member(id: string, over: object = {}) {
  const r = await admin<ProvisionResult>('POST', 'people', {
    people: [
      {
        personId: `demo-${id}`,
        displayName: `Demo ${id}`,
        audience: 'adult',
        accounts: [{ panel: 't2o', externalUserId: `demo-t2o-${id}` }],
        noticeAt: new Date(Date.now() - 20 * 86_400_000).toISOString(),
        place: { country: 'IN', city: 'Pune' },
        ...over,
      },
    ],
  });
  expect(r.body.outcomes[0]!.result, JSON.stringify(r.body)).toBe('created');
}
async function enter(id: string): Promise<Session> {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: { externalUserId: `demo-t2o-${id}`, terms: AGREED },
  });
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device('Browser') },
  });
  return s.body;
}

const people = async (s: Session, query: string) => {
  const r = await as<ConnectPeoplePage>(s, 'GET', `/v1/connect/people?${query}`);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.items.map((p) => p.person.displayName.replace('Demo ', '')).sort();
};
const attributes = (s: Session, primary: string, more: object = {}) =>
  as(s, 'PUT', '/v1/me/profile/attributes', { primary, secondary: [], ...more }).then((r) =>
    expect(r.status, JSON.stringify(r.body)).toBe(200),
  );
const badge = (s: Session, over: object) =>
  as(s, 'PUT', '/v1/me/profile/badge', {
    kind: 'hiring',
    style: 'pill',
    color: 'violet',
    audience: 'everyone',
    on: true,
    days: 30,
    ...over,
  }).then((r) => expect(r.status, JSON.stringify(r.body)).toBe(200));

let asha: Session, bela: Session, chen: Session, dina: Session, emil: Session;
beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  await admin('PATCH', 'settings', { enabled: true });
  await admin('PUT', 'panels/t2o', {
    name: 'T2O',
    origins: ['https://t2o.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  for (const id of ['asha', 'bela', 'dina', 'emil']) await member(id);
  await member('chen', { place: { country: 'US', city: 'Boston' } });
  await member('teen', { audience: 'teen' }).catch(() => undefined);
  [asha, bela, chen, dina, emil] = [
    await enter('asha'),
    await enter('bela'),
    await enter('chen'),
    await enter('dina'),
    await enter('emil'),
  ];
  await attributes(asha, 'sales-executive');
  await badge(asha, {});
  await attributes(bela, 'gamer');
  await badge(bela, { kind: 'open-to-work' });
  await attributes(chen, 'cardiologist');
  await badge(chen, { kind: 'custom', text: 'Hiring nurses' });
  await attributes(dina, 'family-caregiver', { sensitiveOk: true });
}, 90_000);
afterAll(() => h?.close());

describe('tabs of the Network', () => {
  it('come from what people put on their own profile', async () => {
    expect(await people(emil, 'segment=professional')).toEqual(['asha']);
    expect(await people(emil, 'segment=healthcare')).toEqual(['chen']);
    expect(await people(emil, 'segment=caregiver')).toEqual(['dina']);
    expect(await people(emil, 'segment=patient')).toEqual([]);
    expect(await people(asha, 'segment=consumer')).toEqual(['bela', 'dina', 'emil']);
  });
  it('lets somebody leave the caregivers at any time', async () => {
    await attributes(dina, 'gamer');
    expect(await people(emil, 'segment=caregiver')).toEqual([]);
    expect(await people(emil, 'q=caregiver')).toEqual([]);
    await attributes(dina, 'family-caregiver', { sensitiveOk: true });
    expect(await people(emil, 'segment=caregiver')).toEqual(['dina']);
  });
  it('and what MADP leaves on', async () => {
    const all = (await as<PeopleSetup>(emil, 'GET', '/v1/connect/people/setup')).body;
    expect(all.segments).toEqual([
      'consumer',
      'professional',
      'healthcare',
      'caregiver',
      'patient',
    ]);
    expect(all.filters).not.toContain('company');
    const r = await admin('PATCH', 'profile-options', {
      segments: ['consumer', 'professional', 'healthcare'],
      peopleFilters: ['countries', 'status'],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const less = (await as<PeopleSetup>(emil, 'GET', '/v1/connect/people/setup')).body;
    expect(less.segments).toEqual(['consumer', 'professional', 'healthcare']);
    expect(less.filters).toEqual(['countries', 'status']);
    expect(less.attributes.some((a) => a.group === 'caregiver')).toBe(false);
    expect(await people(emil, 'segment=caregiver')).toEqual([]);
    await admin('PATCH', 'profile-options', {
      segments: all.segments,
      peopleFilters: [...all.filters, 'company'],
    });
  });
});

describe('one search field', () => {
  it('understands a status, a country and a role', async () => {
    expect(await people(emil, 'q=hiring')).toEqual(['asha', 'chen']);
    expect(await people(emil, 'q=people hiring in india')).toEqual(['asha']);
    expect(await people(emil, 'q=looking for a job')).toEqual(['bela']);
    expect(await people(emil, 'q=sales executives')).toEqual(['asha']);
    expect(await people(emil, 'q=united states')).toEqual(['chen']);
    expect(await people(emil, 'q=bela')).toEqual(['bela']);
    expect(await people(emil, 'q=nobody here')).toEqual([]);
  });
  it('puts a name before a word further away', async () => {
    const r = await as<ConnectPeoplePage>(
      emil,
      'GET',
      '/v1/connect/people?q=demo&sort=best&limit=2',
    );
    expect(r.body.items).toHaveLength(2);
    expect(r.body.total).toBe(4);
    const more = await as<ConnectPeoplePage>(
      emil,
      'GET',
      `/v1/connect/people?q=demo&sort=best&limit=2&cursor=${r.body.next}`,
    );
    expect(more.body.items).toHaveLength(2);
    expect(more.body.next).toBeNull();
  });
  it('is over with the badge', async () => {
    await badge(asha, { on: false });
    expect(await people(emil, 'q=hiring')).toEqual(['chen']);
    await badge(asha, { audience: 'connections' });
    expect(await people(emil, 'status=hiring')).toEqual(['chen']);
    await badge(asha, {});
  });
});

describe('filters', () => {
  it('take several values, and work together', async () => {
    expect(await people(emil, 'countries=IN,US')).toEqual(['asha', 'bela', 'chen', 'dina']);
    expect(await people(emil, 'countries=US&cities=boston')).toEqual(['chen']);
    expect(await people(emil, 'countries=IN&cities=boston')).toEqual([]);
    expect(await people(emil, 'status=hiring,open_to_work&countries=IN')).toEqual(['asha', 'bela']);
    expect(await people(emil, 'attributes=gamer,sales-executive')).toEqual(['asha', 'bela']);
    expect(await people(emil, 'verified=true')).toEqual([]);
    for (const bad of ['countries=India', 'status=rich', 'segment=teen', 'status=not_available'])
      expect((await as(emil, 'GET', `/v1/connect/people?${bad}`)).status).toBe(400);
  });
  it('are ignored when MADP took them away', async () => {
    await admin('PATCH', 'profile-options', { peopleFilters: ['countries'] });
    expect((await as(emil, 'GET', '/v1/connect/people?status=hiring')).status).toBe(403);
    expect(
      (await as(emil, 'GET', '/v1/connect/people/options?field=cities&countries=IN')).status,
    ).toBe(403);
    await admin('PATCH', 'profile-options', {
      peopleFilters: ['countries', 'cities', 'status', 'attributes', 'verified'],
    });
  });
  it('offer only values somebody shows', async () => {
    const list = async (s: Session, q: string) =>
      (await as<PeopleOption[]>(s, 'GET', `/v1/connect/people/options?${q}`)).body;
    expect(await list(emil, 'field=countries')).toEqual([
      { value: 'IN', label: 'India', count: 3 },
      { value: 'US', label: 'United States', count: 1 },
    ]);
    expect(await list(emil, 'field=cities')).toEqual([]);
    expect((await list(emil, 'field=cities&countries=IN')).map((o) => o.label)).toEqual(['Pune']);
  });
});

describe('the career from the panels', () => {
  const open = (value: string) => ({ value, verified: false, at: null, open: true });
  const push = (id: string, fields: object) =>
    admin('POST', 'basics', { people: [{ personId: `demo-${id}`, fields }] });
  const options = async (field: string) =>
    (await as<PeopleOption[]>(asha, 'GET', `/v1/connect/people/options?field=${field}`)).body;

  beforeAll(async () => {
    await admin('PATCH', 'profile-options', {
      peopleFilters: [
        'titles',
        'departments',
        'industries',
        'sectors',
        'professions',
        'specialities',
      ],
    });
    await push('emil', {
      occupation: open('Purchase Manager'),
      department: open('Procurement'),
      industry: open('Manufacturing'),
      sector: open('Automotive Sector'),
      company: open('Demo Motors'),
    });
    await push('dina', {
      occupation: { value: 'Shop Owner', verified: false, at: null },
      department: { value: 'Procurement', verified: false, at: null },
    });
    await push('chen', {
      occupation: open('Consultant'),
      profession: open('Medical Doctors'),
      specialisation: open('Cardiology'),
    });
  });

  it('is found by filter, search and tab', async () => {
    expect((await options('departments')).map((o) => [o.label, o.count])).toEqual([
      ['Procurement', 1],
    ]);
    expect(await people(asha, 'departments=procurement')).toEqual(['emil']);
    expect(await people(asha, 'titles=purchase manager&sectors=automotive sector')).toEqual([
      'emil',
    ]);
    expect(await people(asha, 'professions=medical doctors&specialities=cardiology')).toEqual([
      'chen',
    ]);
    expect(await people(asha, 'q=demo motors')).toEqual(['emil']);
    expect(await people(asha, 'segment=professional')).toContain('emil');
    expect(await people(asha, 'segment=healthcare')).toEqual(['chen']);
  });

  it('is found no longer once it is hidden', async () => {
    await as(emil, 'PATCH', '/v1/me/basics', { audiences: { department: 'nobody' } });
    expect(await people(asha, 'departments=procurement')).toEqual([]);
    expect(await options('departments')).toEqual([]);
  });
});

describe('saved searches', () => {
  it('are private, kept once and can be deleted', async () => {
    const save = (name: string) =>
      as<SavedSearch[]>(emil, 'POST', '/v1/network/saved-searches', {
        name,
        query: 'q=nurse&countries=IN%2CUS',
      });
    expect((await save('Nurses')).body).toHaveLength(1);
    const again = (await save('Nurses in two countries')).body;
    expect(again).toHaveLength(1);
    expect(again[0]!.name).toBe('Nurses in two countries');
    expect((await as<SavedSearch[]>(asha, 'GET', '/v1/network/saved-searches')).body).toEqual([]);
    await as(asha, 'DELETE', `/v1/network/saved-searches/${again[0]!.id}`);
    expect((await as<SavedSearch[]>(emil, 'GET', '/v1/network/saved-searches')).body).toHaveLength(
      1,
    );
    await as(emil, 'DELETE', `/v1/network/saved-searches/${again[0]!.id}`);
    expect((await as<SavedSearch[]>(emil, 'GET', '/v1/network/saved-searches')).body).toEqual([]);
    const bad = await as(emil, 'POST', '/v1/network/saved-searches', { name: 'x y', query: '<b>' });
    expect(bad.status).toBe(400);
  });
});

describe('follow in a panel', () => {
  it('works, and opens no chat', async () => {
    const id = asha.user.userId;
    expect((await as(emil, 'PUT', `/v1/network/follows/user/${id}`)).status).toBeLessThan(300);
    const dm = await as(asha, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [emil.user.userId],
    });
    expect(dm.status).toBe(403);
    expect((await as(emil, 'DELETE', `/v1/network/follows/user/${id}`)).status).toBeLessThan(300);
  });
});
