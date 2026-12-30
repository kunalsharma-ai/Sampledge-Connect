import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_NETWORK_SETTINGS,
  uuidv7,
  type ConnectPeoplePage,
  type ConnectionRequest,
  type MutualConnectionsPage,
  type NetworkAlert,
  type NetworkConfig,
  type NetworkConsole,
  type NetworkSettings,
  type Notification,
  type Relationship,
  type RequestHistory,
  type RichProfile,
  type Session,
  type SocialSphere,
  type SuggestedPerson,
  type UserSummary,
} from '@sampledge/contracts';
import { ProspectsService } from '../src/network/prospects.service.js';
import { requestWeek } from '../src/network/network-settings.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import {
  api,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** The Network section (docs/network.md): Kunal's fifteen scenarios, on a real API and database. */
let h: Harness;
let hq: Session;
let n = 0;
const act = () => ({ clientActionId: uuidv7() });
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });

/** Somebody with their own personal account. */
async function person(name: string): Promise<Session> {
  n += 1;
  const r = await api<Session>(h, 'POST', '/v1/network/public/signup', {
    body: {
      displayName: name,
      email: `${name.toLowerCase().replace(/\s+/g, '.')}.${n}@people.test`,
      password: 'a long enough password',
      device: device(),
    },
  });
  if (r.status !== 201 && r.status !== 200) throw new Error(JSON.stringify(r.body));
  return r.body;
}
const why = (r: { body: unknown }) =>
  (r.body as { error?: { details?: Record<string, unknown> } }).error?.details ?? {};
const ask = (from: Session, to: Session, message = '') =>
  as<ConnectionRequest>(from, 'POST', '/v1/network/requests', {
    ...act(),
    toUserId: to.user.userId,
    message,
  });
const answer = (who: Session, requestId: string, accept: boolean) =>
  as(who, 'POST', `/v1/network/requests/${requestId}/respond`, { ...act(), accept });
async function befriend(a: Session, b: Session) {
  const r = await ask(a, b);
  expect(r.status).toBe(201);
  expect((await answer(b, r.body.requestId, true)).status).toBe(200);
}
const see = (viewer: Session, who: Session) =>
  as<{
    profile: {
      displayName: string;
      headline: string;
      avatarUrl: string | null;
      counts: { connections: number | null; followers: number | null };
    };
    relationship: Relationship;
  }>(viewer, 'GET', `/v1/network/people/${who.user.userId}`);
const rich = (viewer: Session, who: Session) =>
  as<RichProfile>(viewer, 'GET', `/v1/profiles/${who.user.userId}`);
const edit = (who: Session, body: unknown) => as(who, 'PATCH', '/v1/me/profile/full', body);
const privacy = (who: Session, p: object) => as(who, 'PATCH', '/v1/network/me', { privacy: p });
const config = async (s: Session) => (await as<NetworkConfig>(s, 'GET', '/v1/network/config')).body;
const notes = async (s: Session) =>
  (await as<{ items: Notification[] }>(s, 'GET', '/v1/notifications?limit=50')).body.items;
async function settings(change: Partial<NetworkSettings>) {
  const r = await as<NetworkConsole>(hq, 'PUT', '/v1/platform/network/settings', {
    ...DEFAULT_NETWORK_SETTINGS,
    ...change,
  });
  expect(r.status).toBe(200);
  return r.body;
}
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

beforeAll(async () => {
  h = await startHarness();
  hq = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, hq, 'owner');
}, 60_000);
afterAll(async () => {
  await h?.close();
});
beforeEach(() => settings({}));

