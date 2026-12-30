import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common'; // prettier-ignore
import { createHash, randomUUID } from 'node:crypto';
import { Binary, type Filter } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  DEFAULT_LEARN_NEWS_POLICY,
  LEARN_FOLLOW_NONE,
  LEARN_NEWS_CATS,
  LEARN_NEWS_CAT_IDS,
  LEARN_NEWS_PAGE,
  LEARN_TREND_LEAST,
  LearnFollowSchema,
  LearnNewsMineSchema,
  LearnNewsPolicySchema,
  LearnNewsPrefsSchema,
  LearnNewsQuerySchema,
  LearnNewsSourceSchema,
  learnLooksEnglish,
  learnNewsBlocked,
  learnNewsCats,
  learnNewsLangs,
  learnNewsSources,
  learnBlockText,
  learnNorm,
  learnSuggestLangs,
  uuidv7,
  type LearnArticlePicture,
  type LearnBlock,
  type LearnFollow,
  type LearnLang,
  type LearnNewsArticle,
  type LearnNewsCat,
  type LearnNewsDesk,
  type LearnNewsDeskItem,
  type LearnNewsHome,
  type LearnNewsItem,
  type LearnNewsMine,
  type LearnNewsPage,
  type LearnNewsPolicy,
  type LearnNewsSource,
  type LearnNewsStart,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { LearnNewsDoc, LearnNewsMineDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { assertFetchableUrl, getOnce, safeFetch } from '../link-previews/safe-fetch.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { countryOfIp } from '../panel-network/ip-country.js';
import { LearningService } from './learning.service.js';
import type { FeedPicture } from './news-body.js';
import { readFeed } from './news-feed.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const TICK_MS = 5 * 60_000;
const TTL_MS = 10_000;
const LOCK = 'learn:news:lock';
const LOCK_MS = 10 * 60_000;
const AT_ONCE = 4;
const LINKS_A_ROUND = 40;
const TOP_DAYS = 7;
const FEED_TYPES = 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8'; // prettier-ignore
const POOL = 400;
const PICTURE_MOST = 1_000_000; // a page of them must stay light on a phone
const PICTURE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const MINE_MOST = 400;
/** What a publisher files everything under says nothing about an article. */
const DULL = /^(english|feature|weblog|citizen media|breaking news|photos?|video|general|uncategorized|news|quick reads?|advocacy|the bridge|hq|apod|image article)$/i; // prettier-ignore
const REGIONS = (() => {
  const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  const out = new Map<string, string>();
  for (let a = 65; a < 91; a++)
    for (let b = 65; b < 91; b++) {
      const code = String.fromCharCode(a, b);
      const n = /^(EU|EZ|UN|XA|XB|QO|ZZ)$/.test(code) ? undefined : names.of(code);
      if (n && !out.has(learnNorm(n))) out.set(learnNorm(n), code);
    }
  return out;
})();
/** The country an article is about, when its labels name exactly one. */
export const countryOf = (labels: readonly string[]): string | null => {
  const all = [...new Set(labels.map((l) => REGIONS.get(learnNorm(l))).filter((x) => x !== undefined))]; // prettier-ignore
  return all.length === 1 ? all[0]! : null;
};
const pictureId = (url: string) => createHash('sha256').update(url).digest('base64url').slice(0, 24); // prettier-ignore
const wordsOf = (blocks: readonly LearnBlock[]) =>
  blocks.reduce((n, b) => n + learnBlockText(b).split(/\s+/).filter(Boolean).length, 0);
const minutes = (words: number) => Math.max(1, Math.round(words / 220));
const ItemPatchSchema = z.object({ hidden: z.boolean(), featured: z.boolean() }).partial().strict();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Daily Global News (docs/learning-hub.md → News). A few times a day the feeds are read, sorted by
 * rules, and what is new is kept: headline, first lines, publisher, date and link.
 */
@Injectable()
export class LearnNewsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('LearnNews');
  private timer?: NodeJS.Timeout;
  private policyCache: { at: number; policy: LearnNewsPolicy; updatedAt: Date | null } | null =
    null;
  private counts: {
    at: number;
    v: Omit<LearnNewsStart, 'suggested' | 'chosen' | 'follow'>;
  } | null = null;
  private openedDay = '';
  private readonly opened = new Set<string>();

  /** Replaced in tests: nothing on the internet is opened there. */
  fetchFeed = async (url: string): Promise<Buffer> => {
    const r = await safeFetch(url, { maxBytes: 5_000_000, timeoutMs: 20_000, accept: FEED_TYPES });
    if (r.status !== 200) throw new Error(`The publisher’s server answered ${r.status}`);
    return r.body;
  };
  fetchPicture = async (url: string): Promise<{ type: string; data: Buffer }> => {
    const r = await safeFetch(url, { maxBytes: PICTURE_MOST, timeoutMs: 20_000, accept: 'image/webp,image/jpeg,image/png;q=0.9' }); // prettier-ignore
    if (r.status !== 200) throw new Error(`The publisher’s server answered ${r.status}`);
    return { type: r.contentType.split(';')[0]!.trim().toLowerCase(), data: r.body };
  };
  fetchStatus = async (url: string): Promise<number> =>
    (await getOnce(assertFetchableUrl(url), 1, 10_000, 'text/html')).status;

  constructor(
    private readonly db: TenantDb,
    private readonly learning: LearningService,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call refresh() directly
    const tick = () => void runJob('learning.news', () => this.whenDue());
    this.timer = setInterval(tick, TICK_MS);
    this.timer.unref();
    setTimeout(tick, 15_000).unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private get c() {
    return this.db.learning;
  }

  // ─── settings ─────────────────────────────────────────────────────────────

  private async settings() {
    if (this.policyCache && Date.now() - this.policyCache.at < TTL_MS) return this.policyCache;
    const d = await this.c.settings.findOne({ _id: 'news' });
    const r = LearnNewsPolicySchema.safeParse(d?.policy ?? {});
    return (this.policyCache = {
      at: Date.now(),
      policy: r.success ? r.data : DEFAULT_LEARN_NEWS_POLICY,
      updatedAt: d?.updatedAt ?? null,
    });
  }
  /** What may be seen now: whatever the console switched off disappears at once. */
  private visible(p: LearnNewsPolicy): Filter<LearnNewsDoc> {
    return {
      hidden: false,
      gone: false,
      lang: { $in: p.langs },
      source: { $in: learnNewsSources(p).filter((s) => s.on).map((s) => s.id) }, // prettier-ignore
      at: { $gte: new Date(Date.now() - p.keepDays * DAY) },
      ...(p.hiddenCats.length
        ? { cats: { $in: LEARN_NEWS_CAT_IDS.filter((c) => !p.hiddenCats.includes(c)) } }
        : {}),
    };
  }

  // ─── people ───────────────────────────────────────────────────────────────

  async start(ctx: TenantContext, ip: string | null, accept: string): Promise<LearnNewsStart> {
    const { policy } = await this.settings();
    const me = await this.learning.mine(ctx);
    const country = await countryOfIp(ip);
    const offer = await this.offer(policy);
    const browser = accept.split(',').map((x) => x.split(';')[0]!.trim()).filter(Boolean).slice(0, 8); // prettier-ignore
    return {
      ...offer,
      on: offer.on && !(country && policy.offCountries.includes(country)),
      // The address is looked up here and forgotten; only languages leave this function.
      suggested: learnSuggestLangs(country, browser, policy),
      chosen: me.news ?? null,
      follow: { ...LEARN_FOLLOW_NONE, ...me.follow },
    };
  }
  private async offer(policy: LearnNewsPolicy) {
    if (this.counts && Date.now() - this.counts.at < 60_000) return this.counts.v;
    const match = this.visible(policy);
    const group = (field: string, unwind = false) =>
      this.c.news
        .aggregate<{ _id: string | null; n: number }>([
          { $match: match },
          ...(unwind ? [{ $unwind: `$${field}` }] : []),
          { $group: { _id: `$${field}`, n: { $sum: 1 } } },
          { $sort: { n: -1, _id: 1 } },
        ])
        .toArray();
    const [langs, cats, countries, used, last, topics] = await Promise.all([
      group('lang'),
      group('cats', true),
      group('country'),
      group('source'),
      this.c.settings.findOne({ _id: 'news' }, { projection: { lastRunAt: 1 } }),
      group('topics', true),
    ]);
    const names = new Map(learnNewsSources(policy).map((s) => [s.id, s.name]));
    const n = new Map(langs.map((l) => [l._id, l.n]));
    const v = {
      on: policy.on,
      langs: policy.langs.map((id) => ({ id, n: n.get(id) ?? 0 })),
      cats: cats
        .filter((x) => !policy.hiddenCats.includes(x._id as never))
        .map((x) => {
          const id = x._id as LearnNewsCat;
          return { id, name: policy.names[id] ?? LEARN_NEWS_CATS[id], n: x.n };
        }),
      topics: topics
        .filter((x) => x.n > 1 && !!x._id && !REGIONS.has(learnNorm(x._id)))
        .slice(0, 40)
        .map((x) => x._id!),
      countries: countries.map((x) => x._id).filter((x): x is string => !!x).sort(), // prettier-ignore
      // One publisher has many feeds; people choose a publisher.
      sources: [...new Set(used.map((s) => names.get(s._id!)).filter((x): x is string => !!x))]
        .sort()
        .map((name) => ({ id: name, name })),
      updatedAt: last?.lastRunAt?.toISOString() ?? null,
    };
    this.counts = { at: Date.now(), v };
    return v;
  }

  async list(
    ctx: TenantContext,
    query: unknown,
    ip: string | null,
    accept: string,
  ): Promise<LearnNewsPage> {
    const q = parse(LearnNewsQuerySchema, query);
    const { policy } = await this.settings();
    if (!policy.on || (await this.away(policy, ip))) return { items: [], more: false };
    const langs = q.langs?.length ? q.langs : learnNewsLangs(await this.start(ctx, ip, accept));
    const ids = q.source
      ? learnNewsSources(policy).filter((s) => s.on && s.name === q.source).map((s) => s.id) // prettier-ignore
      : null;
    const from = q.from ? new Date(`${q.from}T00:00:00Z`) : null;
    const to = q.to ? new Date(Date.parse(`${q.to}T00:00:00Z`) + DAY) : null;
    const top = q.sort === 'top' ? new Date(Date.now() - TOP_DAYS * DAY) : null;
    const base: Filter<LearnNewsDoc>[] = [this.visible(policy)];
    if (q.cat) base.push({ cats: q.cat });
    if (q.country) base.push({ country: q.country });
    if (q.topic) base.push({ topics: q.topic });
    if (ids) base.push({ source: { $in: ids } });
    if (from) base.push({ at: { $gte: from } });
    if (to) base.push({ at: { $lt: to } });
    // Popular means really opened, and by enough people to say nothing about one of them.
    if (top) base.push({ at: { $gte: top }, opens: { $gte: LEARN_TREND_LEAST } });
    for (const w of learnNorm(q.q ?? '')
      .split(' ')
      .filter(Boolean)
      .slice(0, 6))
      base.push({ find: { $regex: escape(w) } });
    const read = async (some: readonly LearnLang[]) => {
      const rows = await this.c.news
        .find(
          { $and: [...base, { lang: { $in: [...some] } }] },
          {
            sort: top ? { opens: -1, at: -1, _id: 1 } : { featured: -1, at: -1, _id: 1 },
            skip: q.page * LEARN_NEWS_PAGE,
            limit: LEARN_NEWS_PAGE + 1,
          },
        )
        .toArray();
      return rows;
    };
    let rows = await read(langs);
    let instead: LearnLang | undefined;
    // Never translated: an empty language says so, and shows what there is in English.
    if (!rows.length && !q.page && !langs.includes('en') && policy.langs.includes('en')) {
      rows = await read(['en']);
      if (rows.length) instead = 'en';
    }
    return {
      items: await this.views(ctx, rows.slice(0, LEARN_NEWS_PAGE)),
      more: rows.length > LEARN_NEWS_PAGE,
      ...(instead ? { instead } : {}),
    };
  }
  private async away(policy: LearnNewsPolicy, ip: string | null): Promise<boolean> {
    if (!policy.offCountries.length) return false;
    const c = await countryOfIp(ip);
    return !!c && policy.offCountries.includes(c);
  }
  /** As one person sees them: with what they saved. */
  async views(ctx: TenantContext, rows: readonly LearnNewsDoc[]): Promise<LearnNewsItem[]> {
    const { policy } = await this.settings();
    const names = new Map(learnNewsSources(policy).map((s) => [s.id, s]));
    const saved = new Set(
      await this.c.newsMine.distinct('news', {
        owner: await this.learning.owner(ctx),
        saved: true,
        news: { $in: rows.map((r) => r._id) },
      }),
    );
    return rows.map((d) => ({ ...this.view(d, names), saved: saved.has(d._id) }));
  }
  private view(d: LearnNewsDoc, sources: Map<string, LearnNewsSource>): LearnNewsItem {
    const s = sources.get(d.source);
    return {
      id: d._id,
      title: d.title,
      text: d.text,
      url: d.url,
      source: d.source,
      sourceName: s?.name ?? d.source,
      licence: s?.licence ?? '',
      lang: d.lang,
      cats: d.cats,
      country: d.country,
      author: d.author,
      topics: d.topics,
      whole: d.whole,
      minutes: minutes(d.words),
      picture: d.picture && picture(d.picture, s?.name ?? ''),
      saved: false,
      publishedAt: d.publishedAt?.toISOString() ?? null,
      seenAt: d.seenAt.toISOString(),
      featured: d.featured,
    };
  }

  // ─── the front page ───────────────────────────────────────────────────────

  async home(ctx: TenantContext, ip: string | null, accept: string): Promise<LearnNewsHome> {
    const { policy } = await this.settings();
    const start = await this.start(ctx, ip, accept);
    const empty: LearnNewsHome = { top: [], breaking: [], trending: [], forYou: [], why: null, near: [], cats: [], start }; // prettier-ignore
    if (!start.on) return empty;
    const me = await this.learning.mine(ctx);
    const follow: LearnFollow = { ...LEARN_FOLLOW_NONE, ...me.follow };
    const visible = this.visible(policy);
    const pool = (langs: readonly LearnLang[]) =>
      this.c.news
        .find(
          { $and: [visible, { lang: { $in: [...langs] } }] },
          { sort: { at: -1, _id: 1 }, limit: POOL, projection: { find: 0 } },
        ) // prettier-ignore
        .toArray();
    let langs = learnNewsLangs(start);
    let rows = await pool(langs);
    let instead: string | undefined;
    if (!rows.length && !langs.includes('en') && policy.langs.includes('en')) {
      langs = ['en'];
      rows = await pool(langs);
      if (rows.length) instead = 'en';
    }
    const now = Date.now();
    const age = (d: LearnNewsDoc) => (now - d.at.getTime()) / HOUR;
    const publisher = new Map(learnNewsSources(policy).map((s) => [s.id, s.name]));
    const used = new Set<string>();
    /** The best `n` by score, one publisher after the other so that a busy one doesn't fill a row.
     * `again`: may repeat what stands higher up, though rather not. */
    const pick = (list: readonly LearnNewsDoc[], n: number, score: (d: LearnNewsDoc) => number, again = false) => {
      const left = list.filter((d) => again || !used.has(d._id)).map((d) => ({ d, s: score(d) - (used.has(d._id) ? 15 : 0) }));
      const times = new Map<string, number>();
      const out: LearnNewsDoc[] = [];
      while (out.length < n && left.length) {
        let best = 0;
        const worth = (x: { d: LearnNewsDoc; s: number }) =>
          x.s - 12 * (times.get(publisher.get(x.d.source) ?? '') ?? 0);
        for (let i = 1; i < left.length; i++) if (worth(left[i]!) > worth(left[best]!)) best = i;
        const { d } = left.splice(best, 1)[0]!;
        const name = publisher.get(d.source) ?? '';
        times.set(name, (times.get(name) ?? 0) + 1);
        out.push(d);
        if (!again) used.add(d._id);
      }
      return out;
    }; // prettier-ignore

    const top = pick(rows, 6, (d) => (d.featured ? 1000 : 0) + (d.picture ? 30 : 0) + (d.whole ? 8 : 0) - age(d) / 4); // prettier-ignore
    const breaking = pick(rows.filter((d) => age(d) < 24), 8, (d) => -age(d), true); // prettier-ignore
    const trending = await this.c.news
      .find(
        { $and: [visible, { lang: { $in: [...langs] }, at: { $gte: new Date(now - TOP_DAYS * DAY) }, opens: { $gte: LEARN_TREND_LEAST } }] }, // prettier-ignore
        { sort: { opens: -1, at: -1 }, limit: 8 },
      )
      .toArray();

    // What they follow says it best; else the kinds of news they open. Both stay with them.
    const follows = follow.cats.length + follow.countries.length + follow.topics.length > 0;
    const read = new Map<string, number>();
    if (!follows) {
      const mine = await this.c.newsMine
        .find({ owner: me._id }, { sort: { updatedAt: -1 }, limit: 60, projection: { cats: 1 } })
        .toArray();
      for (const m of mine) for (const c of m.cats) read.set(c, (read.get(c) ?? 0) + 1);
    }
    const topics = follow.topics.map((t) => learnNorm(t));
    const liking = (d: LearnNewsDoc) => {
      if (!follows) return d.cats.reduce((n, c) => n + Math.min(10, read.get(c) ?? 0), 0);
      const text = learnNorm(`${d.title} ${d.text} ${d.topics.join(' ')}`);
      return (
        d.cats.filter((c) => follow.cats.includes(c)).length * 20 +
        (d.country && follow.countries.includes(d.country) ? 25 : 0) +
        topics.filter((t) => text.includes(t)).length * 30
      );
    };
    const forYou = pick(rows.filter((d) => liking(d) > 0), 10, (d) => liking(d) - age(d) / 6); // prettier-ignore

    const guess = follow.countries.length ? null : await countryOfIp(ip);
    const places = guess ? [guess] : follow.countries.slice(0, 4);
    const near = places
      .map((country) => ({
        country,
        guess: !!guess,
        rows: pick(
          rows.filter((d) => d.country === country),
          8,
          (d) => -age(d),
          true,
        ),
      })) // prettier-ignore
      .filter((x) => x.rows.length);
    const cats = start.cats
      .map(({ id }) => ({
        id,
        rows: pick(
          rows.filter((d) => d.cats.includes(id)),
          6,
          (d) => (d.cats[0] === id ? 20 : 0) + (d.picture ? 10 : 0) - age(d) / 6,
          true,
        ),
      })) // prettier-ignore
      .filter((x) => x.rows.length > 1)
      .sort((a, b) => Number(follow.cats.includes(b.id)) - Number(follow.cats.includes(a.id)));

    const every = new Map<string, LearnNewsDoc>();
    for (const list of [
      top,
      breaking,
      trending,
      forYou,
      ...near.map((x) => x.rows),
      ...cats.map((x) => x.rows),
    ])
      // prettier-ignore
      for (const d of list) every.set(d._id, d);
    const seen = new Map((await this.views(ctx, [...every.values()])).map((v) => [v.id, v]));
    const show = (list: readonly LearnNewsDoc[]) => list.map((d) => seen.get(d._id)!);
    return {
      top: show(top),
      breaking: show(breaking),
      trending: show(trending),
      forYou: show(forYou),
      why: forYou.length ? (follows ? 'follow' : 'read') : null,
      near: near.map(({ rows: list, ...x }) => ({ ...x, items: show(list) })),
      cats: cats.map((x) => ({ id: x.id, items: show(x.rows) })),
      start,
      ...(instead ? { instead } : {}),
    };
  }

  // ─── one article ──────────────────────────────────────────────────────────

  /** One that may be read: also an old one that somebody kept, never a hidden one. */
  async one(id: string, ctx?: TenantContext): Promise<LearnNewsDoc> {
    const { policy } = await this.settings();
    const { at: _at, ...always } = this.visible(policy);
    const d = policy.on && (await this.c.news.findOne({ ...always, _id: id }));
    if (!d) throw notFound('Article');
    const old = d.at.getTime() < Date.now() - policy.keepDays * DAY;
    if (
      old &&
      ctx &&
      !(await this.c.newsMine.countDocuments({ owner: await this.learning.owner(ctx), news: id }))
    )
      // prettier-ignore
      throw notFound('Article');
    return d;
  }
  /** The paragraphs that are here: the whole article, or its first lines. */
  async blocks(d: LearnNewsDoc): Promise<LearnBlock[]> {
    const t = d.whole ? await this.c.newsTexts.findOne({ _id: d._id }) : null;
    return t?.blocks ?? (d.text ? [{ t: 'p', s: [d.text] }] : []);
  }
  async article(ctx: TenantContext, id: string, ip: string | null): Promise<LearnNewsArticle> {
    const { policy } = await this.settings();
    if (await this.away(policy, ip)) throw notFound('Article');
    const d = await this.one(id, ctx);
    const visible = this.visible(policy);
    const same: Filter<LearnNewsDoc> = {
      lang: d.lang,
      cats: d.cats[0] ?? 'world',
      _id: { $ne: id },
    };
    const [text, mine, pool, prev, next] = await Promise.all([
      d.whole ? this.c.newsTexts.findOne({ _id: id }) : null,
      this.c.newsMine.findOne({ owner: await this.learning.owner(ctx), news: id }),
      this.c.news.find({ $and: [visible, { lang: d.lang, _id: { $ne: id }, $or: [{ cats: { $in: d.cats } }, { topics: { $in: d.topics } }] }] }, { sort: { at: -1 }, limit: 120 }).toArray(),
      this.c.news.find({ $and: [visible, same, { at: { $gt: d.at } }] }, { sort: { at: 1, _id: 1 }, limit: 1 }).toArray(),
      this.c.news.find({ $and: [visible, same, { at: { $lt: d.at } }] }, { sort: { at: -1, _id: 1 }, limit: 1 }).toArray(),
    ]); // prettier-ignore
    const near = (x: LearnNewsDoc) =>
      x.topics.filter((t) => d.topics.includes(t)).length * 3 +
      x.cats.filter((c) => d.cats.includes(c)).length * 2 +
      (x.picture ? 1 : 0);
    const related = pool.sort((a, b) => near(b) - near(a) || b.at.getTime() - a.at.getTime()).slice(0, 6); // prettier-ignore
    const [item, ...others] = await this.views(ctx, [d, ...related, ...prev, ...next]);
    const byId = new Map(others.map((o) => [o.id, o]));
    const name = item!.sourceName;
    return {
      item: item!,
      blocks: text?.blocks ?? (d.text ? [{ t: 'p', s: [d.text] }] : []),
      whole: !!text,
      pictures: (text?.pictures ?? []).map((p) => ({ after: p.after, picture: { ...picture(p.picture, name), from: p.picture.from } })), // prettier-ignore
      related: related.map((r) => byId.get(r._id)!),
      prev: prev[0] ? byId.get(prev[0]._id)! : null,
      next: next[0] ? byId.get(next[0]._id)! : null,
      mine: mine && newsMine(mine),
    };
  }
  /** Saved, or how far somebody has read. Theirs alone. */
  async keep(ctx: TenantContext, id: string, body: unknown): Promise<LearnNewsMine> {
    const p = parse(LearnNewsMineSchema, body);
    const d = await this.one(id, ctx);
    const owner = (await this.learning.mine(ctx))._id;
    const now = new Date();
    const at = p.at === undefined ? undefined : Math.min(1, p.at);
    const doc = await this.c.newsMine.findOneAndUpdate(
      { owner, news: id },
      {
        $set: {
          title: d.title,
          cats: d.cats,
          words: d.words,
          updatedAt: now,
          ...(p.saved === undefined ? {} : { saved: p.saved }),
          ...(at === undefined ? {} : { at, openedAt: now }),
        },
        ...(at === undefined ? {} : { $max: { percent: Math.round(at * 100), done: at >= 0.95 } }),
        $setOnInsert: {
          _id: uuidv7(),
          ...(p.saved === undefined ? { saved: false } : {}),
          ...(at === undefined ? { at: 0, percent: 0, done: false, openedAt: null } : {}),
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (doc && !doc.saved && !doc.openedAt) {
      // Unsaved and never opened: nothing left to remember.
      await this.c.newsMine.deleteOne({ _id: doc._id });
    } else if (at !== undefined) await this.trim(owner);
    return newsMine(doc!);
  }
  /** History has an end; what is saved has none. */
  private async trim(owner: string) {
    const old = await this.c.newsMine
      .find(
        { owner, saved: false },
        { sort: { updatedAt: -1 }, skip: MINE_MOST, limit: 50, projection: { _id: 1 } },
      ) // prettier-ignore
      .toArray();
    if (old.length) await this.c.newsMine.deleteMany({ _id: { $in: old.map((o) => o._id) } });
  }
  async follow(ctx: TenantContext, body: unknown): Promise<LearnFollow> {
    const p = parse(LearnFollowSchema, body);
    const me = await this.learning.mine(ctx);
    const follow = { ...LEARN_FOLLOW_NONE, ...me.follow, ...p };
    follow.topics = [...new Map(follow.topics.map((t) => [learnNorm(t), t])).values()];
    await this.c.me.updateOne({ _id: me._id }, { $set: { follow, updatedAt: new Date() } });
    return follow;
  }

  // ─── pictures ─────────────────────────────────────────────────────────────

  /**
   * Fetched when somebody first looks, then kept: the publisher never sees a reader. Only a picture
   * that came with an article under a free licence has an id here, so nothing else can be fetched.
   */
  /** Who asks at the same moment shares the look into the store too, so a picture is fetched once. */
  picture(id: string): Promise<{ type: string; data: Buffer } | null> {
    let got = this.fetching.get(id);
    if (!got) {
      got = this.stored(id).finally(() => this.fetching.delete(id));
      this.fetching.set(id, got);
    }
    return got;
  }
  private async stored(id: string) {
    const d = await this.c.pictures.findOne({ _id: id });
    if (!d) return null;
    if (d.data) return { type: d.type, data: Buffer.from(d.data.buffer) };
    if (d.tries >= 3 && d.triedAt && Date.now() - d.triedAt.getTime() < DAY) return null;
    return this.take(id, d.url);
  }
  private readonly fetching = new Map<string, Promise<{ type: string; data: Buffer } | null>>();
  private async take(id: string, url: string) {
    try {
      const p = await this.fetchPicture(url);
      if (!PICTURE_TYPES.has(p.type) || !p.data.length) throw new Error('Not a picture');
      await this.c.pictures.updateOne(
        { _id: id },
        { $set: { type: p.type, data: new Binary(p.data), triedAt: new Date() } },
      );
      return p;
    } catch {
      await this.c.pictures.updateOne({ _id: id }, { $set: { triedAt: new Date() }, $inc: { tries: 1 } }); // prettier-ignore
      return null;
    }
  }

  async prefs(ctx: TenantContext, body: unknown) {
    const p = parse(LearnNewsPrefsSchema, body);
    const { _id } = await this.learning.mine(ctx);
    await this.c.me.updateOne(
      { _id },
      { $set: { news: p.langs.length ? p : null, updatedAt: new Date() } },
    );
    return { ok: true };
  }
  /** Counted once a day per person; who it was is not written down. */
  async open(ctx: TenantContext, id: string) {
    const day = new Date().toISOString().slice(0, 10);
    if (day !== this.openedDay || this.opened.size > 200_000) {
      this.openedDay = day;
      this.opened.clear();
    }
    const key = `${await this.learning.owner(ctx)} ${id}`;
    if (this.opened.has(key)) return { ok: true };
    this.opened.add(key);
    await this.c.news.updateOne({ _id: id }, { $inc: { opens: 1 } });
    return { ok: true };
  }

  // ─── reading the feeds ────────────────────────────────────────────────────

  private async whenDue() {
    const { policy } = await this.settings();
    if (!policy.on) return;
    const d = await this.c.settings.findOne({ _id: 'news' }, { projection: { lastRunAt: 1 } });
    // A minute of slack, so "every 4 hours" doesn't slip to the next look every time.
    if (d?.lastRunAt && Date.now() - d.lastRunAt.getTime() < policy.everyHours * HOUR - 60_000)
      return;
    await this.refresh();
  }
  /** One round over all feeds. False when another server is already at it. */
  async refresh(): Promise<boolean> {
    const token = randomUUID();
    if ((await this.redis.set(LOCK, token, 'PX', LOCK_MS, 'NX')) !== 'OK') return false;
    try {
      this.policyCache = null;
      const { policy } = await this.settings();
      const todo = learnNewsSources(policy).filter((s) => s.on && policy.langs.includes(s.lang));
      const now = new Date();
      await this.c.settings.updateOne(
        { _id: 'news' },
        { $set: { lastRunAt: now }, $setOnInsert: { policy: {}, updatedAt: null, updatedBy: null } }, // prettier-ignore
        { upsert: true },
      );
      let added = 0;
      const next = todo[Symbol.iterator]();
      await Promise.all(
        Array.from({ length: AT_ONCE }, async () => {
          for (const s of next) added += await this.readOne(s, policy, now);
        }),
      );
      await this.tidy(new Date(now.getTime() - policy.keepDays * DAY));
      await this.tryLinks(now);
      this.counts = null;
      this.realtime.toPlatform('platform:changed', { area: 'content' });
      if (added) this.realtime.toEveryone('learning:changed', {});
      this.log.log(`${added} new articles from ${todo.length} feeds`);
      return true;
    } finally {
      if ((await this.redis.get(LOCK).catch(() => null)) === token) await this.redis.del(LOCK);
    }
  }
  /** Old articles go, with their text and pictures, unless somebody saved or marked them. */
  private async tidy(before: Date) {
    const kept = new Set([
      ...(await this.c.newsMine.distinct('news', { saved: true })),
      ...(await this.c.notes.distinct('item', { kind: 'news' })),
      ...(await this.c.lists.distinct('items.item', { 'items.kind': 'news' })),
    ]);
    const old = await this.c.news.find({ at: { $lt: before } }, { projection: { _id: 1 } }).toArray(); // prettier-ignore
    const gone = old.map((d) => d._id).filter((id) => !kept.has(id));
    if (!gone.length) return;
    await this.c.newsTexts.deleteMany({ _id: { $in: gone } });
    await this.c.news.deleteMany({ _id: { $in: gone } });
    const inUse = [
      ...(await this.c.news.distinct('picture.url', { picture: { $ne: null } })),
      ...(await this.c.newsTexts.distinct('pictures.picture.url')),
    ].map((u) => pictureId(String(u)));
    await this.c.pictures.deleteMany({ _id: { $nin: inUse }, usedAt: { $lt: before } });
  }
  private async readOne(s: LearnNewsSource, policy: LearnNewsPolicy, now: Date): Promise<number> {
    let added = 0;
    try {
      const entries = readFeed(await this.fetchFeed(s.feed), s.home, s.lang, s);
      const oldest = now.getTime() - policy.keepDays * DAY;
      for (const e of entries) {
        // A date in the future is a mistake of the publisher; it must not stay on top.
        const publishedAt = e.at && e.at.getTime() <= now.getTime() + HOUR ? e.at : null;
        const at = publishedAt ?? now;
        if (at.getTime() < oldest) continue;
        const text = s.summary ? e.text : '';
        if (learnNewsBlocked(`${e.title} ${text} ${e.labels.join(' ')}`, policy.blockedWords))
          continue;
        const lang = learnLooksEnglish(`${e.title} ${text}`) ? 'en' : s.lang;
        const cats = learnNewsCats(s.category, e.title, e.labels, policy.words);
        const topics = e.labels.filter((l) => l.length < 41 && !DULL.test(l)).slice(0, 10);
        const whole = e.body.blocks.length > 0;
        const country = s.country ?? countryOf(e.labels);
        const doc: LearnNewsDoc = {
          _id: e.id, same: e.same, title: e.title, text, url: e.url, source: s.id, lang,
          cats, country, publishedAt, seenAt: now, at, featured: false, hidden: false,
          gone: false, triedAt: null, opens: 0, find: learnNorm(`${e.title} ${text} ${topics.join(' ')}`),
          author: e.author, topics, whole, words: whole ? wordsOf(e.body.blocks) : wordsOf([{ t: 'p', s: [text] }]),
          picture: e.body.cover,
        }; // prettier-ignore
        try {
          const { cats: _c, ...once } = doc;
          const r = await this.c.news.updateOne(
            { _id: e.id },
            // Found in a second feed of the same publisher: it belongs to that category too.
            { $setOnInsert: once, $addToSet: { cats: { $each: cats } } },
            { upsert: true },
          );
          added += r.upsertedCount;
          if (r.upsertedCount) {
            if (whole)
              await this.c.newsTexts.replaceOne(
                { _id: e.id },
                { blocks: e.body.blocks, pictures: e.body.pictures },
                { upsert: true },
              );
            const own = [e.body.cover, ...e.body.pictures.map((x) => x.picture)].filter((x) => x !== null); // prettier-ignore
            for (const { url } of own)
              await this.c.pictures.updateOne(
                { _id: pictureId(url) },
                { $setOnInsert: { url, type: '', data: null, tries: 0, triedAt: null }, $set: { usedAt: now } }, // prettier-ignore
                { upsert: true },
              );
          }
        } catch (err) {
          // The same headline under another address is already here.
          if ((err as { code?: number }).code !== 11000) throw err;
        }
      }
      await this.c.feeds.updateOne(
        { _id: s.id },
        { $set: { lastOkAt: now, lastTryAt: now, fails: 0, error: '' } },
        { upsert: true },
      );
    } catch (e) {
      await this.c.feeds.updateOne(
        { _id: s.id },
        {
          $set: {
            lastTryAt: now,
            error: (e instanceof Error ? e.message : String(e)).slice(0, 200),
          },
          $inc: { fails: 1 },
          $setOnInsert: { lastOkAt: null },
        },
        { upsert: true },
      );
    }
    return added;
  }
  /** Every article's link is tried again after a day; one that is gone is no longer shown. */
  private async tryLinks(now: Date) {
    const rows = await this.c.news
      .find(
        { gone: false, triedAt: null, seenAt: { $lt: new Date(now.getTime() - DAY) } },
        { projection: { url: 1 }, limit: LINKS_A_ROUND, sort: { at: -1 } },
      )
      .toArray();
    for (const r of rows) {
      const status = await this.fetchStatus(r.url).catch(() => 0);
      await this.c.news.updateOne(
        { _id: r._id },
        { $set: { triedAt: now, gone: status === 404 || status === 410 } },
      );
    }
  }

  // ─── console ──────────────────────────────────────────────────────────────

  private assert(ctx: TenantContext) {
    return this.admins.assert(ctx, 'content.manage');
  }
  private changed() {
    this.policyCache = null;
    this.counts = null;
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.realtime.toEveryone('learning:changed', {});
  }
  async desk(ctx: TenantContext): Promise<LearnNewsDesk> {
    await this.assert(ctx);
    const { policy, updatedAt } = await this.settings();
    const [feeds, counts, d, lock] = await Promise.all([
      this.c.feeds.find({}).toArray(),
      this.c.news.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$source', n: { $sum: 1 } } }]).toArray(), // prettier-ignore
      this.c.settings.findOne({ _id: 'news' }),
      this.redis.exists(LOCK),
    ]);
    const n = new Map(counts.map((x) => [x._id, x.n]));
    const f = new Map(feeds.map((x) => [x._id, x]));
    return {
      policy,
      updatedAt: updatedAt?.toISOString() ?? null,
      running: !!lock,
      lastRunAt: d?.lastRunAt?.toISOString() ?? null,
      sources: learnNewsSources(policy).map(({ id }) => ({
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
    for (const s of policy.sources)
      try {
        assertFetchableUrl(s.feed);
      } catch {
        throw new AppError('VALIDATION_FAILED', `The address of “${s.name}” can’t be read`);
      }
    this.policyCache = null;
    const before = (await this.settings()).policy;
    await this.c.settings.updateOne(
      { _id: 'news' },
      { $set: { policy, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    // Words blocked today also take away what is already here.
    if (policy.blockedWords.some((w) => !before.blockedWords.includes(w)))
      for await (const d of this.c.news.find(
        { hidden: false },
        { projection: { title: 1, text: 1 } },
      ))
        // prettier-ignore
        if (learnNewsBlocked(`${d.title} ${d.text}`, policy.blockedWords))
          await this.c.news.updateOne({ _id: d._id }, { $set: { hidden: true } });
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
      const list = readFeed(await this.fetchFeed(s.feed), s.feed, s.lang);
      return {
        n: list.length,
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
    // It takes a minute or two; the console hears when it is done.
    void runJob('learning.news', () => this.refresh());
    return { ok: true };
  }
  async items(ctx: TenantContext, q: string, page: number): Promise<LearnNewsDeskItem[]> {
    await this.assert(ctx);
    const { policy } = await this.settings();
    const names = new Map(learnNewsSources(policy).map((s) => [s.id, s]));
    const words = learnNorm(q.slice(0, 80)).split(' ').filter(Boolean);
    const rows = await this.c.news
      .find(words.length ? { $and: words.map((w) => ({ find: { $regex: escape(w) } })) } : {}, {
        sort: { at: -1, _id: 1 },
        skip: page * 50,
        limit: 50,
      })
      .toArray();
    return rows.map((d) => ({
      ...this.view(d, names),
      hidden: d.hidden || d.gone,
      opens: d.opens,
    }));
  }
  async setItem(ctx: TenantContext, id: string, body: unknown, ip: string | null) {
    await this.assert(ctx);
    const p = parse(ItemPatchSchema, body);
    const d = await this.c.news.findOneAndUpdate(
      { _id: id },
      { $set: { ...p, ...(p.hidden === false ? { gone: false } : {}) } },
    );
    if (!d) throw notFound('Article');
    await this.audit.record({
      ctx,
      action: 'platform.learning_news',
      metadata: { id, title: d.title, ...p },
      ip,
    });
    this.changed();
    return { ok: true };
  }
}

const picture = (p: FeedPicture, source: string): LearnArticlePicture => ({
  id: pictureId(p.url),
  w: p.w,
  h: p.h,
  alt: p.alt,
  credit: p.credit || source,
  from: p.from,
});
export const newsMine = (m: LearnNewsMineDoc): LearnNewsMine => ({
  saved: m.saved,
  at: m.at,
  percent: m.percent,
  done: m.done,
  openedAt: m.openedAt?.toISOString() ?? null,
});
