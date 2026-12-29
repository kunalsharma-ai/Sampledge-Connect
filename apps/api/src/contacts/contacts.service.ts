import { Injectable } from '@nestjs/common';
import {
  ContactPeopleSchema,
  ContactsMatchSchema,
  ContactsSearchQuerySchema,
  DEFAULT_PROFILE_VISIBILITY,
  SetContactFavouriteSchema,
  contactMatches,
  profilePrivacyOf,
  tenantCan,
  splitPhone,
  shortName,
  toE164,
  type Contact,
  type ContactSource,
  type ContactsList,
  type ContactsMatchResult,
  type ContactsSearchResult,
  type RemovedContactsList,
  type Relationship,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb, type ScopedDb } from '../database/tenant-db.js';
import type { NetworkProfileDoc, UserDoc } from '../database/documents.js';
import { AuditService } from '../audit/audit.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NetworkService } from '../network/network.service.js';
import { audienceAllows, profileLimited } from '../directory/rich-profile.controller.js';

/** Largest Contacts list (the same cap as connection and follower lists). */
const MAX_CONTACTS = 5000;
const isId = (s: string) => /^[a-f0-9]{24}$/.test(s);

interface Rel {
  connection: boolean;
  following?: boolean;
  /** Network: a private account you don't follow and aren't connected to. */
  privateLocked: boolean;
}

/**
 * Contacts (docs/contacts.md). A per-person view over data that already exists: colleagues in a
 * workspace; friends, connections, followers and following in SampConnect Network. Phone numbers
 * follow each owner's profile privacy (Phone number audience, profile audience, hidden-from,
 * private account) and blocks; nothing is copied, so a privacy change shows everywhere at once.
 */
@Injectable()
export class ContactsService {
  constructor(
    private readonly db: TenantDb,
    private readonly networkTenant: NetworkTenant,
    private readonly network: NetworkService,
    private readonly rateLimit: RateLimitService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
  ) {}

  private inNetwork(ctx: TenantContext) {
    return this.networkTenant.isNetwork(ctx.tenantId);
  }

  async list(ctx: TenantContext): Promise<ContactsList> {
    const network = await this.inNetwork(ctx);
    const t = this.db.for(ctx.tenantId);
    const me = await t.users.findOne({ _id: ctx.userId });
    if (!me) throw notFound('Person');
    const hidden = new Set(me.contactHidden ?? []);
    const all = network
      ? await this.networkContacts(ctx, t, me)
      : await this.colleagues(ctx, t, me);
    const contacts = hidden.size ? all.filter((c) => !hidden.has(c.userId)) : all;
    return { contacts, me: await this.myCard(t, me, network), network };
  }

  private async myCard(t: ScopedDb, me: UserDoc, network: boolean): Promise<ContactsList['me']> {
    const net = network ? await t.network_profiles.findOne({ userId: me._id }) : null;
    const phone = (net ? net.phone : me.phone) ?? null;
    return {
      phone: toE164(phone, me.country) ?? phone,
      phoneAudience: profilePrivacyOf(me.profilePrivacy).phone,
      findableByPhone: net ? !!net.privacy.findableByPhone : null,
      country: me.country ?? null,
    };
  }

  // ─── workspace: colleagues ────────────────────────────────────────────────────

  private async colleagues(ctx: TenantContext, t: ScopedDb, me: UserDoc): Promise<Contact[]> {
    if (!tenantCan(ctx, 'directory.read')) throw forbidden();
    const [mine, members] = await Promise.all([
      t.memberships.findOne({ userId: ctx.userId }, { projection: { role: 1 } }),
      t.memberships
        .find({ userId: { $ne: ctx.userId } }, { projection: { userId: 1 }, limit: MAX_CONTACTS })
        .toArray(),
    ]);
    // "Connections" in a workspace are full members (guests are not), as on profiles.
    const connection = !!mine && mine.role !== 'guest';
    const users = await t.users
      .find({ _id: { $in: members.map((m) => m.userId) }, status: 'active' })
      .toArray();
    const favs = new Set(me.contactFavourites ?? []);
    return users.map((u) =>
      this.toContact(
        ctx.userId,
        u,
        null,
        { connection, privateLocked: false },
        {
          sources: ['colleague'],
          favourite: favs.has(u._id),
          canMessage: true,
          canConnect: false,
          pending: null,
        },
      ),
    );
  }

  // ─── SampConnect Network: friends, connections, followers, following ─────────────

