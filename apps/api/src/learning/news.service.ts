import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common'; // prettier-ignore
import { randomUUID } from 'node:crypto';
import type { Filter } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  DEFAULT_LEARN_NEWS_POLICY,
  LEARN_NEWS_CAT_IDS,
  LEARN_NEWS_PAGE,
  LEARN_TREND_LEAST,
  LearnNewsPolicySchema,
  LearnNewsPrefsSchema,
  LearnNewsQuerySchema,
  LearnNewsSourceSchema,
  learnLooksEnglish,
  learnNewsBlocked,
  learnNewsCats,
  learnNewsLangs,
  learnNewsSources,
  learnNorm,
  learnSuggestLangs,
  type LearnLang,
  type LearnNewsDesk,
  type LearnNewsDeskItem,
  type LearnNewsItem,
  type LearnNewsPage,
  type LearnNewsPolicy,
  type LearnNewsSource,
  type LearnNewsStart,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { LearnNewsDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { assertFetchableUrl, getOnce, safeFetch } from '../link-previews/safe-fetch.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { countryOfIp } from '../panel-network/ip-country.js';
import { LearningService } from './learning.service.js';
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
  private counts: { at: number; v: Omit<LearnNewsStart, 'suggested' | 'chosen'> } | null = null;
  private openedDay = '';
  private readonly opened = new Set<string>();

  /** Replaced in tests: nothing on the internet is opened there. */
  fetchFeed = async (url: string): Promise<Buffer> => {
    const r = await safeFetch(url, { maxBytes: 5_000_000, timeoutMs: 20_000, accept: FEED_TYPES });
    if (r.status !== 200) throw new Error(`The publisher’s server answered ${r.status}`);
    return r.body;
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
    const browser = accept.split(',').map((x) => x.split(';')[0]!.trim()).filter(Boolean).slice(0, 8); // prettier-ignore
    return {
      ...(await this.offer(policy)),
      // The address is looked up here and forgotten; only languages leave this function.
      suggested: learnSuggestLangs(await countryOfIp(ip), browser, policy),
      chosen: me.news ?? null,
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
    const [langs, cats, countries, used, last] = await Promise.all([
      group('lang'),
      group('cats', true),
      group('country'),
      group('source'),
      this.c.settings.findOne({ _id: 'news' }, { projection: { lastRunAt: 1 } }),
    ]);
    const names = new Map(learnNewsSources(policy).map((s) => [s.id, s.name]));
    const n = new Map(langs.map((l) => [l._id, l.n]));
    const v = {
      on: policy.on,
      langs: policy.langs.map((id) => ({ id, n: n.get(id) ?? 0 })),
      cats: cats
        .filter((x) => !policy.hiddenCats.includes(x._id as never))
        .map((x) => ({ id: x._id as (typeof LEARN_NEWS_CAT_IDS)[number], n: x.n })),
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
    if (!policy.on) return { items: [], more: false };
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
    const names = new Map(learnNewsSources(policy).map((s) => [s.id, s]));
    let rows = await read(langs);
    let instead: LearnLang | undefined;
    // Never translated: an empty language says so, and shows what there is in English.
    if (!rows.length && !q.page && !langs.includes('en') && policy.langs.includes('en')) {
      rows = await read(['en']);
      if (rows.length) instead = 'en';
    }
    return {
      items: rows.slice(0, LEARN_NEWS_PAGE).map((d) => this.view(d, names)),
      more: rows.length > LEARN_NEWS_PAGE,
      ...(instead ? { instead } : {}),
    };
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
      publishedAt: d.publishedAt?.toISOString() ?? null,
      seenAt: d.seenAt.toISOString(),
      featured: d.featured,
    };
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
      await this.c.news.deleteMany({
        at: { $lt: new Date(now.getTime() - policy.keepDays * DAY) },
      });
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
  private async readOne(s: LearnNewsSource, policy: LearnNewsPolicy, now: Date): Promise<number> {
    let added = 0;
    try {
      const entries = readFeed(await this.fetchFeed(s.feed), s.home, s.lang);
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
        const cats = learnNewsCats(s.category, e.title, e.labels);
        const doc: LearnNewsDoc = {
          _id: e.id, same: e.same, title: e.title, text, url: e.url, source: s.id, lang,
          cats, country: s.country, publishedAt, seenAt: now, at, featured: false, hidden: false,
          gone: false, triedAt: null, opens: 0, find: learnNorm(`${e.title} ${text}`),
        }; // prettier-ignore
        try {
          const { cats: _c, country: _n, ...once } = doc;
          const r = await this.c.news.updateOne(
            { _id: e.id },
            // Found in a second feed of the same publisher: it belongs to that category too.
            { $setOnInsert: { ...once, country: s.country }, $addToSet: { cats: { $each: cats } } },
            { upsert: true },
          );
          added += r.upsertedCount;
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
