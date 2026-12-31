import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  FindCardSchema,
  JoinByTeamSchema,
  LOYALTY_NEEDS,
  LoyaltySettingsSchema,
  PointsByTeamSchema,
  TakeRewardSchema,
  addMonths,
  levelAt,
  loyaltyPointsFor,
  type LoyaltyMember,
  type LoyaltyMemberList,
  type LoyaltyMemberRow,
  type MyPointsCard,
  type OpenClaim,
  type PointsCard,
  type PointsEntry,
  type PublicLoyalty,
  type RewardClaim,
} from '@sampledge/contracts';
import { AuditService } from '../../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type {
  LoyaltyClaimDoc,
  LoyaltyEntryDoc,
  LoyaltyMemberDoc,
  LoyaltyProgramDoc,
  ServiceBookingDoc,
  ShopOrderDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { runJob } from '../../health/jobs.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../../redis/redis.module.js';
import { BusinessAccessService } from '../business-access.service.js';
import { CrmService } from '../crm.service.js';
import { CustomersService } from '../customers.service.js';
import { BusinessReachService } from '../reach/business-reach.service.js';
import { FeedbackService } from './feedback.service.js';
import { LoyaltyPoints, dupKey, newCode } from './loyalty-points.service.js';

const SWEEP_MS = 60_000;
const DAY = 86_400_000;
const PAGE = 100;

