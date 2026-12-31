import { createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import argon2 from 'argon2';
import { MongoServerError, type Filter } from 'mongodb';
import {
  NETWORK_SOURCES,
  NETWORK_SOURCE_INFO,
  PressButtonSchema,
  SetBusinessAllowSchema,
  SetBusinessSubscriptionSchema,
  businessMessageOf,
  type BotReply,
  type BusinessButton,
  type BusinessMessage,
  type BusinessMessagePreferences,
  type BusinessPurpose,
  type NetworkAudienceRules,
  type NetworkReachOptions,
  type NetworkSource,
  type SkipReason,
} from '@sampledge/contracts';
import { ARGON2_OPTIONS } from '../../auth/auth.service.js';
import { BrandingService } from '../../branding/branding.service.js';
import { InboxService } from '../../client-inbox/inbox.service.js';
import { notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { newWebhookKey } from '../../connectors/connectors.service.js';
import { ProviderError, type InboundMessage } from '../../connectors/adapters/index.js';
import { ConversationsService } from '../../conversations/conversations.service.js';
import type {
  BusinessSubscriberDoc,
  ConnectorDoc,
  NetworkProfileDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { MessagesService } from '../../messages/messages.service.js';
import { ContactRules } from '../../network/contact-rules.js';
import { LinkedIdentity } from '../../network/linked-identity.js';
import { NetworkTenant } from '../../network/network-tenant.js';
import { STOP_RE } from '../marketing/stop-words.js';
import { DEFAULT_DAILY_MESSAGES } from '../business-access.service.js';
import { BusinessChatBus, type BusinessChatEvent } from './business-chat.bus.js';

const BATCH = 1000;
const ASK_AGAIN_MS = 90 * 86_400_000;
/** How a person of the network is called in reports until they write to the business. */
export const NETWORK_MEMBER = 'SampConnect member';

/** What Broadcasts wants to know about its recipients. */
export type ReachEvent = { businessId: string; userId: string } & (
  | { type: 'replied'; name: string }
  | { type: 'answered'; messageId: string; label: string; name: string }
  | { type: 'done'; messageId: string }
  | { type: 'seen'; upTo: number; read: boolean }
  | { type: 'allowed' }
  | { type: 'declined' }
  | { type: 'stopped' }
);

export interface GateResult {
  why: SkipReason | null;
  /** Offers: they never answered and have something to do with the business, so they may be asked. */
  askable: boolean;
  /** They were asked lately and have not answered. */
  waiting: boolean;
}

const uuidOf = (s: string) => {
  const h = createHash('sha256').update(s).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const chunks = <T>(list: T[]) =>
  Array.from({ length: Math.ceil(list.length / BATCH) }, (_, i) =>
    list.slice(i * BATCH, (i + 1) * BATCH),
  );
/** Shown to every signed-in person: the only answers of a profile an audience may filter on. */
const OPEN = ['everyone', 'members'];

/**
 * SampConnect as a Broadcasts channel (docs/broadcasts.md → SampConnect): the business account of
 * a workspace, who of the network it may write to, and the chat with each of them. Everything
 * about people stays in the network tenant; the workspace only ever holds opaque ids and counts,
 * and the name of somebody who wrote to it.
 */
@Injectable()
export class BusinessReachService implements OnModuleInit {
  private readonly log = new Logger('BusinessReach');
  private listener: ((e: ReachEvent) => Promise<void>) | null = null;
  private inbound:
    ((connector: ConnectorDoc, m: InboundMessage, option?: string) => Promise<unknown>) | null =
    null;
  private readonly accounts = new Map<string, string>();

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly contacts: ContactRules,
    private readonly linked: LinkedIdentity,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly inbox: InboxService,
    private readonly bus: BusinessChatBus,
  ) {}

  onModuleInit() {
    this.bus.listen((e) => this.onChat(e));
  }

  listen(fn: (e: ReachEvent) => Promise<void>) {
    this.listener = fn;
  }
  /** Who takes what people write: the support desk, with its chatbot (docs/chatbot.md). */
  onInbound(fn: NonNullable<BusinessReachService['inbound']>) {
    this.inbound = fn;
  }
  private async tell(e: ReachEvent) {
    await this.listener?.(e);
  }

  // ─── the business account ───────────────────────────────────────────────

  async businessName(tenantId: string) {
    const [profile, tenant] = await Promise.all([
      this.db.for(tenantId).business_profiles.findOne({}, { projection: { name: 1 } }),
      this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } }),
    ]);
    return (profile?.name || tenant?.name || 'Business').slice(0, 120);
  }

  /** The account people see as the sender. Made once; nobody can sign in to it. */
  async account(tenantId: string): Promise<string> {
    const hit = this.accounts.get(tenantId);
    if (hit) return hit;
    const net = await this.network.scoped();
    const email = `business-${tenantId}@business.sampledge.invalid`.toLowerCase();
    let user = await net.users.findOne({ email });
    if (!user) {
      const { workspaceId } = await this.network.get();
      try {
        user = await net.users.insertOne({
          email,
          passwordHash: await argon2.hash(randomBytes(32).toString('base64url'), ARGON2_OPTIONS),
          displayName: await this.businessName(tenantId),
          title: 'Business account',
          status: 'active',
          businessOf: tenantId,
          createdAt: new Date(),
        });
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        user = (await net.users.findOne({ email }))!;
      }
      await net.memberships.updateOne(
        { userId: user._id, workspaceId },
        {
          $setOnInsert: {
            userId: user._id,
            workspaceId,
            role: 'guest',
            createdAt: new Date(),
          } as never,
        },
        { upsert: true },
      );
    }
    this.accounts.set(tenantId, user._id);
    return user._id;
  }

  /** Name and logo of the account follow the business profile and branding; the inbox channel exists. */
  async refresh(tenantId: string) {
    const userId = await this.account(tenantId);
    const net = await this.network.scoped();
    const [name, tenant] = await Promise.all([
      this.businessName(tenantId),
      this.db.tenants.findOne({ _id: tenantId }, { projection: { branding: 1 } }),
    ]);
    await net.users.updateOne(
      { _id: userId },
      { $set: { displayName: name, linkedAvatarUrl: BrandingService.logoPath(tenant) } },
    );
    await net.conversations.updateMany(
      { 'business.businessId': tenantId, 'business.name': { $ne: name } } as never,
      { $set: { 'business.name': name } as never },
    );
    await this.connector(tenantId);
  }

  /** The channel of the Business Inbox that shows these chats. */
  async connector(tenantId: string): Promise<ConnectorDoc> {
    const t = this.db.for(tenantId);
    const found = await t.connectors.findOne({ provider: 'sampconnect', deletedAt: null });
    if (found) return found;
    return t.connectors.insertOne({
      provider: 'sampconnect',
      name: 'SampConnect',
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

  // ─── what the Console allows ────────────────────────────────────────────

  async policy(tenantId: string): Promise<{ dailyMessages: number | null; everyone: boolean }> {
    const t = await this.db.tenants.findOne(
      { _id: tenantId },
      { projection: { businessReach: 1 } },
    );
    return t?.businessReach ?? { dailyMessages: DEFAULT_DAILY_MESSAGES, everyone: false };
  }

  // ─── audiences ──────────────────────────────────────────────────────────

  /** The network account of a workspace member, or null when they have not opened it. */
  async networkId(tenantId: string, userId: string): Promise<string | null> {
    const net = await this.network.id();
    const ids = await this.linked.of({ tenantId, userId });
    return ids.find((i) => i.tenantId === net)?.userId ?? null;
  }

  private async myCommunities(me: string) {
    const net = await this.network.scoped();
    const rows = await net.community_members
      .find(
        { userId: me, status: 'active', role: { $in: ['owner', 'admin'] } },
        { projection: { communityId: 1 } },
      )
      .toArray();
    return net.communities
      .find(
        { _id: { $in: rows.map((r) => r.communityId) }, suspendedAt: null },
        { projection: { name: 1 }, sort: { name: 1 } },
      )
      .toArray();
  }

  private async source(
    tenantId: string,
    me: string | null,
    s: NetworkSource,
    rules: NetworkAudienceRules,
  ): Promise<string[]> {
    const net = await this.network.scoped();
    const profiles = async (f: Filter<NetworkProfileDoc>) =>
      (await net.network_profiles.find(f, { projection: { userId: 1 } }).toArray()).map(
        (p) => p.userId,
      );
    if (NETWORK_SOURCE_INFO[s].granted && !(await this.policy(tenantId)).everyone) return [];
    switch (s) {
      case 'everyone':
        return profiles({});
      case 'new_users':
        return profiles({
          createdAt: { $gte: new Date(Date.now() - rules.joinedWithinDays * 86_400_000) },
        });
      case 'colleagues':
        return profiles({ homeTenantId: tenantId });
      case 'subscribers':
        return (
          await net.business_subscribers
            .find(
              {
                businessId: tenantId,
                stopped: false,
                $or: [{ offers: true }, { wroteAt: { $ne: null } }],
              },
              { projection: { userId: 1 } },
            )
            .toArray()
        ).map((r) => r.userId);
    }
    if (!me) return [];
    if (s === 'connections')
      return (
        await net.network_connections
          .find({ userId: me }, { projection: { otherUserId: 1 } })
          .toArray()
      ).map((r) => r.otherUserId);
    if (s === 'followers')
      return (
        await net.network_follows
          .find({ targetType: 'user', targetId: me }, { projection: { followerId: 1 } })
          .toArray()
      ).map((r) => r.followerId);
    if (s === 'following')
      return (
        await net.network_follows
          .find({ followerId: me, targetType: 'user' }, { projection: { targetId: 1 } })
          .toArray()
      ).map((r) => r.targetId);
    const mine = (await this.myCommunities(me)).map((c) => c._id);
    const ids = rules.communityIds.length
      ? mine.filter((id) => rules.communityIds.includes(id))
      : mine;
    return (
      await net.community_members
        .find({ communityId: { $in: ids }, status: 'active' }, { projection: { userId: 1 } })
        .toArray()
    ).map((r) => r.userId);
  }

  /** People of a network audience, each once, and how many every source gives. */
  async people(tenantId: string, ownerId: string, rules: NetworkAudienceRules) {
    const me = await this.networkId(tenantId, ownerId);
    const all = new Set<string>();
    const sources: Partial<Record<NetworkSource, number>> = {};
    for (const s of rules.sources) {
      const ids = new Set(await this.source(tenantId, me, s, rules));
      if (me) ids.delete(me);
      sources[s] = ids.size;
      for (const id of ids) all.add(id);
    }
    let ids = [...all];
    if (rules.countries.length || rules.cities.length || rules.interests.length) {
      // Only what people show to every member: a filter must never give away a hidden answer.
      const net = await this.network.scoped();
      const f: Record<string, unknown> = { 'discovery.vis': { $in: OPEN } };
      if (rules.countries.length || rules.cities.length)
        f['discovery.aud.location'] = { $in: OPEN };
      if (rules.countries.length)
        f['discovery.country'] = { $in: rules.countries.map((c) => c.toUpperCase()) };
      if (rules.cities.length)
        f['discovery.city'] = { $in: rules.cities.map((c) => c.toLowerCase()) };
      if (rules.interests.length) {
        f['discovery.aud.interests'] = { $in: OPEN };
        f['discovery.interests'] = { $in: rules.interests.map((c) => c.toLowerCase()) };
      }
      const kept: string[] = [];
      for (const part of chunks(ids)) {
        const rows = await net.network_profiles
          .find({ ...f, userId: { $in: part } } as never, { projection: { userId: 1 } })
          .toArray();
        kept.push(...rows.map((r) => r.userId));
      }
      ids = kept;
    }
    return { ids, sources };
  }

  /** What this person can build an audience from. Numbers only. */
  async options(ctx: TenantContext, sentToday: number): Promise<NetworkReachOptions> {
    const [me, policy] = await Promise.all([
      this.networkId(ctx.tenantId, ctx.userId),
      this.policy(ctx.tenantId),
    ]);
    const rules = { communityIds: [], joinedWithinDays: 30 } as never;
    const counts: NetworkReachOptions['counts'] = {};
    for (const s of NETWORK_SOURCES) {
      if (NETWORK_SOURCE_INFO[s].granted && !policy.everyone) continue;
      const ids = new Set(await this.source(ctx.tenantId, me, s, rules));
      if (me) ids.delete(me);
      counts[s] = ids.size;
    }
    const net = await this.network.scoped();
    const communities = me ? await this.myCommunities(me) : [];
    return {
      linked: !!me,
      everyoneAllowed: policy.everyone,
      dailyLimit: policy.dailyMessages,
      sentToday,
      counts,
      communities: await Promise.all(
        communities.map(async (c) => ({
          id: c._id,
          name: c.name,
          members: await net.community_members.countDocuments({
            communityId: c._id,
            status: 'active',
            userId: { $ne: me! },
          }),
        })),
      ),
    };
  }

  // ─── who may be written to ──────────────────────────────────────────────

  /**
   * The one consent rule, used by the estimate, when a run starts and again right before each
   * message. Offers need the person's Yes. Updates need a Yes or something to do with the
   * business: connected with or following the person whose network it is, in a community they
   * run, a colleague, or somebody who wrote to the business; the Console can open it to everyone.
   * Stop, a block and "no business messages" win over everything.
   */
  async gate(
    tenantId: string,
    owners: string[],
    ids: string[],
    purpose: BusinessPurpose,
  ): Promise<Map<string, GateResult>> {
    const out = new Map<string, GateResult>();
    const net = await this.network.scoped();
    const netId = await this.network.id();
    const [account, policy] = await Promise.all([this.account(tenantId), this.policy(tenantId)]);
    const run = (await Promise.all(owners.map((o) => this.myCommunities(o))))
      .flat()
      .map((c) => c._id);
    for (const part of chunks(ids)) {
      const inPart = { $in: part };
      const [profiles, users, subs, blockers, closed, off, conns, follows, members] =
        await Promise.all([
          net.network_profiles
            .find(
              {
                userId: inPart,
                suspendedAt: null,
                accountOff: { $ne: true },
                colleaguesOnly: { $ne: true },
                panel: { $exists: false },
              } as never,
              { projection: { userId: 1, homeTenantId: 1 } },
            )
            .toArray(),
          net.users
            .find({ _id: inPart, status: 'active', businessOf: { $exists: false } } as never, {
              projection: { businessMessages: 1 },
            })
            .toArray(),
          net.business_subscribers.find({ businessId: tenantId, userId: inPart }).toArray(),
          this.contacts.blockersOf(netId, account, part),
          this.contacts.closedTo(netId, account, part, 'messagesFrom'),
          this.contacts.outOfUse(netId, part),
          net.network_connections
            .find(
              { userId: { $in: owners }, otherUserId: inPart },
              { projection: { otherUserId: 1 } },
            )
            .toArray(),
          net.network_follows
            .find(
              { followerId: inPart, targetType: 'user', targetId: { $in: owners } },
              { projection: { followerId: 1 } },
            )
            .toArray(),
          run.length
            ? net.community_members
                .find(
                  { communityId: { $in: run }, userId: inPart, status: 'active' },
                  { projection: { userId: 1 } },
                )
                .toArray()
            : [],
        ]);
      const profile = new Map(profiles.map((p) => [p.userId, p]));
      const user = new Map(users.map((u) => [u._id, u]));
      const sub = new Map(subs.map((s) => [s.userId, s]));
      const known = new Set([
        ...conns.map((c) => c.otherUserId),
        ...follows.map((f) => f.followerId),
        ...members.map((m) => m.userId),
      ]);
      const askBefore = new Date(Date.now() - ASK_AGAIN_MS);
      for (const id of part) {
        const p = profile.get(id);
        const u = user.get(id);
        const s = sub.get(id);
        const say = (why: SkipReason | null, askable = false, waiting = false) =>
          out.set(id, { why, askable, waiting });
        if (!p || !u || off.has(id)) say('unavailable');
        else if (s?.stopped || u.businessMessages === false || blockers.has(id)) say('suppressed');
        else if (s?.offers === true) say(null);
        // "Only people I know may write to me" also holds for businesses, until they said yes.
        else if (closed.has(id)) say('no_consent');
        else {
          const related = known.has(id) || !!s?.wroteAt || p.homeTenantId === tenantId;
          const reach = related || policy.everyone;
          if (purpose === 'updates') say(reach ? null : 'no_consent');
          else
            say(
              s?.offers === false ? 'suppressed' : 'no_consent',
              reach && s?.offers !== false && (!s?.askedAt || s.askedAt < askBefore),
              reach && s?.offers !== false && !!s?.askedAt && s.askedAt >= askBefore,
            );
        }
      }
    }
    return out;
  }

  // ─── writing to people ──────────────────────────────────────────────────

  private async subscriber(
    tenantId: string,
    userId: string,
    set: Partial<Omit<BusinessSubscriberDoc, '_id' | 'tenantId' | 'businessId' | 'userId'>>,
  ) {
    const net = await this.network.scoped();
    const base = { offers: null, stopped: false, stoppedAt: null, askedAt: null, wroteAt: null };
    await net.business_subscribers.updateOne(
      { businessId: tenantId, userId },
      {
        $set: { ...set, updatedAt: new Date() },
        $setOnInsert: Object.fromEntries(
          Object.entries(base).filter(([k]) => !(k in set)),
        ) as never,
      },
      { upsert: true },
    );
  }

  private async post(
    tenantId: string,
    personId: string,
    key: string,
    text: string,
    business: (Omit<BusinessMessage, 'name' | 'bot'> & { bot?: boolean }) | null,
  ) {
    const [account, name, { tenantId: netId, workspaceId }] = await Promise.all([
      this.account(tenantId),
      this.businessName(tenantId),
      this.network.get(),
    ]);
    const c = await this.conversations.ensureBusinessDm(
      {
        tenantId: netId,
        userId: account,
        workspaceId,
        role: 'guest',
        sessionId: 'business',
        deviceId: 'server',
      },
      personId,
      { businessId: tenantId, name },
    );
    return this.messages.postBusiness(netId, c._id, account, uuidOf(key), text, {
      business: {
        ...(business ?? {
          purpose: null,
          title: null,
          footer: null,
          buttons: [],
          picked: null,
          reminder: false,
          bot: false,
        }),
        name,
      },
    });
  }

  /** One broadcast message. The caller has just checked the gate. */
  async send(
    tenantId: string,
    personId: string,
    m: {
      key: string;
      title: string | null;
      text: string;
      footer: string | null;
      buttons: BusinessButton[];
      purpose: BusinessPurpose;
      reminder: boolean;
    },
  ): Promise<{ messageId: string; seq: number }> {
    await this.subscriber(tenantId, personId, {});
    const doc = await this.post(tenantId, personId, m.key, m.text, {
      purpose: m.purpose,
      title: m.title,
      footer: m.footer,
      buttons: m.buttons,
      picked: null,
      reminder: m.reminder,
    });
    return { messageId: doc._id, seq: doc.serverSequence };
  }

  /** "Would you like offers?" — at most once in 90 days. */
  async ask(tenantId: string, personId: string, key: string): Promise<void> {
    const name = await this.businessName(tenantId);
    await this.subscriber(tenantId, personId, { askedAt: new Date() });
    await this.post(
      tenantId,
      personId,
      `ask:${key}`,
      `${name} would like to send you offers and news here. Is that OK? You can stop it at any time.`,
      {
        purpose: null,
        title: null,
        footer: null,
        buttons: [
          { id: 'yes', kind: 'yes', label: 'Yes, send me offers', value: '' },
          { id: 'no', kind: 'no', label: 'No, thanks', value: '' },
        ],
        picked: null,
        reminder: false,
      },
    );
  }

  /** The chat of a person with the business, made when it is not there yet. */
  async chatWith(tenantId: string, personId: string) {
    const [account, name, { tenantId: netId, workspaceId }] = await Promise.all([
      this.account(tenantId),
      this.businessName(tenantId),
      this.network.get(),
    ]);
    return this.conversations.ensureBusinessDm(
      {
        tenantId: netId,
        userId: account,
        workspaceId,
        role: 'guest',
        sessionId: 'business',
        deviceId: 'server',
      },
      personId,
      { businessId: tenantId, name },
    );
  }

  /** The person writes from the chat on the business's website (docs/website-chat.md). */
  async writeAs(
    tenantId: string,
    personId: string,
    m: { clientMessageId: string; text: string; option?: string },
  ) {
    const [c, { tenantId: netId, workspaceId }] = await Promise.all([
      this.chatWith(tenantId, personId),
      this.network.get(),
    ]);
    await this.messages.send(
      {
        tenantId: netId,
        workspaceId,
        userId: personId,
        role: 'member',
        sessionId: 'webchat',
        deviceId: 'server',
      },
      { conversationId: c._id, clientMessageId: m.clientMessageId, content: { text: m.text } },
      m.option ? { answer: { option: m.option } } : {},
    );
    await this.bus.settled(tenantId, personId);
  }

  /** They wrote to the business elsewhere, so it may answer them here. */
  async wrote(tenantId: string, personId: string) {
    await this.subscriber(tenantId, personId, { wroteAt: new Date() });
  }

  /** Do they still want messages of this business? */
  async stoppedBy(tenantId: string, personId: string): Promise<boolean> {
    const net = await this.network.scoped();
    const s = await net.business_subscribers.findOne({ businessId: tenantId, userId: personId });
    return !!s?.stopped && !(s.wroteAt && s.stoppedAt && s.wroteAt > s.stoppedAt);
  }

  /** An agent's reply from the Business Inbox, or the chatbot's with its links and choices. */
  async reply(
    tenantId: string,
    personId: string,
    key: string,
    text: string,
    bot?: Pick<BotReply, 'links' | 'options'>,
  ): Promise<string> {
    const [account, stopped] = await Promise.all([
      this.account(tenantId),
      this.stoppedBy(tenantId, personId),
    ]);
    if (stopped)
      throw new ProviderError('This person stopped messages from your business', 'fatal');
    try {
      await this.contacts.assertCanMessage(await this.network.id(), account, personId);
    } catch {
      throw new ProviderError('This person can’t be written to', 'fatal');
    }
    const buttons: BusinessButton[] = bot
      ? [
          ...bot.links.map((l, i) => ({
            id: `link${i}`,
            kind: 'url' as const,
            label: l.label,
            value: l.url,
          })),
          ...bot.options.map((o) => ({
            id: o.id,
            kind: 'reply' as const,
            label: o.label,
            value: '',
          })),
        ]
      : [];
    return (
      await this.post(
        tenantId,
        personId,
        `reply:${key}`,
        text,
        bot
          ? {
              purpose: null,
              title: null,
              footer: null,
              buttons,
              picked: null,
              reminder: false,
              bot: true,
            }
          : null,
      )
    )._id;
  }

  // ─── what people do ─────────────────────────────────────────────────────

  private async onChat(e: BusinessChatEvent) {
    const { businessId, userId } = e;
    if (e.type === 'seen')
      return this.tell({ type: 'seen', businessId, userId, upTo: e.upTo, read: e.read });
    await this.subscriber(businessId, userId, { wroteAt: e.at });
    if (e.answer && !e.option) return; // told by press()
    if (!e.option && STOP_RE.test(e.text)) {
      await this.setState(businessId, userId, { stopped: true });
      await this.post(
        businessId,
        userId,
        `stopped:${e.messageId}`,
        'You will not get messages from us any more. To allow them again, open the menu of this chat.',
        null,
      );
      return;
    }
    const { name, handle } = await this.person(userId);
    if (!e.option) await this.tell({ type: 'replied', businessId, userId, name });
    const connector = await this.connector(businessId);
    const m: InboundMessage = {
      externalMessageId: e.messageId,
      externalThreadId: userId,
      replyContext: {},
      from: { externalUserId: userId, displayName: name, handle },
      text: e.text,
      attachments: [],
      sentAt: e.at,
    };
    if (this.inbound) await this.inbound(connector, m, e.option);
    else await this.inbox.ingest(connector, m);
  }

  /** Only for what the person asked for themselves; never shown to a business without that. */
  async emailOf(userId: string): Promise<string> {
    const net = await this.network.scoped();
    const u = await net.users.findOne({ _id: userId }, { projection: { email: 1 } });
    if (!u) throw notFound('SampConnect account');
    return u.email;
  }

  /** Who wrote: they sent it in their own name, as in any chat. */
  async person(userId: string) {
    const net = await this.network.scoped();
    const p = await net.network_profiles.findOne(
      { userId },
      { projection: { displayName: 1, handle: 1 } },
    );
    return {
      name: p?.displayName ?? NETWORK_MEMBER,
      handle: p?.handle ? `@${p.handle}` : null,
    };
  }

  private async assertNetwork(ctx: TenantContext) {
    if (!(await this.network.isNetwork(ctx.tenantId))) throw notFound('Message');
  }

  /** The person's SampConnect account: signed in with it, or the one linked to a work account. */
  async personOf(ctx: TenantContext): Promise<string> {
    if (await this.network.isNetwork(ctx.tenantId)) return ctx.userId;
    const id = await this.networkId(ctx.tenantId, ctx.userId);
    if (!id) throw notFound('SampConnect account');
    return id;
  }

  /** A button under a business message. Links and phone numbers open on the device instead. */
  async press(ctx: TenantContext, body: unknown) {
    await this.assertNetwork(ctx);
    const { messageId, buttonId } = parse(PressButtonSchema, body);
    const net = await this.network.scoped();
    const m = await net.messages.findOne({ _id: messageId });
    if (!m || m.deletedAt) throw notFound('Message');
    const { conversation: c } = await this.conversations.authorize(
      ctx,
      m.conversationId,
      'conversation.read',
    );
    const b = businessMessageOf(m);
    const button = b?.buttons.find((x) => x.id === buttonId);
    if (!c.business || !button || button.kind === 'url' || button.kind === 'phone')
      throw notFound('Button');
    if (b!.picked) return { picked: b!.picked };
    const { businessId } = c.business;
    const { userId } = ctx;
    if (button.kind === 'reply')
      // First, and idempotent: a refused message (a block) must not leave the button pressed.
      await this.messages.send(
        ctx,
        {
          conversationId: c._id,
          clientMessageId: uuidOf(`pick:${messageId}`),
          content: { text: button.label },
          replyToMessageId: messageId,
        },
        { quiet: true, answer: b!.bot ? { option: buttonId } : true },
      );
    if (!(await this.messages.pickBusinessButton(ctx.tenantId, messageId, buttonId))) {
      const now = await net.messages.findOne({ _id: messageId });
      return { picked: (now && businessMessageOf(now)?.picked) ?? buttonId };
    }
    if (b!.bot) return { picked: buttonId };
    if (button.kind === 'reply')
      await this.tell({
        type: 'answered',
        businessId,
        userId,
        messageId,
        label: button.label,
        name: (await this.person(userId)).name,
      });
    else if (button.kind === 'done')
      await this.tell({ type: 'done', businessId, userId, messageId });
    else await this.setState(businessId, userId, { offers: button.kind === 'yes' });
    return { picked: buttonId };
  }

  async preferences(ctx: TenantContext): Promise<BusinessMessagePreferences> {
    const me = await this.personOf(ctx);
    const net = await this.network.scoped();
    const [user, subs, chats] = await Promise.all([
      net.users.findOne({ _id: me }, { projection: { businessMessages: 1 } }),
      net.business_subscribers.find({ userId: me }, { limit: 500 }).toArray(),
      net.conversation_members
        .find({ userId: me }, { projection: { conversationId: 1 } })
        .toArray()
        .then((rows) =>
          net.conversations
            .find(
              {
                _id: { $in: rows.map((r) => r.conversationId) },
                'business.businessId': { $type: 'string' },
              } as never,
              { projection: { business: 1 } },
            )
            .toArray(),
        ),
    ]);
    const chat = new Map(chats.map((c) => [c.business!.businessId, c]));
    return {
      allow: user?.businessMessages !== false,
      businesses: subs
        .flatMap((s) => {
          const c = chat.get(s.businessId);
          return c
            ? [
                {
                  businessId: s.businessId,
                  name: c.business!.name,
                  conversationId: c._id,
                  offers: s.offers,
                  stopped: s.stopped,
                },
              ]
            : [];
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  async setAllow(ctx: TenantContext, body: unknown) {
    const me = await this.personOf(ctx);
    const { allow } = parse(SetBusinessAllowSchema, body);
    const net = await this.network.scoped();
    await net.users.updateOne({ _id: me }, { $set: { businessMessages: allow } });
    return this.preferences(ctx);
  }

  async setSubscription(ctx: TenantContext, businessId: string, body: unknown) {
    const me = await this.personOf(ctx);
    const input = parse(SetBusinessSubscriptionSchema, body);
    const net = await this.network.scoped();
    if (!(await net.business_subscribers.findOne({ businessId, userId: me })))
      throw notFound('Business');
    await this.setState(businessId, me, input);
    return this.preferences(ctx);
  }

  private async setState(
    businessId: string,
    userId: string,
    v: { offers?: boolean; stopped?: boolean },
  ) {
    const now = new Date();
    // Stop takes back an earlier yes to offers; a yes ends a stop.
    const stopped = v.stopped ?? (v.offers ? false : undefined);
    await this.subscriber(businessId, userId, {
      ...(v.offers !== undefined ? { offers: v.offers } : {}),
      ...(stopped === true ? { stopped, stoppedAt: now, offers: false } : {}),
      ...(stopped === false ? { stopped, stoppedAt: null } : {}),
    });
    if (stopped) await this.tell({ type: 'stopped', businessId, userId });
    else if (v.offers) await this.tell({ type: 'allowed', businessId, userId });
    else if (v.offers === false) await this.tell({ type: 'declined', businessId, userId });
    await this.syncChat(businessId, userId).catch((e) => this.log.warn(String(e)));
  }

  /** Every device of the person shows the new choice. */
  private async syncChat(businessId: string, userId: string) {
    const { tenantId, workspaceId } = await this.network.get();
    const net = await this.network.scoped();
    const dmKey = [await this.account(businessId), userId].sort().join(':');
    const c = await net.conversations.findOne({ dmKey });
    if (c)
      await this.conversations.announce(
        {
          tenantId,
          workspaceId,
          userId,
          role: 'member',
          sessionId: 'business',
          deviceId: 'server',
        },
        c,
        [userId],
      );
  }

  /** Before a workspace sends: people who said yes to its offers. */
  async optedIn(tenantId: string): Promise<number> {
    const net = await this.network.scoped();
    return net.business_subscribers.countDocuments({
      businessId: tenantId,
      offers: true,
      stopped: false,
    });
  }

  /** The names to put in a message to the person themselves. */
  async namesOf(ids: string[]): Promise<Map<string, string>> {
    const net = await this.network.scoped();
    const rows = await net.network_profiles
      .find({ userId: { $in: ids } }, { projection: { userId: 1, displayName: 1 } })
      .toArray();
    return new Map(rows.map((r) => [r.userId, r.displayName]));
  }

  /** Of these people, the ones whose name the business knows because they wrote to it. */
  async wroteTo(tenantId: string, ids: string[]): Promise<Set<string>> {
    const net = await this.network.scoped();
    const rows = await net.business_subscribers
      .find(
        { businessId: tenantId, userId: { $in: ids }, wroteAt: { $ne: null } },
        { projection: { userId: 1 } },
      )
      .toArray();
    return new Set(rows.map((r) => r.userId));
  }
}
