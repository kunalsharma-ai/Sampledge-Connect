import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_LEARN_KNOWLEDGE_POLICY,
  LearnCollectionSchema,
  DEFAULT_LEARN_NEWS_POLICY,
  learnSlice,
  type LearnBookPart,
  type LearnDesk,
  type LearnKnowledgePolicy,
  type LearnList,
  type LearnListPage,
  type LearnNewsArticle,
  type LearnNewsHome,
  type LearnNewsPage,
  type LearnNote,
  type LearnNotePage,
  type LearnShelves,
  type Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { LearnBookImport } from '../src/learning/book-import.service.js';
import { LearnBooksService } from '../src/learning/books.service.js';
import { LearnNewsService } from '../src/learning/news.service.js';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
let mia: Session;
let ravi: Session;
let staff: Session;
let news: LearnNewsService;
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = <T>(s: Session, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, `/v1/learning/${path}`, { token: s.accessToken, ...(body === undefined ? {} : { body }) }); // prettier-ignore
const get = async <T>(s: Session, path: string) => {
  const r = await call<T>(s, 'GET', path);
  expect(r.status, `${path} ${JSON.stringify(r.body)}`).toBe(200);
  return r.body;
};
const db = () => h.app.get(TenantDb).learning;
const who = (s: Session) => ({ tenantId: s.tenant.tenantId, userId: s.user.userId }) as never;

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);
const words = 'Students in the hills walked to their new school on the first day of the term. '.repeat(6); // prettier-ignore
const photo = (credit: string, name = 'hill') =>
  `<div class="wp-caption"><img src="https://globalvoices.org/uploads/${name}-1200x675.webp" srcset="https://globalvoices.org/uploads/${name}-1200x675.webp 1200w, https://globalvoices.org/uploads/${name}-800x450.webp 800w" width="1200" height="675" alt="A hill"><p class="wp-caption-text">${credit}</p></div>`;
const item = (n: string, title: string, at: Date, labels: string[], html: string) =>
  `<item><title>${title}</title><link>https://news.example.org/${n}</link><dc:creator><![CDATA[Asha Rai]]></dc:creator><pubDate>${at.toUTCString()}</pubDate>${labels.map((l) => `<category>${l}</category>`).join('')}<description>A few lines about it that are long enough to be a paragraph of their own.</description><content:encoded><![CDATA[${html}]]></content:encoded></item>`;
const whole = (more = '') =>
  `<p>First <em>words</em> of it.</p>${more}<h3>In the village</h3><p>${words}</p><script>bad()</script><p>${words}</p>`;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  mia = await inviteAndLogin(h, t.session, t.slug, 'Mia Chen');
  ravi = await inviteAndLogin(h, t.session, t.slug, 'Ravi Kumar');
  staff = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, staff, 'admin');

  news = h.app.get(LearnNewsService);
  news.fetchStatus = async () => 200;
  const free = photo('A hill. Photo by Jo Li via Wikimedia Commons (CC BY-SA 4.0).');
  const feeds: Record<string, string> = {
    'https://globalvoices.org/feed/': [
      item('free', 'New schools open in the hills of Nepal', ago(2), ['Nepal', 'Education', 'Feature'], free + whole(photo('More. CC BY 4.0', 'more'))),
      item('owned', 'Teachers march for pay', ago(3), ['Education', 'Protest'], photo('Photo by Al Fox. Used with permission.') + whole()),
      item('taken', 'A story from another paper', ago(4), ['Politics'], `${free}<p>This article was originally published by The Other Paper and is republished here.</p>${whole()}`),
      item('nd', 'Songs of the coast', ago(30), ['Music', 'India'], photo('Photo, CC BY-NC-ND 2.0') + whole()),
    ].join(''),
    'https://www.nasa.gov/feed/': item('moon', 'A new look at the Moon', ago(5), ['Moon'], photo('NASA/JPL', 'moon') + whole()),
  }; // prettier-ignore
  news.fetchFeed = async (url) => {
    const f = feeds[url];
    if (!f) throw new Error('The publisher’s server answered 503');
    return Buffer.from(`<rss version="2.0"><channel>${f}</channel></rss>`);
  };
  await news.refresh();

  const imp = h.app.get(LearnBookImport);
  const book = (no: number, title: string, genre: string) => ({ id: `pg-${no}`, book: { title, authors: ['Jane Doe'], text: genre === 'mystery' ? 'About: A detective.' : 'About: Boats.', genres: [genre], lang: 'en', publisher: '', year: null, licence: 'pd', source: { name: 'Project Gutenberg', url: `https://www.gutenberg.org/ebooks/${no}` }, age: 'general', level: null } }); // prettier-ignore
  const line = '<p>The little boat went over the quiet water in the morning light.</p>'.repeat(90);
  imp.fetchBytes = async () => Buffer.from(`<!DOCTYPE html><html><body>${[1, 2, 3].map((n) => `<h2>Chapter ${n}</h2>${line}`).join('')}</body></html>`); // prettier-ignore
  imp.fetchStatus = async () => 200;
  imp.readStarter = () => ({ version: 1, books: [book(10, 'The Boat', 'classics'), book(11, 'The Clue', 'mystery'), book(12, 'The Second Clue', 'mystery')] }) as never; // prettier-ignore
  await imp.seed();
  while (await imp.fetchNext());
  h.app.get(LearnBooksService).forget();
});
afterAll(() => h.close());

