import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  BusinessChatKeySchema,
  WEBCHAT_VISITOR_KEY,
  WebchatDetailsSchema,
  WebchatLinkSchema,
  WebchatPatchSchema,
  WebchatSendSchema,
  WebchatSettingsSchema,
  webchatOrigins,
  type WebchatConfig,
  type WebchatHome,
  type WebchatMessage,
  type WebchatPoll,
  type WebchatThread,
  type WebchatWidget,
  type BotReply,
} from '@sampledge/contracts';
import { AuditService } from '../../audit/audit.service.js';
import { BrandingService } from '../../branding/branding.service.js';
import { InboxAccess } from '../../client-inbox/inbox-events.js';
import { AppError, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type { InboundMessage } from '../../connectors/adapters/index.js';
import { newWebhookKey } from '../../connectors/connectors.service.js';
import type {
  ConnectorDoc,
  ExternalConversationDoc,
  WebVisitorDoc,
  WebWidgetDoc,
} from '../../database/documents.js';
import { TenantDb, newId } from '../../database/tenant-db.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../../redis/redis.module.js';
import { BusinessAccessService } from '../business-access.service.js';
import { BusinessReachService } from '../reach/business-reach.service.js';
import { SupportDesk } from './support-desk.service.js';

/** A visitor who does not come back for this long starts afresh. */
const VISITOR_MS = 30 * 86_400_000;
const LINK_SECONDS = 120;
export const WEB_VISITOR = 'Website visitor';
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const today = () => new Date(new Date().setUTCHours(0, 0, 0, 0));

/** `page` as the address and its host, without anything after "?" (it can hold secrets). */
function placeOf(page: string | undefined): { site: string | null; page: string | null } {
  try {
    const u = new URL(page ?? '');
    if (!/^https?:$/.test(u.protocol)) throw new Error('not a web page');
    return { site: u.host.slice(0, 200), page: `${u.origin}${u.pathname}`.slice(0, 500) };
  } catch {
    return { site: null, page: null };
  }
}

/**
 * Business → Website Chat (docs/website-chat.md): the chat button of a business's websites, and
 * what a visitor's browser may do. A visitor is known only by the key in their browser; they
 * never become a SampConnect account. Somebody who has one can go on with it instead.
 */
@Injectable()
export class WebchatService {
  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly inboxAccess: InboxAccess,
    private readonly desk: SupportDesk,
    private readonly reach: BusinessReachService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  // ─── settings (people with the module) ──────────────────────────────────

  private get web() {
    return (this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '');
  }

  private async changed(ctx: TenantContext, id: string, action: string, name: string) {
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: `webchat.${action}`,
      target: { type: 'web_widget', id },
      metadata: { name },
    });
    const people = await this.access.holders(ctx.tenantId, 'webchat');
    this.realtime.toUsers(ctx.tenantId, people, 'business:changed', { area: 'webchat', id });
  }

  async home(ctx: TenantContext): Promise<WebchatHome> {
    const t = this.db.for(ctx.tenantId);
    const [widgets, bots, limits, chatsToday, recent] = await Promise.all([
      t.web_widgets.find({}, { sort: { createdAt: 1 } }).toArray(),
      t.chatbots.find({}, { projection: { name: 1, status: 1 }, sort: { name: 1 } }).toArray(),
      this.access.supportLimits(ctx.tenantId),
      t.web_visitors.countDocuments({ createdAt: { $gte: today() } }),
      t.web_visitors
        .aggregate<{ _id: string; n: number; last: Date }>([
          { $match: { createdAt: { $gte: new Date(Date.now() - VISITOR_MS) } } },
          { $group: { _id: '$widgetId', n: { $sum: 1 }, last: { $max: '$createdAt' } } },
        ])
        .toArray(),
    ]);
    const stats = new Map(recent.map((r) => [r._id, r]));
    return {
      widgets: widgets.map((w): WebchatWidget => ({
        ...w.settings,
        id: w._id,
        key: w.key,
        snippet: `<script src="${this.web}/webchat.js" data-chat="${w.key}" async></script>`,
        pageUrl: `${this.web}/w/${w.key}`,
        chats30: stats.get(w._id)?.n ?? 0,
        lastChatAt: stats.get(w._id)?.last.toISOString() ?? null,
        updatedAt: w.updatedAt.toISOString(),
      })),
      max: limits.maxWebsites,
      dailyChats: limits.webChatsPerDay,
      chatsToday,
      bots: bots.map((b) => ({ id: b._id, name: b.name, live: b.status === 'live' })),
    };
  }

  private async assertBot(tenantId: string, botId: unknown) {
    if (typeof botId !== 'string') return;
    if (!(await this.db.for(tenantId).chatbots.countDocuments({ _id: botId })))
      throw notFound('Chatbot');
  }

  async create(ctx: TenantContext, body: unknown) {
    const settings = parse(WebchatSettingsSchema, body);
    const t = this.db.for(ctx.tenantId);
    const { maxWebsites } = await this.access.supportLimits(ctx.tenantId);
    if (maxWebsites !== null && (await t.web_widgets.countDocuments({})) >= maxWebsites)
      throw new AppError(
        'CONFLICT',
        `Your workspace can have ${maxWebsites} websites. Ask SampConnect for more.`,
        { reason: 'limit', limit: 'maxWebsites', max: maxWebsites },
      );
    await this.assertBot(ctx.tenantId, settings.botId);
    const now = new Date();
    const w = await t.web_widgets.insertOne({
      key: newWebhookKey(),
      settings,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
    });
    await this.connector(ctx.tenantId);
    await this.changed(ctx, w._id, 'created', settings.name);
    return this.home(ctx);
  }

  async update(ctx: TenantContext, id: string, body: unknown) {
    const patch = parse(WebchatPatchSchema, body);
    const t = this.db.for(ctx.tenantId);
    const w = await t.web_widgets.findOne({ _id: id });
    if (!w) throw notFound('Website');
    await this.assertBot(ctx.tenantId, patch.botId);
    const set = Object.entries(patch).filter(([, v]) => v !== undefined);
    await t.web_widgets.updateOne(
      { _id: id },
      {
        $set: {
          ...Object.fromEntries(set.map(([k, v]) => [`settings.${k}`, v])),
          updatedAt: new Date(),
        } as never,
      },
    );
    await this.changed(ctx, id, 'changed', w.settings.name);
    return this.home(ctx);
  }

  /** The chat disappears from the website; its conversations stay in the Business Inbox. */
  async remove(ctx: TenantContext, id: string) {
    const t = this.db.for(ctx.tenantId);
    const w = await t.web_widgets.findOne({ _id: id });
    if (!w) throw notFound('Website');
    await t.web_widgets.deleteMany({ _id: id });
    await this.changed(ctx, id, 'deleted', w.settings.name);
    return this.home(ctx);
  }

  // ─── the visitor's side ─────────────────────────────────────────────────

  private async widget(key: string): Promise<WebWidgetDoc> {
    const w = /^[A-Za-z0-9_-]{10,80}$/.test(key)
      ? await this.db.unscoped.web_widgets.findOne({ key })
      : null;
    if (!w?.settings.enabled || !(await this.access.allows(w.tenantId, 'webchat')))
      throw notFound('Chat');
    return w;
  }

  /** The built-in channel of the Business Inbox. */
  private async connector(tenantId: string): Promise<ConnectorDoc> {
    const t = this.db.for(tenantId);
    const found = await t.connectors.findOne({ provider: 'website', deletedAt: null });
    if (found) return found;
    return t.connectors.insertOne({
      provider: 'website',
      name: 'Website chat',
      environment: 'live',
      status: 'active',
      credentials: null,
      previousCredentials: null,
      previousValidUntil: null,
      credentialHints: {},
      credentialsRotatedAt: null,
      webhookKey: newWebhookKey(),
      teamId: null,
      health: {
        lastInboundAt: null,
        lastOutboundAt: null,
        lastError: null,
        lastErrorAt: null,
        consecutiveFailures: 0,
        circuitOpenUntil: null,
        rejectedWebhooks: 0,
      },
      createdBy: 'system',
      createdAt: new Date(),
      deletedAt: null,
    });
  }

  /** The websites that may show this chat in a frame; the web app puts them in its headers. */
  async frame(key: string): Promise<{ origins: string[] }> {
    // Asked by the web server for everybody (it keeps the answer a moment), so not limited by IP.
    const w = await this.widget(key);
    return { origins: webchatOrigins(w.settings.domains) };
  }

  async config(key: string, ip: string): Promise<WebchatConfig> {
    await this.limits.consume('webchat_open', ip);
    const w = await this.widget(key);
    const { settings: s, tenantId } = w;
    const [businessName, tenant, online, welcome] = await Promise.all([
      this.reach.businessName(tenantId),
      this.db.tenants.findOne({ _id: tenantId }, { projection: { branding: 1 } }),
      this.desk.online(tenantId),
      this.desk.welcome(tenantId, s.botId),
    ]);
    return {
      key,
      businessName,
      title: s.title || businessName,
      subtitle: s.subtitle,
      logo: s.showLogo ? BrandingService.logoPath(tenant) : null,
      color: s.color,
      position: s.position,
      theme: s.theme,
      launcher: s.launcher,
      online,
      offlineText: s.offlineText,
      details: s.details,
      categories: s.categories,
      welcome: welcome?.map(({ text, links, options }) => ({ text, links, options })) ?? [
        { text: s.greeting, links: [], options: [] },
      ],
      bot: !!welcome,
    };
  }

  private async visitor(w: WebWidgetDoc, secret: string | undefined) {
    if (!secret || !WEBCHAT_VISITOR_KEY.test(secret)) return null;
    return this.db.for(w.tenantId).web_visitors.findOne({
      tokenHash: sha256(secret),
      widgetId: w._id,
      expiresAt: { $gt: new Date() },
    });
  }

  private async newVisitor(
    w: WebWidgetDoc,
    secret: string | undefined,
    ip: string,
  ): Promise<WebVisitorDoc> {
    if (!secret || !WEBCHAT_VISITOR_KEY.test(secret))
      throw new AppError('VALIDATION_FAILED', 'Reload the page and try again');
    await this.limits.consume('webchat_new_ip', `${w.tenantId}:${ip}`);
    const t = this.db.for(w.tenantId);
    const { webChatsPerDay } = await this.access.supportLimits(w.tenantId);
    if (
      webChatsPerDay !== null &&
      (await t.web_visitors.countDocuments({ createdAt: { $gte: today() } })) >= webChatsPerDay
    )
      throw new AppError(
        'UNAVAILABLE',
        'This chat is very busy today. Please try again tomorrow or contact us another way.',
      );
    const now = new Date();
    try {
      return await t.web_visitors.insertOne({
        widgetId: w._id,
        tokenHash: sha256(secret),
        connectorId: (await this.connector(w.tenantId))._id,
        threadId: newId(),
        userId: null,
        name: null,
        email: null,
        createdAt: now,
        expiresAt: new Date(now.getTime() + VISITOR_MS),
      });
    } catch (e) {
      // Two first messages at once.
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      const v = await this.visitor(w, secret);
      if (!v) throw new AppError('VALIDATION_FAILED', 'Reload the page and try again');
      return v;
    }
  }

  private conversation(v: WebVisitorDoc): Promise<ExternalConversationDoc | null> {
    return this.db.for(v.tenantId).external_conversations.findOne({
      connectorId: v.connectorId,
      externalThreadId: v.threadId,
    });
  }

  async send(key: string, secret: string | undefined, body: unknown, ip: string) {
    const input = parse(WebchatSendSchema, body);
    const w = await this.widget(key);
    let v = await this.visitor(w, secret);
    await this.limits.consume('webchat_send', v ? v._id : ip);
    v ??= await this.newVisitor(w, secret, ip);
    const t = this.db.for(w.tenantId);
    if (input.details) v = await this.keepDetails(v, input.details);
    await t.web_visitors.updateOne(
      { _id: v._id },
      { $set: { expiresAt: new Date(Date.now() + VISITOR_MS) } },
    );
    // The words of a choice come from the chatbot, never from the browser.
    const text = input.optionId ? await this.labelOf(w, v, input.optionId) : input.text;
    if (v.userId)
      await this.reach.writeAs(w.tenantId, v.userId, {
        clientMessageId: input.clientMessageId,
        text,
        ...(input.optionId ? { option: input.optionId } : {}),
      });
    else {
      const connector = (await t.connectors.findOne({ _id: v.connectorId }))!;
      const before = await this.conversation(v);
      const m: InboundMessage = {
        externalMessageId: `web:${v._id}:${input.clientMessageId}`,
        externalThreadId: v.threadId,
        replyContext: {},
        from: { externalUserId: v.threadId, displayName: v.name ?? WEB_VISITOR, handle: null },
        text,
        attachments: [],
        sentAt: new Date(),
      };
      await this.desk.inbound(connector, m, {
        ...(input.optionId ? { optionId: input.optionId } : {}),
        botId: w.settings.botId,
        signedIn: false,
        personName: v.name,
        greeted: true,
        visitor: {
          ...(input.page || !before?.visitor
            ? placeOf(input.page)
            : { site: before.visitor.site, page: before.visitor.page }),
          signedIn: false,
          category: input.details?.category ?? before?.visitor?.category ?? null,
        },
      });
      if (!before && v.email) {
        const c = await this.conversation(v);
        if (c)
          await this.desk.fillClient(w.tenantId, c, {
            ...(v.name ? { name: v.name } : {}),
            email: v.email,
            ...(input.details?.phone ? { phone: input.details.phone } : {}),
          });
      }
    }
    return this.thread(w, v, true);
  }

  private async labelOf(w: WebWidgetDoc, v: WebVisitorDoc, optionId: string): Promise<string> {
    const c = await this.conversation(v);
    const said = c
      ? await this.db
          .for(w.tenantId)
          .external_messages.findOne({ conversationId: c._id, 'options.id': optionId } as never, {
            sort: { createdAt: -1 },
          })
      : null;
    const first = said ? null : await this.desk.welcome(w.tenantId, w.settings.botId);
    const o = [...(said?.options ?? []), ...(first ?? []).flatMap((r) => r.options)].find(
      (x) => x.id === optionId,
    );
    if (!o)
      throw new AppError('CONFLICT', 'This choice is not there any more. Please write to us.');
    return o.label;
  }

  private async keepDetails(
    v: WebVisitorDoc,
    d: { name: string; email: string; phone?: string | undefined },
  ): Promise<WebVisitorDoc> {
    if (v.userId) return v;
    await this.db
      .for(v.tenantId)
      .web_visitors.updateOne({ _id: v._id }, { $set: { name: d.name, email: d.email } });
    return { ...v, name: d.name, email: d.email };
  }

  async details(key: string, secret: string | undefined, body: unknown) {
    const d = parse(WebchatDetailsSchema, body);
    const w = await this.widget(key);
    const found = await this.visitor(w, secret);
    if (!found) throw notFound('Chat');
    await this.limits.consume('webchat_send', found._id);
    const v = await this.keepDetails(found, d);
    const c = await this.conversation(v);
    if (c && !v.userId) {
      await this.desk.fillClient(w.tenantId, c, {
        name: d.name,
        email: d.email,
        ...(d.phone ? { phone: d.phone } : {}),
      });
      const updated = await this.db.for(w.tenantId).external_conversations.findOneAndUpdate(
        { _id: c._id },
        {
          $set: {
            updatedAt: new Date(),
            ...(d.category && c.visitor ? { 'visitor.category': d.category } : {}),
          } as never,
        },
        { returnDocument: 'after' },
      );
      await this.inboxAccess.emit(w.tenantId, updated!, 'updated');
    }
    return this.thread(w, v, true);
  }

  /** What the visitor sees. `seen`: the chat is open on their screen, so replies are read. */
  private async thread(w: WebWidgetDoc, v: WebVisitorDoc, seen: boolean): Promise<WebchatPoll> {
    const t = this.db.for(w.tenantId);
    const c = await this.conversation(v);
    const online = await this.desk.online(w.tenantId);
    const account = v.userId ? { name: (await this.reach.person(v.userId)).name } : null;
    const base = {
      online,
      details: { name: v.name, email: v.email },
      account,
    };
    if (!c)
      return {
        v: '0',
        ...base,
        messages: [],
        state: w.settings.botId ? 'bot' : 'waiting',
        needDetails: false,
      };
    if (!v.userId) {
      const from = seen ? (['sent', 'delivered'] as const) : (['sent'] as const);
      const marked = await t.external_messages.updateMany(
        { conversationId: c._id, direction: 'outbound', deliveryState: { $in: [...from] } },
        { $set: { deliveryState: seen ? 'read' : 'delivered' } },
      );
      if (marked.modifiedCount) await this.inboxAccess.emit(w.tenantId, c, 'delivery');
    }
    const rows = (
      await t.external_messages
        .find(
          {
            conversationId: c._id,
            // With an account the chat can be older than this visit: only the visit is shown here.
            ...(v.userId ? { createdAt: { $gte: v.createdAt } } : {}),
          },
          { sort: { createdAt: -1 }, limit: 200 },
        )
        .toArray()
    ).reverse();
    const authors = await t.users
      .find(
        { _id: { $in: rows.flatMap((m) => (m.authorId ? [m.authorId] : [])) } },
        { projection: { displayName: 1 } },
      )
      .toArray();
    const name = new Map(authors.map((u) => [u._id, u.displayName]));
    const over = c.status === 'resolved' || c.status === 'closed';
    const state: WebchatThread['state'] =
      c.bot === 'bot'
        ? 'bot'
        : over
          ? 'done'
          : c.awaitingReply && !rows.some((m) => m.authorId)
            ? 'waiting'
            : 'human';
    return {
      v: this.versionOf(c),
      ...base,
      state,
      needDetails:
        w.settings.details !== 'never' && !v.userId && !v.email && !over && c.bot !== 'bot',
      messages: rows.map((m): WebchatMessage => ({
        id: m._id,
        from: m.direction === 'inbound' ? 'visitor' : m.bot ? 'bot' : 'team',
        name: m.authorId ? (name.get(m.authorId) ?? null) : null,
        text: m.text,
        links: m.buttonLinks ?? [],
        options: m.options ?? [],
        state: m.deliveryState,
        at: m.createdAt.toISOString(),
      })),
    };
  }

  private versionOf(c: ExternalConversationDoc) {
    return `${c._id}:${c.updatedAt.getTime()}`;
  }

  /** The visitor's browser looks for answers; cheap when there is nothing new. */
  async poll(
    key: string,
    secret: string | undefined,
    q: { v?: string; seen?: string },
  ): Promise<WebchatPoll> {
    const w = await this.widget(key);
    const v = await this.visitor(w, secret);
    if (!v) throw notFound('Chat');
    await this.limits.consume('webchat_poll', v._id);
    if (q.v) {
      const c = await this.conversation(v);
      if ((c ? this.versionOf(c) : '0') === q.v) return { v: q.v, same: true };
    }
    return this.thread(w, v, q.seen === '1');
  }

  /** "End chat" on a shared computer: this browser can't open it any more. */
  async leave(key: string, secret: string | undefined) {
    const w = await this.widget(key);
    const v = await this.visitor(w, secret);
    if (v)
      await this.db
        .for(w.tenantId)
        .web_visitors.updateOne(
          { _id: v._id },
          { $set: { tokenHash: sha256(randomBytes(32).toString('hex')) } },
        );
    return { left: true as const };
  }

  // ─── going on with a SampConnect account ────────────────────────────────

  /** The signed-in person says yes on SampConnect's own page: a code only that chat can use. */
  async linkCode(ctx: TenantContext, body: unknown): Promise<{ code: string }> {
    const { key } = parse(BusinessChatKeySchema, body);
    const w = await this.widget(key);
    const personId = await this.reach.personOf(ctx);
    const code = randomBytes(24).toString('base64url');
    await this.redis.set(
      `webchat:link:${sha256(code)}`,
      JSON.stringify({ personId, widgetId: w._id }),
      'EX',
      LINK_SECONDS,
    );
    return { code };
  }

  async link(key: string, secret: string | undefined, body: unknown, ip: string) {
    const { code } = parse(WebchatLinkSchema, body);
    const w = await this.widget(key);
    await this.limits.consume('webchat_send', ip);
    const raw = await this.redis.getdel(`webchat:link:${sha256(code)}`);
    const grant = raw ? (JSON.parse(raw) as { personId: string; widgetId: string }) : null;
    if (!grant || grant.widgetId !== w._id)
      throw new AppError('CONFLICT', 'That took too long. Press the button again.');
    let v = (await this.visitor(w, secret)) ?? (await this.newVisitor(w, secret, ip));
    if (v.userId && v.userId !== grant.personId)
      throw new AppError('CONFLICT', 'This chat already belongs to another account. End it first.');
    if (!v.userId) v = await this.moveTo(w, v, grant.personId);
    return this.thread(w, v, true);
  }

  /** The visit joins the person's one conversation with the business. Nothing is there twice. */
  private async moveTo(w: WebWidgetDoc, v: WebVisitorDoc, personId: string) {
    const { tenantId } = w;
    const t = this.db.for(tenantId);
    const [sc, person] = await Promise.all([
      this.reach.connector(tenantId),
      this.reach.person(personId),
    ]);
    let choices: BotReply['options'] = [];
    const lines = await this.desk.locked(v.connectorId, v.threadId, () =>
      this.desk.locked(sc._id, personId, async () => {
        const [guest, theirs] = await Promise.all([
          this.conversation(v),
          t.external_conversations.findOne({ connectorId: sc._id, externalThreadId: personId }),
        ]);
        const now = new Date();
        if (guest) {
          const said = await t.external_messages
            .find({ conversationId: guest._id }, { sort: { createdAt: -1 }, limit: 30 })
            .toArray();
          // One client for the person, whatever they wrote from.
          let account = await t.external_accounts.findOne({
            connectorId: sc._id,
            externalUserId: personId,
          });
          account ??= await t.external_accounts.insertOne({
            connectorId: sc._id,
            provider: 'sampconnect',
            externalUserId: personId,
            displayName: person.name,
            handle: person.handle,
            clientId: guest.clientId,
            createdAt: now,
          });
          const into = theirs?._id ?? guest._id;
          if (account.clientId !== guest.clientId) {
            const from = await t.client_profiles.findOne({ _id: guest.clientId });
            const to = await t.client_profiles.findOne({ _id: account.clientId });
            if (from && to) {
              await t.client_profiles.updateOne(
                { _id: to._id },
                {
                  $set: {
                    email: to.email ?? from.email,
                    phone: to.phone ?? from.phone,
                    company: to.company ?? from.company,
                    updatedAt: now,
                  },
                },
              );
              await t.client_profiles.updateOne(
                { _id: from._id },
                { $set: { mergedInto: to._id, updatedAt: now } },
              );
              await t.external_accounts.updateMany(
                { clientId: from._id },
                { $set: { clientId: to._id } },
              );
            }
          } else
            await t.client_profiles.updateOne(
              { _id: guest.clientId },
              { $set: { name: person.name.slice(0, 120), updatedAt: now } },
            );
          if (theirs) {
            const move = { $set: { conversationId: theirs._id } };
            const old = { conversationId: guest._id };
            await t.external_messages.updateMany(old, move);
            await t.inbox_notes.updateMany(old, move);
            await t.inbox_activity.updateMany(old, move);
            await t.external_conversations.updateOne(
              { _id: theirs._id },
              {
                $set: {
                  status: guest.status,
                  bot: guest.bot ?? null,
                  assigneeId: guest.assigneeId ?? theirs.assigneeId,
                  lastMessage: guest.lastMessage ?? theirs.lastMessage,
                  awaitingReply: guest.awaitingReply + theirs.awaitingReply,
                  waitingSince: theirs.waitingSince ?? guest.waitingSince,
                  slaDueAt: theirs.slaDueAt ?? guest.slaDueAt,
                  resolvedAt: guest.resolvedAt,
                  snoozedUntil: null,
                  visitor: guest.visitor ? { ...guest.visitor, signedIn: true } : null,
                  updatedAt: now,
                },
              },
            );
            await t.external_conversations.deleteMany({ _id: guest._id });
          } else
            await t.external_conversations.updateOne(
              { _id: guest._id },
              {
                $set: {
                  connectorId: sc._id,
                  provider: 'sampconnect',
                  externalThreadId: personId,
                  accountId: account._id,
                  clientId: account.clientId,
                  subject: `${person.name} via SampConnect`,
                  ...(guest.visitor ? { visitor: { ...guest.visitor, signedIn: true } } : {}),
                  updatedAt: now,
                },
              },
            );
          await t.chatbot_sessions.updateMany(
            { connectorId: sc._id, threadId: personId, open: true },
            { $set: { open: false, outcome: 'left', wakeAt: null } },
          );
          await t.chatbot_sessions.updateMany(
            { connectorId: v.connectorId, threadId: v.threadId, open: true },
            { $set: { connectorId: sc._id, threadId: personId, conversationId: into } },
          );
          await t.inbox_activity.insertOne({
            conversationId: into,
            kind: 'linked',
            actorId: null,
            summary: `${person.name} went on with their SampConnect account`,
            createdAt: now,
          });
          const c = await t.external_conversations.findOne({ _id: into });
          await this.inboxAccess.emit(tenantId, c!, 'updated');
          if (theirs) await this.inboxAccess.emit(tenantId, guest, 'updated');
          await this.keepVisitor(v, sc._id, personId);
          // Still with the chatbot: the same choices go along, so they can press on there.
          if (guest.bot === 'bot' && said[0]?.bot) choices = said[0].options ?? [];
          return said
            .reverse()
            .map(
              (m) => `${m.direction === 'inbound' ? 'You' : m.bot ? 'Chatbot' : 'Team'}: ${m.text}`,
            );
        }
        await this.keepVisitor(v, sc._id, personId);
        return [];
      }),
    );
    // They wrote to the business, so it may answer in their chat on SampConnect.
    await this.reach.wrote(tenantId, personId);
    if (lines.length) {
      let text = lines.join('\n');
      if (text.length > 3500) text = `…${text.slice(-3500)}`;
      await this.reach.reply(
        tenantId,
        personId,
        `visit:${v._id}`,
        `Your chat on our website, to go on with here:\n\n${text}`,
        choices.length ? { links: [], options: choices } : undefined,
      );
    }
    return { ...v, connectorId: sc._id, threadId: personId, userId: personId, name: person.name };
  }

  private async keepVisitor(v: WebVisitorDoc, connectorId: string, personId: string) {
    await this.db
      .for(v.tenantId)
      .web_visitors.updateOne(
        { _id: v._id },
        { $set: { connectorId, threadId: personId, userId: personId } },
      );
  }

  // ─── the business's chat on SampConnect ─────────────────────────────────

  /** The person opened the business's chat link: their chat with it, greeted by its chatbot. */
  async open(ctx: TenantContext, body: unknown): Promise<{ conversationId: string }> {
    const { key } = parse(BusinessChatKeySchema, body);
    const connector = await this.db.unscoped.connectors.findOne({
      webhookKey: key,
      provider: 'sampconnect',
      deletedAt: null,
    });
    if (!connector || !(await this.access.allows(connector.tenantId, 'inbox')))
      throw notFound('Business');
    const personId = await this.reach.personOf(ctx);
    const [c, person] = await Promise.all([
      this.reach.chatWith(connector.tenantId, personId),
      this.reach.person(personId),
    ]);
    await this.desk.greet(connector, personId, person.name);
    return { conversationId: c._id };
  }
}
