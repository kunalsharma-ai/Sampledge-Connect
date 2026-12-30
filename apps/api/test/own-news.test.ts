import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LEARN_NEWS_SOURCES,
  LEARN_OWN_NAME,
  type LearnNewsArticle,
  type LearnNewsControl,
  type LearnNewsDeskItem,
  type LearnNewsHome,
  type LearnNewsPage,
  type LearnNewsStart,
  type LearnOwnNews,
  type LearnOwnNewsInput,
  type LearnOwnNewsPage,
  type Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { LearnNewsService } from '../src/learning/news.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Daily News run from MADP (docs/learning-hub.md → News → From our team). The publishers are made up here. */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'); // prettier-ignore
const GV = 'https://globalvoices.org/feed/';
let h: Harness;
let mia: Session;
let news: LearnNewsService;
const feeds = new Map<string, string>();

const admin = <T>(method: string, path = '', body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/news${path}`, { token: MADP, ...(body === undefined ? {} : { body }) }); // prettier-ignore
const me = <T>(path: string) => api<T>(h, 'GET', `/v1/learning/news${path}`, { token: mia.accessToken }); // prettier-ignore
const titles = async (q = '') =>
  (await me<LearnNewsPage>(`?langs=en${q}`)).body.items.map((x) => x.title);
const story = (more: Partial<LearnOwnNewsInput> = {}): LearnOwnNewsInput => ({
  title: 'Our new survey rooms open in Pune',
  text: 'The first room opened today.\nCome and <b>see</b> it <script>alert(1)</script>.',
  lang: 'en',
  cats: ['business'],
  when: 'now',
  ...more,
});
const write = async (more: Partial<LearnOwnNewsInput> = {}) => {
  const r = await admin<LearnOwnNews>('POST', '/own', story(more));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
const upload = async (bytes: Buffer, q = '?w=1&h=1') => {
  const r = await fetch(`${h.url}/v1/panel-network/admin/news/own/pictures${q}`, { method: 'POST', headers: { authorization: `Bearer ${MADP}`, 'content-type': 'application/octet-stream' }, body: Uint8Array.from(bytes) }); // prettier-ignore
  return { status: r.status, body: (await r.json()) as { id: string } };
};
const item = (n: string, title: string, hours: number, host = 'globalvoices.org') =>
  `<item><title>${title}</title><link>https://${host}/${n}</link><pubDate>${new Date(Date.now() - hours * 3_600_000).toUTCString()}</pubDate><category>Kenya</category></item>`;
const c = () => h.app.get(TenantDb).learning;

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP } as never);
  const t = await registerTenant(h);
  mia = await inviteAndLogin(h, t.session, t.slug, 'Mia Chen');
  news = h.app.get(LearnNewsService);
  news.fetchFeed = async (url) => {
    const f = feeds.get(url);
    if (!f) throw new Error('The publisher’s server answered 503');
    return Buffer.from(`<rss version="2.0"><channel>${f}</channel></rss>`);
  };
  feeds.set(GV, item('rain', 'Rain reaches the coast of Kenya', 5));
  feeds.set(
    'https://news.example.org/rss',
    item('a', 'A first story from Kenya', 1, 'news.example.org') +
      item('b', 'Another one about the sea', 2, 'news.example.org'),
  );
  await news.refresh();
});
afterAll(() => h.close());

describe('who may', () => {
  it('only MADP, with its key', async () => {
    for (const token of [mia.accessToken, 'wrong-key-wrong-key-wrong-key-000000'])
      for (const [m, p] of [['GET', ''], ['GET', '/own'], ['POST', '/own'], ['POST', '/sources'], ['POST', '/run']] as const) // prettier-ignore
        expect((await api(h, m, `/v1/panel-network/admin/news${p}`, { token, ...(m === 'POST' ? { body: {} } : {}) })).status).toBeGreaterThanOrEqual(401); // prettier-ignore
    expect(await c().ownNews.countDocuments()).toBe(0);
  });
});