describe('profile and privacy', () => {
  it('shows what somebody wrote, and each part only to the people they picked', async () => {
    const [asha, ben, cara] = await Promise.all([
      person('Asha Verma'),
      person('Ben Stone'),
      person('Cara Lee'),
    ]);
    await befriend(asha, ben);
    const photo = await as(asha, 'PUT', '/v1/me/avatar', {
      image: `data:image/png;base64,${PIXEL}`,
    });
    expect(photo.status).toBeLessThan(300);
    expect(
      (
        await edit(asha, {
          headline: 'Product designer',
          bio: 'I like maps',
          skills: ['Figma'],
          interests: ['Trekking'],
          websites: [],
        })
      ).status,
    ).toBe(200);
    // Scenario 1: everybody sees it.
    const open = (await rich(cara, asha)).body;
    expect(open).toMatchObject({ headline: 'Product designer', bio: 'I like maps' });
    expect(open.avatarUrl).toBeTruthy();

    // Scenarios 2, 3 and 4: hidden from strangers on every surface, not from connections.
    expect(
      (
        await edit(asha, {
          privacy: { photo: 'connections', about: 'connections', skills: 'hidden' },
        })
      ).status,
    ).toBe(200);
    const stranger = (await rich(cara, asha)).body;
    expect(stranger).toMatchObject({ avatarUrl: null, headline: null, bio: null });
    expect(stranger.sections.skills).toEqual([]);
    expect(stranger.sections.interests).toEqual(['Trekking']);
    expect((await see(cara, asha)).body.profile).toMatchObject({ headline: '', avatarUrl: null });
    const list = (await as<ConnectPeoplePage>(cara, 'GET', '/v1/connect/people?q=asha')).body;
    expect(list.items[0]!.person).toMatchObject({ headline: '', avatarUrl: null });
    expect(list.items[0]!.card.skills).toEqual([]);
    const byskill = await as<{ items: unknown[] }>(cara, 'GET', '/v1/network/discover?skill=figma');
    expect(byskill.body.items).toEqual([]);
    const r = await ask(asha, cara);
    const incoming = await as<{ incoming: ConnectionRequest[] }>(
      cara,
      'GET',
      '/v1/network/requests',
    );
    expect(incoming.body.incoming[0]!.person).toMatchObject({ headline: '', avatarUrl: null });
    const told = (await notes(cara)).find((x) => x.kind === 'request')!;
    expect(told.actorAvatarUrl ?? null).toBeNull();
    expect(r.status).toBe(201);
    // Her connection still sees them, also in the directory chats use.
    expect((await rich(ben, asha)).body).toMatchObject({ headline: 'Product designer' });
    expect((await see(ben, asha)).body.profile.avatarUrl).toBeTruthy();
    expect((await rich(ben, asha)).body.sections.skills).toEqual([]);

    // What the preview says is what others get.
    const preview = async (who: string) =>
      (await as<RichProfile>(asha, 'GET', `/v1/me/profile/preview?as=${who}`)).body;
    expect((await preview('member')).avatarUrl).toBeNull();
    expect((await preview('connection')).avatarUrl).toBeTruthy();
    await edit(asha, { privacy: { about: 'members' } });
    expect((await preview('member')).bio).toBe('I like maps');
    expect((await preview('public')).bio).toBeNull();
  });

  it('keeps the company to the people who may see it, and what they do for everybody', async () => {
    const [ivy, jon] = [await person('Ivy Rao'), await person('Jon Hale')];
    const job = {
      id: 'e1',
      title: 'Product designer',
      company: 'Quiet Works',
      department: null,
      employmentType: 'full_time',
      location: null,
      workplace: null,
      start: { month: 3, year: 2021 },
      end: null,
      description: null,
    };
    const saved = await edit(ivy, { experience: [job], privacy: { company: 'connections' } });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const before = JSON.stringify([
      (await rich(jon, ivy)).body,
      (await as(jon, 'GET', '/v1/connect/people?q=ivy')).body,
    ]);
    expect(before).toContain('Product designer');
    expect(before).not.toContain('Quiet Works');
    const found = () =>
      as<{ items: unknown[] }>(jon, 'GET', '/v1/network/discover?company=quiet%20works');
    expect((await found()).body.items).toEqual([]);
    await befriend(jon, ivy);
    expect(JSON.stringify((await rich(jon, ivy)).body)).toContain('Quiet Works');
  });

  it('shortens the name for people who may not see it, and search doesn’t give it away', async () => {
    const [dia, eli] = [await person('Dia Kapoor'), await person('Eli North')];
    await as(dia, 'PATCH', '/v1/network/me', {
      handle: 'dia.k9',
      privacy: { fullName: 'connections' },
    });
    expect((await see(eli, dia)).body.profile.displayName).toBe('Dia K.');
    expect((await rich(eli, dia)).body.displayName).toBe('Dia K.');
    for (const path of ['/v1/connect/people?q=kapoor', '/v1/network/discover?q=kapoor'])
      expect((await as<{ items: unknown[] }>(eli, 'GET', path)).body.items).toEqual([]);
    expect((await as<unknown[]>(eli, 'GET', '/v1/network/search?q=kapoor')).body).toEqual([]);
    await befriend(eli, dia);
    expect((await see(eli, dia)).body.profile.displayName).toBe('Dia Kapoor');
  });

  it('never tells anybody the organization, role or title of a work account', async () => {
    const t = await registerTenant(h, 'Secret Corp');
    const admin = await inviteAndLogin(h, t.session, t.slug, 'Farah Admin', 'admin');
    await as(admin, 'PATCH', '/v1/me/profile', { title: 'HR Manager' });
    const link = async (s: Session) =>
      (
        await api<Session>(h, 'POST', '/v1/network/link', {
          token: s.accessToken,
          body: { device: device() },
        })
      ).body;
    const [owner, farah] = [await link(t.session), await link(admin)];
    const viewer = await person('Gus Viewer');
    for (const who of [owner, farah]) {
      const seen = JSON.stringify([
        (await see(viewer, who)).body.profile,
        (await rich(viewer, who)).body,
        (
          await as<ConnectPeoplePage>(
            viewer,
            'GET',
            `/v1/connect/people?q=${encodeURIComponent(who.user.displayName.split(' ')[0]!)}`,
          )
        ).body.items.filter((x) => x.person.userId === who.user.userId),
      ]);
      expect(seen).not.toMatch(/Secret Corp|HR Manager|super_admin|"owner"|"admin"|"work"/);
    }
  });
});

