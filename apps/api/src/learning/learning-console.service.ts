import { Injectable } from '@nestjs/common';
import {
  DEFAULT_LEARN_POLICY,
  LEARN_MODULES,
  LEARN_NEXT,
  LEARN_STATES,
  LearnArticleInputSchema,
  LearnPolicySchema,
  LearnReportAnswerSchema,
  LearnReportSchema,
  LearnStateSchema,
  SOLAR_MOON_COUNTS,
  SPACE_MISSIONS,
  uuidv7,
  type LearnArticle,
  type LearnArticleRow,
  type LearnPolicy,
  type LearnPolicyView,
  type LearnReport,
  type LearnState,
  type LearnUsage,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { LearnArticleDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const TTL_MS = 10_000;
const REPORTS_A_DAY = 20;

const view = (d: LearnArticleDoc): LearnArticle => ({
  ...d.content,
  id: d._id,
  publishedAt: d.publishedAt?.toISOString() ?? null,
  updatedAt: d.updatedAt.toISOString(),
});
const row = (d: LearnArticleDoc): LearnArticleRow => ({
  ...view(d),
  state: d.state,
  version: d.version,
  history: d.history,
});

/**
 * What the console decides about the Learning Hub (docs/learning-hub.md → Console): its look, its
 * articles from draft to published, corrections people send, and totals of how it is used.
 */
@Injectable()
export class LearningConsoleService {
  private policyCache: { at: number; view: LearnPolicyView } | null = null;
  private articleCache: { at: number; list: LearnArticle[] } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
  ) {}

  private get c() {
    return this.db.learning;
  }
  private assert(ctx: TenantContext) {
    return this.admins.assert(ctx, 'content.manage');
  }
  private changed() {
    this.policyCache = null;
    this.articleCache = null;
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.realtime.toEveryone('learning:changed', {});
  }

  // ─── look ─────────────────────────────────────────────────────────────────

  async policy(): Promise<LearnPolicyView> {
    if (this.policyCache && Date.now() - this.policyCache.at < TTL_MS) return this.policyCache.view;
    const d = await this.c.policy.findOne({ _id: 'policy' });
    const r = LearnPolicySchema.safeParse(d?.policy ?? {});
    const v = {
      policy: r.success ? r.data : DEFAULT_LEARN_POLICY,
      updatedAt: d?.updatedAt.toISOString() ?? null,
    };
    this.policyCache = { at: Date.now(), view: v };
    return v;
  }
  async setPolicy(ctx: TenantContext, body: unknown, ip: string | null): Promise<LearnPolicyView> {
    await this.assert(ctx);
    const policy: LearnPolicy = parse(LearnPolicySchema, body);
    const builtIn = new Set<string>(LEARN_MODULES.map((m) => m.id));
    const own = policy.own.map((c) => c.id);
    if (own.some((id) => builtIn.has(id)) || new Set(own).size !== own.length)
      throw new AppError('VALIDATION_FAILED', 'Two categories can’t have the same id');
    if (Object.keys(policy.categories).some((id) => !builtIn.has(id)))
      throw new AppError('VALIDATION_FAILED', 'That category doesn’t exist');
    const { moons, missions } = policy.solar;
    if (
      Object.keys(moons).some((id) => !SOLAR_MOON_COUNTS[id]) ||
      Object.keys(missions).some((id) => !SPACE_MISSIONS.some((m) => m.id === id))
    )
      // prettier-ignore
      throw new AppError('VALIDATION_FAILED', 'That world or mission doesn’t exist');
    this.policyCache = null;
    const before = (await this.policy()).policy;
    await this.c.policy.updateOne(
      { _id: 'policy' },
      { $set: { policy, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    await this.audit.record({
      ctx,
      action: 'platform.learning_policy',
      metadata: { before, after: policy },
      ip,
    });
    this.changed();
    return this.policy();
  }

  // ─── articles ─────────────────────────────────────────────────────────────

  async articles(): Promise<LearnArticle[]> {
    if (this.articleCache && Date.now() - this.articleCache.at < TTL_MS)
      return this.articleCache.list;
    const rows = await this.c.articles
      .find({ state: 'published' }, { sort: { publishedAt: -1 }, limit: 300 })
      .toArray();
    const list = rows.map(view);
    this.articleCache = { at: Date.now(), list };
    return list;
  }
  /** The same answer as people get, for the console only. */
  async consolePolicy(ctx: TenantContext): Promise<LearnPolicyView> {
    await this.assert(ctx);
    return this.policy();
  }
  async allArticles(ctx: TenantContext): Promise<LearnArticleRow[]> {
    await this.assert(ctx);
    const rows = await this.c.articles.find({}, { sort: { updatedAt: -1 }, limit: 1000 }).toArray();
    return rows.map(row);
  }
  private async knownCategory(id: string) {
    const { policy } = await this.policy();
    if (!LEARN_MODULES.some((m) => m.id === id) && !policy.own.some((c) => c.id === id))
      throw new AppError('VALIDATION_FAILED', 'That category doesn’t exist');
  }
  async addArticle(ctx: TenantContext, body: unknown, ip: string | null): Promise<LearnArticleRow> {
    await this.assert(ctx);
    const content = parse(LearnArticleInputSchema, body);
    await this.knownCategory(content.category);
    const by = await this.name(ctx);
    const now = new Date();
    const doc: LearnArticleDoc = {
      _id: uuidv7(),
      content,
      state: 'draft',
      version: 1,
      history: [{ at: now.toISOString(), by, state: 'draft', note: 'Written' }],
      publishedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.c.articles.insertOne(doc);
    await this.log(ctx, ip, doc._id, content.title, null, 'draft');
    this.changed();
    return row(doc);
  }
  /** Any change to the words goes back to draft: what people read was always checked. */
  async editArticle(
    ctx: TenantContext,
    id: string,
    version: unknown,
    body: unknown,
    ip: string | null,
  ): Promise<LearnArticleRow> {
    await this.assert(ctx);
    const content = parse(LearnArticleInputSchema, body);
    await this.knownCategory(content.category);
    const at = new Date();
    const by = await this.name(ctx);
    const was = await this.c.articles.findOne({ _id: id });
    if (!was) throw notFound('Article');
    const d = await this.c.articles.findOneAndUpdate(
      { _id: id, version: Number(version) },
      {
        $set: { content, state: 'draft', updatedAt: at },
        $inc: { version: 1 },
        $push: {
          history: {
            $each: [{ at: at.toISOString(), by, state: 'draft' as LearnState, note: 'Changed' }],
            $slice: -50,
          },
        },
      },
      { returnDocument: 'after' },
    );
    if (!d)
      throw new AppError('CONFLICT', 'Somebody else changed this article. Open it again first.');
    await this.log(ctx, ip, id, content.title, was.state, 'draft');
    this.changed();
    return row(d);
  }
  async moveArticle(
    ctx: TenantContext,
    id: string,
    body: unknown,
    ip: string | null,
  ): Promise<LearnArticleRow> {
    await this.assert(ctx);
    const { state, note, version } = parse(LearnStateSchema, body);
    const was = await this.c.articles.findOne({ _id: id });
    if (!was) throw notFound('Article');
    if (!LEARN_NEXT[was.state].includes(state))
      throw new AppError(
        'VALIDATION_FAILED',
        `“${LEARN_STATES[was.state]}” can’t become “${LEARN_STATES[state]}” in one step`,
      );
    const at = new Date();
    const by = await this.name(ctx);
    const d = await this.c.articles.findOneAndUpdate(
      { _id: id, version, state: was.state },
      {
        $set: {
          state,
          updatedAt: at,
          ...(state === 'published' ? { publishedAt: at } : {}),
        },
        $inc: { version: 1 },
        $push: { history: { $each: [{ at: at.toISOString(), by, state, note }], $slice: -50 } },
      },
      { returnDocument: 'after' },
    );
    if (!d)
      throw new AppError('CONFLICT', 'Somebody else changed this article. Open it again first.');
    await this.log(ctx, ip, id, was.content.title, was.state, state);
    this.changed();
    return row(d);
  }
  /** Only what was archived first can be deleted for good. */
  async removeArticle(ctx: TenantContext, id: string, ip: string | null) {
    await this.assert(ctx);
    const d = await this.c.articles.findOneAndDelete({ _id: id, state: 'archived' });
    if (!d) throw new AppError('CONFLICT', 'Archive the article before you delete it');
    await this.log(ctx, ip, id, d.content.title, 'archived', null);
    this.changed();
    return { ok: true };
  }
  private async name(ctx: TenantContext): Promise<string> {
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    return u?.displayName ?? 'Console Admin';
  }
  private log(
    ctx: TenantContext,
    ip: string | null,
    id: string,
    title: string,
    before: LearnState | null,
    after: LearnState | null,
  ) {
    return this.audit.record({
      ctx,
      action: 'platform.learning_article',
      metadata: { id, title, before, after },
      ip,
    });
  }

  // ─── corrections ──────────────────────────────────────────────────────────

  async report(ctx: TenantContext, body: unknown) {
    const r = parse(LearnReportSchema, body);
    const since = new Date(Date.now() - 86_400_000);
    const n = await this.c.reports.countDocuments({
      userId: ctx.userId,
      createdAt: { $gte: since },
    });
    if (n >= REPORTS_A_DAY)
      throw new AppError('RATE_LIMITED', 'That is a lot for one day. Please try again tomorrow.');
    await this.c.reports.insertOne({
      _id: uuidv7(),
      ...r,
      userId: ctx.userId,
      open: true,
      note: '',
      createdAt: new Date(),
    });
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    return { ok: true };
  }
  async reports(ctx: TenantContext): Promise<LearnReport[]> {
    await this.assert(ctx);
    const rows = await this.c.reports
      .find({}, { sort: { open: -1, createdAt: -1 }, limit: 300, projection: { userId: 0 } })
      .toArray();
    return rows.map(({ _id, createdAt, about, item, text, open, note }) => ({
      id: _id, about, item, text, open, note, createdAt: createdAt.toISOString(),
    })); // prettier-ignore
  }
  async answerReport(ctx: TenantContext, id: string, body: unknown, ip: string | null) {
    await this.assert(ctx);
    const a = parse(LearnReportAnswerSchema, body);
    const d = await this.c.reports.findOneAndUpdate({ _id: id }, { $set: a });
    if (!d) throw notFound('Report');
    await this.audit.record({
      ctx,
      action: 'platform.learning_report',
      metadata: { id, about: d.about, ...a },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    return { ok: true };
  }

  // ─── totals ───────────────────────────────────────────────────────────────

  async usage(ctx: TenantContext): Promise<LearnUsage> {
    await this.assert(ctx);
    const ago = (n: number) => new Date(Date.now() - n * 86_400_000);
    const from = ago(29).toISOString().slice(0, 10);
    const [days, topics, week, month, sums, openReports, states] = await Promise.all([
      this.c.seen
        .aggregate<{ _id: string; n: number }>([
          { $match: { day: { $gte: from } } },
          { $group: { _id: '$day', n: { $sum: '$n' } } },
          { $sort: { _id: 1 } },
        ])
        .toArray(),
      this.c.seen
        .aggregate<{ _id: string; n: number }>([
          { $match: { day: { $gte: from } } },
          { $group: { _id: '$topic', n: { $sum: '$n' } } },
          { $sort: { n: -1 } },
          { $limit: 300 },
        ])
        .toArray(),
      this.c.me.countDocuments({ lastDay: { $gte: ago(7) } }),
      this.c.me.countDocuments({ lastDay: { $gte: ago(30) } }),
      this.c.me
        .aggregate<{ rounds: number; answered: number; right: number }>([
          {
            $group: {
              _id: null,
              rounds: { $sum: '$tally.rounds' },
              answered: { $sum: '$tally.answered' },
              right: { $sum: '$tally.right' },
            },
          },
        ])
        .next(),
      this.c.reports.countDocuments({ open: true }),
      this.c.articles
        .aggregate<{ _id: LearnState; n: number }>([{ $group: { _id: '$state', n: { $sum: 1 } } }])
        .toArray(),
    ]);
    const all = topics.map((t) => ({ topic: t._id, n: t.n }));
    return {
      days: days.map((d) => ({ day: d._id, opens: d.n })),
      categories: all.filter((t) => !t.topic.includes(':')),
      countries: all.filter((t) => t.topic.startsWith('country:')).slice(0, 20),
      learners: { week, month },
      rounds: sums?.rounds ?? 0,
      answered: sums?.answered ?? 0,
      right: sums?.right ?? 0,
      openReports,
      articles: Object.fromEntries(states.map((s) => [s._id, s.n])),
    };
  }
}