describe('our own news', () => {
  it('stands among the others, under one name, as plain words', async () => {
    const s = await write({ link: 'https://example.com/pune', countries: ['IN'] });
    expect(s.state).toBe('published');
    expect(await titles()).toEqual([s.title, 'Rain reaches the coast of Kenya']);
    const i = (await me<LearnNewsPage>('?langs=en')).body.items[0]!;
    expect(i).toMatchObject({ source: 'team', sourceName: LEARN_OWN_NAME, url: 'https://example.com/pune', whole: true }); // prettier-ignore
    const a = (await me<LearnNewsArticle>(`/${s.id}`)).body;
    expect(a.blocks).toEqual([
      { t: 'p', s: ['The first room opened today.'] },
      { t: 'p', s: ['Come and <b>see</b> it <script>alert(1)</script>.'] },
    ]);
    expect((await me<LearnNewsHome>('/home')).body.top.map((x) => x.id)).toContain(s.id);
    const start = (await me<LearnNewsStart>('/start')).body;
    expect(start.sources[0]).toMatchObject({ name: LEARN_OWN_NAME, n: 1, home: '' });
    // Every filter and the search know it.
    expect(await titles('&cat=business')).toEqual([s.title]);
    expect(await titles('&country=IN')).toEqual([s.title]);
    expect(await titles('&country=KE')).toEqual(['Rain reaches the coast of Kenya']);
    expect(await titles(`&source=${encodeURIComponent(LEARN_OWN_NAME)}`)).toEqual([s.title]);
    expect(await titles('&q=survey rooms')).toEqual([s.title]);
    // In another language it stands in the list of other languages.
    const hi = await write({ title: 'पुणे में नया सर्वे रूम', text: 'आज खुला।', lang: 'hi' });
    expect(await me<LearnNewsPage>('?langs=en')).toMatchObject({ body: { others: 1 } });
    for (const id of [s.id, hi.id]) await admin('DELETE', `/own/${id}`);
  });
  it('without a country is shown in every country', async () => {
    const s = await write();
    expect(await titles('&country=KE')).toEqual([s.title, 'Rain reaches the coast of Kenya']);
    expect(await titles('&country=FR')).toEqual([s.title]);
    await admin('DELETE', `/own/${s.id}`);
    expect(await titles('&country=FR')).toEqual([]);
    expect((await me(`/${s.id}`)).status).toBe(404);
  });
  it('waits for its hour, stays for a week, and can go out again', async () => {
    const at = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const s = await write({ when: at });
    expect(s).toMatchObject({ state: 'scheduled', at });
    expect(await titles()).not.toContain(s.title);
    // The clock alone brings it out, on every server.
    const move = async (hours: number) => {
      await c().ownNews.updateOne({ _id: s.id }, { $set: { at: new Date(Date.now() - hours * 3_600_000) } }); // prettier-ignore
      news.changed();
    };
    await move(1);
    expect(await titles()).toContain(s.title);
    await move(7 * 24 + 1);
    expect(await titles()).not.toContain(s.title);
    const list = (await admin<LearnOwnNewsPage>('GET', '/own?state=ended')).body;
    expect(list.items.map((x) => x.id)).toEqual([s.id]);
    expect(list.counts).toMatchObject({ all: 1, ended: 1, published: 0 });
    await admin('PUT', `/own/${s.id}`, story());
    expect(await titles()).toContain(s.title);
    expect((await admin('POST', '/own', story({ when: '2020-01-01T00:00:00Z' }))).status).toBe(400);
    await admin('DELETE', `/own/${s.id}`);
  });
  it('is a draft, is pinned, hidden and shown again; a changed word keeps its time', async () => {
    const s = await write({ when: 'draft', text: '' });
    expect(s).toMatchObject({ state: 'draft', at: null });
    expect(await titles()).not.toContain(s.title);
    expect((await admin('PATCH', `/own/${s.id}`, { hidden: true })).status).toBe(400);
    expect((await admin('PUT', `/own/${s.id}`, story({ text: '' }))).status).toBe(400);
    const out = (await admin<LearnOwnNews>('PUT', `/own/${s.id}`, story())).body;
    const two = await write({ title: 'A second story of our own' });
    expect((await titles())[0]).toBe(two.title);
    await admin('PATCH', `/own/${s.id}`, { pinned: true });
    expect((await titles())[0]).toBe(s.title);
    await admin('PATCH', `/own/${s.id}`, { hidden: true });
    expect(await titles()).not.toContain(s.title);
    await admin('PATCH', `/own/${s.id}`, { hidden: false });
    const again = (await admin<LearnOwnNews>('PUT', `/own/${s.id}`, story({ title: 'Our survey rooms are open' }))).body; // prettier-ignore
    expect(again.at).toBe(out.at);
    expect(await titles()).toContain('Our survey rooms are open');
    for (const id of [s.id, two.id]) await admin('DELETE', `/own/${id}`);
  });
  it('refuses what is no story', async () => {
    for (const bad of [{ title: 'Hey' }, { link: 'javascript:alert(1)' }, { link: 'http://example.com/a' }, { cats: [] }, { lang: 'xx' }, { countries: ['India'] }, { picture: { id: 'a'.repeat(24) } }, { extra: 1 }]) // prettier-ignore
      expect((await admin('POST', '/own', story(bad as never))).status, JSON.stringify(bad)).toBe(400); // prettier-ignore
    expect((await admin('GET', '/own/not-an-id')).status).toBe(404);
    expect(await c().ownNews.countDocuments()).toBe(0);
  });
  it('has a picture of its own, and the picture goes with it', async () => {
    expect((await upload(Buffer.from('<svg onload="alert(1)"/>'))).status).toBe(422);
    expect((await upload(PNG, ''))).toMatchObject({ status: 400 }); // prettier-ignore
    expect((await upload(Buffer.alloc(901 * 1024, 1))).status).toBe(400);
    const up = await upload(PNG);
    expect(up.status).toBe(200);
    const s = await write({ picture: { id: up.body.id, alt: 'A room', credit: 'Asha Rai' } });
    const pic = (await me<LearnNewsPage>('?langs=en')).body.items[0]!.picture!;
    expect(pic).toMatchObject({ alt: 'A room', credit: 'Asha Rai', from: null });
    const get = () => fetch(`${h.url}/v1/learning/news/pictures/${pic.id}`);
    const r = await get();
    expect([r.status, r.headers.get('content-type')]).toEqual([200, 'image/png']);
    expect(Buffer.from(await r.arrayBuffer()).equals(PNG)).toBe(true);
    await admin('PATCH', `/own/${s.id}`, { hidden: true });
    expect((await get()).status).toBe(404);
    await admin('DELETE', `/own/${s.id}`);
    expect(await c().ownNewsPics.countDocuments()).toBe(0);
  });
  it('is the only news that is saved, and every change is written down', async () => {
    const s = await write();
    await news.refresh();
    const saved = JSON.stringify([await c().ownNews.find({}).toArray(), await c().settings.find({}).toArray()]); // prettier-ignore
    expect(saved).toContain(s.title);
    expect(saved).not.toContain('Rain reaches');
    const log = await h.app.get(TenantDb).platformAudit.find({ action: 'platform.learning_own_news' }).toArray(); // prettier-ignore
    expect(log.length).toBeGreaterThan(5);
    expect(JSON.stringify(log)).toContain('madp:');
    await admin('DELETE', `/own/${s.id}`);
  });
});

