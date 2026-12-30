import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { csvRows, readCatalogRow, readDoab, readOpenStax, readPerson } from './book-sources.js';
import { BookTextError, readBook } from './book-text.js';
import { countryOfIp } from '../panel-network/ip-country.js';
import { safeFetch } from '../link-previews/safe-fetch.js';
import { countriesOf } from './news-country.js';
import { cleanUrl, readFeed, short } from './news-feed.js';
import { NewsStore, alike, type NewsStory } from './news-store.js';
import { pictureType } from './news.service.js';

const rss = (items: string) =>
  Buffer.from(`<?xml version="1.0"?><rss version="2.0"><channel>${items}</channel></rss>`);

describe('news feeds', () => {
  const one = `<item><title>Rains &amp;amp; rivers: what changed</title>
    <link>http://news.example.org/a?utm_source=rss&amp;id=7#top</link>
    <pubDate>Mon, 28 Dec 2026 10:00:00 GMT</pubDate><category>Environment</category>
    <description><![CDATA[<figure><figcaption>A photo</figcaption></figure><p>Heavy rain filled the rivers of the north this week, and people moved to higher ground.</p><script>alert(1)</script>]]></description></item>`;

  it('keeps headline, first lines, date and a clean link', () => {
    const [e] = readFeed(rss(one), 'https://news.example.org/feed', 'en');
    expect(e).toMatchObject({
      url: 'https://news.example.org/a?id=7',
      text: 'Heavy rain filled the rivers of the north this week, and people moved to higher ground.',
      labels: ['Environment'],
    });
    expect(e!.title).toMatch(/^Rains/);
    expect(e!.at?.toISOString()).toBe('2026-12-28T10:00:00.000Z');
    expect(readFeed(gzipSync(rss(one)), 'https://news.example.org/feed', 'en')[0]!.id).toBe(e!.id);
  });
  it('knows the same headline again under another address', () => {
    const [a] = readFeed(rss(one), 'https://news.example.org/feed', 'en');
    const [b] = readFeed(rss(one.replace('id=7', 'id=8')), 'https://news.example.org/feed', 'en');
    expect(b!.id).not.toBe(a!.id);
    expect(b!.same).toBe(a!.same);
  });
  it('refuses a web page and links that are no web links', () => {
    expect(() => readFeed(Buffer.from('<html><body>Hi</body></html>'), 'https://x.org', 'en')).toThrow(/RSS/); // prettier-ignore
    expect(cleanUrl('javascript:alert(1)', 'https://x.org')).toBeNull();
    expect(cleanUrl('https://a:b@x.org/', 'https://x.org')).toBeNull();
  });
  it('never opens an entity, and lets no tag or script through', () => {
    const bomb = Buffer.from('<?xml version="1.0"?><!DOCTYPE r [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss><channel><item><title>&x;</title></item></channel></rss>'); // prettier-ignore
    expect(() => readFeed(bomb, 'https://x.org', 'en')).toThrow(/entities/);
    const [e] = readFeed(rss(one.replace('Rains', '&lt;img src=x onerror=alert(1)&gt;Rains')), 'https://news.example.org/feed', 'en'); // prettier-ignore
    expect(JSON.stringify(e)).not.toMatch(/onerror|<img|<script|alert/);
  });
  it('reads names and labels the way each publisher writes them', () => {
    const [e] = readFeed(
      rss('<item><title>One story of today</title><link>https://a.org/1</link><category>Fact Check,Top Stories</category><dc:creator><![CDATA[Asha Rai <br> \nA University, , ]]></dc:creator></item>'), // prettier-ignore
      'https://a.org/feed',
      'en',
    );
    expect(e).toMatchObject({ labels: ['Fact Check', 'Top Stories'], author: 'Asha Rai, A University', at: null }); // prettier-ignore
  });
  it('ends a long text at a sentence', () => {
    const t = `${'A first sentence that is long enough to stand here. '.repeat(8)}`;
    expect(short(t).length).toBeLessThanOrEqual(281);
    expect(short(t)).toMatch(/\.$/);
  });
});