describe('everybody is here', () => {
  it('lists people of every workspace who never opened it, unless they said no', async () => {
    const t = await registerTenant(h, 'Quiet Works');
    const zelda = await inviteAndLogin(h, t.session, t.slug, 'Zelda Quiet');
    await as(zelda, 'PUT', '/v1/me/avatar', { image: `data:image/png;base64,${PIXEL}` });
    const shy = await inviteAndLogin(h, t.session, t.slug, 'Zorro Quiet');
    await as(shy, 'PUT', '/v1/network/link/listing', { listed: false });
    await h.app.get(ProspectsService).listAllMembers();
    const viewer = await person('Hana Viewer');
    const names = (await as<ConnectPeoplePage>(viewer, 'GET', '/v1/connect/people?q=quiet')).body
      .items;
    expect(names.map((x) => x.person.displayName)).toEqual(['Zelda Quiet']);
    expect(names[0]!.person.avatarUrl).toBeTruthy();
    // SampConnect's own Console team is never listed.
    const db = h.app.get(TenantDb).raw;
    const console_ = await db.collection('tenants').findOne({ slug: /console/ });
    expect(
      await db.collection('network_profiles').countDocuments({ homeTenantId: console_?._id }),
    ).toBe(0);
  });
});

describe('a message to connect', () => {
  it('asks for one only from people who want to connect with somebody who asks for it', async () => {
    const [ira, jay, kim] = [
      await person('Ira Sen'),
      await person('Jay Roy'),
      await person('Kim Das'),
    ];
    // Scenario 5.
    expect((await privacy(ira, { requireMessage: true })).status).toBe(200);
    expect((await see(jay, ira)).body.relationship.needsMessage).toBe(true);
    expect((await see(jay, kim)).body.relationship.needsMessage).toBe(false);
    const none = await ask(jay, ira);
    expect(none.status).toBe(400);
    expect(why(none)).toMatchObject({ reason: 'message_required', min: 10 });
    expect((await ask(jay, ira, 'hi')).status).toBe(400);
    expect((await ask(jay, ira, 'x'.repeat(301))).status).toBe(400);
    expect((await config(jay)).allowance.used).toBe(0);
    // Scenario 6: with one, and the other person is told what it says.
    const ok = await ask(jay, ira, 'We met at the design meetup');
    expect(ok.status).toBe(201);
    const told = (await notes(ira)).find((x) => x.kind === 'request')!;
    expect(told).toMatchObject({ actorName: 'Jay Roy', preview: 'We met at the design meetup' });
    // Nobody else has to write anything.
    expect((await ask(ira, kim)).status).toBe(201);
    // Scenario 7: off again, the normal way works.
    await privacy(ira, { requireMessage: false });
    expect((await ask(kim, jay)).status).toBe(201);
    const leo = await person('Leo Pal');
    expect((await ask(leo, ira)).status).toBe(201);
    // The Console can take the choice away for everybody.
    await privacy(ira, { requireMessage: true });
    await settings({
      parts: { ...DEFAULT_NETWORK_SETTINGS.parts, requiredMessages: { on: false, notFor: [] } },
    });
    expect((await ask(await person('Mia Rao'), ira)).status).toBe(201);
  });
});