const find = async (title: string, s = mia) =>
  (await get<LearnNewsPage>(s, 'news?langs=en')).items.find((x) => x.title.startsWith(title))!;

describe('articles', () => {
  it('shows the whole text and pictures only where the licence allows it', async () => {
    const free = await find('New schools');
    expect(free).toMatchObject({ whole: true, author: 'Asha Rai', country: 'NP', topics: ['Nepal', 'Education'], picture: { w: 800, h: 450 } }); // prettier-ignore
    const a = await get<LearnNewsArticle>(mia, `news/${free.id}`);
    expect(a.whole).toBe(true);
    expect(a.blocks[0]).toEqual({ t: 'p', s: ['First ', 'words', ' of it.'] });
    expect(a.blocks[1]).toEqual({ t: 'h', s: ['In the village'] });
    expect(JSON.stringify(a)).not.toMatch(/bad\(\)|<p>/);
    expect(a.item.picture!.credit).toMatch(/Jo Li .*CC BY-SA/);
    expect(a.pictures).toHaveLength(1);
    // With permission for them only, or not for a company: no picture. The words are free.
    expect(await find('Teachers')).toMatchObject({ whole: true, picture: null });
    expect(await find('Songs')).toMatchObject({ whole: true, picture: null });
    const taken = await get<LearnNewsArticle>(mia, `news/${(await find('A story from')).id}`);
    expect(taken).toMatchObject({ whole: false });
    expect(taken.blocks).toHaveLength(1);
    expect(await find('A new look')).toMatchObject({
      whole: true,
      picture: { credit: 'NASA/JPL' },
    });
  });

  it('serves a picture itself, fetched once, and nothing else', async () => {
    const { picture } = await find('New schools');
    let asked: string[] = [];
    news.fetchPicture = async (url) => {
      asked.push(url);
      return { type: 'image/webp', data: Buffer.from('RIFFpicture') };
    };
    const at = `${h.url}/v1/learning/news/pictures/`;
    const [one, two] = await Promise.all([fetch(at + picture!.id), fetch(at + picture!.id)]);
    expect([one.status, two.status, (await fetch(at + picture!.id)).status]).toEqual([
      200, 200, 200,
    ]);
    expect(one.headers.get('content-type')).toBe('image/webp');
    expect(await one.text()).toBe('RIFFpicture');
    expect(asked).toEqual(['https://globalvoices.org/uploads/hill-800x450.webp']);
    asked = [];
    expect((await fetch(`${at}aaaaaaaaaaaaaaaaaaaaaaaa`)).status).toBe(404);
    news.fetchPicture = async () => ({ type: 'text/html', data: Buffer.from('<script>') });
    expect((await fetch(at + (await find('A new look')).picture!.id)).status).toBe(404);
    expect(asked).toEqual([]);
  });

  it('leads to the article before, after and like it', async () => {
    const a = await get<LearnNewsArticle>(mia, `news/${(await find('New schools')).id}`);
    expect(a.related.length).toBeGreaterThan(0);
    expect(a.related.map((r) => r.id)).not.toContain(a.item.id);
    expect(a.prev).toBeNull();
    expect(a.next!.title).toBe('Teachers march for pay');
  });

  it('remembers what each person saved and read', async () => {
    const { id } = await find('New schools');
    expect((await call(mia, 'PATCH', `news/${id}`, { at: 0.5 })).body).toMatchObject({ percent: 50, saved: false, done: false }); // prettier-ignore
    expect((await call(mia, 'PATCH', `news/${id}`, { saved: true })).body).toMatchObject({ percent: 50, saved: true }); // prettier-ignore
    // Going back up the page doesn't unread it.
    expect((await call(mia, 'PATCH', `news/${id}`, { at: 0.1 })).body).toMatchObject({ at: 0.1, percent: 50 }); // prettier-ignore
    expect((await find('New schools')).saved).toBe(true);
    expect((await find('New schools', ravi)).saved).toBe(false);
    expect((await get<LearnNewsArticle>(ravi, `news/${id}`)).mine).toBeNull();
    const d = await get<LearnDesk>(mia, 'desk');
    expect(d.savedNews.map((r) => r.item.id)).toEqual([id]);
    expect(d.history[0]).toMatchObject({ kind: 'news', id, percent: 50 });
    expect(d.tally).toMatchObject({ articles: 1, saved: 1 });
    expect((await get<LearnDesk>(ravi, 'desk')).tally).toMatchObject({ articles: 0, saved: 0 });
    // Saved by nobody any more and never opened: no trace.
    const other = (await find('Teachers')).id;
    await call(mia, 'PATCH', `news/${other}`, { saved: true });
    await call(mia, 'PATCH', `news/${other}`, { saved: false });
    expect(await db().newsMine.countDocuments({ news: other })).toBe(0);
  });

  it('keeps an old article only for who saved or marked it', async () => {
    const { id } = await find('New schools');
    const moon = (await find('A new look')).id;
    await db().news.updateMany({ _id: { $in: [id, moon] } }, { $set: { at: ago(24 * 90) } });
    await news.refresh();
    expect((await call(mia, 'GET', `news/${id}`)).status).toBe(200);
    expect((await call(ravi, 'GET', `news/${id}`)).status).toBe(404);
    expect(await db().newsTexts.countDocuments({ _id: id })).toBe(1);
    expect(await db().newsTexts.findOne({ _id: moon })).toBeNull();
    await db().news.updateOne({ _id: id }, { $set: { at: ago(2) } });
  });
});

