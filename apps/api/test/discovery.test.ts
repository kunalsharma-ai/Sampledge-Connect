import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_NETWORK_POLICY,
  uuidv7,
  type DiscoverPage,
  MAX_RECENT_PEOPLE_SEARCHES,
  type PeopleTypeahead,
  type RecentPeopleSearch,
  type NetworkLinkStatus,
  type Notification,
  type PersonalInvite,
  type Prospect,
  type ProspectInvite,
  type Session,
  type SuggestedPerson,
} from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';
import { ProspectsService } from '../src/network/prospects.service.js';

/** People discovery: filtered search, People you may know, invites, To invite, member listing. */
let h: Harness;
let ava: Session; // Globex, Product Manager, Pune
let ben: Session; // Initech, Product Designer, Pune, Fintech
let cara: Session; // Initech, Engineer, Mumbai (work visible to connections only)
let dev: Session; // hides from details search
let eli: Session; // blocks Ava
let fay: Session; // connected to Ava and to Ben, so Ben is 2nd degree for Ava
const act = () => ({ clientActionId: uuidv7() });

async function link(s: Session) {
  const r = await api<Session>(h, 'POST', '/v1/network/link', {
    token: s.accessToken,
    body: { device: device() },
  });
  if (r.status !== 200) throw new Error(`link ${r.status}`);
  return r.body;
}
async function connectPair(x: Session, y: Session) {
  const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
    token: x.accessToken,
    body: { ...act(), toUserId: y.user.userId, circle: 'business', message: '' },
  });
  await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    token: y.accessToken,
    body: { ...act(), accept: true, circle: 'business' },
  });
}
const job = (title: string, company: string, department: string | null = null) => ({
  id: uuidv7().slice(0, 12),
  title,
  company,
  department,
  employmentType: 'full_time',
  location: null,
  workplace: null,
  start: { month: 1, year: 2022 },
  end: null,
  description: null,
});
async function profile(s: Session, body: Record<string, unknown>) {
  const r = await api(h, 'PATCH', '/v1/me/profile/full', { token: s.accessToken, body });
  if (r.status !== 200) throw new Error(`profile ${r.status} ${JSON.stringify(r.body)}`);
}
const discover = async (s: Session, qs: string) =>
  api<DiscoverPage>(h, 'GET', `/v1/network/discover?${qs}`, { token: s.accessToken });
const names = (p: DiscoverPage) => p.items.map((i) => i.person.displayName).sort();

beforeAll(async () => {
  h = await startHarness();
  const reg = async (org: string, person: string) => {
    const t = await registerTenant(h, org);
    const s = await inviteAndLogin(h, t.session, t.slug, person);
    return link(s);
  };
  ava = await reg('Globex', 'Ava Patel');
  ben = await reg('Initech One', 'Ben Rao');
  cara = await reg('Initech Two', 'Cara Iyer');
  dev = await reg('Delta Co', 'Dev Shah');
  eli = await reg('Echo Co', 'Eli Khan');
  fay = await reg('Foxtrot', 'Fay Gill');

  await profile(ava, {
    experience: [job('Product Manager', 'Globex', 'Product')],
    place: { country: 'IN', region: 'Maharashtra', city: 'Pune' },
    industry: 'Fintech',
    skills: ['Roadmaps', 'SQL', 'Figma'],
    education: [
      {
        id: 'e1',
        school: 'IIT Bombay',
        degree: null,
        field: null,
        startYear: 2010,
        endYear: 2014,
        grade: null,
        activities: null,
        description: null,
      },
    ],
  });
  await profile(ben, {
    experience: [job('Product Designer', 'Initech', 'Design')],
    place: { country: 'IN', region: 'Maharashtra', city: 'Pune' },
    industry: 'Fintech',
    skills: ['Figma', 'SQL', 'Research'],
  });
  await profile(cara, {
    experience: [job('Software Engineer', 'Initech', 'Platform')],
    place: { country: 'IN', region: 'Maharashtra', city: 'Mumbai' },
    industry: 'Software',
    privacy: { work: 'connections' },
  });
  await profile(dev, {
    experience: [job('Product Lead', 'Initech')],
    place: { country: 'IN', region: null, city: 'Pune' },
  });
  await api(h, 'PATCH', '/v1/network/me', {
    token: dev.accessToken,
    body: { privacy: { discoverableInSearch: false } },
  });
  await profile(eli, { experience: [job('Product Owner', 'Initech')] });
  await api(h, 'PUT', `/v1/network/blocks/${ava.user.userId}`, { token: eli.accessToken });
  await profile(fay, { place: { country: 'GB', region: null, city: 'London' } });
  await connectPair(ava, fay);
  await connectPair(fay, ben);
}, 120_000);
afterAll(async () => {
  await h?.close();
});