describe('requests', () => {
  it('accept, decline, withdraw and remove, with the right people told', async () => {
    const [nia, oli] = [await person('Nia Shah'), await person('Oli Fox')];
    // Scenario 8. Withdrawn: the request is gone from what waits for them, and nobody is told.
    const first = await ask(nia, oli);
    // Twice in a row stays one request.
    expect((await ask(nia, oli)).body.requestId).toBe(first.body.requestId);
    expect((await as(nia, 'DELETE', `/v1/network/requests/${first.body.requestId}`)).status).toBe(
      204,
    );
    expect((await notes(oli)).map((x) => x.kind)).not.toContain('request_cancelled');
    expect(
      (await as<RequestHistory>(nia, 'GET', '/v1/network/requests/history')).body.cancelled,
    ).toHaveLength(1);
    // One withdrawal can be a slip: asking again works. Accepted.
    const again = await ask(nia, oli);
    expect(again.status).toBe(201);
    await answer(oli, again.body.requestId, true);
    expect((await notes(nia)).map((x) => x.kind)).toContain('connected');
    expect((await see(nia, oli)).body.relationship.connection).toBe('connected');
    // Removed: both sides. Nobody is told, the lists change.
    expect((await as(nia, 'DELETE', `/v1/network/connections/${oli.user.userId}`)).status).toBe(
      204,
    );
    expect((await see(oli, nia)).body.relationship.connection).toBe('none');
    expect((await notes(oli)).map((x) => x.kind)).not.toContain('connection_removed');
    // Declined: only whoever declined has it in their list, nobody is told, and there's a wait.
    const third = await ask(nia, oli);
    await answer(oli, third.body.requestId, false);
    expect(
      (await as<RequestHistory>(oli, 'GET', '/v1/network/requests/history')).body.declined,
    ).toHaveLength(1);
    const hers = (await as<RequestHistory>(nia, 'GET', '/v1/network/requests/history')).body;
    expect(hers.declined).toEqual([]);
    expect((await notes(nia)).some((x) => String(x.kind).includes('decline'))).toBe(false);
    const rel = (await see(nia, oli)).body.relationship;
    expect(rel.canRequest).toBe(false);
    expect(rel.askAgainAt).toBeTruthy();
    expect(why(await ask(nia, oli))).toMatchObject({ reason: 'ask_again' });
    // They can still ask her.
    expect((await ask(oli, nia)).status).toBe(201);
  });

  it('switches a kind of notification off from the Console', async () => {
    await settings({
      notifications: { request: true, accepted: true, cancelled: false, removed: false },
    });
    const [pam, quin] = [await person('Pam Iyer'), await person('Quin Bell')];
    const r = await ask(pam, quin);
    await as(pam, 'DELETE', `/v1/network/requests/${r.body.requestId}`);
    expect((await notes(quin)).map((x) => x.kind)).not.toContain('request_cancelled');
  });
});

