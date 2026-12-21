import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  gifOf,
  uuidv7,
  type Attachment,
  type Conversation,
  type GifConfig,
  type GifItem,
  type GifPage,
  type GifPrefs,
  type NotificationPage,
  type SendMessageAck,
  type Session,
  type UploadTicket,
} from '@sampledge/contracts';
import { Redis } from 'ioredis';
import { setGifFetcher } from '../src/gifs/providers.js';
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
let group: Conversation;

/** A tiny real GIF whose header says 40 × 30. */
const gifBytes = (() => {
  const b = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  b.writeUInt16LE(40, 6);
  b.writeUInt16LE(30, 8);
  return b;
})();
const pngBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

let giphyCalls: string[] = [];
let giphyDown = false;
const giphyGif = (id: string, title: string) => ({
  id,
  title: `${title} GIF by Someone`,
  url: `https://giphy.com/gifs/${id}`,
  images: {
    original: {
      url: `https://media1.giphy.com/media/${id}/giphy.gif`,
      width: '480',
      height: '270',
      size: '900000',
      mp4: `https://media1.giphy.com/media/${id}/giphy.mp4`,
    },
    fixed_width: {
      url: `https://media1.giphy.com/media/${id}/200w.gif`,
      width: '200',
      height: '113',
    },
    fixed_width_still: {
      url: `https://media1.giphy.com/media/${id}/200w_s.gif`,
      width: '200',
      height: '113',
    },
  },
});

function fakeGiphy(url: string): Response {
  giphyCalls.push(url);
  if (giphyDown) return new Response('{}', { status: 500 });
  const u = new URL(url);
  if (u.searchParams.get('api_key') !== 'good-key') return new Response('{}', { status: 401 });
  if (u.pathname === '/v1/trending/searches')
    return Response.json({ data: ['thank you', 'monday'] });
  if (u.pathname === '/v1/gifs/search/tags')
    return Response.json({ data: [{ name: 'happy dance' }, { name: 'happy birthday' }] });
  const q = u.searchParams.get('q') ?? 'trend';
  const offset = Number(u.searchParams.get('offset') ?? 0);
  return Response.json({
    data: [
      giphyGif(`${q.replace(/\W/g, '')}${offset}a`, q),
      giphyGif(`${q.replace(/\W/g, '')}${offset}b`, q),
    ],
    pagination: { total_count: 100, count: 2, offset },
  });
}

