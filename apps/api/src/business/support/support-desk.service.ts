import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  NEW_BOT_STATE,
  isOpenNow,
  runBot,
  type BotFacts,
  type BotFlow,
  type BotInput,
  type BotReply,
  type BotRun,
} from '@sampledge/contracts';
import { InboxService } from '../../client-inbox/inbox.service.js';
import { preview } from '../../client-inbox/mappers.js';
import { AppError } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import { ProviderError, type InboundMessage } from '../../connectors/adapters/index.js';
import type {
  ChatbotDoc,
  ChatbotSessionDoc,
  ConnectorDoc,
  ExternalConversationDoc,
} from '../../database/documents.js';
import { TenantDb, newId } from '../../database/tenant-db.js';
import { runJob } from '../../health/jobs.js';
import { withLock } from '../../redis/lock.js';
import { REDIS } from '../../redis/redis.module.js';
import { BusinessReachService } from '../reach/business-reach.service.js';
import { BusinessAccessService } from '../business-access.service.js';
import { AutomationBus } from '../marketing/automation.bus.js';
import { clientSubjectId } from '../marketing/subject-id.js';

/** A chat nobody answers is closed after this long; the next message starts a new one. */
const QUIET_MS = 24 * 3_600_000;
const SWEEP_MS = 30_000;

export interface InboundOptions {
  /** They pressed this choice instead of writing. */
  optionId?: string;
  /** The website's own chatbot; left out = the one that answers on SampConnect. */
  botId?: string | null;
  visitor?: ExternalConversationDoc['visitor'];
  signedIn: boolean;
  personName: string | null;
  /** The chatbot's first message was on their screen before they wrote. */
  greeted?: boolean;
}

interface Ready {
  bot: ChatbotDoc;
  flow: BotFlow;
  version: number;
}

/**
 * Live support (docs/chatbot.md): everything people write on SampConnect or a website comes
 * through here. The chatbot answers while it can; then the Business Inbox team has it.
 */