describe('mutual connections', () => {
  it('holds on the social side of a profile too', async () => {
    const [kim, lou, max] = [
      await person('Kim Vale'),
      await person('Lou Marsh'),
      await person('Max Orr'),
    ];
    await befriend(kim, max);
    await befriend(lou, max);
    await as(lou, 'PUT', '/v1/me/social', { privacy: { connections: 'everyone' } });
    const social = async () =>
      (await as<SocialSphere>(kim, 'GET', `/v1/profiles/${lou.user.userId}/social`)).body;
    expect((await social()).friends.people.map((x) => x.displayName)).toEqual(['Max Orr']);
    expect((await social()).mutual.count).toBe(1);
    await privacy(lou, { connectionList: 'nobody' });
    const closed = await social();
    expect(closed.friends).toEqual({ count: 0, people: [] });
    expect(closed.hidden).toContain('connections');
    expect(JSON.stringify(closed.achievements)).not.toMatch(/friend/);
    expect(closed.mutual.count).toBe(1);
    await privacy(max, { mutualConnections: 'nobody' });
    expect((await social()).mutual).toEqual({ count: 0, people: [] });
  });

  it('counts and lists them for both, and gives no private list away', async () => {
    const [rae, sam, tia, uma, vik] = await Promise.all(
      ['Rae One', 'Sam Two', 'Tia Three', 'Uma Four', 'Vik Five'].map(person),
    );
    for (const [a, b] of [
      [rae!, tia!],
      [sam!, tia!],
      [rae!, uma!],
      [sam!, uma!],
    ])
      await befriend(a!, b!);
    const mutual = (viewer: Session, who: Session) =>
      as<MutualConnectionsPage>(viewer, 'GET', `/v1/network/people/${who.user.userId}/mutual`);
    // Scenario 9.
    expect((await see(rae!, sam!)).body.relationship).toMatchObject({
      degree: 2,
      mutualConnections: 2,
    });
    const both = (await mutual(rae!, sam!)).body;
    expect(both.total).toBe(2);
    expect(both.items.map((x) => x.person.displayName).sort()).toEqual(['Tia Three', 'Uma Four']);
    expect(both.items[0]!.relationship.connection).toBe('connected');
    // Scenario 10. Somebody in the middle who hides connections never shows up.
    await privacy(tia!, { mutualConnections: 'nobody' });
    expect((await mutual(rae!, sam!)).body.items.map((x) => x.person.displayName)).toEqual([
      'Uma Four',
    ]);
    // One of the two hides them: nobody gets a number or a list, in both directions.
    await privacy(sam!, { mutualConnections: 'nobody' });
    for (const [a, b] of [
      [rae!, sam!],
      [sam!, rae!],
    ]) {
      expect((await mutual(a!, b!)).status).toBe(403);
      expect((await see(a!, b!)).body.relationship.mutualConnections).toBe(0);
    }
    expect((await see(rae!, sam!)).body.relationship.degree).not.toBe(2);
    // The list of connections has its own setting; the count goes with it.
    const people = (viewer: Session, who: Session) =>
      as<{ items: { person: { displayName: string } }[]; total: number }>(
        viewer,
        'GET',
        `/v1/profiles/${who.user.userId}/people?kind=connections`,
      );
    expect((await people(vik!, rae!)).body.total).toBe(2);
    await privacy(uma!, { connectionList: 'connections' });
    expect((await people(vik!, rae!)).body.items.map((x) => x.person.displayName)).toEqual([
      'Tia Three',
    ]);
    expect((await people(vik!, uma!)).status).toBe(403);
    expect((await rich(vik!, uma!)).body.stats?.connections).toBeNull();
    expect((await see(vik!, uma!)).body.profile.counts.connections).toBeNull();
    expect((await people(rae!, uma!)).status).toBe(200);
    // Suggestions follow the same rule: Tia hides hers, so she links nobody.
    const s = (await as<SuggestedPerson[]>(rae!, 'GET', '/v1/network/suggestions')).body;
    expect(s.find((x) => x.person.userId === sam!.user.userId)).toBeUndefined();
  });
});