describe('front page', () => {
  it('sorts by what somebody follows, else by what they read, and says which', async () => {
    const plain = await get<LearnNewsHome>(ravi, 'news/home');
    expect(plain).toMatchObject({ why: null, forYou: [], trending: [] });
    expect(plain.top.length).toBeGreaterThan(2);
    expect(plain.top[0]!.picture).toBeTruthy();
    expect(new Set(plain.top.map((x) => x.id)).size).toBe(plain.top.length);
    expect(plain.breaking.every((x) => Date.parse(x.publishedAt!) > Date.now() - 86_400_000)).toBe(true); // prettier-ignore
    for (const [k, v] of [
      ['countries', ['NP']],
      ['topics', ['Schools']],
      ['cats', ['education']],
    ] as const)
      // prettier-ignore
      expect((await call(ravi, 'PATCH', 'follow', { [k]: v })).status).toBe(200);
    const mine = await get<LearnNewsHome>(ravi, 'news/home');
    expect(mine.near[0]).toMatchObject({ country: 'NP', guess: false });
    expect(mine.cats[0]?.id ?? 'education').toBe('education');
    expect((await get<LearnDesk>(ravi, 'desk')).follow).toMatchObject({ countries: ['NP'], topics: ['Schools'], cats: ['education'], genres: [] }); // prettier-ignore
    expect((await call(ravi, 'PATCH', 'follow', { cats: ['nope'] })).status).toBe(400);
  });
  it('takes the country of the connection only as a hint, and never keeps it', async () => {
    const n = await news.home(who(mia), '49.36.0.1', 'en');
    expect(n.near[0]).toMatchObject({ country: 'IN', guess: true });
    expect(JSON.stringify(await db().me.find({}).toArray())).not.toMatch(/49\.36/);
  });
  it('can be closed for a country, renamed and taught new words by the console', async () => {
    const at = '/v1/platform/learning/news';
    const put = (more: object) => api(h, 'PUT', at, { token: staff.accessToken, body: { ...DEFAULT_LEARN_NEWS_POLICY, ...more } }); // prettier-ignore
    expect((await put({ offCountries: ['IN'], names: { education: 'Learning' } })).status).toBe(200); // prettier-ignore
    expect((await news.home(who(mia), '49.36.0.1', 'en')).start.on).toBe(false);
    expect((await news.home(who(mia), null, 'en')).start.cats.find((c) => c.id === 'education')?.name).toBe('Learning'); // prettier-ignore
    await expect(
      news.article(who(mia), (await find('Teachers')).id, '49.36.0.1'),
    ).rejects.toThrow();
    await put({});
  });
});

