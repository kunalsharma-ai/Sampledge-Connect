import { Injectable, Logger } from '@nestjs/common';
import { Binary } from 'mongodb';
import {
  LEARN_LICENCES,
  LEARN_PICTURES_MOST,
  LibraryPictureEditSchema,
  LibraryPictureInputSchema,
  learnLetters,
  uuidv7,
  type LearnBlock,
  type LibraryPart,
  type LibraryPicture,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { LearnBookDoc, LearnBookPartDoc, LearnBookPicDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { PhotoPlacer, drawingFits, photoFile, readPhotos, type NamedPhotos, type PartArt } from './book-art.js'; // prettier-ignore
import type { BookPicture, BookText } from './book-text.js';
import { LearnBooksService } from './books.service.js';
import { pictureOf } from './library-file.js';

/** Pictures of our own list belong to no single book. */
const SHARED = 'photos';
const GUTENBERG_LICENCE = 'Public domain';
const FETCH_TRIES = 3;
/** A chapter never waits longer than this for its pictures; the next one has them. */
const LAY_MS = 2000;

const forTeam = ({ hand: _h, ...p }: PartArt): LibraryPicture => p;
/**
 * The pictures between the paragraphs (docs/learning-hub.md → Books → Pictures): the drawings a book
 * was printed with, old photographs and paintings of what a paragraph names, and what the
 * library's admins put in. The text itself is never touched.
 */
@Injectable()
export class LearnBookArtService {
  private readonly log = new Logger('LearnBooks');
  constructor(
    private readonly db: TenantDb,
    private readonly books: LearnBooksService,
  ) {
    books.lay = (b) => this.lay(b);
  }
  private get c() {
    return this.db.learning;
  }

  // ─── the drawings of the printed book ─────────────────────────────────────

  /** The chapters of a text that was just read, with its drawings. */
  async parts(book: Pick<LearnBookDoc, '_id' | 'source' | 'year'>, t: BookText, base: string): Promise<LearnBookPartDoc[]> {
    await this.c.bookPics.deleteMany({ book: book._id, set: 'drawing' });
    const pics: LearnBookPicDoc[] = [];
    const one = (p: BookPicture): PartArt => {
      const id = uuidv7();
      pics.push({ _id: id, book: book._id, set: 'drawing', n: pics.length, type: '', w: 0, h: 0, data: null, url: new URL(p.src, base).href, tries: 0, triedAt: null, createdAt: new Date() });
      const by = t.drawnBy ? `Drawn by ${t.drawnBy}` : 'Drawn for the printed book';
      return {
        id, pic: id, kind: 'drawing', after: p.after, w: 0, h: 0,
        alt: p.alt || (p.caption ? `Drawing: ${p.caption}` : 'Drawing from the printed book'),
        caption: p.caption,
        credit: t.year ? `${by}, ${t.year}` : by,
        licence: GUTENBERG_LICENCE,
        link: book.source.url,
        state: t.drawnBy ? 'on' : 'wait',
        why: t.drawnBy ? 'Printed with this book' : 'Printed with this book, but the file does not say who drew it. Show it only if that person has been dead for more than 80 years.',
      };
    };
    const parts = t.parts.map((p, n) => ({
      _id: `${book._id}:${n}`, book: book._id, n, title: p.title, blocks: p.blocks,
      ...(p.pics?.length ? { art: p.pics.slice(0, LEARN_PICTURES_MOST).map(one) } : {}),
    }));
    for (let i = 0; i < pics.length; i += 200) await this.c.bookPics.insertMany(pics.slice(i, i + 200));
    return parts;
  } // prettier-ignore

  /**
   * A book that came in before its drawings were kept. Its paragraphs are replaced only where every
   * letter stays in its place, so highlights, notes and bookmarks are never moved.
   */
  async redraw(book: LearnBookDoc, t: BookText, base: string): Promise<number> {
    const now = await this.c.bookParts.find({ book: book._id }, { sort: { n: 1 } }).toArray();
    const letters = (b: readonly LearnBlock[]) => b.map((x) => learnLetters(x)).reduce((a, x) => a + x, 0); // prettier-ignore
    if (now.length !== t.parts.length || now.some((p, i) => letters(p.blocks) !== letters(t.parts[i]!.blocks))) return 0; // prettier-ignore
    const fresh = await this.parts(book, t, base);
    let n = 0;
    for (const p of fresh) {
      const own = (now[p.n]!.art ?? []).filter((a) => a.kind !== 'drawing');
      const art = [...(p.art ?? []), ...own];
      n += p.art?.length ?? 0;
      await this.c.bookParts.updateOne({ _id: p._id }, { $set: { blocks: p.blocks, ...(art.length ? { art } : {}) } }); // prettier-ignore
    }
    return n;
  }

  /** Brings one drawing here and learns its size; an ornament that looked like one goes. */
  async fetchOne(): Promise<boolean> {
    const p = await this.c.bookPics.findOne({ set: 'drawing', data: null, url: { $ne: null }, tries: { $lt: FETCH_TRIES }, want: true }); // prettier-ignore
    if (!p) return false;
    await this.books.picture(p._id);
    await this.measured(p._id);
    return true;
  }
  /** Only drawings that readers will see are fetched; the others when somebody looks at them. */
  async want(book: string) {
    const parts = await this.c.bookParts.find({ book, 'art.0': { $exists: true } }, { projection: { art: 1 } }).toArray(); // prettier-ignore
    const ids = parts.flatMap((p) =>
      p.art!.filter((a) => a.state === 'on' && !a.w).map((a) => a.pic),
    );
    if (ids.length)
      await this.c.bookPics.updateMany({ _id: { $in: ids } }, { $set: { want: true } });
  }
  private async measured(pic: string) {
    const d = await this.c.bookPics.findOne({ _id: pic }, { projection: { w: 1, h: 1, book: 1, data: { $type: '$data' } } }); // prettier-ignore
    if (!d?.w) return;
    const at = { book: d.book, 'art.pic': pic };
    if (drawingFits(d.w, d.h))
      await this.c.bookParts.updateOne(at, { $set: { 'art.$.w': d.w, 'art.$.h': d.h } }); // prettier-ignore
    else {
      await this.c.bookParts.updateOne(at, { $pull: { art: { pic, hand: { $ne: true } } } });
      await this.c.bookPics.updateOne({ _id: pic }, { $set: { want: false } });
    }
  }

  // ─── photographs and paintings of what is named ───────────────────────────

  /** Replaced in tests. */
  readList: () => NamedPhotos | null = readPhotos;
  readPhoto = photoFile;
  private list: NamedPhotos | null | undefined;
  private placer: PhotoPlacer | null = null;
  private seeded = 0;
  forget() {
    this.list = undefined;
    this.placer = null;
    this.seeded = 0;
  }
  private async photos(): Promise<NamedPhotos | null> {
    this.list ??= this.readList();
    if (!this.list) return null;
    this.placer ??= new PhotoPlacer(this.list.photos);
    if (this.seeded !== this.list.version) {
      const have = new Set(
        await this.c.bookPics.distinct('_id', { book: SHARED, n: this.list.version }),
      );
      for (const p of this.list.photos) {
        const _id = `photo-${p.key}`;
        if (have.has(_id)) continue;
        const data = this.readPhoto(p.key);
        await this.c.bookPics.replaceOne({ _id }, { book: SHARED, set: 'photo', n: this.list.version, type: 'image/webp', w: p.w, h: p.h, data: new Binary(data), url: null, tries: 0, triedAt: null, createdAt: new Date() }, { upsert: true }); // prettier-ignore
      }
      this.seeded = this.list.version;
    }
    return this.list;
  }
  /** Looks through one book for what the list has pictures of. False: every book is up to date. */
  async illustrate(): Promise<boolean> {
    const list = await this.photos();
    if (!list) return false;
    const b = await this.c.books.findOne(
      { 'parts.0': { $exists: true }, art: { $ne: list.version }, 'pages.0': { $exists: false }, state: { $nin: ['removed', 'failed'] } }, // prettier-ignore
      { sort: { featured: -1, readers: -1, rank: 1 } },
    );
    if (!b) return false;
    await this.illustrateOne(b, list);
    return true;
  }
  /** `illustrate` for one book, now: somebody is opening it, or its text has just come. */
  async lay(b: Pick<LearnBookDoc, '_id' | 'art' | 'pages'>): Promise<void> {
    if (b.pages?.length || (this.list && b.art === this.list.version)) return;
    let job = this.laying.get(b._id);
    if (!job) {
      job = this.layOne(b._id)
        .catch((e: unknown) =>
          this.log.warn(`No pictures for ${b._id}: ${e instanceof Error ? e.message : String(e)}`),
        ) // prettier-ignore
        .finally(() => this.laying.delete(b._id));
      this.laying.set(b._id, job);
    }
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([job, new Promise<void>((ok) => (timer = setTimeout(ok, LAY_MS)))]);
    clearTimeout(timer);
  }
  private readonly laying = new Map<string, Promise<void>>();
  private async layOne(id: string) {
    const list = await this.photos();
    if (!list) return;
    const b = await this.c.books.findOne({ _id: id, 'parts.0': { $exists: true }, art: { $ne: list.version } }); // prettier-ignore
    if (b) await this.illustrateOne(b, list);
  }
  private async illustrateOne(b: LearnBookDoc, list: NamedPhotos) {
    const parts = await this.c.bookParts.find({ book: b._id }, { sort: { n: 1 } }).toArray();
    // What the list chose before is chosen again; what the team touched stays as they left it.
    const kept = parts.map((p) => ({ n: p.n, blocks: p.blocks, art: (p.art ?? []).filter((a) => a.kind !== 'photo' || a.hand) })); // prettier-ignore
    const used = new Set(kept.flatMap((p) => p.art.filter((a) => a.kind === 'photo').map((a) => a.pic.slice(6)))); // prettier-ignore
    const found = this.placer!.place(b, kept, used);
    for (const p of kept) {
      const art = [...p.art, ...(found.get(p.n) ?? [])];
      if (art.length || parts[p.n]?.art?.length)
        await this.c.bookParts.updateOne({ book: b._id, n: p.n }, art.length ? { $set: { art } } : { $unset: { art: '' } }); // prettier-ignore
    }
    await this.c.books.updateOne({ _id: b._id }, { $set: { art: list.version } });
  }

  // ─── the team ─────────────────────────────────────────────────────────────

  async part(book: string, n: unknown): Promise<LibraryPart> {
    const p = await this.one(book, n);
    const b = await this.c.books.findOne({ _id: book }, { projection: { cards: 1 } });
    const art = [...(p.art ?? [])].sort((x, y) => x.after - y.after).map(forTeam);
    return { n: p.n, title: p.title, blocks: p.blocks, aid: p.aid ?? null, art, cards: b?.cards !== false }; // prettier-ignore
  }
  private async one(book: string, n: unknown): Promise<LearnBookPartDoc> {
    const p = await this.c.bookParts.findOne({ book, n: Math.trunc(Number(n)) || 0 });
    if (!p) throw notFound('Chapter');
    return p;
  }
  private place(p: LearnBookPartDoc, after: number) {
    if (after >= p.blocks.length)
      throw new AppError('VALIDATION_FAILED', `This chapter has ${p.blocks.length} paragraphs`);
  }
  /** The picture itself comes first; `add` says where it stands and what it shows. */
  async keep(book: string, bytes: Buffer): Promise<{ pic: string; w: number; h: number }> {
    const wrong = (m: string) => new AppError('VALIDATION_FAILED', m);
    const size = pictureOf(bytes);
    if (!size?.w || !size.h) throw wrong('Use a JPG, PNG or WebP picture');
    if (Math.min(size.w, size.h) < 200) throw wrong('This picture is too small: use one of at least 200 dots a side'); // prettier-ignore
    if (Math.max(size.w, size.h) > 12_000) throw wrong('This picture is too large: at most 12,000 dots a side'); // prettier-ignore
    const pic = uuidv7();
    await this.c.bookPics.insertOne({ _id: pic, book, set: 'art', n: 0, ...size, data: new Binary(bytes), url: null, tries: 0, triedAt: null, createdAt: new Date() }); // prettier-ignore
    return { pic, w: size.w, h: size.h };
  }
  /** Puts a picture in, or a better one in place of another (`instead`). */
  async add(book: string, n: unknown, about: unknown): Promise<LibraryPicture> {
    const { pic, instead, ...input } = parse(LibraryPictureInputSchema, about);
    const p = await this.one(book, n);
    this.place(p, input.after);
    const old = p.art?.find((a) => a.id === instead);
    if (instead && !old) throw notFound('Picture');
    const d = await this.c.bookPics.findOne({ _id: pic, book, set: 'art' }, { projection: { w: 1, h: 1 } }); // prettier-ignore
    if (!d || p.art?.some((a) => a.pic === pic)) throw notFound('Picture');
    // A drawing or photograph that is replaced is only hidden, so it can come back.
    const kept = (p.art ?? []).flatMap((a): PartArt[] => a !== old ? [a] : a.kind === 'drawing' || a.kind === 'photo' ? [{ ...a, state: 'off', hand: true }] : []); // prettier-ignore
    if (kept.filter((a) => a.state !== 'off').length >= LEARN_PICTURES_MOST)
      throw new AppError('CONFLICT', `A chapter can have up to ${LEARN_PICTURES_MOST} pictures`);
    const art: PartArt = { ...input, id: pic, pic, w: d.w, h: d.h, licence: LEARN_LICENCES[input.licence].name, state: 'on', why: 'Put in by the team', hand: true }; // prettier-ignore
    await this.c.bookParts.updateOne({ _id: p._id }, { $set: { art: [...kept, art] } });
    if (old && !kept.some((a) => a.id === old.id)) await this.drop(book, old);
    return forTeam(art);
  }
  async edit(book: string, n: unknown, id: string, body: unknown): Promise<LibraryPicture> {
    const set = parse(LibraryPictureEditSchema, body);
    const p = await this.one(book, n);
    const was = p.art?.find((a) => a.id === id);
    if (!was) throw notFound('Picture');
    if (set.after !== undefined) this.place(p, set.after);
    const next: PartArt = { ...was, ...set, hand: true };
    await this.c.bookParts.updateOne({ _id: p._id, 'art.id': id }, { $set: { 'art.$': next } });
    if (next.state === 'on' && !next.w) {
      // A drawing nobody has looked at yet: its size is needed before readers get it.
      await this.books.picture(next.pic);
      await this.measured(next.pic);
      const now = (await this.one(book, n)).art?.find((a) => a.id === id);
      if (now) return forTeam(now);
    }
    return forTeam(next);
  }
  /** Takes away what the team put in; what the book or the list brought is hidden instead. */
  async remove(book: string, n: unknown, id: string): Promise<void> {
    const p = await this.one(book, n);
    const was = p.art?.find((a) => a.id === id);
    if (!was) throw notFound('Picture');
    if (was.kind === 'drawing' || was.kind === 'photo') {
      await this.edit(book, n, id, { state: 'off' });
      return;
    }
    await this.c.bookParts.updateOne({ _id: p._id }, { $pull: { art: { id } } });
    await this.drop(book, was);
  }
  private async drop(book: string, a: PartArt) {
    // The pictures of the list serve many books.
    if (a.kind !== 'photo') await this.c.bookPics.deleteOne({ _id: a.pic, book, set: 'art' });
  }
}