describe('followers, selected people, mute and restrict', () => {
  const full = (s: Session, body: unknown) => as(s, 'PATCH', '/v1/me/profile/full', body);
  it('shows each part to exactly the people it was meant for', async () => {
    const [owner, fan, friend, pick, other] = await Promise.all(
      ['Ona Real', 'Fay Fan', 'Fred Friend', 'Pia Pick', 'Olga Other'].map(person),
    );
    await befriend(owner!, friend!);
    await befriend(owner!, pick!);
    await as(fan!, 'PUT', `/v1/network/follows/user/${owner!.user.userId}`);
    await full(owner!, {
      bio: 'only for followers',
      interests: ['chess'],
      skills: ['welding'],
      privacy: { about: 'followers', interests: 'selected', skills: 'connections' },
      visibility: { selectedUserIds: [pick!.user.userId, other!.user.userId] },
    });
    const sees = async (who: Session) => {
      const r = (await rich(who, owner!)).body;
      return [r.bio, r.sections.interests[0] ?? null, r.sections.skills[0] ?? null];
    };
    expect(await sees(fan!)).toEqual(['only for followers', null, null]);
    expect(await sees(friend!)).toEqual(['only for followers', null, 'welding']);
    expect(await sees(pick!)).toEqual(['only for followers', 'chess', 'welding']);
    // Picked, but no connection: like everybody else.
    expect(await sees(other!)).toEqual([null, null, null]);
    // The previews say the same as the people themselves.
    for (const [view, who] of [
      ['member', other!],
      ['follower', fan!],
      ['connection', friend!],
      ['selected', pick!],
    ] as const) {
      const p = (await as<RichProfile>(owner!, 'GET', `/v1/me/profile/preview?as=${view}`)).body;
      expect([p.bio, p.sections.interests[0] ?? null, p.sections.skills[0] ?? null]).toEqual(
        await sees(who),
      );
    }
    // How many follow you is yours to show, and the lists go with it.
    await privacy(owner!, { followLists: 'connections' });
    expect((await rich(fan!, owner!)).body.stats).toMatchObject({
      followers: null,
      following: null,
    });
    expect((await see(fan!, owner!)).body.profile.counts.followers).toBeNull();
    expect((await rich(friend!, owner!)).body.stats?.followers).toBe(1);
    const list = (who: Session) =>
      as(who, 'GET', `/v1/profiles/${owner!.user.userId}/people?kind=followers`);
    expect((await list(fan!)).status).toBe(403);
    expect((await list(friend!)).status).toBe(200);
  });

  it('mutes and restricts without telling them, and takes both back', async () => {
    const [me, them] = [await person('Mia Quiet'), await person('Theo Loud')];
    await befriend(me, them);
    const id = them.user.userId;
    const rel = async () => (await see(me, them)).body.relationship;
    const presence = async () =>
      (await as<{ status: string | null }[]>(them, 'GET', `/v1/presence?userIds=${me.user.userId}`))
        .body;
    const before = JSON.stringify(await presence());
    expect((await as(me, 'PUT', `/v1/network/muted/${id}`)).status).toBe(204);
    expect(await rel()).toMatchObject({ muted: true, restricted: false });
    expect(JSON.stringify(await presence())).toBe(before);
    expect((await as(me, 'PUT', `/v1/network/restricted/${id}`)).status).toBe(204);
    expect(await rel()).toMatchObject({ muted: true, restricted: true, canMessage: true });
    expect(JSON.stringify(await presence())).not.toBe(before);
    expect((await see(them, me)).body.relationship).toMatchObject({
      muted: false,
      restricted: false,
      connection: 'connected',
    });
    expect((await as(me, 'DELETE', `/v1/network/restricted/${id}`)).status).toBe(204);
    expect(await rel()).toMatchObject({ muted: false, restricted: false });
    expect(JSON.stringify(await presence())).toBe(before);
    expect((await as(me, 'PUT', `/v1/network/muted/${me.user.userId}`)).status).toBe(400);
  });
});

