import { DomUtils, parseDocument } from 'htmlparser2';
import { learnNorm, type LearnBlock, type LearnReading } from '@sampledge/contracts';

/**
 * A book of Project Gutenberg becomes chapters of plain paragraphs (docs/learning-hub.md → Books).
 * Its name, licence text and notes are taken out: what stays is the public-domain text alone.
 */
export interface BookText {
  parts: { title: string; words: number; blocks: LearnBlock[]; pics?: BookPicture[] }[];
  words: number;
  level: LearnReading | null;
  /** Year of the printed edition, when its header says so. */
  year: number | null;
  /** Something a person should look at before anybody reads it. */
  doubt: string;
  /** Who drew its pictures, when that is known. */
  drawnBy: string;
}
/** A drawing of the printed book, and the paragraph it follows (-1: it opens the chapter). */
export interface BookPicture {
  after: number;
  /** As the page names it. */
  src: string;
  alt: string;
  caption: string;
}
type Found = Omit<BookPicture, 'after'>;
export class BookTextError extends Error {}
type Node = ReturnType<typeof parseDocument>['children'][number];
type Raw = LearnBlock & { level?: number; pics?: Found[] };
type El = Extract<Node, { attribs: Record<string, string> }>;

const PART_MOST = 6000;
const PARTS_MOST = 400;
const WORDS_LEAST = 1500;
const WORDS_MOST = 1_000_000;
const DROP_TAGS = /^(script|style|head|figure|figcaption|iframe|svg|audio|video|button|form|map|object|noscript)$/; // prettier-ignore
const DROP_CLASS =
  /\b(pagenum|page-?num(ber)?|pgheader|pg-boilerplate|pg-?footer|caption|figcenter|figleft|figright|figcaption|illustration|toc|transnote|tnote|transcriber\w*|fnanchor|linenum|ln|covernote|x-ebookmaker\w*)\b/i;
const BLOCK_TAGS = /^(p|div|section|article|header|footer|main|body|html|ul|ol|li|dl|dt|dd|table|tbody|thead|tr|center|address|pre|blockquote|hr)$/; // prettier-ignore
const NOT_PARTS =
  /^(the )?(table of )?(contents( (of )?vol.*)?|contenu|inhalt|inhaltsverzeichnis|table des mati[eè]res|indice|índice|(list of )?illustrations|(general )?index|errata|advertisements?|transcriber.*|colophon|footnotes?:?)\.?$/i;
