import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common'; // prettier-ignore
import { createHash } from 'node:crypto';
import {
  DEFAULT_LEARN_NEWS_POLICY,
  LEARN_FOLLOW_NONE,
  LEARN_NEWS_CATS,
  LEARN_NEWS_CAT_IDS,
  LEARN_NEWS_DAY_MS,
  LEARN_NEWS_JUST_IN_MS,
  LEARN_NEWS_PAGE,
  LEARN_NEWS_REFRESH_MS,
  LEARN_NEWS_WINDOW_MS,
  LearnFollowSchema,
  LearnNewsCountrySchema,
  LearnNewsPolicySchema,
  LearnNewsPrefsSchema,
  LearnNewsQuerySchema,
  LearnNewsSourceSchema,
  learnBlockText,
  learnLooksEnglish,
  learnLooksFrench,
  learnNewsBlocked,
  learnNewsCats,
  learnNewsHost,
  learnNewsLangs,
  learnNewsSources,
  learnNewsToday,
  learnNorm,
  learnSuggestLangs,
  type LearnBlock,
  type LearnFollow,
  type LearnLang,
  type LearnNewsArticle,
  type LearnNewsCat,
  type LearnNewsDesk,
  type LearnNewsDeskItem,
  type LearnNewsHome,
  type LearnNewsItem,
  type LearnNewsPage,
  type LearnNewsPicture,
  type LearnNewsPolicy,
  type LearnNewsPublisher,
  type LearnNewsSource,
  type LearnNewsStart,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { LearnNewsMark } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { assertFetchableUrl, safeFetch } from '../link-previews/safe-fetch.js';
import { countryOfIp } from '../panel-network/ip-country.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { LearningService } from './learning.service.js';
import type { FeedPicture } from './news-body.js';
import { countriesOf, isCountryName } from './news-country.js';
import { readFeed } from './news-feed.js';
import { NewsStore, type NewsPictureBytes, type NewsStory } from './news-store.js';

const HOUR = 3_600_000;
const TICK_MS = 60_000;
const TTL_MS = 10_000;
const AT_ONCE = 6;
/** Somebody who opens the news on a server that has just started waits at most this long. */
const FIRST_WAIT_MS = 12_000;
const FEED_TYPES = 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8'; // prettier-ignore
const FEED_MOST = 5_000_000;
const PICTURE_MOST = 2_500_000;
/** What a publisher files everything under says nothing about a story. */
const DULL = /^(english|feature|weblog|citizen media|breaking( news)?|photos?|video|general|uncategorized|news|quick reads?|advocacy|the bridge|hq|apod|image article|top stories|instagram|sdg\d+)$/i; // prettier-ignore

const pictureId = (url: string) => createHash('sha256').update(url).digest('base64url').slice(0, 24); // prettier-ignore
const wordsOf = (blocks: readonly LearnBlock[]) =>
  blocks.reduce((n, b) => n + learnBlockText(b).split(/\s+/).filter(Boolean).length, 0);
const ItemPatchSchema = z.object({ hidden: z.boolean(), featured: z.boolean() }).partial().strict();

/** What the first bytes say it is; what the publisher's server says is not believed. */
export function pictureType(b: Buffer): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'; // prettier-ignore
  if (/^ftypavi[fs]$/.test(b.toString('latin1', 4, 12))) return 'image/avif';
  return null;
}

/**
 * Daily Global News (docs/learning-hub.md → News). Every half hour each server reads the feeds into
 * its own memory. Stories, their text and their pictures are never written anywhere: what stays in
 * the database is the console's settings, whether a feed answered, and what a person prefers.
 */
