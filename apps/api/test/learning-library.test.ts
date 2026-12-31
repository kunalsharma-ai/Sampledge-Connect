import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  type LearnBookDesk,
  type LearnBookList,
  type LearnBookPage,
  type LearnBookPart,
  type LearnBookRow,
  type LearnBookStart,
  type LearnFound,
  type LearnMark,
  type LearnReadingRow,
  type Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { LearnBookImport } from '../src/learning/book-import.service.js';
import { LearnBooksService } from '../src/learning/books.service.js';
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
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = <T>(s: Session, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const db = () => h.app.get(TenantDb).learning;

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  mia = await inviteAndLogin(h, t.session, t.slug, 'Mia Chen');
  ravi = await inviteAndLogin(h, t.session, t.slug, 'Ravi Kumar');
  staff = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, staff, 'admin');
});
afterAll(() => h.close());

const line = 'The little boat went over the quiet water in the morning light.';
const chapter = (n: number, extra = '') =>
  `<h2>Chapter ${n}</h2><p>${extra}</p>${`<p>${line}</p>`.repeat(90)}`;
const bookHtml = (body: string) =>
  `<!DOCTYPE html><html><body><header id="pg-header"><p>The Project Gutenberg eBook</p></header>${body}</body></html>`;
const pd = (no: number, title: string, more = {}) => ({
  id: `pg-${no}`,
  book: { title, authors: ['Jane Doe'], text: 'About: Boats.', genres: ['classics'], lang: 'en', publisher: '', year: null, licence: 'pd', source: { name: 'Project Gutenberg', url: `https://www.gutenberg.org/ebooks/${no}` }, age: 'general', level: null, ...more }, // prettier-ignore
});
const linked = (id: string, title: string, more = {}) => ({
  id,
  book: { ...pd(1, title).book, text: '', genres: ['business'], licence: 'cc-by', year: 2020, source: { name: 'Open Shelf', url: `https://books.example.org/${id}` }, ...more }, // prettier-ignore
});