const NOTES =
  /\b(project gutenberg|gutenberg-tm|pgdp|distributed proofread\w*|transcriber[’']?s?|e-?texts? (was )?(prepared|produced|created)|scanned (by|images)|(produced|prepared|transcribed) (by|from)|proofread(ing|er)|internet archive|google books|new original cover art|\[illustration|\[etext|\[ebook)\b/i;
/** Covers, title pages, ornaments, headings that were drawn, and maps, whose borders may be out of date. */
const NOT_DRAWINGS = /\b(cover|colophon|title[- ]?page|front(ispiece)? cover|logo|emblem|publisher|ornament\w*|decorat\w*|head-?piece|tail-?piece|divider|spine|end-?papers?|map|bar|rule|signature|contents|index|music|equation|enlarge|full size)\b|^(chapter|preface|introduction|book|part|canto|list of)\b|^\W*$/i; // prettier-ignore
/** Illustrators who have been dead for more than eighty years (docs/learning-hub.md → Pictures). */
export const OLD_HANDS: Readonly<Record<string, number>> = {
  'Hugh Thomson': 1920, 'Louis Rhead': 1926, 'John Tenniel': 1914, 'Sidney Paget': 1908, 'Gustave Doré': 1883, 'Walter Crane': 1915,
  'Kate Greenaway': 1901, 'Randolph Caldecott': 1886, 'Howard Pyle': 1911, 'Arthur Rackham': 1939, 'H. J. Ford': 1941,
  'W. W. Denslow': 1915, 'John R. Neill': 1943, 'E. W. Kemble': 1933, 'True Williams': 1897, 'Aubrey Beardsley': 1898,
  'George Cruikshank': 1878, 'John Leech': 1864, 'Hablot K. Browne': 1882, 'Fred Barnard': 1896, 'C. E. Brock': 1938,
  'John Gilbert': 1897, 'George du Maurier': 1896, 'Warwick Goble': 1943, 'William Blake': 1827, 'Beatrix Potter': 1943,
  'Edward Lear': 1888, 'Winslow Homer': 1910, 'John Flaxman': 1826, 'Frederic Remington': 1909,
}; // prettier-ignore
const EXPLICIT = /\b(cunt|fuck\w*|cock-?sucker\w*|clitoris|cunnilingus|fellatio|orgasm\w*|masturbat\w*|incest\w*)\b/gi; // prettier-ignore
const SLURS = /\b(nigg(er|ers|a|as)|kikes?|sheeny|darkies|darkey)\b/gi;

const count = (s: string) => {
  const spaced = s.split(/\s+/).filter(Boolean).length;
  // Chinese and Japanese put no spaces between words; two signs are about one.
  const signs = s.match(/[\u3040-\u30ff\u3400-\u9fff]/g)?.length ?? 0;
  return signs > spaced ? Math.round(signs / 2) : spaced;
};
const textOf = (b: LearnBlock) => b.s.join('');
const isEl = (n: Node): n is El => 'attribs' in n;

function tidy(raw: string[], verse: boolean): string[] {
  // Every second string is in italics, so nothing may be dropped from the middle.
  const s = raw.map((x) =>
    verse
      ? x.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n') // prettier-ignore
      : x.replace(/\s+/g, ' '),
  );
  if (s.length) {
    s[0] = s[0]!.replace(/^\s+/, '');
    s[s.length - 1] = s.at(-1)!.replace(/\s+$/, '');
  }
  while (s.length > 1 && !s.at(-1)) s.pop();
  return s;
}

/** A long poem becomes one block a stanza; what was in italics stays so. */
function stanzas(s: string[]): string[][] {
  const out: string[][] = [['']];
  s.forEach((t, i) =>
    t.split(/\n\n+/).forEach((piece, k) => {
      if (k) out.push(['']);
      const last = out.at(-1)!;
      if ((last.length % 2 === 0) !== (i % 2 === 1)) last.push('');
      last[last.length - 1] += piece;
    }),
  );
  return out.map((x) => tidy(x, true)).filter((x) => /[\p{L}\p{N}]/u.test(x.join('')));
}

/** What a caption says, without who owned the rights to the drawing 130 years ago. */
const plain = (s: string) =>
  s
    .replace(/\[[^\]]*(copyright|enlarge|image unavailable)[^\]]*\]/gi, ' ')
    .replace(/^\s*\[?illustration:?\s*|\]\s*$/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
const goesOn = (a: LearnBlock, b: LearnBlock) =>
  /[\p{L},;-]$/u.test(textOf(a)) && /^[\p{Ll}]/u.test(textOf(b));
/** One paragraph of two, with one space where the line end was: every letter keeps its place. */
function join(a: LearnBlock, b: LearnBlock) {
  if (a.s.length % 2 === 0) a.s.push('');
  a.s[a.s.length - 1] += ` ${b.s[0] ?? ''}`;
  a.s.push(...b.s.slice(1));
}

/** All blocks in reading order; headings that begin a chapter carry their level. */
function walkBook(root: Node[]) {
  const out: Raw[] = [];
  /** Pictures that stand inside the paragraph being read. */
  let inside: Found[] = [];
  let last: Found | null = null;
  let buf: string[] = [''];
  let italic = false;
  let verse = false;
  let typed = false;
  let quote = false;
  let breaks = 0;
  let cut = false;
  const put = (t: string) => {
    if ((buf.length % 2 === 0) !== italic) buf.push('');
    buf[buf.length - 1] += t;
  };
  const flush = (t?: 'h', level?: number) => {
    const lines = verse || (breaks >= 2 && t !== 'h');
    const s = tidy(buf, lines);
    if (/[\p{L}\p{N}]/u.test(s.join('')))
      if (lines) out.push(...stanzas(s).map((v) => ({ t: 'v' as const, s: v })));
      else {
        const b: Raw = { t: t ?? (quote ? 'q' : 'p'), s, ...(level ? { level } : {}) };
        const was = out.at(-1);
        // The printer cut a paragraph in two to put a picture between: it is one again.
        if (cut && was && b.t === 'p' && was.t === 'p' && goesOn(was, b)) join(was, b);
        else out.push(b);
      }
    else if (/^[\s*·•.—–-]{3,}$/.test(s.join('')) && out.length) out.push({ t: 'r', s: [] });
    if (/[\p{L}\p{N}]/u.test(buf.join(''))) cut = false;
    if (inside.length && out.length) (out.at(-1)!.pics ??= []).push(...inside);
    inside = [];
    buf = [''];
    breaks = 0;
  };
  /** A drawing: with the paragraph it stands in, or after the one before it. */
  const draw = (el: El, words: string) => {
    const src = el.attribs.src ?? '';
    // Often only the name of a file: that tells nobody what is to be seen.
    const said = plain(el.attribs.alt ?? '');
    const alt = /\.(jpe?g|png|gif)\b|\d+\s?K\)|^(illo|p|i|page|fig|img|image|plate)?[\s_.-]*\d+\w?$|^(full size|enlarge)/i.test(said) ? '' : said; // prettier-ignore
    const wide = Number.parseInt(el.attribs.width ?? '', 10);
    cut = true;
    last = null;
    const named = src
      .split('/')
      .at(-1)!
      .replace(/\.\w+$/, '')
      .replace(/[_-]+/g, ' ');
    if (!/\.(jpe?g|png)$/i.test(src) || (wide && wide < 180) || NOT_DRAWINGS.test(named) || (alt && NOT_DRAWINGS.test(alt)) || (words && NOT_DRAWINGS.test(words))) return; // prettier-ignore
    last = { src, alt, caption: words };
    if (/[\p{L}\p{N}]/u.test(buf.join(''))) inside.push(last);
    else if (out.length) (out.at(-1)!.pics ??= []).push(last);
  };
  const go = (n: Node) => {
    if (n.type === 'text') return put(typed ? n.data : n.data.replace(/\s+/g, ' '));
    if (!isEl(n)) return;
    const name = n.name;
    const cls = n.attribs.class ?? '';
    if (/^pg-(header|footer)$/.test(n.attribs.id ?? '')) return;
    if (DROP_TAGS.test(name) || DROP_CLASS.test(cls)) {
      const drawn = DomUtils.findAll((e) => e.name === 'img', [n]);
      const under = DomUtils.findAll((e) => e.name === 'figcaption' || /\bcaption\w*\b/i.test(e.attribs.class ?? ''), [n]); // prettier-ignore
      const words = plain(under[0] ? DomUtils.textContent(under[0]) : '');
      if (drawn.length && !verse && BLOCK_TAGS.test(name) && !italic) flush();
      if (drawn.length) for (const e of drawn) draw(e, words);
      // The words below a picture that stands on its own.
      else if (last && !last.caption && /caption/i.test(cls)) last.caption = words;
      return;
    }
    if (name === 'br') {
      breaks++;
      return put('\n');
    }
    if (name === 'img') {
      // A drawn first letter belongs to the word that follows it.
      if (/^\p{L}$/u.test(n.attribs.alt ?? '')) put(n.attribs.alt!);
      else draw(n, '');
      return;
    }
    if (name === 'hr') {
      flush();
      if (out.length && out.at(-1)!.t !== 'r' && !/chap|page|full/i.test(cls)) out.push({ t: 'r', s: [] }); // prettier-ignore
      return;
    }
    const h = /^h([1-6])$/.exec(name);
    if (h) {
      flush();
      const was = italic;
      italic = false;
      n.children.forEach(go);
      buf = [buf.join('')];
      flush('h', Number(h[1]) <= 3 ? Number(h[1]) : undefined);
      italic = was;
      return;
    }
    if (/^(i|em|cite)$/.test(name) || /\bitalics?\b/i.test(cls)) {
      const was = italic;
      italic = true;
      n.children.forEach(go);
      italic = was;
      return;
    }
    if (name === 'td' || name === 'th') {
      n.children.forEach(go);
      return put(' \u2003');
    }
    if (!BLOCK_TAGS.test(name)) return n.children.forEach(go);
    const poem = name === 'pre' || /\b(poem|poetry\w*|verse?s|stanza|lg|canto)\b/i.test(cls);
    if (verse && !poem) {
      // One line of a poem.
      n.children.forEach(go);
      if (!buf.at(-1)!.endsWith('\n')) put('\n');
      return;
    }
    const before = [verse, quote, typed] as const;
    if (name === 'pre') typed = true;
    if (!verse) flush();
    else if (/stanza/i.test(cls)) put('\n\n');
    if (poem) verse = true;
    if (name === 'blockquote' || /\b(blockquot\w*|quote|letter)\b/i.test(cls)) quote = true;
    n.children.forEach(go);
    if (!before[0]) flush();
    [verse, quote, typed] = before;
  };
  root.forEach(go);
  flush();
  return out;
}

