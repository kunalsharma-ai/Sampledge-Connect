import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PROJECT_KINDS,
  SAM_TERMS_VERSION,
  type BasicChange,
  type ConnectPeoplePage,
  type MyBasics,
  type MyProfileIdentity,
  type PanelBasicsAnswer,
  type PanelBasicsWanted,
  type PanelLaunchTicket,
  type ProfileOptions,
  type ProvisionResult,
  type RichProfile,
  type Session,
  type VerificationRequest,
} from '@sampledge/contracts';
import { NetworkTenant } from '../src/network/network-tenant.js';
import { PanelStore } from '../src/panel-network/panel-store.js';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

/**
 * Basic information from the panels, attributes and the status badge (docs/profiles.md): they come by
 * themselves, only the person sees them until they open a line, and nothing about health is guessed.
 */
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
const line = (b: MyBasics, id: string) => b.fields.find((f) => f.id === id)!;
const val = (value: string, verified = false, at: string | null = null) => ({
  value,
  verified,
  at,
});
const push = (id: string, fields: object) =>
  admin<PanelBasicsAnswer>('POST', 'basics', { people: [{ personId: `demo-${id}`, fields }] });
const connected = async (a: Session, b: Session) => {
  const r = await as<{ requestId?: string; id?: string }>(a, 'POST', '/v1/network/requests', {
    toUserId: b.user.userId,
    circle: 'friends',
    message: '',
    clientActionId: randomUUID(),
  });
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  const list = await as<{ incoming: { requestId?: string; id?: string }[] }>(
    b,
    'GET',
    '/v1/network/requests',
  );
  const first = list.body.incoming[0]!;
  const ok = await as(b, 'POST', `/v1/network/requests/${first.requestId ?? first.id}/respond`, {
    action: 'accept',
    accept: true,
    clientActionId: randomUUID(),
  });
  return ok;
};

const ASHA = {
  firstName: val('Asha'),
  lastName: val('Demo-Rao'),
  dateOfBirth: val('1991-04-12'),
  gender: val('Female'),
  email: val('asha@example.invalid', true, '2026-12-01T00:00:00.000Z'),
  mobile: val('+91 90000 00001', true, '2026-12-01T00:00:00.000Z'),
  country: val('IN'),
  state: val('Maharashtra'),
  city: val('Pune'),
  postalCode: val('411001'),
  occupation: val('Sales Executive'),
  hobbies: val('Gaming, Cooking'),
  // A line this version does not know is dropped.
  religion: val('something'),
};

let asha: Session;
let bela: Session;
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
  for (const id of ['asha', 'bela', 'away']) await member(id);
}, 60_000);
afterAll(() => h?.close());

