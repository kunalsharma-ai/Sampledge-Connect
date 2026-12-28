import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  cardText,
  creativeOf,
  uuidv7,
  type CardLink,
  type CreativeLibrary,
  type LibraryEntryList,
  type LibraryFromLink,
  type CreativeMessage,
  type OpenCard,
  type ScheduledMessage,
  type AppearanceState,
  type Conversation,
  type SendMessageAck,
  type Session,
} from '@sampledge/contracts';
import { buildCard } from '@sampledge/contracts/card-studio';
import { buildHtmlCard } from '@sampledge/contracts/html-studio';
import { CreativeLinksService } from '../src/creative/creative-links.service.js';
import { MailerService, type OutgoingMail } from '../src/mail/mailer.service.js';
import { ScheduledMessagesService } from '../src/scheduled/scheduled-messages.service.js';
import {
  api,
  connect,
  device,
  grantPlatformRole,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let dm: Conversation;

const party = {
  kind: 'emoji',
  items: [
    { e: '🥳', s: 'anim' },
    { e: '🎉', s: '3d' },
  ],
  effect: 'bounce',
};
const send = (s: Session, body: Record<string, unknown>) =>
  api<SendMessageAck>(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: uuidv7(), content: { text: '', mentions: [] }, ...body },
  });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  dm = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    })
  ).body;
});
afterAll(() => h.close());

describe('creative studio', () => {
  it('sends animated emoji live, with a plain version written by the server', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'message:new', (m) => !!creativeOf(m));
    const r = await send(owner, {
      content: { text: 'something else\nWe did it!', mentions: [] },
      creative: party,
    });
    expect(r.status).toBe(200);
    const got = await live;
    expect(creativeOf(got)).toEqual(party);
    expect(got.content.text).toBe('🥳🎉\nWe did it!');
    sock.disconnect();
  });

  it('refuses anything that is not an emoji, and mixing with other kinds', async () => {
    const bad = await send(owner, { creative: { ...party, items: [{ e: '../../etc', s: '3d' }] } });
    expect(bad.status).toBe(400);
    const both = await send(owner, { creative: party, sticker: { id: 'thanks' } });
    expect(both.status).toBe(400);
  });

  it('keeps the emoji when forwarded', async () => {
    const first = await send(owner, { creative: party });
    const r = await send(ravi, {
      forwardOf: first.body.message.messageId,
    });
    expect(r.status).toBe(200);
    expect(creativeOf(r.body.message)).toEqual(party);
  });

  it('stops when the owner switches the studio off for a member', async () => {
    const off = await api(h, 'PUT', `/v1/admin/entitlements/members/${ravi.user.userId}`, {
      token: owner.accessToken,
      body: { rules: { 'messaging.creative': { access: 'off' } } },
    });
    expect(off.status).toBe(200);
    expect((await send(ravi, { creative: party })).status).toBe(403);
    expect((await send(ravi, { content: { text: 'plain', mentions: [] } })).status).toBe(200);
  });

  it('keeps recents, favourites and collections in the synced appearance value', async () => {
    const creative = {
      recent: ['a:🥳'],
      favourites: ['3:🎉'],
      collections: [{ id: 'c1', name: 'Office', refs: ['e:👍'] }],
      tone: 0,
    };
    const r = await api<AppearanceState>(h, 'PUT', '/v1/me/appearance', {
      token: owner.accessToken,
      body: { creative },
    });
    expect(r.status).toBe(200);
    expect(r.body.appearance?.creative).toMatchObject({
      favourites: ['3:🎉'],
      collections: [{ name: 'Office' }],
    });
  });
});

// A 1 × 1 PNG.
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const upload = async (bytes: Buffer, mimeType = 'image/png') => {
  const t = await api<{ uploadId: string; uploadUrl: string }>(h, 'POST', '/v1/creative/uploads', {
    token: owner.accessToken,
    body: { fileName: 'me.png', mimeType, sizeBytes: bytes.length },
  });
  expect(t.status).toBe(200);
  await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${owner.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: new Uint8Array(bytes),
  });
  return api<{ url: string }>(h, 'POST', `/v1/creative/uploads/${t.body.uploadId}/done`, {
    token: owner.accessToken,
    body: {},
  });
};

