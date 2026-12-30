import { readFileSync, existsSync } from 'node:fs';
import {
  isLearnBaseGenre,
  learnLetters,
  type LearnBlock,
  type LearnPicture,
  type LibraryPicture,
} from '@sampledge/contracts';

/**
 * Pictures between the paragraphs of a book (docs/learning-hub.md → Books → Pictures). Which old
 * photograph or painting belongs to a paragraph is decided by the words in it and by nothing else:
 * no picture is ever there only to fill a page. No network and no database in this file.
 */

/** One line of assets/learning/photos.json; the picture itself is photos/<key>.webp. */
export interface NamedPhoto {
  key: string;
  /** thing: an animal or an object, which a paragraph often names only to compare something with it. */
  kind: 'place' | 'person' | 'thing';
  en: string[];
  hi?: string[];
  /** One of these words must stand in the same paragraph: "Homer" may also be a neighbour's son. */
  with?: string;
  /** None of these may: "old Plato, the Colonel's spaniel". */
  without?: string;
  in?: string[];
  not?: string[];
  /** Gods, sacred places and names that often mean something else: the team looks first. */
  wait?: string;
  w: number;
  h: number;
  alt: string;
  caption: string;
  credit: string;
  licence: LibraryPicture['licence'];
  link: string;
}
export interface NamedPhotos {
  version: number;
  photos: NamedPhoto[];
}
const LIST = new URL('../../assets/learning/photos.json', import.meta.url);
export const photoFile = (key: string) =>
  readFileSync(new URL(`../../assets/learning/photos/${key}.webp`, import.meta.url));
export const readPhotos = (): NamedPhotos | null =>
  existsSync(LIST) ? (JSON.parse(readFileSync(LIST, 'utf8')) as NamedPhotos) : null;

/** A picture of a chapter as it is kept. `hand`: somebody of the team put it in or changed it. */
export type PartArt = LibraryPicture & { hand?: boolean };

/** Letters between two pictures, so a page never has two and most have none. */
const APART = 3200;
const A_CHAPTER = 3;
/** Letters of a paragraph that is long enough to carry a picture. */
const LEAST = 160;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const WHERE = '(?:in|into|to|from|at|of|near|for|through|towards|round|about|outside|around|leave|leaving|left|visit|visited|reach|reached|saw|see|and|over|beyond|across|upon|on|by) (?:the |old |ancient |great )?'; // prettier-ignore

