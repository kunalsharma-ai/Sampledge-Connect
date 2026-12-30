import {
  learnNorm,
  type LearnBlock,
  type LearnLang,
  type LearnNewsCat,
} from '@sampledge/contracts';
import type { FeedPicture } from './news-body.js';

/** A story as it is held for a week. */
export interface NewsStory {
  id: string;
  /** Language and headline: the same news is held once. */
  same: string;
  title: string;
  text: string;
  url: string;
  source: string;
  lang: LearnLang;
  cats: LearnNewsCat[];
  countries: string[];
  at: Date;
  author: string;
  topics: string[];
  breaking: boolean;
  /** The paragraphs that may be read here; empty when only the first lines may. */
  blocks: LearnBlock[];
  pictures: { after: number; picture: FeedPicture }[];
  words: number;
  picture: FeedPicture | null;
  /** Headline, lines and labels without accents, for search. */
  find: string;
}
export interface NewsPictureBytes {
  type: string;
  data: Buffer;
}

const MOST = 3000;
const PICTURES_MOST = 48_000_000;
const TRIES = 2;
const LIKE = 0.8;

/**
 * The news, in the memory of this process and nowhere else: no database, no Redis, no file
 * (docs/learning-hub.md → News → Nothing is stored). A story leaves with its text and its pictures
 * when it is a week old, and all of them when the server stops.
 */
export class NewsStore {
  private readonly stories = new Map<string, NewsStory>();
  private readonly bytes = new Map<string, NewsPictureBytes>();
  private readonly failed = new Map<string, number>();
  /** The words of each headline, so that a week of them is not taken apart for every new one. */
  private readonly words = new WeakMap<NewsStory, Set<string>>();
  private size = 0;
  /** When the feeds were last read, and how that went. */
  lastAt: Date | null = null;
  feeds = { read: 0, failed: 0 };

  constructor(private readonly windowMs: number) {}

  /** Newest first, without what has become too old meanwhile. */
  all(now = Date.now()): NewsStory[] {
    this.prune(now);
    return [...this.stories.values()].sort((a, b) => +b.at - +a.at || a.id.localeCompare(b.id));
  }
  get(id: string, now = Date.now()): NewsStory | undefined {
    const s = this.stories.get(id);
    return s && this.fresh(s, now) ? s : undefined;
  }
  /** False when it is too old, or here already under another address. */
  put(s: NewsStory, now = Date.now()): boolean {
    if (!this.fresh(s, now)) return false;
    const was = this.stories.get(s.id);
    if (was) {
      // Found in a second feed of the same publisher: it belongs to that category too.
      this.stories.set(s.id, { ...s, cats: [...new Set([...was.cats, ...s.cats])].slice(0, 4), countries: [...new Set([...was.countries, ...s.countries])].slice(0, 3) }); // prettier-ignore
      return false;
    }
    const wordsIn = (x: NewsStory) => {
      let w = this.words.get(x);
      if (!w) this.words.set(x, (w = wordsOf(x.title)));
      return w;
    };
    for (const x of this.stories.values())
      if (x.same === s.same || (x.lang === s.lang && alike(x.title, s.title, wordsIn(x), wordsIn(s)))) return false; // prettier-ignore
    if (this.stories.size >= MOST) return false;
    this.stories.set(s.id, s);
    return true;
  }
  /** A clock that is wrong at the publisher's doesn't keep a story on top. */
  private fresh(s: NewsStory, now: number) {
    const age = now - +s.at;
    return age < this.windowMs && age > -3_600_000;
  }
  private prune(now: number) {
    let gone = false;
    for (const [id, s] of this.stories)
      if (!this.fresh(s, now)) gone = this.stories.delete(id) || gone;
    if (!gone) return;
    const used = new Set([...this.stories.values()].flatMap((s) => this.idsOf(s)));
    for (const id of [...this.bytes.keys()]) if (!used.has(id)) this.dropPicture(id);
    for (const id of this.failed.keys()) if (!used.has(id)) this.failed.delete(id);
  }

  // ─── pictures ─────────────────────────────────────────────────────────────

  /** Set by the service, which makes the ids. */
  idsOf: (s: NewsStory) => string[] = () => [];
  /** The story and address behind a picture's id: nothing else can be asked for. */
  pictureOf(id: string): { story: NewsStory; url: string } | null {
    for (const s of this.all()) {
      const n = this.idsOf(s).indexOf(id);
      if (n < 0) continue;
      const list = [...(s.picture ? [s.picture] : []), ...s.pictures.map((p) => p.picture)];
      return { story: s, url: list[n]!.url };
    }
    return null;
  }
  picture(id: string): NewsPictureBytes | undefined {
    const p = this.bytes.get(id);
    if (p) {
      this.bytes.delete(id);
      this.bytes.set(id, p); // the ones looked at last stay longest
    }
    return p;
  }
  keepPicture(id: string, p: NewsPictureBytes) {
    this.dropPicture(id);
    this.bytes.set(id, p);
    this.size += p.data.length;
    for (const old of this.bytes.keys()) {
      if (this.size <= PICTURES_MOST) break;
      this.dropPicture(old);
    }
  }
  private dropPicture(id: string) {
    this.size -= this.bytes.get(id)?.data.length ?? 0;
    this.bytes.delete(id);
  }
  broken = (id: string) => (this.failed.get(id) ?? 0) >= TRIES;
  failPicture(id: string) {
    this.failed.set(id, (this.failed.get(id) ?? 0) + 1);
  }
  /** Another round may find it again. */
  retryPictures() {
    this.failed.clear();
  }
  clear() {
    this.stories.clear();
    this.bytes.clear();
    this.failed.clear();
    this.size = 0;
    this.lastAt = null;
  }
}

const wordsOf = (s: string) => new Set(learnNorm(s).split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 1)); // prettier-ignore
/** The same headline with a word more or less. */
export function alike(a: string, b: string, x = wordsOf(a), y = wordsOf(b)): boolean {
  if (Math.min(x.size, y.size) < 6) return false;
  // "272 deaths" and "72 deaths" are two pieces of news.
  const digits = (s: string) => (s.match(/\d+/g) ?? []).join(' ');
  if (digits(a) !== digits(b)) return false;
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both) >= LIKE;
}