describe('studio stickers', () => {
  const spec = {
    art: { e: '🥳', s: 'anim' },
    around: [{ e: '✨', s: '3d' }],
    caption: 'Party time!',
    style: 'pop',
    color: 'grape',
    back: 'burst',
    motion: 'dance',
  };

  it('sends a sticker with its whole recipe', async () => {
    const r = await send(owner, { creative: { kind: 'sticker', spec } });
    expect(r.status).toBe(200);
    expect(creativeOf(r.body.message)).toEqual({ kind: 'sticker', spec });
    expect(r.body.message.content.text).toBe('🥳 Party time!');
  });

  it('keeps a sticker made from a photo, and leaves it in chats after it is deleted', async () => {
    const up = await upload(png);
    expect(up.status).toBe(200);
    const data = { ...spec, art: { img: up.body.url, shape: 'circle' } };
    const saved = await api<{ id: string }>(h, 'POST', '/v1/creative/items', {
      token: owner.accessToken,
      body: { kind: 'sticker', name: 'Me', data },
    });
    expect(saved.status).toBe(200);
    expect((await send(owner, { creative: { kind: 'sticker', spec: data } })).status).toBe(200);
    // Somebody else can't see, change or delete it.
    const others = await api<{ items: unknown[] }>(h, 'GET', '/v1/creative/items', {
      token: ravi.accessToken,
    });
    expect(others.body.items).toEqual([]);
    await api(h, 'DELETE', `/v1/creative/items/${saved.body.id}`, { token: ravi.accessToken });
    const mine = () =>
      api<{ items: unknown[] }>(h, 'GET', '/v1/creative/items', { token: owner.accessToken });
    expect((await mine()).body.items).toHaveLength(1);
    await api(h, 'DELETE', `/v1/creative/items/${saved.body.id}`, { token: owner.accessToken });
    expect((await mine()).body.items).toHaveLength(0);
    const pic = await fetch(h.url + up.body.url);
    expect(pic.status).toBe(200);
    expect(pic.headers.get('content-type')).toBe('image/png');
    expect(pic.headers.get('content-security-policy')).toContain("default-src 'none'");

    // Two organizations became one (partner/org-merge.ts): the file moved, the address didn't change.
    const c = await MongoClient.connect(h.mongoUrl);
    try {
      const files = c.db(h.dbName).collection<{ _id: string; tenantId: string }>('attachments');
      const [tenantId, id] = up.body.url.split('/').at(-1)!.split('.') as [string, string];
      await files.updateOne({ _id: id }, { $set: { tenantId: 'f'.repeat(24) } });
      expect((await fetch(h.url + up.body.url)).status).toBe(200);
      await files.updateOne({ _id: id }, { $set: { tenantId } });
    } finally {
      await c.close();
    }
  });

  it('refuses files that only pretend to be pictures, and links it did not give out', async () => {
    const fake = await upload(Buffer.from('<svg onload="alert(1)">not a picture</svg>'));
    expect(fake.status).toBe(422);
    const made = `/v1/creative/media/${'a'.repeat(32)}/${'b'.repeat(24)}.${'c'.repeat(24)}`;
    const r = await send(owner, {
      creative: { kind: 'sticker', spec: { ...spec, art: { img: made, shape: 'free' } } },
    });
    expect(r.status).toBe(400);
    expect((await fetch(h.url + made)).status).toBe(404);
  });
});

