import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { MongoServerError, type Db, type Filter } from 'mongodb';
import {
  ChatPrefsSchema,
  CreateReminderRequestSchema,
  DEFAULT_CHAT_PREFS,
  ListRemindersQuerySchema,
  MAX_REMINDERS_PER_USER,
  REMINDER_MAX_LEAD_MS,
  REMINDER_MIN_LEAD_MS,
  UpdateReminderRequestSchema,
  type ChatPrefs,
  type Message,
  type Reminder,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { MONGO_DB } from '../database/database.module.js';
import type { MessageDoc, ReminderDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { toMessage } from '../messages/message.mapper.js';
import { NotificationsService, previewOf } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { runJob } from '../health/jobs.js';

const SWEEP_MS = 10_000;
/** A claim older than this is treated as abandoned (the replica died mid-fire). */
const CLAIM_STALE_MS = 2 * 60_000;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LINK_RE = 'https?://|www\\.[^\\s]+\\.[a-z]{2,}';

export function toReminder(d: ReminderDoc): Reminder {
  return {
    reminderId: d._id,
    clientReminderId: d.clientReminderId,
    messageId: d.messageId,
    conversationId: d.conversationId,
    remindAt: d.remindAt.toISOString(),
    note: d.note,
    preview: d.preview,
    // The short "firing" claim is an implementation detail; clients see it as scheduled.
    status: d.status === 'firing' ? 'scheduled' : d.status,
    firedAt: d.firedAt?.toISOString() ?? null,
    cardMessageId: d.cardMessageId,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}

/**
 * Archived Chats settings and "Remind me" reminders
 * (docs/chat-spaces.md). Archive and restore themselves live in ConversationsService, next to the
 * data they change.
 */
@Injectable()
export class ChatSpacesService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('ChatSpaces');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly rawDb: Db,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call fireDue() directly
    this.timer = setInterval(
      () => void runJob('chat-spaces.fireDue', () => this.fireDue()),
      SWEEP_MS,
    );
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------- Chat settings ----------

  async prefs(ctx: TenantContext): Promise<ChatPrefs> {
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { chatPrefs: 1 } });
    if (!u) throw notFound('User');
    return { ...DEFAULT_CHAT_PREFS, ...(u.chatPrefs ?? {}) };
  }

  async setPrefs(ctx: TenantContext, body: unknown): Promise<ChatPrefs> {
    const next = parse(ChatPrefsSchema, body);
    // Set only the fields sent: an older app that knows only keepArchived keeps showFilters.
    const $set: Record<string, boolean> = { 'chatPrefs.keepArchived': next.keepArchived };
    if (next.showFilters !== undefined) $set['chatPrefs.showFilters'] = next.showFilters;
    await this.db.for(ctx.tenantId).users.updateOne({ _id: ctx.userId }, { $set });
    const prefs = await this.prefs(ctx);
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'chat-prefs:changed', prefs);
    return prefs;
  }

  // ---------- Reminders ----------

  private checkRemindAt(iso: string): Date {
    const at = new Date(iso);
    const lead = at.getTime() - Date.now();
    if (lead < REMINDER_MIN_LEAD_MS)
      throw new AppError('VALIDATION_FAILED', 'Pick a time in the future');
    if (lead > REMINDER_MAX_LEAD_MS)
      throw new AppError('VALIDATION_FAILED', 'Reminders can be up to two years ahead');
    return at;
  }

  private emit(tenantId: string, d: ReminderDoc) {
    this.realtime.toUser(tenantId, d.userId, 'reminder:updated', toReminder(d));
  }

  async createReminder(ctx: TenantContext, body: unknown): Promise<Reminder> {
    const req = parse(CreateReminderRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const existing = await t.reminders.findOne({
      userId: ctx.userId,
      clientReminderId: req.clientReminderId,
    });
    if (existing) return toReminder(existing);
    const m = await t.messages.findOne({ _id: req.messageId });
    if (!m) throw notFound('Message');
    // Not readable looks like not found, so private ids do not leak.
    await this.conversations.authorize(ctx, m.conversationId, 'conversation.read');
    if (m.deletedAt) throw new AppError('CONFLICT', 'Message was deleted');
    const remindAt = this.checkRemindAt(req.remindAt);
    const pending = await t.reminders.countDocuments({
      userId: ctx.userId,
      status: { $in: ['scheduled', 'firing'] },
    });
    if (pending >= MAX_REMINDERS_PER_USER)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can have up to ${MAX_REMINDERS_PER_USER} reminders waiting`,
      );
    const now = new Date();
    let d: ReminderDoc;
    try {
      d = await t.reminders.insertOne({
        userId: ctx.userId,
        clientReminderId: req.clientReminderId,
        messageId: m._id,
        conversationId: m.conversationId,
        remindAt,
        note: req.note || null,
        preview: previewOf(m) || 'Message',
        status: 'scheduled',
        claimedAt: null,
        firedAt: null,
        cardMessageId: null,
        createdAt: now,
        updatedAt: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const raced = await t.reminders.findOne({
          userId: ctx.userId,
          clientReminderId: req.clientReminderId,
        });
        if (raced) return toReminder(raced);
      }
      throw e;
    }
    this.emit(ctx.tenantId, d);
    return toReminder(d);
  }

  async listReminders(ctx: TenantContext, query: unknown): Promise<{ items: Reminder[] }> {
    const q = parse(ListRemindersQuerySchema, query);
    const status =
      q.status === 'all'
        ? { $in: ['scheduled', 'firing', 'fired'] as ReminderDoc['status'][] }
        : q.status === 'scheduled'
          ? { $in: ['scheduled', 'firing'] as ReminderDoc['status'][] }
          : 'fired';
    const rows = await this.db
      .for(ctx.tenantId)
      .reminders.find(
        { userId: ctx.userId, status, ...(q.messageId ? { messageId: q.messageId } : {}) } as never,
        { sort: q.status === 'fired' ? { firedAt: -1 } : { remindAt: 1 }, limit: 500 },
      )
      .toArray();
    return { items: rows.map(toReminder) };
  }

  /** Move a reminder; a fired one is scheduled again (snooze). */
  async updateReminder(ctx: TenantContext, id: string, body: unknown): Promise<Reminder> {
    const { remindAt } = parse(UpdateReminderRequestSchema, body);
    const at = this.checkRemindAt(remindAt);
    const t = this.db.for(ctx.tenantId);
    const d = await t.reminders.findOneAndUpdate(
      { _id: id, userId: ctx.userId, status: { $in: ['scheduled', 'fired'] } },
      {
        $set: {
          remindAt: at,
          status: 'scheduled',
          firedAt: null,
          cardMessageId: null,
          claimedAt: null,
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );
    if (!d) {
      const cur = await t.reminders.findOne({ _id: id, userId: ctx.userId });
      if (!cur) throw notFound('Reminder');
      throw new AppError('CONFLICT', 'That reminder is being sent right now');
    }
    this.emit(ctx.tenantId, d);
    return toReminder(d);
  }

  /** Cancel (or clear a fired one). Idempotent. */
  async cancelReminder(ctx: TenantContext, id: string): Promise<Reminder> {
    const t = this.db.for(ctx.tenantId);
    const cur = await t.reminders.findOne({ _id: id, userId: ctx.userId });
    if (!cur) throw notFound('Reminder');
    if (cur.status === 'cancelled') return toReminder(cur);
    const d = await t.reminders.findOneAndUpdate(
      { _id: id, userId: ctx.userId, status: { $in: ['scheduled', 'fired'] } },
      { $set: { status: 'cancelled', updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!d) throw new AppError('CONFLICT', 'That reminder is being sent right now');
    this.emit(ctx.tenantId, d);
    return toReminder(d);
  }

  /**
   * Fires due reminders across all tenants: posts a reminder card in the person's Personal
   * Space (it syncs to every device like any message) and notifies them. A claim makes sure
   * only one replica fires each reminder; a stale claim is retried.
   */
  async fireDue(now = new Date()): Promise<number> {
    const col = this.rawDb.collection<ReminderDoc>('reminders');
    let fired = 0;
    for (let i = 0; i < 200; i++) {
      const claim = await col.findOneAndUpdate(
        {
          $or: [
            { status: 'scheduled', remindAt: { $lte: now } },
            { status: 'firing', claimedAt: { $lt: new Date(now.getTime() - CLAIM_STALE_MS) } },
          ],
        },
        { $set: { status: 'firing', claimedAt: new Date() } },
        { sort: { remindAt: 1 }, returnDocument: 'after' },
      );
      if (!claim) break;
      try {
        await this.fire(claim);
        fired++;
      } catch (e) {
        this.log.warn(`reminder ${claim._id} failed: ${String(e)}`);
        // Leave it claimed: it is retried once the claim is stale.
      }
    }
    return fired;
  }

  private async fire(r: ReminderDoc) {
    const t = this.db.for(r.tenantId);
    const user = await t.users.findOne({ _id: r.userId });
    if (!user || user.status !== 'active') {
      await t.reminders.updateOne(
        { _id: r._id },
        { $set: { status: 'cancelled', updatedAt: new Date() } },
      );
      return;
    }
    const done = await t.reminders.findOneAndUpdate(
      { _id: r._id, status: 'firing' },
      {
        $set: {
          status: 'fired',
          firedAt: new Date(),
          claimedAt: null,
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );
    if (done) this.emit(r.tenantId, done);
    await this.notifications.notifyReminder(
      r.tenantId,
      { _id: r.messageId, conversationId: r.conversationId },
      r.userId,
      r.note ? `${r.note} · ${r.preview}` : r.preview,
    );
  }
}