describe('basic information from a panel', () => {
  it('is asked for only when somebody opened SampConnect and agreed', async () => {
    expect((await push('away', ASHA)).body.outcomes[0]!.result).toBe('not_joined');
    asha = await enter('asha');
    bela = await enter('bela');
    const wanted = await admin<PanelBasicsWanted>('GET', 'basics/wanted');
    expect(wanted.body.personIds.sort()).toEqual(['demo-asha', 'demo-bela']);
    const empty = (await as<MyBasics>(asha, 'GET', '/v1/me/basics')).body;
    expect(empty).toMatchObject({ fromPanel: true, syncedAt: null });
    expect(line(empty, 'city')).toMatchObject({ value: 'Pune' });
  });

  it('fills the profile without the member typing anything, for them alone', async () => {
    expect((await push('asha', ASHA)).body.outcomes[0]!.result).toBe('saved');
    expect((await push('asha', ASHA)).body.outcomes[0]!.result).toBe('unchanged');
    expect((await admin<PanelBasicsWanted>('GET', 'basics/wanted')).body.personIds).toEqual([
      'demo-bela',
    ]);
    const mine = (await as<MyBasics>(asha, 'GET', '/v1/me/basics')).body;
    expect(mine.syncedAt).toBeTruthy();
    expect(line(mine, 'dateOfBirth')).toMatchObject({
      value: '1991-04-12',
      source: 'panel',
      audience: 'nobody',
    });
    expect(line(mine, 'mobile')).toMatchObject({ value: '+919000000001', verified: true });
    expect(line(mine, 'occupation').value).toBe('Sales Executive');
    expect(mine.fields.map((f) => f.id)).not.toContain('religion');
    // Nobody else gets a line, neither on the profile nor in a list.
    const seen = await as<RichProfile>(bela, 'GET', `/v1/profiles/${asha.user.userId}`);
    expect(seen.body.basics).toEqual([]);
    const all = JSON.stringify([
      seen.body,
      (await as<ConnectPeoplePage>(bela, 'GET', '/v1/connect/people')).body,
    ]);
    for (const secret of ['411001', '9000000001', 'asha@example', '1991', 'Maharashtra', 'Female'])
      expect(all).not.toContain(secret);
  });

  it('keeps it encrypted', async () => {
    const net = await h.app.get(NetworkTenant).scoped();
    const row = JSON.stringify(await net.users.findOne({ _id: asha.user.userId }));
    expect(row).not.toContain('411001');
    expect(row).not.toContain('asha@example');
  });

  it('lets the member correct a line, and take the panel’s answer back', async () => {
    let mine = await as<MyBasics>(asha, 'PATCH', '/v1/me/basics', {
      values: { occupation: 'Sales Manager', address: '1 Demo Street' },
    });
    expect(line(mine.body, 'occupation')).toMatchObject({
      value: 'Sales Manager',
      source: 'you',
      verified: false,
      panelValue: 'Sales Executive',
    });
    // A new answer on the panel does not write over it.
    await push('asha', { ...ASHA, occupation: val('Sales Head') });
    mine = await as<MyBasics>(asha, 'GET', '/v1/me/basics');
    expect(line(mine.body, 'occupation')).toMatchObject({
      value: 'Sales Manager',
      panelValue: 'Sales Head',
    });
    mine = await as<MyBasics>(asha, 'PATCH', '/v1/me/basics', { usePanel: ['occupation'] });
    expect(line(mine.body, 'occupation')).toMatchObject({ value: 'Sales Head', source: 'panel' });
    const log = await as<{ changes: BasicChange[] }>(asha, 'GET', '/v1/me/basics/history');
    expect(log.body.changes[0]).toMatchObject({
      id: 'occupation',
      from: 'Sales Manager',
      to: 'Sales Head',
      by: 'you',
    });
    expect(log.body.changes.some((c) => c.by === 'panel' && c.to === 'Sales Head')).toBe(true);
    for (const bad of [{ dateOfBirth: '2999-01-01' }, { altEmail: 'nope' }, { country: 'India' }])
      expect((await as(asha, 'PATCH', '/v1/me/basics', { values: bad })).status).toBe(400);
  });

  it('does not replace a checked number by an older one that is not checked', async () => {
    await push('asha', {
      ...ASHA,
      mobile: val('+91 90000 00009', false, '2026-11-01T00:00:00.000Z'),
    });
    let mine = await as<MyBasics>(asha, 'GET', '/v1/me/basics');
    expect(line(mine.body, 'mobile')).toMatchObject({ value: '+919000000001', verified: true });
    await push('asha', {
      ...ASHA,
      mobile: val('+91 90000 00009', false, '2026-12-20T00:00:00.000Z'),
    });
    mine = await as<MyBasics>(asha, 'GET', '/v1/me/basics');
    expect(line(mine.body, 'mobile')).toMatchObject({ value: '+919000000009', verified: false });
  });

  it('shows a line only to whom it was opened, and never a contact line to everyone', async () => {
    const wide = await as(asha, 'PATCH', '/v1/me/basics', { audiences: { mobile: 'everyone' } });
    expect(wide.status).toBe(400);
    const mine = await as<MyBasics>(asha, 'PATCH', '/v1/me/basics', {
      audiences: { mobile: 'connections', gender: 'everyone', dateOfBirth: 'connections' },
    });
    expect(line(mine.body, 'gender').audience).toBe('everyone');
    const look = () =>
      as<RichProfile>(bela, 'GET', `/v1/profiles/${asha.user.userId}`).then((r) => r.body);
    expect((await look()).basics).toEqual([{ id: 'gender', value: 'Female' }]);
    expect((await look()).birthday).toBeNull();
    const r = await connected(bela, asha);
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    const now = await look();
    expect(now.isConnection).toBe(true);
    expect(now.basics).toContainEqual({ id: 'mobile', value: '+919000000009' });
    // The day, never the year.
    expect(now.birthday).toMatchObject({ day: 12, month: 4, year: null });
    await as(asha, 'PATCH', '/v1/me/basics', {
      audiences: { mobile: 'nobody', dateOfBirth: 'nobody' },
    });
    expect(JSON.stringify(await look())).not.toContain('9000000009');
    expect((await look()).birthday).toBeNull();
  });
});

