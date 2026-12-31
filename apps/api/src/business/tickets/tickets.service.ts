import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Redis } from 'ioredis';
import {
  SendTicketSchema,
  SupportSettingsSchema,
  TICKET_FILE_BYTES,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  TICKET_VIEWS,
  TicketEscalateSchema,
  TicketInputSchema,
  TicketPatchSchema,
  TicketReplySchema,
  ticketLate,
  type HelpArticle,
  type TICKET_FILE_TYPES,
  type PublicTicket,
  type SupportHome,
  type Ticket,
  type TicketFile,
  type TicketList,
  type TicketMessage,
  type TicketPriority,
  type TicketRow,
  type TicketStatus,
  type TicketView,
} from '@sampledge/contracts';
import { AttachmentsService } from '../../attachments/attachments.service.js';
import { AuditService } from '../../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../../common/errors.js';
import { readRawBody } from '../../common/raw-body.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type {
  HelpArticleDoc,
  SupportDeskDoc,
  SupportTicketDoc,
  TicketMessageDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { runJob } from '../../health/jobs.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../../redis/redis.module.js';
import { realType } from '../../security/file-type.js';
import { StorageQuotaService } from '../../storage/storage-quota.service.js';
import { BusinessAccessService, isBusinessManager } from '../business-access.service.js';
import { CustomersService } from '../customers.service.js';
import { FeedbackService } from '../loyalty/feedback.service.js';
import { dupKey, newCode } from '../loyalty/loyalty-points.service.js';
import { AutomationBus } from '../marketing/automation.bus.js';
import { BusinessReachService } from '../reach/business-reach.service.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const SWEEP_MS = 60_000;
const PAGE = 50;
/** Files one ticket can hold, sent or not. */
const MAX_FILES = 60;
const OPEN: TicketStatus[] = ['new', 'open', 'waiting'];
/** What the bytes are, in the words of file-type.ts, which are also good endings of a name. */
const MIME: Record<string, (typeof TICKET_FILE_TYPES)[number]> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
};
const scopeOf = (ticketId: string) => `ticket:${ticketId}`;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const helpView = (a: HelpArticleDoc, url: string | null): HelpArticle => ({
  ...a.article,
  id: a._id,
  url,
  views: a.views,
  helped: a.helped,
  notHelped: a.notHelped,
  updatedAt: a.updatedAt.toISOString(),
});

type Actor = { by: string | null; name: string };

