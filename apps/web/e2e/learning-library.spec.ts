/**
 * Knowledge Hub → news, a story, e-books, reader, highlights, notes and My Reading
 * (docs/learning-hub.md). The server parts have apps/api/test/learning-library.test.ts; here their
 * answers are made up, because nothing on the internet is opened in a check.
 */
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  LEARN_FOLLOW_NONE,
  LEARN_NEWS_CATS,
  LEARN_NEWS_CAT_IDS,
  learnBookRules,
  learnNewsJustIn,
  learnSlice,
  type LearnBlock,
  type LearnBook,
  type LearnBookPage,
  type LearnBookStart,
  type LearnKept,
  type LearnNewsArticle,
  type LearnNewsHome,
  type LearnNewsItem,
  type LearnNewsPage,
  type LearnNewsStart,
  type LearnNote,
  type LearnNoteInput,
  type LearnPicture,
  type LearnReadingRow,
  type LearnShelves,
} from '@sampledge/contracts';
import { calm, openHub, ownWorkspace, SHOTS } from './learning-hub.helper';

test.describe.configure({ timeout: 120_000 });
ownWorkspace();
// The phone looks at the light theme, the big screen at the dark one.
test.beforeEach(({ page }, info) =>
  page.addInitScript(
    (t) => localStorage.setItem('sampledge.theme', t),
    info.project.name === 'phone' ? 'arctic-professional' : 'midnight-executive',
  ),
);

const book = (n: number, p: Partial<LearnBook> = {}): LearnBook => ({
  id: `pg-${n}`,
  title: `Test book ${n}`,
  authors: ['Test Author'],
  text: 'A book made for this check.',
  genres: ['classics'],
  lang: 'en',
  publisher: '',
  year: null,
  licence: 'pd',
  source: { name: 'Project Gutenberg', url: `https://www.gutenberg.org/ebooks/${n}` },
  age: 'general',
  level: 'easy',
  featured: false,
  addedAt: new Date().toISOString(),
  words: 4000,
  parts: 2,
  subtitle: '',
  country: '',
  edition: '',
  isbn: '',
  rating: 'all',
  credit: '',
  holder: '',
  form: 'text',
  cover: null,
  look: 'classics',
  rtl: false,
  ...p,
});
const here = book(1, { title: 'The Lighthouse of the Check', featured: true });
const there = book(2, {
  id: 'doab-2',
  title: 'An Open Textbook',
  genres: ['science'],
  licence: 'cc-by',
  source: { name: 'Open Shelf', url: 'https://example.org/open-textbook' },
  words: 0,
  parts: 0,
  form: 'link',
  look: 'science',
});
const comic = book(3, {
  id: 'lib-comic',
  title: 'चित्रकथा',
  subtitle: 'A Story in Pictures',
  genres: ['comics'],
  look: 'comics',
  lang: 'hi',
  licence: 'cc-by',
  age: 'kids-6',
  credit: 'Drawn by the test',
  words: 0,
  parts: 3,
  form: 'pages',
});
/** A page of the comic: its number on a coloured sheet. */
const sheet = (n: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="990"><rect width="700" height="990" fill="#ffe9b0"/><text x="300" y="540" font-size="160">${n}</text></svg>`;
/** `on` is what it is about, `h` hours ago. */
const article = (id: string, title: string, on: Partial<LearnNewsItem> = {}, h = 5): LearnNewsItem => ({
  id,
  title,
  text: 'A few lines of the article, as its publisher sends them.',
  url: `https://example.org/${id}`,
  source: 'test',
  sourceName: 'Test Publisher',
  licence: 'CC BY 4.0',
  terms: 'https://example.org/terms',
  lang: 'en',
  cats: ['science'],
  countries: [],
  author: 'Ana Writer',
  topics: ['Comets'],
  whole: false,
  minutes: 2,
  picture: null,
  publishedAt: new Date(Date.now() - h * 3_600_000).toISOString(),
  breaking: false,
  featured: false,
  ...on,
}); // prettier-ignore
const NEWS: LearnNewsItem[] = [
  article('en1', 'A new comet is found', { whole: true, picture: { id: 'comet', w: 800, h: 450, alt: 'A comet', credit: 'Jo Li, CC BY-SA 4.0', from: 'https://example.org/photo' } }, 1),
  article('in1', 'India opens a railway over the hills', { countries: ['IN'], cats: ['national', 'business'] }, 2),
  article('in2', 'A cricket school for every district', { countries: ['IN'], cats: ['sports'] }, 4),
  article('hi1', 'नया धूमकेतु मिला', { lang: 'hi', countries: ['IN'] }, 4),
  article('ke1', 'Kenya plants a million trees', { countries: ['KE'], cats: ['environment'] }, 6),
  ...Array.from({ length: 26 }, (_, n) => article(`w${n}`, `World story number ${n + 1}`, { cats: ['world'], sourceName: 'Other Publisher' }, 7 + n / 4)),
  article('np1', 'Nepal opens a mountain school', { countries: ['NP'], cats: ['education'] }, 40),
  article('fr1', 'Une école dans la montagne', { lang: 'fr', countries: ['NP'], cats: ['education'] }, 9),
]; // prettier-ignore

const chapter = (n: number): LearnBlock[] =>
  Array.from({ length: 40 }, (_, i) => ({ t: 'p', s: [`Line ${i + 1} of chapter ${n + 1}. ${'The lamp turned slowly over the water. '.repeat(6)}`] })); // prettier-ignore
/** The second chapter, when it has pictures and words for the cards. */
const LINE = 'A good friend is always worth more than any fortune in the world.';
const plates: LearnPicture[] = [
  { id: 'd1', pic: 'plate7', kind: 'drawing', after: 1, w: 700, h: 990, alt: 'A drawing of a lamp', caption: 'The lamp', credit: 'Ada Old', licence: 'Public domain', link: 'https://example.org/book' },
  { id: 'photo-corfu', pic: 'plate8', kind: 'photo', after: 5, w: 700, h: 990, alt: 'The harbour of Corfu', caption: 'Corfu', credit: 'Jo Li', licence: 'CC BY-SA 4.0', link: '' },
]; // prettier-ignore
const plated = (): LearnBlock[] =>
  chapter(1).map((b, i) => (i === 12 ? { t: 'p', s: [LINE] } : i % 6 === 3 ? { t: 'p', s: [`The keeper wrote to Arthur Finch in 18${40 + i}, and then Clara Dove came with Henry Reed by boat.`] } : b)); // prettier-ignore