describe('the career from the panel', () => {
  const open = (value: string) => ({ ...val(value), open: true });
  const CAREER = {
    occupation: open('Consultant Cardiologist'),
    company: open('Demo Heart Clinic'),
    companyWebsite: open('https://www.demo-heart.example/'),
    profession: open('Medical Doctors'),
    specialisation: open('Cardiology'),
    department: open('Cardiology Unit'),
    industry: open('Healthcare'),
    // a panel cannot open a way to reach somebody
    workEmail: open('dev@demo-heart.example'),
    gender: open('Male'),
  };
  let dev: Session;
  const mine = async () => (await as<MyBasics>(dev, 'GET', '/v1/me/basics')).body;
  const seen = async () =>
    (await as<RichProfile>(bela, 'GET', `/v1/profiles/${dev.user.userId}`)).body.basics ?? [];

  it('waits for the current terms before a line opens by itself', async () => {
    await member('dev');
    dev = await enter('dev');
    const old = await h.app
      .get(PanelStore)
      .people.updateOne({ _id: 'demo-dev' }, { $set: { 'terms.version': '2026-12-31' } });
    expect(old.matchedCount).toBe(1);
    await push('dev', CAREER);
    expect(line(await mine(), 'occupation')).toMatchObject({ audience: 'nobody' });
    expect(await seen()).toEqual([]);
    dev = await enter('dev');
    expect((await admin<PanelBasicsWanted>('GET', 'basics/wanted')).body.personIds).toContain(
      'demo-dev',
    );
    expect((await push('dev', CAREER)).body.outcomes[0]!.result).toBe('saved');
  });

  it('is filled in and open to everyone, the contact lines are not', async () => {
    const b = await mine();
    expect(line(b, 'company')).toMatchObject({ value: 'Demo Heart Clinic', audience: 'everyone' });
    expect(line(b, 'companyWebsite').value).toBe('www.demo-heart.example');
    expect(line(b, 'workEmail')).toMatchObject({
      value: 'dev@demo-heart.example',
      audience: 'nobody',
    });
    expect((await seen()).map((x) => x.id).sort()).toEqual([
      'company',
      'companyWebsite',
      'department',
      'industry',
      'occupation',
      'profession',
      'specialisation',
    ]);
    const wide = await as(dev, 'PATCH', '/v1/me/basics', { audiences: { workEmail: 'everyone' } });
    expect(wide.status).toBe(400);
  });

  it('stays hidden once the member hid it, also after a new answer', async () => {
    await as(dev, 'PATCH', '/v1/me/basics', { audiences: { company: 'nobody' } });
    await push('dev', { ...CAREER, company: open('Demo City Hospital') });
    expect(line(await mine(), 'company')).toMatchObject({
      value: 'Demo City Hospital',
      audience: 'nobody',
    });
    expect(JSON.stringify(await seen())).not.toContain('Demo City');
  });

  it('closes again when the panel no longer opens it', async () => {
    const { department: _, ...rest } = CAREER;
    await push('dev', { ...rest, department: val('Cardiology Unit') });
    expect(line(await mine(), 'department').audience).toBe('nobody');
  });

  it('takes only a web address as company website', async () => {
    for (const companyWebsite of ['javascript:alert(1)', 'not a site', 'https://a:b@demo.example'])
      expect([400, 422], companyWebsite).toContain(
        (await as(dev, 'PATCH', '/v1/me/basics', { values: { companyWebsite } })).status,
      );
  });
});