/** Business → Tickets & Help (docs/support-tickets.md). Articles are in HelpService. */
@Injectable()
export class TicketsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Tickets');
  private readonly secret: Buffer;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly customers: CustomersService,
    private readonly reach: BusinessReachService,
    private readonly feedback: FeedbackService,
    private readonly bus: AutomationBus,
    private readonly attachments: AttachmentsService,
    private readonly quota: StorageQuotaService,
    private readonly notifications: NotificationsService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.secret = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('ticket-links').digest()
      : randomBytes(32);
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    const tick = async () => {
      const ok = await this.redis.set('lock:business:tickets', '1', 'PX', SWEEP_MS - 1000, 'NX');
      if (ok === 'OK') await this.sweep();
    };
    this.timer = setInterval(() => void runJob('business.tickets', tick), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  get web() {
    return (this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '');
  }
  private token(id: string) {
    return `${id}.${createHmac('sha256', this.secret).update(id).digest('base64url').slice(0, 32)}`;
  }
  private link(t: Pick<SupportTicketDoc, '_id'>) {
    return `${this.web}/support/ticket/${this.token(t._id)}`;
  }
  async changed(tenantId: string, id?: string) {
    const people = await this.access.holders(tenantId, 'support');
    this.realtime.toUsers(tenantId, people, 'business:changed', {
      area: 'support',
      ...(id ? { id } : {}),
    });
  }

  // ─── settings ───────────────────────────────────────────────────────────

  async deskOf(tenantId: string): Promise<SupportDeskDoc> {
    const t = this.db.for(tenantId);
    const have = await t.support_desks.findOne({});
    if (have) return have;
    const { name } = await this.customers.face(tenantId);
    const base =
      name
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 30)
        .replace(/-+$/, '') || 'business';
    for (let i = 0; ; i++)
      try {
        const slug = i || base.length < 3 ? `${base}-${newCode(4).toLowerCase()}` : base;
        return await t.support_desks.insertOne({
          slug,
          settings: SupportSettingsSchema.parse({ slug }),
          lastNumber: 0,
          updatedBy: '',
          updatedAt: new Date(0),
        });
      } catch (e) {
        if (!dupKey(e) || i > 5) throw e;
        const now = await t.support_desks.findOne({});
        if (now) return now;
      }
  }

  async home(ctx: TenantContext): Promise<SupportHome> {
    const t = this.db.for(ctx.tenantId);
    const desk = await this.deskOf(ctx.tenantId);
    const [people, articles, limits] = await Promise.all([
      this.people(ctx.tenantId),
      t.help_articles.find({}, { sort: { updatedAt: -1 } }).toArray(),
      this.access.supportLimits(ctx.tenantId),
    ]);
    return {
      settings: desk.settings,
      url: `${this.web}/support/${desk.slug}`,
      canManage: isBusinessManager(ctx),
      people,
      articles: articles.map((a) => helpView(a, this.articleUrl(desk, a))),
      maxArticles: limits.maxArticles,
    };
  }
  articleUrl(desk: SupportDeskDoc, a: HelpArticleDoc) {
    const { live, team, kind } = a.article;
    return desk.settings.on && live && !team && kind === 'article'
      ? `${this.web}/support/${desk.slug}?article=${a._id}`
      : null;
  }

  private async people(tenantId: string) {
    const ids = await this.access.holders(tenantId, 'support');
    const users = await this.db
      .for(tenantId)
      .users.find({ _id: { $in: ids } }, { projection: { displayName: 1 } })
      .toArray();
    return users
      .map((u) => ({ userId: u._id, name: u.displayName }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  private async assertPeople(tenantId: string, ids: (string | null | undefined)[]) {
    const want = ids.filter((x): x is string => !!x);
    if (!want.length) return;
    const have = await this.access.holders(tenantId, 'support');
    if (want.some((id) => !have.includes(id)))
      throw new AppError('VALIDATION_FAILED', 'This person has no access to Tickets & Help.');
  }
  private async nameOf(tenantId: string, userId: string) {
    const u = await this.db
      .for(tenantId)
      .users.findOne({ _id: userId }, { projection: { displayName: 1 } });
    return u?.displayName ?? 'Somebody';
  }

  async saveSettings(ctx: TenantContext, body: unknown): Promise<SupportHome> {
    if (!isBusinessManager(ctx)) throw forbidden('Only a Business manager can change this.');
    const settings = parse(SupportSettingsSchema, body);
    await this.assertPeople(ctx.tenantId, [settings.lateTo, ...settings.categories.map((c) => c.ownerId)]); // prettier-ignore
    const desk = await this.deskOf(ctx.tenantId);
    try {
      await this.db
        .for(ctx.tenantId)
        .support_desks.updateOne(
          { _id: desk._id },
          { $set: { settings, slug: settings.slug, updatedBy: ctx.userId, updatedAt: new Date() } },
        );
    } catch (e) {
      if (dupKey(e)) throw new AppError('CONFLICT', 'This address is taken. Choose another.');
      throw e;
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'support.settings_changed',
      target: { type: 'support_desk', id: desk._id },
      metadata: { on: settings.on, tickets: settings.tickets },
    });
    await this.changed(ctx.tenantId);
    return this.home(ctx);
  }

  // ─── reading ────────────────────────────────────────────────────────────

  private row(d: SupportTicketDoc): TicketRow {
    return {
      id: d._id,
      number: d.number,
      subject: d.subject,
      status: d.status,
      priority: d.priority,
      categoryId: d.categoryId,
      assigneeId: d.assigneeId,
      customer: d.customer,
      source: d.source,
      replyDueAt: d.replyDueAt?.toISOString() ?? null,
      dueAt: d.dueAt.toISOString(),
      late: ticketLate(d),
      escalated: !!d.escalated,
      reopened: d.reopened,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  }

  private viewFilter(view: TicketView, userId: string) {
    const now = new Date();
    switch (view) {
      case 'answer':
        return { status: { $in: ['new', 'open'] }, replyDueAt: { $ne: null } };
      case 'mine':
        return { status: { $in: OPEN }, assigneeId: userId };
      case 'free':
        return { status: { $in: OPEN }, assigneeId: null };
      case 'late':
        return {
          status: { $in: ['new', 'open'] },
          $or: [{ replyDueAt: { $lt: now, $ne: null } }, { dueAt: { $lt: now } }],
        };
      case 'open':
        return { status: { $in: OPEN } };
      case 'done':
        return { status: { $in: ['solved', 'closed'] } };
      case 'all':
        return {};
    }
  }

  async list(ctx: TenantContext, q: Record<string, string>): Promise<TicketList> {
    const t = this.db.for(ctx.tenantId);
    const view = TICKET_VIEWS.find((v) => v === q.view) ?? 'open';
    const text = String(q.q ?? '').trim().slice(0, 80); // prettier-ignore
    const number = /^#?(\d{1,9})$/.exec(text)?.[1];
    const re = { $regex: escapeRe(text), $options: 'i' };
    const from = Math.max(0, Number(q.from) || 0);
    const filter = {
      $and: [
        // A search looks everywhere, whatever is chosen above it.
        text ? {} : this.viewFilter(view, ctx.userId),
        q.categoryId ? { categoryId: String(q.categoryId) } : {},
        q.contactId ? { contactId: String(q.contactId) } : {},
        q.conversationId ? { conversationId: String(q.conversationId) } : {},
        number
          ? { number: Number(number) }
          : text
            ? { $or: [{ subject: re }, { 'customer.name': re }, { 'customer.email': re }] }
            : {},
      ],
    };
    const count = (v: TicketView) =>
      t.support_tickets.countDocuments(this.viewFilter(v, ctx.userId) as never);
    const [rows, answer, mine, free, late, open] = await Promise.all([
      t.support_tickets
        .find(filter as never, {
          // What is due first comes first, while there is something to do.
          sort: view === 'done' || view === 'all' || text ? { updatedAt: -1, _id: 1 } : { dueAt: 1, _id: 1 }, // prettier-ignore
          skip: from,
          limit: PAGE + 1,
        })
        .toArray(),
      count('answer'),
      count('mine'),
      count('free'),
      count('late'),
      count('open'),
    ]);
    return {
      tickets: rows.slice(0, PAGE).map((r) => this.row(r)),
      counts: { answer, mine, free, late, open },
      next: rows.length > PAGE ? String(from + PAGE) : null,
    };
  }

  private async doc(tenantId: string, id: string) {
    const d = await this.db.for(tenantId).support_tickets.findOne({ _id: id });
    if (!d) throw notFound('Ticket');
    return d;
  }

  private async messages(d: SupportTicketDoc, forCustomer: boolean): Promise<TicketMessage[]> {
    const t = this.db.for(d.tenantId);
    const rows = await t.support_ticket_messages
      .find(
        {
          ticketId: d._id,
          ...(forCustomer ? { kind: { $in: ['customer', 'team'] as const } } : {}),
        } as never,
        { sort: { at: 1, _id: 1 }, limit: 1000 },
      )
      .toArray();
    const ids = rows.flatMap((r) => r.files);
    const [files, urls] = await Promise.all([
      ids.length ? t.attachments.find({ _id: { $in: ids } }).toArray() : [],
      this.attachments.stableSignedUrls(d.tenantId, ids),
    ]);
    const file = new Map(
      files.map((f): [string, TicketFile] => [
        f._id,
        {
          id: f._id,
          name: f.fileName,
          mimeType: f.mimeType,
          size: f.storedBytes ?? f.sizeBytes,
          url: urls.get(f._id)?.url ?? null,
        },
      ]),
    );
    return rows.map((r) => ({
      id: r._id,
      kind: r.kind,
      name: r.name,
      text: r.text,
      files: r.files.flatMap((id) => file.get(id) ?? []),
      at: r.at.toISOString(),
      ...(forCustomer ? {} : { problem: r.problem }),
    }));
  }

  async ticket(ctx: TenantContext, id: string): Promise<Ticket> {
    const d = await this.doc(ctx.tenantId, id);
    const others = d.contactId
      ? await this.db
          .for(ctx.tenantId)
          .support_tickets.find(
            { contactId: d.contactId, _id: { $ne: d._id } },
            { sort: { createdAt: -1 }, limit: 10 },
          )
          .toArray()
      : [];
    return {
      ...this.row(d),
      messages: await this.messages(d, false),
      contactId: d.contactId,
      guess: d.guess,
      conversationId: d.conversationId,
      resolution: d.resolution,
      solvedAt: d.solvedAt?.toISOString() ?? null,
      url: this.link(d),
      others: others.map((o) => ({
        id: o._id,
        number: o.number,
        subject: o.subject,
        status: o.status,
      })),
    };
  }

  // ─── writing ────────────────────────────────────────────────────────────

  private async say(
    d: SupportTicketDoc,
    m: Pick<TicketMessageDoc, 'kind' | 'text'> & Actor & Partial<TicketMessageDoc>,
  ): Promise<TicketMessageDoc | null> {
    try {
      return await this.db.for(d.tenantId).support_ticket_messages.insertOne({
        ticketId: d._id,
        key: randomUUID(),
        files: [],
        problem: null,
        at: new Date(),
        ...m,
      });
    } catch (e) {
      if (dupKey(e)) return null;
      throw e;
    }
  }
  private event(d: SupportTicketDoc, who: Actor, text: string) {
    return this.say(d, { kind: 'event', text, ...who });
  }
  private tellHooks(d: SupportTicketDoc, type: 'ticket_made' | 'ticket_changed') {
    this.bus.emit({ tenantId: d.tenantId, type, contactId: '', recordId: d._id });
  }
  private due(desk: SupportDeskDoc, p: TicketPriority, from: Date) {
    const h = desk.settings.due[p];
    return {
      reply: new Date(from.getTime() + h.reply * HOUR),
      solve: new Date(from.getTime() + h.solve * HOUR),
    };
  }

  private async open(
    desk: SupportDeskDoc,
    v: {
      key: string;
      customer: SupportTicketDoc['customer'];
      subject: string;
      text: string;
      categoryId: string | null;
      priority: TicketPriority;
      assigneeId: string | null;
      personId: string | null;
      contact: { id: string; guess: boolean } | null;
      conversationId: string | null;
      source: SupportTicketDoc['source'];
      /** null: the customer wrote it themselves. */
      by: Actor | null;
    },
  ): Promise<SupportTicketDoc> {
    const t = this.db.for(desk.tenantId);
    const now = new Date();
    const due = this.due(desk, v.priority, now);
    const next = await t.support_desks.findOneAndUpdate(
      { _id: desk._id },
      { $inc: { lastNumber: 1 } },
      { returnDocument: 'after' },
    );
    const category = desk.settings.categories.find((c) => c.id === v.categoryId);
    const holders = await this.access.holders(desk.tenantId, 'support');
    const owner = v.assigneeId ?? category?.ownerId ?? null;
    const d = await t.support_tickets.insertOne({
      key: v.key,
      number: next!.lastNumber,
      subject: v.subject,
      status: 'new',
      priority: v.priority,
      categoryId: category?.id ?? null,
      // Somebody who left does not get new ones.
      assigneeId: owner && holders.includes(owner) ? owner : null,
      customer: v.customer,
      personId: v.personId,
      contactId: v.contact?.id ?? null,
      guess: v.contact?.guess ?? false,
      conversationId: v.conversationId,
      source: v.source,
      replyDueAt: due.reply,
      dueAt: due.solve,
      firstDueAt: due.reply,
      firstReplyAt: null,
      lateToldAt: null,
      escalated: null,
      resolution: '',
      solvedAt: null,
      solvedBy: null,
      reopened: 0,
      closesAt: null,
      createdAt: now,
      updatedAt: now,
    });
    await this.say(d, { kind: 'customer', text: v.text, by: null, name: v.customer.name, at: now });
    if (v.by) await this.event(d, v.by, 'made this ticket');
    await this.customers.note(d.tenantId, d.contactId, `Ticket ${d.number}: ${d.subject}`);
    this.tellHooks(d, 'ticket_made');
    await this.changed(d.tenantId, d._id);
    return d;
  }

  private async tellTeam(
    d: SupportTicketDoc,
    actorId: string,
    does: string,
    preview: string,
    to?: string[],
  ) {
    const all = to ?? (d.assigneeId ? [d.assigneeId] : await this.access.holders(d.tenantId, 'support')); // prettier-ignore
    const userIds = all.filter((x) => x !== actorId);
    if (!userIds.length) return;
    const name = actorId === 'customer' ? d.customer.name : actorId === 'late' ? 'SampConnect' : await this.nameOf(d.tenantId, actorId); // prettier-ignore
    await this.notifications.notifyBusiness(d.tenantId, {
      userIds,
      actorId,
      client: { name, does },
      target: `support:${d._id}`,
      title: `${name} ${does}`,
      preview,
    });
  }
  /** To the customer: in their chat with the business, or by email. Why it did not work, or null. */
  private tellCustomer(d: SupportTicketDoc, key: string, title: string, text: string) {
    return this.customers.tell(d.tenantId, d, {
      key: `ticket:${d._id}:${key}`,
      title,
      text,
      link: this.link(d),
      button: 'Open the ticket',
      eyebrow: 'Support',
      about: `ticket ${d.number} was opened`,
    });
  }

  async create(ctx: TenantContext, body: unknown): Promise<Ticket> {
    const v = parse(TicketInputSchema, body);
    await this.assertPeople(ctx.tenantId, [v.assigneeId]);
    const t = this.db.for(ctx.tenantId);
    let contact = v.contactId ? await t.crm_contacts.findOne({ _id: v.contactId }) : null;
    let personId: string | null = null;
    if (v.conversationId) {
      const c = await t.external_conversations.findOne({ _id: v.conversationId });
      if (!c) throw notFound('Conversation');
      contact ??= await t.crm_contacts.findOne({ inboxClientId: c.clientId });
      const account = await t.external_accounts.findOne({
        provider: 'sampconnect',
        clientId: c.clientId,
      });
      personId = account?.externalUserId ?? null;
    } else if (contact?.inboxClientId) {
      const account = await t.external_accounts.findOne({
        provider: 'sampconnect',
        clientId: contact.inboxClientId,
      });
      personId = account?.externalUserId ?? null;
    }
    const customer = {
      name: v.name,
      email: v.email || (contact?.emails[0] ?? ''),
      phone: v.phone || (contact?.phones[0] ?? ''),
    };
    const known = contact
      ? { id: contact._id, guess: false }
      : customer.email || customer.phone
        ? await this.customers.contactFor(ctx.tenantId, null, customer, ctx.userId, 'manual')
        : null;
    const desk = await this.deskOf(ctx.tenantId);
    const d = await this.open(desk, {
      key: randomUUID(),
      customer,
      subject: v.subject,
      text: v.text,
      categoryId: v.categoryId,
      priority: v.priority,
      assigneeId: v.assigneeId,
      personId,
      // The team typed it and knows who it is.
      contact: known && { id: known.id, guess: false },
      conversationId: v.conversationId,
      source: v.conversationId ? 'inbox' : 'team',
      by: { by: ctx.userId, name: await this.nameOf(ctx.tenantId, ctx.userId) },
    });
    if (d.assigneeId)
      await this.tellTeam(d, ctx.userId, `gave you ticket ${d.number}`, d.subject, [d.assigneeId]);
    if (v.tell && (personId || customer.email)) {
      const why = await this.tellCustomer(d, 'made', `Ticket ${d.number}: ${d.subject}`, 'We wrote your question down and work on it. You can follow it and write to us with this link.'); // prettier-ignore
      if (why)
        await this.event(d, { by: null, name: 'SampConnect' }, `The customer was not told: ${why}`);
    }
    return this.ticket(ctx, d._id);
  }

  async patch(ctx: TenantContext, id: string, body: unknown): Promise<Ticket> {
    const p = parse(TicketPatchSchema, body);
    const cur = await this.doc(ctx.tenantId, id);
    await this.assertPeople(ctx.tenantId, [p.assigneeId]);
    const desk = await this.deskOf(ctx.tenantId);
    if (p.categoryId && !desk.settings.categories.some((c) => c.id === p.categoryId))
      throw notFound('Category');
    const who = { by: ctx.userId, name: await this.nameOf(ctx.tenantId, ctx.userId) };
    const now = new Date();
    const set: Partial<SupportTicketDoc> = { updatedAt: now };
    const said: string[] = [];
    if (p.subject && p.subject !== cur.subject) {
      set.subject = p.subject;
      said.push(`changed the subject to “${p.subject}”`);
    }
    if (p.priority && p.priority !== cur.priority) {
      const due = this.due(desk, p.priority, cur.createdAt);
      Object.assign(set, {
        priority: p.priority,
        dueAt: due.solve,
        ...(cur.firstReplyAt ? {} : { replyDueAt: due.reply, firstDueAt: due.reply }),
        lateToldAt: null,
      });
      said.push(`set the priority to ${TICKET_PRIORITY_LABELS[p.priority].toLowerCase()}`);
    }
    if (p.dueAt && p.dueAt !== cur.dueAt.toISOString()) {
      set.dueAt = new Date(p.dueAt);
      set.lateToldAt = null;
      said.push(`changed the time to solve it to ${p.dueAt.slice(0, 16).replace('T', ' ')} UTC`);
    }
    if (p.categoryId !== undefined && p.categoryId !== cur.categoryId) {
      set.categoryId = p.categoryId;
      const c = desk.settings.categories.find((x) => x.id === p.categoryId);
      said.push(c ? `moved it to “${c.name}”` : 'took it out of its category');
    }
    if (p.assigneeId !== undefined && p.assigneeId !== cur.assigneeId) {
      set.assigneeId = p.assigneeId;
      said.push(
        p.assigneeId === ctx.userId
          ? 'took it'
          : p.assigneeId
            ? `gave it to ${await this.nameOf(ctx.tenantId, p.assigneeId)}`
            : 'gave it back to everybody',
      );
    }
    if (p.resolution !== undefined) set.resolution = p.resolution;
    const status = p.status && p.status !== cur.status ? p.status : null;
    if (status) {
      Object.assign(set, this.statusSet(desk, cur, status, ctx.userId, now));
      said.push(`changed it to “${TICKET_STATUS_LABELS[status]}”`);
    }
    // Two people at once: the second one sees what the first did.
    const d = await this.db
      .for(ctx.tenantId)
      .support_tickets.findOneAndUpdate(
        { _id: id, updatedAt: cur.updatedAt },
        { $set: set },
        { returnDocument: 'after' },
      );
    if (!d) throw new AppError('CONFLICT', 'Somebody just changed this ticket. Look again.');
    for (const text of said) await this.event(d, who, text);
    if (set.assigneeId && set.assigneeId !== ctx.userId)
      await this.tellTeam(d, ctx.userId, `gave you ticket ${d.number}`, d.subject, [
        set.assigneeId,
      ]);
    if (status === 'solved') await this.solved(d);
    this.tellHooks(d, 'ticket_changed');
    await this.changed(ctx.tenantId, id);
    return this.ticket(ctx, id);
  }

  private statusSet(
    desk: SupportDeskDoc,
    cur: SupportTicketDoc,
    status: TicketStatus,
    by: string,
    now: Date,
  ): Partial<SupportTicketDoc> {
    const done = status === 'solved' || status === 'closed';
    const again = !done && (cur.status === 'solved' || cur.status === 'closed');
    return {
      status,
      ...(done
        ? {
            replyDueAt: null,
            solvedAt: cur.solvedAt ?? now,
            solvedBy: cur.solvedBy ?? by,
            closesAt: status === 'solved' ? new Date(now.getTime() + desk.settings.closeDays * DAY) : null, // prettier-ignore
          }
        : {}),
      ...(status === 'waiting' ? { replyDueAt: null } : {}),
      ...(again ? this.reopenSet(desk, cur, now) : {}),
    };
  }
  /** The time starts again; how long it took before is over. */
  private reopenSet(
    desk: SupportDeskDoc,
    cur: SupportTicketDoc,
    now: Date,
  ): Partial<SupportTicketDoc> {
    return {
      solvedAt: null,
      solvedBy: null,
      closesAt: null,
      lateToldAt: null,
      reopened: cur.reopened + 1,
      dueAt: this.due(desk, cur.priority, now).solve,
    };
  }

  /** Tells the customer, and later asks how it was when that is switched on. */
  private async solved(d: SupportTicketDoc) {
    const { closeDays } = (await this.deskOf(d.tenantId)).settings;
    const text = [
      d.resolution || 'We marked your ticket as solved.',
      `Is something still open? Write to us within ${closeDays} days with the link, and we go on.`,
    ].join('\n\n');
    const why = await this.tellCustomer(d, `solved:${d.reopened}`, `Solved: ${d.subject}`, text);
    if (why)
      await this.event(d, { by: null, name: 'SampConnect' }, `The customer was not told: ${why}`);
    const p = await this.db.for(d.tenantId).loyalty_programs.findOne({});
    if (p?.feedback.afterTicket && (await this.access.allows(d.tenantId, 'loyalty')))
      await this.feedback.plan(p, {
        about: 'ticket',
        refId: d._id,
        what: `Ticket ${d.number}: ${d.subject}`,
        contactId: d.contactId,
        personId: d.personId,
        customer: d.customer,
        staffId: d.solvedBy,
        over: d.solvedAt ?? new Date(),
      });
  }

  /** Files that were sent for this ticket and are in no message yet. */
  private async take(d: SupportTicketDoc, ids: string[]) {
    if (!ids.length) return;
    const t = this.db.for(d.tenantId);
    const mine = { _id: { $in: ids }, conversationId: scopeOf(d._id), status: 'ready' as const, deletedAt: null }; // prettier-ignore
    if ((await t.attachments.countDocuments(mine)) !== new Set(ids).size)
      throw new AppError('VALIDATION_FAILED', 'A file is not ready. Add it again.');
  }

  async reply(ctx: TenantContext, id: string, body: unknown): Promise<Ticket> {
    const v = parse(TicketReplySchema, body);
    const cur = await this.doc(ctx.tenantId, id);
    if (cur.status === 'closed')
      throw new AppError('CONFLICT', 'This ticket is closed. Open it again first.');
    await this.take(cur, v.files);
    const name = await this.nameOf(ctx.tenantId, ctx.userId);
    const m = await this.say(cur, { kind: 'team', key: v.key, text: v.text, files: v.files, by: ctx.userId, name }); // prettier-ignore
    if (!m) return this.ticket(ctx, id); // sent already
    const desk = await this.deskOf(ctx.tenantId);
    const now = new Date();
    const d = (await this.db.for(ctx.tenantId).support_tickets.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          ...this.statusSet(desk, cur, v.status, ctx.userId, now),
          replyDueAt: null,
          firstReplyAt: cur.firstReplyAt ?? now,
          // Whoever answers first has it.
          assigneeId: cur.assigneeId ?? ctx.userId,
          ...(v.status === 'solved' && v.text ? { resolution: v.text.slice(0, 2000) } : {}),
          updatedAt: now,
        },
      },
      { returnDocument: 'after' },
    ))!;
    if (v.status === 'solved') await this.solved(d);
    else {
      const more = v.files.length ? `${v.files.length === 1 ? 'A file is' : `${v.files.length} files are`} on the page of the ticket.` : ''; // prettier-ignore
      const problem = await this.tellCustomer(d, m._id, `An answer to: ${d.subject}`, [v.text, more].filter(Boolean).join('\n\n')); // prettier-ignore
      if (problem)
        await this.db
          .for(ctx.tenantId)
          .support_ticket_messages.updateOne({ _id: m._id }, { $set: { problem } });
    }
    this.tellHooks(d, 'ticket_changed');
    await this.changed(ctx.tenantId, id);
    return this.ticket(ctx, id);
  }

  async note(ctx: TenantContext, id: string, body: unknown): Promise<Ticket> {
    const v = parse(TicketReplySchema, body);
    const d = await this.doc(ctx.tenantId, id);
    await this.take(d, v.files);
    const name = await this.nameOf(ctx.tenantId, ctx.userId);
    await this.say(d, { kind: 'note', key: v.key, text: v.text, files: v.files, by: ctx.userId, name }); // prettier-ignore
    if (d.assigneeId)
      await this.tellTeam(d, ctx.userId, `wrote a note on ticket ${d.number}`, v.text, [d.assigneeId]); // prettier-ignore
    await this.changed(ctx.tenantId, id);
    return this.ticket(ctx, id);
  }

  async escalate(ctx: TenantContext, id: string, body: unknown): Promise<Ticket> {
    const v = parse(TicketEscalateSchema, body);
    await this.assertPeople(ctx.tenantId, [v.toId]);
    const cur = await this.doc(ctx.tenantId, id);
    if (!OPEN.includes(cur.status))
      throw new AppError('CONFLICT', 'This ticket is solved. Open it again first.');
    const now = new Date();
    const d = (await this.db.for(ctx.tenantId).support_tickets.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          escalated: { at: now, by: ctx.userId, note: v.note },
          assigneeId: v.toId,
          priority: cur.priority === 'urgent' ? 'urgent' : 'high',
          updatedAt: now,
        },
      },
      { returnDocument: 'after' },
    ))!;
    const who = { by: ctx.userId, name: await this.nameOf(ctx.tenantId, ctx.userId) };
    await this.event(d, who, `escalated it to ${await this.nameOf(ctx.tenantId, v.toId)}`);
    await this.say(d, { kind: 'note', text: v.note, ...who });
    await this.tellTeam(d, ctx.userId, `escalated ticket ${d.number} to you`, v.note, [v.toId]);
    this.tellHooks(d, 'ticket_changed');
    await this.changed(ctx.tenantId, id);
    return this.ticket(ctx, id);
  }

  async remove(ctx: TenantContext, id: string): Promise<{ deleted: true; number: number }> {
    if (!isBusinessManager(ctx)) throw forbidden('Only a Business manager can delete tickets.');
    const d = await this.doc(ctx.tenantId, id);
    const t = this.db.for(ctx.tenantId);
    for (const a of await t.attachments
      .find({ conversationId: scopeOf(id), deletedAt: null })
      .toArray())
      // prettier-ignore
      await this.attachments.erase(ctx.tenantId, a, ctx.userId);
    await t.support_ticket_messages.deleteMany({ ticketId: id });
    await t.support_tickets.deleteMany({ _id: id });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'support.ticket_deleted',
      target: { type: 'support_ticket', id },
      metadata: { number: d.number },
    });
    await this.changed(ctx.tenantId, id);
    return { deleted: true, number: d.number };
  }

  // ─── files ──────────────────────────────────────────────────────────────

  /** Bytes of a picture or PDF, checked by the security gate before anything is kept. */
  private async keep(d: SupportTicketDoc, req: Request, name: string): Promise<TicketFile> {
    const t = this.db.for(d.tenantId);
    if ((await t.attachments.countDocuments({ conversationId: scopeOf(d._id) })) >= MAX_FILES)
      throw new AppError('VALIDATION_FAILED', 'This ticket has too many files already.');
    const bytes = await readRawBody(req, TICKET_FILE_BYTES);
    if (!bytes.length) throw new AppError('VALIDATION_FAILED', 'This file is empty.');
    // What the bytes are, whatever the name and the browser say.
    const ending = realType(bytes).id;
    const mimeType = MIME[ending];
    if (!mimeType)
      throw new AppError('VALIDATION_FAILED', 'Send a picture (JPEG, PNG, WebP, GIF) or a PDF.');
    const base = name
      .replace(/[\p{Cc}\p{Cf}/\\:*?"<>|]/gu, '')
      .replace(/\.[^.]*$/, '')
      .trim()
      .slice(0, 80);
    // Counted for the owner of the workspace: a customer has no storage here.
    const owner = await t.memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } });
    const uploaderId = owner?.userId ?? 'customer';
    await this.quota.assertCanStore(d.tenantId, uploaderId, bytes.length);
    const a = await this.attachments.ingest(
      d.tenantId,
      {
        conversationId: scopeOf(d._id),
        uploaderId,
        fileName: `${base || 'file'}.${ending}`,
        mimeType,
        recording: null,
        durationMs: null,
        callId: null,
      },
      Readable.from(bytes),
    );
    return { id: a._id, name: a.fileName, mimeType, size: bytes.length, url: null };
  }
  async addFile(ctx: TenantContext, id: string, req: Request, name: string) {
    return this.keep(await this.doc(ctx.tenantId, id), req, name);
  }

  // ─── the customer ───────────────────────────────────────────────────────

  /** The open support page of a business. */
  async page(slug: string): Promise<SupportDeskDoc> {
    const d = /^[a-z0-9-]{3,40}$/.test(slug)
      ? await this.db.unscoped.support_desks.findOne({ slug })
      : null;
    if (!d?.settings.on || !(await this.access.allows(d.tenantId, 'support')))
      throw notFound('Support page');
    return d;
  }

  async send(slug: string, body: unknown, ip: string, ctx: TenantContext | null) {
    await this.limits.consume('ticket_send', ip);
    const desk = await this.page(slug);
    if (!desk.settings.tickets) throw forbidden('This page takes no questions.');
    const v = parse(SendTicketSchema, body);
    // A program filled in what people can't see. It is told that all is well.
    if (v.website) return { sent: true as const, link: null };
    if (!v.email && !ctx) throw new AppError('VALIDATION_FAILED', 'Enter your email');
    const t = this.db.for(desk.tenantId);
    const have = await t.support_tickets.findOne({ key: v.key });
    if (have) return { sent: true as const, link: this.link(have) };
    const personId = ctx ? await this.reach.personOf(ctx) : null;
    const customer = {
      name: v.name,
      email: v.email || (personId ? await this.reach.emailOf(personId) : ''),
      phone: v.phone,
    };
    const contact = await this.customers.contactFor(desk.tenantId, personId, customer, null, 'website'); // prettier-ignore
    let d: SupportTicketDoc;
    try {
      d = await this.open(desk, {
        key: v.key,
        customer,
        subject: v.subject,
        text: v.text,
        categoryId: v.categoryId,
        priority: 'normal',
        assigneeId: null,
        personId,
        contact,
        conversationId: null,
        source: 'page',
        by: null,
      });
    } catch (e) {
      const first = dupKey(e) ? await t.support_tickets.findOne({ key: v.key }) : null;
      if (first) return { sent: true as const, link: this.link(first) };
      throw e;
    }
    await this.tellTeam(d, 'customer', `sent ticket ${d.number}`, d.subject);
    const why = await this.tellCustomer(d, 'made', `We got your question: ${d.subject}`, `Your ticket has the number ${d.number}. We answer you here; you can follow it and add to it with this link.`); // prettier-ignore
    if (why)
      await this.event(d, { by: null, name: 'SampConnect' }, `The customer was not told: ${why}`);
    return { sent: true as const, link: this.link(d) };
  }

  /** Somebody lost the link: it goes to the address of the ticket, never on the screen. */
  async find(slug: string, body: unknown, ip: string): Promise<{ sent: true }> {
    await this.limits.consume('ticket_find', ip);
    const desk = await this.page(slug);
    const email = String((body as { email?: unknown } | null)?.email ?? '')
      .trim()
      .toLowerCase()
      .slice(0, 254);
    const rows = email.includes('@')
      ? await this.db
          .for(desk.tenantId)
          .support_tickets.find(
            { 'customer.email': email, status: { $in: [...OPEN, 'solved'] } },
            { sort: { updatedAt: -1 }, limit: 3 },
          )
          .toArray()
      : [];
    // Not waited for, so the time it takes says nothing about whether there is a ticket.
    void (async () => {
      for (const d of rows)
        await this.customers.tell(
          d.tenantId,
          { personId: null, customer: d.customer },
          {
            key: `ticket:${d._id}:find`,
            title: `Ticket ${d.number}: ${d.subject}`,
            text: 'Here is the link to your ticket again. If you did not ask for it, do nothing.',
            link: this.link(d),
            button: 'Open the ticket',
            eyebrow: 'Support',
            about: `ticket ${d.number} was opened`,
          },
        );
    })().catch((e) => this.log.warn(`find: ${String(e)}`));
    return { sent: true };
  }

  private async byToken(token: string): Promise<SupportTicketDoc> {
    const id = token.split('.')[0] ?? '';
    const want = Buffer.from(this.token(id));
    const got = Buffer.from(token);
    if (want.length !== got.length || !timingSafeEqual(want, got)) throw notFound('Ticket');
    const d = await this.db.unscoped.support_tickets.findOne({ _id: id });
    if (!d || !(await this.access.allows(d.tenantId, 'support'))) throw notFound('Ticket');
    return d;
  }

  private async forCustomer(d: SupportTicketDoc): Promise<PublicTicket> {
    const desk = await this.deskOf(d.tenantId);
    return {
      business: {
        ...(await this.customers.face(d.tenantId)),
        slug: desk.settings.on ? desk.slug : null,
      },
      color: desk.settings.color,
      number: d.number,
      subject: d.subject,
      status: d.status,
      name: d.customer.name,
      resolution: d.resolution,
      createdAt: d.createdAt.toISOString(),
      open: d.status !== 'closed',
      messages: await this.messages(d, true),
    };
  }
  async seen(token: string, ip: string) {
    await this.limits.consume('ticket_open', ip);
    return this.forCustomer(await this.byToken(token));
  }
  async customerFile(token: string, ip: string, req: Request, name: string) {
    await this.limits.consume('ticket_file', ip);
    const d = await this.byToken(token);
    if (d.status === 'closed') throw new AppError('CONFLICT', 'This ticket is closed.');
    return this.keep(d, req, name);
  }

  async customerReply(token: string, body: unknown, ip: string): Promise<PublicTicket> {
    await this.limits.consume('ticket_send', ip);
    const cur = await this.byToken(token);
    const v = parse(TicketReplySchema, body);
    if (cur.status === 'closed')
      throw new AppError('CONFLICT', 'This ticket is closed. Please send a new question.');
    await this.take(cur, v.files);
    const m = await this.say(cur, { kind: 'customer', key: v.key, text: v.text, files: v.files, by: null, name: cur.customer.name }); // prettier-ignore
    if (!m) return this.forCustomer(cur);
    const desk = await this.deskOf(cur.tenantId);
    const now = new Date();
    const again = cur.status === 'solved';
    const d = (await this.db.for(cur.tenantId).support_tickets.findOneAndUpdate(
      { _id: cur._id },
      {
        $set: {
          status: cur.status === 'new' ? 'new' : 'open',
          // Writing twice does not give the team more time.
          replyDueAt: cur.replyDueAt ?? this.due(desk, cur.priority, now).reply,
          ...(again ? this.reopenSet(desk, cur, now) : {}),
          ...(cur.replyDueAt ? {} : { lateToldAt: null }),
          updatedAt: now,
        },
      },
      { returnDocument: 'after' },
    ))!;
    if (again) await this.event(d, { by: null, name: cur.customer.name }, 'opened it again');
    await this.tellTeam(d, 'customer', `${again ? 'opened ticket' : 'answered on ticket'} ${d.number}${again ? ' again' : ''}`, v.text || 'Sent a file'); // prettier-ignore
    this.tellHooks(d, 'ticket_changed');
    await this.changed(d.tenantId, d._id);
    return this.forCustomer(d);
  }

  /** "It is solved, thank you." */
  async customerSolved(token: string, ip: string): Promise<PublicTicket> {
    await this.limits.consume('ticket_send', ip);
    const cur = await this.byToken(token);
    if (!OPEN.includes(cur.status)) return this.forCustomer(cur);
    const now = new Date();
    const desk = await this.deskOf(cur.tenantId);
    const d = (await this.db.for(cur.tenantId).support_tickets.findOneAndUpdate(
      { _id: cur._id },
      { $set: { ...this.statusSet(desk, cur, 'solved', cur.assigneeId ?? '', now), updatedAt: now } }, // prettier-ignore
      { returnDocument: 'after' },
    ))!;
    await this.event(d, { by: null, name: cur.customer.name }, 'said that it is solved');
    await this.tellTeam(d, 'customer', `said that ticket ${d.number} is solved`, d.subject);
    this.tellHooks(d, 'ticket_changed');
    await this.changed(d.tenantId, d._id);
    return this.forCustomer(d);
  }

  // ─── by the clock ───────────────────────────────────────────────────────

  async sweep(now = new Date()) {
    const late = await this.db.unscoped.support_tickets
      .find(
        {
          status: { $in: ['new', 'open'] },
          lateToldAt: null,
          $or: [{ dueAt: { $lt: now } }, { replyDueAt: { $lt: now, $ne: null } }],
        } as never,
        { limit: 500 },
      )
      .toArray();
    for (const x of late) {
      const took = await this.db
        .for(x.tenantId)
        .support_tickets.updateOne({ _id: x._id, lateToldAt: null }, { $set: { lateToldAt: now } });
      if (!took.modifiedCount || !(await this.access.allows(x.tenantId, 'support'))) continue;
      const { lateTo } = (await this.deskOf(x.tenantId)).settings;
      const holders = await this.access.holders(x.tenantId, 'support');
      const to = [x.assigneeId, lateTo].filter((p): p is string => !!p && holders.includes(p));
      const what = x.replyDueAt && x.replyDueAt < now ? 'needs an answer now' : 'should be solved by now'; // prettier-ignore
      await this.tellTeam(x, 'late', `says: ticket ${x.number} ${what}`, x.subject, to.length ? to : holders); // prettier-ignore
      await this.changed(x.tenantId, x._id);
    }
    const over = await this.db.unscoped.support_tickets
      .find({ closesAt: { $gt: new Date(0), $lte: now } }, { limit: 500 })
      .toArray();
    for (const x of over) {
      const r = await this.db
        .for(x.tenantId)
        .support_tickets.updateOne(
          { _id: x._id, status: 'solved', closesAt: x.closesAt },
          { $set: { status: 'closed', closesAt: null, updatedAt: now } },
        );
      if (!r.modifiedCount) continue;
      await this.event(x, { by: null, name: 'SampConnect' }, 'closed it');
      await this.changed(x.tenantId, x._id);
    }
  }
}
