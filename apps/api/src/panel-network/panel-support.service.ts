import { Inject, Injectable } from '@nestjs/common';
import { MongoServerError, type Collection, type Db, type Filter } from 'mongodb';
import {
  PANEL_MAX_FILE_BYTES,
  SUPPORT_LATE_HOURS,
  SendSupportSchema,
  SendTeamSupportSchema,
  SupportListSchema,
  SupportReactionSchema,
  SupportStateSchema,
  SupportVoteSchema,
  supportFileType,
  supportLine,
  supportTeamName,
  type AdminSupportChat,
  type AdminSupportPage,
  type AdminSupportThread,
  type SupportChat,
  type SupportExtra,
  type SupportFile,
  type SupportLink,
  type SupportMessage,
  type SupportPoll,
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
export interface SupportChatDoc {
  /** The account's id, `<panel>:<member id on the panel>`. */
  _id: string;
  panel: string;
  state: 'open' | 'closed';
  /** Written by the member and not answered since. */
  waiting: boolean;
  /** Since when, for who waits longest and what is late. */
  waitingSince?: Date | null;
  /** The admin of MADP who takes care of it, by MADP's id. */
  assignedTo?: string | null;
  last: { from: 'member' | 'team'; text: string; at: Date };
  /** The newest message to everybody. Apart from `last`, so a question stays what the team sees. */
  news?: { broadcastId: string; text: string; at: Date } | null;
  /** Only messages to everybody so far: MADP has nothing to do here. */
  quiet?: boolean;
  memberUnread: number;
  teamUnread: number;
  memberSeenAt: Date | null;
  teamSeenAt: Date | null;
  createdAt: Date;
}
export interface SupportMessageDoc {
  _id: string;
  chatId: string;
  from: 'member' | 'team';
  /** The MADP admin, for MADP's own eyes. The member sees the team's name. */
  by: string | null;
  clientId: string;
  text: string;
  file: SupportFile | null;
  at: Date;
  extra?: SupportExtra;
  poll?: SupportPoll;
  link?: SupportLink;
  replyTo?: SupportMessage['replyTo'];
  reactions?: SupportMessage['reactions'];
  /** Sent to everybody (PanelBroadcastService). */
  broadcastId?: string;
}
type Written = Pick<SupportMessageDoc, 'clientId' | 'text'> & {
  fileId?: string | null;
  extra?: SupportExtra | null;
  poll?: Omit<SupportPoll, 'chosen'> | null;
  replyTo?: string | null;
};
export interface SupportFileDoc {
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
export const STAFF_PANEL = 'madp';
/** Where the file of a message to everybody is kept, once for all chats. */
export const broadcastFiles = (id: string) => `b:${id}`;
const HOUR = 3_600_000;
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
  /** Told when the member opened the chat: its line in their bell is read too. */
  read: (userId: string) => void = () => undefined;

  readonly chats: Collection<SupportChatDoc>;
  readonly messages: Collection<SupportMessageDoc>;
  readonly files: Collection<SupportFileDoc>;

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
    return this.onePerPanel(rows);
  }

  /**
   * Somebody with two accounts on one panel has one chat there: the one already written in, or the
   * older account's. `rows` are sorted by when they were linked.
   */
  async onePerPanel(rows: PanelAccountDoc[]): Promise<PanelAccountDoc[]> {
    const key = (r: PanelAccountDoc) => `${r.personId}|${r.panel}`;
    const by = new Map<string, PanelAccountDoc[]>();
    for (const r of rows) by.set(key(r), [...(by.get(key(r)) ?? []), r]);
    const twice = [...by.values()].filter((x) => x.length > 1).flat();
    const used = new Set(
      twice.length
        ? (
            await this.chats
              .find({ _id: { $in: twice.map((r) => r._id) } }, { projection: { _id: 1 } })
              .toArray()
          ).map((c) => c._id)
        : [],
    );
    return [...by.values()].map((all) => all.findLast((r) => used.has(r._id)) ?? all[0]!);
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
    const last =
      c?.news && c.news.at > c.last.at
        ? { from: 'team' as const, text: c.news.text, at: c.news.at }
        : c?.last;
    return {
      panel,
      name: supportTeamName(panel),
      state: c?.state ?? 'open',
      unread: c?.memberUnread ?? 0,
      last: last ? { ...last, at: last.at.toISOString() } : null,
    };
  }

  /** Opening the chat reads it. */
  async open(ctx: TenantContext, panel: string, before?: string): Promise<SupportThread> {
    const a = await this.mineOn(ctx, panel);
    const c = await this.chats.findOne({ _id: a._id });
    const page = await this.page(a._id, before);
    if (c?.memberUnread && !before) {
      this.read(ctx.userId);
      await this.chats.updateOne(
        // Not what came in after this page was read.
        { _id: a._id, 'last.at': c.last.at, 'news.at': c.news?.at ?? null } as never,
        { $set: { memberUnread: 0, memberSeenAt: new Date() } },
      );
    }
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
    return this.keepFile(a._id, rawName, bytes);
  }

  async react(ctx: TenantContext, panel: string, messageId: string, body: unknown) {
    const a = await this.mineOn(ctx, panel);
    await this.rateLimit.consume('support_message', ctx.userId);
    return this.reaction(a._id, 'member', messageId, body);
  }

  async vote(ctx: TenantContext, panel: string, messageId: string, body: unknown) {
    const a = await this.mineOn(ctx, panel);
    await this.rateLimit.consume('support_message', ctx.userId);
    return this.answerPoll(a._id, 'member', messageId, body);
  }

  /** One file for a message, whoever adds it. */
  async keepFile(chatId: string, rawName: unknown, bytes: Buffer): Promise<SupportFile> {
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
      chatId,
      sentAt: null,
      createdAt: { $lt: new Date(Date.now() - 86_400_000) },
    });
    const doc: SupportFileDoc = {
      _id: newId(),
      chatId,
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
  async waitingFor(
    accountId: string,
  ): Promise<{ count: number; at: string; news: boolean } | null> {
    const c = await this.chats.findOne(
      { _id: accountId, memberUnread: { $gt: 0 } },
      { projection: { memberUnread: 1, last: 1, news: 1, quiet: 1 } },
    );
    if (!c) return null;
    // The newest is a message to everybody.
    const news = !!c.news && (!!c.quiet || c.news.at > c.last.at);
    const at = news && c.news ? c.news.at : c.last.at;
    return { count: c.memberUnread, at: at.toISOString(), news };
  }

  // ─── MADP ───────────────────────────────────────────────────────────────────

  async adminList(query: unknown): Promise<AdminSupportPage> {
    const q = parse(SupportListSchema, query);
    const panels = q.panels?.split(',').filter((p) => /^[a-z0-9-]{2,40}$/.test(p));
    const teens = await this.store.closedTeens();
    const base: Filter<SupportChatDoc> = {
      _id: { $nin: teens },
      ...(q.panels !== undefined ? { panel: { $in: panels } } : {}),
      ...(q.assignedTo ? { assignedTo: q.assignedTo === 'none' ? null : q.assignedTo } : {}),
      // A chat with nothing but messages to everybody is only found by name, to write to somebody first.
      ...(q.q ? {} : { quiet: { $ne: true } }),
    };
    const late = new Date(Date.now() - SUPPORT_LATE_HOURS * HOUR);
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
        : s === 'late'
          ? { ...base, state: 'open', waiting: true, waitingSince: { $lte: late } }
          : s === 'all'
            ? base
            : { ...base, state: s as 'open' | 'closed' };
    const longest = q.state === 'waiting' || q.state === 'late';
    const [rows, waiting, tooLong, open, closed] = await Promise.all([
      this.chats
        .find(where(q.state))
        // Who waits longest comes first; everywhere else the newest.
        .sort(longest ? { waitingSince: 1, _id: 1 } : { 'last.at': -1, _id: 1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .toArray(),
      ...(['waiting', 'late', 'open', 'closed'] as const).map((s) =>
        this.chats.countDocuments(where(s)),
      ),
    ]);
    const counts = {
      waiting: waiting as number,
      late: tooLong as number,
      open: open as number,
      closed: closed as number,
    };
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
        waitingSince: c.waiting ? iso(c.waitingSince) : null,
        late:
          c.waiting &&
          !!c.waitingSince &&
          c.waitingSince.getTime() <= Date.now() - SUPPORT_LATE_HOURS * HOUR,
        assignedTo: c.assignedTo ?? null,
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
      messages: page.rows.map((m) => {
        const dto = this.message(m);
        return { ...dto, by: m.by, line: supportLine(dto) };
      }),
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

  async adminAddFile(id: string, rawName: unknown, bytes: Buffer): Promise<SupportFile> {
    return this.keepFile((await this.chat(id))._id, rawName, bytes);
  }
  async adminReact(id: string, messageId: string, body: unknown) {
    return this.reaction((await this.chat(id))._id, 'team', messageId, body);
  }
  async adminVote(id: string, messageId: string, body: unknown) {
    return this.answerPoll((await this.chat(id))._id, 'team', messageId, body);
  }

  /** Solved or open again, and who takes care of it. */
  async adminState(
    id: string,
    body: unknown,
    by: string,
  ): Promise<{ state: 'open' | 'closed'; assignedTo: string | null }> {
    const { state, assignedTo } = parse(SupportStateSchema, body);
    const c = await this.chat(id);
    await this.chats.updateOne(
      { _id: id },
      {
        $set: {
          ...(state ? { state } : {}),
          ...(state === 'closed' ? { waiting: false, waitingSince: null } : {}),
          ...(assignedTo !== undefined ? { assignedTo } : {}),
        },
      },
    );
    if (state) await this.record(by, `support.${state}`, id);
    if (assignedTo !== undefined) await this.record(by, 'support.assigned', id);
    return {
      state: state ?? c.state,
      assignedTo: assignedTo === undefined ? (c.assignedTo ?? null) : assignedTo,
    };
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
    return {
      messageId: m._id,
      from: m.from,
      text: m.text,
      file: m.file,
      at: m.at.toISOString(),
      ...(m.extra ? { extra: m.extra } : {}),
      ...(m.poll ? { poll: m.poll } : {}),
      ...(m.link ? { link: m.link } : {}),
      ...(m.replyTo ? { replyTo: m.replyTo } : {}),
      ...(m.reactions ? { reactions: m.reactions } : {}),
    };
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

  async file(chatId: string, fileId: string) {
    let f = await this.files.findOne({ _id: fileId, chatId });
    if (!f) {
      // The file of a message to everybody, for the chats that message is in.
      const m = await this.messages.findOne({
        chatId,
        'file.fileId': fileId,
        broadcastId: { $exists: true },
      });
      if (m) f = await this.files.findOne({ _id: fileId, chatId: broadcastFiles(m.broadcastId!) });
    }
    if (!f) throw notFound('File');
    // The driver gives a Binary back.
    return { ...f, bytes: Buffer.from((f.bytes as unknown as { buffer: Uint8Array }).buffer) };
  }

  private async reaction(
    chatId: string,
    side: 'member' | 'team',
    messageId: string,
    body: unknown,
  ): Promise<SupportMessage> {
    const { emoji } = parse(SupportReactionSchema, body);
    const field = `reactions.${side}`;
    const m = await this.messages.findOneAndUpdate(
      { _id: messageId, chatId },
      emoji ? { $set: { [field]: emoji } } : { $unset: { [field]: '' } },
      { returnDocument: 'after' },
    );
    if (!m) throw notFound('Message');
    return this.message(m);
  }

  /** Only who was asked answers. The team hears of it like of a message. */
  private async answerPoll(
    chatId: string,
    side: 'member' | 'team',
    messageId: string,
    body: unknown,
  ): Promise<SupportMessage> {
    const { options } = parse(SupportVoteSchema, body);
    const m = await this.messages.findOne({ _id: messageId, chatId });
    if (!m?.poll) throw notFound('Poll');
    if (m.from === side) throw forbidden('The other side answers this one');
    const chosen = [...new Set(options)].sort();
    if (chosen.some((n) => n >= m.poll!.options.length) || (!m.poll.multiple && chosen.length > 1))
      throw new AppError('VALIDATION_FAILED', 'Choose one of the answers');
    const first = !m.poll.chosen.length && chosen.length > 0;
    await this.messages.updateOne({ _id: messageId }, { $set: { 'poll.chosen': chosen } });
    if (first) {
      const at = new Date();
      const text = `📊 ${chosen.map((n) => m.poll!.options[n]).join(', ')}`.slice(0, 160);
      await this.chats.updateOne(
        { _id: chatId },
        {
          $set: {
            last: { from: side, text, at },
            // the team's answer to a poll is an answer
            ...(side === 'team' ? { waiting: false, waitingSince: null } : {}),
          },
          $inc: { [side === 'member' ? 'teamUnread' : 'memberUnread']: 1 },
        },
      );
    }
    return this.message({ ...m, poll: { ...m.poll, chosen } });
  }

  private async write(
    chatId: string,
    panel: string,
    from: 'member' | 'team',
    by: string | null,
    req: Written,
    state: 'open' | 'closed' = 'open',
  ): Promise<SupportMessageDoc> {
    const again = await this.messages.findOne({ chatId, from, clientId: req.clientId });
    if (again) return again;
    const answers = req.replyTo ? await this.messages.findOne({ _id: req.replyTo, chatId }) : null;
    if (req.replyTo && !answers) throw notFound('Message');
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
      ...(req.extra ? { extra: req.extra } : {}),
      ...(req.poll ? { poll: { ...req.poll, chosen: [] } } : {}),
      ...(answers
        ? {
            replyTo: {
              messageId: answers._id,
              from: answers.from,
              text: supportLine(answers).slice(0, 120),
            },
          }
        : {}),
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
    const was = await this.chats.findOneAndUpdate(
      { _id: chatId },
      {
        $set: {
          panel,
          state,
          waiting: from === 'member',
          quiet: false,
          last: { from, text: supportLine(doc).slice(0, 160), at },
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
      { upsert: true, projection: { waiting: 1 } },
    );
    // Several messages in a row: they wait since the first one.
    if (from === 'team' || !was?.waiting)
      await this.chats.updateOne(
        { _id: chatId },
        { $set: { waitingSince: from === 'member' ? at : null } },
      );
    if (from === 'team') this.answered(chatId);
    return doc;
  }
}
