import { crc32, deflateSync } from 'node:zlib';
import { zipSync, strToU8 } from 'fflate';
import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type LearnBookList,
  type LearnBookPage,
  type LearnBookPart,
  type LearnBookStart,
  type LearnNote,
  type LearnNotePage,
  type LearnReadingRow,
  type LearnShelves,
  type LibraryBookPage,
  type LibraryBulkRow,
  type LibraryDesk,
  type LibraryList,
  type LibraryLogRow,
  type LibraryMoved,
  type LibraryPart,
  type LibraryReport,
  type Session,
} from '@sampledge/contracts';
import { greatBooksMigration } from '../src/database/migrations/203-great-books.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { LearnBookImport } from '../src/learning/book-import.service.js';
import { LearnBooksService } from '../src/learning/books.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Digital Library Management (docs/learning-hub.md → Digital library): MADP's side and the reader's. */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
let h: Harness;
let mia: Session;
let desk: LibraryDesk;

const admin = <T>(method: string, path = '', body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/library${path}`, {
    token: MADP,
    ...(body === undefined ? {} : { body }),
  });
const send = async <T>(path: string, bytes: Uint8Array, method = 'POST') => {
  const r = await fetch(`${h.url}/v1/panel-network/admin/library${path}`, {
    method,
    headers: { authorization: `Bearer ${MADP}`, 'content-type': 'application/octet-stream', 'x-madp-actor': 'Asha' }, // prettier-ignore
    body: Buffer.from(bytes),
  });
  return { status: r.status, body: (await r.json()) as T };
};
const me = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/learning/${path}`, { token: mia.accessToken, ...(body === undefined ? {} : { body }) }); // prettier-ignore
const book = (more: Record<string, unknown> = {}) => ({
  title: 'पंच परमेश्वर',
  subtitle: 'The Holy Panchayat',
  authors: ['Premchand'],
  text: 'दो मित्रों और न्याय की कहानी।',
  genres: ['fiction'],
  lang: 'hi',
  licence: 'pd',
  source: { name: 'Our own edition', url: '' },
  age: 'general',
  rating: 'all',
  ...more,
});
const page = (title: string, ...paras: string[]) =>
  `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><script>alert(1)</script></head><body><h2>${title}</h2>${paras.map((p) => `<p>${p}</p>`).join('')}</body></html>`;
