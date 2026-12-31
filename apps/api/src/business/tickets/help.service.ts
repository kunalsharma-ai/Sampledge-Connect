import { Injectable } from '@nestjs/common';
import {
  HelpArticleSchema,
  type HelpArticle,
  type PublicArticle,
  type PublicHelp,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import type { HelpArticleDoc } from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { RateLimitService } from '../../redis/redis.module.js';
import { BusinessAccessService, isBusinessManager } from '../business-access.service.js';
import { CustomersService } from '../customers.service.js';
import { TicketsService, helpView } from './tickets.service.js';

/** Help articles, questions with answers and announcements (docs/support-tickets.md → Help). */
@Injectable()
export class HelpService {
  constructor(
    private readonly db: TenantDb,
    private readonly tickets: TicketsService,
    private readonly access: BusinessAccessService,
    private readonly customers: CustomersService,
    private readonly notifications: NotificationsService,
    private readonly limits: RateLimitService,
  ) {}

  /** Everybody with the section writes drafts; what customers read, a manager puts online. */
  async save(ctx: TenantContext, id: string | null, body: unknown): Promise<HelpArticle> {
    const article = parse(HelpArticleSchema, body);
    const t = this.db.for(ctx.tenantId);
    const cur = id ? await t.help_articles.findOne({ _id: id }) : null;
    if (id && !cur) throw notFound('Article');
    if ((article.live || cur?.article.live) && !isBusinessManager(ctx))
      throw forbidden('A manager puts articles online and changes the ones that are. Save it as a draft.'); // prettier-ignore
    const now = new Date();
    let doc: HelpArticleDoc;
    if (cur) {
      await t.help_articles.updateOne({ _id: cur._id }, { $set: { article, updatedAt: now } });
      doc = { ...cur, article, updatedAt: now };
    } else {
      const { maxArticles } = await this.access.supportLimits(ctx.tenantId);
      if (maxArticles !== null && (await t.help_articles.countDocuments({})) >= maxArticles)
        throw new AppError(
          'CONFLICT',
          `Your workspace can have ${maxArticles} articles. Ask SampConnect for more.`,
          { reason: 'limit', limit: 'maxArticles', max: maxArticles },
        );
      doc = await t.help_articles.insertOne({
        article,
        views: 0,
        helped: 0,
        notHelped: 0,
        createdBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
      });
      if (!article.live && !isBusinessManager(ctx)) {
        const u = await t.users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
        const name = u?.displayName ?? 'Somebody';
        await this.notifications.notifyBusiness(ctx.tenantId, {
          userIds: await this.access.managers(ctx.tenantId, 'support'),
          actorId: ctx.userId,
          client: { name, does: `wrote “${article.title}” and waits for you to put it online` },
          target: 'support:articles',
          title: `${name} wrote a help article`,
          preview: article.title,
        });
      }
    }
    await this.tickets.changed(ctx.tenantId);
    return helpView(doc, this.tickets.articleUrl(await this.tickets.deskOf(ctx.tenantId), doc));
  }

  async remove(ctx: TenantContext, id: string): Promise<{ deleted: true; title: string }> {
    const t = this.db.for(ctx.tenantId);
    const cur = await t.help_articles.findOne({ _id: id });
    if (!cur) throw notFound('Article');
    if (!isBusinessManager(ctx) && (cur.article.live || cur.createdBy !== ctx.userId))
      throw forbidden('Only a Business manager can delete this.');
    await t.help_articles.deleteMany({ _id: id });
    await this.tickets.changed(ctx.tenantId);
    return { deleted: true, title: cur.article.title };
  }

  // ─── the page for customers ─────────────────────────────────────────────

  async page(slug: string, ip: string): Promise<PublicHelp> {
    await this.limits.consume('ticket_open', ip);
    const desk = await this.tickets.page(slug);
    const s = desk.settings;
    const rows = await this.db
      .for(desk.tenantId)
      .help_articles.find({ 'article.live': true, 'article.team': false } as never, {
        sort: { views: -1, updatedAt: -1 },
      })
      .toArray();
    const today = new Date().toISOString().slice(0, 10);
    const of = (kind: string) => rows.filter((r) => r.article.kind === kind);
    return {
      business: await this.customers.face(desk.tenantId),
      title: s.title,
      intro: s.intro,
      color: s.color,
      tickets: s.tickets,
      categories: s.categories.map((c) => ({ id: c.id, name: c.name })),
      notices: of('notice')
        .filter((r) => !r.article.until || r.article.until >= today)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .slice(0, 5)
        .map((r) => ({
          id: r._id,
          title: r.article.title,
          body: r.article.body,
          at: r.updatedAt.toISOString(),
        })),
      questions: of('question').map((r) => ({
        id: r._id,
        title: r.article.title,
        body: r.article.body,
        section: r.article.section,
      })),
      articles: of('article').map((r) => ({
        id: r._id,
        title: r.article.title,
        section: r.article.section,
        start: r.article.body.replace(/[#*\n-]+/g, ' ').trim().slice(0, 140), // prettier-ignore
      })),
    };
  }

  private async shown(slug: string, id: string) {
    const desk = await this.tickets.page(slug);
    const t = this.db.for(desk.tenantId);
    const a = await t.help_articles.findOne({ _id: id });
    if (!a?.article.live || a.article.team) throw notFound('Article');
    return { desk, t, a };
  }
  async article(slug: string, id: string, ip: string): Promise<PublicArticle> {
    await this.limits.consume('ticket_open', ip);
    const { desk, t, a } = await this.shown(slug, id);
    await t.help_articles.updateOne({ _id: a._id }, { $inc: { views: 1 } });
    return {
      business: await this.customers.face(desk.tenantId),
      color: desk.settings.color,
      id: a._id,
      title: a.article.title,
      body: a.article.body,
      section: a.article.section,
      at: a.updatedAt.toISOString(),
    };
  }
  async helped(slug: string, id: string, body: unknown, ip: string): Promise<{ thanks: true }> {
    await this.limits.consume('ticket_helped', `${ip}:${id}`.slice(0, 200));
    const { t, a } = await this.shown(slug, id);
    const yes = !!(body as { yes?: unknown } | null)?.yes;
    await t.help_articles.updateOne({ _id: a._id }, { $inc: yes ? { helped: 1 } : { notHelped: 1 } }); // prettier-ignore
    return { thanks: true };
  }
}