@Injectable()
export class LearnNewsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('LearnNews');
  private timer?: NodeJS.Timeout;
  private saved: Settings | null = null;
  private seen: { at: number; of: Settings; rows: NewsStory[] } | null = null;
  private running: Promise<void> | null = null;
  private readonly fetching = new Map<string, Promise<NewsPictureBytes | null>>();
  readonly store = new NewsStore(LEARN_NEWS_WINDOW_MS);
  /** Reads the feeds by itself. Off in tests, which call refresh(). */
  auto: boolean;

  /** Replaced in tests: nothing on the internet is opened there. */
  fetchFeed = (url: string, allow: (host: string) => boolean): Promise<Buffer> =>
    this.fetchBytes(url, FEED_MOST, FEED_TYPES, allow);
  fetchPicture = (url: string, allow: (host: string) => boolean): Promise<Buffer> =>
    this.fetchBytes(url, PICTURE_MOST, 'image/webp,image/jpeg,image/png;q=0.9', allow);
  private async fetchBytes(url: string, maxBytes: number, accept: string, allow: (host: string) => boolean) {
    const r = await safeFetch(url, { maxBytes, timeoutMs: 20_000, accept, allow });
    if (r.status !== 200) throw new Error(`The publisher’s server answered ${r.status}`);
    if (r.body.length >= maxBytes) throw new Error('The publisher’s answer is too big');
    return r.body;
  } // prettier-ignore

  constructor(
    private readonly db: TenantDb,
    private readonly learning: LearningService,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
    @Inject(APP_CONFIG) cfg: AppConfig,
  ) {
    this.auto = cfg.NODE_ENV !== 'test';
    this.store.idsOf = (s) =>
      [...(s.picture ? [s.picture] : []), ...s.pictures.map((p) => p.picture)].map((p) => pictureId(p.url)); // prettier-ignore
  }

  onModuleInit() {
    if (!this.auto) return;
    const tick = () => void runJob('learning.news', () => this.whenDue());
    this.timer = setInterval(tick, TICK_MS);
    this.timer.unref();
    setTimeout(tick, 5_000).unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    this.store.clear();
  }
  private get c() {
    return this.db.learning;
  }

  // ─── settings ─────────────────────────────────────────────────────────────

  private async settings(): Promise<Settings> {
    if (this.saved && Date.now() - this.saved.at < TTL_MS) return this.saved;
    const d = await this.c.settings.findOne({ _id: 'news' });
    const r = LearnNewsPolicySchema.safeParse(d?.policy ?? {});
    const policy = r.success ? r.data : DEFAULT_LEARN_NEWS_POLICY;
    const sources = learnNewsSources(policy);
    const marks = d?.marks ?? [];
    return (this.saved = {
      at: Date.now(),
      policy,
      updatedAt: d?.updatedAt ?? null,
      askedAt: d?.askedAt ?? null,
      sources: new Map(sources.map((s) => [s.id, s])),
      on: new Set(sources.filter((s) => s.on).map((s) => s.id)),
      hidden: new Set(marks.filter((m) => m.hidden).map((m) => m.id)),
      featured: new Set(marks.filter((m) => m.featured).map((m) => m.id)),
    });
  }
  /** What may be seen now, newest first: whatever the console switched off disappears at once. */
  private visible(s: Settings): NewsStory[] {
    const now = Date.now();
    if (this.seen && this.seen.of === s && now - this.seen.at < TTL_MS) return this.seen.rows;
    const { policy } = s;
    const langs = new Set(policy.langs);
    const rows = this.store
      .all(now)
      .filter(
        (d) =>
          s.on.has(d.source) &&
          langs.has(d.lang) &&
          !s.hidden.has(d.id) &&
          d.cats.some((c) => !policy.hiddenCats.includes(c)) &&
          !learnNewsBlocked(`${d.title} ${d.text} ${d.topics.join(' ')}`, policy.blockedWords),
      );
    this.seen = { at: now, of: s, rows };
    return rows;
  }
  /** Somebody opened the news: it is here and not older than half an hour, or on its way. */
  private async ready() {
    if (!this.auto) return;
    const at = this.store.lastAt;
    if (at && Date.now() - +at < LEARN_NEWS_REFRESH_MS + TICK_MS) return;
    const run = this.refresh().catch(() => undefined);
    if (!at) await Promise.race([run, new Promise((ok) => setTimeout(ok, FIRST_WAIT_MS).unref())]);
  }

  // ─── people ───────────────────────────────────────────────────────────────

  async start(ctx: TenantContext, ip: string | null, accept: string): Promise<LearnNewsStart> {
    await this.ready();
    const s = await this.settings();
    const { policy } = s;
    const me = await this.learning.mine(ctx);
    const from = await countryOfIp(ip);
    const browser = accept.split(',').map((x) => x.split(';')[0]!.trim()).filter(Boolean).slice(0, 8); // prettier-ignore
    const rows = this.visible(s);
    const langs = count(rows, (d) => [d.lang]);
    const topics = count(rows, (d) => d.topics.filter((t) => !isCountryName(t)));
    return {
      on: policy.on && !(from && policy.offCountries.includes(from)),
      // The address is looked up here and forgotten; only languages leave this function.
      suggested: learnSuggestLangs(from, browser, policy),
      chosen: me.news ?? null,
      country: me.newsCountry ?? null,
      langs: policy.langs.map((id) => ({ id, n: langs.get(id) ?? 0 })),
      cats: this.cats(rows, policy).map((c) => ({ ...c, name: policy.names[c.id] ?? LEARN_NEWS_CATS[c.id] })), // prettier-ignore
      topics: [...topics].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([t]) => t), // prettier-ignore
      countries: most(count(rows, (d) => d.countries)),
      // One publisher has many feeds; people choose a publisher.
      sources: this.publishers(rows, s),
      follow: { ...LEARN_FOLLOW_NONE, ...me.follow },
      updatedAt: this.store.lastAt?.toISOString() ?? null,
    };
  }
  private publishers(rows: readonly NewsStory[], s: Settings): LearnNewsPublisher[] {
    const n = count(rows, (d) => [s.sources.get(d.source)!.name]);
    const out = new Map<string, LearnNewsPublisher>();
    for (const x of s.sources.values())
      if (s.on.has(x.id) && !out.has(x.name))
        out.set(x.name, { id: x.name, name: x.name, n: n.get(x.name) ?? 0, home: x.home, licence: x.licence, terms: x.terms }); // prettier-ignore
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  private cats(rows: readonly NewsStory[], policy: LearnNewsPolicy) {
    const n = count(rows, (d) => d.cats);
    return LEARN_NEWS_CAT_IDS.filter((id) => !policy.hiddenCats.includes(id)).map((id) => ({ id, n: n.get(id) ?? 0 })); // prettier-ignore
  }
  /** In the languages somebody reads; when they have nothing, in English, else as they are. */
  private inLangs(rows: readonly NewsStory[], langs: readonly LearnLang[]) {
    const own = rows.filter((d) => langs.includes(d.lang));
    if (own.length || !rows.length) return { rows: own };
    const en = rows.filter((d) => d.lang === 'en');
    return en.length ? { rows: en, instead: 'en' as const } : { rows: [...rows], instead: 'any' as const }; // prettier-ignore
  }

  async list(ctx: TenantContext, query: unknown, ip: string | null, accept: string): Promise<LearnNewsPage> {
    const q = parse(LearnNewsQuerySchema, query);
    const start = await this.start(ctx, ip, accept);
    const s = await this.settings();
    const empty: LearnNewsPage = { items: [], total: 0, more: false, others: 0, cats: [], all: 0, updatedAt: start.updatedAt, feeds: this.store.feeds };
    if (!start.on) return empty;
    const here = this.visible(s).filter((d) => !q.country || d.countries.includes(q.country));
    const { rows, instead } = this.inLangs(here, q.langs?.length ? q.langs : learnNewsLangs(start));
    const words = learnNorm(q.q ?? '').split(' ').filter(Boolean).slice(0, 6);
    const topic = q.topic && learnNorm(q.topic);
    const asked = (d: NewsStory) =>
      (!q.cat || (q.cat === 'breaking' ? hot(d) : d.cats.includes(q.cat))) &&
      (!q.source || s.sources.get(d.source)!.name === q.source) &&
      (!topic || d.topics.some((t) => learnNorm(t) === topic)) &&
      words.every((w) => d.find.includes(w));
    // What nobody translates is still there, in a list of its own.
    const shown = new Set(rows);
    const others = here.filter((d) => !shown.has(d) && asked(d));
    const found = q.other ? others : rows.filter(asked);
    // Pinned by the console first, then strictly newest first.
    const order = [...found.filter((d) => s.featured.has(d.id)), ...found.filter((d) => !s.featured.has(d.id))];
    const from = q.page * LEARN_NEWS_PAGE;
    return {
      items: order.slice(from, from + LEARN_NEWS_PAGE).map((d) => this.view(d, s)),
      total: order.length,
      more: order.length > from + LEARN_NEWS_PAGE,
      others: others.length,
      cats: [{ id: 'breaking', n: rows.filter(hot).length }, ...this.cats(rows, s.policy)],
      all: rows.length,
      ...(instead ? { instead } : {}),
      updatedAt: start.updatedAt,
      feeds: this.store.feeds,
    };
  } // prettier-ignore
  private view(d: NewsStory, s: Settings): LearnNewsItem {
    const from = s.sources.get(d.source);
    return {
      id: d.id,
      title: d.title,
      text: d.text,
      url: d.url,
      source: d.source,
      sourceName: from?.name ?? d.source,
      licence: from?.licence ?? '',
      terms: from?.terms ?? '',
      lang: d.lang,
      cats: d.cats,
      countries: d.countries,
      author: d.author,
      topics: d.topics,
      whole: d.blocks.length > 0,
      minutes: Math.max(1, Math.round(d.words / 220)),
      picture: d.picture && picture(d.picture, from?.name ?? ''),
      publishedAt: d.at.toISOString(),
      breaking: d.breaking,
      featured: s.featured.has(d.id),
    };
  }

  /** The news on the first page of the Knowledge Hub. */
  async home(ctx: TenantContext, ip: string | null, accept: string): Promise<LearnNewsHome> {
    const start = await this.start(ctx, ip, accept);
    const s = await this.settings();
    if (!start.on) return { top: [], breaking: [], forYou: [], start, everywhere: false };
    const every = this.visible(s);
    const own = start.country ? every.filter((d) => d.countries.includes(start.country!)) : every;
    const everywhere = !!start.country && !own.length;
    const { rows, instead } = this.inLangs(everywhere ? every : own, learnNewsLangs(start));
    const now = Date.now();
    const age = (d: NewsStory) => (now - +d.at) / HOUR;
    const used = new Set<string>();
    /** The best `n`, one publisher after the other so that a busy one doesn't fill a row. */
    const pick = (list: readonly NewsStory[], n: number, score: (d: NewsStory) => number) => {
      const left = list.filter((d) => !used.has(d.id)).map((d) => ({ d, s: score(d) }));
      const times = new Map<string, number>();
      const out: NewsStory[] = [];
      while (out.length < n && left.length) {
        const worth = (x: (typeof left)[number]) => x.s - 12 * (times.get(s.sources.get(x.d.source)!.name) ?? 0);
        let best = 0;
        for (let i = 1; i < left.length; i++) if (worth(left[i]!) > worth(left[best]!)) best = i;
        const { d } = left.splice(best, 1)[0]!;
        const name = s.sources.get(d.source)!.name;
        times.set(name, (times.get(name) ?? 0) + 1);
        used.add(d.id);
        out.push(d);
      }
      return out;
    }; // prettier-ignore
    const top = pick(rows, 6, (d) => (s.featured.has(d.id) ? 1000 : 0) + (d.picture ? 30 : 0) - age(d)); // prettier-ignore
    const { follow } = start;
    const topics = follow.topics.map((t) => learnNorm(t));
    const liking = (d: NewsStory) =>
      d.cats.filter((c) => follow.cats.includes(c)).length * 20 +
      (d.countries.some((c) => follow.countries.includes(c)) ? 25 : 0) +
      topics.filter((t) => d.find.includes(t)).length * 30;
    const mine = this.inLangs(every, learnNewsLangs(start)).rows.filter((d) => liking(d) > 0);
    const forYou = pick(mine, 8, (d) => liking(d) - age(d) / 2);
    const breaking = rows.filter(hot).slice(0, 8);
    const show = (list: readonly NewsStory[]) => list.map((d) => this.view(d, s));
    return { top: show(top), breaking: show(breaking), forYou: show(forYou), start, everywhere, ...(instead ? { instead } : {}) }; // prettier-ignore
  }

  // ─── one story ────────────────────────────────────────────────────────────

  async article(ctx: TenantContext, id: string, ip: string | null): Promise<LearnNewsArticle> {
    const start = await this.start(ctx, ip, '');
    const s = await this.settings();
    const rows = start.on ? this.visible(s) : [];
    const d = rows.find((x) => x.id === id);
    if (!d) throw notFound('Story');
    const name = s.sources.get(d.source)!.name;
    const same = rows.filter((x) => x.lang === d.lang && x.cats.includes(d.cats[0]!));
    const at = same.indexOf(d);
    const near = (x: NewsStory) =>
      x.topics.filter((t) => d.topics.includes(t)).length * 3 +
      x.countries.filter((c) => d.countries.includes(c)).length * 2 +
      x.cats.filter((c) => d.cats.includes(c)).length;
    const related = rows.filter((x) => x !== d && x.lang === d.lang && near(x) > 0).sort((a, b) => near(b) - near(a) || +b.at - +a.at).slice(0, 6); // prettier-ignore
    const show = (x?: NewsStory) => (x ? this.view(x, s) : null);
    return {
      item: this.view(d, s),
      blocks: d.blocks.length ? d.blocks : d.text ? [{ t: 'p', s: [d.text] }] : [],
      whole: d.blocks.length > 0,
      pictures: d.pictures.map((p) => ({ after: p.after, picture: picture(p.picture, name) })),
      related: related.map((x) => this.view(x, s)),
      prev: show(same[at - 1]),
      next: show(same[at + 1]),
    };
  }

  /**
   * Fetched when somebody first looks and held in memory with its story, so the publisher never sees
   * a reader. Only a picture that came with a story under a free licence has an id here.
   */
  async picture(id: string): Promise<NewsPictureBytes | null> {
    const s = await this.settings();
    const of = this.store.pictureOf(id);
    if (!s.policy.on || !of || !s.on.has(of.story.source) || s.hidden.has(of.story.id)) return null;
    const had = this.store.picture(id);
    if (had) return had;
    if (this.store.broken(id)) return null;
    // Who asks at the same moment shares one look at the publisher.
    let got = this.fetching.get(id);
    if (!got) {
      got = this.take(id, of.url, s.sources.get(of.story.source)!).finally(() => this.fetching.delete(id)); // prettier-ignore
      this.fetching.set(id, got);
    }
    return got;
  }
  private async take(id: string, url: string, source: LearnNewsSource) {
    try {
      const data = await this.fetchPicture(url, (h) => learnNewsHost(source, h));
      const type = pictureType(data);
      if (!type) throw new Error('Not a picture');
      const p = { type, data };
      this.store.keepPicture(id, p);
      return p;
    } catch {
      this.store.failPicture(id);
      return null;
    }
  }

  // ─── what a person prefers ────────────────────────────────────────────────

  async prefs(ctx: TenantContext, body: unknown) {
    const p = parse(LearnNewsPrefsSchema, body);
    return this.setMe(ctx, { news: p.langs.length ? p : null });
  }
  async country(ctx: TenantContext, body: unknown) {
    const { country } = parse(LearnNewsCountrySchema, body);
    return this.setMe(ctx, { newsCountry: country });
  }
  async follow(ctx: TenantContext, body: unknown): Promise<LearnFollow> {
    const p = parse(LearnFollowSchema, body);
    const me = await this.learning.mine(ctx);
    const follow = { ...LEARN_FOLLOW_NONE, ...me.follow, ...p };
    follow.topics = [...new Map(follow.topics.map((t) => [learnNorm(t), t])).values()];
    await this.setMe(ctx, { follow });
    return follow;
  }
  private async setMe(ctx: TenantContext, set: object) {
    const { _id } = await this.learning.mine(ctx);
    await this.c.me.updateOne({ _id }, { $set: { ...set, updatedAt: new Date() } });
    return { ok: true };
  }

  // ─── reading the feeds ────────────────────────────────────────────────────

  private async whenDue() {
    const s = await this.settings();
    if (!s.policy.on) return this.store.clear();
    const at = this.store.lastAt;
    // The console asks every server at once by writing down when it asked.
    if (at && Date.now() - +at < LEARN_NEWS_REFRESH_MS && !(s.askedAt && s.askedAt > at)) return;
    await this.refresh();
  }
  /** One round over all feeds, into the memory of this server. */
  refresh(): Promise<void> {
    return (this.running ??= this.round().finally(() => (this.running = null)));
  }
  private async round() {
    this.saved = null;
    const s = await this.settings();
    if (!s.policy.on) return;
    const now = new Date();
    const todo = [...s.sources.values()].filter((x) => s.on.has(x.id) && s.policy.langs.includes(x.lang)); // prettier-ignore
    let added = 0;
    let failed = 0;
    this.store.retryPictures();
    await each(todo, AT_ONCE, async (x) => {
      try {
        added += await this.readOne(x, s.policy, now);
        await this.told(x.id, now, null);
      } catch (e) {
        // What it sent before stays until it is a week old; the other feeds go on.
        failed++;
        await this.told(x.id, now, e instanceof Error ? e.message : String(e));
      }
    });
    this.store.lastAt = now;
    this.store.feeds = { read: todo.length - failed, failed };
    this.seen = null;
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.log.log(`${added} new stories from ${todo.length} feeds, ${failed} failed`);
  }
  /** Whether a feed answered is kept, not what it said. */
  private async told(id: string, now: Date, error: string | null) {
    await this.c.feeds.updateOne(
      { _id: id },
      error === null
        ? { $set: { lastOkAt: now, lastTryAt: now, fails: 0, error: '' } }
        : { $set: { lastTryAt: now, error: error.slice(0, 200) }, $inc: { fails: 1 }, $setOnInsert: { lastOkAt: null } }, // prettier-ignore
      { upsert: true },
    );
  }
  private async readOne(s: LearnNewsSource, policy: LearnNewsPolicy, now: Date): Promise<number> {
    const allow = (host: string) => learnNewsHost(s, host);
    const entries = readFeed(await this.fetchFeed(s.feed, allow), s.home, s.lang, s);
    let added = 0;
    for (const e of entries) {
      // Without the publisher's own time nobody can say how old it is.
      if (!e.at || !allow(new URL(e.url).hostname)) continue;
      const text = s.summary ? e.text : '';
      const { cover, blocks } = e.body;
      const pics = e.body.pictures.filter((p) => allow(new URL(p.picture.url).hostname));
      const topics = e.labels.filter((l) => l.length < 41 && !DULL.test(l)).slice(0, 10); // prettier-ignore
      const said = `${e.title} ${text}`;
      const lang = learnLooksEnglish(said) ? 'en' : s.lang === 'en' && learnLooksFrench(said) ? 'fr' : s.lang; // prettier-ignore
      added += +this.store.put(
        {
          id: e.id,
          same: e.same,
          title: e.title,
          text,
          url: e.url,
          source: s.id,
          lang,
          cats: learnNewsCats(s.category, e.title, e.labels, policy.words),
          countries: countriesOf(s, lang, e.title, e.labels),
          at: e.at,
          author: e.author,
          topics,
          breaking: e.breaking,
          blocks,
          pictures: pics,
          words: wordsOf(blocks.length ? blocks : [{ t: 'p', s: [text] }]),
          picture: cover && allow(new URL(cover.url).hostname) ? cover : null,
          find: learnNorm(`${e.title} ${text} ${topics.join(' ')}`),
        },
        +now,
      );
    }
    return added;
  }

  // ─── console ──────────────────────────────────────────────────────────────

  private assert(ctx: TenantContext) {
    return this.admins.assert(ctx, 'content.manage');
  }
  private changed() {
    this.saved = null;
    this.seen = null;
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.realtime.toEveryone('learning:changed', {});
  }
  async desk(ctx: TenantContext): Promise<LearnNewsDesk> {
    await this.assert(ctx);
    const s = await this.settings();
    const f = new Map((await this.c.feeds.find({}).toArray()).map((x) => [x._id, x]));
    const n = count(this.store.all(), (d) => [d.source]);
    return {
      policy: s.policy,
      updatedAt: s.updatedAt?.toISOString() ?? null,
      running: !!this.running,
      lastRunAt: this.store.lastAt?.toISOString() ?? null,
      sources: [...s.sources.keys()].map((id) => ({
        id,
        items: n.get(id) ?? 0,
        lastOkAt: f.get(id)?.lastOkAt?.toISOString() ?? null,
        lastTryAt: f.get(id)?.lastTryAt.toISOString() ?? null,
        fails: f.get(id)?.fails ?? 0,
        error: f.get(id)?.error ?? '',
      })),
    };
  }
  async setPolicy(ctx: TenantContext, body: unknown, ip: string | null): Promise<LearnNewsDesk> {
    await this.assert(ctx);
    const policy = parse(LearnNewsPolicySchema, body);
    const ids = learnNewsSources(policy).map((s) => s.id);
    if (new Set(ids).size !== ids.length)
      throw new AppError('VALIDATION_FAILED', 'Two news sources can’t have the same id');
    for (const s of policy.sources) {
      if (!s.checked)
        throw new AppError('VALIDATION_FAILED', `Nobody has confirmed the terms of “${s.name}” yet`); // prettier-ignore
      try {
        assertFetchableUrl(s.feed);
      } catch {
        throw new AppError('VALIDATION_FAILED', `The address of “${s.name}” can’t be read`);
      }
    }
    this.saved = null;
    const before = (await this.settings()).policy;
    const now = new Date();
    await this.c.settings.updateOne(
      { _id: 'news' },
      { $set: { policy, updatedAt: now, updatedBy: ctx.userId, askedAt: now } },
      { upsert: true },
    );
    await this.audit.record({
      ctx,
      action: 'platform.learning_news',
      metadata: { before, after: policy },
      ip,
    });
    this.changed();
    return this.desk(ctx);
  }
  /** Reads a feed once and shows what would come in; nothing is kept. */
  async tryFeed(ctx: TenantContext, body: unknown) {
    await this.assert(ctx);
    const s = parse(LearnNewsSourceSchema.pick({ feed: true, lang: true, category: true }), body);
    try {
      const allow = (h: string) => learnNewsHost({ feed: s.feed, home: s.feed, hosts: [] }, h);
      const list = readFeed(await this.fetchFeed(s.feed, allow), s.feed, s.lang);
      return {
        n: list.length,
        dated: list.filter((e) => e.at).length,
        items: list.slice(0, 5).map((e) => ({
          title: e.title,
          text: e.text,
          publishedAt: e.at?.toISOString() ?? null,
          cats: learnNewsCats(s.category, e.title, e.labels),
        })),
      };
    } catch (e) {
      throw new AppError('VALIDATION_FAILED', `This feed can’t be read: ${e instanceof Error ? e.message : 'no answer'}`); // prettier-ignore
    }
  }
  async run(ctx: TenantContext, ip: string | null) {
    await this.assert(ctx);
    await this.audit.record({ ctx, action: 'platform.learning_news', metadata: { run: true }, ip });
    // The other servers see this within a minute.
    await this.c.settings.updateOne(
      { _id: 'news' },
      { $set: { askedAt: new Date() }, $setOnInsert: { policy: {}, updatedAt: null, updatedBy: null } }, // prettier-ignore
      { upsert: true },
    );
    // It takes a minute or two; the console hears when it is done.
    void runJob('learning.news', () => this.refresh());
    return { ok: true };
  }
  async items(ctx: TenantContext, q: string, page: number): Promise<LearnNewsDeskItem[]> {
    await this.assert(ctx);
    const s = await this.settings();
    const words = learnNorm(q.slice(0, 80)).split(' ').filter(Boolean);
    return this.store
      .all()
      .filter((d) => s.sources.has(d.source) && words.every((w) => d.find.includes(w)))
      .slice(page * 50, page * 50 + 50)
      .map((d) => ({ ...this.view(d, s), hidden: s.hidden.has(d.id) }));
  }
  /** Kept is only the number of the story, until it has left: not its headline and not its address. */
  async setItem(ctx: TenantContext, id: string, body: unknown, ip: string | null) {
    await this.assert(ctx);
    const p = parse(ItemPatchSchema, body);
    if (!this.store.get(id)) throw notFound('Story');
    const d = await this.c.settings.findOne({ _id: 'news' }, { projection: { marks: 1 } });
    const now = new Date();
    const was = (d?.marks ?? []).filter(
      (m) => +now - +m.at < LEARN_NEWS_WINDOW_MS + LEARN_NEWS_DAY_MS,
    );
    const mark: LearnNewsMark = { hidden: false, featured: false, ...was.find((m) => m.id === id), ...p, id, at: now }; // prettier-ignore
    const marks = [...was.filter((m) => m.id !== id), ...(mark.hidden || mark.featured ? [mark] : [])]; // prettier-ignore
    await this.c.settings.updateOne(
      { _id: 'news' },
      { $set: { marks }, $setOnInsert: { policy: {}, updatedAt: null, updatedBy: null } },
      { upsert: true },
    );
    await this.audit.record({ ctx, action: 'platform.learning_news', metadata: { id, ...p }, ip });
    this.changed();
    return { ok: true };
  }
}

