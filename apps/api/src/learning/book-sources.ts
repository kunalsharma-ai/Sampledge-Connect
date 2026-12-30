import { DomUtils, parseDocument } from 'htmlparser2';
import {
  LearnBookInputSchema,
  learnBookBarred,
  learnLangOf,
  learnPublicDomain,
  type LearnBookInput,
  type LearnGenre,
} from '@sampledge/contracts';
import { short } from './news-feed.js';

/**
 * Where books come from (docs/learning-hub.md → Books): the catalogue of Project Gutenberg, the
 * Directory of Open Access Books and OpenStax. Reading what they answer; no network here.
 */
export interface FoundBook {
  id: string;
  book: LearnBookInput;
}

// ─── Project Gutenberg ──────────────────────────────────────────────────────

/** The mirror that is meant for programs; the main site is for people only. */
export const GUTENBERG_MIRROR = 'https://gutenberg.pglaf.org';
export const GUTENBERG_CATALOG = `${GUTENBERG_MIRROR}/cache/epub/feeds/pg_catalog.csv.gz`;
export const gutenbergText = (id: string) =>
  `${GUTENBERG_MIRROR}/cache/epub/${id.slice(3)}/pg${id.slice(3)}-images.html`;

/** Rows of a CSV file with quoted fields and line ends inside them. */
export function* csvRows(s: string): Generator<string[]> {
  let row: string[] = [];
  let at = 0;
  while (at < s.length) {
    let v: string;
    if (s[at] === '"') {
      let end = at + 1;
      while (end < s.length && !(s[end] === '"' && s[end + 1] !== '"'))
        end += s[end] === '"' ? 2 : 1;
      v = s.slice(at + 1, end).replaceAll('""', '"');
      at = end + 1;
    } else {
      let end = at;
      while (end < s.length && s[end] !== ',' && s[end] !== '\n' && s[end] !== '\r') end++;
      v = s.slice(at, end);
      at = end;
    }
    row.push(v);
    if (s[at] === ',') {
      at++;
      if (at < s.length) continue;
      row.push('');
    }
    while (s[at] === '\r' || s[at] === '\n') at++;
    yield row;
    row = [];
  }
}

const SHELVES: readonly [RegExp, LearnGenre][] = [
  [/children|fr jeunesse|de kinderbuch|school stories/i, 'children'],
  [/crime|detective|mystery|gothic|horror/i, 'mystery'],
  [/science.fiction|fantasy|mytholog|folklore|arthurian|fr contes/i, 'fantasy'],
  [/classics of literature|harvard classics|best books ever|best loved spanish/i, 'classics'],
  [/poetry|poesia|poésie|lyrik|verse|drama|plays|théâtre|teatro/i, 'poetry'],
  [/business|management/i, 'business'],
  [/economics/i, 'finance'],
  [/psycholog/i, 'psychology'],
  [/mathematics(?!.*women)|statistics/i, 'maths'],
  [/engineering|technology|manufacturing|scientific american/i, 'engineering'],
  [/health & medicine|^medicine|nutrition|physiology/i, 'health'],
  [/language & communication|language education|fr langues/i, 'language'],
  [/teaching|instructional|enseignement|schools & universities/i, 'education'],
  [/encyclopedias|reference|factbook/i, 'reference'],
  [/cooking|how to|crafts|sports|woodwork|scouts|hobbies/i, 'hobbies'],
  [/nature|environment|animals|horticulture|botany|earth/i, 'environment'],
  [/science(?!.fiction)|physics|chemistry|biology|astronomy|geology|natural history/i, 'science'],
  [/philosophy|religio|christianity|hinduism|buddhism|islam|judaism/i, 'philosophy'],
  [/politic|law\b|criminology|droit/i, 'politics'],
  [/biograph|biografi/i, 'biography'],
  [/travel|voyages|viaggi/i, 'geography'],
  [/^art$|architecture|music|photograph|masterpieces in colour|peinture/i, 'arts'],
  [/adventure|western|pirates/i, 'adventure'],
  [/history|storia|histoire|história|archaeology/i, 'history'],
  [/sociology|anthropology|essays|gender|slavery/i, 'culture'],
  [/novel|romance|short stories|humou?r|fiction|romanzi|racconti|nouvelles|prosa|contos/i, 'fiction'], // prettier-ignore
];
const STORIES = new Set<LearnGenre>(['children', 'mystery', 'fantasy', 'classics', 'poetry', 'adventure', 'fiction']); // prettier-ignore
/** Magazines, single issues and what doesn't belong in a library for everybody. */
const NOT_THESE =
  /sexuality|erotic|séduction|libertinage|journals|reports & conference|drugs\/|parenthood|punch|magazine|illustration|notes and queries/i;