describe('greeting cards', () => {
  const card = buildCard('birthday', 'modern3d', { to: 'Ravi', from: 'Asha' });
  const items = (s: Session) =>
    api<{ items: { id: string; name: string }[] }>(h, 'GET', '/v1/creative/items', {
      token: s.accessToken,
    });

  it('sends a card with its whole design and a plain text version', async () => {
    const r = await send(owner, { creative: { kind: 'card', card } });
    expect(r.status).toBe(200);
    expect(creativeOf(r.body.message)).toEqual({ kind: 'card', card });
    expect(r.body.message.content.text).toBe(cardText(card));
    expect(r.body.message.content.text).toContain('Dear Ravi');
  });

  it('keeps, changes and deletes my templates, for me alone', async () => {
    const save = (method: string, path: string, name: string, s = owner) =>
      api<{ id: string }>(h, method, path, {
        token: s.accessToken,
        body: { kind: 'card', name, data: card },
      });
    const made = await save('POST', '/v1/creative/items', 'Team birthday');
    expect(made.status).toBe(200);
    const path = `/v1/creative/items/${made.body.id}`;
    expect((await save('PUT', path, 'Stolen', ravi)).status).toBe(404);
    expect((await save('PUT', path, 'Office birthday')).status).toBe(200);
    expect((await items(owner)).body.items.map((x) => x.name)).toEqual(['Office birthday']);
    expect((await items(ravi)).body.items).toEqual([]);
    await api(h, 'DELETE', path, { token: owner.accessToken });
    expect((await items(owner)).body.items).toEqual([]);
  });

  it('refuses pictures from elsewhere and occasions the organization hid', async () => {
    const pic = (img: string) => ({
      ...card,
      opening: 'none',
      pages: [{ ...card.pages[0]!, layers: [{ k: 'pic', id: 'p', x: 180, y: 200, w: 120, img }] }],
    });
    const made = `/v1/creative/media/${'a'.repeat(32)}/${'b'.repeat(24)}.${'c'.repeat(24)}`;
    for (const img of ['https://evil.example/x.png', made])
      expect((await send(owner, { creative: { kind: 'card', card: pic(img) } })).status).toBe(400);
    const up = await upload(png);
    expect((await send(owner, { creative: { kind: 'card', card: pic(up.body.url) } })).status).toBe(
      200,
    );

    const policy = (hiddenCategories: string[]) =>
      api(h, 'PUT', '/v1/admin/greetings', {
        token: owner.accessToken,
        body: { enabled: true, hiddenCategories },
      });
    expect((await policy(['life'])).status).toBe(200);
    expect((await send(owner, { creative: { kind: 'card', card } })).status).toBe(400);
    await policy([]);
  });
});

describe('HTML cards', () => {
  const card = buildHtmlCard('diwali', 'banner', { to: 'Ravi', from: 'Asha' });

  it('cleans the HTML itself, whatever the app sent', async () => {
    const html = `${card.html}<script>alert(1)</script><img src="https://evil.example/x.png"><a href="https://evil.example" onclick="x()">Win</a>`;
    const r = await send(owner, { creative: { kind: 'html', card: { ...card, html } } });
    expect(r.status).toBe(200);
    const got = creativeOf(r.body.message);
    if (got?.kind !== 'html') throw new Error('not an HTML card');
    expect(got.card.html).not.toMatch(/script|evil\.example|onclick/);
    expect(got.card.html).toContain('Win');
    expect(r.body.message.content.text).toContain('Dear Ravi,');
    const kept = await api<{ id: string; data: { html: string } }>(
      h,
      'POST',
      '/v1/creative/items',
      { token: owner.accessToken, body: { kind: 'html', name: 'Mine', data: { ...card, html } } },
    );
    expect(kept.status).toBe(200);
    expect(kept.body.data.html).toBe(got.card.html);
    await api(h, 'DELETE', `/v1/creative/items/${kept.body.id}`, { token: owner.accessToken });
  });

  it('refuses HTML with nothing safe in it, and pictures the studio did not store', async () => {
    const nothing = { ...card, html: '<script>alert(1)</script>' };
    expect((await send(owner, { creative: { kind: 'html', card: nothing } })).status).toBe(400);
    const made = `/v1/creative/media/${'a'.repeat(32)}/${'b'.repeat(24)}.${'c'.repeat(24)}`;
    const html = `<p>Hi</p><img src="${made}">`;
    expect(
      (await send(owner, { creative: { kind: 'html', card: { ...card, html } } })).status,
    ).toBe(400);
  });
});

