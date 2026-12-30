import { Redis } from 'ioredis';
import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LEARN_NEWS_POLICY,
  LEARN_NEWS_SOURCES,
  type LearnNewsArticle,
  type LearnNewsDesk,
  type LearnNewsDeskItem,
  type LearnNewsHome,
  type LearnNewsPage,
  type LearnNewsStart,
  type Session,
} from '@sampledge/contracts';
import { newsInMemoryMigration } from '../src/database/migrations/203-news-in-memory.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { LearnNewsService } from '../src/learning/news.service.js';
import { api, grantPlatformRole, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js'; // prettier-ignore

/** Daily Global News end to end (docs/learning-hub.md → News). The publishers are made up here. */
let h: Harness;
let mia: Session;
let ravi: Session;
let staff: Session;
let news: LearnNewsService;
let mongo: MongoClient;
let asked: string[] = [];
const feeds = new Map<string, string>();
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = <T>(s: Session, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, `/v1/${path}`, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const list = async (q = '', s = mia) => {
  const r = await call<LearnNewsPage>(s, 'GET', `learning/news?langs=en${q}`);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
const titles = async (q = '', s = mia) => (await list(q, s)).items.map((x) => x.title);
const find = async (title: string) => (await list()).items.find((x) => x.title.startsWith(title))!;
const desk = 'platform/learning/news';
const put = (more: object) => call(staff, 'PUT', desk, { ...DEFAULT_LEARN_NEWS_POLICY, ...more });
const who = (s: Session) => ({ tenantId: s.tenant.tenantId, userId: s.user.userId }) as never;

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);
const words = 'Students in the hills walked to their new school on the first day of the term. '.repeat(6); // prettier-ignore
const photo = (credit: string, host = 'globalvoices.org', name = 'hill') =>
  `<div class="wp-caption"><img src="https://${host}/uploads/${name}-1200x675.webp" srcset="https://${host}/uploads/${name}-1200x675.webp 1200w, https://${host}/uploads/${name}-800x450.webp 800w" width="1200" height="675" alt="A hill"><p class="wp-caption-text">${credit}</p></div>`;
const FREE = 'A hill. Photo by Jo Li via Wikimedia Commons (CC BY-SA 4.0).';
const whole = (more = '') =>
  `<p>First <em>words</em> of it.</p>${more}<h3>In the village</h3><p>${words}</p><script>bad()</script><p onclick="bad()">${words}</p>`;
const item = (n: string, title: string, at: Date | null, labels: string[] = [], html = '', host = 'globalvoices.org') =>
  `<item><title>${title}</title><link>https://${host}/${n}</link><dc:creator><![CDATA[Asha Rai]]></dc:creator>${at ? `<pubDate>${at.toUTCString()}</pubDate>` : ''}${labels.map((l) => `<category>${l}</category>`).join('')}<description>A few lines about it that are long enough to be a paragraph of their own.</description><content:encoded><![CDATA[${html}]]></content:encoded></item>`; // prettier-ignore
const GV = 'https://globalvoices.org/feed/';
const HI = 'https://hi.globalvoices.org/feed/';
const TC_IN = LEARN_NEWS_SOURCES.find((s) => s.id === 'tc-india')!.feed;
const NASA = 'https://www.nasa.gov/feed/';
const fill = () => {
  feeds.clear();
  feeds.set(GV, [
    item('free', 'New schools open in the hills of Nepal', ago(5), ['Nepal', 'Education', 'Feature'], photo(FREE) + whole(photo('More. CC BY 4.0', 'globalvoices.org', 'more'))),
    item('twice', 'New schools open in the hills of Nepal', ago(4), ['Nepal']),
    item('owned', 'Teachers in India march for pay', ago(6), ['Education', 'Protest'], photo('Photo by Al Fox. Used with permission.') + whole()),
    item('taken', 'A story from another paper', ago(7), ['Politics'], `${photo(FREE)}<p>This article was originally published by The Other Paper and is republished here.</p>${whole()}`),
    item('fresh', 'Rain reaches the coast of Kenya', ago(1), ['Environment']),
    item('late', 'Something from the day before yesterday', ago(25)),
    item('old', 'Something from the week before', ago(7 * 24 + 1)),
    item('undated', 'Nobody says when this came out', null),
    item('ahead', 'Dated in the future', new Date(Date.now() + 9 * 86_400_000)),
    item('bad', 'Free porn videos', ago(1)),
    item('else', 'A link that leads somewhere else', ago(1), [], '', 'evil.example.org'),
  ].join('')); // prettier-ignore
  feeds.set(HI, item('hi1', 'भारत के पहाड़ों में नए स्कूल खुले', ago(3), [], '', 'hi.globalvoices.org')); // prettier-ignore
  feeds.set(TC_IN, item('tc1', 'Why the monsoon came late', ago(8), [], '', 'theconversation.com'));
  feeds.set(NASA, item('moon', 'A new look at the Moon', ago(9), ['Moon'], photo('NASA/JPL', 'www.nasa.gov', 'moon') + whole(), 'www.nasa.gov')); // prettier-ignore
};
const fresh = async () => {
  news.store.clear();
  await news.refresh();
};

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  mia = await inviteAndLogin(h, t.session, t.slug, 'Mia Chen');
  ravi = await inviteAndLogin(h, t.session, t.slug, 'Ravi Kumar');
  staff = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, staff, 'admin');
  mongo = await MongoClient.connect(h.mongoUrl);
  news = h.app.get(LearnNewsService);
  news.fetchFeed = async (url) => {
    asked.push(url);
    const f = feeds.get(url);
    if (!f) throw new Error('The publisher’s server answered 503');
    return Buffer.from(`<rss version="2.0"><channel>${f}</channel></rss>`);
  };
  fill();
  await fresh();
});
afterAll(async () => {
  await mongo.close();
  await h.close();
});
beforeEach(() => void (asked = []));

