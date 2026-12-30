import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import {
  MongoBulkWriteError,
  MongoServerError,
  type Collection,
  type Db,
  type Filter,
} from 'mongodb';
import {
  BroadcastAudienceSchema,
  BroadcastListSchema,
  SendBroadcastSchema,
  supportLine,
  type BroadcastAudience,
  type SupportBroadcastStatus,
  type SupportBroadcast,
  type SupportBroadcastPage,
  type SupportFile,
  type SupportLink,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { MONGO_DB } from '../database/database.module.js';
import { newId } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PanelStore, type PanelAccountDoc, type PanelPersonDoc } from './panel-store.js';
import {
  PanelSupportService,
  STAFF_PANEL,
  broadcastFiles,
  type SupportMessageDoc,
} from './panel-support.service.js';

interface BroadcastDoc {
  _id: string;
  clientId: string;
  panels: string[];
  text: string;
  file: SupportFile | null;
  link: SupportLink | null;
  by: string;
  status: SupportBroadcastStatus;
  total: number;
  reached: number;
  /** The last account that was looked at; the accounts are gone through by id. */
  cursor: string;
  /** Which server works on it, and until when nobody else does. */
  claim: string | null;
  claimedUntil: Date | null;
  at: Date;
  finishedAt: Date | null;
  withdrawnAt: Date | null;
}

const BATCH = 200;
const CLAIM_MS = 60_000;
const TICK_MS = 5_000;
/** A file added for a message that was not sent yet. */
const DRAFTS = broadcastFiles('new');

/** Who can open the chat with their panel's team, and did not leave SampConnect. */
const REACHED: Filter<PanelPersonDoc> = {
  mergedInto: null,
  deletedAt: null,
  state: { $in: ['listed', 'waiting', 'teen'] },
  $or: [{ audience: 'adult' }, { teenAccess: true }],
};
/** Rows that are there already are fine: this batch was begun before. */
const onlyTwice = (e: unknown) => {
  const all = e instanceof MongoBulkWriteError ? [e.writeErrors].flat() : null;
  if (!all?.length || all.some((x) => x.code !== 11000)) throw e;
};

/**
 * One message of a panel's team to all its members (docs/panel-network.md → To everybody). It is
 * written into every member's own chat with the team, a batch at a time. Every step can be done
 * twice, so a server that stops in the middle only means that another one goes on.
 */
@Injectable()
export class PanelBroadcastService implements OnModuleInit, OnApplicationShutdown {
  /** Told after each batch, for the browsers of these members (PanelAlertsService). */
  announced: (userIds: string[], broadcastId: string) => Promise<void> = async () => undefined;

  private readonly broadcasts: Collection<BroadcastDoc>;
  private timer: NodeJS.Timeout | null = null;
  private working: Promise<void> | null = null;