  private async networkContacts(ctx: TenantContext, t: ScopedDb, me: UserDoc): Promise<Contact[]> {
    const [conns, followers, following, hidden] = await Promise.all([
      t.network_connections.find({ userId: ctx.userId }, { limit: MAX_CONTACTS }).toArray(),
      t.network_follows
        .find({ targetType: 'user', targetId: ctx.userId }, { limit: MAX_CONTACTS })
        .toArray(),
      t.network_follows
        .find({ followerId: ctx.userId, targetType: 'user' }, { limit: MAX_CONTACTS })
        .toArray(),
      this.network.hiddenFor(ctx.userId),
    ]);
    const sources = new Map<string, Set<ContactSource>>();
    const add = (id: string, s: ContactSource) => {
      if (id === ctx.userId || hidden.has(id)) return;
      sources.set(id, (sources.get(id) ?? new Set()).add(s));
    };
    for (const c of conns) add(c.otherUserId, c.circle === 'friends' ? 'friend' : 'connection');
    for (const f of followers) add(f.followerId, 'follower');
    for (const f of following) add(f.targetId, 'following');
    return this.fromNetwork(ctx, t, me, [...sources.keys()].slice(0, MAX_CONTACTS), sources);
  }

  /** Network people as contacts, each with what this viewer may see. */
  private async fromNetwork(
    ctx: TenantContext,
    t: ScopedDb,
    me: UserDoc,
    ids: string[],
    sources: Map<string, Set<ContactSource>>,
  ): Promise<Contact[]> {
    if (!ids.length) return [];
    const [profiles, users] = await Promise.all([
      t.network_profiles.find({ userId: { $in: ids } }).toArray(),
      t.users.find({ _id: { $in: ids }, status: 'active' }).toArray(),
    ]);
    const live = profiles.filter((p) => !p.suspendedAt);
    const rels = await this.network.relationships(ctx.userId, live);
    const userById = new Map(users.map((u) => [u._id, u]));
    const favs = new Set(me.contactFavourites ?? []);
    const out: Contact[] = [];
    for (const p of live) {
      const u = userById.get(p.userId);
      const r = rels.get(p.userId);
      if (!u || !r || r.blocked) continue;
      out.push(this.networkContact(ctx.userId, u, p, r, sources.get(p.userId), favs));
    }
    return out;
  }

  private networkContact(
    viewerId: string,
    u: UserDoc,
    p: NetworkProfileDoc,
    r: Relationship,
    sources: Set<ContactSource> | undefined,
    favs: Set<string>,
  ): Contact {
    const connected = r.connection === 'connected';
    return this.toContact(
      viewerId,
      u,
      p,
      {
        connection: connected,
        following: r.following,
        privateLocked: !!p.privacy.privateAccount && !connected && !r.following,
      },
      {
        sources: [...(sources ?? [])],
        favourite: favs.has(p.userId),
        canMessage: r.canMessage,
        canConnect: r.canRequest,
        pending: r.connection === 'outgoing' || r.connection === 'incoming' ? r.connection : null,
      },
    );
  }

  private toContact(
    viewerId: string,
    u: UserDoc,
    net: NetworkProfileDoc | null,
    rel: Rel,
    extra: Pick<Contact, 'sources' | 'favourite' | 'canMessage' | 'canConnect' | 'pending'>,
  ): Contact {
    const privacy = profilePrivacyOf(u.profilePrivacy);
    const vis = { ...DEFAULT_PROFILE_VISIBILITY, ...(u.profileVisibility ?? {}) };
    const r = { self: false, selected: vis.selectedUserIds.includes(viewerId), ...rel };
    const limited = profileLimited(vis, viewerId, r);
    const can = (a: (typeof privacy)[keyof typeof privacy]) => !limited && audienceAllows(a, r);
    const raw = (net ? net.phone : u.phone) ?? null;
    const phone = raw ? (toE164(raw, u.country) ?? null) : null;
    const showPhone = !!phone && can(privacy.phone);
    const avatar = u.avatarKey
      ? `/v1/avatars/${u.tenantId}/${u.avatarKey}`
      : ((u as UserDoc & { linkedAvatarUrl?: string | null }).linkedAvatarUrl ??
        net?.avatarUrl ??
        null);
    return {
      userId: u._id,
      displayName:
        net && !audienceAllows(net.privacy.fullName ?? 'everyone', r)
          ? shortName(net.displayName)
          : (net?.displayName ?? u.displayName),
      handle: net?.handle ?? null,
      avatarUrl: audienceAllows(privacy.photo, r) ? avatar : null,
      avatarColor: net?.avatarColor ?? null,
      headline: net
        ? can(privacy.about)
          ? net.headline || null
          : null
        : limited
          ? null
          : (u.title ?? null),
      department: net || limited ? null : (u.department ?? null),
      mood: u.mood ?? null,
      phone: showPhone ? phone : null,
      phoneHidden: !!phone && !showPhone,
      ...extra,
    };
  }