describe('what comes in', () => {
  it('is of the last 7 days, newest first, each once, and from the publisher itself', async () => {
    expect(await titles()).toEqual([
      'Rain reaches the coast of Kenya',
      'New schools open in the hills of Nepal',
      'Teachers in India march for pay',
      'A story from another paper',
      'Why the monsoon came late',
      'A new look at the Moon',
      'Something from the day before yesterday',
    ]);
    const i = await find('New schools');
    expect(i).toMatchObject({ sourceName: 'Global Voices', url: 'https://globalvoices.org/free', author: 'Asha Rai', countries: ['NP'], topics: ['Nepal', 'Education'] }); // prettier-ignore
    expect(i.licence).toMatch(/Creative Commons/);
    expect(i.terms).toMatch(/^https:/);
  });

  it('leaves by itself when it is a week old, also when nothing is read again', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + (6 * 24 + 16.5) * 3_600_000 });
    try {
      expect(news.store.all().map((x) => x.title)).not.toContain('Why the monsoon came late');
      expect(news.store.all().map((x) => x.title)).toContain('Rain reaches the coast of Kenya');
    } finally {
      vi.useRealTimers();
    }
    await fresh();
  });

  it('goes on when a feed fails, and says how many did', async () => {
    const p = await list();
    expect(p.feeds.read).toBe(4);
    expect(p.feeds.failed).toBeGreaterThan(20);
    expect(Date.now() - Date.parse(p.updatedAt!)).toBeLessThan(60_000);
    // What a feed sent before stays when it breaks.
    feeds.delete(GV);
    await news.refresh();
    expect(await titles()).toContain('Rain reaches the coast of Kenya');
    fill();
    await news.refresh();
    expect(await titles()).toHaveLength(7);
  });
});