/** "Austen, Jane, 1775-1817 [Editor]" → name and year of death (null when it isn't known). */
export function readPerson(s: string): { name: string; died: number | null } {
  const dates = /,?\s*\(?(?:active |approximately |circa |ca\.? )?(\d{1,4}\??(?: BCE)?)?\s*-\s*(\d{1,4})\??( BCE)?/i.exec(s); // prettier-ignore
  const died = dates?.[2] ? Number(dates[2]) * (dates[3] ? -1 : 1) : null;
  const bare = (dates ? s.slice(0, dates.index) : s)
    .replace(/\[[^\]]*\]/g, '')
    .replace(/,\s*(\d.*|active .*|approximately .*)$/i, '')
    .replace(/\s*\([^)]*\)/g, '')
    .trim();
  const [last = '', first = '', ...more] = bare.split(',').map((x) => x.trim());
  // "Tennyson, Alfred Tennyson, Baron": what follows the first name is a title.
  const name = first ? `${first} ${last}` : last;
  return { name: more.some((m) => /^(jr|sr)\.?$/i.test(m)) ? `${name} ${more[0]}` : name, died };
}

/** Null: not a book for this library, or not certainly free everywhere. */
export function readCatalogRow(r: readonly string[], year: number): FoundBook | null {
  const [no = '', type, , title = '', lang = '', who = '', subjects = '', , shelves = ''] = r;
  if (type !== 'Text' || !/^\d+$/.test(no) || !who || NOT_THESE.test(shelves)) return null;
  const language = lang.includes(';') ? null : learnLangOf(lang);
  if (!language) return null;
  const people = who.split(';').map((x) => ({ ...readPerson(x.trim()), role: /\[([^\]]+)\]/.exec(x)?.[1] ?? '' })); // prettier-ignore
  if (!learnPublicDomain(people.map((p) => p.died), year)) return null; // prettier-ignore
  const wrote = people.filter((p) => !p.role || /author/i.test(p.role));
  const authors = (wrote.length ? wrote : people).map((p) => p.name).slice(0, 6);
  const about = subjects.split(';').map((x) => x.trim()).filter(Boolean); // prettier-ignore
  const [main = '', ...rest] = title.split(/\r?\n/).map((x) => x.trim()).filter(Boolean); // prettier-ignore
  if (/\b(index|catalogue) (of|to) (the )?(project )?gutenberg|\bvol(ume|\.)? ?(\d+|[ivx]+)\b.*\bno\b/i.test(title)) return null; // prettier-ignore
  const names = shelves.split(';').map((x) => x.replace('Category:', '').trim()).filter(Boolean); // prettier-ignore
  const shelved = SHELVES.filter(([re]) => names.some((n) => re.test(n))).map(([, g]) => g);
  // A novel about a painter is not a book about art.
  const story = /\b(fiction|tales|short stories|novel|drama|poetry)\b/i.test(about.join(' '));
  const genres = story ? shelved.filter((g) => STORIES.has(g)) : shelved;
  if (story && !genres.length) genres.push('fiction');
  const kids = genres.includes('children') || about.some((s) => /juvenile/i.test(s));
  const topics =
    [...new Set(about.map((s) => s.replace(/ -- /g, ', ').replace(/, (Early works to \d+|Juvenile|Fiction|Drama|Poetry)\b.*/i, '')))] // prettier-ignore
      .filter((s) => !/^(PR|PS|PZ|fiction)$/i.test(s))
      .slice(0, 5);
  const book = LearnBookInputSchema.safeParse({
    title: short([main, ...rest].join(': ').replace(/\s*[:;]\s*:\s*/g, ': '), 200),
    authors,
    text: topics.length ? short(`About: ${topics.join('; ')}.`, 300) : '',
    genres: [...new Set(genres)].slice(0, 4),
    lang: language,
    licence: 'pd',
    source: { name: 'Project Gutenberg', url: `https://www.gutenberg.org/ebooks/${no}` },
    age: kids ? 'kids' : 'general',
  } satisfies Partial<LearnBookInput>);
  if (!book.success) return null;
  if (learnBookBarred({ title, authors: who.split(';').map((x) => x.trim()), subjects: about }))
    return null;
  return { id: `pg-${no}`, book: book.data };
}