  // ─── search ───────────────────────────────────────────────────────────────────

  /**
   * Your contacts by name, Connect ID or any digits of a number you can see; plus (Network) other
   * people by name or Connect ID when they allow it, or by their exact full number when they
   * turned on "Find me by my number". A partial number never finds a stranger, so the search
   * can't be used to walk through numbers.
   */
  async search(ctx: TenantContext, query: unknown): Promise<ContactsSearchResult> {
    const { q, country } = parse(ContactsSearchQuerySchema, query);
    const { contacts, me, network } = await this.list(ctx);
    const mine = contacts.filter((c) => contactMatches(c, q));
    const phoneLike = /^[\d\s+().-]+$/.test(q);
    const phone = phoneLike ? toE164(q, country ?? me.country ?? countryOf(me.phone)) : null;
    if (!network) return { contacts: mine, discover: [], phone };
    await this.rateLimit.consume('network_search', `${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    const known = new Set([ctx.userId, ...contacts.map((c) => c.userId)]);
    const hidden = await this.network.hiddenFor(ctx.userId);
    let ids: string[] = [];
    if (phone) {
      const rows = await t.network_profiles
        .find(
          {
            phone,
            'privacy.findableByPhone': true,
            userId: { $nin: [...known, ...hidden] },
          } as never,
          { projection: { userId: 1 }, limit: 5 },
        )
        .toArray();
      ids = rows.map((r) => r.userId);
    } else if (!phoneLike && q.replace(/^@/, '').length >= 2) {
      const found = await this.network.search(ctx, { q });
      ids = found.map((f) => f.person.userId).filter((id) => !known.has(id));
    }
    const meDoc = await t.users.findOne({ _id: ctx.userId });
    const discover = meDoc ? await this.fromNetwork(ctx, t, meDoc, ids, new Map()) : [];
    return { contacts: mine, discover, phone };
  }

  // ─── address book match (opt-in on phones) ───────────────────────────────────────

  /**
   * Which numbers from your phone's address book are on SampConnect. Numbers are compared and
   * forgotten: nothing you send is stored. A number matches someone who lets people find them by
   * their number, or someone already in your Contacts whose number you may see.
   */
  async match(ctx: TenantContext, body: unknown): Promise<ContactsMatchResult> {
    const req = parse(ContactsMatchSchema, body);
    await this.rateLimit.consume('contacts_match', `${ctx.userId}`);
    const { contacts, me, network } = await this.list(ctx);
    const country = req.country ?? me.country ?? countryOf(me.phone);
    const sent = new Map<string, string>();
    for (const raw of req.phones) {
      const e = toE164(raw, country);
      if (e && e !== me.phone) sent.set(e, raw);
    }
    const matches: ContactsMatchResult['matches'] = [];
    const matched = new Set<string>();
    for (const c of contacts)
      if (c.phone && sent.has(c.phone)) {
        matches.push({ phone: c.phone, contact: c });
        matched.add(c.userId);
      }
    if (network && sent.size) {
      const t = this.db.for(ctx.tenantId);
      const hidden = await this.network.hiddenFor(ctx.userId);
      const rows = await t.network_profiles
        .find(
          {
            phone: { $in: [...sent.keys()] },
            'privacy.findableByPhone': true,
            userId: { $nin: [ctx.userId, ...matched, ...hidden] },
          } as never,
          { limit: 500 },
        )
        .toArray();
      const meDoc = await t.users.findOne({ _id: ctx.userId });
      const people = meDoc
        ? await this.fromNetwork(
            ctx,
            t,
            meDoc,
            rows.map((r) => r.userId),
            new Map(),
          )
        : [];
      const phoneOf = new Map(rows.map((r) => [r.userId, r.phone!]));
      for (const c of people) matches.push({ phone: phoneOf.get(c.userId)!, contact: c });
    }
    return { matches, checked: sent.size };
  }

  // ─── favourites ─────────────────────────────────────────────────────────────────

  /** Star or unstar someone; idempotent, and every one of your devices updates at once. */
  async setFavourite(
    ctx: TenantContext,
    userId: string,
    body: unknown,
  ): Promise<{ favourite: boolean }> {
    const { favourite } = parse(SetContactFavouriteSchema, body);
    if (!isId(userId) || userId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'Choose someone else');
    const t = this.db.for(ctx.tenantId);
    await t.users.updateOne(
      { _id: ctx.userId },
      favourite
        ? { $addToSet: { contactFavourites: userId } }
        : { $pull: { contactFavourites: userId } },
    );
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'contacts:changed', { scope: 'favourites' });
    return { favourite };
  }

  // ─── remove from Contacts / restore (docs/delete-controls.md) ───────────────────

  /**
   * Take people out of your own Contacts. Contacts are a view over colleagues and Network
   * relationships, so this hides them for you only: nobody is told, no connection, follow or
   * chat changes, and Restore puts them back. Only your own list changes.
   */
  async remove(ctx: TenantContext, body: unknown): Promise<{ removed: number }> {
    const { userIds } = parse(ContactPeopleSchema, body);
    const ids = [...new Set(userIds)].filter((id) => id !== ctx.userId);
    if (!ids.length) throw new AppError('VALIDATION_FAILED', 'Choose someone else');
    const t = this.db.for(ctx.tenantId);
    const me = await t.users.findOne({ _id: ctx.userId }, { projection: { contactHidden: 1 } });
    const already = new Set(me?.contactHidden ?? []);
    const fresh = ids.filter((id) => !already.has(id));
    // Newest first, so the Removed list reads like a history.
    if (fresh.length)
      await t.users.updateOne({ _id: ctx.userId }, {
        $push: { contactHidden: { $each: fresh, $position: 0 } },
        $pull: { contactFavourites: { $in: fresh } },
      } as never);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'contacts.removed',
      target: { type: 'user', id: ctx.userId },
      metadata: { count: fresh.length },
    });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'contacts:changed', { scope: 'removed' });
    return { removed: fresh.length };
  }

  /** Put removed people back in your Contacts. */
  async restore(ctx: TenantContext, body: unknown): Promise<{ restored: number }> {
    const { userIds } = parse(ContactPeopleSchema, body);
    const t = this.db.for(ctx.tenantId);
    const me = await t.users.findOne({ _id: ctx.userId }, { projection: { contactHidden: 1 } });
    const hidden = new Set(me?.contactHidden ?? []);
    const back = [...new Set(userIds)].filter((id) => hidden.has(id));
    if (back.length)
      await t.users.updateOne({ _id: ctx.userId }, {
        $pull: { contactHidden: { $in: back } },
      } as never);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'contacts.restored',
      target: { type: 'user', id: ctx.userId },
      metadata: { count: back.length },
    });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'contacts:changed', { scope: 'removed' });
    return { restored: back.length };
  }

  /** The people you removed, newest first, with just enough to recognise them. */
  async removed(ctx: TenantContext): Promise<RemovedContactsList> {
    const t = this.db.for(ctx.tenantId);
    const me = await t.users.findOne({ _id: ctx.userId }, { projection: { contactHidden: 1 } });
    const ids = (me?.contactHidden ?? []).slice(0, MAX_CONTACTS);
    if (!ids.length) return { people: [] };
    const network = await this.inNetwork(ctx);
    const [users, profiles] = await Promise.all([
      t.users.find({ _id: { $in: ids } }).toArray(),
      network ? t.network_profiles.find({ userId: { $in: ids } }).toArray() : Promise.resolve([]),
    ]);
    const userById = new Map(users.map((u) => [u._id, u]));
    const profById = new Map(profiles.map((p) => [p.userId, p]));
    const people: RemovedContactsList['people'] = [];
    for (const id of ids) {
      const u = userById.get(id);
      if (!u) continue;
      const p = profById.get(id);
      const photoOk = audienceAllows(profilePrivacyOf(u.profilePrivacy).photo, {
        self: false,
        connection: false,
      });
      const avatar = u.avatarKey
        ? `/v1/avatars/${u.tenantId}/${u.avatarKey}`
        : (p?.avatarUrl ?? null);
      people.push({
        userId: id,
        displayName: p?.displayName ?? u.displayName,
        handle: p?.handle ?? null,
        avatarUrl: photoOk ? avatar : null,
      });
    }
    return { people };
  }
}

/** The country of a stored E.164 number, for reading numbers typed without a country code. */
function countryOf(e164: string | null): string | null {
  return e164 ? splitPhone(e164).country : null;
}
