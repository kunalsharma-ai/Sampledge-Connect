import { Inject, Injectable } from '@nestjs/common';
import { MongoServerError, type Collection, type Db, type Filter } from 'mongodb';
import {
  PANEL_MAX_FILE_BYTES,
  SendSupportSchema,
  SendTeamSupportSchema,
  SupportListSchema,
  SupportStateSchema,
  supportFileType,
  supportTeamName,
  type AdminSupportChat,
  type AdminSupportPage,
  type AdminSupportThread,
  type SupportChat,
  type SupportFile,
  type SupportMessage,
  type SupportThread,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { MONGO_DB } from '../database/database.module.js';
import { newId } from '../database/tenant-db.js';
import { sniff } from '../directory/profile.controller.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RateLimitService } from '../redis/redis.module.js';
import { PanelAccess } from './panel-access.js';
import { PanelStore, type PanelAccountDoc } from './panel-store.js';

/** One chat per panel account, so a merge of two people in MADP never mixes or loses one. */
interface SupportChatDoc {
  /** The account's id, `<panel>:<member id on the panel>`. */
  _id: string;
  panel: string;
  state: 'open' | 'closed';
  /** Written by the member and not answered since. */
  waiting: boolean;
  last: { from: 'member' | 'team'; text: string; at: Date };
  memberUnread: number;
  teamUnread: number;
  memberSeenAt: Date | null;
  teamSeenAt: Date | null;
  createdAt: Date;
}
interface SupportMessageDoc {
  _id: string;
  chatId: string;
  from: 'member' | 'team';
  /** The MADP admin, for MADP's own eyes. The member sees the team's name. */
  by: string | null;
  clientId: string;
  text: string;
  file: SupportFile | null;
  at: Date;
}
interface SupportFileDoc {
  _id: string;
  chatId: string;
  name: string;
  mimeType: string;
  size: number;
  bytes: Buffer;
  /** Null until it was sent with a message; what never was is cleaned up after a day. */
  sentAt: Date | null;
  createdAt: Date;
}

const PAGE = 40;
/** MADP's own team opens SampConnect as this panel: they are the ones who answer. */
const STAFF_PANEL = 'madp';
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

/**
 * Members ask, their panel's team answers from MADP (docs/panel-network.md → Support chat). It is
 * kept apart from the messages between people: no connection is needed, no other member is ever in
 * it, and it stays open for who has not joined and for teens who have access.
 */
@Injectable()
export class PanelSupportService {
  /** Told when the team wrote, so the member hears of it with the dashboard closed (PanelAlertsService). */
  answered: (accountId: string) => void = () => undefined;

  private readonly chats: Collection<SupportChatDoc>;
  private readonly messages: Collection<SupportMessageDoc>;
  private readonly files: Collection<SupportFileDoc>;

  constructor(
    @Inject(MONGO_DB) db: Db,
    private readonly store: PanelStore,
    private readonly access: PanelAccess,
    private readonly network: NetworkTenant,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
  ) {
    this.chats = db.collection('panel_support_chats');
    this.messages = db.collection('panel_support_messages');
    this.files = db.collection('panel_support_files');
  }

  // ─── the member ─────────────────────────────────────────────────────────────

  /** The member's accounts, one for each panel. */
  async mine(ctx: TenantContext): Promise<PanelAccountDoc[]> {
    const [settings, m] = await Promise.all([
      this.access.settings(),
      this.access.member(ctx.userId),
    ]);
    if (!m) throw notFound('Page');
    if (!settings.enabled || ['off', 'guardian', 'suspended'].includes(m.state))
      throw forbidden('SampConnect is not open for this account');
    const people = await this.store.people
      .find({ userId: ctx.userId, mergedInto: null }, { projection: { _id: 1 } })
      .toArray();
    const rows = await this.store.accounts
      .find({ personId: { $in: people.map((p) => p._id) }, panel: { $ne: STAFF_PANEL } })
      .sort({ panel: 1, linkedAt: 1 })
      .toArray();
    const used = new Set(
      (
        await this.chats
          .find({ _id: { $in: rows.map((r) => r._id) } }, { projection: { _id: 1 } })
          .toArray()
      ).map((c) => c._id),
    );
    // Two accounts on one panel: the one already written with, or the older.
    const by = new Map<string, PanelAccountDoc>();
    for (const r of rows) if (!by.has(r.panel) || used.has(r._id)) by.set(r.panel, r);
    return [...by.values()];
  }
  private async mineOn(ctx: TenantContext, panel: string): Promise<PanelAccountDoc> {
    const a = (await this.mine(ctx)).find((x) => x.panel === panel);
    if (!a) throw notFound('Chat');
    return a;
  }

  async list(ctx: TenantContext): Promise<SupportChat[]> {
    const accounts = await this.mine(ctx);
    const chats = new Map(
      (await this.chats.find({ _id: { $in: accounts.map((a) => a._id) } }).toArray()).map((c) => [
        c._id,
        c,
      ]),
    );
    return accounts.map((a) => this.forMember(a.panel, chats.get(a._id)));
  }

  private forMember(panel: string, c: SupportChatDoc | null | undefined): SupportChat {
    return {
      panel,
      name: supportTeamName(panel),
      state: c?.state ?? 'open',
      unread: c?.memberUnread ?? 0,
      last: c ? { ...c.last, at: c.last.at.toISOString() } : null,
    };
  }

  /** Opening the chat reads it. */
  async open(ctx: TenantContext, panel: string, before?: string): Promise<SupportThread> {
    const a = await this.mineOn(ctx, panel);
    const c = await this.chats.findOne({ _id: a._id });
    const page = await this.page(a._id, before);
    if (c?.memberUnread && !before)
      await this.chats.updateOne(
        // Not what came in after this page was read.
        { _id: a._id, 'last.at': c.last.at },
        { $set: { memberUnread: 0, memberSeenAt: new Date() } },
      );
    return {
      ...this.forMember(a.panel, c),
      seenAt: iso(c?.teamSeenAt),
      messages: page.rows.map((m) => this.message(m)),
      before: page.before,
    };
  }

  async send(ctx: TenantContext, panel: string, body: unknown): Promise<SupportMessage> {
    const req = parse(SendSupportSchema, body);
    const a = await this.mineOn(ctx, panel);
    await this.rateLimit.consume('support_message', ctx.userId);
    const m = await this.write(a._id, a.panel, 'member', null, req);
    return this.message(m);
  }

  /** One file for the next message: 1 MB at most, of a kind that can't run, already checked. */
  async addFile(
    ctx: TenantContext,
    panel: string,
    rawName: unknown,
    bytes: Buffer,
  ): Promise<SupportFile> {
    const a = await this.mineOn(ctx, panel);
    await this.rateLimit.consume('support_file', ctx.userId);
    if (!bytes.length || bytes.length > PANEL_MAX_FILE_BYTES)
      throw new AppError('VALIDATION_FAILED', 'Files can be up to 1 MB');
    const name =
      // eslint-disable-next-line no-control-regex
      String(rawName ?? '')
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069/\\]/g, '_')
        .trim()
        .slice(-120) || 'file';
    const mimeType = supportFileType(name);
    // A picture must be one, whatever its name says.
    if (!mimeType || (mimeType.startsWith('image/') && sniff(bytes) !== mimeType))
      throw new AppError('VALIDATION_FAILED', 'Use a picture, PDF, Word, Excel or text file');
    // What was added and never sent.
    await this.files.deleteMany({
      chatId: a._id,
      sentAt: null,
      createdAt: { $lt: new Date(Date.now() - 86_400_000) },
    });
    const doc: SupportFileDoc = {
      _id: newId(),
      chatId: a._id,
      name,
      mimeType,
      size: bytes.length,
      bytes,
      sentAt: null,
      createdAt: new Date(),
    };
    await this.files.insertOne(doc);
    return { fileId: doc._id, name, size: doc.size, mimeType };
  }

  async myFile(ctx: TenantContext, panel: string, fileId: string) {
    return this.file((await this.mineOn(ctx, panel))._id, fileId);
  }

  /** For the bell of the panel's dashboard: how many answers wait, and since when. */
  async waitingFor(accountId: string): Promise<{ count: number; at: string } | null> {
    const c = await this.chats.findOne(
      { _id: accountId, memberUnread: { $gt: 0 } },
      { projection: { memberUnread: 1, last: 1 } },
    );
    return c ? { count: c.memberUnread, at: c.last.at.toISOString() } : null;
  }

  // ─── MADP ───────────────────────────────────────────────────────────────────

  async adminList(query: unknown): Promise<AdminSupportPage> {
    const q = parse(SupportListSchema, query);
    const panels = q.panels?.split(',').filter((p) => /^[a-z0-9-]{2,40}$/.test(p));
    const teens = await this.store.closedTeens();
    const base: Filter<SupportChatDoc> = {
      _id: { $nin: teens },
      ...(q.panels !== undefined ? { panel: { $in: panels } } : {}),
    };
    if (q.q) {
      const people = await this.store.people
        .find(
          { displayName: { $regex: escapeRe(q.q), $options: 'i' } },
          { projection: { _id: 1 }, limit: 500 },
        )
        .toArray();
      const accounts = await this.store.accounts
        .find(
          { $or: [{ personId: { $in: people.map((p) => p._id) } }, { externalUserId: q.q }] },
          { projection: { _id: 1 } },
        )
        .toArray();
      base._id = { $in: accounts.map((a) => a._id), $nin: teens };
    }
    const where = (s: string): Filter<SupportChatDoc> =>
      s === 'waiting'
        ? { ...base, state: 'open', waiting: true }
        : s === 'all'
          ? base
          : { ...base, state: s as 'open' | 'closed' };
    const [rows, waiting, open, closed] = await Promise.all([
      this.chats
        .find(where(q.state))
        // Who waits longest comes first; everywhere else the newest.
        .sort({ 'last.at': q.state === 'waiting' ? 1 : -1, _id: 1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .toArray(),
      ...(['waiting', 'open', 'closed'] as const).map((s) => this.chats.countDocuments(where(s))),
    ]);
    const counts = { waiting: waiting as number, open: open as number, closed: closed as number };
    return {
      items: await this.forTeam(rows),
      total: q.state === 'all' ? counts.open + counts.closed : counts[q.state],
      page: q.page,
      limit: q.limit,
      counts,
    };
  }

  private async forTeam(rows: SupportChatDoc[]): Promise<AdminSupportChat[]> {
    const accounts = await this.store.accounts
      .find({ _id: { $in: rows.map((r) => r._id) } })
      .toArray();
    const people = await this.store.people
      .find({ _id: { $in: accounts.map((a) => a.personId) } })
      .toArray();
    const account = new Map(accounts.map((a) => [a._id, a]));
    const person = new Map(people.map((p) => [p._id, p]));
    return rows.map((c) => {
      const a = account.get(c._id);
      const p = a && person.get(a.personId);
      return {
        chatId: c._id,
        panel: c.panel,
        externalUserId: a?.externalUserId ?? c._id.slice(c.panel.length + 1),
        personId: a?.personId ?? '',
        displayName: p?.displayName ?? 'Member',
        state: c.state,
        waiting: c.waiting,
        unread: c.teamUnread,
        last: { ...c.last, at: c.last.at.toISOString() },
      };
    });
  }

  private async chat(id: string): Promise<SupportChatDoc> {
    const c = await this.chats.findOne({ _id: id });
    if (!c || (await this.store.closedTeens()).includes(id)) throw notFound('Chat');
    return c;
  }

  async adminOpen(id: string, before?: string): Promise<AdminSupportThread> {
    const c = await this.chat(id);
    const page = await this.page(id, before);
    if (c.teamUnread && !before)
      await this.chats.updateOne(
        { _id: id, 'last.at': c.last.at },
        { $set: { teamUnread: 0, teamSeenAt: new Date() } },
      );
    return {
      ...(await this.forTeam([c]))[0]!,
      seenAt: iso(c.memberSeenAt),
      messages: page.rows.map((m) => ({ ...this.message(m), by: m.by })),
      before: page.before,
    };
  }

  async adminReply(id: string, body: unknown, by: string): Promise<SupportMessage> {
    const req = parse(SendTeamSupportSchema, body);
    const c = await this.chat(id);
    const m = await this.write(id, c.panel, 'team', by, req, req.close ? 'closed' : 'open');
    await this.record(by, 'support.reply', id);
    return this.message(m);
  }

  async adminState(id: string, body: unknown, by: string): Promise<{ state: 'open' | 'closed' }> {
    const { state } = parse(SupportStateSchema, body);
    await this.chat(id);
    await this.chats.updateOne(
      { _id: id },
      { $set: { state, ...(state === 'closed' ? { waiting: false } : {}) } },
    );
    await this.record(by, `support.${state}`, id);
    return { state };
  }

  async adminFile(id: string, fileId: string) {
    return this.file((await this.chat(id))._id, fileId);
  }

  private async record(by: string, action: string, id: string) {
    await this.audit.record({
      tenantId: await this.network.id(),
      actorId: null,
      action: `panel_network.${action}`,
      target: { type: 'support_chat', id },
      metadata: { by },
    });
  }

  // ─── both ───────────────────────────────────────────────────────────────────

  private message(m: SupportMessageDoc): SupportMessage {
    return { messageId: m._id, from: m.from, text: m.text, file: m.file, at: m.at.toISOString() };
  }

  private async page(chatId: string, before?: string) {
    const rows = await this.messages
      .find({ chatId, ...(before ? { _id: { $lt: before } } : {}) })
      .sort({ _id: -1 })
      .limit(PAGE + 1)
      .toArray();
    const more = rows.length > PAGE;
    const shown = rows.slice(0, PAGE).reverse();
    return { rows: shown, before: more ? shown[0]!._id : null };
  }

  private async file(chatId: string, fileId: string) {
    const f = await this.files.findOne({ _id: fileId, chatId });
    if (!f) throw notFound('File');
    // The driver gives a Binary back.
    return { ...f, bytes: Buffer.from((f.bytes as unknown as { buffer: Uint8Array }).buffer) };
  }

  private async write(
    chatId: string,
    panel: string,
    from: 'member' | 'team',
    by: string | null,
    req: { clientId: string; text: string; fileId?: string | null },
    state: 'open' | 'closed' = 'open',
  ): Promise<SupportMessageDoc> {
    const again = await this.messages.findOne({ chatId, from, clientId: req.clientId });
    if (again) return again;
    let file: SupportFile | null = null;
    if (req.fileId) {
      const f = await this.files.findOneAndUpdate(
        { _id: req.fileId, chatId, sentAt: null },
        { $set: { sentAt: new Date() } },
        { projection: { bytes: 0 } },
      );
      if (!f) throw notFound('File');
      file = { fileId: f._id, name: f.name, size: f.size, mimeType: f.mimeType };
    }
    const at = new Date();
    const doc: SupportMessageDoc = {
      _id: newId(),
      chatId,
      from,
      by,
      clientId: req.clientId,
      text: req.text,
      file,
      at,
    };
    try {
      await this.messages.insertOne(doc);
    } catch (e) {
      // The same message a moment ago, from a second press.
      if (e instanceof MongoServerError && e.code === 11000)
        return (await this.messages.findOne({ chatId, from, clientId: req.clientId }))!;
      throw e;
    }
    const mine = from === 'member' ? 'memberUnread' : 'teamUnread';
    const theirs = from === 'member' ? 'teamUnread' : 'memberUnread';
    await this.chats.updateOne(
      { _id: chatId },
      {
        $set: {
          panel,
          state,
          waiting: from === 'member',
          last: { from, text: (req.text || `📎 ${file?.name}`).slice(0, 160), at },
          // Who answers has read what was there.
          [mine]: 0,
          [from === 'member' ? 'memberSeenAt' : 'teamSeenAt']: at,
        },
        $inc: { [theirs]: 1 },
        $setOnInsert: {
          createdAt: at,
          [from === 'member' ? 'teamSeenAt' : 'memberSeenAt']: null,
        },
      } as never,
      { upsert: true },
    );
    if (from === 'team') this.answered(chatId);
    return doc;
  }
}