describe('countries', () => {
  it('shows only the news of the country chosen, in every category', async () => {
    const india = await list('&country=IN');
    expect(india.items.map((x) => x.title)).toEqual(['Teachers in India march for pay', 'Why the monsoon came late']); // prettier-ignore
    expect(india.items.every((x) => x.countries.includes('IN'))).toBe(true);
    expect(india).toMatchObject({ all: 2, total: 2 });
    expect(await titles('&country=IN&cat=education')).toEqual(['Teachers in India march for pay']);
    expect(await titles('&country=NP')).toEqual(['New schools open in the hills of Nepal']);
    expect(await titles('&country=US')).toEqual(['A new look at the Moon']);
  });
  it('says nothing is there instead of showing other news', async () => {
    expect(await list('&country=FR')).toMatchObject({ items: [], total: 0, all: 0, more: false });
    expect(await titles('&country=FR&cat=sports')).toEqual([]);
    expect((await call(mia, 'GET', 'learning/news?country=india')).status).toBe(400);
  });
  it('remembers a person’s own country, and nothing more', async () => {
    expect((await call(mia, 'PATCH', 'learning/news/country', { country: 'IN' })).status).toBe(200);
    const s = (await call<LearnNewsStart>(mia, 'GET', 'learning/news/start')).body;
    expect(s.country).toBe('IN');
    expect(s.countries).toContainEqual({ id: 'IN', n: 3 });
    expect((await call<LearnNewsStart>(ravi, 'GET', 'learning/news/start')).body.country).toBeNull(); // prettier-ignore
    const home = (await call<LearnNewsHome>(mia, 'GET', 'learning/news/home')).body;
    expect(home.top.every((x) => x.countries.includes('IN'))).toBe(true);
    expect(home.everywhere).toBe(false);
    await call(mia, 'PATCH', 'learning/news/country', { country: 'FR' });
    expect((await call<LearnNewsHome>(mia, 'GET', 'learning/news/home')).body).toMatchObject({ everywhere: true }); // prettier-ignore
    expect((await call(mia, 'PATCH', 'learning/news/country', { country: 'x' })).status).toBe(400);
    expect((await call(mia, 'PATCH', 'learning/news/country', { country: null })).status).toBe(200);
  });
  it('names every publisher with its licence, also one without news now', async () => {
    const s = (await call<LearnNewsStart>(mia, 'GET', 'learning/news/start')).body;
    expect(s.sources.map((x) => x.name)).toEqual(['360info', 'BOOM', 'European Commission', 'Factly', 'Federal Reserve', 'Global Voices', 'GOV.UK', 'India Development Review', 'NASA', 'The Conversation', 'US Department of State', 'US Food and Drug Administration']); // prettier-ignore
    expect(s.sources.every((x) => x.licence && x.terms.startsWith('https://'))).toBe(true);
  });
});