const story: LearnBlock[] = Array.from({ length: 14 }, (_, i) => ({ t: 'p', s: [`Paragraph ${i + 1}. ${'The comet left a long and quiet tail over the sea. '.repeat(6)}`] })); // prettier-ignore

/** Answers as the server does, and keeps what the person does. */
async function serve(page: Page, pictures = false) {
  const asked: string[] = [];
  let chosen: LearnNewsStart['chosen'] = null;
  let notes: LearnNote[] = [];
  let country: string | null = null;
  const count = <T extends string>(ids: T[]) => [...new Set(ids)].map((id) => ({ id, n: ids.filter((x) => x === id).length })); // prettier-ignore
  const cats = LEARN_NEWS_CAT_IDS.map((id) => ({ id, name: LEARN_NEWS_CATS[id], n: NEWS.filter((a) => a.cats.includes(id)).length })); // prettier-ignore
  const start = (): LearnNewsStart => ({
    on: true, suggested: ['en', 'hi'], chosen, country, cats, topics: ['Comets'],
    langs: [{ id: 'en', n: NEWS.length - 2 }, { id: 'hi', n: 1 }, { id: 'fr', n: 1 }],
    countries: count(NEWS.flatMap((a) => a.countries)),
    sources: ['Other Publisher', 'Test Publisher'].map((name) => ({ id: name, name, n: NEWS.filter((a) => a.sourceName === name).length, home: 'https://example.org/', licence: 'CC BY 4.0', terms: 'https://example.org/terms' })),
    follow: LEARN_FOLLOW_NONE, updatedAt: new Date().toISOString(),
  }); // prettier-ignore
  const list = (q: URLSearchParams): LearnNewsPage => {
    const langs = q.get('langs')?.split(',') ?? ['en', 'hi'];
    const there = NEWS.filter((a) => (!q.get('country') || a.countries.includes(q.get('country')!)));
    const here = there.filter((a) => langs.includes(a.lang));
    const cat = q.get('cat');
    const asks = (a: LearnNewsItem) => (!cat || (cat === 'breaking' ? learnNewsJustIn(a) : a.cats.includes(cat as never))) && a.title.toLowerCase().includes((q.get('q') ?? '').toLowerCase()) && (!q.get('source') || a.sourceName === q.get('source'));
    const others = there.filter((a) => !here.includes(a) && asks(a));
    const found = q.get('other') ? others : here.filter(asks);
    const from = Number(q.get('page') ?? 0) * 24;
    return {
      items: found.slice(from, from + 24), total: found.length, more: found.length > from + 24, others: others.length, all: here.length,
      cats: [{ id: 'breaking', n: here.filter((a) => learnNewsJustIn(a)).length }, ...LEARN_NEWS_CAT_IDS.map((id) => ({ id, n: here.filter((a) => a.cats.includes(id)).length }))],
      updatedAt: new Date().toISOString(), feeds: { read: 2, failed: 1 },
    };
  }; // prettier-ignore
  let row: LearnReadingRow = {
    book: here, part: 0, at: 0, percent: 0, done: false, saved: false, favourite: false, marks: [], openedAt: null,
  }; // prettier-ignore
  await page.route(
    /\/api\/v1\/learning\/(news|books|library|notes|lists|desk|follow|kept)(\/|\?|$)/,
    async (route) => {
      const url = new URL(route.request().url());
      const path = decodeURIComponent(url.pathname.split('/v1/learning/')[1]!);
      const method = route.request().method();
      const body = (route.request().postDataJSON() ?? {}) as Record<string, never>;
      asked.push(`${method} ${path}${url.search}`);
      const json = (v: unknown) => route.fulfill({ json: v });
      if (path === 'news/start') return json(start());
      if (path === 'news/home')
        return json({ top: NEWS.slice(0, 6), breaking: NEWS.slice(0, 2), forYou: [], start: start(), everywhere: false } satisfies LearnNewsHome); // prettier-ignore
      if (path === 'news/prefs') {
        chosen = (body.langs as unknown as string[]).length ? (body as never) : null;
        return json({ ok: true });
      }
      if (path === 'news/country') {
        country = body.country ?? null;
        return json({ ok: true });
      }
      if (path === 'news') return json(list(url.searchParams));
      if (path.startsWith('news/pictures/'))
        return route.fulfill({ contentType: 'image/svg+xml', body: sheet(1) });
      if (/^news\/\w+$/.test(path)) {
        const item = NEWS.find((a) => path.endsWith(`/${a.id}`))!;
        return json({
          item, blocks: item.whole ? story : [{ t: 'p', s: [item.text] }], whole: item.whole, pictures: [],
          related: NEWS.slice(1, 4), prev: null, next: NEWS[1]!,
        } satisfies LearnNewsArticle); // prettier-ignore
      }
      if (path === 'notes/own') {
        const now = new Date().toISOString();
        const made = { kind: 'own', item: 'own', part: 0, partTitle: '', scope: 'own', from: 0, to: 0, page: null, quote: '', id: `n${notes.length + 1}`, at: now, changedAt: now, ...body } as never as LearnNote; // prettier-ignore
        notes = [...notes, made];
        return json(made);
      }
      if (path === 'notes' && method === 'POST') {
        const n = body as unknown as Required<LearnNoteInput>;
        const now = new Date().toISOString();
        const made: LearnNote = {
        ...n, id: `n${notes.length + 1}`, part: n.part ?? 0, from: n.from ?? 0, to: n.to ?? 0, ink: n.ink ?? null, page: 1, text: n.text ?? '', book: n.book ?? null,
        title: here.title, partTitle: `Chapter ${(n.part ?? 0) + 1}`,
        quote: learnSlice(chapter(n.part ?? 0), n.from ?? 0, n.to ?? 0), at: now, changedAt: now,
      }; // prettier-ignore
        notes = [...notes, made];
        return json(made);
      }
      if (path === 'notes') {
        const [item, only, q] = ['item', 'only', 'q'].map((k) => url.searchParams.get(k));
        const items = notes.filter((n) => (!item || n.item === item) && (only !== 'notes' || n.text) && (!q || `${n.quote} ${n.text}`.toLowerCase().includes(q.toLowerCase()))); // prettier-ignore
        return json({ items, total: items.length });
      }
      if (path.startsWith('notes/')) {
        const id = path.split('/')[1];
        notes = method === 'DELETE' ? notes.filter((n) => n.id !== id) : notes.map((n) => (n.id === id ? { ...n, ...(body as object) } : n)); // prettier-ignore
        return json(notes.find((n) => n.id === id) ?? { ok: true });
      }
      if (path === 'lists') return json([]);
      if (path === 'kept') {
        const p = url.searchParams;
        const q = (p.get('q') ?? '').toLowerCase();
        const all: LearnKept['items'] = [
          ...notes.map((note) => ({ is: note.scope === 'words' ? ('marks' as const) : note.scope === 'own' ? ('own' as const) : ('notes' as const), note })),
          ...row.marks.map((m) => ({ is: 'bookmarks' as const, mark: { ...m, item: here.id, title: here.title, partTitle: `Chapter ${m.part + 1}`, page: 11 } })),
        ]; // prettier-ignore
        const items = all.filter((x) => (!p.get('only') || x.is === p.get('only')) && JSON.stringify(x).toLowerCase().includes(q)); // prettier-ignore
        const n = (is: string) => all.filter((x) => x.is === is).length;
        return json({
          items, total: items.length, counts: { own: n('own'), notes: n('notes'), marks: n('marks'), bookmarks: n('bookmarks') },
          books: all.length ? [{ book: here, n: all.length }] : [], past: notes.find((x) => x.scope === 'words') ?? null,
        } satisfies LearnKept); // prettier-ignore
      }
      if (path === 'desk')
      return json({
        going: row.openedAt ? [row] : [], savedBooks: [], history: [], marks: notes, notes: notes.filter((n) => n.text),
        lists: [], follow: LEARN_FOLLOW_NONE, tally: { booksDone: 0, booksGoing: 0, marks: notes.length, notes: 0, saved: 0, words: 1200 },
      }); // prettier-ignore
      if (path === 'books/shelves')
      return json({
        rows: ['going', 'top', 'picks', 'cats', 'collections', 'genres'], banners: [], forYou: [], why: null,
        collections: [{ id: 'sea', name: 'Stories of the sea', text: 'Salt and lamps', art: 'ship', n: 2, books: [here, there] }],
            langs: [],
        home: [
          { id: 'regional', name: 'Regional Literature', text: 'Every language of India', art: 'temple', look: 'langs', find: null, n: 1, books: [], langs: [{ id: 'hi', n: 1, books: [comic] }] },
          { id: 'comics', name: 'Comics & Graphic Stories', text: 'Turn the page', art: 'bubbles', look: 'comics', find: { form: 'pages' }, n: 1, books: [comic], langs: [] },
          { id: 'kids', name: 'Kids’ Story World', text: 'To read together', art: 'teddy', look: 'kids', find: { age: 'kids' }, n: 1, books: [comic], langs: [] },
          { id: 'heritage', name: 'Mythology & Indian Heritage', text: 'Old tales', art: 'lotus', look: 'heritage', find: { genre: 'mythology' }, n: 1, books: [here], langs: [] },
        ],
      } satisfies LearnShelves); // prettier-ignore
      if (path === 'books/start')
      return json({
        on: true, total: 3, here: 2,
        genres: [{ id: 'classics', name: 'Classic Novels', n: 1, look: 'classics', parent: null }, { id: 'science', name: 'Science', n: 1, look: 'science', parent: null }, { id: 'children', name: 'Children', n: 1, look: 'children', parent: null }, { id: 'animal-stories', name: 'Animal Stories', n: 1, look: 'children', parent: 'children' }],
        langs: [{ id: 'hi', own: 'हिन्दी', name: 'Hindi', rtl: false, region: 'india', n: 1 }, { id: 'en', own: 'English', name: 'English', rtl: false, region: 'world', n: 2 }],
        ages: [{ id: 'kids', name: 'Children', n: 1 }, { id: 'kids-6', name: 'Ages 6 to 8', n: 1 }], kids: [{ id: 'animal-stories', n: 1 }],
        featured: [here], fresh: [there], mostRead: [],
      } satisfies LearnBookStart); // prettier-ignore
      if (path === 'books') {
        const q = url.searchParams.get('q')?.toLowerCase() ?? '';
        const [form, lang, age] = ['form', 'lang', 'age'].map((k) => url.searchParams.get(k));
        const items = [here, there, ...(form || lang || age ? [comic] : [])].filter(
          (b) => b.title.toLowerCase().includes(q) && (!form || b.form === form) && (!lang || b.lang === lang) && (!age || b.age.startsWith(age)),
        ); // prettier-ignore
        return json({ items, total: items.length });
      }
      if (path.startsWith('books/pictures/'))
        return route.fulfill({ contentType: 'image/svg+xml', body: sheet(Number(path.at(-1))) });
      if (/\/parts\/\d$/.test(path)) {
        const n = Number(path.at(-1));
        return json({
        n, title: `Chapter ${n + 1}`, blocks: n && pictures ? plated() : chapter(n),
        ...(n && pictures ? { art: plates, cards: true } : {}),
        aid: n ? null : { points: ['The lamp never stops'], words: [{ word: 'Keeper', means: 'Who looks after the light' }], question: 'Would you stay?' },
      }); // prettier-ignore
      }
      if (path.endsWith('/find'))
      return json([{ part: 1, title: 'Chapter 2', at: 0.5, before: 'Line 21 of ', hit: 'chapter', after: ' 2' }]); // prettier-ignore
      if (path.startsWith('books/')) {
        const b = [here, comic].find((x) => path.endsWith(x.id)) ?? there;
        return json({
        ...b, rules: learnBookRules(b.licence, b.parts > 0),
        pages: b === comic ? [1, 2, 3].map((n) => ({ id: `page${n}`, w: n === 2 ? 0 : 700, h: n === 2 ? 0 : 990 })) : [],
        contents: b.parts ? [0, 1].map((n) => ({ n, title: `Chapter ${n + 1}`, words: 2000 })) : [],
      } satisfies LearnBookPage); // prettier-ignore
      }
      if (path === 'library') return json(row.openedAt || row.saved ? [row] : []);
      if (path.includes(comic.id) && path.endsWith('/progress'))
        return json({ ok: true, percent: 50, done: false });
      if (path.endsWith('/progress')) {
        const { part, at } = body as unknown as { part: number; at: number };
        const percent = Math.round(50 * (part + at));
        row = { ...row, part, at, percent, openedAt: new Date().toISOString() };
        return json({ ok: true, percent, done: false });
      }
      if (path.endsWith('/marks')) {
        const mark = {
          id: `m${row.marks.length}`,
          on: new Date().toISOString(),
          ...(body as object),
        };
        row = { ...row, marks: [...row.marks, mark as never] };
        return json(mark);
      }
      if (method === 'PATCH') row = { ...row, ...(body as object) };
      return json(method === 'GET' ? { row: path.includes(here.id) ? row : null } : { ok: true });
    },
  );
  return asked;
}
/** Nothing is wider than the screen, and nothing on it breaks the rules for everybody. */
async function sound(page: Page, name: string) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect!.getComputedTiming().endTime! < 1500)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // Cards that are cut off by the page's own box count as too wide as well.
  expect(await page.evaluate(() => [...document.querySelectorAll('[data-testid="news-list"] article')].filter((e) => e.getBoundingClientRect().right > innerWidth).length)).toBe(0); // prettier-ignore
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`), name).toEqual([]); // prettier-ignore
}

/** Marks the first words of a paragraph, as a finger or a mouse does. */
const pick = (page: Page, id: string, words: string) =>
  page.getByTestId(id).getByText(words).first().evaluate((e, w) => {
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    const t = walk.nextNode() as Text;
    const from = t.data.indexOf(w);
    getSelection()!.setBaseAndExtent(t, from, t, from + w.length);
  }, words); // prettier-ignore

const greeted = (page: Page) =>
  page.getByRole('button', { name: 'Skip' }).click({ timeout: 5000 }).catch(() => undefined); // prettier-ignore

test('news: a country, a category, a language and a search, without loading the page again', async ({
  page,
}) => {
  const asked = await serve(page);
  await openHub(page, 'reading');
  await greeted(page);
  await sound(page, 'knowledge');
  await page.getByTestId('hub-go-news').click();
  const list = page.getByTestId('learn-page-news');
  const cards = page.getByTestId('news-list').locator('article');
  await calm(list).toContainText('A new comet is found');
  await expect(list).toContainText('नया धूमकेतु मिला');
  await expect(page.getByTestId('news-updated')).toContainText(/Updated just now/);
  // Every card names its publisher and leads to the original.
  await expect(cards.first().getByTestId('read-original')).toHaveAttribute('href', /^https:/);
  await expect(page.getByTestId('news-list').getByTestId('read-original')).toHaveCount(await cards.count()); // prettier-ignore
  await expect(page.getByTestId('news-credits')).toContainText('Other Publisher');
  await sound(page, 'news');
  await expect(cards).toHaveCount(24);
  await page.getByTestId('news-more').click();
  await expect(cards).toHaveCount(NEWS.length - 1);
  // The days before stand below the last one, and other languages below both.
  const week = page.getByTestId('news-week');
  await expect(week).toContainText('Nepal opens a mountain school');
  await expect(week.locator('article')).toHaveCount(1);
  const others = page.getByTestId('news-others');
  await expect(others).toContainText('Une école dans la montagne');
  await expect(others.locator('article')).toHaveCount(1);
  const top = async (l: typeof week) => (await l.boundingBox())!.y;
  expect(await top(week)).toBeLessThan(await top(others));
  await sound(page, 'news-week');

  // Only the country: nothing else stays on the page, and the page itself was not loaded again.
  await page.evaluate(() => Object.assign(window, { still: true }));
  await page.getByTestId('news-country').click();
  await sound(page, 'news-countries');
  await page.getByRole('combobox', { name: 'Find a country' }).fill('indi');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('news-country')).toContainText('India');
  await expect(cards).toHaveCount(3);
  await expect(page.getByTestId('news-list')).not.toContainText('Kenya');
  await sound(page, 'news-india');
  await page
    .getByTestId('news-cats')
    .getByRole('button', { name: /^Sports/ })
    .click();
  await expect(cards).toHaveCount(1);
  await expect(page.getByTestId('news-list')).toContainText('A cricket school');
  await page
    .getByTestId('news-cats')
    .getByRole('button', { name: /^Politics/ })
    .click();
  await expect(list).toContainText('No Politics news from India right now');
  await page.getByTestId('news-default').click();
  await expect(page.getByTestId('news-default')).toHaveCount(0);
  expect(asked.some((a) => a.startsWith('PATCH news/country'))).toBe(true);

  // Nothing in the last day: the week is there, and says so.
  await page.getByTestId('news-reset').click();
  await page.getByTestId('news-country').click();
  await page.getByRole('combobox', { name: 'Find a country' }).fill('Nepal');
  await page.getByRole('option', { name: /Nepal/ }).click();
  await expect(week).toContainText('Nothing new came out in the last 24 hours.');
  await expect(cards).toHaveCount(1);
  await expect(others.locator('article')).toHaveCount(1);
  await sound(page, 'news-nepal');

  // A country without news says so, instead of showing other news.
  await page.getByTestId('news-country').click();
  await page.getByRole('combobox', { name: 'Find a country' }).fill('Iceland');
  await page.getByRole('option', { name: /Iceland/ }).click();
  await expect(list).toContainText('No news from Iceland right now');
  await sound(page, 'news-none');
  await page.getByTestId('news-reset').click();
  await expect(cards).toHaveCount(24);
  expect(await page.evaluate(() => 'still' in window)).toBe(true);

  const at = test.info().project.name === 'phone' ? 'phone' : 'wide';
  if (at === 'phone') await page.getByTestId('news-tools').click();
  await sound(page, 'news-tools');
  await page.getByTestId(`news-search-${at}`).fill('trees');
  await expect(cards).toHaveCount(1);
  await page.getByTestId(`news-search-${at}`).fill('');
  await page.getByTestId(`news-lang-${at}`).selectOption('hi');
  await expect(cards).toHaveCount(1);
  await expect(page.getByTestId('news-list')).toContainText('नया धूमकेतु मिला');

  // What this browser keeps has no story in it.
  const kept = await page.evaluate(async () => {
    const dbs = (await indexedDB.databases()).map((d) => d.name).join();
    const files: string[] = [];
    for (const n of await caches.keys())
      for (const r of await (await caches.open(n)).keys()) files.push(r.url);
    return `${JSON.stringify(localStorage)} ${JSON.stringify(sessionStorage)} ${dbs} ${files.join()}`;
  });
  expect(kept).not.toMatch(/new comet|cricket|धूमकेतु|learning\/news/i);
});

test('news: a story here, and back to the same place', async ({ page }) => {
  await serve(page);
  await openHub(page, 'reading');
  await greeted(page);
  await page.getByTestId('hub-go-news').click();
  const list = page.getByTestId('news-list');
  await calm(list).toContainText('A new comet is found');
  await page
    .getByTestId('news-cats')
    .getByRole('button', { name: /^Science/ })
    .click();
  await list.getByRole('button', { name: 'A new comet is found' }).first().click();
  await calm(page.getByTestId('article-text')).toContainText('Paragraph 14.');
  await expect(page.getByText('Jo Li, CC BY-SA 4.0').first()).toBeVisible();
  await expect(page.getByText('Ana Writer').first()).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('en1');
  await sound(page, 'article');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByTestId('news-cats').getByRole('button', { name: /^Science/ })).toHaveAttribute('aria-pressed', 'true'); // prettier-ignore
});

test('news: a story of our own team, without a publisher to open', async ({ page }) => {
  const url = 'https://example.org/pune';
  const own = { source: 'team', sourceName: 'From our team', author: '', topics: [], whole: true, countries: [], licence: 'Written by our own team', terms: '' }; // prettier-ignore
  NEWS.unshift(article('own1', 'Our rooms open in Pune', { ...own, url: '', picture: { id: 'room', w: 800, h: 450, alt: 'A room', credit: 'From our team', from: null } }, 0.5), article('own2', 'More rooms soon', { ...own, url }, 0.6)); // prettier-ignore
  try {
    await serve(page);
    await openHub(page, 'reading');
    await greeted(page);
    await page.getByTestId('hub-go-news').click();
    const list = page.getByTestId('news-list');
    await calm(list).toContainText('Our rooms open in Pune');
    await expect(list.getByText('From our team').first()).toBeVisible();
    // No empty address anywhere: a link to nothing would open this page again.
    await expect(page.locator('a[href=""], a:not([href])')).toHaveCount(0);
    await expect(list.getByRole('link', { name: /More about this/ }).first()).toHaveAttribute('href', url); // prettier-ignore
    await list.getByRole('button', { name: 'Our rooms open in Pune' }).first().click();
    await calm(page.getByTestId('article-text')).toContainText('Paragraph 14.');
    await expect(page.getByTestId('article-own')).toContainText('Written by our own team');
    await expect(page.getByRole('link', { name: 'Read original', exact: true })).toHaveCount(0);
    await sound(page, 'article-own');
  } finally {
    NEWS.splice(0, 2);
  }
});

test('news: asks again after half an hour, and says when it can’t', async ({ page }) => {
  await page.clock.install();
  // A clock that runs ahead would break the live connection, which asks again when it is back.
  await page.routeWebSocket(/socket/, (ws) => void ws.close());
  await page.route(/\/socket\.io\//, (r) => r.abort());
  const asked = await serve(page);
  await openHub(page, 'reading');
  await greeted(page);
  await page.getByTestId('hub-go-news').click();
  await calm(page.getByTestId('news-list')).toBeVisible();
  const count = (other: boolean) => asked.filter((a) => a.startsWith('GET news?') && a.includes('other=1') === other).length; // prettier-ignore
  const n = () => count(false);
  await expect.poll(() => count(true)).toBe(1);
  const was = n();
  // Minute by minute: in one jump the sign-in, which is renewed on the way, runs into its time limit.
  const minutes = async (m: number) => {
    for (let i = 0; i < m; i++) {
      await page.clock.runFor(60_000);
      await page.waitForTimeout(100);
    }
  };
  await minutes(20);
  expect(n()).toBe(was);
  await minutes(12);
  await expect.poll(n).toBeGreaterThan(was);
  await expect.poll(() => count(true)).toBeGreaterThan(1);
  await page.route(/\/v1\/learning\/news\?/, (r) => r.fulfill({ status: 503, json: { error: { code: 'X', message: 'The server is busy' } } })); // prettier-ignore
  await page.getByTestId('news-cats').getByRole('button', { name: /^Health|^Science/ }).first().click(); // prettier-ignore
  await calm(page.getByTestId('learn-page-news')).toContainText('The news could not be loaded');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('books: find, read, keep a place, and go on from there', async ({ page }, info) => {
  await serve(page);
  await openHub(page, 'reading');
  await page.getByTestId('hub-go-books').click();
  await calm(page.getByTestId('book-list')).toContainText('An Open Textbook');
  await sound(page, 'books');

  // A Creative Commons book opens on its own site; nothing is locked.
  await page.getByTestId('book-search').fill('open textbook');
  await expect(page.getByTestId('book-list').getByRole('listitem')).toHaveCount(1);
  await page.getByTestId('book-list').getByTestId('book-card').click();
  await expect(page.getByTestId('book-there')).toHaveAttribute('href', there.source.url);
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  await page.getByTestId('book-search').fill('lighthouse');
  await expect(page.getByTestId('book-list').getByRole('listitem')).toHaveCount(1);
  await page.getByTestId('book-list').getByTestId('book-card').click();
  await expect(page.getByTestId('book-rules')).toContainText('switched off');
  await sound(page, 'book');
  await page.getByTestId('book-read').click();
  const text = page.getByTestId('reader-text');
  const place = page.getByTestId('reader-place');
  await calm(text).toContainText('Line 1 of chapter 1');
  // Words can be chosen, to mark them; they can't be copied.
  const copies = () =>
    text.evaluate((e) => !e.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true }))); // prettier-ignore
  expect(await copies()).toBe(true);
  await pick(page, 'reader-text', 'Line 2 of chapter 1');
  await page.getByTestId('ink-pink').click();
  await expect(text.locator('mark')).toHaveText('Line 2 of chapter 1');
  await expect(page.getByTestId('chapter-opening')).toContainText('Chapter 1 of 2, 10 min');
  await expect(place).toContainText('Page 1 of 16, 0%');
  await page.emulateMedia({ media: 'print' });
  await expect(text).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  // A highlight is seen on its way to My Notes, and gone when it is there.
  await expect(page.getByText('Highlight kept in My Notes')).toBeVisible();
  await expect(page.locator('.lh-fly')).toHaveCount(0);

  // On a big screen the notepad is already open beside the text.
  const pad = page.getByTestId('notepad');
  const openPad = async () => {
    if (!(await pad.isVisible())) await page.getByTestId('reader-notes').click();
  };
  await openPad();
  await page.getByTestId('notepad-text').fill('The lighthouse keeper');
  await expect(page.getByTestId('notepad-state')).toContainText('Saved');
  await sound(page, 'notepad');
  await page.getByTestId('notepad-text').fill('The lighthouse keeper is alone');
  await expect(page.getByTestId('notepad-state')).toContainText('Saving');
  await expect(page.getByTestId('notepad-state')).toContainText('Saved');
  await page.getByTestId('notepad-new').click();
  await page.getByTestId('notepad-scope').selectOption('part');
  await page.getByTestId('notepad-text').fill('Who wrote this?');
  // Words are kept even when the notepad goes away at once.
  await page.getByTestId('notepad-all').click();
  await expect(page.getByTestId('note-list').getByRole('listitem')).toHaveCount(2);
  await page.getByTestId('notepad-search').fill('ALONE');
  await expect(page.getByTestId('note-list').getByRole('listitem')).toHaveCount(1);
  await expect(page.getByTestId('note-list')).toContainText('Page 1, Chapter 1');
  await sound(page, 'notepad-all');
  await page.getByTestId('notepad-search').fill('');
  await page.getByRole('button', { name: 'Edit: Who wrote this?' }).click();
  await expect(page.getByTestId('notepad-text')).toHaveValue('Who wrote this?');
  // Every part of it is on the screen: over the whole of a phone, beside the page elsewhere.
  const boxes = await page.evaluate(() => {
    const of = (q: string) => document.querySelector(q)!.getBoundingClientRect();
    const p = of('[data-testid=notepad]');
    const inside = ['new', 'min', 'text', 'delete', 'all'].every((x) => {
      const r = of(`[data-testid=notepad-${x}]`);
      return r.left >= p.left && r.right <= p.right && r.top >= p.top && r.bottom <= p.bottom;
    });
    return { inside, gap: p.left - of('.rd-sheet').right, whole: p.width === innerWidth && p.height === innerHeight };
  }); // prettier-ignore
  expect(boxes.inside).toBe(true);
  expect(info.project.name === 'phone' ? boxes.whole : boxes.gap > 0).toBe(true);
  await page.getByTestId('notepad-delete').click();
  await page.getByTestId('notepad-sure').click();
  await page.getByTestId('notepad-all').click();
  await expect(page.getByTestId('note-list').getByRole('listitem')).toHaveCount(1);
  await page.getByTestId('notepad-min').click();
  await expect(pad).toBeHidden();

  // The end of a chapter: what the admins wrote, and a question that opens the notepad.
  await page.getByTestId('chapter-question').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('chapter-points')).toContainText('The lamp never stops');
  await sound(page, 'chapter-end');
  await page.getByTestId('chapter-write').click();
  await expect(page.getByTestId('notepad-text')).toHaveValue('Would you stay?\n');
  await page.getByTestId('notepad-min').click();
  await page.getByTestId('chapter-next').click();
  await expect(page.getByTestId('chapter-opening')).toContainText('Chapter 2 of 2');
  await expect(page.getByTestId('chapter-points')).toHaveCount(0);
  await page.getByTestId('reader-contents').click();
  await expect(page.getByTestId('reader-side').getByRole('img', { name: 'Read' })).toHaveCount(1);
  await page
    .getByTestId('reader-side')
    .getByRole('button', { name: /^Chapter 1/ })
    .click();
  await expect(text).toContainText('Line 1 of chapter 1');
  // A highlight takes a note too, and My Reading finds it.
  await text.locator('mark').click();
  await page.getByTestId('note-text').fill('Ask about the lamp');
  await sound(page, 'note');
  await page.getByTestId('note-save').click();
  await expect(page.getByTestId('note-sheet')).toHaveCount(0);

  for (const look of ['Light', 'Warm', 'Classic', 'Sepia', 'Dark']) {
    await page.getByTestId('reader-look').click();
    await page.getByRole('button', { name: look, exact: true }).click();
    await sound(page, `reader-${look}`);
    await page.getByTestId('reader-side').getByRole('button', { name: 'Close', exact: true }).click(); // prettier-ignore
  }
  await page.getByTestId('reader-look').click();
  for (const d of ['starry', 'plain', 'book']) {
    await page.getByTestId(`design-${d}`).click();
    await expect(page.getByTestId('reader')).toHaveAttribute('data-design', d);
    await expect(page.getByTestId('chapter-opening')).toHaveCount(d === 'plain' ? 0 : 1);
  }
  await page.getByTestId('reader-search').click();
  await page.getByLabel('Words to find').fill('chapter');
  await page.keyboard.press('Enter');
  await page.getByTestId('reader-found').getByRole('button').click();
  await expect(text).toContainText('of chapter 2');
  await expect(place).toContainText(/^Page 1[0-3] of 16, 7/);
  await page.getByTestId('reader-mark').click();
  await expect(page.getByText('Bookmark kept')).toBeVisible();
  const was = await place.textContent();
  const side = page.getByTestId('reader-side').getByRole('button', { name: 'Close', exact: true });
  if (await side.isVisible()) await side.click();
  await page.getByRole('button', { name: 'Close the book' }).click();
  await expect(page.getByTestId('book-read')).toContainText('Continue reading');
  await page.getByTestId('book-read').click();
  await expect(place).toHaveText(was!);
  await expect(text).toContainText('of chapter 2');
  // Arrow keys turn pages, over the end of a chapter too.
  await page.keyboard.press('ArrowLeft');
  const percent = async () => Number(/(\d+)%/.exec((await place.textContent())!)![1]);
  await expect.poll(percent).toBeLessThan(Number(/(\d+)%/.exec(was!)![1]));
  await page.getByRole('button', { name: 'Close the book' }).click();

  await page.getByTestId('hub-go-reading').click();
  await page.getByRole('tab', { name: 'My e-books' }).click();
  await calm(page.getByTestId('library-list')).toContainText(here.title);
  await page.getByRole('tab', { name: /Bookmarks \(1\)/ }).click();
  await sound(page, 'library');
  await page.getByTestId('library-marks').getByRole('button', { name: /Chapter 2/ }).click(); // prettier-ignore
  await calm(text).toContainText('of chapter 2');
  await page.getByRole('button', { name: 'Close the book' }).click();
  await page.getByTestId('hub-go-reading').click();
  await calm(page.getByTestId('my-reading')).toContainText('Ask about the lamp');
  await sound(page, 'my-reading');
  await page.getByRole('tab', { name: 'Highlights' }).click();
  await page.getByTestId('note-search').fill('lamp');
  await calm(page.getByTestId('note-desk')).toContainText('Line 2 of chapter 1');

  // My Notes: a section of its own, with everything from every book.
  await page.goto('/app?s=my-notes');
  const wall = page.getByTestId('kept-list');
  await calm(wall).toContainText('Ask about the lamp');
  await expect(wall.getByRole('listitem')).toHaveCount(3);
  await expect(wall).not.toContainText('Invalid Date');
  await expect(page.getByTestId('kept-past')).toContainText('Line 2 of chapter 1');
  await sound(page, 'my-notes');
  await page.getByTestId('kept-search').fill('ASK ABOUT');
  await expect(wall.getByRole('listitem')).toHaveCount(1);
  await page.getByTestId('kept-search').fill('');
  await page.getByRole('tab', { name: 'Bookmarks 1' }).click();
  await expect(wall.getByRole('listitem')).toHaveCount(1);
  await page.getByTestId('kept-open').click();
  await calm(text).toContainText('of chapter 2');
  // From the notepad back to the wall, and the book closes behind it.
  await openPad();
  await page.getByTestId('notepad-all').click();
  await page.getByTestId('notepad-everything').click();
  await calm(page.getByTestId('my-notes')).toBeVisible();
});

/** The page alone over the whole window; the bars come back when they are asked for. */
async function fullView(page: Page, name: string, root: string, place: string) {
  const phone = name === 'phone';
  const reader = page.getByTestId(root);
  const bar = reader.locator('header');
  const gone = () => expect.poll(() => bar.evaluate((e) => getComputedStyle(e).opacity)).toBe('0');
  const there = () => expect.poll(() => bar.evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
  await page.getByTestId(phone ? 'full-view-phone' : 'full-view').click();
  await expect(reader).toHaveAttribute('data-play-full', 'true');
  await expect
    .poll(() => reader.evaluate((e) => Math.round(e.clientWidth) === innerWidth && e.clientHeight === innerHeight))
    .toBe(true); // prettier-ignore
  // Nothing of the app lies over it.
  expect(await reader.evaluate((e) => [[4, innerHeight / 2], [innerWidth / 2, 90], [innerWidth / 2, innerHeight - 4]].every(([x, y]) => e.contains(document.elementFromPoint(x!, y!))))).toBe(true); // prettier-ignore
  await gone();
  await sound(page, `full-view-${root}`);
  const was = await page.getByTestId(place).textContent();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId(place)).not.toHaveText(was!);
  const middle = { x: page.viewportSize()!.width / 2, y: page.viewportSize()!.height / 2 };
  if (phone) await page.touchscreen.tap(middle.x, middle.y);
  else await page.mouse.move(middle.x, 6);
  await there();
  await sound(page, `full-view-bars-${root}`);
  if (phone) await page.touchscreen.tap(middle.x, middle.y);
  else await page.mouse.move(middle.x, middle.y);
  await gone();
  if (phone) {
    // There it would lie on the words, so it goes; the bar has it.
    await expect(page.getByTestId('full-view-exit')).toBeHidden();
    await page.touchscreen.tap(middle.x, middle.y);
    await there();
    await page.getByTestId('full-view-phone').click();
  } else await page.getByTestId('full-view-exit').click();
  await expect(reader).not.toHaveAttribute('data-play-full');
  await expect(bar).toBeVisible();
  // The key, and Escape.
  await page.getByTestId(root).getByRole('region').first().focus();
  await page.keyboard.press('f');
  await expect(reader).toHaveAttribute('data-play-full', 'true');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  if (await page.evaluate(() => !!document.fullscreenElement)) await page.evaluate(() => document.exitFullscreen()); // prettier-ignore
  await expect(reader).not.toHaveAttribute('data-play-full');
}

test('books: a book opens and closes, its pages turn with a sound, pictures and cards stand in the text', async ({
  page,
}, info) => {
  const played: string[] = [];
  page.on('request', (q) => {
    if (q.url().includes('/sounds/book/')) played.push(q.url());
  });
  await serve(page, true);
  await openHub(page, 'reading');
  await page.getByTestId('hub-go-books').click();
  await page.getByTestId('book-search').fill('lighthouse');
  await page.getByTestId('book-list').getByTestId('book-card').filter({ hasText: 'Lighthouse' }).click(); // prettier-ignore
  await page.getByTestId('book-read').click();
  await expect(page.getByTestId('book-opening')).toBeVisible();
  await expect(page.getByTestId('book-opening')).toHaveCount(0);
  const text = page.getByTestId('reader-text');
  await calm(text).toContainText('Line 1 of chapter 1');
  await expect(page.getByTestId('book-picture')).toHaveCount(0);
  await fullView(page, info.project.name, 'reader', 'reader-place');

  // Heard from the start, with the switch in sight on every screen; what somebody chooses is kept.
  await expect.poll(() => played.length).toBeGreaterThan(3);
  const speaker = page.getByTestId(info.project.name === 'phone' ? 'reader-sound-phone' : 'reader-sound'); // prettier-ignore
  await expect(speaker).toHaveAttribute('aria-pressed', 'true');
  await speaker.click();
  await expect(speaker).toHaveAttribute('aria-pressed', 'false');
  await sound(page, 'sound-off');
  await page.getByTestId('reader-look').click();
  await expect(page.getByTestId('feel-sound')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('feel-volume')).toBeDisabled();
  await page.getByTestId('feel-sound').click();
  await expect(page.getByTestId('feel-sound')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('feel-volume').fill('30');
  await expect(page.getByTestId('feel-volume')).toHaveAttribute('aria-valuetext', '30 percent');
  await page.getByTestId('feel-turn').scrollIntoViewIfNeeded();
  await sound(page, 'feel');
  expect(await page.evaluate(() => localStorage.getItem('sc.learn.book-feel'))).toBe('{"sound":true,"volume":0.3,"turn":true}'); // prettier-ignore

  await page.getByTestId('reader-contents').click();
  await page
    .getByTestId('reader-side')
    .getByRole('button', { name: /^Chapter 2/ })
    .click();
  await expect(text).toContainText('Line 1 of chapter 2');
  const pictures = page.getByTestId('book-picture');
  await expect(pictures).toHaveCount(2);
  await expect(pictures.first()).toContainText('Ada Old. Public domain');
  // Each one stands after its paragraph, and nothing of the text is lost or moved.
  const order = await text.evaluate((e) => [...e.querySelectorAll('[data-from],[data-testid=book-picture]')].map((x) => (x.matches('figure') ? 'picture' : 'text')).slice(0, 8).join(' ')); // prettier-ignore
  expect(order).toBe('text text picture text text text text picture');
  await pictures.first().scrollIntoViewIfNeeded();
  await sound(page, 'picture');
  await pictures.first().getByRole('button', { name: 'A drawing of a lamp. Look closer' }).click();
  await expect(page.getByTestId('picture-closer')).toBeVisible();
  await sound(page, 'picture-closer');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('picture-closer')).toHaveCount(0);
  await expect(page.getByTestId('quote-card')).toContainText(LINE);
  await page.getByTestId('quote-card').scrollIntoViewIfNeeded();
  await sound(page, 'quote');
  await page.getByTestId('who-when').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('who-when')).toContainText('1843');
  await sound(page, 'who-when');
  await page.getByTestId('who-when').getByRole('button', { name: 'Arthur Finch' }).click();
  await expect(page.getByLabel('Words to find')).toHaveValue('Arthur Finch');
  // Words after a picture are still marked at their own letters.
  if (info.project.name === 'phone') await page.getByTestId('reader-side').getByRole('button', { name: 'Close', exact: true }).click(); // prettier-ignore
  await pick(page, 'reader-text', 'Line 7 of chapter 2');
  await page.getByTestId('ink-pink').click();
  await expect(text.locator('mark')).toHaveText('Line 7 of chapter 2');

  await page.getByRole('button', { name: 'Close the book' }).click();
  await expect(page.getByTestId('book-closing')).toBeVisible();
  await expect(page.getByTestId('book-read')).toContainText('Continue reading');

  // Somebody who asked for less movement gets none of it.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/app?s=reading');
  await page.getByTestId('hub-go-books').click();
  await page.getByTestId('book-search').fill('lighthouse');
  await page.getByTestId('book-list').getByTestId('book-card').filter({ hasText: 'Lighthouse' }).click(); // prettier-ignore
  await page.getByTestId('book-read').click();
  await calm(text).toContainText('of chapter 2');
  await expect(page.getByTestId('book-opening')).toHaveCount(0);
  await page.getByTestId('reader-look').click();
  await expect(page.getByTestId('feel-turn')).toBeDisabled();
});

test('my notes: before anything is kept it says how it works', async ({ page }) => {
  await serve(page);
  await openHub(page, 'my-notes');
  await expect(page.getByTestId('kept-start').getByRole('listitem')).toHaveCount(4);
  await sound(page, 'my-notes-empty');
  // A note about no book: it saves itself, and is changed and deleted here.
  await page.getByTestId('kept-new').click();
  await page.getByTestId('own-title').fill('Shopping');
  await page.getByTestId('own-text').fill('Milk');
  await expect(page.getByTestId('own-state')).toContainText('Saved');
  await page.getByTestId('own-text').fill('Milk and tea');
  await page.getByTestId('ink-blue').click();
  await sound(page, 'own-note');
  // Closed before it has saved itself: nothing is lost, and it is one note.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('own-sheet')).toHaveCount(0);
  const card = page.getByTestId('kept-own');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Milk and tea');
  await expect(card).toHaveAttribute('data-ink', 'blue');
  await page.getByRole('tab', { name: 'General notes 1' }).click();
  await sound(page, 'own-wall');
  await card.getByTestId('kept-open').click();
  await expect(page.getByTestId('own-title')).toHaveValue('Shopping');
  await page.getByTestId('own-delete').click();
  await page.getByTestId('own-sure').click();
  await expect(page.getByTestId('kept-start')).toBeVisible();
  await page.getByTestId('kept-books').click();
  await calm(page.getByTestId('book-search')).toBeVisible();
});

test('comics and children: a shelf of their own, pages to turn, zoom and strip', async ({
  page,
}, info) => {
  await serve(page);
  await openHub(page, 'reading');
  await page.getByTestId('hub-go-books').click();
  await calm(page.getByTestId('book-home-regional')).toContainText('All 1 books in हिन्दी');
  await page.getByTestId('book-langs-edit').click();
  await page.getByTestId('book-langs').getByRole('button', { name: /Hindi/ }).click();
  await expect(page.getByTestId('book-langs').getByRole('button', { name: /Hindi/ })).toHaveAttribute('aria-pressed', 'true'); // prettier-ignore

  await page
    .getByTestId('book-home-kids')
    .getByRole('button', { name: /Ages 6 to 8/ })
    .click();
  await calm(page.getByTestId('book-home-kids-page')).toContainText('1 book, free');
  await expect(page.getByTestId('book-list')).toContainText('A Story in Pictures');
  await sound(page, 'kids');

  await page.getByRole('button', { name: 'E-Books', exact: true }).first().click();
  await page.getByTestId('book-home-comics').getByRole('button', { name: 'See all 1' }).click();
  await calm(page.getByTestId('book-home-comics-page')).toBeVisible();
  await page.getByTestId('book-list').getByTestId('book-card').click();
  await expect(page.getByTestId('book-credit')).toContainText('Drawn by the test');
  await expect(page.getByTestId('book-rules')).not.toContainText('switched off');
  await sound(page, 'comic');
  await page.getByTestId('book-read').click();
  const place = page.getByTestId('pages-place');
  const picture = page.getByTestId('page-picture').first();
  await expect(place).toHaveText('Page 1 of 3');
  await expect(picture).toHaveAccessibleName(/^Page 1 of 3 of/);
  await page.keyboard.press('ArrowRight');
  await expect(place).toHaveText('Page 2 of 3');
  // Its size was not known before; the page takes the shape of the picture.
  await expect.poll(() => picture.evaluate((e) => Math.round((100 * e.clientWidth) / e.clientHeight))).toBe(71); // prettier-ignore
  const wide = () => picture.evaluate((e) => e.clientWidth);
  const was = await wide();
  await page.getByTestId('pages-in').click();
  await expect.poll(wide).toBeGreaterThan(was * 1.3);
  await sound(page, 'pages');
  await page.keyboard.press('0');
  await page.keyboard.press('Home');
  await fullView(page, info.project.name, 'page-reader', 'pages-place');
  await page.getByTestId('pages-mark').click();
  await expect(page.getByText('Bookmark kept')).toBeVisible();
  const pad = page.getByTestId('notepad');
  if (!(await pad.isVisible())) await page.getByTestId('pages-notes').click();
  await page.getByTestId('notepad-text').fill('Look at the colours');
  await expect(page.getByTestId('notepad-state')).toContainText('Saved');
  await page.getByTestId('notepad-min').click();
  await page.getByTestId('pages-strip').click();
  await expect(page.getByTestId('page-picture')).toHaveCount(3);
  await expect(place).toHaveText('Page 2 of 3');
  await page.getByTestId('pages-pages').click();
  await sound(page, 'pages-all');
  await page.getByTestId('reader-side').getByRole('button', { name: 'Page 3' }).click();
  await expect(place).toContainText('Page 3 of 3');
  await expect(place).toContainText('Drawn by the test');
});