interface Settings {
  at: number;
  policy: LearnNewsPolicy;
  updatedAt: Date | null;
  askedAt: Date | null;
  sources: Map<string, LearnNewsSource>;
  /** Switched on. */
  on: Set<string>;
  hidden: Set<string>;
  featured: Set<string>;
}
/** Called breaking by its publisher today, or out in the last three hours. */
const hot = (d: NewsStory) =>
  (d.breaking && learnNewsToday({ publishedAt: d.at.toISOString() })) ||
  Date.now() - +d.at < LEARN_NEWS_JUST_IN_MS;
const count = <K extends string>(rows: readonly NewsStory[], of: (d: NewsStory) => readonly K[]) => {
  const n = new Map<K, number>();
  for (const d of rows) for (const k of of(d)) n.set(k, (n.get(k) ?? 0) + 1);
  return n;
}; // prettier-ignore
const most = (n: Map<string, number>) =>
  [...n].map(([id, k]) => ({ id, n: k })).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id));
async function each<T>(list: readonly T[], atOnce: number, work: (x: T) => Promise<void>) {
  const next = list[Symbol.iterator]();
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (const x of next) await work(x);
    }),
  );
}
const picture = (p: FeedPicture, source: string): LearnNewsPicture => ({
  id: pictureId(p.url),
  w: p.w,
  h: p.h,
  alt: p.alt,
  credit: p.credit || source,
  from: p.from,
});
