import { deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type MyRichProfile,
  type RichProfile,
  type Session,
  type SkillEndorsement,
  type UploadTicket,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;

function png(w = 64, ht = 64): Buffer {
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
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(ht, 4);
  ihdr[8] = 8;
  const raw = Buffer.alloc((w * 3 + 1) * ht, 0x80);
  for (let y = 0; y < ht; y++) raw[y * (w * 3 + 1)] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Identity Co');
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
}, 60_000);
afterAll(async () => {
  await h?.close();
});

const patch = (s: Session, body: unknown) =>
  api<MyRichProfile>(h, 'PATCH', '/v1/me/profile/full', { token: s.accessToken, body });
const view = (viewer: Session, id: string) =>
  api<RichProfile>(h, 'GET', `/v1/profiles/${id}`, { token: viewer.accessToken });

async function uploadFile(s: Session, name: string, type: string, bytes: Buffer) {
  const t = await api<UploadTicket>(h, 'POST', '/v1/me/profile/uploads', {
    token: s.accessToken,
    body: { fileName: name, mimeType: type, sizeBytes: bytes.length },
  });
  expect(t.status).toBe(201);
  const put = await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': type },
    body: bytes,
  });
  expect(put.status).toBeLessThan(300);
  const done = await api(h, 'POST', `/v1/uploads/${t.body.uploadId}/complete`, {
    token: s.accessToken,
  });
  expect(done.status).toBe(200);
  return t.body.uploadId;
}