describe('attributes and headline', () => {
  it('proposes from work and hobbies, and makes the headline', async () => {
    const mine = (await as<MyProfileIdentity>(asha, 'GET', '/v1/me/profile/identity')).body;
    expect(mine.attributes.suggested).toEqual(expect.arrayContaining(['gamer', 'home-chef']));
    const r = await as<MyProfileIdentity>(asha, 'PUT', '/v1/me/profile/attributes', {
      primary: 'sales-executive',
      secondary: ['gamer'],
      autoHeadline: true,
    });
    expect(r.body.attributes).toMatchObject({ primary: 'sales-executive', secondary: ['gamer'] });
    const p = await as<RichProfile>(bela, 'GET', `/v1/profiles/${asha.user.userId}`);
    expect(p.body.headline).toBe('Sales Executive | Gamer | India');
    expect(p.body.attributes!.map((a) => a.label)).toEqual(['Sales Executive', 'Gamer']);
  });

  it('keeps a headline the person wrote', async () => {
    await as(asha, 'PATCH', '/v1/me/profile/full', { headline: 'I sell bicycles' });
    await as(asha, 'PUT', '/v1/me/profile/attributes', { primary: 'gamer', secondary: [] });
    const p = await as<RichProfile>(bela, 'GET', `/v1/profiles/${asha.user.userId}`);
    expect(p.body.headline).toBe('I sell bicycles');
    await as(asha, 'PATCH', '/v1/me/profile/full', { headline: null });
    const q = await as<RichProfile>(bela, 'GET', `/v1/profiles/${asha.user.userId}`);
    expect(q.body.headline).toBe('Gamer | India');
  });

  it('asks for a clear yes before a health attribute', async () => {
    const no = await as(asha, 'PUT', '/v1/me/profile/attributes', {
      primary: 'patient',
      secondary: [],
    });
    expect(no.status).toBe(400);
    expect(no.body.error?.details?.reason).toBe('sensitive_ok');
    const yes = await as(asha, 'PUT', '/v1/me/profile/attributes', {
      primary: 'family-caregiver',
      secondary: [],
      sensitiveOk: true,
    });
    expect(yes.status).toBe(200);
    await as(asha, 'PUT', '/v1/me/profile/attributes', { primary: 'gamer', secondary: [] });
    const again = await as(asha, 'PUT', '/v1/me/profile/attributes', {
      primary: 'patient',
      secondary: [],
    });
    expect(again.status).toBe(400);
  });

  it('calls a medical title self-declared until MADP checked it', async () => {
    await as(asha, 'PUT', '/v1/me/profile/attributes', { primary: 'cardiologist', secondary: [] });
    const look = () =>
      as<RichProfile>(bela, 'GET', `/v1/profiles/${asha.user.userId}`).then(
        (r) => r.body.attributes![0]!.credential,
      );
    expect(await look()).toBe('self_declared');
    const asked = await as(asha, 'POST', '/v1/me/profile/attributes/cardiologist/verify', {
      note: 'Demo registration 123',
    });
    expect(asked.status, JSON.stringify(asked.body)).toBe(200);
    const list = await admin<{ items: VerificationRequest[] }>('GET', 'verifications');
    expect(list.body.items[0]).toMatchObject({ label: 'Cardiologist', state: 'waiting' });
    const id = list.body.items[0]!.id;
    expect((await as(bela, 'POST', `/v1/panel-network/admin/verifications/${id}`, {})).status).toBe(
      401,
    );
    expect((await admin('POST', `verifications/${id}`, { verified: true })).status).toBe(200);
    expect(await look()).toBe('verified');
  });

  it('follows MADP’s list', async () => {
    const o = (await admin<ProfileOptions>('GET', 'profile-options')).body;
    const saved = await admin<ProfileOptions>('PATCH', 'profile-options', {
      attributes: [
        ...o.attributes.map((a) => (a.id === 'gamer' ? { ...a, active: false } : a)),
        {
          id: 'drone-pilot',
          label: 'Drone Pilot',
          group: 'professional',
          credential: false,
          active: true,
          words: [],
        },
      ],
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const set = (primary: string) =>
      as(bela, 'PUT', '/v1/me/profile/attributes', { primary, secondary: [] });
    expect((await set('gamer')).status).toBe(400);
    expect((await set('drone-pilot')).status).toBe(200);
  });
});

describe('status badge', () => {
  const badge = (over: object = {}) => ({
    kind: 'hiring',
    style: 'pill',
    color: 'violet',
    audience: 'everyone',
    on: true,
    days: 30,
    ...over,
  });
  const look = () =>
    as<RichProfile>(bela, 'GET', `/v1/profiles/${asha.user.userId}`).then((r) => r.body.badge);

  it('shows a badge from the list or own words, and can be hidden or taken away', async () => {
    expect((await as(asha, 'PUT', '/v1/me/profile/badge', badge())).status).toBe(200);
    expect(await look()).toMatchObject({ text: 'Hiring', meanings: ['hiring'] });
    const own = await as(
      asha,
      'PUT',
      '/v1/me/profile/badge',
      badge({ kind: 'custom', text: 'Hiring sales people' }),
    );
    expect(own.status).toBe(200);
    expect(await look()).toMatchObject({ text: 'Hiring sales people', meanings: [] });
    for (const text of ['Call +91 90000 00001', 'me@example.invalid', ''])
      expect(
        (await as(asha, 'PUT', '/v1/me/profile/badge', badge({ kind: 'custom', text }))).status,
      ).toBe(400);
    await as(asha, 'PUT', '/v1/me/profile/badge', badge({ on: false }));
    expect(await look()).toBeNull();
    await as(asha, 'DELETE', '/v1/me/profile/badge');
    expect(await look()).toBeNull();
  });

  it('is over when its time is over', async () => {
    await as(asha, 'PUT', '/v1/me/profile/badge', badge({ days: 7 }));
    expect(await look()).not.toBeNull();
    const net = await h.app.get(NetworkTenant).scoped();
    await net.users.updateOne(
      { _id: asha.user.userId },
      { $set: { 'profileIdentity.badge.expiresAt': new Date(Date.now() - 1000) } },
    );
    expect(await look()).toBeNull();
  });

  it('goes away for everybody when MADP switches badges off', async () => {
    await as(asha, 'PUT', '/v1/me/profile/badge', badge());
    await admin('PATCH', 'profile-options', { customBadges: false });
    const own = await as(
      asha,
      'PUT',
      '/v1/me/profile/badge',
      badge({ kind: 'custom', text: 'My words' }),
    );
    expect(own.status).toBe(403);
    await admin('PATCH', 'profile-options', { badgesOn: false });
    expect(await look()).toBeNull();
    await admin('PATCH', 'profile-options', { badgesOn: true, customBadges: true });
  });
});

describe('more sections in a panel', () => {
  it('takes projects, publications and featured items without links or files', async () => {
    const project = {
      id: 'p1',
      title: 'Shop survey',
      kind: 'project',
      status: 'ongoing',
      start: null,
      end: null,
      description: null,
      role: null,
      outcomes: null,
      skills: [],
      links: [],
      media: [],
      featured: false,
      experienceId: null,
    };
    const publication = {
      id: 'u1',
      title: 'Selling with a story',
      publisher: null,
      date: null,
      authors: null,
      description: null,
      url: null,
    };
    const kind = (PROJECT_KINDS as readonly string[])[0];
    const ok = await as<RichProfile>(asha, 'PATCH', '/v1/me/profile/full', {
      projects: [{ ...project, kind }],
      publications: [publication],
      featured: [
        {
          id: 'f1',
          title: 'Shop survey',
          url: null,
          description: null,
          ref: { type: 'project', id: 'p1' },
        },
      ],
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const url = 'https://demo.example.invalid';
    for (const body of [
      { projects: [{ ...project, kind, links: [{ url, label: null, type: 'link' }] }] },
      { publications: [{ ...publication, url }] },
      { featured: [{ id: 'f2', title: 'Site', url, description: null }] },
    ])
      expect((await as(asha, 'PATCH', '/v1/me/profile/full', body)).status).toBe(403);
  });
});

describe('without a panel', () => {
  it('is the same page, filled in by the person', async () => {
    const s = (await registerTenant(h, 'Basics Demo Co')).session;
    const mine = await as<MyBasics>(s, 'GET', '/v1/me/basics');
    expect(mine.body.fromPanel).toBe(false);
    expect(line(mine.body, 'email')).toMatchObject({ fixed: true });
    const now = await as<MyBasics>(s, 'PATCH', '/v1/me/basics', {
      values: { firstName: 'Demo', mobile: '+91 90000 00002', country: 'IN', city: 'Pune' },
      audiences: { firstName: 'connections' },
    });
    expect(line(now.body, 'mobile')).toMatchObject({ value: '+919000000002', source: 'you' });
    expect(line(now.body, 'firstName')).toMatchObject({ value: 'Demo', audience: 'connections' });
    // The place of the profile is the same line.
    const full = await as<RichProfile>(s, 'GET', '/v1/me/profile/full');
    expect(full.body.sections.place).toMatchObject({ country: 'IN', city: 'Pune' });
    const badge = await as<MyProfileIdentity>(s, 'PUT', '/v1/me/profile/badge', {
      kind: 'open-to-networking',
      style: 'ring',
      color: 'blue',
      audience: 'everyone',
      on: true,
      days: null,
    });
    expect(badge.body.badge).toMatchObject({ text: 'Open to Networking', expiresAt: null });
  });
});
