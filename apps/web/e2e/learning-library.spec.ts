/**
 * Knowledge Hub → news, article page, e-books, reader, highlights, notes and My Reading
 * (docs/learning-hub.md). The server parts have apps/api/test/learning-library.test.ts; here their
 * answers are made up, because nothing on the internet is opened in a check.
 */
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  LEARN_FOLLOW_NONE,
  learnBookRules,
  learnSlice,
  type LearnBlock,
  type LearnBook,
  type LearnBookPage,
  type LearnNewsArticle,
  type LearnNewsHome,
  type LearnNewsItem,
  type LearnNewsStart,
  type LearnNote,
  type LearnNoteInput,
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
});
const article = (id: string, title: string, lang: LearnNewsItem['lang']): LearnNewsItem => ({
  id,
  title,
  text: 'A few lines of the article.',
  url: `https://example.org/${id}`,
  source: 'test',
  sourceName: 'Test Publisher',
  licence: 'CC BY',
  lang,
  cats: ['science'],
  country: null,
  author: 'Ana Writer',
  topics: ['Comets'],
  whole: id === 'en1',
  minutes: 2,
  picture: null,
  saved: false,
  publishedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
  seenAt: new Date().toISOString(),
  featured: false,
});

const chapter = (n: number): LearnBlock[] =>
  Array.from({ length: 40 }, (_, i) => ({ t: 'p', s: [`Line ${i + 1} of chapter ${n + 1}. ${'The lamp turned slowly over the water. '.repeat(6)}`] })); // prettier-ignore
const story: LearnBlock[] = Array.from({ length: 14 }, (_, i) => ({ t: 'p', s: [`Paragraph ${i + 1}. ${'The comet left a long and quiet tail over the sea. '.repeat(6)}`] })); // prettier-ignore