export interface PhotoBook {
  lang: string;
  genres: readonly string[];
}
export interface PhotoPart {
  n: number;
  blocks: readonly LearnBlock[];
  art: readonly PartArt[];
}
/** Finds the names of the whole list in one pass over a text. */
export class PhotoPlacer {
  private readonly byName = new Map<string, NamedPhoto>();
  private readonly names: Record<string, RegExp | null>;
  private readonly tests = new Map<string, RegExp>();
  private readonly bars = new Map<string, RegExp>();
  constructor(list: readonly NamedPhoto[]) {
    const of = (lang: 'en' | 'hi') => {
      const all = list.flatMap((p) => (p[lang] ?? []).map((n) => [n, p] as const));
      for (const [n, p] of all) this.byName.set(`${lang}:${n}`, p);
      // The longest first: "New York" before "York".
      const words = all.map(([n]) => n).sort((a, b) => b.length - a.length).map(escape); // prettier-ignore
      return words.length ? new RegExp(`(?<![\\p{L}\\p{M}\\p{N}-])(?:${words.join('|')})(?![\\p{L}\\p{M}-])`, 'gu') : null; // prettier-ignore
    };
    this.names = { en: of('en'), hi: of('hi') };
    const word = (w: string) => new RegExp(`(?<![\\p{L}])(?:${w})(?![\\p{L}])`, 'u');
    for (const p of list) {
      if (p.with) this.tests.set(p.key, word(p.with));
      if (p.without) this.bars.set(p.key, word(p.without));
    }
  }
  /**
   * The pictures one book should have, chapter by chapter. A picture comes once in a book, after
   * the first paragraph that is really about its subject.
   */
  place(book: PhotoBook, parts: readonly PhotoPart[], used: Set<string>): Map<number, PartArt[]> {
    const out = new Map<number, PartArt[]>();
    const re = this.names[book.lang];
    if (!re) return out;
    const genres = book.genres.filter((g) => isLearnBaseGenre(g));
    const fits = (p: NamedPhoto) =>
      (!p.in || p.in.some((g) => genres.includes(g as never))) &&
      !p.not?.some((g) => genres.includes(g as never));
    for (const part of parts) {
      const texts = part.blocks.map((b) => (b.t === 'p' ? b.s.join('') : ''));
      const said = texts.map((t) => {
        const n = new Map<NamedPhoto, number>();
        for (const m of t.matchAll(re)) {
          const p = this.byName.get(`${book.lang}:${m[0]}`)!;
          n.set(p, (n.get(p) ?? 0) + 1);
        }
        return n;
      });
      const total = new Map<NamedPhoto, number>();
      for (const s of said) for (const [p, k] of s) total.set(p, (total.get(p) ?? 0) + k);
      // Where the pictures that are there already stand, in letters.
      const ends: number[] = [];
      let all = 0;
      for (const b of part.blocks) ends.push((all += learnLetters(b)));
      const taken = part.art.filter((a) => a.state !== 'off').map((a) => ends[a.after] ?? 0);
      const mine: PartArt[] = [];
      said.forEach((names, i) => {
        const at = ends[i]!;
        if (mine.length + taken.length >= A_CHAPTER || texts[i]!.length < LEAST) return;
        // Not right under the chapter's opening, nor beside its end.
        if (at < 500 || i >= part.blocks.length - 1) return;
        if ([...taken, ...mine.map((m) => ends[m.after]!)].some((t) => Math.abs(t - at) < APART)) return; // prettier-ignore
        const best = [...names]
          .filter(
            ([p, k]) =>
              !used.has(p.key) && fits(p) && this.about(p, texts[i]!, k, total.get(p)!, book.lang),
          ) // prettier-ignore
          .sort((a, b) => b[1] - a[1])[0]?.[0];
        if (!best) return;
        used.add(best.key);
        const { key, w, h, credit, licence, link, wait } = best;
        // A Hindi book gets Hindi words below its pictures: the name itself.
        const own = book.lang === 'hi' ? best.hi?.[0] : undefined;
        const [alt, caption] = [own ?? best.alt, own ?? best.caption];
        mine.push({ id: `photo-${key}`, pic: `photo-${key}`, kind: 'photo', after: i, w, h, alt, caption, credit, licence, link, state: wait ? 'wait' : 'on', why: wait ?? `“${(best[book.lang as 'en' | 'hi'] ?? [key])[0]}” is named in this paragraph` }); // prettier-ignore
      });
      if (mine.length) out.set(part.n, mine);
    }
    return out;
  }
  private about(p: NamedPhoto, text: string, here: number, all: number, lang: string): boolean {
    // Named in passing is not what a paragraph is about.
    if (p.kind === 'thing' ? here < 2 || all < 3 : here < 2 && all < 3) return false;
    if (this.bars.get(p.key)?.test(text)) return false;
    if (lang !== 'en') return true;
    if (p.with && !this.tests.get(p.key)!.test(text)) return false;
    // "Paris smiled": a person. "He went to Paris": the city.
    return p.kind !== 'place' || new RegExp(`(?:${WHERE})(?:${p.en.map(escape).join('|')})`, 'iu').test(text); // prettier-ignore
  }
}

/** Whether a drawing is a picture and not an ornament, by its size. */
export const drawingFits = (w: number, h: number) =>
  Math.min(w, h) >= 200 && Math.max(w, h) >= 300 && w / h < 3 && h / w < 2.6;

const seen = ({ state: _s, why: _w, hand: _h, ...p }: PartArt): LearnPicture => p;
/** What a reader gets: shown, and with its size known, so that nothing jumps while they read. */
export const readersArt = (art: readonly PartArt[] | undefined): LearnPicture[] =>
  (art ?? []).filter((a) => a.state === 'on' && a.w > 0).sort((a, b) => a.after - b.after).map(seen); // prettier-ignore