// ─── Directory of Open Access Books ─────────────────────────────────────────

export const DOAB_OAI = 'https://directory.doabooks.org/oai/request';
export const doabUrl = (from: Date, token?: string) =>
  token
    ? `${DOAB_OAI}?verb=ListRecords&resumptionToken=${encodeURIComponent(token)}`
    : `${DOAB_OAI}?verb=ListRecords&metadataPrefix=dim&set=com_20.500.12854_5&from=${from.toISOString().slice(0, 19)}Z`; // prettier-ignore

/** Subject codes of publishers (Thema and BIC); the longest one that fits decides. */
const CODES: Readonly<Record<string, LearnGenre>> = {
  A: 'arts', B: 'biography', C: 'language', D: 'culture', DB: 'classics', DC: 'poetry', DD: 'poetry',
  DNB: 'biography', F: 'fiction', FF: 'mystery', FL: 'fantasy', FM: 'fantasy', G: 'reference',
  H: 'history', HP: 'philosophy', HR: 'philosophy', J: 'culture', JM: 'psychology', JN: 'education',
  JP: 'politics', K: 'business', KC: 'finance', KF: 'finance', KJS: 'marketing', L: 'politics',
  M: 'health', N: 'history', P: 'science', PB: 'maths', Q: 'philosophy', R: 'geography',
  RB: 'environment', RN: 'environment', S: 'hobbies', T: 'engineering', TQ: 'environment',
  TV: 'environment', U: 'technology', UN: 'ai', UYQ: 'ai', UYZ: 'technology', V: 'health', VS: 'growth',
  W: 'hobbies', WN: 'environment', WT: 'geography', Y: 'children', YP: 'education',
}; // prettier-ignore
const TOPICS: readonly [RegExp, LearnGenre][] = [
  [/\b(artificial intelligence|machine learning|deep learning|neural networks?|data science|big data|data mining)\b/i, 'ai'], // prettier-ignore
  [/\b(digital marketing|marketing|advertising|branding|consumer behaviou?r)\b/i, 'marketing'],
  [/\b(entrepreneur\w*|start-?ups?|leadership|human resources?)\b/i, 'business'],
  [/\b(banking|financial|stock markets?|investment)\b/i, 'finance'],
  [/\b(programming|software|cyber ?security|computer networks?)\b/i, 'technology'],
  [/\b(second language|language teaching|language learning|foreign language)\b/i, 'language'],
];
function doabGenres(codes: readonly string[], words: string): LearnGenre[] {
  const out: LearnGenre[] = TOPICS.filter(([re]) => re.test(words)).map(([, g]) => g);
  for (const c of codes)
    for (let n = Math.min(c.length, 3); n > 0; n--)
      if (CODES[c.slice(0, n)]) {
        out.push(CODES[c.slice(0, n)]!);
        break;
      }
  return [...new Set(out)].slice(0, 3);
}

