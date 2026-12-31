import { Injectable } from '@nestjs/common';
import {
  LU_LANGUAGES,
  LuPolicySchema,
  type LuHear,
  type LuLanguage,
  type LuPolicy,
} from '@sampledge/contracts';
import { newId, TenantDb } from '../../database/tenant-db.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { Book, type Live } from './book.js';

/**
 * What members see, held in memory until something is published. Every server looks at one small
 * mark, so all of them show the same (docs/language-universe.md → Data).
 */
@Injectable()
export class LanguageStore {
  private held: { rev: string; book: Book } | null = null;
  private coming: Promise<Book> | null = null;
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
  ) {}
  get c() {
    return this.db.languageUniverse;
  }

  async policy(): Promise<LuPolicy> {
    return LuPolicySchema.parse((await this.c.settings.findOne({ _id: 'policy' }))?.policy ?? {});
  }
  /** Ours, with what MADP changed or added. */
  async languages(): Promise<LuLanguage[]> {
    const own = await this.c.languages.find().toArray();
    const mine = new Map(own.map(({ _id: _, updatedAt: _u, by: _b, ...l }) => [l.code, l]));
    const all = LU_LANGUAGES.map((l) => mine.get(l.code) ?? l);
    const known = new Set(all.map((l) => l.code));
    return [...all, ...[...mine.values()].filter((l) => !known.has(l.code))].sort((a, b) => a.order - b.order); // prettier-ignore
  }

  async book(): Promise<Book> {
    const rev = (await this.c.settings.findOne({ _id: 'rev' }))?.at ?? '';
    if (this.held?.rev === rev) return this.held.book;
    this.coming ??= this.read(rev).finally(() => (this.coming = null));
    return this.coming;
  }
  private async read(rev: string): Promise<Book> {
    const [docs, languages, audio] = await Promise.all([
      this.c.entries.find({ live: { $ne: null } }, { projection: { lang: 1, kind: 1, key: 1, live: 1 } }).toArray(), // prettier-ignore
      this.languages(),
      this.c.audio.find({ ok: true }, { projection: { entry: 1, kind: 1, speaker: 1 }, sort: { createdAt: 1 } }).toArray(), // prettier-ignore
    ]);
    const voices = new Map<string, LuHear>();
    for (const a of audio)
      if (a.kind === 'native' || voices.get(a.entry)?.kind !== 'native')
        voices.set(a.entry, { id: a._id, kind: a.kind, speaker: a.speaker });
    const shown = languages.filter((l) => !l.hidden);
    const codes = new Set(shown.map((l) => l.code));
    const live = docs
      .filter((d) => codes.has(d.lang))
      .map((d): Live => ({ id: d._id, lang: d.lang, kind: d.kind, key: d.key, level: d.live!.level, data: d.live!.data })); // prettier-ignore
    const book = new Book(live, shown, voices);
    this.held = { rev, book };
    return book;
  }

  /** Members' pages ask again, and every server reads the book again. */
  async changed() {
    await this.c.settings.updateOne({ _id: 'rev' }, { $set: { at: newId() } }, { upsert: true });
    this.realtime.toEveryone('learning:changed', {});
  }
  async note(by: string, did: string, lang: string, text: string) {
    await this.c.log.insertOne({ _id: newId(), at: new Date(), by, did, lang, text: text.slice(0, 300) }); // prettier-ignore
  }
}
