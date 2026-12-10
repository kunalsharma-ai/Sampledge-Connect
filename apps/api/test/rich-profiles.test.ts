import { deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type MyRichProfile,
  type ProfilePeopleList,
  type RichProfile,
  type Session,
  type UserSummary,
} from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let raviSocket: ClientSocket;
let slug: string;
const act = () => ({ clientActionId: uuidv7() });
/** A plain grey PNG of the given size (covers must be at least 200×60). */
function pngOf(width: number, height: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // greyscale
  const raw = Buffer.alloc((width + 1) * height, 0x80);
  for (let y = 0; y < height; y++) raw[y * (width + 1)] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const PNG = pngOf(300, 100);

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Rich Profiles Co');
  owner = t.session;
  slug = t.slug;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  raviSocket = await connect(h, ravi.accessToken);
}, 60_000);
afterAll(async () => {
  raviSocket?.disconnect();
  await h?.close();
});

const patch = (s: Session, body: unknown) =>
  api<MyRichProfile>(h, 'PATCH', '/v1/me/profile/full', { token: s.accessToken, body });
const view = (viewer: Session, id: string) =>
  api<RichProfile>(h, 'GET', `/v1/profiles/${id}`, { token: viewer.accessToken });

describe('rich profiles in a workspace', () => {
  it('saves headline, bio, mood, pronouns, birthday, location and socials; colleagues see it live', async () => {
    const live = nextEvent(raviSocket, 'directory:updated', (e) => e.userId === owner.user.userId);
    const r = await patch(owner, {
      headline: 'Research Director · APAC',
      bio: 'Runs fieldwork across APAC.',
      mood: { emoji: '🚀', text: 'Productive' },
      pronouns: 'she/her',
      birthday: { day: 14, month: 3, year: 1990, showYear: false },
      location: 'Mumbai, India',
      socials: [
        { network: 'linkedin', value: 'linkedin.com/in/priya' },
        { network: 'instagram', value: '@priya' },
      ],
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      headline: 'Research Director · APAC',
      mood: { emoji: '🚀', text: 'Productive' },
      birthday: { day: 14, month: 3, year: 1990 },
      isSelf: true,
    });
    await live;
    const seen = await view(ravi, owner.user.userId);
    expect(seen.status).toBe(200);
    expect(seen.body.headline).toBe('Research Director · APAC');
    // Year hidden unless shown; contact defaults to connections (full members see it).
    expect(seen.body.birthday).toMatchObject({ day: 14, month: 3, year: null });
    expect(seen.body.socials).toHaveLength(2);
    expect(seen.body.isSelf).toBe(false);
    // The mood shows beside the name in the directory.
    const dir = await api<UserSummary[]>(h, 'GET', '/v1/users', { token: ravi.accessToken });
    expect(dir.body.find((u) => u.userId === owner.user.userId)?.mood?.emoji).toBe('🚀');
  });

  it('withholds parts by audience and hides the whole profile from chosen people', async () => {
    await patch(owner, { privacy: { socials: 'nobody', birthday: 'nobody' } });
    let seen = await view(ravi, owner.user.userId);
    expect(seen.body.socials).toEqual([]);
    expect(seen.body.birthday).toBeNull();
    expect(seen.body.hidden).toEqual(expect.arrayContaining(['socials', 'birthday']));
    // The owner still sees everything.
    const mine = await api<MyRichProfile>(h, 'GET', '/v1/me/profile/full', {
      token: owner.accessToken,
    });
    expect(mine.body.socials).toHaveLength(2);
    expect(mine.body.privacy.socials).toBe('nobody');

    await patch(owner, { visibility: { hiddenFromUserIds: [ravi.user.userId] } });
    seen = await view(ravi, owner.user.userId);
    expect(seen.body.limited).toBe(true);
    expect(seen.body.bio).toBeNull();
    expect(seen.body.displayName).toBeTruthy();

    await patch(owner, {
      visibility: {
        hiddenFromUserIds: [],
        audience: 'selected',
        selectedUserIds: [ravi.user.userId],
      },
    });
    seen = await view(ravi, owner.user.userId);
    expect(seen.body.limited).toBe(false);
  });

  it('saves work, education, skills, languages, websites and personal details, each with its own audience', async () => {
    const r = await patch(ravi, {
      category: 'Designer',
      websites: [{ url: 'ravi.design', label: 'Portfolio' }],
      gender: 'Man',
      relationship: 'married',
      hometown: 'Pune',
      interests: ['Cricket', 'Photography'],
      skills: ['Figma', 'figma', 'Design systems'],
      languages: [
        { name: 'Hindi', proficiency: 'native' },
        { name: 'English', proficiency: 'full_professional' },
      ],
      experience: [
        {
          id: 'e1',
          title: 'Designer',
          company: 'Old Co',
          employmentType: 'full_time',
          location: 'Pune',
          workplace: 'on_site',
          start: { month: 1, year: 2016 },
          end: { month: 6, year: 2019 },
          description: '',
        },
        {
          id: 'e2',
          title: 'Lead designer',
          company: 'Rich Profiles Co',
          employmentType: 'full_time',
          location: null,
          workplace: 'hybrid',
          start: { month: 7, year: 2019 },
          end: null,
          description: 'Design system owner',
        },
      ],
      education: [
        {
          id: 'u1',
          school: 'NID',
          degree: 'B.Des',
          field: 'Communication design',
          startYear: 2011,
          endYear: 2015,
          grade: null,
          activities: null,
          description: null,
        },
      ],
      certifications: [
        {
          id: 'c1',
          name: 'Google UX',
          issuer: 'Google',
          issued: { month: 3, year: 2022 },
          expires: null,
          credentialId: null,
          url: 'coursera.org/verify/abc',
        },
      ],
      featured: [{ id: 'f1', title: 'Case study', url: 'ravi.design/case', description: null }],
      openToWork: { enabled: true, roles: ['Design lead'], workplaces: ['remote', 'hybrid'] },
      privacy: { personal: 'nobody' },
    });
    expect(r.status).toBe(200);
    const sec = r.body.sections;
    expect(sec.websites[0]!.url).toBe('https://ravi.design/');
    expect(sec.skills).toEqual(['figma', 'Design systems']);
    expect(sec.experience.map((e) => e.id)).toEqual(['e2', 'e1']); // current role first
    expect(sec.certifications[0]!.url).toBe('https://coursera.org/verify/abc');
    expect(sec.relationship).toBe('married'); // you always see your own

    const seen = (await view(owner, ravi.user.userId)).body.sections;
    expect(seen.relationship).toBeNull();
    expect(seen.gender).toBeNull();
    expect(seen.hometown).toBeNull();
    expect(seen.experience).toHaveLength(2);
    expect(seen.openToWork?.roles).toEqual(['Design lead']);
    expect(seen.category).toBe('Designer');

    // Hidden work: experience, certifications, featured and open to work all disappear.
    await patch(ravi, { privacy: { work: 'nobody' } });
    const w = (await view(owner, ravi.user.userId)).body;
    expect(w.sections.experience).toEqual([]);
    expect(w.sections.featured).toEqual([]);
    expect(w.sections.openToWork).toBeNull();
    expect(w.hidden).toEqual(expect.arrayContaining(['work', 'personal']));
    expect(
      (
        await patch(ravi, {
          experience: [
            {
              id: 'x',
              title: 'T',
              company: 'C',
              employmentType: null,
              location: null,
              workplace: null,
              start: { month: 5, year: 2020 },
              end: { month: 1, year: 2019 },
              description: null,
            },
          ],
        })
      ).status,
    ).toBe(400);
    await patch(ravi, { privacy: { work: 'everyone', personal: 'connections' } });
  });

  it('rejects bad dates, fake emoji and duplicate networks', async () => {
    expect(
      (await patch(owner, { birthday: { day: 31, month: 2, year: null, showYear: false } })).status,
    ).toBe(400);
    expect((await patch(owner, { mood: { emoji: 'abc', text: null } })).status).toBe(400);
    expect(
      (
        await patch(owner, {
          socials: [
            { network: 'x', value: 'a' },
            { network: 'x', value: 'b' },
          ],
        })
      ).status,
    ).toBe(400);
  });

  it('sets and removes a cover photo', async () => {
    const r = await api<MyRichProfile>(h, 'PUT', '/v1/me/banner', {
      token: owner.accessToken,
      body: { image: `data:image/png;base64,${PNG.toString('base64')}` },
    });
    expect(r.status).toBe(200);
    expect(r.body.bannerUrl).toMatch(/^\/v1\/avatars\//);
    const img = await fetch(`${h.url}${r.body.bannerUrl}`);
    expect(img.status).toBe(200);
    const off = await api<MyRichProfile>(h, 'DELETE', '/v1/me/banner', {
      token: owner.accessToken,
    });
    expect(off.body.bannerUrl).toBeNull();
    expect((await fetch(`${h.url}${r.body.bannerUrl}`)).status).toBe(404);
  });

  it('uploads a whole cover picture with its framing, then repositions it without uploading', async () => {
    const up = await fetch(`${h.url}/v1/me/banner/image?x=30&y=70&zoom=1.5&fit=contain`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${owner.accessToken}`, 'content-type': 'image/png' },
      body: PNG,
    });
    expect(up.status).toBe(200);
    const mine = (await up.json()) as MyRichProfile;
    expect(mine.bannerUrl).toMatch(/^\/v1\/avatars\//);
    expect(mine.bannerFraming).toMatchObject({ x: 30, y: 70, zoom: 1.5, fit: 'contain' });
    expect(mine.bannerFraming!.width).toBeGreaterThan(0);
    const moved = await patch(owner, { bannerFraming: { x: 10, y: 20, zoom: 2, fit: 'cover' } });
    expect(moved.status).toBe(200);
    expect(moved.body.bannerUrl).toBe(mine.bannerUrl);
    expect(moved.body.bannerFraming).toMatchObject({ x: 10, y: 20, zoom: 2, fit: 'cover' });
    const seen = await view(ravi, owner.user.userId);
    expect(seen.body.bannerFraming).toMatchObject({ x: 10, fit: 'cover' });
    const junk = await fetch(`${h.url}/v1/me/banner/image`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${owner.accessToken}`, 'content-type': 'image/png' },
      body: Buffer.from('not a picture'),
    });
    expect(junk.status).toBe(400);
    const tiny = await fetch(`${h.url}/v1/me/banner/image`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${owner.accessToken}`, 'content-type': 'image/png' },
      body: pngOf(40, 40),
    });
    expect(tiny.status).toBe(400);
    const off = await api<MyRichProfile>(h, 'DELETE', '/v1/me/banner', {
      token: owner.accessToken,
    });
    expect(off.body.bannerFraming).toBeNull();
  });

  it('gives a workspace an empty followers list', async () => {
    const r = await api<{ total: number }>(h, 'GET', '/v1/profiles/me/people?kind=followers', {
      token: owner.accessToken,
    });
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(0);
  });

  it('changes the sign-in email only with the right password', async () => {
    const bad = await api(h, 'PUT', '/v1/me/email', {
      token: ravi.accessToken,
      body: { email: 'ravi.new@example.com', currentPassword: 'nope' },
    });
    expect(bad.status).toBe(400);
    const taken = await api(h, 'PUT', '/v1/me/email', {
      token: ravi.accessToken,
      body: { email: owner.user.email, currentPassword: 'temporary password 123' },
    });
    expect([400, 409]).toContain(taken.status);
    const ok = await api<MyRichProfile>(h, 'PUT', '/v1/me/email', {
      token: ravi.accessToken,
      body: { email: 'ravi.new@example.com', currentPassword: 'temporary password 123' },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.email).toBe('ravi.new@example.com');
    const login = await api(h, 'POST', '/v1/auth/login', {
      body: {
        tenantSlug: slug,
        email: 'ravi.new@example.com',
        password: 'temporary password 123',
        device: device(),
      },
    });
    expect(login.status).toBe(200);
  });
});

describe('rich profiles in SampConnect Network', () => {
  it('shows contact details to connections only and mirrors the headline to the network card', async () => {
    const signup = async (n: string) =>
      (
        await api<Session>(h, 'POST', '/v1/network/public/signup', {
          body: {
            displayName: n,
            handle: `${n.toLowerCase()}.${uuidv7().slice(-6)}`,
            email: `${n.toLowerCase()}.${uuidv7().slice(-6)}@example.com`,
            password: 'correct-horse-battery-staple',
            device: device(),
          },
        })
      ).body;
    const ava = await signup('Ava');
    const ben = await signup('Ben');
    const cara = await signup('Cara');
    const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
      token: ava.accessToken,
      body: { ...act(), toUserId: ben.user.userId, circle: 'friends' },
    });
    await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
      token: ben.accessToken,
      body: { ...act(), accept: true, circle: 'friends' },
    });
    const r = await patch(ava, { headline: 'Designer', phone: '+44 7700 900123' });
    expect(r.status).toBe(200);
    expect(r.body.phone).toBe('+447700900123');
    const benSees = await view(ben, ava.user.userId);
    expect(benSees.body).toMatchObject({
      headline: 'Designer',
      phone: '+447700900123',
      isConnection: true,
    });
    const caraSees = await view(cara, ava.user.userId);
    expect(caraSees.status).toBe(200);
    expect(caraSees.body.phone).toBeNull();
    expect(caraSees.body.hidden).toContain('contact');
    const card = await api<{ headline: string }>(h, 'GET', '/v1/network/me', {
      token: ava.accessToken,
    });
    expect(card.body.headline).toBe('Designer');

    // Counts and the lists behind them.
    const mine = await api<MyRichProfile>(h, 'GET', '/v1/me/profile/full', {
      token: ava.accessToken,
    });
    expect(mine.body.stats).toMatchObject({ connections: 1 });
    const list = await api<ProfilePeopleList>(
      h,
      'GET',
      `/v1/profiles/${ava.user.userId}/people?kind=connections`,
      { token: cara.accessToken },
    );
    expect(list.status).toBe(200);
    expect(list.body.items.map((x) => x.person.userId)).toEqual([ben.user.userId]);
    expect(list.body.items[0]!.mutual).toBe(false);
    const own = await api<ProfilePeopleList>(
      h,
      'GET',
      '/v1/profiles/me/people?kind=connections&q=zzz',
      {
        token: ava.accessToken,
      },
    );
    expect(own.body.items).toEqual([]);
    const bad = await api(h, 'GET', '/v1/profiles/me/people?kind=enemies', {
      token: ava.accessToken,
    });
    expect(bad.status).toBe(400);
  });
});