describe('countries of a story', () => {
  const of = (title: string, labels: string[] = [], s = {}, lang = 'en') => countriesOf({ country: null, ...s }, lang, title, labels); // prettier-ignore
  it('are those its headline and its labels name', () => {
    expect(of('India’s farmers look at the sky')).toEqual(['IN']);
    expect(of("Kenya's new railway")).toEqual(['KE']);
    expect(of('A bridge', ['Nepal', 'Travel'])).toEqual(['NP']);
    expect(of('India and Bangladesh share a river').sort()).toEqual(['BD', 'IN']);
    expect(of('भारत के पहाड़ों में नए स्कूल', [], {}, 'hi')).toEqual(['IN']);
  });
  it('are not guessed from words that only look like one', () => {
    for (const t of [
      'Tell us what you think',
      'Whales of the Indian Ocean',
      'Jordan wins the final',
      'Turkey for dinner',
      'Rain in the hills',
    ])
      // prettier-ignore
      expect(of(t), t).toEqual([]);
    expect(of('South Sudan votes')).toEqual(['SS']);
  });
  it('have the code of today, not one that was given up', () => {
    expect(of('Elections in Germany')).toEqual(['DE']);
    expect(['Vietnam', 'Yemen', 'Zimbabwe', 'Serbia', 'Myanmar'].flatMap((c) => of(`Rain in ${c}`))).toEqual(['VN', 'YE', 'ZW', 'RS', 'MM']); // prettier-ignore
  });
  it('are none for a round-up of many, and a publisher’s own only when nothing else is named', () => {
    expect(of('How the world votes', ['India', 'Brazil', 'Kenya', 'Nepal', 'Peru'])).toEqual([]);
    expect(of('A video is not what it seems', [], { mostly: 'IN' })).toEqual(['IN']);
    expect(of('A rally in Bangladesh', [], { mostly: 'IN' })).toEqual(['BD']);
    expect(of('A rally in Bangladesh', [], { country: 'IN' })).toEqual(['IN']);
  });
});

describe('the news in memory', () => {
  const now = Date.parse('2026-12-30T10:00:00Z');
  const story = (id: string, title: string, hours: number, more = {}): NewsStory =>
    ({ id, same: title, title, text: '', url: '', source: 's', lang: 'en', cats: ['world'], countries: [], at: new Date(now - hours * 3_600_000), author: '', topics: [], breaking: false, blocks: [], pictures: [], words: 1, picture: null, find: '', ...more }); // prettier-ignore
  it('holds a day of it, newest first, each once', () => {
    const s = new NewsStore(24 * 3_600_000);
    expect(s.put(story('a', 'The first story of the day', 3), now)).toBe(true);
    expect(s.put(story('b', 'Another story of the day', 1), now)).toBe(true);
    expect(s.put(story('c', 'Yesterday', 24.1), now)).toBe(false);
    expect(s.put(story('d', 'Tomorrow', -2), now)).toBe(false);
    expect(s.put(story('e', 'The first story of the day', 2), now)).toBe(false);
    expect(s.all(now).map((x) => x.id)).toEqual(['b', 'a']);
    // The same story in a second feed adds what that feed knows.
    s.put(story('a', 'The first story of the day', 3, { cats: ['health'], countries: ['IN'] }), now); // prettier-ignore
    expect(s.get('a', now)).toMatchObject({ cats: ['world', 'health'], countries: ['IN'] });
    expect(s.all(now + 22 * 3_600_000).map((x) => x.id)).toEqual(['b']);
    expect(s.all(now + 24 * 3_600_000)).toEqual([]);
  });
  it('knows a headline with one word more, and not one with another number', () => {
    expect(alike('Floods in the north leave thousands without homes today', 'Floods in the north leave thousands without homes')).toBe(true); // prettier-ignore
    expect(alike('Quake in the north kills 272 people in one night', 'Quake in the north kills 72 people in one night')).toBe(false); // prettier-ignore
  });
  it('lets a picture go with its story', () => {
    const s = new NewsStore(24 * 3_600_000);
    s.idsOf = (x) => [`p-${x.id}`];
    s.put(story('a', 'The first story of the day', 3), now);
    s.keepPicture('p-a', { type: 'image/png', data: Buffer.alloc(9) });
    s.all(now + 22 * 3_600_000);
    expect(s.picture('p-a')).toBeUndefined();
  });
});

describe('pictures of the news', () => {
  it('are what their bytes say', () => {
    expect(pictureType(Buffer.from('ffd8ffe000', 'hex'))).toBe('image/jpeg');
    expect(pictureType(Buffer.from('<svg onload="alert(1)">'))).toBeNull();
    expect(pictureType(Buffer.from('<html>'))).toBeNull();
  });
});

describe('requests to publishers', () => {
  it('go only to the hosts of that publisher', async () => {
    const allow = (h: string) => h === 'globalvoices.org';
    for (const u of ['https://evil.example.org/feed', 'http://globalvoices.org/feed'])
      await expect(safeFetch(u, { maxBytes: 10, timeoutMs: 100, accept: '*/*', allow }), u).rejects.toThrow(); // prettier-ignore
  });
});