const FILL = 'जुम्मन शेख और अलगू चौधरी में गाढ़ी मित्रता थी। साझे में खेती होती थी, कुछ लेन-देन में भी साझा था। '; // prettier-ignore
const epub = (chapters: string[], title = 'पंच परमेश्वर') =>
  Buffer.from(zipSync({
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>'),
    'OEBPS/book.opf': strToU8(`<package><metadata><dc:title>${title}</dc:title><dc:creator>Premchand</dc:creator><dc:language>hi</dc:language><meta name="cover" content="c"/></metadata><manifest><item id="c" href="c.png" media-type="image/png"/>${chapters.map((_, i) => `<item id="p${i}" href="p%20${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${chapters.map((_, i) => `<itemref idref="p${i}"/>`).join('')}</spine></package>`),
    'OEBPS/c.png': PNG,
    ...Object.fromEntries(chapters.map((c, i) => [`OEBPS/p ${i}.xhtml`, strToU8(c)])),
  })); // prettier-ignore
/** A white picture of that size. */
const picture = (w: number, h: number) => {
  const chunk = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8; // grey, 8 bits
  return Buffer.concat([PNG.subarray(0, 8), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.alloc((w + 1) * h, 255))), chunk('IEND', Buffer.alloc(0))]); // prettier-ignore
};
/** One red dot. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'); // prettier-ignore

beforeAll(async () => {
  h = await startHarness(
    { PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP },
    { strictSecurity: true },
  );
  const t = await registerTenant(h);
  mia = await inviteAndLogin(h, t.session, t.slug, 'Mia Chen');
  h.app.get(LearnBookImport).readStarter = () => null;
}, 60_000);
afterAll(() => h.close());

describe('the library that comes with the app', () => {
  it('brings in whole books of many languages, comics and stories, once', async () => {
    const imp = h.app.get(LearnBookImport);
    expect(await imp.seedWorld()).toBe(true);
    expect(await imp.seedWorld()).toBe(false);
    // Thai and the great books of India are enough here; every text is looked at below.
    const db = h.app.get(TenantDb).learning;
    await db.books.updateMany({ _id: { $regex: '^ws-(?!th-)' } }, { $set: { state: 'hidden' } });
    for (const _ of ['th', 'hi', 'en']) expect(await imp.shipped()).toBe(true);
    expect(await imp.shipped()).toBe(false);
    const gita = (await me<LearnBookPage>('GET', 'books/mg-hi-gita')).body;
    expect(gita).toMatchObject({ licence: 'cc-by-sa', rules: { read: 'here', copy: true } });
    expect(gita.parts).toBe(18);
    const first = (await me<LearnBookPart>('GET', 'books/mg-hi-gita/parts/0')).body;
    expect(JSON.stringify(first.blocks[0])).toContain('धर्मक्षेत्रे कुरुक्षेत्रे');
    const start = (await me<LearnBookStart>('GET', 'books/start')).body;
    expect(start.langs.length).toBeGreaterThan(30);
    expect(start.langs[0]!.id).toBe('hi');
    expect(start.langs.find((l) => l.id === 'ks')).toMatchObject({ rtl: true, region: 'india' });
    expect(start.ages.find((a) => a.id === 'kids')!.n).toBeGreaterThan(1500);

    const thai = (await me<LearnBookList>('GET', 'books?lang=th&form=text')).body.items;
    expect(thai).toHaveLength(4);
    const b = (await me<LearnBookPage>('GET', `books/${thai[0]!.id}`)).body;
    expect(b.rules).toMatchObject({ read: 'here', copy: true });
    expect(b.credit).toContain('Wikisource');
    const p = await me<LearnBookPart>('GET', `books/${b.id}/parts/0`);
    expect(p.body.blocks.length).toBeGreaterThan(0);
  }, 60_000);

  it('has a text for every book that promises one', async () => {
    const imp = h.app.get(LearnBookImport);
    const world = imp.readWorld()!;
    for (const lang of new Set(world.books.flatMap((b) => b.text ?? []))) {
      const texts = await imp.readTexts(lang);
      for (const b of world.books.filter((x) => x.text === lang)) {
        const parts = texts[b.id];
        expect(parts?.length, b.id).toBeGreaterThan(0);
        const words = parts!.reduce((n, p) => n + p.words, 0);
        expect(words, b.id).toBeGreaterThan(800);
        const raw = JSON.stringify(parts);
        expect(raw, b.id).not.toMatch(/\{\{|\[\[|<\/?(ref|div|span)\b/);
      }
    }
  }, 120_000);

  it('has the great books of India whole, in Hindi and in English', async () => {
    const imp = h.app.get(LearnBookImport);
    const world = new Map(imp.readWorld()!.books.map((b) => [b.id, b.book]));
    const [hi, en] = [await imp.readTexts('hi'), await imp.readTexts('en')];
    const all = (id: string) =>
      (hi[id] ?? en[id])!.map((p) => p.blocks.map((b) => b.s.join('')).join('\n')).join('\n');
    expect(hi['mg-hi-gita']).toHaveLength(18);
    expect(hi['mg-hi-mahabharat']).toHaveLength(25);
    expect(hi['mg-hi-ashtavakra']).toHaveLength(20);
    expect(hi['mg-hi-chanakya']).toHaveLength(17);
    expect(en['mg-en-ashtavakra']).toHaveLength(22);
    expect(en['mg-en-chanakya']).toHaveLength(18);
    // Every doha of the seven kaands, none skipped.
    const kaands = new Map<string, number[]>();
    for (const p of hi['mg-hi-ramcharitmanas']!) {
      const list = kaands.get(p.title.split(':')[0]!) ?? [];
      kaands.set(p.title.split(':')[0]!, list);
      for (const b of p.blocks)
        if (/^(दोहा|सोरठा)$/.test(b.s[1] ?? ''))
          for (const m of b.s.join('').matchAll(/॥([०-९]+)(?:\([^)]*\))?॥/g))
            list.push(Number([...m[1]!].map((c) => '०१२३४५६७८९'.indexOf(c)).join('')));
    }
    expect([...kaands.values()].map((l) => Math.max(...l))).toEqual([
      361, 326, 46, 30, 60, 121, 130,
    ]);
    for (const [name, l] of kaands) expect(new Set(l).size, name).toBe(Math.max(...l));
    for (const id of [...world.keys()].filter((x) => x.startsWith('mg-'))) {
      expect(all(id), id).not.toMatch(/undefined|\uFFFD|[|{}<>]/);
      expect(world.get(id)!.credit, id).toBeTruthy();
    }
    // Nothing is left out in silence.
    expect(all('mg-hi-chanakya')).toContain('यहाँ नहीं दिया गया');
    expect(all('mg-en-chanakya')).toContain('left out here');
  }, 60_000);

  it('adds their shelf where an admin has saved the shelves before, once', async () => {
    const mongo = await MongoClient.connect(h.mongoUrl);
    const db = mongo.db(h.dbName);
    const t = db.collection<{ _id: string; policy: { collections: { id: string }[] } }>('learn_settings'); // prettier-ignore
    const kept = await t.findOne({ _id: 'knowledge' });
    await t.replaceOne({ _id: 'knowledge' }, { policy: { collections: [{ id: 'mine' }] } }, { upsert: true }); // prettier-ignore
    await greatBooksMigration.up(db);
    await greatBooksMigration.up(db);
    const now = await t.findOne({ _id: 'knowledge' });
    expect(now!.policy.collections.map((c) => c.id)).toEqual(['mahan-granth', 'mine']);
    if (kept) await t.replaceOne({ _id: 'knowledge' }, kept);
    else await t.deleteOne({ _id: 'knowledge' });
    await mongo.close();
  });

  it('turns the pages of a comic, taking each from its source once', async () => {
    const comic = (await me<LearnBookList>('GET', 'books?lang=hi&form=pages')).body;
    expect(comic.total).toBe(2);
    const b = (await me<LearnBookPage>('GET', 'books/pc-hi-01')).body;
    expect(b).toMatchObject({
      form: 'pages',
      licence: 'cc-by',
      rules: { read: 'here', copy: true },
    });
    expect(b.pages).toHaveLength(4);
    expect(b.cover).toBe(b.pages[0]!.id);
    const asked: string[] = [];
    h.app.get(LearnBooksService).fetchPicture = async (url) => {
      asked.push(url);
      return PNG;
    };
    for (let i = 0; i < 2; i++) {
      const r = await fetch(`${h.url}/v1/learning/books/pictures/${b.pages[1]!.id}`);
      expect(r.status).toBe(200);
      expect(r.headers.get('content-type')).toBe('image/png');
    }
    expect(asked).toEqual([expect.stringContaining('/low-res/hi_Pepper-and-Carrot_by-David-Revoy_E01P01.jpg')]); // prettier-ignore
    expect((await fetch(`${h.url}/v1/learning/books/pictures/nope`)).status).toBe(404);
    const half = await me<{ percent: number }>('POST', 'library/pc-hi-01/progress', { part: 2, at: 0 }); // prettier-ignore
    expect(half.body.percent).toBe(50);
  });

  it('fills the home page: Hindi, every regional language, comics, kids and heritage', async () => {
    const s = (await me<LearnShelves>('GET', 'books/shelves')).body;
    expect(s.home.map((r) => r.id)).toEqual(['mahan-granth', 'hindi', 'regional', 'international', 'comics', 'kids', 'heritage']); // prettier-ignore
    expect(s.home[0]!.find).toBeNull();
    expect(s.home[2]!.langs.map((l) => l.id)).toContain('kok');
    expect(s.home[2]!.langs.map((l) => l.id)).not.toContain('hi');
    expect(s.home[4]!.books.every((b) => b.form === 'pages')).toBe(true);
    await me('PUT', 'follow', { langs: ['ta'] });
    await me('PATCH', 'follow', { langs: ['ta'] });
    const t = (await me<LearnShelves>('GET', 'books/shelves')).body;
    expect(t.home[2]!.langs[0]!.id).toBe('ta');
  });
});

describe('MADP’s admins', () => {
  let id = '';
  it('are let in by the key alone', async () => {
    const r = await api(h, 'GET', '/v1/panel-network/admin/library', { token: mia.accessToken });
    expect(r.status).toBe(401);
    desk = (await admin<LibraryDesk>('GET')).body;
    expect(desk.total).toBeGreaterThan(2000);
    expect(desk.langs.find((l) => l.id === 'mni')).toMatchObject({ n: 0, on: true });
  });

  it('make a language, a genre and a subgenre without a developer', async () => {
    expect((await admin('PUT', '/shelves/langs/bho', { own: 'भोजपुरी', name: 'Bhojpuri', region: 'india' })).status).toBe(200); // prettier-ignore
    expect((await admin('PUT', '/shelves/genres/indian-folk-tales', { name: 'Indian Folk Tales', look: 'folktales' })).status).toBe(200); // prettier-ignore
    const r = await admin<LibraryDesk>('PUT', '/shelves/genres/moral-stories', { name: 'Moral Stories', parent: 'indian-folk-tales', look: 'children' }); // prettier-ignore
    expect(r.body.genres.find((g) => g.id === 'moral-stories')).toMatchObject({ parent: 'indian-folk-tales', on: true }); // prettier-ignore
    expect((await admin('PUT', '/shelves/genres/again', { name: 'Moral stories' })).status).toBe(
      409,
    );
    expect((await admin('PUT', '/shelves/ages/kids-bedtime', { name: 'Bedtime' })).status).toBe(
      200,
    );
  });

  it('add a draft that says what is missing, and can’t publish it before that', async () => {
    expect((await admin('POST', '/books', { book: book({ lang: 'xx' }) })).status).toBe(400);
    expect((await admin('POST', '/books', { book: book({ isbn: '9780000000001' }) })).status).toBe(400); // prettier-ignore
    const r = await admin<LibraryBookPage>('POST', '/books', { book: book({ genres: ['moral-stories'], text: '' }) }); // prettier-ignore
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    id = r.body.id;
    expect(r.body).toMatchObject({ state: 'draft', genres: ['indian-folk-tales', 'moral-stories'], look: 'folktales' }); // prettier-ignore
    expect(r.body.missing).toEqual(['Description', 'Book File']);
    const m = await admin<LibraryMoved>('POST', '/move', { ids: [id], to: 'published' });
    expect(m.body).toMatchObject({ moved: [], stayed: [{ why: ['Description', 'Book File'] }] });
    expect((await me('GET', `books/${id}`)).status).toBe(404);
    const twin = await admin('POST', '/books', { book: book() });
    expect(twin.status).toBe(409);
  });

  it('upload an EPUB: chapters, cover, nothing that runs', async () => {
    const r = await send<{ book: LibraryBookPage; about: { title: string } }>(`/books/${id}/file?format=epub`, epub([page('भाग १', FILL.repeat(4), 'खाला ने कहा, मेरी जायदाद लौटा दो।'), page('भाग २', FILL.repeat(3), 'पंच में परमेश्वर वास करते हैं।')])); // prettier-ignore
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.about.title).toBe('पंच परमेश्वर');
    expect(r.body.book).toMatchObject({ parts: 2, coverOwn: true, missing: ['Description'] });
    expect(r.body.book.contents.map((c) => c.title)).toEqual(['भाग १', 'भाग २']);
    const p = await admin<LearnBookPart>('GET', `/books/${id}/parts/0`);
    expect(JSON.stringify(p.body)).not.toContain('alert');
    expect((await send(`/books/${id}/file?format=epub`, Buffer.from('not a zip at all'))).status).toBe(400); // prettier-ignore
    await admin('PATCH', `/books/${id}`, { text: 'न्याय की कहानी' });
    const m = await admin<LibraryMoved>('POST', '/move', { ids: [id], to: 'published' });
    expect(m.body.moved).toEqual([id]);
    const shown = (await me<LearnBookPage>('GET', `books/${id}`)).body;
    expect(shown.rules).toMatchObject({ read: 'here', copy: false });
    // Nobody outside learns who added it or what the permission says.
    expect(JSON.stringify(shown)).not.toMatch(/Asha|madp|"by"|permission/i);
  });

  it('write key points for a chapter, which readers see and which never touch the text', async () => {
    const path = `/books/${id}/parts/1/aid`;
    const aid = {
      points: ['दोस्ती से बड़ा न्याय है।'],
      words: [{ word: 'पंच', means: 'गाँव का न्यायाधीश' }],
      question: 'आप क्या करते?',
    };
    const before = (await me<LearnBookPart>('GET', `books/${id}/parts/1`)).body;
    expect(before.aid).toBeNull();
    const r = await admin<LibraryBookPage>('PUT', path, aid);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.contents.map((c) => c.aid)).toEqual([false, true]);
    expect(r.body.log[0]).toMatchObject({ action: 'key points saved', detail: 'भाग २' });
    const now = (await me<LearnBookPart>('GET', `books/${id}/parts/1`)).body;
    expect(now).toEqual({ ...before, aid });
    expect((await admin('PUT', path, { points: ['x'.repeat(301)] })).status).toBe(400);
    expect((await admin('PUT', `/books/${id}/parts/9/aid`, aid)).status).toBe(404);
    // Only MADP writes them.
    const other = await api(h, 'PUT', `/v1/panel-network/admin/library${path}`, { token: mia.accessToken, body: aid }); // prettier-ignore
    expect([401, 403]).toContain(other.status);
  });

  it('put pictures between the paragraphs, hide them and take them back', async () => {
    const at = `/books/${id}/parts/1/art`;
    const png = await send<{ pic: string; w: number }>(`/books/${id}/art`, picture(800, 600));
    expect(png.status, JSON.stringify(png.body)).toBe(200);
    const about = { pic: png.body.pic, kind: 'diagram', after: 0, alt: 'पंचायत के पाँच पंच', caption: 'पंचायत', credit: 'Library team', licence: 'owner' }; // prettier-ignore
    expect((await admin('POST', at, { ...about, licence: 'cc-by-nc' })).status).toBe(400);
    expect((await admin('POST', at, { ...about, alt: '' })).status).toBe(400);
    expect((await admin('POST', at, { ...about, after: 999 })).status).toBe(400);
    const before = (await me<LearnBookPart>('GET', `books/${id}/parts/1`)).body;
    const r = await admin<LibraryPart>('POST', at, about);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.art).toMatchObject([{ kind: 'diagram', state: 'on', w: 800, h: 600, after: 0 }]);
    // The same picture can't be put in twice, and never into another book.
    expect((await admin('POST', at, about)).status).toBe(404);
    const seen = (await me<LearnBookPart>('GET', `books/${id}/parts/1`)).body;
    expect(seen.blocks).toEqual(before.blocks);
    expect(seen.art).toHaveLength(1);
    // What the team knows about it is not for readers.
    expect(JSON.stringify(seen.art)).not.toMatch(/state|why|hand/);
    const one = `${at}/${r.body.art[0]!.id}`;
    expect((await admin<LibraryPart>('PATCH', one, { state: 'off' })).body.art[0]!.state).toBe(
      'off',
    );
    expect((await me<LearnBookPart>('GET', `books/${id}/parts/1`)).body.art).toEqual([]);
    expect((await admin<LibraryPart>('PATCH', one, { state: 'on', caption: 'पाँच पंच' })).body.art[0]).toMatchObject({ state: 'on', caption: 'पाँच पंच' }); // prettier-ignore
    const next = await send<{ pic: string }>(`/books/${id}/art`, picture(640, 900));
    const swapped = await admin<LibraryPart>('POST', at, { ...about, pic: next.body.pic, instead: r.body.art[0]!.id }); // prettier-ignore
    expect(swapped.body.art).toMatchObject([{ w: 640, h: 900 }]);
    const page = (await admin<LibraryBookPage>('GET', `/books/${id}`)).body;
    expect(page.contents.map((c) => c.pictures)).toEqual([0, 1]);
    expect(page.log[0]).toMatchObject({ action: 'picture replaced' });
    expect((await admin<LibraryBookPage>('PUT', `/books/${id}/cards`, { on: false })).body.cards).toBe(false); // prettier-ignore
    expect((await me<LearnBookPart>('GET', `books/${id}/parts/1`)).body.cards).toBe(false);
    await admin('PUT', `/books/${id}/cards`, { on: true });
    const other = await api(h, 'POST', `/v1/panel-network/admin/library${at}`, { token: mia.accessToken, body: about }); // prettier-ignore
    expect([401, 403]).toContain(other.status);
  });

  it('replace the file, and every highlight, note, bookmark and place stays', async () => {
    const quote = 'पंच में परमेश्वर वास करते हैं।';
    const part = (await me<LearnBookPart>('GET', `books/${id}/parts/1`)).body;
    const text = part.blocks.map((b) => b.s.join('')).join('\n');
    const from = text.indexOf(quote);
    const n = await me<LearnNote>('POST', 'notes', { kind: 'book', item: id, part: 1, scope: 'words', from, to: from + quote.length, text: 'सबसे सुंदर पंक्ति' }); // prettier-ignore
    expect(n.status, JSON.stringify(n.body)).toBe(200 + (n.status % 100));
    expect(n.body.page).toBe(2);
    await me('POST', `library/${id}/progress`, { part: 0, at: 1 });
    await me('POST', `library/${id}/progress`, { part: 0, at: 1 });
    await me('POST', `library/${id}/progress`, { part: 1, at: 0.5 });
    await me('POST', `library/${id}/marks`, { part: 0, at: 0.9, text: 'खाला ने कहा' });
    const r = await send<{ book: LibraryBookPage }>(`/books/${id}/file?format=html`, Buffer.from(`<html><body><h1>नई भूमिका</h1><p>${FILL.repeat(2)}</p><h1>भाग १</h1><p>${FILL.repeat(5)}</p><p>खाला ने कहा, मेरी जायदाद लौटा दो।</p><h1>भाग २</h1><p>सुनो। ${quote}</p><p>${FILL}</p></body></html>`)); // prettier-ignore
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.book.contents).toHaveLength(3);
    const notes = (await me<LearnNotePage>('GET', `notes?item=${id}`)).body.items;
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ part: 2, partTitle: 'भाग २', scope: 'words', text: 'सबसे सुंदर पंक्ति' }); // prettier-ignore
    const now = (await me<LearnBookPart>('GET', `books/${id}/parts/2`)).body;
    expect(notes[0]!.page).toBe(3);
    // What was written for a chapter went along with it.
    expect(now.aid?.question).toBe('आप क्या करते?');
    expect(now.art).toMatchObject([{ kind: 'diagram', w: 640 }]);
    expect(r.body.book.contents.map((c) => c.aid)).toEqual([false, false, true]);
    expect((await admin<LibraryBookPage>('PUT', `/books/${id}/parts/2/aid`, {})).body.contents.some((c) => c.aid)).toBe(false); // prettier-ignore
    expect(now.blocks.map((b) => b.s.join('')).join('\n').slice(notes[0]!.from, notes[0]!.to)).toBe(quote); // prettier-ignore
    const row = (await me<{ row: LearnReadingRow }>('GET', `library/${id}`)).body.row;
    expect(row.part).toBe(2);
    expect(row.marks[0]!.part).toBe(1);
    expect(row.read).toEqual([1]);
  });

  it('keep the licence honest', async () => {
    expect((await admin('PATCH', `/books/${id}`, { licence: 'cc-by-nc' })).status).toBe(400);
    const nc = await admin<LibraryBookPage>('POST', '/books', { book: book({ title: 'केवल कड़ी', licence: 'cc-by-nc-nd', source: { name: 'Somewhere', url: 'https://books.example.org/1' } }) }); // prettier-ignore
    expect(nc.body.missing).toEqual([]);
    expect((await send(`/books/${nc.body.id}/file?format=html`, Buffer.from(page('x', FILL)))).status).toBe(400); // prettier-ignore
    const own = await admin<LibraryBookPage>('POST', '/books', { book: book({ title: 'नई किताब', licence: 'owner' }) }); // prettier-ignore
    expect(own.body.missing).toContain('Rights holder and their permission');
  });

  it('replace a file in pieces, because servers in between refuse large uploads', async () => {
    const f = epub([page('भाग १', FILL.repeat(4), 'खाला ने कहा, मेरी जायदाद लौटा दो।'), page('भाग २', FILL.repeat(3), 'पंच में परमेश्वर वास करते हैं।'), page('भाग ३', FILL.repeat(3), 'समाप्त')]); // prettier-ignore
    const half = Math.ceil(f.length / 2);
    const part = (n: number, set = 'upload-1') =>
      send(`/books/${id}/pieces/${n}?set=${set}`, f.subarray(n * half, (n + 1) * half));
    expect((await part(1)).status).toBe(200);
    expect((await send(`/books/${id}/file?format=epub&set=upload-1&of=2`, new Uint8Array())).status).toBe(400); // prettier-ignore
    expect((await part(0)).status).toBe(200);
    const r = await send<{ book: LibraryBookPage }>(`/books/${id}/file?format=epub&set=upload-1&of=2`, new Uint8Array()); // prettier-ignore
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.book.parts).toBe(3);
    expect(await h.app.get(TenantDb).learning.bookPics.countDocuments({ book: id, set: /^file:/ })).toBe(0); // prettier-ignore
  });

  it('check a file sent in pieces as a whole, and never hand out a piece', async () => {
    // the standard harmless test text every virus check knows, cut in the middle
    const bad = [
      `<!doctype html><p>${FILL}</p>X5O!P%@AP[4\\PZX54(P^)7CC)7}`,
      '$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
    ];
    for (const [n, b] of bad.entries())
      expect((await send(`/books/${id}/pieces/${n}?set=bad-file`, Buffer.from(b))).status).toBe(
        200,
      );
    const pics = h.app.get(TenantDb).learning.bookPics;
    const piece = await pics.findOne({ book: id, set: 'file:bad-file' });
    expect((await me('GET', `books/pictures/${piece!._id}`)).status).toBe(404);
    expect(
      (await send(`/books/${id}/file?format=html&set=bad-file&of=2`, new Uint8Array())).status,
    ).toBe(422);
    expect((await me<LearnBookPage>('GET', `books/${id}`)).body.parts).toBe(3);
  });

  it('upload a comic page by page, schedule it, and it appears at its time', async () => {
    const c = await admin<LibraryBookPage>('POST', '/books', { book: book({ title: 'चित्रकथा', genres: ['comics'], licence: 'owner', holder: 'Our studio', permission: 'Letter of 2 December', age: 'kids-bedtime' }) }); // prettier-ignore
    const cid = c.body.id;
    for (const n of [0, 1, 2]) expect((await send(`/books/${cid}/pages/${n}?set=one-set`, PNG)).status).toBe(200); // prettier-ignore
    expect((await send(`/books/${cid}/pages/3?set=one-set`, Buffer.from('<svg onload=alert(1)>'))).status).toBe(400); // prettier-ignore
    expect((await admin('POST', `/books/${cid}/pages`, { set: 'one-set', count: 4 })).status).toBe(
      400,
    );
    expect((await send(`/books/${cid}/pieces/0?set=one-set-words`, Buffer.from(JSON.stringify(['एक था राजा'])))).status).toBe(200); // prettier-ignore
    const done = await admin<LibraryBookPage>('POST', `/books/${cid}/pages`, { set: 'one-set', count: 3, pieces: 1 }); // prettier-ignore
    expect(done.body).toMatchObject({ form: 'pages', missing: [], parts: 3 });
    expect((await admin('POST', '/move', { ids: [cid], to: 'scheduled', at: '2020-01-01T00:00:00Z' })).status).toBe(400); // prettier-ignore
    const at = new Date(Date.now() + 3_600_000).toISOString();
    expect((await admin<LibraryMoved>('POST', '/move', { ids: [cid], to: 'scheduled', at })).body.moved).toEqual([cid]); // prettier-ignore
    const imp = h.app.get(LearnBookImport);
    expect(await imp.publishDue()).toBe(false);
    await h.app.get(TenantDb).learning.books.updateOne({ _id: cid }, { $set: { publishAt: new Date() } }); // prettier-ignore
    expect(await imp.publishDue()).toBe(true);
    const found = (await me<LearnBookList>('GET', 'books?age=kids&form=pages&lang=hi')).body.items;
    expect(found.map((b) => b.id)).toContain(cid);
    expect((await me<unknown[]>('GET', `books/${cid}/find?q=राजा`)).body).toHaveLength(1);
    await imp.tidy();
    expect((await me<LearnBookPage>('GET', `books/${cid}`)).body.pages).toHaveLength(3);
  });

  it('add many at once from a sheet, after a look at what is wrong', async () => {
    const books = [
      book({ title: 'सेवा' }),
      book({ title: 'सेवा' }),
      book({ title: 'बिना भाषा', lang: undefined }),
      book({ title: 'पंच परमेश्वर' }),
      book({ title: 'ईदगाह', genres: ['nothing'] }),
    ];
    const dry = await admin<{ rows: LibraryBulkRow[]; added: number }>('POST', '/bulk', { books });
    expect(dry.body.added).toBe(0);
    expect(dry.body.rows.map((r) => r.errors.length)).toEqual([0, 1, 1, 1, 1]);
    expect(dry.body.rows[2]!.errors).toEqual(['Language is missing']);
    expect(dry.body.rows[3]!.twin?.id).toBe(id);
    const wet = await admin<{ rows: LibraryBulkRow[]; added: number }>('POST', '/bulk', { books, dry: false }); // prettier-ignore
    expect(wet.body.added).toBe(1);
    const drafts = (await admin<LibraryList>('GET', '/books?state=draft&q=सेवा')).body;
    expect(drafts.items.map((b) => b.title)).toEqual(['सेवा']);
  });

  it('see a report, settle it, unpublish, archive, remove and bring back; the log knows it all', async () => {
    await me('POST', 'reports', { about: 'पंच परमेश्वर', item: `book:${id}`, text: 'A page is missing' }); // prettier-ignore
    const [r] = (await admin<LibraryReport[]>('GET', '/reports')).body;
    expect(r).toMatchObject({ book: id, text: 'A page is missing' });
    expect((await admin<LibraryList>('GET', '/books?reported=yes')).body.total).toBe(1);
    await admin('PATCH', `/reports/${r!.id}`, { open: false, note: 'Checked' });
    expect((await admin<LibraryReport[]>('GET', '/reports')).body).toHaveLength(0);
    for (const to of ['hidden', 'archived', 'removed', 'draft', 'published'])
      expect((await admin<LibraryMoved>('POST', '/move', { ids: [id], to })).body.moved, to).toEqual([id]); // prettier-ignore
    // Taken away and brought back: what the reader wrote is still there.
    expect((await me<LearnNotePage>('GET', `notes?item=${id}`)).body.items).toHaveLength(1);
    const log = (await admin<{ items: LibraryLogRow[] }>('GET', `/log?book=${id}`)).body.items;
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(['added', 'file added', 'file replaced', 'edited', 'remove', 'report settled'])); // prettier-ignore
    expect(log.some((l) => l.by === 'Asha')).toBe(true);
  });

  it('switch shelves off, and delete only empty ones', async () => {
    expect((await admin('DELETE', '/shelves/genres/indian-folk-tales')).status).toBe(409);
    expect((await admin('DELETE', '/shelves/langs/bho')).status).toBe(200);
    await admin('PUT', '/shelves/langs/kok', { own: 'कोंकणी', name: 'Konkani', region: 'india', on: false }); // prettier-ignore
    expect((await me<LearnBookStart>('GET', 'books/start')).body.langs.map((l) => l.id)).not.toContain('kok'); // prettier-ignore
    expect((await me<LearnBookList>('GET', 'books?lang=kok')).body.total).toBe(0);
    const t = await admin<LibraryDesk>('PUT', '/template', { must: ['authors', 'isbn'], off: ['edition'] }); // prettier-ignore
    expect(t.body.template.must).toContain('isbn');
    expect((await admin<LibraryBookPage>('GET', `/books/${id}`)).body.missing).toEqual(['ISBN']);
    const cols = desk.collections.map((c) => (c.id === 'comics' ? { ...c, name: 'Chitrakatha' } : c)); // prettier-ignore
    expect((await admin('PUT', '/collections', { collections: cols })).status).toBe(200);
    expect((await me<LearnShelves>('GET', 'books/shelves')).body.home.map((x) => x.name)).toContain('Chitrakatha'); // prettier-ignore
  });
});