describe('people search', () => {
  it('filters by country, city, company, designation, industry, department, skill and school', async () => {
    expect(names((await discover(ava, 'company=initech')).body)).toEqual(['Ben Rao']);
    expect(names((await discover(ava, 'country=IN&city=pune')).body)).toEqual(['Ben Rao']);
    // Eli blocked Ava, not Ben; Dev hides from details search.
    expect(names((await discover(ben, 'title=product')).body)).toEqual(['Ava Patel', 'Eli Khan']);
    expect(names((await discover(ben, 'industry=fintech&department=prod')).body)).toEqual([
      'Ava Patel',
    ]);
    expect(names((await discover(ben, 'skill=roadmaps')).body)).toEqual(['Ava Patel']);
    expect(names((await discover(ben, 'school=iit')).body)).toEqual(['Ava Patel']);
    const page = (await discover(ben, 'country=IN')).body;
    expect(page.facets.city.map((f) => f.value)).toContain('Pune');
    const a = page.items.find((i) => i.person.userId === ava.user.userId)!;
    expect(a.card).toMatchObject({
      title: 'Product Manager',
      company: 'Globex',
      location: 'Pune, Maharashtra, India',
    });
    expect(a.matched).toEqual(['country']);
  });

  it('matches only what the viewer may see, and honours discoverability and blocks', async () => {
    // Cara shares work with connections only: Ava can't find her by company.
    expect(names((await discover(ava, 'company=initech')).body)).not.toContain('Cara Iyer');
    // ...but still by city, with the work part hidden on the card.
    const byCity = (await discover(ava, 'city=mumbai')).body;
    expect(names(byCity)).toEqual(['Cara Iyer']);
    expect(byCity.items[0]!.card.company).toBeNull();
    // Dev turned off details search; Eli blocked Ava.
    const pune = names((await discover(ava, 'title=product')).body);
    expect(pune).toContain('Ben Rao');
    expect(pune).not.toContain('Dev Shah');
    expect(pune).not.toContain('Eli Khan');
    // Degree filter: Ben is 2nd degree to Ava through Fay.
    const second = (await discover(ava, 'degree=2&country=IN')).body;
    expect(names(second)).toEqual(['Ben Rao']);
    expect(second.items[0]!.relationship).toMatchObject({ degree: 2, mutualConnections: 1 });
    // Nothing asked: nothing returned.
    expect((await discover(ava, '')).body.items).toEqual([]);
  });

  it('takes nothing from the organization profile: only what somebody writes here is found', async () => {
    const t = await registerTenant(h, 'Hotel Co');
    const work = await inviteAndLogin(h, t.session, t.slug, 'Gina Bose');
    const r = await api(h, 'PATCH', '/v1/me/profile/full', {
      token: work.accessToken,
      body: {
        experience: [job('Revenue Manager', 'Hotel Co', 'Sales')],
        place: { country: 'AE', region: 'Dubai', city: 'Dubai' },
        privacy: { location: 'connections' },
      },
    });
    expect(r.status).toBe(200);
    await link(work);
    expect((await discover(ava, 'title=revenue')).body.items).toEqual([]);
    const found = (await discover(ava, 'q=gina')).body;
    expect(names(found)).toEqual(['Gina Bose']);
    expect(found.items[0]!.card).toMatchObject({ title: null, company: null, department: null });
    expect(found.items[0]!.person.organizationName).toBeNull();
    expect((await discover(ava, 'city=dubai')).body.items).toEqual([]);
  });
});