@Injectable()
export class SupportDesk implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('SupportDesk');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly inbox: InboxService,
    private readonly reach: BusinessReachService,
    private readonly access: BusinessAccessService,
    private readonly automation: AutomationBus,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    this.reach.onInbound((connector, m, optionId) =>
      this.inbound(connector, m, {
        ...(optionId ? { optionId } : {}),
        signedIn: true,
        personName: m.from.displayName,
      }),
    );
    if (this.cfg.NODE_ENV === 'test') return;
    const sweep = async () => {
      const ok = await this.redis.set('lock:support:sweep', '1', 'PX', SWEEP_MS - 1000, 'NX');
      if (ok === 'OK') await this.sweep();
    };
    this.timer = setInterval(() => void runJob('support.sweep', sweep), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** One thread at a time, on every API instance. */
  locked<T>(connectorId: string, threadId: string, fn: () => Promise<T>): Promise<T> {
    return withLock(this.redis, `lock:support:${connectorId}:${threadId}`, fn, {
      ttlMs: 20_000,
      waitMs: 10_000,
    });
  }

  // ─── what the chatbot knows ─────────────────────────────────────────────

  /** The published chatbot for a channel, when it may answer now. */
  async ready(tenantId: string, botId?: string | null, version?: number): Promise<Ready | null> {
    if (botId === null) return null;
    const t = this.db.for(tenantId);
    const bot = await t.chatbots.findOne(botId ? { _id: botId } : { onSampConnect: true });
    if (!bot || bot.status !== 'live' || !bot.version) return null;
    if (!(await this.access.allows(tenantId, 'chatbot'))) return null;
    const v = version ?? bot.version;
    const doc = await t.chatbot_versions.findOne({ botId: bot._id, version: v });
    return doc ? { bot, flow: doc.flow, version: v } : null;
  }

  async openNow(tenantId: string): Promise<boolean | null> {
    const p = await this.db
      .for(tenantId)
      .business_profiles.findOne({}, { projection: { hours: 1, timezone: 1 } });
    return isOpenNow(p ?? null);
  }

  /** Somebody of the team can answer now. */
  async online(tenantId: string): Promise<boolean> {
    const [open, free] = await Promise.all([
      this.openNow(tenantId),
      this.inbox.someoneFree(tenantId),
    ]);
    return open !== false && free;
  }

  private async facts(
    tenantId: string,
    who: Pick<InboundOptions, 'signedIn' | 'personName'>,
  ): Promise<BotFacts> {
    const [openNow, agentFree, businessName] = await Promise.all([
      this.openNow(tenantId),
      this.inbox.someoneFree(tenantId),
      this.reach.businessName(tenantId),
    ]);
    return { ...who, openNow, agentFree, businessName };
  }

  /** What the chatbot says first, for a website that shows it before anybody wrote. */
  async welcome(tenantId: string, botId: string | null): Promise<BotReply[] | null> {
    const r = await this.ready(tenantId, botId);
    if (!r) return null;
    const facts = await this.facts(tenantId, { signedIn: false, personName: null });
    return runBot(r.flow, NEW_BOT_STATE, { type: 'start' }, facts).replies;
  }

  private wakeAt(flow: BotFlow, s: Pick<ChatbotSessionDoc, 'reminded'>, now: Date) {
    const first = flow.followUp && !s.reminded ? flow.followUp.afterMinutes * 60_000 : QUIET_MS;
    return new Date(now.getTime() + first);
  }

  private async startSession(
    connector: Pick<ConnectorDoc, '_id' | 'tenantId'>,
    threadId: string,
    r: Ready,
    first: BotRun | null,
  ): Promise<ChatbotSessionDoc> {
    const now = new Date();
    return this.db.for(connector.tenantId).chatbot_sessions.insertOne({
      botId: r.bot._id,
      version: r.version,
      connectorId: connector._id,
      threadId,
      conversationId: null,
      open: true,
      state: first?.state ?? NEW_BOT_STATE,
      greeting: first?.replies ?? [],
      outcome: 'open',
      visited: first?.visited ?? [],
      startedAt: now,
      lastAt: now,
      wakeAt: this.wakeAt(r.flow, { reminded: false }, now),
      reminded: false,
    });
  }

  // ─── what people write ──────────────────────────────────────────────────

  /** One message of a person. The chatbot answers it, or it waits for the team. */
  async inbound(
    connector: ConnectorDoc,
    m: InboundMessage,
    o: InboundOptions,
  ): Promise<string | null> {
    const { tenantId } = connector;
    const threadId = m.externalThreadId;
    return this.locked(connector._id, threadId, async () => {
      const t = this.db.for(tenantId);
      const [c, open] = await Promise.all([
        t.external_conversations.findOne({
          connectorId: connector._id,
          externalThreadId: threadId,
        }),
        t.chatbot_sessions.findOne({ connectorId: connector._id, threadId, open: true }),
      ]);
      const visitor = o.visitor ? { visitor: o.visitor } : {};
      // A person of the team has it: the chatbot stays out until it is finished.
      const withTeam =
        !!c && c.bot !== 'bot' && c.status !== 'resolved' && c.status !== 'closed' && !open;
      const r = open
        ? await this.ready(tenantId, open.botId, open.version)
        : withTeam
          ? null
          : await this.ready(tenantId, o.botId);
      if (!r) {
        if (open)
          await t.chatbot_sessions.updateOne(
            { _id: open._id },
            { $set: { open: false, outcome: 'human', wakeAt: null } },
          );
        return this.inbox.ingest(connector, m, visitor);
      }

      const id = await this.inbox.ingest(connector, m, { byBot: true, ...visitor });
      if (!id) return c?._id ?? null; // told us twice
      const facts = await this.facts(tenantId, o);
      let s = open;
      if (!s) {
        const greeting =
          !c && o.greeted ? runBot(r.flow, NEW_BOT_STATE, { type: 'start' }, facts) : null;
        s = await this.startSession(connector, threadId, r, greeting);
      }
      if (!s.conversationId) {
        // The greeting they answered belongs to the conversation, before their first words.
        const before = Date.now() - 1000 - s.greeting.length;
        for (const [i, g] of s.greeting.entries())
          await this.inbox.botSaid(tenantId, id, g, {
            key: `bot:${s._id}:hello:${i}`,
            at: new Date(Math.min(before + i, s.startedAt.getTime() + i)),
            state: 'sent',
          });
        await t.external_conversations.updateOne(
          { _id: id },
          {
            $set: {
              lastMessage: { direction: 'inbound', preview: preview(m.text), at: new Date() },
            },
          },
        );
      }
      const input: BotInput = o.optionId
        ? { type: 'option', optionId: o.optionId }
        : { type: 'text', text: m.text };
      await this.step(connector, id, s, r, input, facts, m.externalMessageId);
      if (o.optionId) {
        const now = await t.external_conversations.findOne(
          { _id: id },
          { projection: { clientId: 1 } },
        );
        if (now)
          this.automation.emit({
            tenantId,
            type: 'bot_option',
            contactId: clientSubjectId(now.clientId),
            provider: connector.provider,
            botId: r.bot._id,
            // The message of somebody who pressed a choice is the words on it.
            answer: m.text,
          });
      }
      return id;
    });
  }

  /** Runs the flow one step on: says what it says, and hands over or finishes when it does. */
  private async step(
    connector: Pick<ConnectorDoc, '_id' | 'tenantId' | 'provider'>,
    conversationId: string,
    s: ChatbotSessionDoc,
    r: Ready,
    input: BotInput,
    facts: BotFacts,
    key: string,
  ) {
    const { tenantId } = connector;
    const t = this.db.for(tenantId);
    const run = runBot(r.flow, s.state, input, facts);
    const now = new Date();
    await this.keepAnswers(tenantId, conversationId, s.state.answers, run.state.answers);
    await t.chatbot_sessions.updateOne(
      { _id: s._id },
      {
        $set: {
          conversationId,
          state: run.state,
          lastAt: now,
          visited: [...new Set([...s.visited, ...run.visited])],
          ...(run.outcome === 'waiting'
            ? { wakeAt: this.wakeAt(r.flow, s, now) }
            : {
                open: false,
                outcome: run.outcome === 'human' ? ('human' as const) : ('solved' as const),
                wakeAt: null,
              }),
        },
      },
    );
    await this.say(connector, conversationId, s.threadId, run.replies, key);
    if (run.outcome === 'human')
      await this.inbox.handover(tenantId, conversationId, { ...run.handover!, by: null });
    else if (run.outcome === 'done')
      await this.inbox.botFinished(tenantId, conversationId, 'solved');
  }

  private async say(
    connector: Pick<ConnectorDoc, '_id' | 'tenantId' | 'provider'>,
    conversationId: string,
    threadId: string,
    replies: BotReply[],
    key: string,
  ) {
    const { tenantId } = connector;
    const from = Date.now();
    for (const [i, r] of replies.entries()) {
      const web = connector.provider === 'website';
      const m = await this.inbox.botSaid(tenantId, conversationId, r, {
        key: `bot:${connector._id}:${key}:${i}`,
        at: new Date(from + i),
        state: web ? 'sent' : 'queued',
        // Sent right here, in order; the inbox queue only finishes what a crash left behind.
        retryAt: new Date(from + 20_000 + i),
      });
      if (web || m.deliveryState !== 'queued') continue;
      const set = (v: Record<string, unknown>) =>
        this.db
          .for(tenantId)
          .external_messages.updateOne(
            { _id: m._id, deliveryState: 'queued' },
            { $set: { nextAttemptAt: null, ...v } },
          );
      try {
        const externalMessageId = await this.reach.reply(tenantId, threadId, m._id, r.text, r);
        await set({ deliveryState: 'sent', externalMessageId, sentAt: new Date() });
      } catch (e) {
        if (e instanceof ProviderError && e.kind !== 'retry')
          await set({ deliveryState: 'failed', error: e.message.slice(0, 300) });
        else this.log.warn(`chatbot reply ${m._id} waits for the queue: ${(e as Error).message}`);
      }
    }
  }

  /** Name, email, phone and company they gave go to the client; nothing known is replaced. */
  private async keepAnswers(
    tenantId: string,
    conversationId: string,
    before: Record<string, string>,
    after: Record<string, string>,
  ) {
    const fresh = Object.fromEntries(Object.entries(after).filter(([k, v]) => before[k] !== v));
    if (!Object.keys(fresh).length) return;
    const t = this.db.for(tenantId);
    const c = await t.external_conversations.findOne({ _id: conversationId });
    if (c) await this.fillClient(tenantId, c, fresh);
  }

  /** `d.name` replaces "Website visitor"; other fields only fill gaps. */
  async fillClient(
    tenantId: string,
    c: ExternalConversationDoc,
    d: { name?: string; email?: string; phone?: string; company?: string },
  ) {
    const t = this.db.for(tenantId);
    const client = await t.client_profiles.findOne({ _id: c.clientId });
    if (!client) return;
    const web = c.provider === 'website';
    const set: Record<string, string> = {};
    if (d.name && web) set.name = d.name.slice(0, 120);
    if (d.email && (web || !client.email)) set.email = d.email.toLowerCase();
    if (d.phone && (web || !client.phone)) set.phone = d.phone;
    if (d.company && (web || !client.company)) set.company = d.company.slice(0, 120);
    if (!Object.keys(set).length) return;
    await t.client_profiles.updateOne(
      { _id: client._id },
      { $set: { ...set, updatedAt: new Date() } },
    );
    if (set.name) {
      await t.external_accounts.updateOne(
        { _id: c.accountId ?? '' },
        { $set: { displayName: set.name } },
      );
      if (c.subject.startsWith(`${client.name} `))
        await t.external_conversations.updateOne(
          { _id: c._id },
          { $set: { subject: `${set.name} ${c.subject.slice(client.name.length + 1)}` } },
        );
    }
  }

  // ─── opened from a link on SampConnect ──────────────────────────────────

  /** Somebody opened the chat with the business: the chatbot greets them once. */
  async greet(connector: ConnectorDoc, personId: string, personName: string): Promise<void> {
    const { tenantId } = connector;
    await this.locked(connector._id, personId, async () => {
      const t = this.db.for(tenantId);
      const [c, open, r] = await Promise.all([
        t.external_conversations.findOne({
          connectorId: connector._id,
          externalThreadId: personId,
        }),
        t.chatbot_sessions.findOne({ connectorId: connector._id, threadId: personId, open: true }),
        this.ready(tenantId),
      ]);
      const over = !c || c.status === 'resolved' || c.status === 'closed';
      if (!r || open || !over || (await this.reach.stoppedBy(tenantId, personId))) return;
      const facts = await this.facts(tenantId, { signedIn: true, personName });
      const run = runBot(r.flow, NEW_BOT_STATE, { type: 'start' }, facts);
      if (run.outcome !== 'waiting') return;
      const s = await this.startSession(connector, personId, r, run);
      for (const [i, g] of run.replies.entries())
        await this.reach.reply(tenantId, personId, `hello:${s._id}:${i}`, g.text, g);
    });
  }

  // ─── the team ───────────────────────────────────────────────────────────

  async takeOver(ctx: TenantContext, id: string) {
    const c = await this.inbox.mine(ctx, id);
    await this.locked(c.connectorId, c.externalThreadId, async () => {
      const now = await this.inbox.mine(ctx, id);
      if (now.bot !== 'bot')
        throw new AppError('CONFLICT', 'The chatbot is not answering this conversation any more');
      await this.inbox.handover(ctx.tenantId, id, {
        teamId: null,
        priority: 'normal',
        by: ctx.userId,
      });
    });
    return this.inbox.detail(ctx, id);
  }

  async handBack(ctx: TenantContext, id: string) {
    const c = await this.inbox.mine(ctx, id);
    const t = this.db.for(ctx.tenantId);
    await this.locked(c.connectorId, c.externalThreadId, async () => {
      if ((await this.inbox.mine(ctx, id)).bot === 'bot') return;
      const connector = await t.connectors.findOne({ _id: c.connectorId, deletedAt: null });
      let botId: string | null | undefined = null;
      if (c.provider === 'sampconnect') botId = undefined;
      else if (c.provider === 'website') {
        const v = await t.web_visitors.findOne({ threadId: c.externalThreadId });
        const w = v && (await t.web_widgets.findOne({ _id: v.widgetId }));
        botId = w?.settings.botId ?? null;
      }
      const r = await this.ready(ctx.tenantId, botId);
      if (!r || !connector)
        throw new AppError('CONFLICT', 'No chatbot is switched on for this channel');
      await this.inbox.backToBot(ctx, id);
      const client = await t.client_profiles.findOne({ _id: c.clientId });
      const s = await this.startSession(connector, c.externalThreadId, r, null);
      const facts = await this.facts(ctx.tenantId, {
        signedIn: c.provider === 'sampconnect',
        personName: c.provider === 'sampconnect' ? (client?.name ?? null) : null,
      });
      await this.step(connector, id, s, r, { type: 'start' }, facts, `back:${newId()}`);
    });
    return this.inbox.detail(ctx, id);
  }

  // ─── background ─────────────────────────────────────────────────────────

  /** One reminder to people who stopped answering; then the chat is closed. All tenants. */
  async sweep(now = new Date()) {
    const due = await this.db.unscoped.chatbot_sessions
      .find({ wakeAt: { $type: 'date', $lte: now } }, { limit: 200 })
      .toArray();
    for (const row of due)
      await this.wake(row, now).catch((e: Error) =>
        this.log.warn(`chatbot session ${row._id}: ${e.message}`),
      );
  }

  private wake(row: ChatbotSessionDoc, now: Date) {
    const t = this.db.for(row.tenantId);
    return this.locked(row.connectorId, row.threadId, async () => {
      const s = await t.chatbot_sessions.findOne({ _id: row._id, open: true });
      if (!s?.wakeAt || s.wakeAt > now) return;
      // They only looked at the greeting: never a chat.
      if (!s.conversationId) {
        await t.chatbot_sessions.deleteMany({ _id: s._id });
        return;
      }
      const [r, connector] = await Promise.all([
        this.ready(row.tenantId, s.botId, s.version),
        t.connectors.findOne({ _id: s.connectorId }),
      ]);
      if (r?.flow.followUp && connector && !s.reminded) {
        await t.chatbot_sessions.updateOne(
          { _id: s._id },
          { $set: { reminded: true, wakeAt: new Date(now.getTime() + QUIET_MS) } },
        );
        await this.say(
          connector,
          s.conversationId,
          s.threadId,
          [{ stepId: null, text: r.flow.followUp.text, links: [], options: [] }],
          `reminder:${s._id}`,
        );
        return;
      }
      await t.chatbot_sessions.updateOne(
        { _id: s._id },
        { $set: { open: false, outcome: 'left', wakeAt: null } },
      );
      await this.inbox.botFinished(row.tenantId, s.conversationId, 'left');
    });
  }
}