describe('weekly limit', () => {
  it('counts, stops at the limit and follows the Console at once', async () => {
    await settings({ weekly: { ...DEFAULT_NETWORK_SETTINGS.weekly, limit: 2 } });
    const wes = await person('Wes Hill');
    const others = await Promise.all(['Xa A', 'Xb B', 'Xc C', 'Xd D', 'Xe E'].map(person));
    // Scenario 11.
    expect((await config(wes)).allowance).toMatchObject({ limit: 2, used: 0, left: 2 });
    // The web says it before the second withdrawal to the same person.
    expect((await config(wes)).withdrawals).toEqual({ max: 2, days: 21 });
    const one = await ask(wes, others[0]!);
    expect((await config(wes)).allowance).toMatchObject({ used: 1, left: 1 });
    // Asking the same person again costs nothing; withdrawing gives nothing back.
    await ask(wes, others[0]!);
    await as(wes, 'DELETE', `/v1/network/requests/${one.body.requestId}`);
    expect((await config(wes)).allowance.used).toBe(1);
    // All at once from several devices: exactly one more gets through.
    const burst = await Promise.all(others.slice(1).map((o) => ask(wes, o)));
    expect(burst.filter((r) => r.status === 201)).toHaveLength(1);
    const no = burst.find((r) => r.status !== 201)!;
    expect(no.status).toBe(403);
    expect(why(no)).toMatchObject({ reason: 'weekly_limit', limit: 2 });
    expect(Date.parse(String(why(no).resetsAt))).toBeGreaterThan(Date.now());
    // Answering somebody else's request is not a request.
    const zed = await person('Zed Yo');
    const from = await ask(zed, wes);
    expect((await answer(wes, from.body.requestId, true)).status).toBe(200);
    // Scenario 12: higher, per category, and off.
    await settings({ weekly: { ...DEFAULT_NETWORK_SETTINGS.weekly, limit: 3 } });
    expect((await config(wes)).allowance).toMatchObject({ limit: 3, left: 1 });
    await settings({
      weekly: {
        ...DEFAULT_NETWORK_SETTINGS.weekly,
        byCategory: { ...DEFAULT_NETWORK_SETTINGS.weekly.byCategory, personal: 7 },
      },
    });
    expect((await config(wes)).allowance.limit).toBe(7);
    await settings({ weekly: { ...DEFAULT_NETWORK_SETTINGS.weekly, on: false } });
    expect((await config(wes)).allowance.limit).toBeNull();
  });

  it('starts the week on the chosen day at midnight there', () => {
    const india = { resetDay: 1, timeZone: 'Asia/Kolkata' };
    // Sunday 20:00 in India, then Monday 00:30.
    expect(requestWeek(india, new Date('2026-12-27T14:30:00Z'))).toEqual({
      key: '2026-12-21',
      resetsAt: new Date('2026-12-27T18:30:00Z'),
    });
    expect(requestWeek(india, new Date('2026-12-27T19:00:00Z')).key).toBe('2026-12-28');
  });

  it('stops the same message to many people and shows it in the Console', async () => {
    await settings({
      antiSpam: { ...DEFAULT_NETWORK_SETTINGS.antiSpam, sameMessage: 2, perHour: 4 },
    });
    const ann = await person('Ann Spam');
    const to = await Promise.all(['Sa A', 'Sb B', 'Sc C', 'Sd D', 'Se E'].map(person));
    const text = 'Hello, please buy my great product today';
    expect((await ask(ann, to[0]!, text)).status).toBe(201);
    expect((await ask(ann, to[1]!, `  ${text.toUpperCase()} `)).status).toBe(201);
    expect(why(await ask(ann, to[2]!, text))).toMatchObject({ reason: 'same_message' });
    await ask(ann, to[2]!, 'Something personal for you');
    await ask(ann, to[3]!);
    expect(why(await ask(ann, to[4]!))).toMatchObject({ reason: 'too_fast' });
    const alerts = (await as<NetworkAlert[]>(hq, 'GET', '/v1/platform/network/alerts')).body;
    const mine = alerts.filter((a) => a.person.userId === ann.user.userId);
    expect(mine.map((a) => a.kind).sort()).toEqual(['same_message', 'too_fast']);
    expect(JSON.stringify(alerts)).not.toContain('great product');
    // Paused by the Console, then allowed again.
    await settings({});
    const pause = (days: number) =>
      as(hq, 'PUT', `/v1/platform/network/people/${ann.user.userId}/pause`, { days });
    expect((await pause(3)).status).toBe(200);
    expect(why(await ask(ann, to[4]!))).toMatchObject({ reason: 'paused' });
    await pause(0);
    expect((await ask(ann, to[4]!)).status).toBe(201);
  });
});

