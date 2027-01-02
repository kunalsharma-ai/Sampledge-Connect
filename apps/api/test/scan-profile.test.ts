import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_QR_DESIGN,
  QR_TEMPLATES,
  uuidv7,
  type CardInsights,
  type MyCard,
  type PublicCard,
  type ScannedCard,
  type Session,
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
let ownerSocket: ClientSocket;
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Scan Profile Co');
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  ownerSocket = await connect(h, owner.accessToken);
}, 60_000);
afterAll(async () => {
  ownerSocket?.disconnect();
  await h?.close();
});

const mine = (s: Session) => api<MyCard>(h, 'GET', '/v1/me/scan-card', { token: s.accessToken });
const update = (s: Session, body: unknown) =>
  api<MyCard>(h, 'PATCH', '/v1/me/scan-card', { token: s.accessToken, body });
const pub = async (code: string, s?: string, headers: Record<string, string> = {}) => {
  const res = await fetch(`${h.url}/v1/scan/public/${code}${s ? `?s=${s}` : ''}`, { headers });
  const text = await res.text();
  return {
    status: res.status,
    body: JSON.parse(text) as PublicCard & { error?: { details?: { reason: string } } },
  };
};

describe('your card', () => {
  it('is made on first use with a stable code, the default design and a QR link', async () => {
    const a = await mine(owner);
    expect(a.status).toBe(200);
    expect(a.body.code).toMatch(/^[a-z2-9]{10}$/);
    expect(a.body.url.endsWith(`/p/${a.body.code}`)).toBe(true);
    expect(a.body.qrUrl).toBe(`${a.body.url}?s=q`);
    expect(a.body.settings.design.templateId).toBe(DEFAULT_QR_DESIGN.templateId);
    expect(a.body.settings.show.email).toBe(false);
    const b = await mine(owner);
    expect(b.body.code).toBe(a.body.code);
  });

  it('keeps the link when the design or the profile changes, and syncs live', async () => {
    const before = await mine(owner);
    const live = nextEvent(ownerSocket, 'scan-profile:changed', (e) => e.area === 'card');
    const r = await update(owner, {
      design: QR_TEMPLATES.find((t) => t.id === 'sunset')!.design,
      message: 'Scan me to connect',
    });
    expect(r.status).toBe(200);
    await live;
    expect(r.body.code).toBe(before.body.code);
    expect(r.body.settings.design.templateId).toBe('sunset');
    expect(r.body.revision).toBeGreaterThan(before.body.revision);
    await api(h, 'PATCH', '/v1/me/profile/full', {
      token: owner.accessToken,
      body: { headline: 'Research Director' },
    });
    const after = await mine(owner);
    expect(after.body.code).toBe(before.body.code);
    expect(after.body.preview.headline).toBe('Research Director');
  });

  it('refuses designs that would not scan', async () => {
    const d = {
      ...QR_TEMPLATES[4]!.design,
      code: { type: 'solid', colors: ['#EEEEEE', '#EEEEEE'], angle: 0 },
    };
    const r = await update(owner, { design: d });
    expect(r.status).toBe(400);
  });

  it('puts the photo in the centre of the code as a data URL', async () => {
    await api(h, 'PUT', '/v1/me/avatar', { token: owner.accessToken, body: { image: PNG } });
    const r = await mine(owner);
    expect(r.body.photoDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(r.body.preview.avatarUrl).toMatch(/^\/v1\/avatars\//);
  });
});

describe('the public card', () => {
  it('shows only what the owner switched on and never "Only me" parts', async () => {
    const code = (await mine(owner)).body.code;
    await api(h, 'PATCH', '/v1/me/profile/full', {
      token: owner.accessToken,
      body: { phone: '+44 7700 900123', location: 'London', privacy: { location: 'nobody' } },
    });
    let r = await pub(code, 'l');
    expect(r.status).toBe(200);
    expect(r.body.displayName).toBeTruthy();
    expect(r.body.headline).toBe('Research Director');
    expect(r.body.organizationName).toBe('Scan Profile Co');
    expect(r.body.email).toBeNull();
    expect(r.body.phone).toBeNull();
    expect(r.body.location).toBeNull();
    await update(owner, { show: { email: true, phone: true, location: true } });
    r = await pub(code, 'l');
    expect(r.body.email).toBe(owner.user.email);
    expect(r.body.phone).toBeTruthy();
    expect(r.body.location).toBeNull(); // privacy "Only me" wins
    expect(r.body).not.toHaveProperty('viewer');
  });

  it('can be turned off, limited to signed-in people, and the link changed', async () => {
    const code = (await mine(owner)).body.code;
    await update(owner, { active: false });
    let r = await pub(code);
    expect(r.status).toBe(404);
    expect(r.body.error?.details?.reason).toBe('inactive');
    await update(owner, { active: true, access: 'signed_in' });
    r = await pub(code);
    expect(r.body.error?.details?.reason).toBe('sign_in');
    const inApp = await api<PublicCard>(h, 'GET', `/v1/scan/cards/${code}`, {
      token: ravi.accessToken,
    });
    expect(inApp.status).toBe(200);
    await update(owner, { access: 'everyone' });
    const fresh = await api<MyCard>(h, 'POST', '/v1/me/scan-card/link', {
      token: owner.accessToken,
    });
    expect(fresh.body.code).not.toBe(code);
    expect((await pub(code)).status).toBe(404);
    expect((await pub(fresh.body.code)).status).toBe(200);
    expect((await pub('not-a-code')).status).toBe(404);
  });

  it('gives a vCard with the shown details', async () => {
    const code = (await mine(owner)).body.code;
    const res = await fetch(`${h.url}/v1/scan/public/${code}/vcard`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/vcard');
    expect(res.headers.get('content-disposition')).toContain('.vcf');
    const text = await res.text();
    expect(text).toContain('BEGIN:VCARD');
    expect(text).toContain(`EMAIL;TYPE=INTERNET:${owner.user.email}`);
    expect(text).toContain('ORG:Scan Profile Co');
    expect(text).toContain('PHOTO;ENCODING=b;TYPE=PNG:');
  });
});

describe('scanning in the app and history', () => {
  it('opens a colleague card with Message, keeps it in history and saves it on all devices', async () => {
    const code = (await mine(owner)).body.code;
    const ravi2 = await connect(h, ravi.accessToken);
    try {
      const live = nextEvent(ravi2, 'scan-profile:changed', (e) => e.area === 'scanned');
      const r = await api<PublicCard>(h, 'GET', `/v1/scan/cards/${code.toUpperCase()}`, {
        token: ravi.accessToken,
      });
      expect(r.status).toBe(200);
      expect(r.body.viewer).toMatchObject({
        isSelf: false,
        sameWorkspaceUserId: owner.user.userId,
        saved: false,
      });
      await live;
      const list = await api<{ items: ScannedCard[] }>(h, 'GET', '/v1/me/scanned', {
        token: ravi.accessToken,
      });
      expect(list.body.items.find((i) => i.code === code)).toMatchObject({
        saved: false,
        count: 1,
      });
      const saved = await api<{ items: ScannedCard[] }>(h, 'PUT', `/v1/me/scanned/${code}`, {
        token: ravi.accessToken,
        body: { saved: true },
      });
      expect(saved.body.items[0]).toMatchObject({ code, saved: true });
      const again = await api<PublicCard>(h, 'GET', `/v1/scan/cards/${code}`, {
        token: ravi.accessToken,
      });
      expect(again.body.viewer?.saved).toBe(true);
      expect(
        (await api(h, 'DELETE', `/v1/me/scanned/${code}`, { token: ravi.accessToken })).status,
      ).toBe(204);
      const empty = await api<{ items: ScannedCard[] }>(h, 'GET', '/v1/me/scanned', {
        token: ravi.accessToken,
      });
      expect(empty.body.items.some((i) => i.code === code)).toBe(false);
    } finally {
      ravi2.disconnect();
    }
  });

  it('hides the card from people the owner hid their profile from', async () => {
    const code = (await mine(owner)).body.code;
    await api(h, 'PATCH', '/v1/me/profile/full', {
      token: owner.accessToken,
      body: { visibility: { hiddenFromUserIds: [ravi.user.userId] } },
    });
    const r = await api<{ error: { details: { reason: string } } }>(
      h,
      'GET',
      `/v1/scan/cards/${code}`,
      {
        token: ravi.accessToken,
      },
    );
    expect(r.status).toBe(404);
    expect(r.body.error.details.reason).toBe('hidden');
    await api(h, 'PATCH', '/v1/me/profile/full', {
      token: owner.accessToken,
      body: { visibility: { hiddenFromUserIds: [] } },
    });
  });
});

describe('insights', () => {
  it('counts scans, link visits, unique visitors, shares and saved contacts, without bots', async () => {
    const code = (await mine(owner)).body.code;
    await api(h, 'DELETE', '/v1/me/scan-card/insights', { token: owner.accessToken });
    const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148';
    await pub(code, 'q', {
      'user-agent': phone,
      'x-visitor-id': 'visitor-aaaa-1111',
      'accept-language': 'en-IN,en;q=0.9',
    });
    await pub(code, 'q', { 'user-agent': phone, 'x-visitor-id': 'visitor-aaaa-1111' });
    await pub(code, 'l', {
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'x-visitor-id': 'visitor-bbbb-2222',
      'cf-ipcountry': 'GB',
    });
    await pub(code, 'l', { 'user-agent': 'LinkedInBot/1.0' });
    await pub(code, 'm', { 'user-agent': phone });
    await pub(code, 'l', { 'user-agent': phone, dnt: '1' });
    await api(h, 'GET', `/v1/scan/cards/${code}`, { token: ravi.accessToken });
    for (const channel of ['whatsapp', 'linkedin', 'whatsapp'])
      await api(h, 'POST', '/v1/me/scan-card/shares', {
        token: owner.accessToken,
        body: { channel },
      });
    expect(
      (
        await api(h, 'POST', '/v1/me/scan-card/shares', {
          token: owner.accessToken,
          body: { channel: 'myspace' },
        })
      ).status,
    ).toBe(400);
    await fetch(`${h.url}/v1/scan/public/${code}/vcard`, { headers: { 'user-agent': phone } });

    const r = await api<CardInsights>(h, 'GET', '/v1/me/scan-card/insights?range=30d', {
      token: owner.accessToken,
    });
    expect(r.status).toBe(200);
    expect(r.body.totals).toEqual({
      scans: 3, // two QR visits + one in-app scan
      linkVisits: 2, // the bot and the metadata fetch are not counted
      visits: 5,
      uniqueVisitors: 3, // the DNT visit has no visitor id
      shares: 3,
      contactsSaved: 1,
    });
    expect(r.body.shares[0]).toEqual({ channel: 'whatsapp', count: 2 });
    expect(r.body.devices.find((d) => d.device === 'mobile')?.count).toBe(2);
    expect(r.body.regions).toEqual(
      expect.arrayContaining([
        { region: 'IN', count: 1 },
        { region: 'GB', count: 1 },
      ]),
    );
    expect(r.body.series).toHaveLength(30);
    expect(r.body.series.at(-1)!.scans + r.body.series.at(-1)!.link).toBe(5);
    expect(r.body.months).toHaveLength(12);
    expect(r.body.recent.length).toBeGreaterThan(0);
  });

  it('stops counting when the owner turns insights off', async () => {
    const code = (await mine(owner)).body.code;
    await update(owner, { insights: false });
    const before = (
      await api<CardInsights>(h, 'GET', '/v1/me/scan-card/insights', { token: owner.accessToken })
    ).body.totals.visits;
    await pub(code, 'q');
    const after = (
      await api<CardInsights>(h, 'GET', '/v1/me/scan-card/insights', { token: owner.accessToken })
    ).body.totals.visits;
    expect(after).toBe(before);
    await update(owner, { insights: true });
  });
});

describe('SampConnect Network accounts', () => {
  it('have their own card with Connect ID; network blocks hide it', async () => {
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
    const card = await mine(ava);
    expect(card.status).toBe(200);
    expect(card.body.preview.kind).toBe('personal');
    expect(card.body.preview.handle).toMatch(/^ava\./);
    expect(card.body.preview.networkUserId).toBe(ava.user.userId);
    const seen = await api<PublicCard>(h, 'GET', `/v1/scan/cards/${card.body.code}`, {
      token: ben.accessToken,
    });
    expect(seen.status).toBe(200);
    expect(seen.body.viewer).toMatchObject({ connected: false, sameWorkspaceUserId: null });
    // A work account can open a personal card too (any space).
    expect(
      (await api(h, 'GET', `/v1/scan/cards/${card.body.code}`, { token: ravi.accessToken })).status,
    ).toBe(200);
    const b = await api(h, 'PUT', `/v1/network/blocks/${ben.user.userId}`, {
      token: ava.accessToken,
      body: {},
    });
    expect(b.status).toBeLessThan(300);
    const blocked = await api(h, 'GET', `/v1/scan/cards/${card.body.code}`, {
      token: ben.accessToken,
    });
    expect(blocked.status).toBe(404);
    await update(ava, { show: { connectId: false } });
    expect((await pub(card.body.code)).body.handle).toBeNull();
  });
});
