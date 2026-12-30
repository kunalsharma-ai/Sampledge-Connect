import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { DomUtils, parseDocument } from 'htmlparser2';
import { learnNorm, type LearnNewsSource } from '@sampledge/contracts';
import { readBody, type FeedBody } from './news-body.js';

/** Reading RSS 2.0, RSS 1.0 and Atom (docs/learning-hub.md → News). No network here. */
export interface FeedEntry {
  id: string;
  /** The same headline in the same language is the same news, wherever it was found. */
  same: string;
  title: string;
  text: string;
  url: string;
  labels: string[];
  at: Date | null;
  author: string;
  /** The publisher itself calls it breaking news. */
  breaking: boolean;
  body: FeedBody;
}
type El = NonNullable<ReturnType<typeof DomUtils.findOne>>;

const TEXT_MOST = 280;
const squash = (s: string) =>
  s.replace(/[\u0000-\u001f\u007f\u200b\u2028\u2029\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim(); // prettier-ignore

/** Plain words out of the HTML a feed carries: the first real paragraph, without captions. */
export function plain(html: string): string {
  if (!/[<&]/.test(html)) return squash(html);
  const doc = parseDocument(html);
  for (const x of DomUtils.findAll((e) => /^(script|style|figure|figcaption|iframe|table)$/.test(e.name), doc.children)) DomUtils.removeElement(x); // prettier-ignore
  for (const p of DomUtils.findAll((e) => e.name === 'p', doc.children)) {
    const t = squash(DomUtils.textContent(p));
    // "Originally published on …" and other one-liners are not what it is about.
    if (t.length >= 60 && !/^(this (story|article|post)|originally published|read this)/i.test(t))
      return t;
  }
  return squash(DomUtils.textContent(doc));
}
/** Ends at a sentence or a word, never in the middle of one. */
export function short(text: string, most = TEXT_MOST): string {
  if (text.length <= most) return text;
  const cut = text.slice(0, most);
  const end = Math.max(...['. ', '? ', '! ', '। ', '۔ ', '。'].map((x) => cut.lastIndexOf(x)));
  if (end > most * 0.5) return cut.slice(0, end + 1).trim();
  const space = cut.lastIndexOf(' ');
  return `${cut.slice(0, space > most * 0.6 ? space : most - 1).trim()}…`;
}

/** Without what only says where a reader came from. Null for anything that isn't https. */
export function cleanUrl(raw: string, base: string): string | null {
  try {
    const u = new URL(raw.trim(), base);
    if (u.protocol === 'http:') u.protocol = 'https:';
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    u.hash = '';
    for (const k of [...u.searchParams.keys()])
      if (/^(utm_|fbclid|gclid|mc_|at_medium|at_campaign)/i.test(k)) u.searchParams.delete(k);
    return u.href.length <= 600 ? u.href : null;
  } catch {
    return null;
  }
}
const hash = (s: string) => createHash('sha256').update(s).digest('base64url').slice(0, 22);

const SUMMARY = { whole: false, pictures: 'none' } as const;
export function readFeed(
  body: Buffer,
  feed: string,
  lang: string,
  /** What the publisher's licence allows beyond a headline and some lines. */
  may: Pick<LearnNewsSource, 'whole' | 'pictures'> = SUMMARY,
): FeedEntry[] {
  // Some servers send it packed without being asked.
  const raw = body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body, { maxOutputLength: 12_000_000 }) : body; // prettier-ignore
  const xml = raw.toString('utf8');
  // The parser never opens an entity, and a feed that declares its own has no business here.
  if (/<!ENTITY/i.test(xml)) throw new Error('This feed declares entities of its own, which is not allowed'); // prettier-ignore
  const doc = parseDocument(xml, { xmlMode: true });
  const entries = DomUtils.findAll((e) => /^(item|entry)$/.test(e.name), doc.children);
  if (
    !entries.length &&
    !DomUtils.findOne((e) => /^(rss|feed|rdf:RDF)$/.test(e.name), doc.children)
  )
    // prettier-ignore
    throw new Error('This address does not answer with an RSS or Atom feed');
  const out: FeedEntry[] = [];
  for (const e of entries.slice(0, 200)) {
    const kids = e.children.filter((c): c is El => 'name' in c);
    const get = (...names: string[]) => {
      for (const n of names) {
        const t = kids.find((k) => k.name === n);
        const v = t && DomUtils.textContent(t).trim();
        if (v) return v;
      }
      return '';
    };
    const link =
      kids.find((k) => k.name === 'link' && k.attribs.href && (k.attribs.rel ?? 'alternate') === 'alternate')?.attribs.href ?? get('link'); // prettier-ignore
    const url = link ? cleanUrl(link, feed) : null;
    const title = short(plain(get('title')), 240);
    if (!url || title.length < 6) continue;
    const at = new Date(get('pubDate', 'published', 'dc:date', 'updated').replace(/ Z$/, ' GMT'));
    const text = plain(get('description', 'summary', 'content:encoded', 'content'))
      // What the European Commission puts above each of its texts.
      .replace(/^European Commission [A-Z][\w ]{2,40} [A-Z][a-z]+, \d{1,2} \w{3} \d{4} /, '');
    const who = kids
      .filter((k) => k.name === 'dc:creator' || k.name === 'author')
      .map((k) => {
        const name = k.children.find((c): c is El => 'name' in c && c.name === 'name');
        // "Johan Linåker, Adjunct Assistant Professor in Computer Science, Lund University"
        // Some put the university on a line of its own.
        const raw = DomUtils.textContent(name ?? k).replace(/\s*<br\s*\/?>\s*/gi, ', ');
        return plain(raw)
          .replace(/(\s*,)+\s*$/, '')
          .replace(/,\s*and,/g, ' and')
          .replace(/^\S+@\S+ \((.+)\)$/, '$1');
      });
    const picture = /^APOD\b/.test(title);
    const labels = kids
      .filter((k) => k.name === 'category')
      // One label, or several with a comma and no space between them.
      .flatMap((k) => (k.attribs.term ?? DomUtils.textContent(k)).split(/,(?=\S)/).map(squash))
      .filter(Boolean)
      .slice(0, 30);
    out.push({
      id: hash(url),
      same: hash(`${lang} ${learnNorm(title)}`),
      title,
      // NASA's picture of the day sends its page's menu in place of words.
      text: learnNorm(text) === learnNorm(title) || /^APOD\b/.test(text) ? '' : short(text),
      url,
      labels,
      breaking: /^breaking\b/i.test(title) || labels.some((l) => /^breaking( news)?$/i.test(l)),
      at: Number.isNaN(at.getTime()) ? null : at,
      author: short(who.filter(Boolean).slice(0, 3).join('; '), 160),
      // The picture of the day often belongs to the photographer who sent it in.
      body: readBody(get('content:encoded', 'content'), picture ? SUMMARY : may),
    });
  }
  return out;
}