describe('country of an address', () => {
  it('is found without asking anybody', async () => {
    expect(await countryOfIp('49.36.0.1')).toBe('IN');
    expect(await countryOfIp('::ffff:81.2.69.142')).toBe('GB');
    expect(await countryOfIp('2401:4900::1')).toBe('IN');
  });
  it('is unknown for private and broken addresses', async () => {
    for (const ip of ['127.0.0.1', '10.0.0.8', '192.168.1.4', '::1', 'fe80::1', 'x', '', null])
      expect(await countryOfIp(ip)).toBeNull();
  });
});

const words = (n: number) =>
  Array.from({ length: n / 10 }, () => 'The old ship went out to sea at the dawn.').join(' ');
const page = (body: string) =>
  `<!DOCTYPE html><html><body><header id="pg-header"><h2>The Project Gutenberg eBook of X</h2><p>Original publication: London: Macmillan, 1894</p></header>${body}<footer id="pg-footer">License</footer></body></html>\n`;

describe('book texts', () => {
  const html = page(`<h1>THE SHIP</h1><p>By A. Writer</p>
    <div class="transnote"><p>Transcriber’s note: spelling kept.</p></div>
    <h2>CONTENTS</h2><p>Chapter 1</p>
    <h2>BOOK ONE</h2><h3>Chapter 1</h3><p><img alt="T" src="t.png">he <i>old</i> ship<span class="pagenum">[12]</span> sailed.</p><p>${words(1000)}</p>
    <h3>Chapter 2</h3><div class="poem"><div class="stanza"><div>First line</div><div>second line</div></div><div class="stanza"><div>third line</div></div></div>
    <blockquote><p>A letter.</p></blockquote><hr><p>${words(1000)}</p><p>Produced by volunteers at pgdp.net</p>`);

  it('become chapters of plain paragraphs without the name and notes of the source', () => {
    const b = readBook(html, 'en', 'The Ship');
    expect(b.parts.map((p) => p.title)).toEqual(['BOOK ONE · Chapter 1', 'Chapter 2']);
    expect(b.parts[0]!.blocks[0]).toEqual({ t: 'p', s: ['The ', 'old', ' ship sailed.'] });
    expect(b.parts[1]!.blocks.slice(0, 4)).toEqual([
      { t: 'v', s: ['First line\nsecond line'] },
      { t: 'v', s: ['third line'] },
      { t: 'q', s: ['A letter.'] },
      { t: 'r', s: [] },
    ]);
    expect(JSON.stringify(b)).not.toMatch(/gutenberg|pgdp|transcriber|license|<|\[12\]/i);
    expect(b).toMatchObject({ year: 1894, level: 'easy', doubt: '' });
  });
  it('are split when a chapter is very long', () => {
    const b = readBook(page(`<h2>One</h2>${`<p>${words(500)}</p>`.repeat(40)}`), 'en');
    expect(b.parts.length).toBeGreaterThan(2);
    expect(b.parts[0]!.title).toBe('One (1)');
    expect(Math.max(...b.parts.map((p) => p.words))).toBeLessThanOrEqual(6000);
  });
  it('are refused when somebody owns them, when they are empty, and when half of them is missing', () => {
    expect(() => readBook(page('<p>This is a COPYRIGHTED Project Gutenberg eBook.</p>'), 'en')).toThrow(BookTextError); // prettier-ignore
    expect(() => readBook(page('<p>Short.</p>'), 'en')).toThrow(/Too little/);
    expect(() => readBook(html.slice(0, -300), 'en')).toThrow(/whole/);
  });
  it('wait for a person when their words need a look', () => {
    const b = readBook(page(`<p>${words(2000)} ${'masturbation '.repeat(4)}</p>`), 'en');
    expect(b.doubt).toMatch(/sexual/);
  });
});