describe('categories, languages and search', () => {
  it('filters by each and counts what is there', async () => {
    const p = await list();
    expect(p.cats.find((c) => c.id === 'education')!.n).toBe(2);
    expect(p.cats.find((c) => c.id === 'breaking')!.n).toBe(1);
    expect(await titles('&cat=breaking')).toEqual(['Rain reaches the coast of Kenya']);
    expect(await titles('&source=NASA')).toEqual(['A new look at the Moon']);
    expect(await titles('&q=schools%20hills')).toHaveLength(1);
    expect((await call(mia, 'GET', 'learning/news?langs=xx')).status).toBe(400);
  });
  it('suggests a language from the address, keeps nothing of it, and lets a choice win', async () => {
    const direct = await news.start(who(mia), '49.36.0.1', 'hi-IN');
    expect(direct.suggested.slice(0, 2)).toEqual(['hi', 'en']);
    expect(JSON.stringify(direct)).not.toMatch(/49\.36/);
    await call(mia, 'PATCH', 'learning/news/prefs', { langs: ['hi'], english: false });
    const hi = (await call<LearnNewsPage>(mia, 'GET', 'learning/news')).body;
    expect(hi.items.map((x) => x.lang)).toEqual(['hi']);
    const de = (await call<LearnNewsPage>(mia, 'GET', 'learning/news?langs=de')).body;
    expect(de.instead).toBe('en');
    await call(mia, 'PATCH', 'learning/news/prefs', { langs: [], english: true });
    expect((await call<LearnNewsStart>(mia, 'GET', 'learning/news/start')).body.chosen).toBeNull();
  });
  it('has the stories in other languages in a list of their own, for the same question', async () => {
    const hindi = 'भारत के पहाड़ों में नए स्कूल खुले';
    expect((await list()).others).toBe(1);
    expect(await titles()).not.toContain(hindi);
    expect(await titles('&other=1')).toEqual([hindi]);
    expect(await titles('&other=1&country=IN')).toEqual([hindi]);
    expect((await list('&country=NP')).others).toBe(0);
    expect((await list('&cat=sports')).others).toBe(0);
    // Whoever reads Hindi finds the English ones there; nothing stands in both.
    const hi = (await call<LearnNewsPage>(mia, 'GET', 'learning/news?langs=hi')).body;
    expect([hi.total, hi.others]).toEqual([1, 7]);
    expect((await call(mia, 'GET', 'learning/news?other=yes')).status).toBe(400);
  });
  it('knows a French story in an English feed', async () => {
    feeds.set(TC_IN, item('fr1', 'Les défis des musiques dans la ville : comment le makossa vit avec les autres', ago(2), [], '', 'theconversation.com').replace(/<description>.*?<.description>/, '<description>Une histoire de la musique et des villes qui est aussi la nôtre.</description>')); // prettier-ignore
    await fresh();
    expect(news.store.all().find((x) => x.title.startsWith('Les'))!.lang).toBe('fr');
    fill();
    await fresh();
  });
  it('calls nothing breaking that is older than a day', async () => {
    feeds.set(TC_IN, item('b1', 'Breaking: a bridge closes', ago(5), [], '', 'theconversation.com') + item('b2', 'Breaking: a road closes', ago(50), [], '', 'theconversation.com')); // prettier-ignore
    await fresh();
    const hot = await titles('&cat=breaking');
    expect(hot).toContain('Breaking: a bridge closes');
    expect(hot).not.toContain('Breaking: a road closes');
    fill();
    await fresh();
  });
  it('puts what somebody follows on their first page', async () => {
    expect((await call<LearnNewsHome>(ravi, 'GET', 'learning/news/home')).body.forYou).toEqual([]);
    await call(ravi, 'PATCH', 'learning/follow', { topics: ['moon'] });
    const home = (await call<LearnNewsHome>(ravi, 'GET', 'learning/news/home')).body;
    expect([...home.top, ...home.forYou].map((x) => x.title)).toContain('A new look at the Moon');
  });
});

describe('one story', () => {
  it('shows the whole text and pictures only where the licence allows it, without any code', async () => {
    const a = (await call<LearnNewsArticle>(mia, 'GET', `learning/news/${(await find('New schools')).id}`)).body; // prettier-ignore
    expect(a.whole).toBe(true);
    expect(a.blocks[0]).toEqual({ t: 'p', s: ['First ', 'words', ' of it.'] });
    expect(JSON.stringify(a)).not.toMatch(/bad\(\)|<p|onclick/);
    expect(a.item.picture!.credit).toMatch(/Jo Li .*CC BY-SA/);
    expect(a.pictures).toHaveLength(1);
    expect(await find('Teachers')).toMatchObject({ whole: true, picture: null });
    const taken = (await call<LearnNewsArticle>(mia, 'GET', `learning/news/${(await find('A story from')).id}`)).body; // prettier-ignore
    expect(taken).toMatchObject({ whole: false });
    expect(taken.blocks).toHaveLength(1);
    expect(await find('Why the monsoon')).toMatchObject({ whole: false, picture: null });
    expect((await call(mia, 'GET', 'learning/news/nothing')).status).toBe(404);
  });
  it('serves a picture itself, fetched once from the publisher’s own host, never cached on disk', async () => {
    const { picture } = await find('New schools');
    const got: string[] = [];
    const bytes = Buffer.from('RIFF0000WEBPpicture');
    news.fetchPicture = async (url, allow) => {
      expect(allow('evil.example.org')).toBe(false);
      got.push(url);
      return bytes;
    };
    const at = `${h.url}/v1/learning/news/pictures/`;
    const [one, two] = await Promise.all([fetch(at + picture!.id), fetch(at + picture!.id)]);
    expect([one.status, two.status]).toEqual([200, 200]);
    expect(one.headers.get('content-type')).toBe('image/webp');
    expect(one.headers.get('cache-control')).toMatch(/no-store/);
    expect(got).toEqual(['https://globalvoices.org/uploads/hill-800x450.webp']);
    expect((await fetch(`${at}aaaaaaaaaaaaaaaaaaaaaaaa`)).status).toBe(404);
    news.fetchPicture = async () => Buffer.from('<script>alert(1)</script>');
    expect((await fetch(at + (await find('A new look')).picture!.id)).status).toBe(404);
  });
});