/** A typed list of the chapters: nearly every line begins with a number or a part's name. */
const listed = (blocks: LearnBlock[]) => {
  const lines = blocks.map((b) => b.s.join('').trim()).filter(Boolean);
  const n = lines.filter(
    (l) => l.length < 120 && /^([ivxlc]+|\d+|(part|chapter|book)\b.*?)([.\s—:-]|$)/i.test(l),
  );
  return n.length > 7 && n.length > lines.length * 0.7;
};
export function readBook(html: string, lang: string, name = ''): BookText {
  if (!/<\/html>\s*$/i.test(html.slice(-200))) throw new Error('The text did not arrive whole');
  if (
    /COPYRIGHTED\s+Project\s+Gutenberg|copyrighted\s+by\s+its\s+(author|copyright\s+holder)|used\s+on\s+this\s+site\s+by\s+permission/i.test(
      html,
    )
  )
    // prettier-ignore
    throw new BookTextError('Somebody still owns the rights to this edition');
  const doc = parseDocument(html);
  const head = DomUtils.findOne((e) => e.attribs.id === 'pg-header', doc.children);
  const original = /Original publication:?\s*:?([^\n]*)/i.exec(head ? DomUtils.textContent(head) : '')?.[1]; // prettier-ignore
  const year = Number(/\b1[4-9]\d\d\b/.exec(original ?? '')?.[0] ?? 0) || null;
  const body = DomUtils.findOne((e) => e.name === 'body', doc.children);
  const blocks = walkBook((body ?? doc).children as Node[]);

  // Notes of the people who typed it in stand at the two ends; its name may stand anywhere.
  const kept = blocks.filter((b, i) => {
    const t = textOf(b);
    if (/project\s+gutenberg|gutenberg-tm|gutenberg\.org|pgdp\.net/i.test(t)) return false;
    return !((i < 25 || i > blocks.length - 25) && t.length < 600 && NOTES.test(t));
  });

  const book = shape(kept, lang, name, { least: WORDS_LEAST, year });
  // Named in the file's header, or on its first pages.
  const front = `${head ? DomUtils.textContent(head) : ''} ${blocks.slice(0, 60).map(textOf).join(' ')} ${html.slice(0, 60_000).replace(/<[^>]*>/g, ' ')}`.replace(/\s+/g, ' '); // prettier-ignore
  const drew = Object.keys(OLD_HANDS).find((n) => learnNorm(front).includes(learnNorm(n)));
  return { ...book, drawnBy: drew ?? '' };
}