describe('book catalogues', () => {
  const row = (who: string, more: Partial<Record<number, string>> = {}) =>
    Object.assign(['99', 'Text', '2001-01-01', 'A Tale\nof the Sea', 'en', who, 'Sea stories -- Fiction', 'PR', 'Category: Novels; Category: Classics of Literature'], more); // prettier-ignore

  it('take a book only when everybody who made it died long ago', () => {
    expect(readCatalogRow(row('Doe, Jane, 1800-1870'), 2026)?.book).toMatchObject({
      title: 'A Tale: of the Sea',
      authors: ['Jane Doe'],
      genres: ['classics', 'fiction'],
      licence: 'pd',
      source: { url: 'https://www.gutenberg.org/ebooks/99' },
    });
    expect(readCatalogRow(row('Doe, Jane, 1800-1946'), 2026)).toBeNull();
    expect(readCatalogRow(row('Doe, Jane, 1800-1870; Roe, Al, 1890-1960 [Translator]'), 2026)).toBeNull(); // prettier-ignore
    expect(readCatalogRow(row('Doe, Jane'), 2026)).toBeNull();
    expect(readCatalogRow(row(''), 2026)).toBeNull();
  });
  it('leave out what does not belong in this library', () => {
    const jane = 'Doe, Jane, 1800-1870';
    expect(readCatalogRow(row(jane, { 6: 'Erotic stories' }), 2026)).toBeNull();
    expect(readCatalogRow(row(jane, { 8: 'Category: Sexuality & Erotica' }), 2026)).toBeNull();
    expect(readCatalogRow(row(jane, { 1: 'Sound' }), 2026)).toBeNull();
    expect(readCatalogRow(row('Hitler, Adolf, 1889-1945'), 2027)).toBeNull();
  });
  it('read names and years as they are written', () => {
    expect(readPerson('Plato, 428? BCE-348? BCE')).toEqual({ name: 'Plato', died: -348 });
    expect(readPerson('Tolstoy, Leo, graf, 1828-1910')).toEqual({ name: 'Leo Tolstoy', died: 1910 }); // prettier-ignore
    expect(readPerson('Wells, H. G. (Herbert George), 1866-1946').name).toBe('H. G. Wells');
    expect([...csvRows('a,"b ""c""\nd",e\r\n1,,3\n')]).toEqual([['a', 'b "c"\nd', 'e'], ['1', '', '3']]); // prettier-ignore
  });
  it('read the directory of open-access books', () => {
    const f = (element: string, v: string, qualifier = '', mdschema = 'dc', lang = '') =>
      `<dim:field mdschema="${mdschema}" element="${element}" qualifier="${qualifier}" lang="${lang}">${v}</dim:field>`;
    const rec = (title: string, extra = '') =>
      `<record><metadata><dim:dim>${f('contributor', 'Rao, Asha', 'author')}${f('title', title)}${f('language', 'eng')}${f('type', 'book')}${f('date', '2025', 'issued')}${f('identifier', 'https://directory.doabooks.org/handle/20.500.12854/77', 'uri')}${f('subject', 'thema EDItEUR::U Computing::UY Computer science::UYQ Artificial intelligence', 'classification')}${f('description', 'About learning machines.', 'abstract')}${f('oapen.relation.isPublishedBy', 'Open Press', '', 'linkedItemsMetadata', 'publisher.name')}${extra}</dim:dim></metadata></record>`;
    const r = readDoab(`<OAI-PMH><ListRecords>${rec('Machines')}${rec('Pornography today')}<resumptionToken>abc</resumptionToken></ListRecords></OAI-PMH>`); // prettier-ignore
    expect(r).toMatchObject({ n: 2, next: 'abc' });
    expect(r.books).toHaveLength(1);
    expect(r.books[0]).toMatchObject({
      id: 'doab-77',
      book: { authors: ['Asha Rao'], genres: ['ai'], year: 2025, licence: 'open', publisher: 'Open Press', lang: 'en' }, // prettier-ignore
    });
    expect(() => readDoab('<OAI-PMH><error code="badArgument">no</error></OAI-PMH>')).toThrow(/no/);
    expect(readDoab('<OAI-PMH><error code="noRecordsMatch">none</error></OAI-PMH>').books).toEqual([]); // prettier-ignore
  });
  it('read OpenStax with the licence of each book', () => {
    const item = (title: string, license_name: string | null, book_state = 'live') => ({ title, license_name, book_state, meta: { slug: title.toLowerCase(), html_url: 'https://openstax.org/details/books/x', first_published_at: null } }); // prettier-ignore
    const items = [item('Calculus', 'Creative Commons Attribution-NonCommercial-ShareAlike License'), item('Marketing', 'Creative Commons Attribution License'), item('Old', 'Creative Commons Attribution License', 'retired'), item('Unknown', null)]; // prettier-ignore
    expect(readOpenStax(JSON.stringify({ items })).map((b) => [b.id, b.book.licence, b.book.genres[0]])).toEqual([
      ['stax-calculus', 'cc-by-nc-sa', 'maths'],
      ['stax-marketing', 'cc-by', 'marketing'],
    ]); // prettier-ignore
  });
});