describe('nothing is stored', () => {
  const everything = async () => {
    const db = mongo.db(h.dbName);
    const out: Record<string, string> = {};
    for (const c of await db.collections())
      out[c.collectionName] = JSON.stringify(await c.find({}).toArray());
    return out;
  };
  it('not in MongoDB and not in Redis, after reading, searching, opening and hiding', async () => {
    const i = await find('New schools');
    await titles('&country=NP&q=schools');
    await call(mia, 'GET', `learning/news/${i.id}`);
    await call(staff, 'PATCH', `${desk}/items/${i.id}`, { featured: true });
    await call(staff, 'PATCH', `${desk}/items/${i.id}`, { featured: false });
    const all = await everything();
    for (const [name, text] of Object.entries(all))
      expect(text, name).not.toMatch(/New schools open|Rain reaches|globalvoices\.org\/free|walked to their new school|hill-800x450|पहाड़ों/); // prettier-ignore
    expect(Object.keys(all).filter((n) => /learn_(news|pictures)/.test(n))).toEqual([]);
    // Neither what somebody read there.
    expect(all.learn_me).not.toContain(i.id);

    const r = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
    try {
      for (const k of await r.keys('*')) {
        const v = (await r.type(k)) === 'string' ? await r.get(k) : '';
        expect(`${k} ${v}`).not.toMatch(/New schools open|globalvoices\.org\/free/);
      }
    } finally {
      r.disconnect();
    }
  });
  it('and browsers are told not to keep it', async () => {
    const r = await fetch(`${h.url}/v1/learning/news?langs=en`, { headers: { authorization: `Bearer ${mia.accessToken}` } }); // prettier-ignore
    expect(r.headers.get('cache-control')).toMatch(/no-store/);
  });
  it('what earlier versions stored goes with the migration; books stay', async () => {
    const db = mongo.db(`${h.dbName}_old`);
    try {
      for (const n of ['learn_news', 'learn_news_texts', 'learn_pictures', 'learn_news_mine'])
        await db.collection(n).insertOne({ title: 'Old news' });
      await db.collection('learn_notes').insertMany([{ kind: 'news' }, { kind: 'book' }]);
      await db.collection('learn_lists').insertOne({ items: [{ kind: 'news', id: 'a' }, { kind: 'book', id: 'b' }] }); // prettier-ignore
      await db.collection<{ _id: string }>('learn_settings').insertMany([
        { _id: 'news', policy: { on: true, everyHours: 4, keepDays: 21 } },
        { _id: 'knowledge', policy: { rows: [{ id: 'trending', on: true }, { id: 'top', on: true }], banners: [{ id: 'a', to: 'article', target: 'x' }] } },
      ] as never); // prettier-ignore
      await newsInMemoryMigration.up(db as never);
      await newsInMemoryMigration.up(db as never);
      expect((await db.listCollections().toArray()).map((c) => c.name).sort()).toEqual(['learn_lists', 'learn_notes', 'learn_settings']); // prettier-ignore
      expect(await db.collection('learn_notes').countDocuments()).toBe(1);
      expect((await db.collection('learn_lists').findOne())!.items).toEqual([{ kind: 'book', id: 'b' }]); // prettier-ignore
      const [k, n] = await db.collection('learn_settings').find().sort({ _id: 1 }).toArray();
      expect(k!.policy).toEqual({ rows: [{ id: 'top', on: true }], banners: [{ id: 'a', to: 'news', target: '' }] }); // prettier-ignore
      expect(n!.policy).toEqual({ on: true });
    } finally {
      await db.dropDatabase();
    }
  });
});