const project = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Project ${id}`,
  kind: 'case_study',
  status: 'completed',
  start: { year: 2023, month: 2 },
  end: { year: 2024, month: 6 },
  description: 'Rebuilt the survey pipeline.',
  role: 'Lead',
  outcomes: 'Cut fieldwork time by 30%',
  skills: ['Python'],
  links: [{ url: 'example.com/case', label: 'Case study', type: 'link' }],
  media: [],
  featured: false,
  experienceId: null,
  ...extra,
});

describe('CareerSpace and SocialSphere', () => {
  it('lands colleagues on CareerSpace by default and follows the owner’s choice', async () => {
    let seen = await view(ravi, owner.user.userId);
    expect(seen.status).toBe(200);
    expect(seen.body.identity?.landing).toBe('career');
    const r = await patch(owner, { modes: { defaultMode: 'social' } });
    expect(r.status).toBe(200);
    expect(r.body.modes.defaultMode).toBe('social');
    seen = await view(ravi, owner.user.userId);
    expect(seen.body.identity?.landing).toBe('social');
    await patch(owner, { modes: { defaultMode: 'auto' } });
  });

  it('saves the CareerSpace sections and builds the media links for visitors', async () => {
    const img = await uploadFile(owner, 'shot.png', 'image/png', png());
    const r = await patch(owner, {
      careerSummary: 'Research lead with 10 years in APAC.',
      skills: ['Python', 'Leadership', 'SQL'],
      topSkills: ['sql', 'Python'],
      skillCategories: { Python: 'technical', Leadership: 'leadership' },
      projects: [
        project('p1', {
          media: [{ attachmentId: img, kind: 'image', name: null }],
          featured: true,
        }),
      ],
      awards: [
        {
          id: 'a1',
          title: 'Researcher of the year',
          kind: 'award',
          issuer: 'MRSI',
          date: { year: 2024, month: 11 },
          description: null,
          url: null,
        },
      ],
    });
    expect(r.status).toBe(200);
    expect(r.body.sections.topSkills).toEqual(['sql', 'Python']);
    const seen = await view(ravi, owner.user.userId);
    expect(seen.body.sections.careerSummary).toBe('Research lead with 10 years in APAC.');
    expect(seen.body.sections.projects[0]?.outcomes).toBe('Cut fieldwork time by 30%');
    expect(seen.body.sections.awards).toHaveLength(1);
    const link = seen.body.media?.[img];
    expect(link?.mimeType).toBe('image/png');
    const file = await fetch(link!.url.startsWith('http') ? link!.url : h.url + link!.url);
    expect(file.status).toBe(200);
  });

  it('refuses files that are not your own profile uploads and more than 3 featured', async () => {
    const theirs = await uploadFile(ravi, 'x.png', 'image/png', png());
    const bad = await patch(owner, {
      projects: [project('p9', { media: [{ attachmentId: theirs, kind: 'image', name: null }] })],
    });
    expect(bad.status).toBe(400);
    const many = await patch(owner, {
      projects: ['a', 'b', 'c', 'd'].map((id) => project(id, { featured: true })),
    });
    expect(many.status).toBe(400);
  });

  it('hides projects and awards by their own audience', async () => {
    await patch(owner, { privacy: { projects: 'nobody', awards: 'nobody' } });
    const seen = await view(ravi, owner.user.userId);
    expect(seen.body.sections.projects).toEqual([]);
    expect(seen.body.sections.awards).toEqual([]);
    expect(seen.body.media).toEqual({});
    expect(seen.body.hidden).toEqual(expect.arrayContaining(['projects', 'awards']));
    await patch(owner, { privacy: { projects: 'everyone', awards: 'everyone' } });
  });

  it('deletes a project file when it leaves the profile', async () => {
    const mine = await api<MyRichProfile>(h, 'GET', '/v1/me/profile/full', {
      token: owner.accessToken,
    });
    const id = mine.body.sections.projects[0]!.media[0]!.attachmentId;
    const r = await patch(owner, { projects: [] });
    expect(r.status).toBe(200);
    const meta = await api<{ deletedAt?: string | null }>(h, 'GET', `/v1/attachments/${id}`, {
      token: owner.accessToken,
    });
    expect(meta.status === 404 || !!meta.body?.deletedAt).toBe(true);
  });

  it('lets colleagues endorse listed skills once, and take it back', async () => {
    const r = await api<SkillEndorsement[]>(h, 'PUT', `/v1/me/endorsements/${owner.user.userId}`, {
      token: ravi.accessToken,
      body: { skill: 'python' },
    });
    expect(r.status).toBe(200);
    const py = r.body.find((e) => e.skill === 'Python');
    expect(py).toMatchObject({ count: 1, byMe: true });
    expect(py?.people[0]?.displayName).toBe('Ravi Kumar');
    // Twice counts once.
    const again = await api<SkillEndorsement[]>(
      h,
      'PUT',
      `/v1/me/endorsements/${owner.user.userId}`,
      { token: ravi.accessToken, body: { skill: 'Python' } },
    );
    expect(again.body.find((e) => e.skill === 'Python')?.count).toBe(1);
    // Not listed / yourself.
    const missing = await api(h, 'PUT', `/v1/me/endorsements/${owner.user.userId}`, {
      token: ravi.accessToken,
      body: { skill: 'Cooking' },
    });
    expect(missing.status).toBe(404);
    const self = await api(h, 'PUT', `/v1/me/endorsements/${owner.user.userId}`, {
      token: owner.accessToken,
      body: { skill: 'Python' },
    });
    expect(self.status).toBe(400);
    const seen = await view(owner, owner.user.userId);
    expect(seen.body.endorsements?.[0]).toMatchObject({ skill: 'Python', count: 1 });
    const undo = await api<SkillEndorsement[]>(
      h,
      'DELETE',
      `/v1/me/endorsements/${owner.user.userId}/Python`,
      { token: ravi.accessToken },
    );
    expect(undo.body.find((e) => e.skill === 'Python')?.count).toBe(0);
  });

  it('gives CareerSpace its own photo and goes back to the main one', async () => {
    const up = await fetch(`${h.url}/v1/me/mode-photo/career`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${owner.accessToken}`, 'content-type': 'image/png' },
      body: png(),
    });
    expect(up.status).toBe(200);
    const mine = (await up.json()) as MyRichProfile;
    expect(mine.modes.photo.career).toBe('own');
    const seen = await view(ravi, owner.user.userId);
    expect(seen.body.identity?.photos.career).toMatch(/^\/v1\/avatars\//);
    expect(seen.body.identity?.photos.social).toBeNull();
    const img = await fetch(h.url + seen.body.identity!.photos.career!, {
      headers: { authorization: `Bearer ${ravi.accessToken}` },
    });
    expect(img.status).toBe(200);
    const off = await api<MyRichProfile>(h, 'DELETE', '/v1/me/mode-photo/career', {
      token: owner.accessToken,
    });
    expect(off.body.modes.photo.career).toBe('main');
    expect(off.body.identity?.photos.career).toBeNull();
    const bad = await api(h, 'DELETE', '/v1/me/mode-photo/gaming', { token: owner.accessToken });
    expect(bad.status).toBe(404);
  });

  it('gives SocialSphere its own cover, link and look', async () => {
    const small = await fetch(`${h.url}/v1/me/mode-banner/social`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${owner.accessToken}`, 'content-type': 'image/png' },
      body: png(),
    });
    expect(small.status).toBe(400);
    const up = await fetch(`${h.url}/v1/me/mode-banner/social?x=0.3&y=0.6&zoom=1.2&fit=cover`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${owner.accessToken}`, 'content-type': 'image/png' },
      body: png(300, 100),
    });
    expect(up.status).toBe(200);
    expect(((await up.json()) as MyRichProfile).modes.banner.social).toBe('own');
    await patch(owner, {
      modes: {
        link: { social: { url: 'https://linktr.ee/aarav', label: 'My links' } },
        look: {
          social: {
            palette: 'candy',
            accent: '#ff0080',
            cards: 'bold',
            shape: 'pill',
            pattern: 'dots',
          },
        },
      },
    });
    const seen = await view(ravi, owner.user.userId);
    const id = seen.body.identity!;
    expect(id.banners?.social?.url).toMatch(/^\/v1\/avatars\//);
    expect(id.banners?.social?.framing).toMatchObject({ x: 0.3, y: 0.6, zoom: 1.2, width: 300 });
    expect(id.banners?.career).toBeNull();
    expect(id.links?.social).toEqual({ url: 'https://linktr.ee/aarav', label: 'My links' });
    expect(id.looks?.social.palette).toBe('candy');
    expect(id.looks?.career.palette).toBe('midnight');
    // Links follow the websites audience.
    await patch(owner, { privacy: { websites: 'nobody' } });
    expect((await view(ravi, owner.user.userId)).body.identity?.links?.social).toBeNull();
    await patch(owner, { privacy: { websites: 'everyone' } });
    const bad = await api(h, 'PATCH', '/v1/me/profile/full', {
      token: owner.accessToken,
      body: { modes: { look: { social: { palette: 'nope' } } } },
    });
    expect(bad.status).toBe(400);
    const off = await api<MyRichProfile>(h, 'DELETE', '/v1/me/mode-banner/social', {
      token: owner.accessToken,
    });
    expect(off.body.modes.banner.social).toBe('main');
    expect(off.body.identity?.banners?.social).toBeNull();
  });
});
