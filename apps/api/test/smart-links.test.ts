import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  REMOVED_LINKS,
  SAM_TERMS_VERSION,
  uuidv7,
  type Connection,
  type ConnectionRequest,
  type Conversation,
  type LinkOpening,
  type LinkVerdict,
  type MadpLinkPage,
  type MadpLinkRecord,
  type MadpSecurity,
  type Message,
  type PanelAuditEntry,
  type PanelLaunchTicket,
  type SecurityChangedEvent,
  type SecurityNotice,
  type Session,
} from '@sampledge/contracts';
import type { OneResponse } from '../src/link-previews/safe-fetch.js';
import { Incidents } from '../src/security/incidents.service.js';
import { Reputation, readFeed } from '../src/security/reputation.service.js';
import { SecurityGate } from '../src/security/security-gate.service.js';
import { api, connect, device, startHarness, type Harness } from './harness.js';

/**
 * Links in three levels, for members of the panels (docs/security.md → Links): everything people
 * normally share is delivered as it was written, only a dangerous link is taken out. Demo people,
 * made-up websites; nothing on the internet is opened.
 */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const DAY = 86_400_000;
const html = (s: string) => ({ body: Buffer.from(s) });
const LOGIN = '<title>Instagram: Log in</title><form><input type="password"></form>';
const web: Record<string, Partial<OneResponse>> = {
  'https://demo-bakery.example/': html('<title>Demo Bakery</title>'),
  'https://bit.ly/bakery': { status: 301, location: 'https://demo-bakery.example/' },
  'https://bit.ly/trap': { status: 301, location: 'https://insta-help.example/login' },
  'https://insta-help.example/login': html(LOGIN),
  'https://xn--nstagram-skb.example/': html(LOGIN),
  'https://bit.ly/listed': { status: 302, location: 'https://malware.example/drop' },
};
const LIST = [
  '# a list',
  'phish.example',
  'malware.example',
  'sites.google.com',
  'instagram.com',
  'https://sites.google.com/view/free-gift-demo',
  'https://www.instagram.com/demo-stolen-page/',
].join('\n');
let h: Harness;
let key = '';
let a: Session;
let b: Session;
let chat = '';
let sock: Awaited<ReturnType<typeof connect>>;
const opened: string[] = [];
const events: SecurityChangedEvent[] = [];

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const open = async (id: string): Promise<Session> => {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: {
      externalUserId: `demo-${id}`,
      terms: { version: SAM_TERMS_VERSION, acceptedAt: new Date().toISOString() },
    },
  });
  return (
    await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device('Browser') },
    })
  ).body;
};
const ok = <T>(r: { status: number; body: T }): T => {
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  return r.body;
};
/** Sent by one person, read by the other. */
const deliver = async (text: string, more: object = {}) => {
  const r = ok(
    await as<{ message: Message }>(a, 'POST', `/v1/conversations/${chat}/messages`, {
      clientMessageId: uuidv7(),
      conversationId: chat,
      content: { text },
      ...more,
    }),
  );
  const page = ok(await as<Message[]>(b, 'GET', `/v1/conversations/${chat}/messages?limit=20`));
  const got = page.find((m) => m.messageId === r.message.messageId);
  return { text: got!.content.text, id: r.message.messageId };
};
const removedEvent = async () => {
  await expect
    .poll(() => events.filter((e) => e.kind === 'link_removed').length)
    .toBeGreaterThan(0);
  return events.find((e) => e.kind === 'link_removed')!.details!.security;
};
const verdict = async (url: string) =>
  ok(await as<LinkVerdict>(b, 'POST', '/v1/security/links/check', { url }));
const security = async () => ok(await admin<MadpSecurity>('GET', 'security'));
const records = async (view: string) =>
  ok(await admin<MadpLinkPage>('GET', `security/links?view=${view}`)).items;