describe('the console', () => {
  it('is only for those who may', async () => {
    for (const [m, p] of [
      ['GET', ''],
      ['PUT', ''],
      ['POST', '/run'],
      ['POST', '/try'],
      ['GET', '/items'],
      ['PATCH', '/items/x'],
    ] as const)
      // prettier-ignore
      expect((await call(mia, m, desk + p, m === 'GET' ? undefined : {})).status, p).toBe(403);
  });
  it('switches sources off and on, hides a story, blocks words, and all of it is written down', async () => {
    const d = (await call<LearnNewsDesk>(staff, 'GET', desk)).body;
    expect(d.sources.find((s) => s.id === 'gv-en')).toMatchObject({ fails: 0, error: '', items: 6, lastOkAt: expect.any(String) }); // prettier-ignore
    expect(d.sources.find((s) => s.id === 'gv-fr')!.fails).toBeGreaterThan(0);
    expect((await put({ offSources: ['nasa'] })).status).toBe(200);
    expect(await titles()).not.toContain('A new look at the Moon');
    asked = [];
    await news.refresh();
    expect(asked).not.toContain(NASA);
    await put({});
    const items = (await call<LearnNewsDeskItem[]>(staff, 'GET', `${desk}/items`)).body;
    const one = items.find((x) => x.title.startsWith('Teachers'))!;
    await call(staff, 'PATCH', `${desk}/items/${one.id}`, { hidden: true });
    expect(await titles()).not.toContain(one.title);
    await call(staff, 'PATCH', `${desk}/items/${one.id}`, { hidden: false });
    await put({ blockedWords: ['monsoon'] });
    expect(await titles()).not.toContain('Why the monsoon came late');
    await put({ offCountries: ['IN'], names: { education: 'Learning' } });
    expect((await news.home(who(mia), '49.36.0.1', 'en')).start.on).toBe(false);
    expect((await news.home(who(mia), null, 'en')).start.cats.find((c) => c.id === 'education')!.name).toBe('Learning'); // prettier-ignore
    await put({ on: false });
    expect(await titles()).toEqual([]);
    await put({});
    const log = await h.app.get(TenantDb).platformAudit.countDocuments({ action: 'platform.learning_news' }); // prettier-ignore
    expect(log).toBeGreaterThanOrEqual(6);
  });
  it('takes a new source only from outside and only when its terms were read', async () => {
    const own = { id: 'own-x', name: 'Inside', feed: 'https://news.example.org/feed', home: 'https://news.example.org/', lang: 'en', category: 'world', licence: 'Free', terms: 'https://news.example.org/terms' }; // prettier-ignore
    const add = async (more: object) => (await put({ sources: [{ ...own, ...more }] })).status;
    expect(await add({})).toBe(400);
    expect(await add({ checked: '2026-12-30', feed: 'https://localhost/feed' })).toBe(400);
    expect(await add({ checked: '2026-12-30', feed: 'https://10.0.0.1.nip.io:8080/feed' })).toBe(400); // prettier-ignore
    expect(await add({ checked: '2026-12-30' })).toBe(200);
    await put({});
  });
  it('reads a feed on trial without keeping it', async () => {
    const r = await call<{ n: number; dated: number }>(staff, 'POST', `${desk}/try`, { feed: GV, lang: 'en', category: 'world' }); // prettier-ignore
    expect(r.body).toMatchObject({ n: 11, dated: 10 });
  });
});