describe('Console', () => {
  it('switches parts and the whole section, for everybody, a kind of account or a workspace', async () => {
    const [bea, cal] = [await person('Bea Moss'), await person('Cal Reed')];
    await befriend(bea, cal);
    const P = DEFAULT_NETWORK_SETTINGS.parts;
    const off = { on: false, notFor: [] };
    // Scenario 13.
    await settings({
      name: 'My People',
      parts: { ...P, discovery: off, follow: off, mutual: off },
    });
    expect(await config(bea)).toMatchObject({ name: 'My People', parts: { discovery: false } });
    for (const path of [
      '/v1/connect/people',
      '/v1/network/discover?q=cal',
      '/v1/network/search?q=cal',
    ])
      expect((await as(bea, 'GET', path)).status).toBe(403);
    expect((await as(bea, 'PUT', `/v1/network/follows/user/${cal.user.userId}`)).status).toBe(403);
    expect((await as(bea, 'GET', `/v1/network/people/${cal.user.userId}/mutual`)).status).toBe(403);
    // Only for some kinds of account.
    const t = await registerTenant(h, 'Kinds Ltd');
    const worker = await inviteAndLogin(h, t.session, t.slug, 'Wil Kind');
    const link = async (s: Session) =>
      (
        await api<Session>(h, 'POST', '/v1/network/link', {
          token: s.accessToken,
          body: { device: device() },
        })
      ).body;
    const [boss, member] = [await link(t.session), await link(worker)];
    await settings({ parts: { ...P, suggestions: { on: true, notFor: ['primary_super_admin'] } } });
    expect((await config(boss)).parts.suggestions).toBe(false);
    expect((await config(member)).parts.suggestions).toBe(true);
    // One workspace, with its own limit; then not at all.
    const rule = { tenantId: t.session.tenant.tenantId, off: false, partsOff: [], weekly: 1 };
    const view = await settings({ workspaces: [rule] });
    expect(view.workspaceNames[rule.tenantId]).toBe('Kinds Ltd');
    expect((await config(member)).allowance.limit).toBe(1);
    expect((await config(bea)).allowance.limit).toBe(20);
    await settings({ workspaces: [{ ...rule, off: true }] });
    expect((await config(member)).enabled).toBe(false);
    expect((await config(bea)).enabled).toBe(true);
    // Everything off: no new requests, but friends and their chats stay.
    await settings({ enabled: false });
    expect((await ask(bea, member)).status).toBe(403);
    expect((await as<unknown[]>(bea, 'GET', '/v1/network/connections')).body).toHaveLength(1);
    const dm = await as(bea, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [cal.user.userId],
    });
    expect(dm.status).toBeLessThan(300);
  });

  it('is for the Console only, and offers people only the choices it allows', async () => {
    const dot = await person('Dot Lane');
    for (const [m, p, b] of [
      ['GET', 'settings', undefined],
      ['PUT', 'settings', DEFAULT_NETWORK_SETTINGS],
      ['GET', 'alerts', undefined],
      ['PUT', `people/${dot.user.userId}/pause`, { days: 1 }],
    ] as const)
      expect((await as(dot, m, `/v1/platform/network/${p}`, b)).status).toBe(403);
    await settings({ audiences: ['connections'] });
    expect((await config(dot)).audiences).toEqual(['everyone', 'connections', 'nobody']);
    expect((await edit(dot, { privacy: { photo: 'members' } })).status).toBe(400);
    expect((await edit(dot, { privacy: { photo: 'nobody' } })).status).toBe(200);
    expect((await privacy(dot, { connectionList: 'hidden' })).status).toBe(400);
  });
});

describe('blocked people', () => {
  it('find no way around it', async () => {
    // Scenario 14.
    const [eve, fay, gil] = [
      await person('Eve Block'),
      await person('Fay Block'),
      await person('Gil Block'),
    ];
    await befriend(eve, gil);
    await befriend(fay, gil);
    expect((await as(eve, 'PUT', `/v1/network/blocks/${fay.user.userId}`)).status).toBe(204);
    const id = eve.user.userId;
    expect((await ask(fay, eve)).status).toBe(404);
    for (const path of [
      `/v1/network/people/${id}`,
      `/v1/network/people/${id}/mutual`,
      `/v1/profiles/${id}`,
    ])
      expect((await as(fay, 'GET', path)).status).toBe(404);
    expect((await as(fay, 'PUT', `/v1/network/follows/user/${id}`)).status).toBe(404);
    const lists = JSON.stringify([
      (await as(fay, 'GET', '/v1/connect/people?q=eve')).body,
      (await as(fay, 'GET', '/v1/network/search?q=eve')).body,
      (await as(fay, 'GET', '/v1/network/suggestions')).body,
      (await as(fay, 'GET', '/v1/network/active')).body,
      (await as(fay, 'GET', `/v1/profiles/${gil.user.userId}/people?kind=connections`)).body,
    ]);
    expect(lists).not.toContain(id);
  });
});

describe('chats', () => {
  it('show a hidden photo and name to connections only', async () => {
    const [hal, ivo, joe] = [
      await person('Hal Chat'),
      await person('Ivo Chat'),
      await person('Joe Chat'),
    ];
    await befriend(hal, ivo);
    await befriend(hal, joe);
    await befriend(ivo, joe);
    await as(hal, 'PUT', '/v1/me/avatar', { image: `data:image/png;base64,${PIXEL}` });
    await edit(hal, { privacy: { photo: 'connections' } });
    const seen = async (s: Session) =>
      (await as<UserSummary[]>(s, 'GET', '/v1/users')).body.find(
        (u) => u.userId === hal.user.userId,
      );
    expect((await seen(ivo))?.avatarUrl).toBeTruthy();
    await edit(hal, { privacy: { photo: 'nobody' } });
    expect((await seen(ivo))?.avatarUrl).toBeNull();
    expect((await seen(hal))?.avatarUrl).toBeTruthy();
  });
});