/** Answers as the server does, and keeps what the person does. */
async function serve(page: Page) {
  const asked: string[] = [];
  let chosen: LearnNewsStart['chosen'] = null;
  let notes: LearnNote[] = [];
  const news = [
    article('en1', 'A new comet is found', 'en'),
    article('hi1', 'नया धूमकेतु मिला', 'hi'),
  ];
  const start = (): LearnNewsStart => ({
    on: true, suggested: ['en', 'hi'], chosen, langs: [{ id: 'en', n: 1 }, { id: 'hi', n: 1 }, { id: 'fr', n: 0 }],
    cats: [{ id: 'science', name: 'Science & Research', n: 2 }], topics: ['Comets'], countries: [],
    sources: [{ id: 'test', name: 'Test Publisher' }], follow: LEARN_FOLLOW_NONE, updatedAt: new Date().toISOString(),
  }); // prettier-ignore
  const shown = () => news.filter((a) => !chosen || chosen.langs.includes(a.lang));
  let row: LearnReadingRow = {
    book: here, part: 0, at: 0, percent: 0, done: false, saved: false, favourite: false, marks: [], openedAt: null,
  }; // prettier-ignore
  await page.route(
    /\/api\/v1\/learning\/(news|books|library|notes|lists|desk|follow)(\/|\?|$)/,
    async (route) => {
      const url = new URL(route.request().url());
      const path = decodeURIComponent(url.pathname.split('/v1/learning/')[1]!);
      const method = route.request().method();
      const body = (route.request().postDataJSON() ?? {}) as Record<string, never>;
      asked.push(`${method} ${path}${url.search}`);
      const json = (v: unknown) => route.fulfill({ json: v });
      if (path === 'news/start') return json(start());
      if (path === 'news/home')
      return json({
        top: shown(), breaking: shown(), trending: [], forYou: [], why: null, near: [],
        cats: [{ id: 'science', items: shown() }], start: start(),
      } satisfies LearnNewsHome); // prettier-ignore
      if (path === 'news/prefs') {
        chosen = body as never;
        return json(chosen);
      }
      if (path === 'news') {
        const langs = url.searchParams.get('langs')?.split(',') ?? ['en', 'hi'];
        return json({ items: news.filter((a) => langs.includes(a.lang)), more: false });
      }
      if (/^news\/\w+$/.test(path) && method === 'GET') {
        const item = news.find((a) => path.endsWith(a.id))!;
        return json({
        item, blocks: item.whole ? story : [{ t: 'p', s: [item.text] }], whole: item.whole, pictures: [],
        related: news.filter((a) => a !== item), prev: null, next: news.find((a) => a !== item) ?? null, mine: null,
      } satisfies LearnNewsArticle); // prettier-ignore
      }
      if (path === 'notes' && method === 'POST') {
        const n = body as unknown as Required<LearnNoteInput>;
        const now = new Date().toISOString();
        const made: LearnNote = {
        ...n, id: `n${notes.length + 1}`, part: n.part ?? 0, from: n.from ?? 0, to: n.to ?? 0, ink: n.ink ?? null, text: n.text ?? '', book: n.book ?? null,
        title: n.kind === 'news' ? news[0]!.title : here.title, partTitle: n.kind === 'news' ? '' : `Chapter ${(n.part ?? 0) + 1}`,
        quote: learnSlice(n.kind === 'news' ? story : chapter(n.part ?? 0), n.from ?? 0, n.to ?? 0), createdAt: now, updatedAt: now,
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
      if (path === 'desk')
      return json({
        going: row.openedAt ? [row] : [], goingNews: [], savedNews: [], savedBooks: [], history: [], marks: notes, notes: notes.filter((n) => n.text),
        lists: [], follow: LEARN_FOLLOW_NONE, tally: { booksDone: 0, booksGoing: 0, articles: 1, marks: notes.length, notes: 0, saved: 0, words: 1200 },
      }); // prettier-ignore
      if (path === 'books/shelves')
      return json({
        rows: ['going', 'top', 'picks', 'cats', 'collections', 'genres'], banners: [], forYou: [], why: null,
        collections: [{ id: 'sea', name: 'Stories of the sea', text: 'Salt and lamps', art: 'ship', n: 2, books: [here, there] }],
      } satisfies LearnShelves); // prettier-ignore
      if (path === 'books/start')
      return json({
        on: true, total: 2, here: 1, genres: [{ id: 'classics', name: 'Classic Novels', n: 1 }, { id: 'science', name: 'Science', n: 1 }],
        langs: [{ id: 'en', n: 2 }], featured: [here], fresh: [there], mostRead: [],
      }); // prettier-ignore
      if (path === 'books') {
        const q = url.searchParams.get('q')?.toLowerCase() ?? '';
        const items = [here, there].filter((b) => b.title.toLowerCase().includes(q));
        return json({ items, total: items.length });
      }
      if (/\/parts\/\d$/.test(path)) {
        const n = Number(path.at(-1));
        return json({
        n, title: `Chapter ${n + 1}`, blocks: chapter(n),
      }); // prettier-ignore
      }
      if (path.endsWith('/find'))
      return json([{ part: 1, title: 'Chapter 2', at: 0.5, before: 'Line 21 of ', hit: 'chapter', after: ' 2' }]); // prettier-ignore
      if (path.startsWith('books/')) {
        const b = path.endsWith(here.id) ? here : there;
        return json({
        ...b, rules: learnBookRules(b.licence, b.parts > 0),
        contents: b.parts ? [0, 1].map((n) => ({ n, title: `Chapter ${n + 1}`, words: 2000 })) : [],
      } satisfies LearnBookPage); // prettier-ignore
      }
      if (path === 'library') return json(row.openedAt || row.saved ? [row] : []);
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

test('news: the front page, languages, and a story to mark', async ({ page }) => {
  const asked = await serve(page);
  await openHub(page, 'reading');
  // The greeting of a first visit.
  await page.getByRole('button', { name: 'Skip' }).click({ timeout: 5000 }).catch(() => undefined); // prettier-ignore
  await sound(page, 'knowledge');
  await page.getByTestId('hub-go-news').click();
  const list = page.getByTestId('learn-page-news');
  await calm(list).toContainText('A new comet is found');
  await expect(list).toContainText('नया धूमकेतु मिला');
  await sound(page, 'news');

  // The whole story is here, because its licence allows that; what is marked is kept.
  await list.getByRole('button', { name: 'A new comet is found' }).first().click();
  const text = page.getByTestId('article-text');
  await calm(text).toContainText('Paragraph 14.');
  await sound(page, 'article');
  await pick(page, 'article-text', 'Paragraph 2');
  await page.getByTestId('ink-green').click();
  await expect(text.locator('mark')).toHaveText('Paragraph 2');
  await expect(text.locator('mark')).toHaveAttribute('data-ink', 'green');
  await text.locator('mark').click();
  await page.getByTestId('note-text').fill('Ask about the tail');
  await sound(page, 'note');
  await page.getByTestId('note-save').click();
  await expect(page.getByTestId('note-sheet')).toHaveCount(0);
  await page.getByTestId('hub-go-reading').click();
  await calm(page.getByTestId('my-reading')).toContainText('Ask about the tail');
  await sound(page, 'my-reading');
  await page.getByRole('tab', { name: 'Highlights' }).click();
  await page.getByTestId('note-search').fill('tail');
  await calm(page.getByTestId('note-desk')).toContainText('Paragraph 2');
  // Pressing it goes back to the words.
  await page.getByTestId('note-desk').getByRole('button', { name: /Paragraph 2/ }).first().click(); // prettier-ignore
  await calm(text.locator('mark')).toBeInViewport();

  await page.getByTestId('hub-go-news').click();
  await page.getByTestId('news-langs').first().click();
  const dialog = page.getByRole('dialog');
  await sound(page, 'news-languages');
  await dialog.getByText('English', { exact: true }).first().click();
  await dialog.getByTestId('news-langs-save').click();
  await expect(list).not.toContainText('A new comet is found');
  expect(asked.some((a) => a.startsWith('PATCH news/prefs'))).toBe(true);
});

test('books: find, read, keep a place, and go on from there', async ({ page }) => {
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
  await page.emulateMedia({ media: 'print' });
  await expect(text).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  for (const look of ['Light', 'Sepia', 'Dark']) {
    await page.getByTestId('reader-look').click();
    await page.getByRole('button', { name: look, exact: true }).click();
    await sound(page, `reader-${look}`);
    await page.getByTestId('reader-side').getByRole('button', { name: 'Close', exact: true }).click(); // prettier-ignore
  }
  await page.getByTestId('reader-search').click();
  await page.getByLabel('Words to find').fill('chapter');
  await page.keyboard.press('Enter');
  await page.getByTestId('reader-found').getByRole('button').click();
  await expect(text).toContainText('of chapter 2');
  await expect(place).toContainText('Chapter 2 of 2, 7');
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
});