/**
 * Any HTML an admin uploads, alone or as the chapters of an EPUB. Whatever is not text (scripts,
 * styles, forms, pictures) never gets past `walkBook`.
 */
export function readPages(pages: { html: string; title?: string }[], lang: string, name = ''): BookText {
  const blocks: Raw[] = [];
  for (const p of pages) {
    const doc = parseDocument(p.html);
    const body = DomUtils.findOne((e) => e.name === 'body', doc.children);
    const own = walkBook((body ?? doc).children as Node[]);
    if (!own.some((b) => /[\p{L}\p{N}]/u.test(textOf(b)))) continue;
    // A chapter whose heading is only in the table of contents.
    if (p.title && !own.some((b) => b.level)) blocks.push({ t: 'h', s: [p.title], level: 2 });
    blocks.push(...own);
  }
  const book = shape(blocks, lang, name, { least: 20, year: null });
  // Pictures of a file somebody uploads stay out; the library's admins put in what they answer for.
  for (const p of book.parts) delete p.pics;
  return book;
} // prettier-ignore

function shape(
  kept: Raw[],
  lang: string,
  name: string,
  { least: leastWords, year }: { least: number; year: number | null },
): BookText {
  let parts: { title: string; blocks: Raw[]; pics?: Found[] }[] = [{ title: '', blocks: [] }];
  for (const { level, ...b } of kept) {
    if (!level) {
      parts.at(-1)!.blocks.push(b);
      continue;
    }
    const title = textOf(b).replace(/\s+/g, ' ').slice(0, 140);
    const last = parts.at(-1)!;
    // The book's own name again, above its first chapter.
    if (last.title && !last.blocks.length && learnNorm(last.title) === learnNorm(name)) {
      last.title = title;
      last.pics = [...(last.pics ?? []), ...(b.pics ?? [])];
      continue;
    }
    // "Book One" and right after it "Chapter 1".
    if (
      last.title &&
      !last.blocks.length &&
      `${last.title} · ${title}`.length <= 140 &&
      !NOT_PARTS.test(last.title)
    ) {
      last.title = `${last.title} · ${title}`;
      last.pics = [...(last.pics ?? []), ...(b.pics ?? [])];
    } else parts.push({ title, blocks: [], pics: b.pics });
  }
  const size = (p: { blocks: LearnBlock[] }) => p.blocks.reduce((n, b) => n + count(textOf(b)), 0);
  parts = parts.filter((p) => {
    while (p.blocks[0]?.t === 'r') p.blocks.shift();
    while (p.blocks.at(-1)?.t === 'r') p.blocks.pop();
    return p.blocks.length && !NOT_PARTS.test(p.title);
  });
  // The title page: names, publisher and city in capitals.
  while (
    leastWords === WORDS_LEAST &&
    parts.length > 1 &&
    (size(parts[0]!) < 150 || listed(parts[0]!.blocks)) &&
    !/preface|introduc|foreword|dedicat|prolog/i.test(parts[0]!.title)
  )
    // prettier-ignore
    parts.shift();
  // Hundreds of little poems or notes: gathered, each keeping its own heading.
  if (parts.length > 120) {
    const least = parts.length > PARTS_MOST ? 1500 : 500;
    const some: typeof parts = [];
    let room = 0;
    for (const p of parts) {
      const last = some.at(-1);
      if (last && room > 0) {
        if (p.title) last.blocks.push({ t: 'h', s: [p.title], pics: p.pics });
        last.blocks.push(...p.blocks);
      } else {
        some.push(p);
        room = least;
      }
      room -= size(p);
    }
    parts = some;
  }
  const out: BookText['parts'] = [];
  for (const p of parts) {
    let some: LearnBlock[] = [];
    let pics: BookPicture[] = (p.pics ?? []).map((x) => ({ ...x, after: -1 }));
    let words = 0;
    let n = 1;
    const total = size(p);
    const name = (k: number) => (total <= PART_MOST * 1.3 ? p.title : p.title ? `${p.title} (${k})` : ''); // prettier-ignore
    for (const b of p.blocks) {
      const w = count(textOf(b));
      if (total > PART_MOST * 1.3 && words > 200 && words + w > PART_MOST) {
        out.push({ title: name(n++), words, blocks: some, pics });
        some = [];
        pics = [];
        words = 0;
      }
      some.push({ t: b.t, s: b.s });
      pics.push(...(b.pics ?? []).map((x) => ({ ...x, after: some.length - 1 })));
      words += w;
    }
    if (words) out.push({ title: name(n), words, blocks: some, pics });
  }
  out.forEach((p, i) => (p.title ||= `Part ${i + 1}`));

  const words = out.reduce((n, p) => n + p.words, 0);
  if (words < leastWords) throw new BookTextError('Too little text was found');
  if (words > WORDS_MOST || out.length > PARTS_MOST * 2) throw new BookTextError('Too long for the reader'); // prettier-ignore
  const all = out.map((p) => p.blocks.map(textOf).join('\n')).join('\n');
  const doubts: string[] = [];
  const hits = (re: RegExp) => all.match(re)?.length ?? 0;
  if (hits(EXPLICIT) >= 3) doubts.push('sexual words');
  if (hits(SLURS) >= 3) doubts.push('words that insult a group of people');
  if ((all.match(/\ufffd/g)?.length ?? 0) > 20) doubts.push('unreadable letters');
  return {
    parts: out,
    words,
    level: lang === 'en' ? readingLevel(all) : null,
    year,
    drawnBy: '',
    doubt: doubts.length ? `Please look at it first: ${doubts.join(', ')}` : '',
  };
}

/** Automated Readability Index: letters a word and words a sentence. */
export function readingLevel(text: string): LearnReading {
  const some = text.slice(0, 200_000);
  const words = some.match(/[\p{L}\p{N}’']+/gu) ?? [];
  if (!words.length) return 'medium';
  const ends = Math.max(1, some.match(/[.!?]+(?=\s|["”’)]|$)/g)?.length ?? 1);
  const letters = words.reduce((n, w) => n + w.length, 0);
  const index = (4.71 * letters) / words.length + (0.5 * words.length) / ends - 21.43;
  return index < 6 ? 'easy' : index < 10.5 ? 'medium' : 'hard';
}