describe('search bar (one box, LinkedIn/Instagram style)', () => {
  const typeahead = async (s: Session, q: string) =>
    api<PeopleTypeahead>(h, 'GET', `/v1/network/discover/typeahead?q=${encodeURIComponent(q)}`, {
      token: s.accessToken,
    });

  it('matches name, Connect ID, designation, company, skill and city in one box', async () => {
    const me = (
      await api<{ handle: string }>(h, 'GET', '/v1/network/me', { token: ava.accessToken })
    ).body;
    // Name.
    const byName = (await typeahead(ben, 'ava')).body;
    expect(byName.items.map((i) => i.person.displayName)).toEqual(['Ava Patel']);
    expect(byName.items[0]!.matchedOn).toBe('name');
    // Connect ID, with or without @.
    const byHandle = (await typeahead(ben, `@${me.handle}`)).body;
    expect(byHandle.items[0]!.person.userId).toBe(ava.user.userId);
    expect(byHandle.items[0]!.matchedOn).toBe('handle');
    // Company and designation words together ("product globex").
    const both = (await typeahead(ben, 'product globex')).body;
    expect(both.items.map((i) => i.person.displayName)).toEqual(['Ava Patel']);
    // A skill, and a city (Ben searches; Ava and Dev are in Pune but Dev hides from details).
    expect(names((await discover(ben, 'q=roadmaps')).body)).toEqual(['Ava Patel']);
    const pune = (await discover(ben, 'q=pune')).body;
    expect(names(pune)).toEqual(['Ava Patel']);
    expect(pune.items[0]!.matchedOn).toBe('city');
  });

  it('keeps per-field privacy, discoverability and blocks', async () => {
    // Cara's work is for connections only: her company doesn't find her for Ava...
    expect(names((await discover(ava, 'q=initech')).body)).not.toContain('Cara Iyer');
    // ...but her name does.
    expect(names((await discover(ava, 'q=cara')).body)).toEqual(['Cara Iyer']);
    // Dev hides from details search but can still be found by name.
    expect(names((await discover(ava, 'q=dev')).body)).toContain('Dev Shah');
    expect(names((await discover(ava, 'q=initech')).body)).not.toContain('Dev Shah');
    // Eli blocked Ava: never found by her, by name or detail.
    expect(names((await discover(ava, 'q=eli')).body)).toEqual([]);
    // Turning off "Find me by name" hides the name match.
    await api(h, 'PATCH', '/v1/network/me', {
      token: fay.accessToken,
      body: { privacy: { discoverableByName: false } },
    });
    expect((await typeahead(ben, 'fay')).body.items).toEqual([]);
    await api(h, 'PATCH', '/v1/network/me', {
      token: fay.accessToken,
      body: { privacy: { discoverableByName: true } },
    });
    // One letter suggests nothing.
    expect((await typeahead(ben, 'a')).body).toMatchObject({ items: [], total: 0 });
  });

  it('keeps recent searches private, newest first, deduplicated and synced', async () => {
    const add = (s: Session, body: Record<string, unknown>) =>
      api<RecentPeopleSearch[]>(h, 'POST', '/v1/network/recent-searches', {
        token: s.accessToken,
        body: { ...act(), ...body },
      });
    await add(ben, { query: 'product globex' });
    await add(ben, { userId: ava.user.userId });
    const again = await add(ben, { query: 'Product  Globex' });
    expect(again.status).toBe(200);
    expect(again.body.map((r) => r.kind)).toEqual(['query', 'person']);
    expect(again.body[1]!.person?.displayName).toBe('Ava Patel');
    // Bad input and someone else's list.
    expect((await add(ben, { query: 'x', userId: ava.user.userId })).status).toBe(400);
    const others = await api<RecentPeopleSearch[]>(h, 'GET', '/v1/network/recent-searches', {
      token: ava.accessToken,
    });
    expect(others.body).toEqual([]);
    // Keeps only the newest ones.
    for (let i = 0; i < MAX_RECENT_PEOPLE_SEARCHES + 3; i++) await add(ben, { query: `term ${i}` });
    const full = await api<RecentPeopleSearch[]>(h, 'GET', '/v1/network/recent-searches', {
      token: ben.accessToken,
    });
    expect(full.body).toHaveLength(MAX_RECENT_PEOPLE_SEARCHES);
    expect(full.body[0]!.query).toBe(`term ${MAX_RECENT_PEOPLE_SEARCHES + 2}`);
    // Remove one, then clear.
    const del = await api(h, 'DELETE', `/v1/network/recent-searches/${full.body[0]!.id}`, {
      token: ben.accessToken,
    });
    expect(del.status).toBe(204);
    await api(h, 'DELETE', '/v1/network/recent-searches', { token: ben.accessToken });
    const none = await api<RecentPeopleSearch[]>(h, 'GET', '/v1/network/recent-searches', {
      token: ben.accessToken,
    });
    expect(none.body).toEqual([]);
  });
});

