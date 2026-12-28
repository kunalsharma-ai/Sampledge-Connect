import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cardText,
  creativeOf,
  uuidv7,
  type AppearanceState,
  type Conversation,
  type SendMessageAck,
  type Session,
} from '@sampledge/contracts';
import { buildCard } from '@sampledge/contracts/card-studio';
import { buildHtmlCard } from '@sampledge/contracts/html-studio';
import {
  api,
  connect,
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
  });

  it('refuses files that only pretend to be pictures, and links it did not give out', async () => {
    const fake = await upload(Buffer.from('<svg onload="alert(1)">not a picture</svg>'));
    expect(fake.status).toBe(400);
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
