import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type ContactsList,
  type ContactsMatchResult,
  type ContactsSearchResult,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Contacts (docs/contacts.md): lists, phone privacy, safe phone search, address-book match. */
let h: Harness;
let a: Session; // Asha: connected to Bilal (friends) and Chen (business)
let b: Session;
let c: Session;
let d: Session; // Dev follows Asha, not connected
let e: Session; // Esha: stranger, findable by number
let f: Session; // Farid: stranger, not findable by number
const act = () => ({ clientActionId: uuidv7() });

async function link(s: Session) {
  const r = await api<Session>(h, 'POST', '/v1/network/link', {
    token: s.accessToken,
    body: { device: device() },
  });
  if (r.status !== 200) throw new Error(`link ${r.status}`);
  return r.body;
}
async function connectPair(x: Session, y: Session, circle: 'business' | 'friends') {
  const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
    token: x.accessToken,
    body: { ...act(), toUserId: y.user.userId, circle, message: '' },
  });
  await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    token: y.accessToken,
    body: { ...act(), accept: true, circle },
  });
}
const setPhone = (s: Session, phone: string, findable = false) =>
  api(h, 'PATCH', '/v1/network/me', {
    token: s.accessToken,
    body: { phone, privacy: { findableByPhone: findable } },
  });
const privacy = (s: Session, phone: 'everyone' | 'connections' | 'nobody') =>
  api(h, 'PATCH', '/v1/me/profile/full', { token: s.accessToken, body: { privacy: { phone } } });
const list = async (s: Session) =>
  (await api<ContactsList>(h, 'GET', '/v1/contacts', { token: s.accessToken })).body;
const search = async (s: Session, q: string) =>
  (
    await api<ContactsSearchResult>(h, 'GET', `/v1/contacts/search?q=${encodeURIComponent(q)}`, {
      token: s.accessToken,
    })
  ).body;

beforeAll(async () => {
  h = await startHarness();
  a = await link((await registerTenant(h, 'Alpha Co')).session);
  b = await link((await registerTenant(h, 'Beta Co')).session);
  c = await link((await registerTenant(h, 'Gamma Co')).session);
  d = await link((await registerTenant(h, 'Delta Co')).session);
  e = await link((await registerTenant(h, 'Echo Co')).session);
  f = await link((await registerTenant(h, 'Foxtrot Co')).session);
  await connectPair(a, b, 'friends');
  await connectPair(a, c, 'business');
  await api(h, 'PUT', `/v1/network/follows/user/${a.user.userId}`, { token: d.accessToken });
  await setPhone(a, '+91 98765 43210');
  await setPhone(b, '+44 7700 900123');
  await setPhone(c, '+1 (415) 555-0100');
  await setPhone(d, '+91 99887 76655');
  await setPhone(e, '+61 412 345 678', true);
  await setPhone(f, '+33 6 12 34 56 78');
}, 90_000);
afterAll(async () => {
  await h?.close();
});