export function readDoab(xml: string): { books: FoundBook[]; next: string | null; n: number } {
  const doc = parseDocument(xml, { xmlMode: true });
  const error = DomUtils.findOne((e) => e.name === 'error', doc.children);
  if (error && error.attribs.code !== 'noRecordsMatch')
    throw new Error(`The directory answered: ${DomUtils.textContent(error).slice(0, 120)}`);
  const records = DomUtils.findAll((e) => e.name === 'record', doc.children);
  const books: FoundBook[] = [];
  for (const r of records) {
    const fields = DomUtils.findAll((e) => e.name === 'dim:field', r.children).map((f) => ({
      is: `${f.attribs.element}.${f.attribs.qualifier ?? ''}`,
      of: f.attribs.mdschema,
      as: f.attribs.lang,
      v: DomUtils.textContent(f).replace(/\s+/g, ' ').trim(),
    }));
    const all = (is: string, of = 'dc') => fields.filter((f) => f.is === is && f.of === of).map((f) => f.v).filter(Boolean); // prettier-ignore
    const url = all('identifier.uri').find((u) => /^https:\/\/directory\.doabooks\.org\/handle\//.test(u)); // prettier-ignore
    const kind = all('type.')[0] ?? 'book';
    const lang = all('language.');
    const title = all('title.')[0];
    if (!url || !title || !/^book$/i.test(kind) || lang.length !== 1) continue;
    const language = learnLangOf(/\[(\w{3})\]/.exec(lang[0]!)?.[1] ?? lang[0]!);
    if (!language) continue;
    const kinds = all('subject.classification');
    // "thema EDItEUR::U Computing::UY Computer science::UYQ Artificial intelligence"
    const codes = kinds.map((k) => /^([A-Z][A-Z0-9]{0,5})\b/.exec(k.split('::').at(-1)!)?.[1] ?? '').filter(Boolean); // prettier-ignore
    const topics = all('subject.other').slice(0, 12);
    const text = all('description.abstract')[0] ?? all('abstract.', 'oapen')[0] ?? '';
    const people = [...all('contributor.author'), ...all('contributor.editor')];
    const year = Number(/\d{4}/.exec(all('date.issued')[0] ?? '')?.[0] ?? 0) || null;
    const publisher = (fields.find((f) => f.as === 'publisher.name')?.v ?? '').slice(0, 160);
    const sub = all('title.alternative')[0];
    const full = sub && !title.includes(sub) && title.length + sub.length < 180 ? `${title}: ${sub}` : title; // prettier-ignore
    const book = LearnBookInputSchema.safeParse({
      title: short(full, 200),
      authors: [...new Set(people.map((p) => readPerson(p).name).filter(Boolean))].slice(0, 6),
      text: short(text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), 400), // prettier-ignore
      genres: doabGenres(codes, `${title} ${topics.join(' ')}`),
      lang: language,
      publisher,
      year: year && year > 1400 && year <= new Date().getFullYear() + 1 ? year : null,
      licence: 'open',
      source: { name: 'Directory of Open Access Books', url },
      level: 'hard',
    } satisfies Partial<LearnBookInput>);
    if (!book.success || learnBookBarred({ title: full, authors: people, subjects: topics }))
      continue;
    books.push({ id: `doab-${url.split('/').at(-1)}`, book: book.data });
  }
  const token = DomUtils.findOne((e) => e.name === 'resumptionToken', doc.children);
  return { books, next: (token && DomUtils.textContent(token).trim()) || null, n: records.length };
}

// ─── OpenStax ───────────────────────────────────────────────────────────────

const STAX: readonly [RegExp, LearnGenre][] = [
  [/data science|python/i, 'ai'],
  [/algebra|calculus|statistic|mathematic|precalc|prealg|trigon|contemporary math|matemátic|cálculo|estadística/i, 'maths'], // prettier-ignore
  [/marketing/i, 'marketing'],
  [/econom|accounting|finance/i, 'finance'],
  [/business|management|entrepreneur|organizational|workplace/i, 'business'],
  [/computer|software|information systems/i, 'technology'],
  [/manufacturing/i, 'engineering'],
  [/nursing|nutrition|pharmacolog|anatomy|clinical|health|medical/i, 'health'],
  [/psycholog|psicolog/i, 'psychology'],
  [/physics|física|chemistry|química|biology|astronomy|microbio|neuroscience/i, 'science'],
  [/history|historia/i, 'history'],
  [/government|political/i, 'politics'],
  [/philosophy/i, 'philosophy'],
  [/writing/i, 'language'],
  [/sociology|anthropology/i, 'culture'],
  [/college success|preparing for/i, 'education'],
];
export function readOpenStax(json: string): FoundBook[] {
  const { items } = JSON.parse(json) as {
    items: {
      title: string;
      license_name: string | null;
      book_state: string;
      meta: { slug: string; html_url: string; first_published_at: string | null; locale?: string };
    }[];
  };
  return items.flatMap((b) => {
    if (b.book_state !== 'live' || !b.license_name) return [];
    const nc = /noncommercial/i.test(b.license_name);
    const genres = STAX.filter(([re]) => re.test(b.title)).map(([, g]) => g);
    const book = LearnBookInputSchema.safeParse({
      title: b.title,
      authors: ['OpenStax'],
      text: 'A complete free textbook from OpenStax at Rice University.',
      genres: [...new Set([...genres, 'education' as const])].slice(0, 3),
      lang: b.meta.locale === 'es' ? 'es' : 'en',
      publisher: 'OpenStax',
      year: null,
      licence: nc ? 'cc-by-nc-sa' : 'cc-by',
      source: { name: 'OpenStax', url: b.meta.html_url },
      level: 'medium',
    } satisfies Partial<LearnBookInput>);
    return book.success ? [{ id: `stax-${b.meta.slug}`.slice(0, 80), book: book.data }] : [];
  });
}
