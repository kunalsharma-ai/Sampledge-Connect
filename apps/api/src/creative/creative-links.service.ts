import { randomBytes } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { MongoServerError, type Db } from 'mongodb';
import {
  brandStrip,
  cardFor,
  cardLinkPath,
  CARD_CODE,
  CARD_EMAILS_PER_DAY,
  CARD_LINKS_MAX,
  CardEmailsSchema,
  CreateCardLinkSchema,
  creativeText,
  htmlCardEmail,
  SCHEDULE_MAX_LEAD_MS,
  type CardLink,
  type CreativeMessage,
  type OpenCard,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { MONGO_DB } from '../database/database.module.js';
import type { CreativeLinkDoc, UserDoc } from '../database/documents.js';
import { newId, TenantDb } from '../database/tenant-db.js';
import { GreetingsService } from '../greetings/greetings.controller.js';
import { runJob } from '../health/jobs.js';
import { esc, oneLine } from '../mail/layout.js';
import { MailerService, type OutgoingMail } from '../mail/mailer.service.js';
import { MailError } from '../mail/smtp.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { SafetyService } from '../safety/safety.service.js';
import { CreativeService } from './creative.service.js';

const SWEEP_MS = 15_000;
/** A claim this old belonged to a server that stopped in the middle. */
const STALE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;
const DAY = 24 * 3600_000;

/** Cards for people outside a chat: links and emails (docs/creative-studio.md → Sending). */
@Injectable()
export class CreativeLinksService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('CreativeLinks');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly raw: Db,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly creative: CreativeService,
    private readonly greetings: GreetingsService,
    private readonly safety: SafetyService,
    private readonly mailer: MailerService,
    private readonly realtime: RealtimePublisher,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sendDue() directly
    this.timer = setInterval(() => void runJob('creative.sendDue', () => this.sendDue()), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private site = () => (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  private media = (path: string) =>
    `${(this.cfg.PUBLIC_API_URL ?? `${this.site()}/api`).replace(/\/+$/, '')}${path}`;
  private changed(tenantId: string, userId: string) {
    this.realtime.toUser(tenantId, userId, 'creative:changed', {});
  }

  /** The same checks as in a chat: plan, organization rules, clean HTML, real pictures, safety. */
  private async ready(
    ctx: TenantContext,
    asked: CreativeMessage,
    extra: string[],
    id: string,
  ): Promise<CreativeMessage> {
    const c = await this.creative.prepareSend(ctx, asked);
    if (c.kind === 'card' || c.kind === 'html')
      await this.greetings.assertAllowed(ctx.tenantId, c.card.occasion);
    await this.safety.check(ctx, {
      surface: 'post',
      texts: [creativeText(c, ''), ...extra],
      submissionId: id,
    });
    return c;
  }

  private async room(ctx: TenantContext, more: number) {
    const links = this.db.for(ctx.tenantId).creative_links;
    const over = (await links.countDocuments({ userId: ctx.userId })) + more - CARD_LINKS_MAX;
    if (over <= 0) return;
    const old = await links
      .find(
        { userId: ctx.userId, 'email.status': { $nin: ['scheduled', 'sending'] } },
        { projection: { _id: 1 }, sort: { createdAt: 1 }, limit: over },
      )
      .toArray();
    await links.deleteMany({ _id: { $in: old.map((d) => d._id) } });
  }

  private fresh(ctx: TenantContext, creative: CreativeMessage, picture: string | undefined) {
    const at = new Date();
    return {
      userId: ctx.userId,
      code: randomBytes(12).toString('base64url'),
      creative,
      picture: picture ?? null,
      closedAt: null,
      expiresAt: null,
      views: 0,
      email: null,
      createdAt: at,
      updatedAt: at,
    } satisfies Omit<CreativeLinkDoc, '_id' | 'tenantId'>;
  }

  async create(ctx: TenantContext, body: unknown): Promise<CardLink> {
    const req = parse(CreateCardLinkSchema, body);
    const creative = await this.ready(ctx, req.creative, [], newId());
    await this.creative.assertPicture(req.picture);
    await this.room(ctx, 1);
    const doc = await this.db.for(ctx.tenantId).creative_links.insertOne({
      ...this.fresh(ctx, creative, req.picture),
      expiresAt: req.days ? new Date(Date.now() + req.days * DAY) : null,
    });
    this.changed(ctx.tenantId, ctx.userId);
    return this.view(doc);
  }

  async email(ctx: TenantContext, body: unknown): Promise<{ sent: CardLink[] }> {
    const req = parse(CardEmailsSchema, body);
    const links = this.db.for(ctx.tenantId).creative_links;
    const key = (i: number) => `${ctx.userId}:${req.batchId}:${i}`;
    const keys = req.people.map((_, i) => key(i));
    const again = await links.find({ batchKey: { $in: keys } }).toArray();
    if (!(await this.mailer.enabled(ctx.tenantId)))
      throw new AppError(
        'VALIDATION_FAILED',
        'Email isn’t set up for this account yet. Share a link instead.',
        { reason: 'email-off' },
      );
    const sendAt = req.sendAt ? new Date(req.sendAt) : new Date();
    if (sendAt.getTime() > Date.now() + SCHEDULE_MAX_LEAD_MS)
      throw new AppError('VALIDATION_FAILED', 'You can schedule up to a year ahead');
    const today = await links.countDocuments({
      userId: ctx.userId,
      'email.to': { $exists: true },
      createdAt: { $gt: new Date(Date.now() - DAY) },
    });
    if (today - again.length + req.people.length > CARD_EMAILS_PER_DAY)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can email up to ${CARD_EMAILS_PER_DAY} cards a day. Try again tomorrow, or share a link.`,
      );
    const creative = await this.ready(ctx, req.creative, [req.subject, req.note], req.batchId);
    await this.creative.assertPicture(req.picture);
    await this.room(ctx, req.people.length);
    const done = new Set(again.map((d) => d.batchKey));
    for (const [i, p] of req.people.entries()) {
      if (done.has(key(i))) continue;
      try {
        await links.insertOne({
          ...this.fresh(ctx, req.personal ? cardFor(creative, p.name) : creative, req.picture),
          batchKey: key(i),
          email: {
            name: p.name,
            to: p.email,
            subject: req.subject,
            note: req.note,
            status: 'scheduled',
            sendAt,
            attempts: 0,
            error: null,
          },
        });
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      }
    }
    this.changed(ctx.tenantId, ctx.userId);
    // Straight away when it is due, so the app can show how it went.
    if (sendAt.getTime() <= Date.now()) await this.sendDue(new Date(), keys);
    const rows = await links.find({ batchKey: { $in: keys } }).toArray();
    return { sent: rows.map((d) => this.view(d)) };
  }

  async list(ctx: TenantContext): Promise<{ links: CardLink[] }> {
    const rows = await this.db
      .for(ctx.tenantId)
      .creative_links.find({ userId: ctx.userId }, { sort: { createdAt: -1 }, limit: 100 })
      .toArray();
    return { links: rows.map((d) => this.view(d)) };
  }

  async close(ctx: TenantContext, code: string): Promise<{ ok: true }> {
    const links = this.db.for(ctx.tenantId).creative_links;
    const mine = { userId: ctx.userId, code: String(code) };
    const at = new Date();
    await links.updateOne(
      { ...mine, 'email.status': 'scheduled' },
      { $set: { 'email.status': 'cancelled', updatedAt: at } },
    );
    await links.updateOne({ ...mine, closedAt: null }, { $set: { closedAt: at, updatedAt: at } });
    this.changed(ctx.tenantId, ctx.userId);
    return { ok: true };
  }

  /** For anyone with the link; link previews look without counting. Nothing about the sender but what the card itself says. */
  async open(code: string, count = true): Promise<OpenCard> {
    const gone = () => notFound('Card');
    if (!CARD_CODE.test(code)) throw gone();
    const d = await this.raw.collection<CreativeLinkDoc>('creative_links').findOneAndUpdate(
      {
        code,
        closedAt: null,
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
      },
      { $inc: { views: count ? 1 : 0 } },
    );
    if (!d || !(await this.greetings.policy(d.tenantId)).enabled) throw gone();
    return { creative: d.creative, picture: d.picture };
  }

  private view(d: CreativeLinkDoc): CardLink {
    const c = d.creative;
    const status = d.email?.status === 'sending' ? 'scheduled' : d.email?.status;
    return {
      code: d.code,
      title: 'card' in c ? c.card.title : 'Sticker',
      creative: c,
      open: !d.closedAt && (!d.expiresAt || d.expiresAt > new Date()),
      views: d.views,
      expiresAt: d.expiresAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
      email: d.email
        ? {
            name: d.email.name,
            to: d.email.to,
            status: status!,
            sendAt: d.email.sendAt.toISOString(),
            error: d.email.error,
          }
        : null,
    };
  }

  // ─── emails ─────────────────────────────────────────────────────────────────────────────

  /** Sends every email that is due. Safe on every replica: each one is claimed first. */
  async sendDue(now = new Date(), only?: string[]): Promise<number> {
    const col = this.raw.collection<CreativeLinkDoc>('creative_links');
    let sent = 0;
    for (let i = 0; i < 100; i++) {
      const d = await col.findOneAndUpdate(
        {
          ...(only ? { batchKey: { $in: only } } : {}),
          $or: [
            { 'email.status': 'scheduled', 'email.sendAt': { $lte: now } },
            {
              'email.status': 'sending',
              'email.sendAt': { $lte: now },
              updatedAt: { $lt: new Date(now.getTime() - STALE_MS) },
            },
          ],
        },
        {
          $set: { 'email.status': 'sending', updatedAt: new Date() },
          $inc: { 'email.attempts': 1 },
        },
        { sort: { 'email.sendAt': 1 }, returnDocument: 'after' },
      );
      if (!d?.email) break;
      const set = await this.deliver(d);
      await col.updateOne({ _id: d._id }, { $set: { ...set, updatedAt: new Date() } });
      if (set['email.status'] === 'sent') sent++;
      this.changed(d.tenantId, d.userId);
    }
    return sent;
  }

  private async deliver(d: CreativeLinkDoc): Promise<Record<string, unknown>> {
    const e = d.email!;
    try {
      const user = (await this.db
        .for(d.tenantId)
        .users.findOne({ _id: d.userId })) as UserDoc | null;
      if (!user || user.status !== 'active')
        throw new MailError('Your account isn’t active', false);
      await this.mailer.send(d.tenantId, this.mail(d, user.displayName), {
        category: 'greeting_card',
        userId: d.userId,
      });
      return { 'email.status': 'sent', 'email.error': null };
    } catch (err) {
      const reason = err instanceof MailError ? err.message : 'The email could not be sent';
      if (!(err instanceof MailError)) this.log.warn(`card email ${d._id}: ${String(err)}`);
      const again = err instanceof MailError && err.transient && e.attempts < MAX_ATTEMPTS;
      return again
        ? {
            'email.status': 'scheduled',
            'email.sendAt': new Date(Date.now() + e.attempts * 2 * 60_000),
            'email.error': reason,
          }
        : { 'email.status': 'failed', 'email.error': reason };
    }
  }

  private mail(d: CreativeLinkDoc, sender: string): OutgoingMail {
    const e = d.email!;
    const c = d.creative;
    const link = `${this.site()}${cardLinkPath(d.code)}`;
    const title = 'card' in c ? c.card.title : 'A sticker for you';
    const from = oneLine(sender);
    const color = c.kind === 'card' ? c.card.accent : '#12825c';
    const words = creativeText(c, '');
    const note = e.note
      ? `<p style="margin:0 0 18px;font-size:15px;line-height:23px;color:#1f2937;white-space:pre-line">${esc(e.note)}</p>`
      : '';
    const button = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto"><tr><td style="border-radius:24px;background:#1f2937"><a href="${esc(link)}" style="display:inline-block;padding:13px 28px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">Open your card</a></td></tr></table>`;
    const why = `<p style="margin:18px 0 0;font-size:12px;line-height:18px;color:#64748b;text-align:center">${esc(from)} sent you this card with SampConnect.</p>`;
    const box = (inner: string) =>
      `<div style="padding:22px 20px;font-family:Arial,Helvetica,sans-serif;background:#ffffff">${inner}</div>`;
    let html: string;
    if (c.kind === 'html')
      html = htmlCardEmail(
        c.card,
        { site: this.site(), media: this.media },
        box(`${note}${button}${why}`),
      );
    else {
      const cover = d.picture
        ? `<a href="${esc(link)}"><img src="${esc(this.media(d.picture))}" width="360" alt="${esc(title)}" style="display:block;margin:0 auto;width:360px;max-width:100%;height:auto;border:0;border-radius:14px"></a>`
        : `<div style="padding:44px 24px;border-radius:14px;background:${color};text-align:center;font-family:Georgia,serif;font-size:30px;line-height:38px;color:#ffffff"><span style="display:block;font-size:46px;line-height:60px">${esc(/^\S+/.exec(words)?.[0] ?? '💌')}</span>${esc(title)}</div>`;
      const strip = c.kind === 'card' ? brandStrip(c.card.brand, this.media) : '';
      html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title></head><body style="margin:0;padding:0;background:#f1f5f9"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:24px 12px"><div style="max-width:480px;margin:0 auto;border-radius:16px;overflow:hidden;text-align:left;background:#ffffff"><div style="padding:20px 20px 0">${cover}</div>${box(`${note}${button}${why}`)}${strip}</div></td></tr></table></body></html>`;
    }
    return {
      to: { name: oneLine(e.name), email: e.to },
      subject: oneLine(e.subject) || `${title} (from ${from})`,
      text: [e.note, words, `Open your card: ${link}`, `${from} sent you this with SampConnect.`]
        .filter(Boolean)
        .join('\n\n'),
      html,
    };
  }
}