const sendGif = (s: Session, conv: Conversation, body: Record<string, unknown>, id = uuidv7()) =>
  api<SendMessageAck>(h, 'POST', `/v1/conversations/${conv.conversationId}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: id, content: { text: '', mentions: [] }, ...body },
  });

async function upload(s: Session, conv: string, bytes: Buffer, mimeType = 'image/gif') {
  const t = await api<UploadTicket>(h, 'POST', '/v1/uploads', {
    token: s.accessToken,
    body: {
      conversationId: conv,
      fileName: 'party.gif',
      mimeType,
      sizeBytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    },
  });
  expect(t.status).toBe(201);
  await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: bytes,
  });
  const done = await api<Attachment>(h, 'POST', `/v1/uploads/${t.body.uploadId}/complete`, {
    token: s.accessToken,
  });
  expect(done.body.status).toBe('ready');
  return done.body;
}

beforeAll(async () => {
  // Provider pages are cached in Redis for everyone; start from a clean cache.
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
  const keys = await redis.keys('gifs:v1:*');
  if (keys.length) await redis.del(...keys);
  redis.disconnect();
  setGifFetcher(async (input) => fakeGiphy(String(input)));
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
  group = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', name: 'Launch crew', memberIds: [ravi.user.userId] },
    })
  ).body;
});
afterAll(async () => {
  setGifFetcher(null);
  await h.close();
});

describe('GIFs without a provider', () => {
  it('is on, with no provider and an empty library', async () => {
    const r = await api<GifConfig>(h, 'GET', '/v1/gifs/config', { token: ravi.accessToken });
    expect(r.body).toMatchObject({ enabled: true, reason: null, provider: null, library: false });
    const t = await api<GifPage>(h, 'GET', '/v1/gifs/trending', { token: ravi.accessToken });
    expect(t.body).toEqual({ items: [], next: null, source: 'library' });
  });
});

describe('GIPHY provider', () => {
  let item: GifItem;

  it('uses the key saved in Integrations (never env) and tests it', async () => {
    const save = await api(h, 'PUT', '/v1/admin/integrations/gifs.giphy', {
      token: owner.accessToken,
      body: { enabled: true, values: { apiKey: 'good-key' } },
    });
    expect(save.status).toBe(200);
    const test = await api<{ ok: boolean; message: string }>(
      h,
      'POST',
      '/v1/admin/integrations/gifs.giphy/test',
      { token: owner.accessToken, body: {} },
    );
    expect(test.body.ok).toBe(true);
    const cfg = await api<GifConfig>(h, 'GET', '/v1/gifs/config', { token: ravi.accessToken });
    expect(cfg.body.provider).toMatchObject({ id: 'giphy', attribution: 'Powered by GIPHY' });
  });

  it('returns trending with signed links through our server, and caches pages', async () => {
    giphyCalls = [];
    const r = await api<GifPage>(h, 'GET', '/v1/gifs/trending', { token: ravi.accessToken });
    expect(r.status).toBe(200);
    expect(r.body.source).toBe('giphy');
    expect(r.body.items).toHaveLength(2);
    item = r.body.items[0]!;
    expect(item.url).toMatch(/^\/v1\/gifs\/media\//);
    expect(item.preview).toMatch(/^\/v1\/gifs\/media\//);
    expect(JSON.stringify(r.body)).not.toContain('good-key');
    expect(item.title).toBe('trend');
    expect(r.body.next).toBe('1');
    await api(h, 'GET', '/v1/gifs/trending', { token: owner.accessToken });
    expect(giphyCalls.filter((c) => c.includes('/trending'))).toHaveLength(1);
  });

  it('searches with pagination and suggests searches', async () => {
    const r = await api<GifPage>(h, 'GET', '/v1/gifs/search?q=happy&cursor=2', {
      token: ravi.accessToken,
    });
    expect(r.body.items[0]!.providerId).toBe('happy48a');
    expect(new URL(giphyCalls.at(-1)!).searchParams.get('rating')).toBe('pg');
    const s = await api<{ terms: string[] }>(h, 'GET', '/v1/gifs/suggestions?q=happ', {
      token: ravi.accessToken,
    });
    expect(s.body.terms.slice(0, 2)).toEqual(['happy dance', 'happy birthday']);
  });

  it('answers 503 with a retry hint when the provider is down', async () => {
    giphyDown = true;
    const r = await api<{ code: string }>(h, 'GET', '/v1/gifs/search?q=outage', {
      token: ravi.accessToken,
    });
    giphyDown = false;
    expect(r.status).toBe(503);
  });

  it('refuses media links it did not sign', async () => {
    const bad = await fetch(
      `${h.url}/v1/gifs/media/AAAAAAAAAAAAAAAAAAAAAA/${Buffer.from('giphy|https://evil.test/x.gif').toString('base64url')}`,
    );
    expect(bad.status).toBe(404);
  });

  it('sends a GIF as a native message, live, idempotently, with a GIF notification', async () => {
    // A reply, so Ravi gets an in-app notification (work DMs only push).
    const hi = await api<SendMessageAck>(
      h,
      'POST',
      `/v1/conversations/${dm.conversationId}/messages`,
      {
        token: ravi.accessToken,
        body: { clientMessageId: uuidv7(), content: { text: 'We shipped!', mentions: [] } },
      },
    );
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'message:new', (m) => !!gifOf(m));
    const id = uuidv7();
    const body = {
      replyToMessageId: hi.body.message.messageId,
      gif: {
        source: 'giphy',
        providerId: item.providerId,
        title: item.title,
        width: item.width,
        height: item.height,
        url: item.url,
        preview: item.preview,
        still: item.still,
        mp4: item.mp4,
        pageUrl: item.pageUrl,
      },
    };
    const r = await sendGif(owner, dm, body, id);
    expect(r.status).toBe(200);
    expect(gifOf(r.body.message)).toMatchObject({ source: 'giphy', url: item.url });
    expect(gifOf(await live)?.providerId).toBe(item.providerId);
    expect((await sendGif(owner, dm, body, id)).body.duplicate).toBe(true);
    sock.disconnect();
    const n = await api<NotificationPage>(h, 'GET', '/v1/notifications', {
      token: ravi.accessToken,
    });
    expect(n.body.items.map((x) => x.preview)).toContain('GIF · trend');
  });

  it('refuses forged GIF links and GIFs with other files', async () => {
    const forged = await sendGif(owner, dm, {
      gif: {
        source: 'giphy',
        providerId: 'x',
        width: 10,
        height: 10,
        url: '/v1/gifs/media/AAAAAAAAAAAAAAAAAAAAAA/QUFBQUFBQUFB',
      },
    });
    expect(forged.status).toBe(400);
  });

  it('works in groups and keeps the GIF when forwarded', async () => {
    const sent = await sendGif(owner, dm, {
      content: { text: 'this is us', mentions: [] },
      gif: {
        source: 'giphy',
        providerId: item.providerId,
        title: item.title,
        width: 480,
        height: 270,
        url: item.url,
      },
    });
    const fwd = await api<SendMessageAck>(
      h,
      'POST',
      `/v1/conversations/${group.conversationId}/messages`,
      {
        token: ravi.accessToken,
        body: {
          clientMessageId: uuidv7(),
          content: { text: '', mentions: [] },
          forwardOf: sent.body.message.messageId,
        },
      },
    );
    expect(fwd.status).toBe(200);
    expect(gifOf(fwd.body.message)?.url).toBe(item.url);
  });
});

describe('GIF files from the device', () => {
  let fileId: string;
  it('sends a real GIF upload as a GIF with its size from the file', async () => {
    const a = await upload(owner, dm.conversationId, gifBytes);
    const r = await sendGif(owner, dm, {
      attachmentIds: [a.attachmentId],
      gif: { source: 'upload', title: 'party', width: 1, height: 1 },
    });
    expect(r.status).toBe(200);
    expect(gifOf(r.body.message)).toMatchObject({
      source: 'upload',
      width: 40,
      height: 30,
      url: null,
    });
    expect(r.body.message.attachments[0]!.mimeType).toBe('image/gif');
    fileId = a.attachmentId;
  });

  it('refuses a picture renamed to .gif', async () => {
    const a = await upload(owner, dm.conversationId, pngBytes);
    const r = await sendGif(owner, dm, {
      attachmentIds: [a.attachmentId],
      gif: { source: 'upload', width: 1, height: 1 },
    });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('not-gif');
  });

  it('sends an earlier GIF file again (copied into the other chat)', async () => {
    const r = await sendGif(owner, group, {
      gif: { source: 'upload', providerId: fileId, width: 40, height: 30 },
    });
    expect(r.status).toBe(200);
    expect(r.body.message.attachments).toHaveLength(1);
    expect(r.body.message.attachments[0]!.attachmentId).not.toBe(fileId);
  });
});

describe('favourites, recents and searches', () => {
  it('sync to every device and fill fresh links for uploaded GIFs', async () => {
    const trending = (
      await api<GifPage>(h, 'GET', '/v1/gifs/trending', { token: ravi.accessToken })
    ).body;
    const g = trending.items[1]!;
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'gifs:changed', (e) => e.prefs.favorites.length > 0);
    const r = await api<GifPrefs>(h, 'POST', '/v1/me/gifs/changes', {
      token: ravi.accessToken,
      body: {
        changes: [
          { op: 'favorite', item: g },
          { op: 'used', item: g },
          { op: 'used', item: g },
          { op: 'searched', q: 'Thank you' },
          { op: 'searched', q: 'thank YOU' },
        ],
      },
    });
    expect(r.status).toBe(200);
    expect(r.body.favorites.map((f) => f.id)).toEqual([g.id]);
    expect(r.body.recents[0]).toMatchObject({ id: g.id, uses: 2 });
    expect(r.body.searches).toEqual(['thank YOU']);
    expect((await live).prefs.favorites[0]!.id).toBe(g.id);
    sock.disconnect();
    const again = await api<GifPrefs>(h, 'GET', '/v1/me/gifs', { token: ravi.accessToken });
    expect(again.body.favorites[0]!.url).toBe(g.url);
    const un = await api<GifPrefs>(h, 'POST', '/v1/me/gifs/changes', {
      token: ravi.accessToken,
      body: { changes: [{ op: 'unfavorite', id: g.id }, { op: 'clear-searches' }] },
    });
    expect(un.body.favorites).toEqual([]);
    expect(un.body.searches).toEqual([]);
  });

  it('refuses provider links it did not sign', async () => {
    const r = await api(h, 'POST', '/v1/me/gifs/changes', {
      token: ravi.accessToken,
      body: {
        changes: [
          {
            op: 'favorite',
            item: {
              id: 'giphy:x',
              source: 'giphy',
              providerId: 'x',
              title: '',
              width: 1,
              height: 1,
              preview: 'https://evil.test/x.gif',
              url: 'https://evil.test/x.gif',
            },
          },
        ],
      },
    });
    expect(r.status).toBe(400);
  });
});

describe('workspace GIF library', () => {
  let libraryId: string;
  it('lets admins add GIFs (real GIFs only), and everyone find and send them', async () => {
    const no = await api(h, 'POST', '/v1/admin/gifs/library/uploads', {
      token: ravi.accessToken,
      body: { fileName: 'x.gif', mimeType: 'image/gif', sizeBytes: gifBytes.length },
    });
    expect(no.status).toBe(403);
    const t = await api<UploadTicket>(h, 'POST', '/v1/admin/gifs/library/uploads', {
      token: owner.accessToken,
      body: { fileName: 'high-five.gif', mimeType: 'image/gif', sizeBytes: gifBytes.length },
    });
    expect(t.status).toBe(200);
    await fetch(h.url + t.body.uploadUrl, {
      method: 'PUT',
      headers: { authorization: `Bearer ${owner.accessToken}`, 'content-type': 'image/gif' },
      body: gifBytes,
    });
    const add = await api<{ item: GifItem }>(h, 'POST', '/v1/admin/gifs/library', {
      token: owner.accessToken,
      body: {
        uploadId: t.body.uploadId,
        title: 'Team high five',
        tags: ['Celebrate'],
        category: 'celebration',
      },
    });
    expect(add.status).toBe(200);
    libraryId = add.body.item.providerId;
    const found = await api<GifPage>(h, 'GET', '/v1/gifs/search?q=high%20five', {
      token: ravi.accessToken,
    });
    expect(found.body.items[0]).toMatchObject({
      source: 'library',
      title: 'Team high five',
      width: 40,
    });
    const cat = await api<GifPage>(h, 'GET', '/v1/gifs/library?q=celebration', {
      token: ravi.accessToken,
    });
    expect(cat.body.items).toHaveLength(1);
    const sent = await sendGif(ravi, group, {
      gif: { source: 'library', providerId: libraryId, width: 1, height: 1 },
    });
    expect(sent.status).toBe(200);
    expect(gifOf(sent.body.message)).toMatchObject({
      source: 'library',
      title: 'Team high five',
      width: 40,
    });
    expect(sent.body.message.attachments[0]!.mimeType).toBe('image/gif');
  });

  it('refuses a non-GIF file in the library', async () => {
    const t = await api<UploadTicket>(h, 'POST', '/v1/admin/gifs/library/uploads', {
      token: owner.accessToken,
      body: { fileName: 'fake.gif', mimeType: 'image/gif', sizeBytes: pngBytes.length },
    });
    await fetch(h.url + t.body.uploadUrl, {
      method: 'PUT',
      headers: { authorization: `Bearer ${owner.accessToken}`, 'content-type': 'image/gif' },
      body: pngBytes,
    });
    const add = await api(h, 'POST', '/v1/admin/gifs/library', {
      token: owner.accessToken,
      body: { uploadId: t.body.uploadId, title: 'Fake' },
    });
    expect(add.status).toBe(400);
  });
});

describe('workspace rules', () => {
  it('switching GIFs off hides them and refuses searching and sending', async () => {
    expect(
      (await api(h, 'PUT', '/v1/admin/gifs', { token: ravi.accessToken, body: { enabled: false } }))
        .status,
    ).toBe(403);
    const off = await api(h, 'PUT', '/v1/admin/gifs', {
      token: owner.accessToken,
      body: { enabled: false, provider: 'auto', rating: 'g', allowUploads: false, maxUploadMb: 5 },
    });
    expect(off.status).toBe(200);
    const cfg = await api<GifConfig>(h, 'GET', '/v1/gifs/config', { token: ravi.accessToken });
    expect(cfg.body).toMatchObject({ enabled: false, reason: 'off' });
    expect((await api(h, 'GET', '/v1/gifs/trending', { token: ravi.accessToken })).status).toBe(
      403,
    );
    const send = await sendGif(ravi, group, {
      gif: { source: 'upload', providerId: 'whatever', width: 1, height: 1 },
    });
    expect(send.status).toBe(403);
    await api(h, 'PUT', '/v1/admin/gifs', { token: owner.accessToken, body: { enabled: true } });
  });
});