  constructor(
    @Inject(MONGO_DB) db: Db,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly store: PanelStore,
    private readonly support: PanelSupportService,
    private readonly network: NetworkTenant,
    private readonly audit: AuditService,
  ) {
    this.broadcasts = db.collection('panel_support_broadcasts');
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // begun by send() and withdraw()
    this.timer = setInterval(() => void this.poke(), TICK_MS);
    this.timer.unref();
  }
  async onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    await this.working;
  }

  // ─── MADP ───────────────────────────────────────────────────────────────────

  async audience(body: unknown): Promise<BroadcastAudience> {
    const { panels } = parse(BroadcastAudienceSchema, body);
    const rows = await this.store.accounts
      .aggregate<{ _id: string; n: number }>([
        { $match: { panel: { $in: panels, $ne: STAFF_PANEL } } },
        { $group: { _id: { panel: '$panel', personId: '$personId' } } },
        {
          $lookup: {
            from: 'panel_people',
            localField: '_id.personId',
            foreignField: '_id',
            as: 'person',
            pipeline: [{ $match: REACHED }, { $project: { _id: 1 } }],
          },
        },
        { $match: { 'person.0': { $exists: true } } },
        { $group: { _id: '$_id.panel', n: { $sum: 1 } } },
      ])
      .toArray();
    const by = Object.fromEntries(panels.map((p) => [p, rows.find((r) => r._id === p)?.n ?? 0]));
    return { panels: by, total: Object.values(by).reduce((a, n) => a + n, 0) };
  }

  addFile(name: unknown, bytes: Buffer): Promise<SupportFile> {
    return this.support.keepFile(DRAFTS, name, bytes);
  }

  async send(body: unknown, by: string): Promise<SupportBroadcast> {
    const req = parse(SendBroadcastSchema, body);
    const before = await this.broadcasts.findOne({ clientId: req.clientId });
    if (before) return this.dto(before);
    const known = await this.store.panels
      .find({ _id: { $in: req.panels, $ne: STAFF_PANEL } }, { projection: { _id: 1 } })
      .toArray();
    if (known.length !== req.panels.length)
      throw new AppError('VALIDATION_FAILED', 'One of these panels is not connected');
    const { total } = await this.audience({ panels: req.panels });
    if (!total) throw new AppError('VALIDATION_FAILED', 'Nobody would get this message');
    const _id = newId();
    let file: SupportFile | null = null;
    if (req.fileId) {
      const f = await this.support.files.findOneAndUpdate(
        { _id: req.fileId, chatId: DRAFTS, sentAt: null },
        { $set: { chatId: broadcastFiles(_id), sentAt: new Date() } },
        { projection: { bytes: 0 } },
      );
      if (!f) throw notFound('File');
      file = { fileId: f._id, name: f.name, size: f.size, mimeType: f.mimeType };
    }
    const doc: BroadcastDoc = {
      _id,
      clientId: req.clientId,
      panels: req.panels,
      text: req.text,
      file,
      link: req.link ?? null,
      by,
      status: 'sending',
      total,
      reached: 0,
      cursor: '',
      claim: null,
      claimedUntil: null,
      at: new Date(),
      finishedAt: null,
      withdrawnAt: null,
    };
    try {
      await this.broadcasts.insertOne(doc);
    } catch (e) {
      // Pressed twice.
      if (e instanceof MongoServerError && e.code === 11000)
        return this.dto((await this.broadcasts.findOne({ clientId: req.clientId }))!);
      throw e;
    }
    await this.record(by, 'support.broadcast', doc);
    void this.poke();
    return this.dto(doc);
  }

  async list(query: unknown): Promise<SupportBroadcastPage> {
    const q = parse(BroadcastListSchema, query);
    const where: Filter<BroadcastDoc> =
      q.panels === undefined ? {} : { panels: { $in: q.panels.split(',') } };
    const [rows, total] = await Promise.all([
      this.broadcasts
        .find(where)
        .sort({ at: -1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .toArray(),
      this.broadcasts.countDocuments(where),
    ]);
    return { items: rows.map((r) => this.dto(r)), total, page: q.page, limit: q.limit };
  }

  private async get(id: string): Promise<BroadcastDoc> {
    const b = await this.broadcasts.findOne({ _id: id });
    if (!b) throw notFound('Message');
    return b;
  }
  async one(id: string): Promise<SupportBroadcast> {
    return this.dto(await this.get(id));
  }
  async file(id: string) {
    const b = await this.get(id);
    if (!b.file) throw notFound('File');
    return this.support.file(broadcastFiles(id), b.file.fileId);
  }

  /** Takes it out of every chat, also while it is still going out. */
  async withdraw(id: string, by: string): Promise<SupportBroadcast> {
    const b = await this.get(id);
    if (b.status === 'withdrawing' || b.status === 'withdrawn') return this.dto(b);
    await this.broadcasts.updateOne(
      { _id: id, status: { $in: ['sending', 'sent'] } },
      { $set: { status: 'withdrawing', withdrawnAt: new Date() } },
    );
    await this.record(by, 'support.broadcast_withdrawn', b);
    void this.poke();
    return this.one(id);
  }

  private async record(by: string, action: string, b: BroadcastDoc) {
    await this.audit.record({
      tenantId: await this.network.id(),
      actorId: null,
      action: `panel_network.${action}`,
      target: { type: 'support_broadcast', id: b._id },
      metadata: { by, panels: b.panels.join(','), total: b.total },
    });
  }

  private dto(b: BroadcastDoc): SupportBroadcast {
    return {
      broadcastId: b._id,
      panels: b.panels,
      text: b.text,
      file: b.file,
      link: b.link,
      status: b.status,
      total: b.total,
      reached: b.reached,
      by: b.by,
      at: b.at.toISOString(),
      finishedAt: b.finishedAt?.toISOString() ?? null,
      withdrawnAt: b.withdrawnAt?.toISOString() ?? null,
    };
  }

  // ─── the work ───────────────────────────────────────────────────────────────

  /** Does what there is to do, one after the other. Resolves when nothing is left for this server. */
  poke(): Promise<void> {
    this.working ??= runJob('panel.broadcasts', () => this.work()).finally(() => {
      this.working = null;
    });
    return this.working;
  }

  private async work() {
    for (;;) {
      const now = new Date();
      const claim = randomUUID();
      const b = await this.broadcasts.findOneAndUpdate(
        {
          status: { $in: ['sending', 'withdrawing'] },
          $or: [{ claimedUntil: null }, { claimedUntil: { $lt: now } }],
        },
        { $set: { claim, claimedUntil: new Date(now.getTime() + CLAIM_MS) } },
        { sort: { at: 1 }, returnDocument: 'after' },
      );
      if (!b) return;
      try {
        await (b.status === 'sending' ? this.deliver(b, claim) : this.takeBack(b, claim));
      } finally {
        await this.broadcasts.updateOne(
          { _id: b._id, claim },
          { $set: { claim: null, claimedUntil: null } },
        );
      }
    }
  }

  /** False when somebody withdrew it, or another server took over. */
  private async keep(b: BroadcastDoc, claim: string, set: Partial<BroadcastDoc>, reached = 0) {
    const r = await this.broadcasts.updateOne(
      { _id: b._id, claim, status: b.status },
      {
        $set: { claimedUntil: new Date(Date.now() + CLAIM_MS), ...set },
        ...(reached ? { $inc: { reached } } : {}),
      },
    );
    return r.matchedCount === 1;
  }

  private async deliver(b: BroadcastDoc, claim: string) {
    let { cursor } = b;
    for (;;) {
      const rows = await this.store.accounts
        .find({ _id: { $gt: cursor }, panel: { $in: b.panels, $ne: STAFF_PANEL } })
        .sort({ _id: 1 })
        .limit(BATCH)
        .toArray();
      if (!rows.length) {
        await this.keep(b, claim, { status: 'sent', finishedAt: new Date() });
        return;
      }
      const { accounts, users } = await this.recipients(rows);
      await this.write(b, accounts);
      cursor = rows.at(-1)!._id;
      if (!(await this.keep(b, claim, { cursor }, accounts.length))) return;
      if (users.length) await this.announced(users, b._id).catch(() => undefined);
    }
  }

  /** Of these accounts, the ones whose chat the member sees. */
  private async recipients(rows: PanelAccountDoc[]) {
    const people = await this.store.people
      .find({ ...REACHED, _id: { $in: rows.map((r) => r.personId) } })
      .project<{ _id: string; userId: string }>({ userId: 1 })
      .toArray();
    const all = await this.store.accounts
      .find({
        personId: { $in: people.map((p) => p._id) },
        panel: { $in: [...new Set(rows.map((r) => r.panel))] },
      })
      .sort({ panel: 1, linkedAt: 1 })
      .toArray();
    const shown = new Set((await this.support.onePerPanel(all)).map((a) => a._id));
    const accounts = rows.filter((r) => shown.has(r._id));
    const reached = new Set(accounts.map((a) => a.personId));
    return { accounts, users: people.filter((p) => reached.has(p._id)).map((p) => p.userId) };
  }

  private async write(b: BroadcastDoc, accounts: PanelAccountDoc[]) {
    if (!accounts.length) return;
    const at = new Date();
    const text = supportLine({ text: b.text, file: b.file }).slice(0, 160);
    await this.support.messages
      .insertMany(
        accounts.map((a): SupportMessageDoc => ({
          _id: newId(),
          chatId: a._id,
          from: 'team',
          by: b.by,
          clientId: `b:${b._id}`,
          text: b.text,
          file: b.file,
          ...(b.link ? { link: b.link } : {}),
          broadcastId: b._id,
          at,
        })),
        { ordered: false },
      )
      .catch(onlyTwice);
    await this.support.chats
      .bulkWrite(
        accounts.map((a) => ({
          updateOne: {
            // Counted once: a chat that has it already is not found, and is not made again either.
            filter: { _id: a._id, 'news.broadcastId': { $ne: b._id } },
            update: {
              $set: { news: { broadcastId: b._id, text, at } },
              $inc: { memberUnread: 1 },
              $setOnInsert: {
                panel: a.panel,
                state: 'open' as const,
                waiting: false,
                waitingSince: null,
                quiet: true,
                last: { from: 'team' as const, text, at },
                teamUnread: 0,
                memberSeenAt: null,
                teamSeenAt: null,
                createdAt: at,
              },
            },
            upsert: true,
          },
        })),
        { ordered: false },
      )
      .catch(onlyTwice);
  }

  private async takeBack(b: BroadcastDoc, claim: string) {
    const { messages, chats, files } = this.support;
    for (;;) {
      const rows = await messages
        .find({ broadcastId: b._id })
        .project<{ _id: string; chatId: string; at: Date }>({ chatId: 1, at: 1 })
        .limit(BATCH)
        .toArray();
      if (!rows.length) break;
      const ids = rows.map((r) => r.chatId);
      await messages.deleteMany({ _id: { $in: rows.map((r) => r._id) } });
      await chats.bulkWrite(
        rows.map((r) => ({
          updateOne: {
            filter: {
              _id: r.chatId,
              memberUnread: { $gt: 0 },
              $or: [{ memberSeenAt: null }, { memberSeenAt: { $lt: r.at } }],
            },
            update: { $inc: { memberUnread: -1 } },
          },
        })),
        { ordered: false },
      );
      await chats.updateMany(
        { _id: { $in: ids }, 'news.broadcastId': b._id },
        { $set: { news: null } },
      );
      // Chats with nothing else in them: as they were before, or with what an older one said.
      const quiet = await chats.find({ _id: { $in: ids }, quiet: true }).toArray();
      for (const c of quiet) {
        const [m] = await messages.find({ chatId: c._id }).sort({ _id: -1 }).limit(1).toArray();
        if (m)
          await chats.updateOne(
            { _id: c._id, quiet: true },
            { $set: { last: { from: m.from, text: supportLine(m).slice(0, 160), at: m.at } } },
          );
        else await chats.deleteOne({ _id: c._id, quiet: true });
      }
      if (!(await this.keep(b, claim, {}))) return;
    }
    await files.deleteMany({ chatId: broadcastFiles(b._id) });
    await this.keep(b, claim, { status: 'withdrawn' });
  }
}