describe('highlights and notes', () => {
  it('marks words of a chapter, taken from our own copy', async () => {
    const part = await get<LearnBookPart>(mia, 'books/pg-10/parts/1');
    const body = { kind: 'book', item: 'pg-10', part: 1, scope: 'words', from: 4, to: 15, ink: 'green' }; // prettier-ignore
    const n = (await call<LearnNote>(mia, 'POST', 'notes', body)).body;
    expect(n).toMatchObject({ quote: 'little boat', title: 'The Boat', partTitle: 'Chapter 2', ink: 'green', text: '' }); // prettier-ignore
    expect(learnSlice(part.blocks, 4, 15)).toBe('little boat');
    expect((await call(mia, 'POST', 'notes', { ...body, to: 9_000_000 })).status).toBe(400);
    expect((await call(mia, 'POST', 'notes', { ...body, from: 900_000, to: 900_010 })).status).toBe(404); // prettier-ignore
    expect((await call(mia, 'POST', 'notes', { ...body, scope: 'part' })).status).toBe(400);
    const changed = (await call<LearnNote>(mia, 'PATCH', `notes/${n.id}`, { ink: 'pink', text: 'Lovely' })).body; // prettier-ignore
    expect(changed).toMatchObject({ ink: 'pink', text: 'Lovely', quote: 'little boat' });
    // The same words again: no second highlight, and the note stays.
    const again = (await call<LearnNote>(mia, 'POST', 'notes', { ...body, ink: 'blue' })).body;
    expect(again).toMatchObject({ id: n.id, ink: 'blue', text: 'Lovely' });
    await call(mia, 'POST', 'notes', { ...body, ink: 'pink' });
    const page = await call<LearnNote>(mia, 'POST', 'notes', { kind: 'book', item: 'pg-10', part: 1, scope: 'part', text: 'About the sea' }); // prettier-ignore
    expect(page.status, JSON.stringify(page.body)).toBe(201);
    expect((await get<LearnNotePage>(mia, 'notes?kind=book&item=pg-10')).items).toHaveLength(2);
    expect((await get<LearnNotePage>(mia, 'notes?q=lovely')).items.map((x) => x.id)).toEqual([n.id]); // prettier-ignore
    expect((await get<LearnNotePage>(mia, 'notes?only=marks&ink=pink')).total).toBe(1);
    expect((await get<LearnNotePage>(mia, 'notes?only=notes')).total).toBe(2);
  });

  it('also in an article, also where only its first lines are here', async () => {
    const { id } = await find('A story from');
    const r = await call<LearnNote>(mia, 'POST', 'notes', { kind: 'news', item: id, scope: 'words', from: 0, to: 11 }); // prettier-ignore
    expect(r.body).toMatchObject({ quote: 'A few lines', ink: 'yellow', kind: 'news' });
  });

  it('are nobody else’s: not to read, change, delete or see in the console', async () => {
    const [n] = (await get<LearnNotePage>(mia, 'notes?q=lovely')).items;
    expect((await get<LearnNotePage>(ravi, 'notes')).items).toEqual([]);
    expect((await call(ravi, 'PATCH', `notes/${n!.id}`, { text: 'Mine now' })).status).toBe(404);
    await call(ravi, 'DELETE', `notes/${n!.id}`);
    expect((await get<LearnNotePage>(mia, 'notes?q=lovely')).total).toBe(1);
    expect((await get<LearnNotePage>(staff, 'notes')).total).toBe(0);
    for (const p of ['notes', 'desk', 'lists'])
      expect((await api(h, 'GET', `/v1/platform/learning/${p}`, { token: staff.accessToken })).status, p).toBe(404); // prettier-ignore
    expect((await api(h, 'GET', '/v1/learning/notes')).status).toBe(401);
  });

  it('go into notebooks, and stay when a notebook goes', async () => {
    const b = (await call<LearnList>(mia, 'POST', 'lists', { kind: 'notebook', name: 'Sea' })).body;
    const [n] = (await get<LearnNotePage>(mia, 'notes?q=lovely')).items;
    expect((await call(mia, 'PATCH', `notes/${n!.id}`, { book: b.id })).body).toMatchObject({ book: b.id }); // prettier-ignore
    expect((await call(ravi, 'POST', 'notes', { kind: 'book', item: 'pg-10', scope: 'all', text: 'x', book: b.id })).status).toBe(404); // prettier-ignore
    expect((await get<LearnNotePage>(mia, `notes?book=${b.id}`)).total).toBe(1);
    expect((await get<LearnList[]>(mia, 'lists'))[0]).toMatchObject({ name: 'Sea', n: 1 });
    await call(mia, 'DELETE', `lists/${b.id}`);
    expect((await get<LearnNotePage>(mia, 'notes?q=lovely')).items[0]!.book).toBeNull();
  });

  it('reading lists hold articles and books in the order they were added', async () => {
    const l = (await call<LearnList>(mia, 'POST', 'lists', { kind: 'list', name: 'Weekend', ink: 'pink' })).body; // prettier-ignore
    const { id } = await find('Teachers');
    for (const x of [
      { kind: 'book', item: 'pg-11' },
      { kind: 'news', item: id },
      { kind: 'book', item: 'pg-10' },
      { kind: 'book', item: 'pg-10' },
    ])
      // prettier-ignore
      expect((await call(mia, 'PUT', `lists/${l.id}/items`, { ...x, on: true })).status).toBe(200);
    expect((await call(mia, 'PUT', `lists/${l.id}/items`, { kind: 'book', item: 'pg-99', on: true })).status).toBe(404); // prettier-ignore
    const p = await get<LearnListPage>(mia, `lists/${l.id}`);
    expect(p.books.map((x) => x.id)).toEqual(['pg-10', 'pg-11']);
    expect(p.news.map((x) => x.id)).toEqual([id]);
    expect((await call(ravi, 'GET', `lists/${l.id}`)).status).toBe(404);
    await call(mia, 'PUT', `lists/${l.id}/items`, { kind: 'book', item: 'pg-10', on: false });
    expect((await get<LearnListPage>(mia, `lists/${l.id}`)).n).toBe(2);
  });

  it('forgets the history but nothing that was saved or marked', async () => {
    await call(mia, 'DELETE', 'library');
    const d = await get<LearnDesk>(mia, 'desk');
    expect(d.history).toEqual([]);
    expect(d.savedNews).toHaveLength(1);
    expect(d.tally.marks).toBeGreaterThan(1);
  });
});