describe('sources from MADP', () => {
  const add = (more: object = {}) => ({
    name: 'Example News',
    feed: 'https://news.example.org/rss',
    home: 'https://news.example.org/',
    lang: 'en',
    category: 'world',
    country: null,
    licence: 'CC BY 4.0',
    terms: 'https://news.example.org/terms',
    summary: true,
    termsRead: true,
    ...more,
  });
  const of = async (id: string) =>
    (await admin<LearnNewsControl>('GET')).body.sources.find((x) => x.id === id);

  it('go off and on, and their stories with them', async () => {
    const all = (await admin<LearnNewsControl>('GET')).body;
    expect(all.sources).toHaveLength(LEARN_NEWS_SOURCES.length);
    expect(all.sources.find((x) => x.feed === GV)).toMatchObject({ on: true, own: false, items: 1 }); // prettier-ignore
    expect((await admin('PATCH', '/sources/gv-en', { on: false })).status).toBe(200);
    expect((await of('gv-en'))!.on).toBe(false);
    expect(await titles()).toEqual([]);
    await admin('PATCH', '/sources/gv-en', { on: true });
    expect(await titles()).toEqual(['Rain reaches the coast of Kenya']);
    expect((await admin('PATCH', '/sources/nobody', { on: true })).status).toBe(404);
  });
  it('come in only from outside, readable, and with the word that the terms were read', async () => {
    for (const bad of [
      { termsRead: false },
      { terms: '' },
      { feed: 'http://news.example.org/rss' },
      { feed: 'https://10.0.0.1.internal/rss' },
      { feed: 'https://nothing.example.org/rss' },
      { feed: GV },
      { name: LEARN_OWN_NAME },
    ])
      // prettier-ignore
      expect((await admin('POST', '/sources', add(bad))).status, JSON.stringify(bad)).toBe(400);
    const r = await admin<LearnNewsControl>('POST', '/sources', add());
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await of('own-example-news')).toMatchObject({ own: true, on: true, pictures: 'none', whole: false }); // prettier-ignore
    expect((await of('own-example-news'))!.checked).toBe(new Date().toISOString().slice(0, 10));
    await admin('PATCH', '/sources/own-example-news', { on: false });
    expect((await of('own-example-news'))!.on).toBe(false);
    expect((await admin('DELETE', '/sources/gv-en')).status).toBe(404);
    expect((await admin('DELETE', '/sources/own-example-news')).status).toBe(200);
    expect(await of('own-example-news')).toBeUndefined();
  });
  it('read a feed on trial, and one story is hidden or pinned', async () => {
    expect((await admin<{ n: number }>('POST', '/try', { feed: 'https://news.example.org/rss', lang: 'en', category: 'world' })).body.n).toBe(2); // prettier-ignore
    const [i] = (await admin<LearnNewsDeskItem[]>('GET', '/stories?q=rain')).body;
    await admin('PATCH', `/stories/${i!.id}`, { hidden: true });
    expect(await titles()).toEqual([]);
    await admin('PATCH', `/stories/${i!.id}`, { hidden: false });
    expect(await titles()).toEqual([i!.title]);
    expect((await admin('POST', '/run')).status).toBe(200);
  });
});