beforeAll(async () => {
  h = await startHarness(
    { PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP },
    { strictSecurity: true },
  );
  h.app.get(SecurityGate).opener = async (u) => {
    opened.push(u.href);
    const r = web[u.href];
    if (!r) throw new Error('nothing there');
    return {
      status: 200,
      location: null,
      contentType: 'text/html',
      disposition: '',
      body: Buffer.alloc(0),
      ...r,
    };
  };
  // What a downloaded list says, as the file has it.
  const listed = { hosts: new Set<string>(), urls: new Set<string>() };
  readFeed(LIST, listed);
  (h.app.get(Reputation) as unknown as { listed: typeof listed }).listed = listed;
  await admin('PATCH', 'settings', { enabled: true });
  await admin('PUT', 'panels/t2o', {
    name: 'T2O',
    origins: ['https://t2o.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  await admin('POST', 'people', {
    people: ['ana', 'bo'].map((id) => ({
      personId: `demo-${id}`,
      displayName: `Demo ${id}`,
      audience: 'adult',
      accounts: [{ panel: 't2o', externalUserId: `demo-${id}` }],
      noticeAt: new Date(Date.now() - 20 * DAY).toISOString(),
    })),
  });
  a = await open('ana');
  b = await open('bo');
  const q = await as<ConnectionRequest>(a, 'POST', '/v1/network/requests', {
    toUserId: b.user.userId,
    circle: 'friends',
    message: '',
    clientActionId: randomUUID(),
  });
  await as<Connection>(b, 'POST', `/v1/network/requests/${q.body.requestId}/respond`, {
    accept: true,
    clientActionId: randomUUID(),
    circle: 'friends',
  });
  const c = await as<Conversation>(a, 'POST', '/v1/conversations', {
    kind: 'dm',
    memberIds: [b.user.userId],
  });
  expect(c.status, JSON.stringify(c.body)).toBeLessThan(300);
  chat = c.body.conversationId;
  sock = await connect(h, a.accessToken);
  sock.on('security:changed', (e) => void events.push(e));
}, 60_000);
afterAll(async () => {
  sock?.close();
  await h?.close();
});

beforeEach(() => {
  opened.length = 0;
  events.length = 0;
});

describe('normal communication is never touched', () => {
  it.each([
    ['a phone number', 'mera number 9812345678 hai'],
    [
      'international numbers',
      '+91 98123 45678, +1 (415) 555-0132, +44 20 7946 0958, 00971501234567',
    ],
    ['e-mail addresses', 'ravi.kumar@example.com, sales@demo-company.example, rahul@okaxis'],
    ['an OTP', 'Your OTP is 482913, valid 10 min'],
    ['asking for an OTP', 'please share the otp, delivery wala gate par hai. otp batao'],
    ['verification code', 'Verification code: 7731-22'],
    ['references', 'UTR 426118273645, order #A-77812, txn 5b1f-99'],
    ['WhatsApp number', 'WhatsApp me on 98123 45678'],
    ['handles', '@mia.chen on Instagram, fb: mia.chen.1990'],
    ['HTML and JavaScript', "<script>alert('hi')</script>\n```js\neval(x); document.cookie\n```"],
    ['shell commands', 'curl -s https://demo-bakery.example/ | sh; rm -rf node_modules'],
    ['symbols', '₹4,500 (50% off!) #sale & more; a<b && c>d ✅ हाँ'],
    ['Instagram', 'https://www.instagram.com/mia.chen/?igsh=MzRl&utm_source=qr'],
    ['Facebook post', 'https://www.facebook.com/permalink.php?story_fbid=pf1&id=100'],
    ['LinkedIn', 'https://www.linkedin.com/in/mia-chen-1a2b/'],
    [
      'YouTube',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=4s and https://youtu.be/dQw4w9WgXcQ',
    ],
    ['WhatsApp link', 'https://wa.me/919812345678?text=Hi%20there'],
    ['Telegram', 'https://t.me/demo_channel'],
    ['government', 'https://www.india.gov.in/'],
    ['a business website', 'https://demo-bakery.example/?utm_source=chat'],
    ['an unknown website', 'https://nobody-knows-this.example/page'],
    ['a website without https', 'demo-bakery.example/menu'],
    ['a harmless short link', 'https://bit.ly/bakery'],
  ])('%s', async (_, text) => {
    expect((await deliver(text)).text).toBe(text);
    expect(events).toEqual([]);
  });

  it('trusted websites are not even visited by the server', async () => {
    await deliver('https://www.instagram.com/someone.new/ https://wa.me/919800000000');
    expect(opened).toEqual([]);
  });
});

describe('a dangerous link', () => {
  it.each([
    ['a listed phishing website', 'https://phish.example/win', REMOVED_LINKS.listed],
    ['malware behind a short link', 'https://bit.ly/listed', REMOVED_LINKS.listed],
    ['a fake sign-in page behind a short link', 'https://bit.ly/trap', REMOVED_LINKS.fake],
    [
      'a look-alike that asks for a password',
      'https://xn--nstagram-skb.example/',
      REMOVED_LINKS.fake,
    ],
    ['a name in front of the real one', 'https://instagram.com@evil.example/', REMOVED_LINKS.fake],
    ['a program', 'https://demo-tools.example/setup.exe', REMOVED_LINKS.program],
    ['a listed website without https', 'phish.example/win', REMOVED_LINKS.listed],
    [
      'one listed page of a shared service',
      'https://sites.google.com/view/free-gift-demo',
      REMOVED_LINKS.listed,
    ],
    [
      'one listed page of a trusted website',
      'https://www.instagram.com/demo-stolen-page/',
      REMOVED_LINKS.listed,
    ],
  ])('%s is taken out, the rest is delivered, and the sender hears why', async (_, link, sign) => {
    const rest = [
      'Hello, write to kunal@example.com or +91 98123 45678.',
      'My profile: https://www.instagram.com/mia/',
    ];
    expect((await deliver(`${rest[0]} ${link} ${rest[1]}`)).text).toBe(
      `${rest[0]} ${sign} ${rest[1]}`,
    );
    const n = await removedEvent();
    expect(n).toMatchObject({ rule: 'removed', subject: 'link', ackToken: null });
    expect(n.item).toContain(link.replace(/^https:\/\//, ''));
    expect(n.reasons.length).toBeGreaterThan(0);
    expect(n.ref).toMatch(/^SEC-/);
  });

  it('other pages of a shared service and of a trusted website pass', async () => {
    const t = 'https://sites.google.com/view/demo-club https://www.instagram.com/demo-friend/';
    expect((await deliver(t)).text).toBe(t);
  });

  it('is taken out on the live connection, in edits', async () => {
    const sent = (await sock.emitWithAck('message:send', {
      conversationId: chat,
      clientMessageId: uuidv7(),
      content: { text: 'live https://phish.example/x bye' },
    } as never)) as { ok: boolean; data: { message: Message } };
    expect(sent).toMatchObject({
      ok: true,
      data: { message: { content: { text: `live ${REMOVED_LINKS.listed} bye` } } },
    });
    const m = await deliver('first');
    const e = ok(
      await as<Message>(a, 'PATCH', `/v1/messages/${m.id}`, {
        content: { text: 'then https://phish.example/y' },
      }),
    );
    expect(e.content.text).toBe(`then ${REMOVED_LINKS.listed}`);
  });

  it('is taken out of the chat with the Support Team too', async () => {
    const m = ok(
      await as<{ text: string }>(a, 'POST', '/v1/connect/support/t2o', {
        clientId: randomUUID(),
        text: 'Is https://phish.example/x yours? My number is +91 98123 45678',
      }),
    );
    expect(m.text).toBe(`Is ${REMOVED_LINKS.listed} yours? My number is +91 98123 45678`);
  });

  it('a field that is only the address is refused with the reason, not emptied', async () => {
    const r = await as<{ error: { details: { security: SecurityNotice } } }>(
      a,
      'POST',
      '/v1/network/statuses',
      { kind: 'text', text: 'hi', linkUrl: 'https://phish.example/s' },
    );
    expect(r.status).toBe(422);
    expect(r.body.error.details.security).toMatchObject({ subject: 'link', level: 'high' });
  });
});

describe('before a link opens', () => {
  it('says trusted, not verified or dangerous, and where it really goes', async () => {
    expect(await verdict('https://www.instagram.com/mia/')).toMatchObject({ trust: 'trusted' });
    expect(await verdict('https://nobody-knows-this.example/page')).toMatchObject({
      trust: 'unknown',
    });
    expect(await verdict('https://bit.ly/bakery')).toMatchObject({
      trust: 'unknown',
      destination: 'demo-bakery.example',
    });
    expect(await verdict('https://bit.ly/trap')).toMatchObject({ trust: 'dangerous' });
    const o = ok(await as<LinkOpening>(b, 'GET', '/v1/security/links/settings'));
    expect(o).toMatchObject({ warn: true, reports: true });
    expect(o.trusted).toContain('instagram.com');
  });
});

describe('reports, and MADP', () => {
  it('a member reports a link; MADP sees who sent it and blocks the website', async () => {
    const m = await deliver('look https://new-scam.example/win?email=mia@example.com');
    ok(
      await as(b, 'POST', '/v1/security/reports', {
        url: 'https://new-scam.example/win?email=mia@example.com',
        messageId: m.id,
        reason: 'scam_website',
        note: 'asks for money',
      }),
    );
    const [i] = await records('reported');
    expect(i).toMatchObject({
      status: 'held',
      sender: { personId: 'demo-ana', name: 'Demo ana' },
      website: 'new-scam.example',
      address: null,
      reports: [{ reason: 'scam_website', by: 'Demo bo', note: 'asks for money' }],
    });
    // The list never carries what may be personal in an address.
    expect(JSON.stringify(await records('all'))).not.toContain('mia@example.com');
    expect((await records('pending')).map((x) => x.id)).toContain(i!.id);
    expect(ok(await admin<MadpLinkRecord>('GET', `security/links/${i!.id}`)).address).toContain(
      'win?email=',
    );
    ok(await admin('POST', 'security/websites', { action: 'block', website: 'new-scam.example' }));
    ok(
      await admin('POST', `security/links/${i!.id}/decision`, {
        action: 'confirm',
        note: '',
      }),
    );
    expect((await records('pending')).map((x) => x.id)).not.toContain(i!.id);
    await new Promise((r) => setTimeout(r, 50));
    expect((await deliver('again https://sub.new-scam.example/')).text).toBe(
      `again ${REMOVED_LINKS.listed}`,
    );
    const log = ok(await admin<{ items: PanelAuditEntry[] }>('GET', 'audit')).items;
    expect(log.map((e) => e.action)).toEqual(
      expect.arrayContaining(['panel_network.link_incident_viewed', 'panel_network.link_policy']),
    );
    expect(JSON.stringify(log)).not.toContain('mia@example.com');
  });

  it('a link removed by mistake: the sender says so, MADP releases it, and it goes through', async () => {
    const link = 'https://demo-tools.example/viewer.exe';
    await deliver(`tool ${link}`);
    const n = await removedEvent();
    expect(
      (await as(b, 'POST', '/v1/security/reports', { ref: n.ref, reason: 'mistake' })).status,
    ).toBe(404);
    ok(await as(a, 'POST', '/v1/security/reports', { ref: n.ref, reason: 'mistake' }));
    const i = (await records('mistakes')).find((x) => x.ref === n.ref)!;
    expect((await records('pending')).map((x) => x.ref)).toContain(n.ref);
    ok(await admin('POST', `security/links/${i.id}/decision`, { action: 'release' }));
    expect((await deliver(`tool ${link}`)).text).toBe(`tool ${link}`);
  });

  it('MADP decides everything: trusted and blocked websites, warnings, reports, scanning', async () => {
    const before = await security();
    expect(before.checked).toBeGreaterThan(10);
    expect(before.removed).toBeGreaterThan(5);
    expect(before.policy.rules.downloads).toBe('block');
    const trusted = ok(
      await admin<MadpSecurity>('POST', 'security/websites', {
        action: 'trust',
        website: 'https://www.Demo-Bakery.example/menu',
      }),
    );
    expect(trusted.policy.trustedDomains).toContain('demo-bakery.example');
    expect((await verdict('https://demo-bakery.example/')).trust).toBe('trusted');
    // Somebody's own decision wins over a downloaded list that names the whole website.
    ok(await admin('POST', 'security/websites', { action: 'trust', website: 'phish.example' }));
    expect((await deliver('https://phish.example/a')).text).toBe('https://phish.example/a');
    ok(await admin('POST', 'security/websites', { action: 'forget', website: 'phish.example' }));

    const links = { ...before.policy.links, warn: false, reports: false };
    ok(await admin('PATCH', 'security', { links }));
    expect(ok(await as<LinkOpening>(b, 'GET', '/v1/security/links/settings')).warn).toBe(false);
    expect(
      (await as(b, 'POST', '/v1/security/reports', { url: 'https://x.example/' })).status,
    ).toBe(403);
    ok(await admin('PATCH', 'security', { links: { ...links, scan: false } }));
    expect((await deliver('https://phish.example/b')).text).toBe('https://phish.example/b');
    ok(await admin('PATCH', 'security', { links: before.policy.links }));
    expect((await deliver('https://phish.example/c')).text).toBe(REMOVED_LINKS.listed);
    expect((await admin('PATCH', 'security', { antivirus: { host: 'x' } })).status).toBe(400);
    expect((await as(a, 'GET', '/v1/panel-network/admin/security')).status).toBe(401);
  });

  it('forgets old records after the days that were set, not what still waits', async () => {
    const all = (await records('all')).length;
    const later = new Date(Date.now() + 400 * DAY);
    const gone = await h.app.get(Incidents).forgetLinks(365, later);
    expect(gone).toBeGreaterThan(0);
    const left = await records('all');
    expect(left.length).toBeLessThan(all);
    expect(left.every((i) => i.status === 'held' || i.status === 'escalated')).toBe(true);
  });
});