describe('the shop window', () => {
  it('recommends by genre and fills collections by rule or by hand', async () => {
    expect(await get<LearnShelves>(ravi, 'books/shelves')).toMatchObject({ forYou: [], why: null });
    await call(ravi, 'PATCH', 'follow', { genres: ['mystery'] });
    const s = await get<LearnShelves>(ravi, 'books/shelves');
    expect(s.why).toBe('follow');
    expect(s.forYou.map((b) => b.id)).toEqual(['pg-11', 'pg-12']);
    expect(s.collections.map((c) => [c.id, c.n])).toEqual([['great-novels', 1], ['detectives', 2]]); // prettier-ignore

    const at = '/v1/platform/learning/knowledge';
    expect((await api(h, 'PUT', at, { token: mia.accessToken, body: {} })).status).toBe(403);
    const policy: LearnKnowledgePolicy = {
      ...DEFAULT_LEARN_KNOWLEDGE_POLICY,
      rows: [{ id: 'trending', on: false }, { id: 'collections', on: true }],
      banners: [
        { id: 'now', title: 'Read this week', text: '', art: 'books', to: 'books', target: '', from: null, until: null, on: true },
        { id: 'past', title: 'Over', text: '', art: 'books', to: 'none', target: '', from: null, until: '2020-01-01', on: true },
      ],
      collections: [LearnCollectionSchema.parse({ id: 'mine', name: 'By hand', art: 'ship', books: ['pg-12', 'pg-10'] })],
    }; // prettier-ignore
    const put = await api(h, 'PUT', at, { token: staff.accessToken, body: policy });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const next = await get<LearnShelves>(ravi, 'books/shelves');
    expect(next.banners.map((b) => b.id)).toEqual(['now']);
    expect(next.collections[0]!.books.map((b) => b.id)).toEqual(['pg-12', 'pg-10']);
    expect(next.rows).not.toContain('trending');
    expect(next.rows).toContain('top');
    expect((await get<{ n: number }>(ravi, 'books/collections/mine')).n).toBe(2);
    expect((await call(ravi, 'GET', 'books/collections/detectives')).status).toBe(404);
  });
});