/** Business → Loyalty (docs/loyalty.md): the programme, its members, rewards and customer pages. */
@Injectable()
export class LoyaltyService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Loyalty');
  private readonly secret: Buffer;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly points: LoyaltyPoints,
    private readonly feedback: FeedbackService,
    private readonly access: BusinessAccessService,
    private readonly crm: CrmService,
    private readonly customers: CustomersService,
    private readonly reach: BusinessReachService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.secret = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('loyalty-links').digest()
      : randomBytes(32);
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    const sweep = async () => {
      const ok = await this.redis.set('lock:loyalty:sweep', '1', 'PX', SWEEP_MS - 1000, 'NX');
      if (ok === 'OK') await this.sweep();
    };
    this.timer = setInterval(() => void runJob('business.loyalty', sweep), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private get web() {
    return (this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '');
  }
  private token(id: string) {
    return `${id}.${createHmac('sha256', this.secret).update(id).digest('base64url').slice(0, 32)}`;
  }
  private link(m: Pick<LoyaltyMemberDoc, '_id'>) {
    return `${this.web}/points/card/${this.token(m._id)}`;
  }
  private async changed(tenantId: string, id?: string) {
    const people = await this.access.holders(tenantId, 'loyalty');
    this.realtime.toUsers(tenantId, people, 'business:changed', {
      area: 'loyalty',
      ...(id ? { id } : {}),
    });
  }
  private assertManager(ctx: TenantContext) {
    if (!this.crm.isManager(ctx))
      throw forbidden('Only a Business manager can change the programme.');
  }
  private async record(ctx: TenantContext, action: string, id: string, metadata: object = {}) {
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: `loyalty.${action}`,
      target: { type: 'loyalty', id },
      metadata: metadata as Record<string, unknown>,
    });
  }
  private async programOf(tenantId: string) {
    return this.points.ensure(tenantId, (await this.customers.face(tenantId)).name);
  }

  // ─── the programme ──────────────────────────────────────────────────────

  async home(ctx: TenantContext) {
    const p = await this.programOf(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    const [on, shop, members, [held], claims, scores] = await Promise.all([
      this.access.allowed(ctx.tenantId),
      t.shops.findOne({}, { projection: { 'settings.currency': 1 } }),
      t.loyalty_members.countDocuments({}),
      t.loyalty_members
        .aggregate<{ n: number }>([{ $group: { _id: null, n: { $sum: '$points' } } }])
        .toArray(),
      t.loyalty_claims
        .find({ state: 'ready', kind: 'gift' }, { sort: { at: 1 }, limit: 100 })
        .toArray(),
      this.feedback.scores(ctx.tenantId),
    ]);
    return {
      settings: p.settings,
      feedback: p.feedback,
      crm: on.includes('crm'),
      has: {
        orders: on.includes('orders'),
        bookings: on.includes('bookings'),
        chats: on.includes('inbox'),
        tickets: on.includes('support'),
        shop: on.includes('catalog'),
      },
      currency: shop?.settings.currency ?? 'INR',
      pointsUrl: `${this.web}/points/${p.slug}`,
      feedbackUrl: `${this.web}/feedback/${p.slug}`,
      members,
      points: held?.n ?? 0,
      toHandOver: await this.openClaims(ctx.tenantId, claims),
      ...scores,
      canManage: this.crm.isManager(ctx),
    };
  }

  private async openClaims(tenantId: string, claims: LoyaltyClaimDoc[]): Promise<OpenClaim[]> {
    const t = this.db.for(tenantId);
    const members = await t.loyalty_members
      .find({ _id: { $in: claims.map((c) => c.memberId) } })
      .toArray();
    const contacts = await t.crm_contacts
      .find({ _id: { $in: members.map((m) => m.contactId) } }, { projection: { name: 1 } })
      .toArray();
    const nameOf = new Map(contacts.map((c) => [c._id, c.name]));
    const contactOf = new Map(members.map((m) => [m._id, m.contactId]));
    return claims.map((c) => ({
      ...claimOf(c, false),
      memberId: c.memberId,
      memberName: nameOf.get(contactOf.get(c.memberId) ?? '') ?? 'Somebody',
    }));
  }

  async saveSettings(ctx: TenantContext, body: unknown) {
    this.assertManager(ctx);
    const settings = parse(LoyaltySettingsSchema, body);
    settings.levels.sort((a, b) => a.from - b.from);
    if (settings.on && !(await this.access.allows(ctx.tenantId, 'crm')))
      throw new AppError('CONFLICT', LOYALTY_NEEDS);
    const p = await this.programOf(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    await t.loyalty_programs.updateOne(
      { _id: p._id },
      {
        $set: {
          settings,
          updatedBy: ctx.userId,
          updatedAt: now,
          // What happened before it was switched on doesn't count.
          ...(settings.on && !p.settings.on ? { pointsSince: now } : {}),
          ...(settings.on && !p.settings.on && !this.feedback.asks(p) ? { seenAt: now } : {}),
        },
      },
    );
    if (JSON.stringify(settings.levels) !== JSON.stringify(p.settings.levels))
      await this.points.relevel({ ...p, settings });
    await this.record(ctx, 'settings_changed', p._id, { on: settings.on });
    await this.changed(ctx.tenantId);
    return this.home(ctx);
  }

  async saveFeedback(ctx: TenantContext, body: unknown) {
    this.assertManager(ctx);
    const p = await this.programOf(ctx.tenantId);
    await this.feedback.saveSettings(ctx, p, body);
    await this.record(ctx, 'feedback_changed', p._id);
    await this.changed(ctx.tenantId);
    return this.home(ctx);
  }

  // ─── members, for the team ──────────────────────────────────────────────

  async members(ctx: TenantContext, q: Record<string, string>): Promise<LoyaltyMemberList> {
    const t = this.db.for(ctx.tenantId);
    const p = await this.programOf(ctx.tenantId);
    const text = (q.q ?? '').trim().slice(0, 80);
    let filter: object = q.level ? { levelId: q.level } : {};
    if (text) {
      const re = { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      const found = await t.crm_contacts
        .find(
          { $or: [{ name: re }, { emails: re }, { phones: re }] },
          { projection: { _id: 1 }, limit: 500 },
        )
        .toArray();
      filter = {
        ...filter,
        $or: [
          { code: text.toUpperCase().replace(/\s/g, '') },
          { contactId: { $in: found.map((c) => c._id) } },
        ],
      };
    }
    const [rows, total] = await Promise.all([
      t.loyalty_members.find(filter, { sort: { earned: -1, _id: 1 }, limit: PAGE }).toArray(),
      t.loyalty_members.countDocuments(filter),
    ]);
    const contacts = new Map(
      (await t.crm_contacts.find({ _id: { $in: rows.map((m) => m.contactId) } }).toArray()).map(
        (c) => [c._id, c],
      ),
    );
    return {
      total,
      members: rows.map((m) => rowOf(m, p, contacts.get(m.contactId))),
    };
  }

  private async memberDoc(tenantId: string, id: string) {
    const m = await this.db.for(tenantId).loyalty_members.findOne({ _id: id });
    if (!m) throw notFound('Member');
    return m;
  }

  async member(ctx: TenantContext, id: string): Promise<LoyaltyMember> {
    const t = this.db.for(ctx.tenantId);
    const [m, p] = await Promise.all([
      this.memberDoc(ctx.tenantId, id),
      this.programOf(ctx.tenantId),
    ]);
    const [contact, entries, claims, brought] = await Promise.all([
      t.crm_contacts.findOne({ _id: m.contactId }),
      t.loyalty_entries.find({ memberId: id }, { sort: { at: -1 }, limit: 100 }).toArray(),
      this.claimsOf(m),
      t.loyalty_entries.countDocuments({ memberId: id, kind: 'referral' }),
    ]);
    const names = new Map(
      (
        await t.users
          .find(
            { _id: { $in: entries.map((e) => e.by).filter((x): x is string => !!x) } },
            { projection: { displayName: 1 } },
          )
          .toArray()
      ).map((u) => [u._id, u.displayName]),
    );
    return {
      ...rowOf(m, p, contact),
      link: this.link(m),
      endsAt: endOf(m, p),
      brought,
      entries: entries.map((e) => ({
        ...entryOf(e),
        byName: e.by ? (names.get(e.by) ?? 'Somebody') : null,
      })),
      claims,
    };
  }

  /** The member of a CRM contact, for the CRM; null while they have not joined. */
  async ofContact(ctx: TenantContext, contactId: string) {
    const p = await this.points.program(ctx.tenantId);
    const m = p ? await this.points.of(ctx.tenantId, contactId) : null;
    return { on: !!p?.settings.on, pointsName: p?.settings.pointsName ?? 'points', member: m && p ? rowOf(m, p, null) : null }; // prettier-ignore
  }

  async joinByTeam(ctx: TenantContext, body: unknown): Promise<LoyaltyMember> {
    const { contactId } = parse(JoinByTeamSchema, body);
    const p = await this.running(ctx.tenantId);
    const c = await this.db.for(ctx.tenantId).crm_contacts.findOne({ _id: contactId });
    if (!c || c.kind !== 'person') throw notFound('Contact');
    const { member, isNew } = await this.points.join(p, contactId);
    if (isNew) {
      await this.welcome(p, member);
      await this.changed(ctx.tenantId, member._id);
    }
    return this.member(ctx, member._id);
  }

  private async running(tenantId: string) {
    const p = await this.points.program(tenantId);
    if (!p?.settings.on) throw new AppError('CONFLICT', 'The points programme is switched off.');
    return p;
  }

  async give(ctx: TenantContext, id: string, body: unknown): Promise<LoyaltyMember> {
    const input = parse(PointsByTeamSchema, body);
    const p = await this.running(ctx.tenantId);
    const m = await this.memberDoc(ctx.tenantId, id);
    const done = await this.points.add(p, m, {
      key: `team:${input.key}`,
      kind: 'team',
      points: input.points,
      text: input.reason,
      by: ctx.userId,
    });
    if (done) await this.record(ctx, 'points_by_hand', id, { points: input.points, reason: input.reason }); // prettier-ignore
    await this.changed(ctx.tenantId, id);
    return this.member(ctx, id);
  }

  async redeem(ctx: TenantContext, id: string, body: unknown): Promise<LoyaltyMember> {
    const m = await this.memberDoc(ctx.tenantId, id);
    await this.take(await this.running(ctx.tenantId), m, body, ctx.userId);
    return this.member(ctx, id);
  }

  /** Handed over, or not possible: then the points come back. */
  async claim(ctx: TenantContext, id: string, state: 'given' | 'cancelled') {
    const t = this.db.for(ctx.tenantId);
    const p = await this.programOf(ctx.tenantId);
    const c = await t.loyalty_claims.findOneAndUpdate(
      { _id: id, state: 'ready', kind: 'gift' },
      { $set: { state, by: ctx.userId, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!c) throw new AppError('CONFLICT', 'This reward was looked after already.');
    if (state === 'cancelled') await this.giveBack(p, c);
    await this.record(ctx, `reward_${state}`, id, { name: c.name });
    await this.changed(ctx.tenantId, c.memberId);
    return this.home(ctx);
  }

  private async giveBack(p: LoyaltyProgramDoc, c: LoyaltyClaimDoc) {
    const m = await this.db.for(p.tenantId).loyalty_members.findOne({ _id: c.memberId });
    if (m)
      await this.points.add(p, m, {
        key: `back:${c._id}`,
        kind: 'back',
        points: c.points,
        text: `${c.name}, given back`,
      });
  }

  // ─── rewards ────────────────────────────────────────────────────────────

  private async take(p: LoyaltyProgramDoc, m: LoyaltyMemberDoc, body: unknown, by: string | null) {
    const { rewardId, key } = parse(TakeRewardSchema, body);
    const r = p.settings.rewards.find((x) => x.id === rewardId && x.active);
    if (!r) throw notFound('Reward');
    const t = this.db.for(p.tenantId);
    if (r.kind !== 'gift' && !(await this.access.allows(p.tenantId, 'orders')))
      throw new AppError('CONFLICT', 'This discount can’t be used at the moment.');
    // The points go first: whoever stops halfway has a reward to come, never one for free.
    const paid = await this.points.add(p, m, {
      key: `reward:${key}`,
      kind: 'reward',
      points: -r.points,
      text: r.name,
      by,
      spend: true,
    });
    if (!paid) return;
    const now = new Date();
    const endsAt = r.kind === 'gift' ? null : new Date(now.getTime() + p.settings.codeDays * DAY);
    let code: string | null = null;
    try {
      for (let i = 0; r.kind !== 'gift' && !code; i++)
        try {
          const c = `THANKS-${newCode(8)}`;
          await t.shop_coupons.insertOne({
            code: c,
            kind: r.kind,
            value: r.value,
            minimum: 0,
            maxUses: 1,
            endsAt: endsAt!.toISOString(),
            active: true,
            used: 0,
            memberId: m._id,
            createdBy: by ?? '',
            createdAt: now,
          });
          code = c;
        } catch (e) {
          if (!dupKey(e) || i > 5) throw e;
        }
      await t.loyalty_claims.insertOne({
        memberId: m._id,
        key,
        rewardId: r.id,
        name: r.name,
        kind: r.kind,
        points: r.points,
        state: r.kind === 'gift' ? 'ready' : 'given',
        code,
        endsAt,
        by,
        at: now,
        updatedAt: now,
      });
    } catch (e) {
      await this.points.add(p, m, {
        key: `back:${key}`,
        kind: 'back',
        points: r.points,
        text: `${r.name}, given back`,
      });
      throw e;
    }
    await this.customers.note(p.tenantId, m.contactId, `Took the reward “${r.name}”`);
    await this.changed(p.tenantId, m._id);
  }

  private async claimsOf(m: LoyaltyMemberDoc): Promise<RewardClaim[]> {
    const t = this.db.for(m.tenantId);
    const claims = await t.loyalty_claims
      .find({ memberId: m._id }, { sort: { at: -1 }, limit: 50 })
      .toArray();
    const codes = claims.map((c) => c.code).filter((x): x is string => !!x);
    const used = new Set(
      (codes.length
        ? await t.shop_coupons
            .find({ code: { $in: codes }, used: { $gt: 0 } }, { projection: { code: 1 } })
            .toArray()
        : []
      ).map((c) => c.code),
    );
    return claims.map((c) => claimOf(c, !!c.code && used.has(c.code)));
  }

  // ─── the customer's side ────────────────────────────────────────────────

  private async bySlug(slug: string): Promise<LoyaltyProgramDoc> {
    const p = /^[a-z0-9-]{3,40}$/.test(slug)
      ? await this.db.unscoped.loyalty_programs.findOne({ slug })
      : null;
    if (!p?.settings.on || !(await this.access.allows(p.tenantId, 'loyalty')))
      throw notFound('Programme');
    return p;
  }

  async page(slug: string, ip: string): Promise<PublicLoyalty> {
    await this.limits.consume('points_open', ip);
    return this.toPublic(await this.bySlug(slug));
  }

  private async toPublic(p: LoyaltyProgramDoc): Promise<PublicLoyalty> {
    const t = this.db.for(p.tenantId);
    const [face, shop, desk, on] = await Promise.all([
      this.customers.face(p.tenantId),
      t.shops.findOne({}),
      t.booking_desks.findOne({}),
      this.access.allowed(p.tenantId),
    ]);
    const s = p.settings;
    const orders = on.includes('orders');
    return {
      slug: p.slug,
      business: face,
      pointsName: s.pointsName,
      color: s.color,
      currency: shop?.settings.currency ?? 'INR',
      open: s.on,
      spendPerPoint: orders ? s.spendPerPoint : 0,
      perBooking: on.includes('bookings') ? s.perBooking : 0,
      welcome: s.welcome,
      referral: s.referral,
      friend: s.friend,
      endAfterMonths: s.endAfterMonths,
      levels: s.levels.map(({ tag: _, ...l }) => l),
      // A discount without a shop could not be used.
      rewards: s.rewards
        .filter((r) => r.active && (r.kind === 'gift' || orders))
        .sort((a, b) => a.points - b.points),
      shopUrl: shop?.settings.open && on.includes('catalog') ? `${this.web}/shop/${shop.slug}` : null, // prettier-ignore
      bookingUrl: desk?.settings.open && on.includes('bookings') ? `${this.web}/bookings/${desk.slug}` : null, // prettier-ignore
    };
  }

  /**
   * "Send me my card": always the same answer, so nobody can find out who is a customer. Somebody
   * new joins; the link only ever goes to the email itself.
   */
  async find(slug: string, body: unknown, ip: string) {
    const { email, name } = parse(FindCardSchema, body);
    await this.limits.consume('points_find', ip);
    const p = await this.bySlug(slug);
    void (async () => {
      const contact = await this.customers.contactFor(
        p.tenantId,
        null,
        { name, email, phone: '' },
        null,
        'website',
      );
      if (!contact) return;
      const { member } = await this.points.join(p, contact.id);
      await this.welcome(p, member, email);
      await this.changed(p.tenantId, member._id);
    })().catch((e) => this.log.warn(`points card: ${String(e)}`));
    return { sent: true as const };
  }

  /**
   * Signed in. When only the email matches somebody the business knew already, the card goes to
   * that email instead of opening: `link` is null then.
   */
  async joinSignedIn(
    ctx: TenantContext,
    slug: string,
    ip: string,
  ): Promise<{ link: string | null }> {
    await this.limits.consume('points_find', ip);
    const p = await this.bySlug(slug);
    const personId = await this.reach.personOf(ctx);
    const have = await this.db.for(p.tenantId).loyalty_members.findOne({ personId });
    if (have) return { link: this.link(have) };
    const [{ name }, email] = await Promise.all([
      this.reach.person(personId),
      this.reach.emailOf(personId),
    ]);
    const contact = await this.customers.contactFor(
      p.tenantId,
      personId,
      { name, email, phone: '' },
      null,
      'website',
    );
    if (!contact) throw new AppError('CONFLICT', 'This programme takes no new members now.');
    const { member } = await this.points.join(p, contact.id);
    await this.changed(p.tenantId, member._id);
    if (contact.guess) {
      const why = await this.welcome(p, member, email);
      if (why) throw new AppError('CONFLICT', 'Your card could not be sent. Please ask the business.'); // prettier-ignore
      return { link: null };
    }
    await this.points.belongsTo(member, personId);
    return { link: this.link(member) };
  }

  /** Cards of the signed-in person, at every business that knows them for sure. */
  async mine(ctx: TenantContext): Promise<{ cards: MyPointsCard[] }> {
    const personId = await this.reach.personOf(ctx);
    const rows = await this.db.unscoped.loyalty_members
      .find({ personId }, { sort: { lastAt: -1 }, limit: 200 })
      .toArray();
    const cards: MyPointsCard[] = [];
    for (const m of rows) {
      const p = await this.points.program(m.tenantId);
      if (!p?.settings.on || !(await this.access.allows(m.tenantId, 'loyalty'))) continue;
      cards.push({
        businessName: (await this.customers.face(m.tenantId)).name,
        pointsName: p.settings.pointsName,
        points: m.points,
        level: p.settings.levels.find((l) => l.id === m.levelId)?.name ?? null,
        link: this.link(m),
      });
    }
    return { cards };
  }

  private async byToken(token: string, ip: string) {
    await this.limits.consume('points_open', ip);
    const m = /^([A-Za-z0-9-]{1,64})\.([\w-]{32})$/.exec(token);
    if (!m || !timingSafeEqual(Buffer.from(token), Buffer.from(this.token(m[1]!))))
      throw notFound('Card');
    const member = await this.db.unscoped.loyalty_members.findOne({ _id: m[1]! });
    const p = member ? await this.points.program(member.tenantId) : null;
    if (!member || !p?.settings.on || !(await this.access.allows(member.tenantId, 'loyalty')))
      throw notFound('Card');
    return { member, p };
  }

  async card(token: string, ip: string): Promise<PointsCard> {
    const { member, p } = await this.byToken(token, ip);
    return this.toCard(p, member);
  }
  async takeOnCard(token: string, body: unknown, ip: string): Promise<PointsCard> {
    const { member, p } = await this.byToken(token, ip);
    await this.take(p, member, body, null);
    return this.toCard(p, (await this.points.of(p.tenantId, member.contactId)) ?? member);
  }

  private async toCard(p: LoyaltyProgramDoc, m: LoyaltyMemberDoc): Promise<PointsCard> {
    const t = this.db.for(p.tenantId);
    const [base, contact, entries, claims] = await Promise.all([
      this.toPublic(p),
      t.crm_contacts.findOne({ _id: m.contactId }, { projection: { name: 1 } }),
      t.loyalty_entries.find({ memberId: m._id }, { sort: { at: -1 }, limit: 30 }).toArray(),
      this.claimsOf(m),
    ]);
    const { level, next } = levelAt(p.settings.levels, m.earned);
    const to = base.shopUrl ?? base.bookingUrl;
    return {
      ...base,
      name: contact?.name.split(' ')[0] ?? '',
      code: m.code,
      points: m.points,
      earned: m.earned,
      level: level?.name ?? null,
      next: next ? { name: next.name, missing: next.from - m.earned } : null,
      endsAt: endOf(m, p),
      // What the team wrote for itself stays with the team.
      entries: entries.map((e) => ({
        ...entryOf(e),
        ...(e.kind === 'team' ? { text: e.points > 0 ? 'From the team' : 'Corrected by the team' } : {}), // prettier-ignore
      })),
      claims,
      inviteUrl: (p.settings.referral || p.settings.friend) && to ? `${to}?ref=${m.code}` : null,
    };
  }

  /** The link to their card, to the member only: in their chat with the business, or by email. */
  private async welcome(
    p: LoyaltyProgramDoc,
    m: LoyaltyMemberDoc,
    email?: string,
  ): Promise<string | null> {
    const t = this.db.for(p.tenantId);
    const c = await t.crm_contacts.findOne({ _id: m.contactId });
    if (!c) return 'no contact';
    // Nobody asked for this one: a "no" to messages counts.
    if (!email && c.consent?.email === 'opted_out') return 'wants no messages';
    const account = c.inboxClientId
      ? await t.external_accounts.findOne({ provider: 'sampconnect', clientId: c.inboxClientId })
      : null;
    const s = p.settings;
    return this.customers.tell(
      p.tenantId,
      {
        personId: email ? null : (m.personId ?? account?.externalUserId ?? null),
        customer: { name: c.name, email: email ?? c.emails[0] ?? '' },
      },
      {
        key: `points:${m._id}`,
        title: `Your ${s.pointsName} card`,
        text: `You have ${m.points} ${s.pointsName}. The card shows what you collected and what you can get for it. Your code at the counter: ${m.code}`,
        link: this.link(m),
        button: 'Open my card',
        eyebrow: 'Thank you',
        about: `you collect ${s.pointsName}`,
      },
    );
  }

  // ─── by itself ──────────────────────────────────────────────────────────

  /**
   * Orders, bookings and conversations that changed since the last look. Working from the records
   * rather than from events, nothing is missed after a restart, and looking twice changes nothing.
   */
  async sweep(now = new Date()) {
    const programs = await this.db.unscoped.loyalty_programs
      .find({
        $or: [
          { 'settings.on': true },
          { 'feedback.afterOrder': true },
          { 'feedback.afterBooking': true },
          { 'feedback.afterChat': true },
          { 'feedback.afterTicket': true },
        ],
      } as never)
      .toArray();
    for (const p of programs)
      try {
        if (!(await this.access.allows(p.tenantId, 'loyalty'))) continue;
        await this.look(p, now);
        if (p.settings.on) await this.points.endOld(p, now);
      } catch (e) {
        this.log.warn(`programme ${p.tenantId}: ${String(e)}`);
      }
    await this.feedback.sendDue(now);
  }

  private async look(p: LoyaltyProgramDoc, now: Date) {
    const t = this.db.for(p.tenantId);
    // A little overlap: something saved while the last look was running.
    const since = new Date(p.seenAt.getTime() - 10_000);
    const LIMIT = 500;
    const change = { updatedAt: { $gt: since, $lte: now } };
    const [orders, bookings] = await Promise.all([
      t.shop_orders.find(change, { sort: { updatedAt: 1 }, limit: LIMIT }).toArray(),
      t.service_bookings.find(change, { sort: { updatedAt: 1 }, limit: LIMIT }).toArray(),
    ]);
    // With more than one round of work, the next look goes on where this one stopped.
    const until = new Date(
      Math.min(
        now.getTime(),
        orders.length === LIMIT ? orders.at(-1)!.updatedAt.getTime() : Infinity,
        bookings.length === LIMIT ? bookings.at(-1)!.updatedAt.getTime() : Infinity,
      ),
    );
    let gave = false;
    const joined = new Set<string>();
    for (const o of orders) {
      if (p.settings.on && (await this.order(p, o, joined))) gave = true;
      await this.feedback.afterOrder(p, o);
    }
    for (const b of bookings) {
      if (p.settings.on && (await this.booking(p, b, joined))) gave = true;
      await this.feedback.afterBooking(p, b);
    }
    await this.feedback.afterTalks(p, since, until);
    await t.loyalty_programs.updateOne({ _id: p._id }, { $set: { seenAt: until } });
    if (gave || joined.size) await this.changed(p.tenantId);
    // After the points of what made them join are there.
    for (const id of joined) {
      const m = await this.points.of(p.tenantId, id);
      if (m) await this.welcome(p, m);
    }
  }

  private async memberFor(
    p: LoyaltyProgramDoc,
    x: { contactId: string; contactGuess: boolean; personId: string | null },
    good: boolean,
    joined: Set<string>,
  ) {
    let m = await this.points.of(p.tenantId, x.contactId);
    // Somebody who only typed an email of this contact doesn't make them join.
    if (!m && good && !x.contactGuess && p.settings.autoJoin)
      try {
        const done = await this.points.join(p, x.contactId);
        m = done.member;
        if (done.isNew) joined.add(x.contactId);
      } catch (e) {
        this.log.warn(`join ${p.tenantId}: ${(e as Error).message}`);
      }
    if (m && x.personId && !x.contactGuess) await this.points.belongsTo(m, x.personId);
    return m;
  }

  private async order(
    p: LoyaltyProgramDoc,
    o: ShopOrderDoc,
    joined: Set<string>,
  ): Promise<boolean> {
    const over = o.completedAt ?? o.updatedAt;
    if (!o.contactId || over < p.pointsSince) return false;
    const got = o.status === 'completed' ? Math.min(o.total, o.paid - o.refunded) : 0;
    const m = await this.memberFor(p, { ...o, contactId: o.contactId }, got > 0, joined);
    if (!m) return false;
    // Switched off later: what was given stays.
    const diff = p.settings.spendPerPoint
      ? await this.points.setFor(p, m, `order:${o._id}`, 'order', `Order ${o.number}`, (times) =>
          loyaltyPointsFor(got, p.settings.spendPerPoint, times),
        )
      : 0;
    if (got > 0 && o.ref && !o.contactGuess) await this.brought(p, m, o.ref, over);
    return diff !== 0;
  }

  private async booking(
    p: LoyaltyProgramDoc,
    b: ServiceBookingDoc,
    joined: Set<string>,
  ): Promise<boolean> {
    if (!b.contactId || b.endsAt < p.pointsSince) return false;
    const done = b.status === 'completed';
    const m = await this.memberFor(p, { ...b, contactId: b.contactId }, done, joined);
    if (!m) return false;
    const diff = p.settings.perBooking
      ? await this.points.setFor(p, m, `booking:${b._id}`, 'booking', b.serviceName, (times) =>
          done ? Math.floor(p.settings.perBooking * times + 1e-9) : 0,
        )
      : 0;
    if (done && b.ref && !b.contactGuess) await this.brought(p, m, b.ref, b.endsAt);
    return diff !== 0;
  }

  /** A friend bought or came for the first time: both get their points, once. */
  private async brought(p: LoyaltyProgramDoc, friend: LoyaltyMemberDoc, ref: string, over: Date) {
    const t = this.db.for(p.tenantId);
    const who = await t.loyalty_members.findOne({ code: ref.toUpperCase() });
    if (!who || who._id === friend._id) return;
    const before = await Promise.all([
      t.shop_orders.countDocuments({
        contactId: friend.contactId,
        status: 'completed',
        completedAt: { $lt: over },
      }),
      t.service_bookings.countDocuments({
        contactId: friend.contactId,
        status: 'completed',
        endsAt: { $lt: over },
      }),
    ]);
    if (before.some(Boolean)) return;
    if (p.settings.referral)
      await this.points.add(p, who, {
        key: `referral:${friend.contactId}`,
        kind: 'referral',
        points: p.settings.referral,
        text: 'A friend you brought',
      });
    if (p.settings.friend)
      await this.points.add(p, friend, {
        key: 'friend',
        kind: 'friend',
        points: p.settings.friend,
        text: 'You came through a friend',
      });
  }
}

function endOf(m: LoyaltyMemberDoc, p: LoyaltyProgramDoc) {
  const months = p.settings.endAfterMonths;
  return months && m.points > 0 ? addMonths(m.lastAt.toISOString().slice(0, 10), months) : null;
}
const rowOf = (
  m: LoyaltyMemberDoc,
  p: LoyaltyProgramDoc,
  c: { name: string; emails: string[]; phones: string[] } | null | undefined,
): LoyaltyMemberRow => ({
  id: m._id,
  contactId: m.contactId,
  name: c?.name ?? 'Somebody',
  email: c?.emails[0] ?? null,
  phone: c?.phones[0] ?? null,
  code: m.code,
  points: m.points,
  earned: m.earned,
  level: p.settings.levels.find((l) => l.id === m.levelId)?.name ?? null,
  joinedAt: m.joinedAt.toISOString(),
  lastAt: m.lastAt.toISOString(),
});
const entryOf = (e: LoyaltyEntryDoc): Omit<PointsEntry, 'byName'> => ({
  id: e._id,
  kind: e.kind,
  points: e.points,
  text: e.text,
  at: e.at.toISOString(),
});
const claimOf = (c: LoyaltyClaimDoc, codeUsed: boolean): RewardClaim => ({
  id: c._id,
  name: c.name,
  kind: c.kind,
  points: c.points,
  state: c.state,
  code: c.code,
  codeUsed,
  endsAt: c.endsAt?.toISOString() ?? null,
  at: c.at.toISOString(),
});