describe('sending cards', () => {
  const card = buildCard('birthday', 'modern3d', { to: 'Ravi', from: 'Asha' });
  const creative = { kind: 'card', card } as CreativeMessage;
  const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
    api<T>(h, method, path, { token: s.accessToken, ...(body ? { body } : {}) });
  const open = (code: string) => api<OpenCard>(h, 'GET', `/v1/creative/open/${code}`);

  it('sends a scheduled card with its whole design', async () => {
    const r = await as<ScheduledMessage>(
      owner,
      'POST',
      `/v1/conversations/${dm.conversationId}/scheduled-messages`,
      {
        clientMessageId: uuidv7(),
        content: { text: 'card', mentions: [] },
        creative,
        sendAt: new Date(Date.now() + 120_000).toISOString(),
      },
    );
    expect(r.status).toBe(200);
    expect(r.body.content.text).toBe(cardText(card));
    const words = { content: { text: 'changed', mentions: [] } };
    expect(
      (await as(owner, 'PATCH', `/v1/scheduled-messages/${r.body.scheduledId}`, words)).status,
    ).toBe(400);
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'message:new', (m) => !!creativeOf(m));
    expect(await h.app.get(ScheduledMessagesService).sendDue(new Date(Date.now() + 130_000))).toBe(
      1,
    );
    expect(creativeOf(await live)).toEqual({ kind: 'card', card });
    sock.disconnect();
  });

  it('opens a shared card for anyone until it is turned off', async () => {
    const up = await upload(png);
    const made = await as<CardLink>(owner, 'POST', '/v1/creative/links', {
      creative,
      picture: up.body.url,
      days: 30,
    });
    expect(made.status).toBe(200);
    const got = await open(made.body.code);
    expect(got.body).toEqual({ creative: { kind: 'card', card }, picture: up.body.url });
    const list = (s: Session) => as<{ links: CardLink[] }>(s, 'GET', '/v1/creative/links');
    expect((await list(owner)).body.links[0]).toMatchObject({ views: 1, open: true });
    expect((await list(ravi)).body.links).toEqual([]);
    await as(ravi, 'DELETE', `/v1/creative/links/${made.body.code}`);
    expect((await open(made.body.code)).status).toBe(200);
    await as(owner, 'DELETE', `/v1/creative/links/${made.body.code}`);
    expect((await open(made.body.code)).status).toBe(404);
    expect((await open('../../etc/passwd')).status).toBe(404);
  });

  it('emails each person their own card, once, now or later', async () => {
    const mailer = h.app.get(MailerService);
    const mails: OutgoingMail[] = [];
    const on = vi.spyOn(mailer, 'enabled').mockResolvedValue(true);
    const send = vi.spyOn(mailer, 'send').mockImplementation(async (_t, m) => void mails.push(m));
    const body = {
      creative,
      batchId: crypto.randomUUID(),
      people: [
        { name: 'Meera', email: 'meera@example.com' },
        { name: 'Joy <b>', email: 'joy@example.com' },
      ],
      note: 'See you <soon>',
    };
    const r = await as<{ sent: CardLink[] }>(owner, 'POST', '/v1/creative/emails', body);
    expect(r.status).toBe(200);
    expect(r.body.sent.map((x) => x.email?.status)).toEqual(['sent', 'sent']);
    await as(owner, 'POST', '/v1/creative/emails', body);
    expect(mails.map((m) => m.to.email).sort()).toEqual(['joy@example.com', 'meera@example.com']);
    const hers = mails.find((m) => m.to.name === 'Meera')!;
    expect(hers.text).toContain('Dear Meera');
    expect(hers.html).toContain('See you &lt;soon&gt;');
    const code = /\/card\/([\w-]{16})"/.exec(hers.html)![1]!;
    expect((await open(code)).body.creative).toMatchObject({ card: { to: 'Meera' } });

    const later = await as<{ sent: CardLink[] }>(owner, 'POST', '/v1/creative/emails', {
      ...body,
      batchId: crypto.randomUUID(),
      sendAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    expect(mails).toHaveLength(2);
    await as(owner, 'DELETE', `/v1/creative/links/${later.body.sent[0]!.code}`);
    await h.app.get(CreativeLinksService).sendDue(new Date(Date.now() + 3700_000));
    expect(mails).toHaveLength(3);

    on.mockResolvedValue(false);
    const none = { ...body, batchId: crypto.randomUUID() };
    expect((await as(owner, 'POST', '/v1/creative/emails', none)).status).toBe(400);
    on.mockRestore();
    send.mockRestore();
  });

  it('signs only as the real organization, for the people its rules allow', async () => {
    const fake = {
      kind: 'card',
      card: { ...card, brand: { org: true, name: 'Another Bank', sign: 'Asha, Sales' } },
    };
    const mine = await send(owner, { creative: fake });
    expect(mine.status).toBe(200);
    const got = creativeOf(mine.body.message);
    const org = await as<{ brand: { name: string } }>(owner, 'GET', '/v1/creative/brand');
    expect(got?.kind === 'card' && got.card.brand).toMatchObject({
      name: org.body.brand.name,
      sign: 'Asha, Sales',
    });
    expect((await send(ravi, { creative: fake })).status).toBe(403);
    expect((await as(ravi, 'GET', '/v1/creative/brand')).body).toEqual({
      brand: null,
      own: false,
    });
    // An earlier test switched the studio off for him.
    await as(owner, 'PUT', `/v1/admin/entitlements/members/${ravi.user.userId}`, { rules: {} });
    const rule = { enabled: true, hiddenCategories: [], branding: 'everyone' };
    expect((await as(owner, 'PUT', '/v1/admin/greetings', rule)).status).toBe(200);
    const his = await send(ravi, { creative: fake });
    expect(his.body).toMatchObject({ message: { senderId: ravi.user.userId } });
  });

  it('lists cards you sent, each design once', async () => {
    await send(owner, { creative });
    const r = await as<{ cards: { creative: CreativeMessage }[] }>(
      owner,
      'GET',
      '/v1/creative/sent',
    );
    const plain = r.body.cards.filter(
      (c) => c.creative.kind === 'card' && c.creative.card.title === card.title,
    );
    expect(plain.length).toBeGreaterThan(0);
    expect(new Set(r.body.cards.map((c) => JSON.stringify(c.creative))).size).toBe(
      r.body.cards.length,
    );
  });

  it('works in a personal account, which signs with its own strip', async () => {
    const net = await as<Session>(ravi, 'POST', '/v1/network/link', { device: device() });
    expect(net.status).toBe(200);
    expect((await as(net.body, 'GET', '/v1/creative/brand')).body).toEqual({
      brand: null,
      own: true,
    });
    const brand = { org: true, name: 'Ravi Studio', color: '#aa2255', sign: 'Ravi' };
    const item = { kind: 'card', name: 'Mine', data: { ...card, brand }, draft: true };
    expect((await as(net.body, 'POST', '/v1/creative/items', item)).status).toBe(200);
    const made = await as<CardLink>(net.body, 'POST', '/v1/creative/links', {
      creative: { kind: 'card', card: { ...card, brand } },
    });
    const got = (await open(made.body.code)).body.creative;
    expect(got.kind === 'card' && got.card.brand).toMatchObject({
      org: false,
      name: 'Ravi Studio',
    });
  });
});

describe('adding to the library from the Console', () => {
  const kites = {
    id: 'kite-day',
    name: 'Kite Day',
    category: 'india',
    emoji: '🪁',
    months: [1],
    titles: ['Happy Kite Day'],
    messages: [{ tone: 'warm', text: 'Fly high, {name}.' }],
    look: {
      a: '#0b3d63',
      b: '#ff8a3d',
      c: '#ffe9c9',
      art: ['🪁', '☀️', '🎉', '🌈', '✨'],
      ambient: 'fall',
      fall: ['🪁'],
      obj: 'gift',
      tune: 'none',
    },
  };
  const at = '/v1/platform/creative-library';
  let staff: Session;
  const console_ = <T>(method: string, path: string, body?: unknown) =>
    api<T>(h, method, `${at}${path}`, { token: staff.accessToken, body });
  const library = async () =>
    (await api<CreativeLibrary>(h, 'GET', '/v1/creative/library', { token: ravi.accessToken }))
      .body;
  const card = () => ({
    ...buildCard('diwali', 'minimalist'),
    title: 'Kites',
    occasion: 'kite-day',
  });
  beforeAll(async () => {
    staff = (await registerTenant(h, 'SampConnect HQ')).session;
    await grantPlatformRole(h, staff, 'admin');
  });

  it('is for the Console only', async () => {
    const asOwner = { token: owner.accessToken };
    expect((await api(h, 'GET', at, asOwner)).status).toBe(403);
    const body = { live: true, data: kites };
    expect((await api(h, 'PUT', `${at}/occasion/kite-day`, { ...asOwner, body })).status).toBe(403);
    expect((await api(h, 'GET', '/v1/creative/library')).status).toBe(401);
  });

  it('publishes an occasion to every open app at once, and its cards can be sent', async () => {
    const draft = await console_('PUT', '/occasion/kite-day', { live: false, data: kites });
    expect(draft.status).toBe(200);
    expect((await library()).occasions).toEqual([]);
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'creative:changed', (e) => e.scope === 'library');
    await console_('PUT', '/occasion/kite-day', { live: true, data: kites });
    await live;
    sock.disconnect();
    const now = await library();
    expect(now.occasions.map((o) => o.id)).toEqual(['kite-day']);
    expect(now.version).not.toBe('');
    const r = await send(owner, { creative: { kind: 'card', card: card() } });
    expect(r.status).toBe(200);
    expect(r.body.message.content.text).toContain('🪁');
  });

  it('keeps to what an organization hides', async () => {
    const policy = (hiddenCategories: string[]) =>
      api(h, 'PUT', '/v1/admin/greetings', {
        token: owner.accessToken,
        body: { enabled: true, hiddenCategories, branding: 'admins' },
      });
    expect((await policy(['india'])).status).toBe(200);
    expect((await send(owner, { creative: { kind: 'card', card: card() } })).status).toBe(400);
    expect((await policy([])).status).toBe(200);
  });

  it('refuses a built-in name, a broken look and a design without an occasion', async () => {
    const save = async (path: string, data: unknown) =>
      (await console_('PUT', path, { live: true, data })).status;
    expect(await save('/occasion/diwali', { ...kites, id: 'diwali' })).toBe(400);
    expect(await save('/occasion/other', kites)).toBe(400);
    const look = { ...kites.look, a: 'red;background:url(//x)' };
    expect(await save('/occasion/bad', { ...kites, id: 'bad', look })).toBe(400);
    const creative = { kind: 'card', card: card() };
    expect(
      await save('/design/one', { id: 'one', name: 'One', occasionId: 'nowhere', creative }),
    ).toBe(400);
  });

  it('adds a design from a share link, cleaned and without the names', async () => {
    const made = buildHtmlCard('diwali', 'letter', { to: 'Asha', from: 'Ravi' });
    const link = await api<CardLink>(h, 'POST', '/v1/creative/links', {
      token: ravi.accessToken,
      body: { creative: { kind: 'html', card: made } },
    });
    const from = await console_<LibraryFromLink>(
      'GET',
      `/from-link?link=${encodeURIComponent(`https://x.test/card/${link.body.code}?a=1`)}`,
    );
    expect(from.status).toBe(200);
    const creative = from.body.creative as Extract<CreativeMessage, { kind: 'html' }>;
    creative.card.html += '<script>alert(1)</script><img src="https://evil.test/x.png">';
    const saved = await console_<LibraryEntryList>('PUT', '/design/lamps', {
      live: true,
      data: { id: 'lamps', name: 'Lamps', occasionId: 'kite-day', creative },
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const [d] = (await library()).designs;
    expect(d).toMatchObject({
      id: 'lamps',
      creative: { card: { occasion: 'kite-day', to: '', from: '' } },
    });
    expect(JSON.stringify(d)).not.toMatch(/script|evil/);
  });

  it('takes an occasion away with its designs, but saved cards still go out', async () => {
    const r = await console_<LibraryEntryList>('DELETE', '/occasion/kite-day');
    expect(r.body.entries.map((e) => e.data.id)).toEqual(['lamps']);
    expect(await library()).toMatchObject({ occasions: [], designs: [] });
    expect((await send(owner, { creative: { kind: 'card', card: card() } })).status).toBe(200);
  });

  it('keeps its own copy of a sticker picture', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const token = staff.accessToken;
    const t = await api<{ uploadId: string; uploadUrl: string }>(
      h,
      'POST',
      '/v1/creative/uploads',
      {
        token,
        body: { fileName: 'k.png', mimeType: 'image/png', sizeBytes: png.length },
      },
    );
    await fetch(`${h.url}${t.body.uploadUrl}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' },
      body: png,
    });
    const url = (
      await api<{ url: string }>(h, 'POST', `/v1/creative/uploads/${t.body.uploadId}/done`, {
        token,
        body: {},
      })
    ).body.url;
    const spec = { art: { img: url, shape: 'circle' }, caption: 'Kite' };
    const data = { id: 'kite', name: 'Kite', pack: 'Kites', spec };
    const saved = await console_('PUT', '/sticker/kite', { live: true, data });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const [s] = (await library()).stickers;
    const img = (s!.spec.art as { img: string }).img;
    expect(img).not.toBe(url);
    expect((await fetch(`${h.url}${img}`)).headers.get('content-type')).toBe('image/png');
    // Saving again keeps the copy.
    await console_('PUT', '/sticker/kite', { live: true, data: s });
    expect((await library()).stickers[0]!.spec).toEqual(s!.spec);
  });
});