describe('contacts in SampConnect Network', () => {
  it('lists friends, connections and followers with the numbers their owners share', async () => {
    const l = await list(a);
    expect(l.network).toBe(true);
    expect(l.me).toMatchObject({ phone: '+919876543210', phoneAudience: 'connections' });
    const by = new Map(l.contacts.map((x) => [x.userId, x]));
    expect(by.get(b.user.userId)).toMatchObject({
      sources: ['friend'],
      phone: '+447700900123',
      canMessage: true,
    });
    expect(by.get(c.user.userId)).toMatchObject({ sources: ['connection'], phone: '+14155550100' });
    // A follower isn't a connection, so their number stays private, but you can message
    // people who follow you (issue #199).
    expect(by.get(d.user.userId)).toMatchObject({
      sources: ['follower'],
      phone: null,
      phoneHidden: true,
      canMessage: true,
    });
    expect(by.has(e.user.userId)).toBe(false);
  });

  it('follows the owner’s Phone number privacy', async () => {
    await privacy(d, 'everyone');
    expect((await list(a)).contacts.find((x) => x.userId === d.user.userId)?.phone).toBe(
      '+919988776655',
    );
    await privacy(b, 'nobody');
    const bb = (await list(a)).contacts.find((x) => x.userId === b.user.userId);
    expect(bb).toMatchObject({ phone: null, phoneHidden: true });
    // The number is also gone from the profile.
    const p = await api<{ phone: string | null }>(h, 'GET', `/v1/profiles/${b.user.userId}`, {
      token: a.accessToken,
    });
    expect(p.body.phone).toBeNull();
    await privacy(b, 'connections');
  });

  it('searches contacts by name and any digits of a visible number', async () => {
    expect((await search(a, '7700')).contacts.map((x) => x.userId)).toEqual([b.user.userId]);
    expect((await search(a, '+1 415')).contacts.map((x) => x.userId)).toEqual([c.user.userId]);
  });

  it('finds a stranger only by their exact full number, and only when they allow it', async () => {
    const found = await search(a, '+61 412 345 678');
    expect(found.phone).toBe('+61412345678');
    expect(found.discover.map((x) => x.userId)).toEqual([e.user.userId]);
    // Their number itself isn't shown unless their privacy allows it.
    expect(found.discover[0]).toMatchObject({ phone: null, canConnect: true });
    // Part of the number finds nobody.
    expect((await search(a, '412 345')).discover).toEqual([]);
    // Farid didn't turn on "Find me by my number".
    expect((await search(a, '+33 6 12 34 56 78')).discover).toEqual([]);
  });

  it('matches an address book without storing it', async () => {
    const r = await api<ContactsMatchResult>(h, 'POST', '/v1/contacts/match', {
      token: a.accessToken,
      body: {
        country: 'GB',
        phones: ['07700 900123', '+61412345678', '+33612345678', 'not a number', '+919876543210'],
      },
    });
    expect(r.status).toBe(201);
    expect(r.body.checked).toBe(3);
    const ids = r.body.matches.map((m) => m.contact.userId).sort();
    expect(ids).toEqual([b.user.userId, e.user.userId].sort());
    expect(r.body.matches.find((m) => m.contact.userId === b.user.userId)?.phone).toBe(
      '+447700900123',
    );
  });

  it('drops blocked people both ways', async () => {
    await api(h, 'PUT', `/v1/network/blocks/${a.user.userId}`, { token: c.accessToken });
    expect((await list(a)).contacts.some((x) => x.userId === c.user.userId)).toBe(false);
    expect((await search(a, '+14155550100')).discover).toEqual([]);
    await api(h, 'DELETE', `/v1/network/blocks/${a.user.userId}`, { token: c.accessToken });
  });

  it('stars favourites and tells every device', async () => {
    const sock = await connect(h, a.accessToken);
    const got = new Promise((resolve) => sock.on('contacts:changed', resolve));
    const r = await api(h, 'PUT', `/v1/contacts/favourites/${b.user.userId}`, {
      token: a.accessToken,
      body: { favourite: true },
    });
    expect(r.status).toBe(200);
    expect(await got).toEqual({ scope: 'favourites' });
    sock.disconnect();
    expect((await list(a)).contacts.find((x) => x.userId === b.user.userId)?.favourite).toBe(true);
    await api(h, 'PUT', `/v1/contacts/favourites/${b.user.userId}`, {
      token: a.accessToken,
      body: { favourite: false },
    });
    expect((await list(a)).contacts.find((x) => x.userId === b.user.userId)?.favourite).toBe(false);
  });

  it('removes people from my Contacts only, and restores them', async () => {
    const sock = await connect(h, a.accessToken);
    const got = new Promise((resolve) => sock.on('contacts:changed', resolve));
    const ids = [b.user.userId, d.user.userId];
    const r = await api<{ removed: number }>(h, 'POST', '/v1/contacts/remove', {
      token: a.accessToken,
      body: { userIds: ids },
    });
    expect(r.body).toEqual({ removed: 2 });
    expect(await got).toEqual({ scope: 'removed' });
    sock.disconnect();
    const mine = (await list(a)).contacts.map((x) => x.userId);
    expect(mine).not.toContain(b.user.userId);
    expect(mine).not.toContain(d.user.userId);
    // Nothing changes for them: Bilal still has Asha.
    expect((await list(b)).contacts.some((x) => x.userId === a.user.userId)).toBe(true);
    const removed = await api<{ people: { userId: string }[] }>(h, 'GET', '/v1/contacts/removed', {
      token: a.accessToken,
    });
    expect(removed.body.people.map((p) => p.userId).sort()).toEqual([...ids].sort());
    // Removing again counts nothing; bad ids are refused.
    expect(
      (
        await api(h, 'POST', '/v1/contacts/remove', {
          token: a.accessToken,
          body: { userIds: ids },
        })
      ).body,
    ).toEqual({ removed: 0 });
    expect(
      (
        await api(h, 'POST', '/v1/contacts/remove', {
          token: a.accessToken,
          body: { userIds: ['x'] },
        })
      ).status,
    ).toBe(400);
    const back = await api<{ restored: number }>(h, 'POST', '/v1/contacts/restore', {
      token: a.accessToken,
      body: { userIds: ids },
    });
    expect(back.body).toEqual({ restored: 2 });
    const after = (await list(a)).contacts.map((x) => x.userId);
    expect(after).toContain(b.user.userId);
    expect(after).toContain(d.user.userId);
  });
});

describe('contacts in a workspace', () => {
  it('lists colleagues with numbers stored in E.164', async () => {
    const org = await registerTenant(h, 'Kilo Co');
    const ravi = await inviteAndLogin(h, org.session, org.slug, 'Ravi Kumar');
    await api(h, 'PATCH', '/v1/me/profile', {
      token: ravi.accessToken,
      body: { country: 'IN', phone: '098765 11111' },
    });
    const l = await list(org.session);
    expect(l.network).toBe(false);
    const r = l.contacts.find((x) => x.userId === ravi.user.userId);
    expect(r).toMatchObject({ sources: ['colleague'], phone: '+919876511111', canMessage: true });
    expect((await search(org.session, '98765 11111')).contacts).toHaveLength(1);
    // Ravi hides it: colleagues no longer see it.
    await privacy(ravi, 'nobody');
    const again = (await list(org.session)).contacts.find((x) => x.userId === ravi.user.userId);
    expect(again).toMatchObject({ phone: null, phoneHidden: true });
  });
});