describe('colleagues in People search', () => {
  it('finds members of your own organization who never opened the Social side, hidden from outsiders', async () => {
    const t = await registerTenant(h, 'Kilo Co');
    const owner = await link(t.session);
    // Sam never opened SampConnect Network; Gus is a guest; Ola turned off listing.
    const samWork = await inviteAndLogin(h, t.session, t.slug, 'Samir Joshi');
    await inviteAndLogin(h, t.session, t.slug, 'Samira Guest', 'guest');
    const ola = await inviteAndLogin(h, t.session, t.slug, 'Samuel Ola');
    await api(h, 'PUT', '/v1/network/link/listing', {
      token: ola.accessToken,
      body: { listed: false },
    });
    const found = await api<PeopleTypeahead>(h, 'GET', '/v1/network/discover/typeahead?q=sam', {
      token: owner.accessToken,
    });
    expect(found.body.items.map((i) => i.person.displayName)).toEqual(['Samir Joshi']);
    expect(found.body.items[0]!.relationship.colleague).toBe(true);
    // Outsiders can't find him by name.
    expect(names((await discover(ava, 'q=samir')).body)).toEqual([]);
    // Once Sam opens the Social side himself, the usual privacy applies and outsiders find him.
    const samNet = await link(samWork);
    expect(samNet.user.userId).toBe(found.body.items[0]!.person.userId);
    expect(names((await discover(ava, 'q=samir')).body)).toEqual(['Samir Joshi']);
  });
});

describe('people you may know', () => {
  it('gives a reason for each person and can be dismissed', async () => {
    // The city counts only when both switched Nearby on.
    for (const p of [ava, ben])
      await api(h, 'PATCH', '/v1/network/me', {
        token: p.accessToken,
        body: { privacy: { nearby: true } },
      });
    const s = await api<SuggestedPerson[]>(h, 'GET', '/v1/network/suggestions', {
      token: ava.accessToken,
    });
    expect(s.status).toBe(200);
    const b = s.body.find((p) => p.person.userId === ben.user.userId)!;
    expect(b.reasons).toEqual(expect.arrayContaining(['mutual', 'industry', 'city']));
    expect(b.reason).toMatch(/mutual connection|Also in/);
    expect(s.body.some((p) => p.person.userId === eli.user.userId)).toBe(false);
    expect(s.body.some((p) => p.person.userId === fay.user.userId)).toBe(false);
    const d = await api(h, 'DELETE', `/v1/network/suggestions/${ben.user.userId}`, {
      token: ava.accessToken,
    });
    expect(d.status).toBe(204);
    const again = await api<SuggestedPerson[]>(h, 'GET', '/v1/network/suggestions', {
      token: ava.accessToken,
    });
    expect(again.body.some((p) => p.person.userId === ben.user.userId)).toBe(false);
  });
});

