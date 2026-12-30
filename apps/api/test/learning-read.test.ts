import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_LEARN_KNOWLEDGE_POLICY,
  LearnCollectionSchema,
  learnSlice,
  type LearnBookPart,
  type LearnDesk,
  type LearnKept,
  type LearnKnowledgePolicy,
  type LearnList,
  type LearnListPage,
  type LearnNote,
  type LearnNotePage,
  type LearnShelves,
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
let noor: Session;
let staff: Session;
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

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  mia = await inviteAndLogin(h, t.session, t.slug, 'Mia Chen');
  ravi = await inviteAndLogin(h, t.session, t.slug, 'Ravi Kumar');
  noor = await inviteAndLogin(h, t.session, t.slug, 'Noor Khan');
  staff = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, staff, 'admin');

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

  it('not in the news: nothing somebody reads there is kept', async () => {
    const body = { kind: 'news', item: 'x', scope: 'words', from: 0, to: 11 };
    expect((await call(mia, 'POST', 'notes', body)).status).toBe(400);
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

  it('reading lists hold books in the order they were added', async () => {
    const l = (await call<LearnList>(mia, 'POST', 'lists', { kind: 'list', name: 'Weekend', ink: 'pink' })).body; // prettier-ignore
    for (const x of [
      { kind: 'book', item: 'pg-11' },
      { kind: 'book', item: 'pg-10' },
      { kind: 'book', item: 'pg-10' },
    ])
      // prettier-ignore
      expect((await call(mia, 'PUT', `lists/${l.id}/items`, { ...x, on: true })).status).toBe(200);
    expect((await call(mia, 'PUT', `lists/${l.id}/items`, { kind: 'book', item: 'pg-99', on: true })).status).toBe(404); // prettier-ignore
    const p = await get<LearnListPage>(mia, `lists/${l.id}`);
    expect(p.books.map((x) => x.id)).toEqual(['pg-10', 'pg-11']);
    expect((await call(mia, 'PUT', `lists/${l.id}/items`, { kind: 'news', item: 'x', on: true })).status).toBe(400); // prettier-ignore
    expect((await call(ravi, 'GET', `lists/${l.id}`)).status).toBe(404);
    await call(mia, 'PUT', `lists/${l.id}/items`, { kind: 'book', item: 'pg-10', on: false });
    expect((await get<LearnListPage>(mia, `lists/${l.id}`)).n).toBe(1);
  });

  it('My Notes brings notes, highlights and bookmarks of all books together', async () => {
    const before = await get<LearnKept>(noor, 'kept');
    expect(before).toMatchObject({ items: [], total: 0, books: [], past: null });
    const add = async (item: string, more: object) => (await call<LearnNote>(noor, 'POST', 'notes', { kind: 'book', item, ...more })).body; // prettier-ignore
    const words = await add('pg-10', { part: 1, scope: 'words', from: 4, to: 15, ink: 'pink', text: 'So calm' }); // prettier-ignore
    const note = await add('pg-10', { part: 0, scope: 'page', text: 'The harbour' });
    await call(noor, 'POST', 'library/pg-11/marks', { part: 2, at: 0, text: 'The little boat' });
    const all = await get<LearnKept>(noor, 'kept');
    expect(all.counts).toEqual({ own: 0, notes: 1, marks: 1, bookmarks: 1 });
    expect(all.items.map((x) => x.is)).toEqual(['bookmarks', 'notes', 'marks']);
    expect(all.books.map((b) => [b.book.id, b.n])).toEqual([['pg-10', 2], ['pg-11', 1]]); // prettier-ignore
    expect(all.items[0]).toMatchObject({ mark: { item: 'pg-11', title: 'The Clue', part: 2, partTitle: 'Chapter 3' } }); // prettier-ignore
    expect((await get<LearnKept>(noor, 'kept?sort=old')).items[0]).toMatchObject({ is: 'marks' });
    const ids = async (q: string) =>
      (await get<LearnKept>(noor, `kept?${q}`)).items.map((x) => (x.is === 'bookmarks' ? x.mark.item : x.note.id)); // prettier-ignore
    expect(await ids('only=notes')).toEqual([note.id]);
    expect(await ids('only=bookmarks')).toEqual(['pg-11']);
    expect(await ids('ink=pink')).toEqual([words.id]);
    expect(await ids('item=pg-11')).toEqual(['pg-11']);
    expect(await ids('q=CALM%20boat')).toEqual([words.id]);
    expect(await ids('q=clue')).toEqual(['pg-11']);
    expect(await ids('q=harbour&only=marks')).toEqual([]);
    expect((await call(noor, 'GET', 'kept?owner=x')).status).toBe(400);
    // Only what is his; and a line of today is not from the past.
    expect(all.past).toBeNull();
    expect((await get<LearnKept>(mia, 'kept')).items.some((x) => x.is !== 'bookmarks' && x.note.id === note.id)).toBe(false); // prettier-ignore
    await db().notes.updateOne({ _id: words.id }, { $set: { createdAt: new Date(Date.now() - 3 * 86_400_000) } }); // prettier-ignore
    expect((await get<LearnKept>(noor, 'kept')).past).toMatchObject({ id: words.id });
    // A book that was taken out leaves its notes, not a way back to it.
    await db().books.updateOne({ _id: 'pg-11' }, { $set: { state: 'hidden' } });
    expect((await get<LearnKept>(noor, 'kept')).counts).toEqual({ own: 0, notes: 1, marks: 1, bookmarks: 0 }); // prettier-ignore
    await db().books.updateOne({ _id: 'pg-11' }, { $set: { state: 'published' } });
  });
  it('general notes are about no book, and only in My Notes', async () => {
    const add = (body: object, s = noor) => call<LearnNote>(s, 'POST', 'notes/own', body);
    for (const bad of [{}, { title: ' ' }, { text: 'x', owner: 'y' }, { title: 'x'.repeat(121) }, { text: 'x', ink: 'red' }]) expect((await add(bad)).status, JSON.stringify(bad)).toBe(400); // prettier-ignore
    expect((await add({ text: 'x', book: 'nobody’s' })).status).toBe(404);
    const desk = await get<LearnDesk>(noor, 'desk');
    const made = (await add({ title: 'Shopping', text: 'Milk\nTea', ink: 'blue' })).body;
    expect(made).toMatchObject({
      kind: 'own',
      scope: 'own',
      title: 'Shopping',
      page: null,
      quote: '',
    });
    const kept = await get<LearnKept>(noor, 'kept');
    expect(kept.items[0]).toEqual({ is: 'own', note: made });
    expect(kept.counts.own).toBe(1);
    expect(kept.books.map((b) => b.book.id)).not.toContain('own');
    const ids = async (q: string) => (await get<LearnKept>(noor, `kept?${q}`)).items.map((x) => (x.is === 'bookmarks' ? '' : x.note.id)); // prettier-ignore
    expect(await ids('only=own')).toEqual([made.id]);
    expect(await ids('only=notes')).not.toContain(made.id);
    expect(await ids('q=shopping%20tea')).toEqual([made.id]);
    // Not among the notes on books.
    expect((await get<LearnNotePage>(noor, 'notes')).items.some((n) => n.id === made.id)).toBe(
      false,
    );
    expect((await get<LearnDesk>(noor, 'desk')).tally.notes).toBe(desk.tally.notes);
    // Found by its new name; a title alone is enough, nothing at all is not.
    expect((await call<LearnNote>(noor, 'PATCH', `notes/${made.id}`, { title: 'Groceries', text: '' })).body).toMatchObject({ title: 'Groceries', text: '' }); // prettier-ignore
    expect(await ids('q=groceries')).toEqual([made.id]);
    expect(await ids('q=shopping')).toEqual([]);
    expect((await call(noor, 'PATCH', `notes/${made.id}`, { title: '' })).status).toBe(400);
    // A note on a book is called like the book.
    const about = kept.items.find((x) => x.is === 'notes')!;
    if (about.is === 'bookmarks') throw new Error('not a note');
    expect((await call<LearnNote>(noor, 'PATCH', `notes/${about.note.id}`, { title: 'Mine' })).body.title).toBe(about.note.title); // prettier-ignore
    // Nobody else's.
    expect((await get<LearnKept>(mia, 'kept')).counts.own).toBe(0);
    expect((await call(mia, 'PATCH', `notes/${made.id}`, { text: 'x' })).status).toBe(404);
    await call(mia, 'DELETE', `notes/${made.id}`);
    expect(await ids('only=own')).toEqual([made.id]);
    await call(noor, 'DELETE', `notes/${made.id}`);
    expect(await ids('only=own')).toEqual([]);
  });

  it('forgets the history but nothing that was saved or marked', async () => {
    await call(mia, 'DELETE', 'library');
    const d = await get<LearnDesk>(mia, 'desk');
    expect(d.history).toEqual([]);
    expect(d.tally.marks).toBeGreaterThan(0);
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
      rows: [{ id: 'fresh', on: false }, { id: 'collections', on: true }],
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
    expect(next.rows).not.toContain('fresh');
    expect(next.rows).toContain('top');
    expect((await get<{ n: number }>(ravi, 'books/collections/mine')).n).toBe(2);
    expect((await call(ravi, 'GET', 'books/collections/detectives')).status).toBe(404);
  });
});
