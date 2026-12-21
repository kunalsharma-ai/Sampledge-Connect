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

/** An animated WebP header (VP8X, animation flag) whose canvas is 64 × 48. */
const webpBytes = Buffer.from([
  ...Buffer.from('RIFF'),
  ...[22, 0, 0, 0],
  ...Buffer.from('WEBPVP8X'),
  ...[10, 0, 0, 0],
  ...[0x12, 0, 0, 0],
  ...[63, 0, 0],
  ...[47, 0, 0],
  ...Buffer.from('ANIM'),
  ...new Array(10).fill(0),
]);
/** The start of an MP4 (an ftyp box); enough for the format check. */
const mp4Bytes = Buffer.concat([
  Buffer.from([0, 0, 0, 24]),
  Buffer.from('ftypisom'),
  Buffer.from([0, 0, 2, 0]),
  Buffer.from('isomiso2'),
  Buffer.alloc(40),
]);

describe('categories, popular and the test button', () => {
  it('gives every picker category a real picture from the provider', async () => {
    const r = await api<{ items: { id: string; preview: GifItem | null }[] }>(
      h,
      'GET',
      '/v1/gifs/categories',
      { token: ravi.accessToken },
    );
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(30);
    expect(r.body.items[0]!.id).toBe('trending');
    for (const c of r.body.items) expect(c.preview?.url).toMatch(/^\/v1\/gifs\/media\//);
    const thanks = r.body.items.find((c) => c.id === 'thank-you')!;
    expect(thanks.preview!.title).toBe('thank you');
    // Cached: asking again doesn't call the provider.
    const before = giphyCalls.length;
    await api(h, 'GET', '/v1/gifs/categories', { token: owner.accessToken });
    expect(giphyCalls.length).toBe(before);
  });

  it('popular puts GIFs two or more people sent first, then popular reactions', async () => {
    const t = await api<GifPage>(h, 'GET', '/v1/gifs/search?q=mind%20blown', {
      token: ravi.accessToken,
    });
    const g = t.body.items[0]!;
    const body = {
      gif: {
        source: 'giphy',
        providerId: g.providerId,
        title: g.title,
        width: g.width,
        height: g.height,
        url: g.url,
      },
    };
    expect((await sendGif(owner, group, body)).status).toBe(200);
    const one = await api<GifPage>(h, 'GET', '/v1/gifs/popular', { token: ravi.accessToken });
    expect(one.body.items.slice(0, 3).map((i) => i.id)).not.toContain(g.id); // one person's choice stays private
    expect((await sendGif(ravi, group, body)).status).toBe(200);
    const redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
    await redis.del(...(await redis.keys('gifs:v1:popular:*')));
    redis.disconnect();
    const two = await api<GifPage>(h, 'GET', '/v1/gifs/popular', { token: ravi.accessToken });
    expect(two.body.items.slice(0, 3).map((i) => i.id)).toContain(g.id);
    expect(two.body.items.slice(1).some((i) => i.title === 'reaction')).toBe(true);
  });

  it('Test explains in plain words, and only admins can run it', async () => {
    expect((await api(h, 'POST', '/v1/admin/gifs/test', { token: ravi.accessToken })).status).toBe(
      403,
    );
    const ok = await api<{ ok: boolean; message: string; items: GifItem[] }>(
      h,
      'POST',
      '/v1/admin/gifs/test',
      { token: owner.accessToken },
    );
    expect(ok.body.ok).toBe(true);
    expect(ok.body.message).toMatch(/GIPHY is connected/);
    expect(ok.body.items.length).toBeGreaterThan(0);
    const bad = await api<{ ok: boolean; message: string }>(
      h,
      'POST',
      '/v1/admin/integrations/gifs.giphy/test',
      { token: owner.accessToken, body: { values: { apiKey: 'wrong' } } },
    );
    expect(JSON.stringify(bad.body)).toMatch(/refused the key.*copied the whole key/);
  });
});

describe('GIF safety', () => {
  it('blocked words return nothing and refuse matching titles', async () => {
    const set = await api(h, 'PUT', '/v1/admin/gifs', {
      token: owner.accessToken,
      body: { blockedTerms: ['Monday blues'] },
    });
    expect(set.status).toBe(200);
    const a = await api<GifPage>(h, 'GET', '/v1/gifs/search?q=nsfw%20dance', {
      token: ravi.accessToken,
    });
    expect(a.body).toMatchObject({ items: [], blocked: true });
    const b = await api<GifPage>(h, 'GET', '/v1/gifs/search?q=monday%20blues', {
      token: ravi.accessToken,
    });
    expect(b.body.blocked).toBe(true);
    const c = await api<GifPage>(h, 'GET', '/v1/gifs/search?q=essex', { token: ravi.accessToken });
    expect(c.body.items.length).toBeGreaterThan(0);
    await api(h, 'PUT', '/v1/admin/gifs', { token: owner.accessToken, body: {} });
  });

  it('a reported GIF can be blocked: gone from search, config lists it, sending refused', async () => {
    const t = await api<GifPage>(h, 'GET', '/v1/gifs/search?q=eww', { token: ravi.accessToken });
    const g = t.body.items[0]!;
    const sent = await sendGif(owner, dm, {
      gif: {
        source: 'giphy',
        providerId: g.providerId,
        width: g.width,
        height: g.height,
        url: g.url,
      },
    });
    const rep = await api(h, 'POST', '/v1/gifs/reports', {
      token: ravi.accessToken,
      body: {
        item: g,
        reason: 'offensive',
        note: 'not ok at work',
        messageId: sent.body.message.messageId,
      },
    });
    expect(rep.status).toBe(200);
    // A report about a message you can't read is refused.
    const outsider = await api(h, 'POST', '/v1/gifs/reports', {
      token: ravi.accessToken,
      body: { item: g, reason: 'spam', messageId: 'nope' },
    });
    expect(outsider.status).toBe(404);
    const admin = await api<{
      reports: {
        gifId: string;
        reporters: number;
        reasons: Record<string, number>;
        status: string;
      }[];
    }>(h, 'GET', '/v1/admin/gifs', { token: owner.accessToken });
    expect(admin.body.reports[0]).toMatchObject({
      gifId: g.id,
      reporters: 1,
      reasons: { offensive: 1 },
      status: 'open',
    });
    expect(
      (
        await api(h, 'POST', `/v1/admin/gifs/reports/${encodeURIComponent(g.id)}/block`, {
          token: ravi.accessToken,
        })
      ).status,
    ).toBe(403);
    const blk = await api(h, 'POST', `/v1/admin/gifs/reports/${encodeURIComponent(g.id)}/block`, {
      token: owner.accessToken,
    });
    expect(blk.status).toBe(200);
    const cfg = await api<GifConfig>(h, 'GET', '/v1/gifs/config', { token: ravi.accessToken });
    expect(cfg.body.blocked).toContain(g.id);
    const again = await api<GifPage>(h, 'GET', '/v1/gifs/search?q=eww', {
      token: ravi.accessToken,
    });
    expect(again.body.items.map((i) => i.id)).not.toContain(g.id);
    const refused = await sendGif(ravi, group, {
      gif: { source: 'giphy', providerId: g.providerId, width: 1, height: 1, url: g.url },
    });
    expect(refused.status).toBe(403);
    const un = await api(h, 'DELETE', `/v1/admin/gifs/blocks/${encodeURIComponent(g.id)}`, {
      token: owner.accessToken,
    });
    expect(un.status).toBe(200);
    const cfg2 = await api<GifConfig>(h, 'GET', '/v1/gifs/config', { token: ravi.accessToken });
    expect(cfg2.body.blocked).not.toContain(g.id);
  });
});

describe('animated WebP and MP4', () => {
  it('sends an animated WebP upload as a GIF with its size from the file', async () => {
    const a = await upload(owner, dm.conversationId, webpBytes, 'image/webp');
    const r = await sendGif(owner, dm, {
      attachmentIds: [a.attachmentId],
      gif: { source: 'upload', title: 'wave', width: 1, height: 1 },
    });
    expect(r.status).toBe(200);
    expect(gifOf(r.body.message)).toMatchObject({ format: 'webp', width: 64, height: 48 });
  });

  it('sends an MP4 as a looping GIF using the player’s size', async () => {
    const a = await upload(owner, dm.conversationId, mp4Bytes, 'video/mp4');
    const r = await sendGif(owner, dm, {
      attachmentIds: [a.attachmentId],
      gif: { source: 'upload', title: 'clap', width: 320, height: 180 },
    });
    expect(r.status).toBe(200);
    expect(gifOf(r.body.message)).toMatchObject({ format: 'mp4', width: 320, height: 180 });
  });

  it('refuses a PNG that says it is an MP4', async () => {
    const a = await upload(owner, dm.conversationId, pngBytes, 'video/mp4');
    const r = await sendGif(owner, dm, {
      attachmentIds: [a.attachmentId],
      gif: { source: 'upload', width: 10, height: 10 },
    });
    expect(r.status).toBe(400);
  });

  it('admins can add MP4s to the library (with the player’s size)', async () => {
    const t = await api<UploadTicket>(h, 'POST', '/v1/admin/gifs/library/uploads', {
      token: owner.accessToken,
      body: { fileName: 'applause.mp4', mimeType: 'video/mp4', sizeBytes: mp4Bytes.length },
    });
    expect(t.status).toBe(200);
    await fetch(h.url + t.body.uploadUrl, {
      method: 'PUT',
      headers: { authorization: `Bearer ${owner.accessToken}`, 'content-type': 'video/mp4' },
      body: mp4Bytes,
    });
    const add = await api<{ item: GifItem }>(h, 'POST', '/v1/admin/gifs/library', {
      token: owner.accessToken,
      body: {
        uploadId: t.body.uploadId,
        title: 'Applause',
        category: 'congrats',
        width: 480,
        height: 270,
      },
    });
    expect(add.status).toBe(200);
    expect(add.body.item).toMatchObject({ format: 'mp4', width: 480 });
    const sent = await sendGif(ravi, group, {
      gif: { source: 'library', providerId: add.body.item.providerId, width: 1, height: 1 },
    });
    expect(gifOf(sent.body.message)).toMatchObject({ format: 'mp4', title: 'Applause' });
  });
});