describe('invites and To invite', () => {
  it('has a personal invite link with messages, and tracks who joined', async () => {
    const mine = await api<PersonalInvite>(h, 'GET', '/v1/network/invites/personal', {
      token: ava.accessToken,
    });
    expect(mine.status).toBe(200);
    expect(mine.body.url).toMatch(/\/join\/n\//);
    expect(mine.body.messages.linkedin.length).toBeLessThanOrEqual(300);
    expect(mine.body.messages.whatsapp).toContain(mine.body.url);
    const again = await api<PersonalInvite>(h, 'GET', '/v1/network/invites/personal', {
      token: ava.accessToken,
    });
    expect(again.body.url).toBe(mine.body.url);
    const signup = await api<Session>(h, 'POST', '/v1/network/public/signup', {
      body: {
        displayName: 'Gita Rao',
        email: 'gita@personal.example',
        password: 'a long personal password',
        inviteToken: mine.body.url.split('/').pop(),
        device: device(),
      },
    });
    expect(signup.status).toBe(201);
    const after = await api<PersonalInvite>(h, 'GET', '/v1/network/invites/personal', {
      token: ava.accessToken,
    });
    expect(after.body.stats).toMatchObject({ joined: 1, connected: 1 });
    expect(after.body.joins[0]).toMatchObject({
      via: 'personal',
      newAccount: true,
      connected: true,
    });
    const notes = await api<{ items: Notification[] }>(h, 'GET', '/v1/notifications', {
      token: ava.accessToken,
    });
    expect(notes.body.items.some((n) => n.kind === 'invite_joined')).toBe(true);
    // The personal link keeps working for the next person; a reset stops it.
    const reset = await api<PersonalInvite>(h, 'POST', '/v1/network/invites/personal/reset', {
      token: ava.accessToken,
    });
    expect(reset.body.url).not.toBe(mine.body.url);
    const old = await api<{ valid: boolean }>(
      h,
      'GET',
      `/v1/network/public/invites/${mine.body.url.split('/').pop()}`,
    );
    expect(old.body.valid).toBe(false);
  });

  it('keeps a private To invite list that follows the person to joined and connected', async () => {
    const bad = await api(h, 'POST', '/v1/network/prospects', {
      token: ava.accessToken,
      body: { ...act(), name: 'Hari', linkedinUrl: 'https://example.com/hari' },
    });
    expect(bad.status).toBe(400);
    const made = await api<Prospect>(h, 'POST', '/v1/network/prospects', {
      token: ava.accessToken,
      body: {
        ...act(),
        name: 'Hari Menon',
        linkedinUrl: 'linkedin.com/in/hari-menon',
        company: 'Umbrella',
        remindAt: new Date(Date.now() - 1000).toISOString(),
      },
    });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({
      linkedinUrl: 'https://www.linkedin.com/in/hari-menon',
      status: 'to_invite',
    });
    // Only the owner sees it.
    const other = await api<Prospect[]>(h, 'GET', '/v1/network/prospects', {
      token: ben.accessToken,
    });
    expect(other.body).toEqual([]);
    // Reminder due: a notification for Ava.
    expect(await h.app.get(ProspectsService).remind()).toBe(1);
    const notes = await api<{ items: Notification[] }>(h, 'GET', '/v1/notifications', {
      token: ava.accessToken,
    });
    expect(notes.body.items.find((n) => n.kind === 'prospect_reminder')?.preview).toBe(
      'Invite Hari Menon to SampConnect',
    );
    const inv = await api<ProspectInvite>(
      h,
      'POST',
      `/v1/network/prospects/${made.body.prospectId}/invite`,
      { token: ava.accessToken, body: { ...act(), channel: 'linkedin' } },
    );
    expect(inv.status).toBe(200);
    expect(inv.body.prospect.status).toBe('invited');
    expect(inv.body.messages.linkedin).toContain('Hi Hari');
    const s = await api<Session>(h, 'POST', '/v1/network/public/signup', {
      body: {
        displayName: 'Hari Menon',
        email: 'hari@personal.example',
        password: 'a long personal password',
        inviteToken: inv.body.url.split('/').pop(),
        device: device(),
      },
    });
    expect(s.status).toBe(201);
    const list = await api<Prospect[]>(h, 'GET', '/v1/network/prospects', {
      token: ava.accessToken,
    });
    expect(list.body[0]).toMatchObject({
      status: 'connected',
      person: { displayName: 'Hari Menon' },
    });
    const del = await api(h, 'DELETE', `/v1/network/prospects/${made.body.prospectId}`, {
      token: ava.accessToken,
    });
    expect(del.status).toBe(204);
  });
});

describe('organizations listing their members', () => {
  it('makes members findable, and each member can opt out', async () => {
    const t = await registerTenant(h, 'Wayne Labs');
    const ivy = await inviteAndLogin(h, t.session, t.slug, 'Ivy Wayne');
    const jon = await inviteAndLogin(h, t.session, t.slug, 'Jon Wayne');
    const set = await api(h, 'PUT', '/v1/admin/network', {
      token: t.session.accessToken,
      body: { ...DEFAULT_NETWORK_POLICY, listMembers: true },
    });
    expect(set.status).toBe(200);
    // Listing runs in the background after the switch, person by person; wait for both.
    for (const who of [ivy, jon])
      for (let i = 0; i < 40; i++) {
        const st = await api<NetworkLinkStatus>(h, 'GET', '/v1/network/link', {
          token: who.accessToken,
        });
        if (st.body.linked) break;
        await new Promise((r) => setTimeout(r, 100));
      }
    const st = await api<NetworkLinkStatus>(h, 'GET', '/v1/network/link', {
      token: ivy.accessToken,
    });
    expect(st.body.listing).toMatchObject({ orgListsMembers: true, listed: true, optedOut: false });
    expect(names((await discover(ava, 'q=wayne')).body)).toEqual(
      expect.arrayContaining(['Ivy Wayne', 'Jon Wayne']),
    );
    const out = await api<{ listed: boolean; optedOut: boolean }>(
      h,
      'PUT',
      '/v1/network/link/listing',
      { token: jon.accessToken, body: { listed: false } },
    );
    expect(out.body).toMatchObject({ listed: false, optedOut: true });
    const after = names((await discover(ava, 'q=wayne')).body);
    expect(after).toContain('Ivy Wayne');
    expect(after).not.toContain('Jon Wayne');
  });
});