describe('books', () => {
  let imp: LearnBookImport;
  const web = new Map<string, Buffer | Error>();
  const url = (no: number) => `https://gutenberg.pglaf.org/cache/epub/${no}/pg${no}-images.html`;
  beforeAll(async () => {
    imp = h.app.get(LearnBookImport);
    imp.fetchBytes = async (u) => {
      const b = [...web].find(([k]) => u.startsWith(k))?.[1];
      if (!b) throw new Error('The source answered 503');
      if (b instanceof Error) throw b;
      return b;
    };
    imp.fetchStatus = async () => 404;
    imp.readStarter = () =>
      ({
        version: 1,
        books: [
          { ...pd(10, 'The Boat'), featured: true },
          pd(11, 'The Rough Sea'),
          pd(12, 'Owned by Somebody'),
          linked('stax-money', 'Money Matters'),
          linked('doab-9', 'Geld', { lang: 'de', licence: 'open', genres: ['finance'] }),
        ],
      }) as never;
    web.set(url(10), Buffer.from(bookHtml(chapter(1, 'The <i>first</i> day.') + chapter(2, 'A whale came by. Another Whale too.') + chapter(3)))); // prettier-ignore
    web.set(url(11), Buffer.from(bookHtml(chapter(1, 'orgasm orgasm orgasm') + chapter(2))));
    web.set(url(12), Buffer.from(bookHtml(`<p>COPYRIGHTED Project Gutenberg eBook</p>${chapter(1)}`))); // prettier-ignore
  });
  const list = async (q = '') => (await call<LearnBookList>(mia, 'GET', `/v1/learning/books${q}`)).body; // prettier-ignore

  it('fills itself from the first list and checks every text', async () => {
    expect(await imp.seed()).toBe(true);
    expect(await imp.seed()).toBe(false);
    // Links are there at once, texts when they were fetched and passed.
    expect((await list()).items.map((b) => b.id).sort()).toEqual(['doab-9', 'stax-money']);
    while (await imp.fetchNext());
    const states = Object.fromEntries((await db().books.find({}).toArray()).map((b) => [b._id, b.state])); // prettier-ignore
    expect(states).toMatchObject({ 'pg-10': 'published', 'pg-11': 'review', 'pg-12': 'failed' });
    expect((await list()).items[0]!.id).toBe('pg-10');
  });

  it('tries again when the source is busy, and gives up in the end', async () => {
    await db().books.insertOne(imp.doc(pd(13, 'Never Comes') as never));
    for (let i = 0; i < 4; i++) {
      expect(await imp.fetchNext()).toBe(true);
      expect(await imp.fetchNext()).toBe(false);
      await db().books.updateOne({ _id: 'pg-13' }, { $set: { triedAt: ago(5) } });
    }
    expect(await db().books.findOne({ _id: 'pg-13' })).toMatchObject({ state: 'failed', tries: 4 });
  });

  it('gives a book its photographs when it is opened, and while other texts are still to come', async () => {
    const paris =
      `<p>${line}</p>`.repeat(30) +
      `<p>They came to Paris at night, and Paris was asleep. ${line} ${line} ${line}</p>`;
    web.set(
      url(14),
      Buffer.from(
        bookHtml(
          `<h2>Chapter 1</h2>${paris}${`<p>${line}</p>`.repeat(60)}${chapter(2)}${chapter(3)}`,
        ),
      ),
    );
    await db().books.insertOne(imp.doc(pd(14, 'A Night in the City') as never, { starter: true }));
    expect(await imp.fetchNext()).toBe(true);
    const seen = async () => (await call<LearnBookPart>(mia, 'GET', '/v1/learning/books/pg-14/parts/0')).body.art; // prettier-ignore
    const art = await seen();
    expect(art).toMatchObject([{ kind: 'photo', pic: 'photo-paris', after: 30 }]);
    const pic = await fetch(`${h.url}/v1/learning/books/pictures/${art![0]!.pic}`);
    expect(pic.headers.get('content-type')).toBe('image/webp');
    // Opened again, nothing is laid twice.
    expect(await seen()).toEqual(art);

    // The source can't be reached and texts are waiting: the books that are here don't wait with them.
    await db().bookParts.updateOne({ _id: 'pg-14:0' }, { $unset: { art: '' } });
    await db().books.updateOne({ _id: 'pg-14' }, { $unset: { art: '' } });
    await db().books.insertMany([15, 16].map((n) => imp.doc(pd(n, 'Still to Come') as never)));
    imp.readWorld = () => null;
    expect(await imp.step()).toBe(true);
    expect((await db().bookParts.findOne({ _id: 'pg-14:0' }))!.art).toMatchObject([{ pic: 'photo-paris' }]); // prettier-ignore
    // Texts and drawings take turns.
    const drawings = vi.spyOn(imp, 'drawings').mockResolvedValue(true);
    const texts = vi.spyOn(imp, 'fetchNext').mockResolvedValue(true);
    for (let i = 0; i < 4; i++) await imp.step();
    expect([drawings.mock.calls.length, texts.mock.calls.length]).toEqual([2, 2]);
    drawings.mockRestore();
    texts.mockRestore();
    const mine = { $in: ['pg-14', 'pg-15', 'pg-16'] };
    await db().books.deleteMany({ _id: mine });
    await db().bookParts.deleteMany({ book: 'pg-14' });
  });

  it('is found by words, genre, language, licence, year and place to read', async () => {
    h.app.get(LearnBooksService).forget();
    const start = (await call<LearnBookStart>(mia, 'GET', '/v1/learning/books/start')).body;
    expect(start).toMatchObject({ on: true, total: 3, here: 1, mostRead: [] });
    expect(start.featured.map((b) => b.id)).toEqual(['pg-10']);
    const ids = async (q: string) => (await list(q)).items.map((b) => b.id);
    expect(await ids('?q=jane%20boat')).toEqual(['pg-10']);
    expect(await ids('?genre=business')).toEqual(['stax-money']);
    expect(await ids('?lang=de')).toEqual(['doab-9']);
    expect(await ids('?licence=cc-by')).toEqual(['stax-money']);
    expect(await ids('?read=here')).toEqual(['pg-10']);
    expect((await ids('?from=2019')).sort()).toEqual(['doab-9', 'stax-money']);
    expect(await ids('?to=2000')).toEqual([]);
    // Genres are made by the admins, so one nobody made is an empty shelf, not a mistake.
    expect(await ids('?genre=nope')).toEqual([]);
    expect((await call(mia, 'GET', '/v1/learning/books?genre=$ne')).status).toBe(400);
  });

  it('opens page by page, only for signed-in people, never as a file', async () => {
    const b = (await call<LearnBookPage>(mia, 'GET', '/v1/learning/books/pg-10')).body;
    expect(b.rules).toMatchObject({ read: 'here', copy: false, download: false });
    expect(b.contents.map((c) => c.title)).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3']);
    const p = (await call<LearnBookPart>(mia, 'GET', '/v1/learning/books/pg-10/parts/0')).body;
    expect(p.blocks[0]).toEqual({ t: 'p', s: ['The ', 'first', ' day.'] });
    expect((await api(h, 'GET', '/v1/learning/books/pg-10/parts/0')).status).toBe(401);
    expect((await call(mia, 'GET', '/v1/learning/books/pg-10/parts/9')).status).toBe(404);
    expect((await call(mia, 'GET', '/v1/learning/books/pg-10/parts/x')).status).toBe(400);
    // Not approved yet: nobody but the console sees it.
    expect((await call(mia, 'GET', '/v1/learning/books/pg-11')).status).toBe(404);
    expect((await call(mia, 'GET', '/v1/learning/books/pg-11/parts/0')).status).toBe(404);
    const l = (await call<LearnBookPage>(mia, 'GET', '/v1/learning/books/stax-money')).body;
    expect(l.rules).toMatchObject({ read: 'there', download: true });
    expect((await call(mia, 'GET', '/v1/learning/books/stax-money/parts/0')).status).toBe(404);
  });

  it('finds words inside a book', async () => {
    const r = (await call<LearnFound[]>(mia, 'GET', '/v1/learning/books/pg-10/find?q=whale')).body;
    expect(r.map((x) => [x.part, x.hit])).toEqual([[1, 'whale'], [1, 'Whale']]); // prettier-ignore
    expect((await call(mia, 'GET', '/v1/learning/books/pg-10/find?q=a')).status).toBe(400);
  });

  it('remembers place, bookmarks and shelves of each person alone', async () => {
    const lib = async (s: Session) => (await call<LearnReadingRow[]>(s, 'GET', '/v1/learning/library')).body; // prettier-ignore
    const at = (part: number, x: number) => call<{ percent: number; done: boolean }>(mia, 'POST', '/v1/learning/library/pg-10/progress', { part, at: x }); // prettier-ignore
    expect((await at(1, 0.5)).body.percent).toBe(50);
    const m = (await call<LearnMark>(mia, 'POST', '/v1/learning/library/pg-10/marks', { part: 1, at: 0.5, text: 'The little boat' })).body; // prettier-ignore
    await call(mia, 'PATCH', '/v1/learning/library/pg-10', { favourite: true });
    await call(mia, 'PATCH', '/v1/learning/library/stax-money', { saved: true });
    await call(ravi, 'POST', '/v1/learning/library/pg-10/progress', { part: 0, at: 0 });
    const mine = await lib(mia);
    expect(mine).toHaveLength(2);
    expect(mine.find((r) => r.book.id === 'pg-10')).toMatchObject({ part: 1, percent: 50, favourite: true, done: false, marks: [{ id: m.id }] }); // prettier-ignore
    expect(mine.find((r) => r.book.id === 'stax-money')).toMatchObject({ saved: true, openedAt: null }); // prettier-ignore
    expect((await lib(ravi))[0]).toMatchObject({ percent: 0, favourite: false, marks: [] });
    expect((await db().books.findOne({ _id: 'pg-10' }))!.readers).toBe(2);
    expect((await at(2, 1)).body).toMatchObject({ percent: 100, done: true });
    await call(mia, 'DELETE', `/v1/learning/library/pg-10/marks/${m.id}`);
    expect((await call<{ row: LearnReadingRow }>(mia, 'GET', '/v1/learning/library/pg-10')).body.row.marks).toEqual([]); // prettier-ignore
    await call(mia, 'DELETE', '/v1/learning/library');
    expect((await lib(mia)).every((r) => r.openedAt === null && r.percent === 0)).toBe(true);
    await call(mia, 'DELETE', '/v1/learning/library/pg-10');
    expect((await lib(mia)).map((r) => r.book.id)).toEqual(['stax-money']);
  });

  it('is decided on in the console: approve, hide, edit, add, and only by those who may', async () => {
    const at = '/v1/platform/learning/books';
    for (const [m, p] of [
      ['GET', ''],
      ['PUT', ''],
      ['GET', '/rows?state=review'],
      ['POST', '/rows'],
      ['POST', '/move'],
      ['POST', '/search'],
      ['POST', '/retry'],
      ['PATCH', '/rows/pg-10'],
      ['GET', '/rows/pg-11/parts/0'],
    ] as const)
      // prettier-ignore
      expect((await call(mia, m, at + p, m === 'GET' ? undefined : {})).status, p).toBe(403);
    const desk = (await call<LearnBookDesk>(staff, 'GET', at)).body;
    expect(desk.counts).toMatchObject({ published: 3, review: 1, failed: 2 });
    const rows = (await call<{ items: LearnBookRow[] }>(staff, 'GET', `${at}/rows?state=review`)).body.items; // prettier-ignore
    expect(rows[0]).toMatchObject({ id: 'pg-11', note: expect.stringMatching(/sexual/) });
    expect((await call(staff, 'GET', `${at}/rows/pg-11/parts/0`)).status).toBe(200);
    await call(staff, 'POST', `${at}/move`, { ids: ['pg-11', 'pg-12'], to: 'published' });
    expect((await call(mia, 'GET', '/v1/learning/books/pg-11')).status).toBe(200);
    // Nothing to read in it, so approving does nothing.
    expect((await call(mia, 'GET', '/v1/learning/books/pg-12')).status).toBe(404);
    await call(staff, 'POST', `${at}/move`, { ids: ['pg-11'], to: 'hidden', note: 'Not for us' });
    expect((await call(mia, 'GET', '/v1/learning/books/pg-11')).status).toBe(404);

    expect((await call(staff, 'PATCH', `${at}/rows/pg-10`, { licence: 'cc-by-nc' })).status).toBe(
      400,
    );
    await call(staff, 'PATCH', `${at}/rows/pg-10`, { age: 'kids', title: 'The Boat, Again' });
    expect((await list('?age=kids&q=again')).items.map((b) => b.id)).toEqual(['pg-10']);
    const own = { ...linked('x', 'Our Own Find').book, source: { name: 'Site', url: 'https://free.example.org/find' } }; // prettier-ignore
    const added = await call<LearnBookRow>(staff, 'POST', `${at}/rows`, own);
    expect(added.body.state, JSON.stringify(added.body)).toBe('review');
    expect((await call(staff, 'POST', `${at}/rows`, own)).status).toBe(409);
    const before = desk.policy;
    await call(staff, 'PUT', at, { ...before, hiddenGenres: ['business'] });
    expect((await list('?q=money')).items).toEqual([]);
    await call(staff, 'PUT', at, { ...before, on: false });
    expect((await call(mia, 'GET', '/v1/learning/books/pg-10')).status).toBe(404);
    await call(staff, 'PUT', at, { ...before, partsAnHour: 20 });
    const log = await h.app.get(TenantDb).platformAudit.countDocuments({ action: 'platform.learning_books' }); // prettier-ignore
    expect(log).toBeGreaterThanOrEqual(7);
  });

  it('reports reach the console with the book', async () => {
    await call(mia, 'POST', '/v1/learning/reports', { about: 'The Boat', item: 'book:pg-10', text: 'A chapter is missing' }); // prettier-ignore
    const rows = (await call<{ items: LearnBookRow[] }>(staff, 'GET', '/v1/platform/learning/books/rows?state=published&q=boat')).body.items; // prettier-ignore
    const one = await call<LearnBookRow>(
      staff,
      'GET',
      `/v1/platform/learning/books/rows/${rows[0]!.id}`,
    );
    expect(one.body.title).toBe(rows[0]!.title);
    expect(rows[0]!.openReports).toBe(1);
  });

  it('looks for new books every week and lets them wait for approval', async () => {
    const csv = 'Text#,Type,Issued,Title,Language,Authors,Subjects,LoCC,Bookshelves\n20,Text,2001,A New Old Book,en,"Poe, Ann, 1800-1870",Ships -- Fiction,PR,Category: Novels\n21,Text,2001,Too New,en,"Poe, Al, 1900-1990",Ships,PR,Category: Novels\n10,Text,2001,The Boat,en,"Doe, Jane, 1800-1870",Ships,PR,Category: Novels\n'; // prettier-ignore
    web.set('https://gutenberg.pglaf.org/cache/epub/feeds/', gzipSync(csv));
    const { policy } = await h.app.get(LearnBooksService).settings();
    expect(await imp.discover(policy, null)).toBe(1);
    expect((await call<LearnBookDesk>(staff, 'GET', '/v1/platform/learning/books')).body.error).toMatch(/503/); // prettier-ignore
    web.set(url(20), Buffer.from(bookHtml(chapter(1) + chapter(2))));
    while (await imp.fetchNext());
    expect((await db().books.findOne({ _id: 'pg-20' }))!.state).toBe('review');
  });

  it('takes a book away when its page is gone', async () => {
    await db().books.updateMany({}, { $set: { triedAt: ago(24 * 40) } });
    await imp.tryLink();
    await imp.tryLink();
    expect((await list('?read=there')).items).toEqual([]);
  });
});
