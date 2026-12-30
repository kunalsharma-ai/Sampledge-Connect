import { createHash, randomInt } from 'node:crypto';
import {
  Injectable,
  Inject,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  BENEFIT_ORDER_STATES,
  BenefitAgreeSchema,
  BenefitOrdersQuerySchema,
  BenefitSettingsSchema,
  BenefitUsedSchema,
  DEFAULT_BENEFIT_SETTINGS,
  PlayBenefitSchema,
  TakeBenefitSchema,
  benefitChances,
  benefitPick,
  benefitState,
  benefitTurns,
  expiryNote,
  inBenefitCountry,
  nextBenefit,
  type BenefitBlock,
  type BenefitBrand,
  type BenefitCategory,
  type BenefitCheck,
  type BenefitGame,
  type BenefitOrder,
  type BenefitOrders,
  type BenefitPlay,
  type BenefitReward,
  type BenefitSecret,
  type BenefitSettings,
  type BenefitTaken,
  type BenefitWallet,
  type BenefitsHome,
  type NotificationKind,
} from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type {
  RbBrandDoc,
  RbCategoryDoc,
  RbGameDoc,
  RbMemberDoc,
  RbOrderDoc,
  RbPlayDoc,
  RbRewardDoc,
} from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { decryptSecret } from '../integration-settings/cipher.js';
import { NetworkSettingsService } from '../network/network-settings.service.js';
import { NetworkService } from '../network/network.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { countryOfIp } from '../panel-network/ip-country.js';
import { PanelAccess } from '../panel-network/panel-access.js';
import { EngagementService } from '../streaks/engagement.service.js';
import { RewardsService } from '../streaks/rewards.service.js';
import type { Owner } from '../streaks/people.service.js';
import { StreaksService } from '../streaks/streaks.service.js';

const SETTINGS_TTL_MS = 5_000;
const TICK_MS = 30_000;
const DAY = 86_400_000;
/** An order or a turn that isn't finished after this long was cut off: the sweep finishes it. */
const CUT_OFF_MS = 60_000;
const BUSY_MS = 20_000;
const TELL_LOT = 200;
export const NO_LAST_DAY = '9999-12-31';
const ID = /^[a-f0-9]{24}$/;
/** Said to people when only this many are left. */
const FEW = 20;
const REF = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newRef = () => {
  const c = Array.from({ length: 8 }, () => REF[randomInt(REF.length)]).join('');
  return `RB-${c.slice(0, 4)}-${c.slice(4)}`;
};
export const isDuplicate = (e: unknown) => e instanceof MongoServerError && e.code === 11000;
export const termsVersion = (text: string) =>
  createHash('sha256').update(text).digest('hex').slice(0, 12);
const fill = (text: string, v: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all));
const said = (n: number) => n.toLocaleString('en');
const startOf = (what: 'day' | 'week' | 'month', now: Date) => {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (what === 'week') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  if (what === 'month') d.setUTCDate(1);
  return d;
};
export const today = (now = new Date()) => now.toISOString().slice(0, 10);

interface Person {
  userId: string;
  member: boolean;
  country: string | null;
  places: string[];
  since: Date;
  doc: RbMemberDoc | null;
}
interface Shelf {
  categories: RbCategoryDoc[];
  brands: Map<string, RbBrandDoc>;
  rewards: RbRewardDoc[];
  /** What is left of each; null: no limit. */
  left: Map<string, number | null>;
}
/** Where a request came from. */
export interface From {
  ip: string | null;
}

/**
 * Rewards & Benefits (docs/rewards-benefits.md): the shop, scratch cards, wheels and My Rewards for
 * members. What there is comes from MADP (benefits-admin.service.ts). Everything that takes points or
 * gives something away is written down first and finished step by step; each step counts once, so a
 * request sent twice, two at the same moment or a restart in the middle never pay or give twice.
 */
@Injectable()
export class BenefitsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(BenefitsService.name);
  private cached: { at: number; value: BenefitSettings; startedAt: Date | null } | null = null;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly network: NetworkService,
    private readonly console: NetworkSettingsService,
    private readonly panel: PanelAccess,
    private readonly points: RewardsService,
    private readonly streaks: StreaksService,
    private readonly engagement: EngagementService,
    private readonly notifications: NotificationsService,
    private readonly signer: AttachmentsService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.streaks.earned = (o, points) => this.afterEarning(o, points);
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call tick() themselves
    this.timer = setInterval(() => void runJob('benefits.tick', () => this.tick()), TICK_MS);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // ─── settings and shelves ───────────────────────────────────────────────────

  async state(): Promise<{ value: BenefitSettings; startedAt: Date | null }> {
    if (this.cached && Date.now() - this.cached.at < SETTINGS_TTL_MS) return this.cached;
    const doc = await (await this.network.net()).rb_settings.findOne({});
    const d = DEFAULT_BENEFIT_SETTINGS;
    const saved = doc?.settings ?? {};
    const r = BenefitSettingsSchema.safeParse({
      ...d,
      ...saved,
      texts: { ...d.texts, ...saved.texts },
    });
    // Settings this version can't read never open anything.
    this.cached = {
      at: Date.now(),
      value: r.success ? r.data : d,
      startedAt: doc?.startedAt ?? null,
    };
    return this.cached;
  }
  forgetSettings() {
    this.cached = null;
  }
  /** Codes are never kept readable; this finds the same one again. */
  hash = (kind: 'code' | 'ip', v: string) => this.signer.signPayload(`rb.${kind}.${v}`);

  /** What is left of each reward; codes past their last day don't count. */
  async stock(net: ScopedDb, rewards: RbRewardDoc[]): Promise<Map<string, number | null>> {
    const coded = rewards.filter((r) => r.delivery === 'codes').map((r) => r._id);
    const free = coded.length
      ? await net.rb_codes
          .aggregate<{ _id: string; n: number }>([
            { $match: { rewardId: { $in: coded }, state: 'free', lastDay: { $gte: today() } } },
            { $group: { _id: '$rewardId', n: { $sum: 1 } } },
          ])
          .toArray()
      : [];
    const n = new Map(free.map((f) => [f._id, f.n]));
    return new Map(
      rewards.map((r) => [
        r._id,
        r.delivery === 'codes'
          ? (n.get(r._id) ?? 0)
          : r.stock === null
            ? null
            : Math.max(0, r.stock - r.given),
      ]),
    );
  }

  private async shelf(net: ScopedDb): Promise<Shelf> {
    const [categories, brands, rewards] = await Promise.all([
      net.rb_categories.find({ on: true }, { sort: { order: 1, _id: 1 } }).toArray(),
      net.rb_brands.find({}).toArray(),
      net.rb_rewards.find({ archivedAt: null, on: true }, { sort: { order: 1, _id: 1 } }).toArray(),
    ]);
    const on = new Set(categories.map((c) => c._id));
    const byId = new Map(brands.map((b) => [b._id, b]));
    // A category or a brand that is off takes its rewards with it.
    const open = rewards.filter(
      (r) => on.has(r.categoryId) && (!r.brandId || byId.get(r.brandId)?.on),
    );
    return { categories, brands: byId, rewards: open, left: await this.stock(net, open) };
  }
  brandOut(b: RbBrandDoc | null | undefined): BenefitBrand | null {
    return b
      ? { brandId: b._id, name: b.name, color: b.color, logoId: b.logoAllowed ? b.logoId : null }
      : null;
  }
  private categoryOut(c: RbCategoryDoc): BenefitCategory {
    const { name, description, emoji, colors, iconId, bannerId } = c;
    return { categoryId: c._id, name, description, emoji, colors, iconId, bannerId };
  }

  // ─── who ────────────────────────────────────────────────────────────────────

  /** Adults only; a teen of a panel never gets here (panel-routes.ts), and is refused here too. */
  private async open(ctx: TenantContext) {
    const [net, s] = await Promise.all([
      this.network.assertNetwork(ctx),
      this.state(),
      this.console.assertPart(ctx.userId),
    ]);
    if (!s.value.enabled || !s.startedAt)
      throw new AppError('FORBIDDEN', 'Rewards & Benefits is not open right now', {
        reason: 'benefits_off',
      });
    const [m, p, doc] = await Promise.all([
      this.panel.member(ctx.userId),
      this.network.profileOf(ctx.userId),
      net.rb_members.findOne({ userId: ctx.userId }),
    ]);
    if (!p || p.suspendedAt || (m && (m.audience !== 'adult' || m.state !== 'listed')))
      throw new AppError('FORBIDDEN', 'Rewards & Benefits is for adult members', {
        reason: 'benefits_adults',
      });
    const d = p.discovery;
    const who: Person = {
      userId: ctx.userId,
      member: !!m,
      country: d?.country?.toUpperCase() ?? null,
      places: [d?.region, d?.city].filter((x): x is string => !!x).map((x) => x.toLowerCase()),
      since: p.createdAt,
      doc,
    };
    return { net, s: s.value, startedAt: s.startedAt, who };
  }
  private owner(ctx: TenantContext): Owner {
    return { tenantId: ctx.tenantId, userId: ctx.userId };
  }

  /** One thing at a time per person: limits are counted and used in one go. */
  private async alone<T>(net: ScopedDb, userId: string, fn: () => Promise<T>): Promise<T> {
    const busy = new AppError('CONFLICT', 'One moment, your last tap is still being finished', {
      reason: 'busy',
    });
    const until = new Date(Date.now() + BUSY_MS);
    try {
      const got = await net.rb_members.findOneAndUpdate(
        {
          userId,
          $or: [{ busyUntil: null }, { busyUntil: { $lt: new Date() } }],
        } as Filter<RbMemberDoc>,
        { $set: { busyUntil: until } },
        { upsert: true, returnDocument: 'after' },
      );
      if (!got) throw busy;
    } catch (e) {
      // Somebody is in there: the upsert ran into the one row of this person.
      if (isDuplicate(e)) throw busy;
      throw e;
    }
    try {
      return await fn();
    } finally {
      await net.rb_members
        .updateOne({ userId, busyUntil: until }, { $set: { busyUntil: null } })
        .catch(() => undefined);
    }
  }

  // ─── the page ───────────────────────────────────────────────────────────────

  async home(ctx: TenantContext): Promise<BenefitsHome> {
    const { net, s, startedAt, who } = await this.open(ctx);
    const o = this.owner(ctx);
    const [shelf, u, sources, orders, cards, games, cfg] = await Promise.all([
      this.shelf(net),
      this.points.usable(o, startedAt, s.oldPoints),
      this.points.sources(o),
      net.rb_orders
        .find(
          { userId: who.userId, hidden: { $ne: true } },
          { projection: { rewardId: 1, state: 1, points: 1, at: 1 } },
        )
        .toArray(),
      net.rb_plays
        .find({ userId: who.userId, state: 'sealed' }, { sort: { _id: -1 }, limit: 20 })
        .toArray(),
      this.games(net, s, who),
      this.engagement.config(),
    ]);
    const streak = await this.streaks.overallDays(o);
    const counts = new Map<string, number>();
    for (const x of orders)
      if (x.state !== 'failed') counts.set(x.rewardId, (counts.get(x.rewardId) ?? 0) + 1);
    const now = new Date();
    const rewards = shelf.rewards
      .filter((r) => !r.prizeOnly && inBenefitCountry(r.countries, who.country))
      .filter((r) => ['live', 'out'].includes(benefitState(r, shelf.left.get(r._id)!, now)))
      .map((r) =>
        this.rewardOut(r, shelf, counts.get(r._id) ?? 0, {
          s,
          who,
          usable: u.usable,
          streak,
          suspended: !!u.p.suspended,
        }),
      );
    const version = termsVersion(s.terms);
    const pendingPoints = orders
      .filter((x) => x.state === 'pending' || x.state === 'waiting')
      .reduce((n, x) => n + x.points, 0);
    const wallet: BenefitWallet = {
      usable: u.usable,
      available: u.available,
      locked: Math.max(0, u.available - u.usable),
      earned: u.p.xp + (u.p.comp?.earned ?? 0),
      redeemed: u.p.spent ?? 0,
      pending: pendingPoints,
      expired: u.p.lapsed ?? 0,
      sources,
      expiry: expiryNote(cfg.points.expireAfterDays, cfg.recovery.windowDays),
    };
    return {
      enabled: true,
      redeem: s.redeem,
      terms: who.doc?.terms === version ? null : { version, text: s.terms },
      termsText: s.terms,
      country: who.country,
      wallet,
      categories: shelf.categories
        .filter((c) => rewards.some((r) => r.categoryId === c._id))
        .map((c) => this.categoryOut(c)),
      rewards,
      games: await Promise.all(
        games.map((g) =>
          this.gameOut(net, g, shelf, { s, who, u, counts, suspended: !!u.p.suspended }),
        ),
      ),
      cards: cards.map((c) =>
        this.playOut(
          c,
          games.find((g) => g._id === c.gameId),
        ),
      ),
      mine: {
        ready: orders.filter((x) => x.state === 'ready').length,
        waiting: orders.filter((x) => x.state === 'waiting' || x.state === 'pending').length,
      },
      next: s.redeem ? nextBenefit(u.usable, rewards) : null,
      closedPlaces: who.doc?.notClosedPlace ? [] : this.closedPlaces(s, who),
    };
  }

  private rewardOut(
    r: RbRewardDoc,
    shelf: Shelf,
    mine: number,
    x: { s: BenefitSettings; who: Person; usable: number; streak: number; suspended: boolean },
  ): BenefitReward {
    const left = shelf.left.get(r._id) ?? null;
    return {
      rewardId: r._id,
      categoryId: r.categoryId,
      brand: this.brandOut(r.brandId ? shelf.brands.get(r.brandId) : null),
      title: r.title,
      description: r.description,
      how: r.how,
      terms: r.terms,
      pictureId: r.pictureId,
      delivery: r.delivery,
      worth: r.worth,
      points: r.points,
      affiliate: r.affiliate,
      left: left !== null && left <= FEW ? left : null,
      out: left === 0,
      until: r.to?.toISOString() ?? null,
      validDays: r.validDays,
      perPerson: r.perPerson,
      mine,
      featured: r.featured,
      blocked: this.blocked(r, left, mine, x),
    };
  }
  private blocked(
    r: RbRewardDoc,
    left: number | null,
    mine: number,
    x: { s: BenefitSettings; who: Person; usable: number; streak: number; suspended: boolean },
  ): { why: BenefitBlock; text: string } | null {
    const no = (why: BenefitBlock, text: string) => ({ why, text });
    if (!x.s.redeem) return no('off', 'Taking rewards is paused right now');
    if (left === 0) return no('stock', 'Out of stock');
    const person = this.personBlock(x.s, x.who, x.suspended);
    if (person) return person;
    if (r.perPerson && mine >= r.perPerson)
      return no(
        'limit',
        r.perPerson === 1 ? 'You already have it' : 'You have the most you can get',
      );
    if (r.minStreak > x.streak)
      return no('streak', `For people with a streak of ${r.minStreak} days or more`);
    if (r.points && x.usable < Math.max(r.points, x.s.minBalance))
      return x.usable < r.points
        ? no('points', `${said(r.points - x.usable)} more points to go`)
        : no('balance', `You need at least ${said(x.s.minBalance)} points in your wallet`);
    return null;
  }
  private personBlock(s: BenefitSettings, who: Person, suspended: boolean) {
    if (suspended) return { why: 'account' as const, text: 'Rewards are paused for your account' };
    const days = Math.ceil(s.minAccountDays - (Date.now() - who.since.getTime()) / DAY);
    return days > 0
      ? {
          why: 'account' as const,
          text: `Your account is new. Rewards open in ${days} day${days === 1 ? '' : 's'}`,
        }
      : null;
  }

  async agree(ctx: TenantContext, body: unknown): Promise<BenefitsHome> {
    const v = parse(BenefitAgreeSchema, body);
    const { net, s, who } = await this.open(ctx);
    if (v.version !== termsVersion(s.terms))
      throw new AppError('CONFLICT', 'The terms have changed. Please read them again.');
    await net.rb_members.updateOne(
      { userId: who.userId },
      { $set: { terms: v.version, agreedAt: new Date() } },
      { upsert: true },
    );
    return this.home(ctx);
  }
  private assertAgreed(s: BenefitSettings, who: Person) {
    if (who.doc?.terms !== termsVersion(s.terms))
      throw new AppError('CONFLICT', 'Please agree to the terms first', { reason: 'terms' });
  }

  // ─── taking a reward ────────────────────────────────────────────────────────

  async take(ctx: TenantContext, id: string, body: unknown, from: From): Promise<BenefitTaken> {
    const v = parse(TakeBenefitSchema, body);
    const { net, s, startedAt, who } = await this.open(ctx);
    const o = this.owner(ctx);
    const done = async (d: RbOrderDoc): Promise<BenefitTaken> => ({
      order: await this.orderOut(net, d),
      usable: (await this.points.usable(o, startedAt, s.oldPoints)).usable,
    });
    const again = await net.rb_orders.findOne({ userId: who.userId, clientId: v.clientId });
    if (again) return done(again);
    this.assertAgreed(s, who);
    return this.alone(net, who.userId, async () => {
      const shelf = await this.shelf(net);
      const r = shelf.rewards.find((x) => x._id === id);
      const now = new Date();
      if (
        !r ||
        r.prizeOnly ||
        !inBenefitCountry(r.countries, who.country) ||
        !['live', 'out'].includes(benefitState(r, shelf.left.get(id)!, now))
      )
        throw notFound('Reward');
      if (r.points !== v.points)
        throw new AppError('CONFLICT', `This now costs ${said(r.points)} points. Take it again?`, {
          reason: 'price',
        });
      const u = await this.points.usable(o, startedAt, s.oldPoints);
      const mine = await net.rb_orders.countDocuments({
        userId: who.userId,
        rewardId: id,
        state: { $ne: 'failed' },
      });
      const no = this.blocked(r, shelf.left.get(id)!, mine, {
        s,
        who,
        usable: u.usable,
        streak: await this.streaks.overallDays(o),
        suspended: !!u.p.suspended,
      });
      if (no) throw new AppError('CONFLICT', no.text, { reason: no.why });
      await this.assertLimits(net, s, who.userId, r.points, now);
      const order = await this.place(net, r, {
        who,
        clientId: v.clientId,
        source: r.points ? 'points' : 'free',
        points: r.points,
        gameId: null,
        checks: await this.checks(net, s, who, r, from),
        ip: from.ip,
      });
      return done(await this.finish(net, order, { s, allowance: u.allowance }));
    });
  }

  private async assertLimits(
    net: ScopedDb,
    s: BenefitSettings,
    userId: string,
    points: number,
    now: Date,
  ) {
    const mine = { userId, state: { $ne: 'failed' }, source: { $in: ['points', 'free'] } };
    if (s.maxOrdersDay) {
      const n = await net.rb_orders.countDocuments({
        ...mine,
        at: { $gte: startOf('day', now) },
      } as Filter<RbOrderDoc>);
      if (n >= s.maxOrdersDay)
        throw new AppError('CONFLICT', 'That is all for today. Come back tomorrow.', {
          reason: 'limit',
        });
    }
    for (const [span, most] of [
      ['day', s.maxPointsDay],
      ['month', s.maxPointsMonth],
    ] as const) {
      if (!most || !points) continue;
      const [sum] = await net.rb_orders
        .aggregate<{ n: number }>([
          { $match: { ...mine, at: { $gte: startOf(span, now) } } },
          { $group: { _id: null, n: { $sum: '$points' } } },
        ])
        .toArray();
      if ((sum?.n ?? 0) + points > most)
        throw new AppError(
          'CONFLICT',
          `You can use up to ${said(most)} points a ${span}, and ${said(Math.max(0, most - (sum?.n ?? 0)))} are left.`,
          { reason: 'limit' },
        );
    }
  }

  /** What makes an order wait for a person in MADP. Nobody is accused: it is looked at. */
  private async checks(
    net: ScopedDb,
    s: BenefitSettings,
    who: Person,
    r: RbRewardDoc,
    from: From,
  ): Promise<BenefitCheck[]> {
    const out: BenefitCheck[] = [];
    if (r.delivery === 'manual') out.push('manual');
    // An offer of a partner costs nobody anything.
    if (r.delivery === 'link') return out;
    if (s.reviewFrom && r.points >= s.reviewFrom) out.push('cost');
    if (s.reviewSameAddress && from.ip) {
      const others = await net.rb_orders.distinct('userId', {
        ipHash: this.hash('ip', from.ip),
        at: { $gte: new Date(Date.now() - DAY) },
        userId: { $ne: who.userId },
      } as Filter<RbOrderDoc>);
      if (others.length >= s.reviewSameAddress) out.push('address');
    }
    if (s.reviewOtherCountry && who.country) {
      const seen = await countryOfIp(from.ip);
      if (seen && seen !== who.country) out.push('country');
    }
    return out;
  }

  private async place(
    net: ScopedDb,
    r: RbRewardDoc,
    x: {
      who: Pick<Person, 'userId' | 'member' | 'country'>;
      clientId: string;
      source: RbOrderDoc['source'];
      points: number;
      gameId: string | null;
      checks: BenefitCheck[];
      ip: string | null;
      ipHash?: string | null;
      /** A prize under a scratch card: nobody sees it before the card is scratched. */
      hidden?: boolean;
    },
  ): Promise<RbOrderDoc> {
    for (let i = 0; ; i++)
      try {
        return await net.rb_orders.insertOne({
          ref: newRef(),
          userId: x.who.userId,
          clientId: x.clientId,
          rewardId: r._id,
          categoryId: r.categoryId,
          brandId: r.brandId,
          gameId: x.gameId,
          source: x.source,
          points: x.points,
          state: 'pending',
          checks: x.checks,
          title: r.title,
          delivery: r.delivery,
          worth: r.worth,
          how: r.how,
          terms: r.terms,
          codeEnc: null,
          until: null,
          note: null,
          member: x.who.member,
          country: x.who.country,
          ...(x.hidden ? { hidden: true } : {}),
          ipHash: x.ipHash ?? (x.ip ? this.hash('ip', x.ip) : null),
          at: new Date(),
          doneAt: null,
        });
      } catch (e) {
        if (!isDuplicate(e)) throw e;
        const same = await net.rb_orders.findOne({ userId: x.who.userId, clientId: x.clientId });
        if (same) return same;
        if (i > 5) throw e;
      }
  }

  /** One piece for this order, or null when there is none. The same order again: the same piece. */
  private async pick(net: ScopedDb, d: RbOrderDoc): Promise<{ lastDay: string | null } | null> {
    if (d.delivery === 'codes') {
      const has = await net.rb_codes.findOne({ orderId: d._id });
      if (has) return { lastDay: has.lastDay };
      try {
        // The ones that run out first go first.
        const c = await net.rb_codes.findOneAndUpdate(
          { rewardId: d.rewardId, state: 'free', lastDay: { $gte: today() } },
          { $set: { state: 'given', orderId: d._id } },
          { sort: { lastDay: 1, _id: 1 }, returnDocument: 'after' },
        );
        return c && { lastDay: c.lastDay };
      } catch (e) {
        if (!isDuplicate(e)) throw e;
        return { lastDay: (await net.rb_codes.findOne({ orderId: d._id }))!.lastDay };
      }
    }
    const took = await net.rb_rewards.updateOne(
      {
        _id: d.rewardId,
        holds: { $ne: d._id },
        $or: [{ stock: null }, { $expr: { $lt: ['$given', '$stock'] } }],
      } as never,
      { $inc: { given: 1 }, $push: { holds: d._id } } as never,
    );
    return took.modifiedCount === 1 ||
      (await net.rb_rewards.findOne({ _id: d.rewardId, holds: d._id } as never))
      ? { lastDay: null }
      : null;
  }
  private async putBack(net: ScopedDb, d: RbOrderDoc) {
    if (d.delivery === 'codes')
      await net.rb_codes.updateOne({ orderId: d._id }, {
        $set: { state: 'free' },
        $unset: { orderId: '' },
      } as never);
    else
      await net.rb_rewards.updateOne(
        { _id: d.rewardId, holds: d._id } as never,
        { $inc: { given: -1 }, $pull: { holds: d._id } } as never,
      );
  }
  private payKey = (d: { _id: string }) => `benefit:${d._id}`;

  /** From written down to ready: a piece, then the points, then theirs. Safe to run again. */
  private async finish(
    net: ScopedDb,
    d: RbOrderDoc,
    x: { s: BenefitSettings; allowance?: number },
  ): Promise<RbOrderDoc> {
    if (d.state !== 'pending') return d;
    const o: Owner = { tenantId: d.tenantId, userId: d.userId };
    const piece = await this.pick(net, d);
    if (!piece) return this.fail(net, d, 'It is out of stock.', x.s, true);
    if (d.points) {
      const { startedAt } = await this.state();
      const allowance =
        x.allowance ??
        (startedAt ? (await this.points.usable(o, startedAt, x.s.oldPoints)).allowance : 0);
      const paid = await this.points.payBenefit(o, {
        key: this.payKey(d),
        amount: d.points,
        allowance,
        title: d.title,
        ref: d._id,
      });
      if (!paid) return this.fail(net, d, 'There were not enough points.', x.s, true);
    }
    const r = await net.rb_rewards.findOne({ _id: d.rewardId });
    const days = r?.validDays ? new Date(Date.now() + r.validDays * DAY) : null;
    const until =
      piece.lastDay && piece.lastDay !== NO_LAST_DAY
        ? new Date(`${piece.lastDay}T23:59:59.999Z`)
        : days;
    const wait = d.checks.length > 0;
    const done = await net.rb_orders.findOneAndUpdate(
      { _id: d._id, state: 'pending' },
      { $set: { state: wait ? 'waiting' : 'ready', until, doneAt: wait ? null : new Date() } },
      { returnDocument: 'after' },
    );
    if (!done) return (await net.rb_orders.findOne({ _id: d._id }))!;
    if (!wait) await this.letGo(net, done);
    // The answer on the screen says it already; a prize is told by its card or wheel.
    if (!d.hidden && (wait || d.source === 'points'))
      await this.tellOrder(done, wait ? x.s.texts.waiting : x.s.texts.ready);
    return done;
  }
  /** Delivered: it can't come back any more. */
  private letGo = (net: ScopedDb, d: RbOrderDoc) =>
    net.rb_rewards.updateOne(
      { _id: d.rewardId, holds: d._id } as never,
      { $pull: { holds: d._id } } as never,
    );

  /** It couldn't be given: piece and points go back, whatever was taken. */
  async fail(
    net: ScopedDb,
    d: RbOrderDoc,
    note: string,
    s: BenefitSettings,
    quiet = false,
  ): Promise<RbOrderDoc> {
    const mine = await net.rb_orders.findOneAndUpdate(
      { _id: d._id, state: { $in: ['pending', 'waiting'] } },
      { $set: { state: 'failed', note, back: 'due', doneAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!mine) return (await net.rb_orders.findOne({ _id: d._id }))!;
    await this.giveBack(net, mine);
    if (!quiet && !mine.hidden) await this.tellOrder(mine, s.texts.failed);
    return (await net.rb_orders.findOne({ _id: d._id }))!;
  }
  private async giveBack(net: ScopedDb, d: RbOrderDoc) {
    await this.putBack(net, d);
    if (d.points)
      await this.points.returnBenefit(
        { tenantId: d.tenantId, userId: d.userId },
        this.payKey(d),
        `${d.title}: ${d.note ?? 'not delivered'}`,
      );
    await net.rb_orders.updateOne({ _id: d._id }, { $set: { back: 'done' } });
  }

  /** The team said yes: the person has it from now on. */
  async deliver(net: ScopedDb, d: RbOrderDoc, x: { note: string; codeEnc: string | null }) {
    const s = (await this.state()).value;
    const done = await net.rb_orders.findOneAndUpdate(
      { _id: d._id, state: 'waiting' },
      {
        $set: {
          state: 'ready',
          note: x.note || null,
          codeEnc: x.codeEnc,
          doneAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );
    if (!done) throw new AppError('CONFLICT', 'Somebody decided this already');
    await this.letGo(net, done);
    if (!done.hidden) await this.tellOrder(done, s.texts.ready);
  }

  private async tell(userId: string, kind: NotificationKind, key: string, text: string) {
    const { tenantId } = await this.network.ids();
    await this.notifications
      .notifyEvent(tenantId, [userId], {
        kind,
        key,
        actorId: 'sampconnect',
        actorName: 'Rewards & Benefits',
        preview: text.slice(0, 200),
        push: {
          title: 'Rewards & Benefits',
          body: text,
          data: { type: 'network', space: 'network', kind, messageId: key },
        },
      })
      .catch((e) => this.log.warn(`notice ${key}: ${String(e)}`));
  }
  private tellOrder(d: RbOrderDoc, text: string, extra: Record<string, string | number> = {}) {
    return this.tell(
      d.userId,
      'benefit_order',
      `benefit:${d._id}`,
      fill(text, { reward: d.title, points: said(d.points), ...extra }),
    );
  }

  // ─── My Rewards ─────────────────────────────────────────────────────────────

  private async orderOut(net: ScopedDb, d: RbOrderDoc, shelf?: Map<string, RbBrandDoc>) {
    const [brand, r] = await Promise.all([
      d.brandId ? (shelf?.get(d.brandId) ?? net.rb_brands.findOne({ _id: d.brandId })) : null,
      net.rb_rewards.findOne({ _id: d.rewardId }, { projection: { pictureId: 1 } }),
    ]);
    const out: BenefitOrder = {
      orderId: d._id,
      ref: d.ref,
      rewardId: d.rewardId,
      title: d.title,
      brand: this.brandOut(brand),
      pictureId: r?.pictureId ?? null,
      delivery: d.delivery,
      worth: d.worth,
      source: d.source,
      points: d.points,
      state: d.state,
      at: d.at.toISOString(),
      until: d.until?.toISOString() ?? null,
      how: d.how,
      terms: d.terms,
      note: d.note,
    };
    return out;
  }
  async orders(ctx: TenantContext, query: unknown): Promise<BenefitOrders> {
    const q = parse(BenefitOrdersQuerySchema, query);
    const { net, who } = await this.mine(ctx);
    const states = {
      all: BENEFIT_ORDER_STATES,
      ready: ['ready'],
      waiting: ['waiting', 'pending'],
      used: ['used'],
      expired: ['expired'],
      failed: ['failed'],
    }[q.view];
    const rows = await net.rb_orders
      .find(
        {
          userId: who,
          hidden: { $ne: true },
          state: { $in: [...states] },
          ...(q.before ? { _id: { $lt: q.before } } : {}),
        } as Filter<RbOrderDoc>,
        { sort: { _id: -1 }, limit: q.limit + 1 },
      )
      .toArray();
    const brands = new Map((await net.rb_brands.find({}).toArray()).map((b) => [b._id, b]));
    const page = rows.slice(0, q.limit);
    return {
      items: await Promise.all(page.map((d) => this.orderOut(net, d, brands))),
      next: rows.length > q.limit ? page.at(-1)!._id : null,
    };
  }
  /** What somebody already has stays theirs, also while the section is closed. */
  private async mine(ctx: TenantContext) {
    const net = await this.network.assertNetwork(ctx);
    const m = await this.panel.member(ctx.userId);
    if (m && m.audience !== 'adult') throw notFound('Reward');
    return { net, who: ctx.userId };
  }
  private async order(ctx: TenantContext, id: string) {
    const { net, who } = await this.mine(ctx);
    const d = ID.test(id)
      ? await net.rb_orders.findOne({ _id: id, userId: who, hidden: { $ne: true } })
      : null;
    if (!d) throw notFound('Reward');
    return { net, d };
  }
  /** The code or the address, only for the person it belongs to. */
  async secret(ctx: TenantContext, id: string): Promise<BenefitSecret> {
    const { net, d } = await this.order(ctx, id);
    if (!['ready', 'used'].includes(d.state)) throw notFound('Code');
    const none: BenefitSecret = { code: null, pin: null, url: null };
    if (d.delivery === 'codes') {
      const c = await net.rb_codes.findOne({ orderId: d._id });
      if (!c) throw notFound('Code');
      return {
        ...none,
        code: decryptSecret(c.codeEnc),
        pin: c.pinEnc ? decryptSecret(c.pinEnc) : null,
      };
    }
    if (d.delivery === 'manual') return { ...none, code: d.codeEnc && decryptSecret(d.codeEnc) };
    const r = await net.rb_rewards.findOne({ _id: d.rewardId });
    const code = r?.codeEnc ? decryptSecret(r.codeEnc) : null;
    if (d.delivery === 'shared') return { ...none, code, url: r?.url ?? null };
    if (!r?.url) throw notFound('Offer');
    const click = await net.rb_clicks.insertOne({
      rewardId: r._id,
      orderId: d._id,
      userId: d.userId,
      convertedAt: null,
      at: new Date(),
    });
    // The partner gets the number of the click, never who it was.
    return { ...none, code, url: r.url.replaceAll('{click}', click._id) };
  }
  async used(ctx: TenantContext, id: string, body: unknown): Promise<BenefitOrder> {
    const { used } = parse(BenefitUsedSchema, body);
    const { net, d } = await this.order(ctx, id);
    const changed = await net.rb_orders.findOneAndUpdate(
      { _id: d._id, state: used ? 'ready' : 'used' },
      { $set: { state: used ? 'used' : 'ready' } },
      { returnDocument: 'after' },
    );
    return this.orderOut(net, changed ?? d);
  }

  // ─── scratch cards and wheels ───────────────────────────────────────────────

  private closedPlaces(s: BenefitSettings, who: Person): string[] {
    return s.chanceClosed.filter((c) => c.country === who.country).map((c) => c.place);
  }
  private async games(net: ScopedDb, s: BenefitSettings, who: Person): Promise<RbGameDoc[]> {
    if (!s.chance || !who.country || !s.chanceCountries.includes(who.country)) return [];
    const now = new Date();
    return (
      await net.rb_games.find({ on: true, archivedAt: null }, { sort: { _id: 1 } }).toArray()
    ).filter(
      (g) => inBenefitCountry(g.countries, who.country) && benefitState(g, null, now) === 'live',
    );
  }
  /** Results that can come up for this person right now. The chances shown are these. */
  private openParts(
    g: RbGameDoc,
    shelf: Shelf,
    who: Pick<Person, 'country'>,
    counts: Map<string, number>,
  ) {
    const now = new Date();
    return g.parts.filter((p) => {
      if (!p.on || p.weight <= 0 || (p.most !== null && p.won >= p.most)) return false;
      if (!p.rewardId) return true;
      const r = shelf.rewards.find((x) => x._id === p.rewardId);
      return (
        !!r &&
        benefitState(r, shelf.left.get(r._id)!, now) === 'live' &&
        inBenefitCountry(r.countries, who.country) &&
        !(r.perPerson && (counts.get(r._id) ?? 0) >= r.perPerson)
      );
    });
  }
  /** Turns somebody has now, after everything they took and the limits. */
  private async turns(
    net: ScopedDb,
    g: RbGameDoc,
    userId: string,
    u: { usable: number; allowance: number },
    s: BenefitSettings,
  ) {
    const now = new Date();
    const mine = { userId, gameId: g._id, state: { $ne: 'failed' } };
    const since = (at: Date) =>
      net.rb_plays.countDocuments({ ...mine, at: { $gte: at } } as Filter<RbPlayDoc>);
    const [all, day, week, month] = await Promise.all([
      net.rb_plays.countDocuments(mine as Filter<RbPlayDoc>),
      g.perDay ? since(startOf('day', now)) : 0,
      g.perWeek ? since(startOf('week', now)) : 0,
      g.perMonth ? since(startOf('month', now)) : 0,
    ]);
    const earned =
      g.turn === 'milestone'
        ? benefitTurns(u.allowance, g.points, g.again) - all
        : u.usable >= s.minBalance
          ? Math.floor(u.usable / g.points)
          : 0;
    const limit = Math.min(
      g.perDay ? g.perDay - day : Infinity,
      g.perWeek ? g.perWeek - week : Infinity,
      g.perMonth ? g.perMonth - month : Infinity,
    );
    return { earned: Math.max(0, earned), now: Math.max(0, Math.min(earned, limit)), all };
  }
  private async gameOut(
    net: ScopedDb,
    g: RbGameDoc,
    shelf: Shelf,
    x: {
      s: BenefitSettings;
      who: Person;
      u: { usable: number; allowance: number };
      counts: Map<string, number>;
      suspended: boolean;
    },
  ): Promise<BenefitGame> {
    const open = this.openParts(g, shelf, x.who, x.counts);
    const t = await this.turns(net, g, x.who.userId, x.u, x.s);
    const into = x.u.allowance % g.points;
    const once = !g.again && x.u.allowance >= g.points;
    const milestone = g.turn === 'milestone';
    const place = x.s.chanceClosed.some(
      (c) =>
        c.country === x.who.country &&
        [c.place, ...c.cities].some((p) => x.who.places.includes(p.toLowerCase())),
    );
    const no = (why: NonNullable<BenefitGame['blocked']>['why'], text: string) => ({ why, text });
    const blocked = !x.s.redeem
      ? no('off', 'Paused right now')
      : place
        ? no('place', 'Not available where you live')
        : !open.some((p) => p.rewardId)
          ? no('stock', 'All prizes are gone for now')
          : (this.personBlock(x.s, x.who, x.suspended) ??
            (t.now
              ? null
              : t.earned
                ? no('limit', 'Your next turn opens later')
                : milestone
                  ? once
                    ? no('none', 'You had your turn')
                    : no('points', `${said(g.points - into)} more points to your next turn`)
                  : no('points', `One turn costs ${said(g.points)} points`)));
    return {
      gameId: g._id,
      kind: g.kind,
      title: g.title,
      description: g.description,
      terms: g.terms,
      colors: g.colors,
      emoji: g.emoji,
      pictureId: g.pictureId,
      turn: g.turn,
      points: g.points,
      again: g.again,
      limits: { day: g.perDay, week: g.perWeek, month: g.perMonth },
      until: g.to?.toISOString() ?? null,
      parts: benefitChances(open).map(({ part, percent }) => ({
        id: part.id,
        label: part.label,
        emoji: part.emoji,
        color: part.color,
        pictureId: part.pictureId,
        prize: !!part.rewardId,
        percent,
      })),
      turns: blocked && !['limit', 'points', 'none'].includes(blocked.why) ? 0 : t.now,
      progress: milestone && !once ? { done: into, goal: g.points } : null,
      blocked,
    };
  }

  private playOut(p: RbPlayDoc, g?: RbGameDoc): BenefitPlay {
    const sealed = p.state === 'sealed';
    return {
      playId: p._id,
      gameId: p.gameId,
      kind: p.kind,
      title: g?.title ?? (p.kind === 'wheel' ? 'Wheel' : 'Scratch card'),
      colors: g?.colors ?? ['#7C3AED', '#DB2777'],
      emoji: g?.emoji ?? '🎉',
      at: p.at.toISOString(),
      sealed,
      partId: sealed ? null : p.partId,
      label: sealed ? null : p.label,
      won: sealed ? null : p.won,
      orderId: sealed ? null : p.orderId,
    };
  }

  async play(ctx: TenantContext, id: string, body: unknown, from: From): Promise<BenefitPlay> {
    const v = parse(PlayBenefitSchema, body);
    const { net, s, startedAt, who } = await this.open(ctx);
    const o = this.owner(ctx);
    const g = ID.test(id) ? (await this.games(net, s, who)).find((x) => x._id === id) : undefined;
    const again = await net.rb_plays.findOne({ userId: who.userId, clientId: v.clientId });
    if (again && again.state !== 'drawing') return this.playOut(again, g);
    if (!g) throw notFound('Game');
    this.assertAgreed(s, who);
    const closed = this.closedPlaces(s, who);
    if (closed.length && !who.doc?.notClosedPlace) {
      if (!v.notClosedPlace)
        throw new AppError(
          'CONFLICT',
          `Please confirm first that you do not live in ${closed.join(' or ')}`,
          { reason: 'place' },
        );
      await net.rb_members.updateOne({ userId: who.userId }, { $set: { notClosedPlace: true } });
    }
    return this.alone(net, who.userId, async () => {
      const [shelf, u, counts] = await Promise.all([
        this.shelf(net),
        this.points.usable(o, startedAt, s.oldPoints),
        this.countsOf(net, who.userId),
      ]);
      const now = await this.gameOut(net, g, shelf, {
        s,
        who,
        u,
        counts,
        suspended: !!u.p.suspended,
      });
      if (now.blocked)
        throw new AppError('CONFLICT', now.blocked.text, { reason: now.blocked.why });
      let p: RbPlayDoc;
      try {
        p = await net.rb_plays.insertOne({
          gameId: g._id,
          kind: g.kind,
          userId: who.userId,
          clientId: v.clientId,
          state: 'drawing',
          turn: g.turn,
          points: g.turn === 'points' ? g.points : 0,
          partId: null,
          label: null,
          rewardId: null,
          orderId: null,
          won: false,
          draw: null,
          member: who.member,
          country: who.country,
          ipHash: from.ip ? this.hash('ip', from.ip) : null,
          ipCountry: s.reviewOtherCountry ? await countryOfIp(from.ip) : null,
          at: new Date(),
        });
      } catch (e) {
        if (!isDuplicate(e)) throw e;
        p = (await net.rb_plays.findOne({ userId: who.userId, clientId: v.clientId }))!;
      }
      const done = await this.draw(net, p, s, u.allowance);
      if (done.state === 'failed')
        throw new AppError('CONFLICT', 'That didn’t work. Your turn is still there.', {
          reason: 'failed',
        });
      return this.playOut(done, g);
    });
  }
  private async countsOf(net: ScopedDb, userId: string) {
    const rows = await net.rb_orders
      .aggregate<{ _id: string; n: number }>([
        { $match: { userId, state: { $ne: 'failed' } } },
        { $group: { _id: '$rewardId', n: { $sum: 1 } } },
      ])
      .toArray();
    return new Map(rows.map((r) => [r._id, r.n]));
  }

  /**
   * Decides a turn, on the server alone: points if it costs any, then a number, then the prize. A
   * prize that was taken by somebody else in the same moment is drawn again without it. Safe to run
   * again after a break.
   */
  private async draw(
    net: ScopedDb,
    p: RbPlayDoc,
    s: BenefitSettings,
    allowance: number,
  ): Promise<RbPlayDoc> {
    const o: Owner = { tenantId: p.tenantId, userId: p.userId };
    const g = await net.rb_games.findOne({ _id: p.gameId });
    const key = `benefit-play:${p._id}`;
    if (p.points) {
      const paid = await this.points.payBenefit(o, {
        key,
        amount: p.points,
        allowance,
        title: g?.title ?? 'A turn',
        ref: p._id,
      });
      if (!paid) return this.failPlay(net, p, key);
    }
    const counts = await this.countsOf(net, p.userId);
    const gone = new Set<string>();
    for (let i = 0; g && i < 20; i++) {
      // A prize that was already written down for this turn (a break right after it).
      const had = await net.rb_orders.findOne({ userId: p.userId, clientId: `play-${p._id}` });
      if (had && had.state !== 'failed')
        return this.endPlay(net, p, {
          partId: p.partId,
          label: p.label ?? had.title,
          rewardId: had.rewardId,
          orderId: (await this.finish(net, had, { s }))._id,
          won: true,
        });
      if (had) {
        // It couldn't be given: out of the way, and once more.
        await net.rb_orders.updateOne(
          { _id: had._id },
          { $set: { clientId: `play-${p._id}-${i}-${Date.now()}` } },
        );
        gone.add(had.rewardId);
      }
      const shelf = await this.shelf(net);
      const fresh = (await net.rb_games.findOne({ _id: g._id })) ?? g;
      const open = this.openParts(fresh, shelf, p, counts).filter(
        (x) => !x.rewardId || !gone.has(x.rewardId),
      );
      const of = open.reduce((n, x) => n + x.weight, 0);
      if (!of) break;
      const roll = randomInt(of);
      const part = benefitPick(open, roll)!;
      // Never more often than MADP allowed, also with many turns in one moment.
      const counted = await net.rb_games.updateOne(
        {
          _id: g._id,
          parts: {
            $elemMatch: {
              id: part.id,
              ...(part.most === null ? {} : { won: { $lt: part.most } }),
            },
          },
        } as never,
        { $inc: { 'parts.$.won': 1 } } as never,
      );
      if (!counted.modifiedCount) continue;
      const draw = { parts: open.map((x) => ({ id: x.id, weight: x.weight })), roll, of };
      await net.rb_plays.updateOne(
        { _id: p._id, state: 'drawing' },
        { $set: { draw, partId: part.id, label: part.label } },
      );
      p = { ...p, draw, partId: part.id, label: part.label };
      if (!part.rewardId)
        return this.endPlay(net, p, {
          partId: part.id,
          label: part.label,
          rewardId: null,
          orderId: null,
          won: false,
        });
      const r = shelf.rewards.find((x) => x._id === part.rewardId)!;
      const checks: BenefitCheck[] = r.delivery === 'manual' ? ['manual'] : [];
      if (r.delivery !== 'link') {
        if (s.reviewOtherCountry && p.ipCountry && p.country && p.ipCountry !== p.country)
          checks.push('country');
        if (s.reviewSameAddress && p.ipHash) {
          const others = await net.rb_plays.distinct('userId', {
            ipHash: p.ipHash,
            at: { $gte: new Date(Date.now() - DAY) },
            userId: { $ne: p.userId },
          } as Filter<RbPlayDoc>);
          if (others.length >= s.reviewSameAddress) checks.push('address');
        }
      }
      const order = await this.finish(
        net,
        await this.place(net, r, {
          who: { userId: p.userId, member: p.member, country: p.country },
          clientId: `play-${p._id}`,
          source: p.kind,
          points: 0,
          gameId: p.gameId,
          hidden: p.kind === 'scratch',
          checks,
          ip: null,
          ipHash: p.ipHash,
        }),
        { s },
      );
      if (order.state !== 'failed')
        return this.endPlay(net, p, {
          partId: part.id,
          label: part.label,
          rewardId: r._id,
          orderId: order._id,
          won: true,
        });
      await net.rb_games.updateOne(
        { _id: g._id, 'parts.id': part.id } as never,
        { $inc: { 'parts.$.won': -1 } } as never,
      );
    }
    return this.failPlay(net, p, key);
  }
  private async endPlay(
    net: ScopedDb,
    p: RbPlayDoc,
    end: Pick<RbPlayDoc, 'partId' | 'label' | 'rewardId' | 'orderId' | 'won'>,
  ): Promise<RbPlayDoc> {
    const done = await net.rb_plays.findOneAndUpdate(
      { _id: p._id, state: 'drawing' },
      { $set: { ...end, state: p.kind === 'scratch' ? 'sealed' : 'open' } },
      { returnDocument: 'after' },
    );
    return done ?? (await net.rb_plays.findOne({ _id: p._id }))!;
  }
  /** No result could be given: the turn doesn't count, and points come back. */
  private async failPlay(net: ScopedDb, p: RbPlayDoc, key: string): Promise<RbPlayDoc> {
    await net.rb_plays.updateOne(
      { _id: p._id, state: 'drawing' },
      { $set: { state: 'failed', back: 'due' } },
    );
    await this.playBack(net, p, key);
    return (await net.rb_plays.findOne({ _id: p._id }))!;
  }
  private async playBack(net: ScopedDb, p: RbPlayDoc, key = `benefit-play:${p._id}`) {
    if (p.points)
      await this.points.returnBenefit(
        { tenantId: p.tenantId, userId: p.userId },
        key,
        'The turn could not be finished.',
      );
    await net.rb_plays.updateOne({ _id: p._id }, { $set: { back: 'done' } });
  }

  /** The card was scratched: now the result is said. The same card again: the same result. */
  async scratch(ctx: TenantContext, id: string): Promise<BenefitPlay> {
    const { net, who } = await this.mine(ctx);
    if (!ID.test(id)) throw notFound('Card');
    const opened = await net.rb_plays.findOneAndUpdate(
      { _id: id, userId: who, state: 'sealed' },
      { $set: { state: 'open' } },
      { returnDocument: 'after' },
    );
    const p = opened ?? (await net.rb_plays.findOne({ _id: id, userId: who, state: 'open' }));
    if (!p) throw notFound('Card');
    if (p.orderId) await net.rb_orders.updateOne({ _id: p.orderId }, { $unset: { hidden: '' } });
    if (opened?.won && opened.label)
      await this.tell(
        who,
        'benefit_order',
        `benefit:${opened.orderId}`,
        fill((await this.state()).value.texts.won, { reward: opened.label }),
      );
    return this.playOut(p, (await net.rb_games.findOne({ _id: p.gameId })) ?? undefined);
  }
  async plays(ctx: TenantContext): Promise<BenefitPlay[]> {
    const { net, who } = await this.mine(ctx);
    const rows = await net.rb_plays
      .find({ userId: who, state: { $in: ['open', 'sealed'] } } as Filter<RbPlayDoc>, {
        sort: { _id: -1 },
        limit: 50,
      })
      .toArray();
    const games = new Map(
      (
        await net.rb_games.find({ _id: { $in: [...new Set(rows.map((r) => r.gameId))] } }).toArray()
      ).map((g) => [g._id, g]),
    );
    return rows.map((r) => this.playOut(r, games.get(r.gameId)));
  }

  // ─── in the background ──────────────────────────────────────────────────────

  async tick(now = new Date()) {
    await this.finishCutOff(now);
    await this.runOut(now);
    await this.tellNew();
  }
  /** What a restart left half done. */
  private async finishCutOff(now: Date) {
    const net = await this.network.net();
    const s = (await this.state()).value;
    const old = { $lt: new Date(now.getTime() - CUT_OFF_MS) };
    const each = async <T extends { _id: string }>(rows: T[], fn: (d: T) => Promise<unknown>) => {
      for (const d of rows)
        await fn(d).catch((e) => this.log.warn(`finishing ${d._id}: ${String(e)}`));
    };
    // Turns first: their prizes are orders too.
    await each(
      await net.rb_plays.find({ state: 'drawing', at: old }, { limit: 100 }).toArray(),
      async (p) => {
        const { startedAt } = await this.state();
        const u =
          startedAt &&
          (await this.points.usable(
            { tenantId: p.tenantId, userId: p.userId },
            startedAt,
            s.oldPoints,
          ));
        await this.draw(net, p, s, u ? u.allowance : 0);
      },
    );
    await each(
      await net.rb_orders.find({ state: 'pending', at: old }, { limit: 100 }).toArray(),
      (d) => this.finish(net, d, { s }),
    );
    await each(
      await net.rb_orders.find({ state: 'failed', back: 'due', at: old }, { limit: 100 }).toArray(),
      (d) => this.giveBack(net, d),
    );
    await each(
      await net.rb_plays.find({ state: 'failed', back: 'due', at: old }, { limit: 100 }).toArray(),
      (p) => this.playBack(net, p),
    );
  }
  /** Vouchers whose last day passed, and a word before it comes. */
  private async runOut(now: Date) {
    const net = await this.network.net();
    await net.rb_orders.updateMany(
      { state: 'ready', until: { $ne: null, $lt: now } } as Filter<RbOrderDoc>,
      { $set: { state: 'expired' } },
    );
    const s = (await this.state()).value;
    if (!s.remindDays) return;
    for (let i = 0; i < 200; i++) {
      const d = await net.rb_orders.findOneAndUpdate(
        {
          state: 'ready',
          reminded: { $ne: true },
          hidden: { $ne: true },
          until: { $gte: now, $lt: new Date(now.getTime() + s.remindDays * DAY) },
        } as Filter<RbOrderDoc>,
        { $set: { reminded: true } },
        { returnDocument: 'after' },
      );
      if (!d) return;
      const days = Math.max(1, Math.ceil((d.until!.getTime() - now.getTime()) / DAY));
      await this.tellOrder(d, s.texts.expiring, { days });
    }
  }
  /** Members hear about a new reward only when MADP pressed the button for it, lot by lot. */
  async tellNew() {
    const net = await this.network.net();
    const s = (await this.state()).value;
    if (!s.enabled) return;
    const { tenantId } = await this.network.ids();
    for (;;) {
      const lock = () => new Date(Date.now() + 5 * 60_000);
      const r = await net.rb_rewards.findOneAndUpdate(
        {
          'tell.state': 'waiting',
          $or: [{ 'tell.busyUntil': null }, { 'tell.busyUntil': { $lt: new Date() } }],
        } as never,
        { $set: { 'tell.busyUntil': lock() } } as never,
        { returnDocument: 'after' },
      );
      if (!r?.tell) return;
      let after = r.tell.after;
      const text = fill(s.texts.fresh, { reward: r.title });
      const key = `benefitnew:${r._id}`;
      for (;;) {
        const lot = await net.network_profiles
          .find(
            {
              userId: { $gt: after },
              suspendedAt: null,
              accountOff: { $ne: true },
              ...(r.countries.length
                ? {
                    'discovery.country': {
                      $in: r.countries.flatMap((c) => [c, c.toLowerCase()]),
                    },
                  }
                : {}),
              $or: [{ panel: null }, { 'panel.state': 'listed', 'panel.audience': 'adult' }],
            } as never,
            { sort: { userId: 1 }, limit: TELL_LOT, projection: { userId: 1 } },
          )
          .toArray();
        const last = lot.at(-1)?.userId;
        // Written down first: after a break nobody hears twice.
        const still = await net.rb_rewards.updateOne(
          { _id: r._id, on: true, archivedAt: null, 'tell.state': 'waiting' } as never,
          last
            ? ({
                $set: { 'tell.after': last, 'tell.busyUntil': lock() },
                $inc: { 'tell.told': lot.length },
              } as never)
            : ({ $set: { 'tell.state': 'done' } } as never),
        );
        if (!last) break;
        if (!still.matchedCount) {
          await net.rb_rewards.updateOne({ _id: r._id }, {
            $set: { 'tell.state': 'done' },
          } as never);
          break;
        }
        await this.notifications
          .notifyEvent(
            tenantId,
            lot.map((p) => p.userId),
            {
              kind: 'benefit_news',
              key,
              actorId: 'sampconnect',
              actorName: 'Rewards & Benefits',
              preview: text,
              push: {
                title: 'Rewards & Benefits',
                body: text,
                data: { type: 'network', space: 'network', kind: 'benefit_news', messageId: key },
              },
            },
          )
          .catch((e) => this.log.warn(`telling about ${r._id}: ${String(e)}`));
        after = last;
      }
    }
  }

  /**
   * Points came in: a card or a wheel may have opened, or a reward come into reach. Said once for
   * each, and never while the section is closed.
   */
  private async afterEarning(o: Owner, points: number) {
    const { value: s, startedAt } = await this.state();
    const ids = await this.network.ids();
    if (!s.enabled || !s.redeem || !startedAt || o.tenantId !== ids.tenantId) return;
    const net = await this.network.net();
    const m = await this.panel.member(o.userId);
    if (m && (m.audience !== 'adult' || m.state !== 'listed')) return;
    const p = await this.network.profileOf(o.userId);
    if (!p || p.suspendedAt) return;
    const country = p.discovery?.country?.toUpperCase() ?? null;
    const u = await this.points.usable(o, startedAt, s.oldPoints);
    const who = { country } as Person;
    for (const g of await this.games(net, s, who)) {
      if (g.turn !== 'milestone') continue;
      const n = benefitTurns(u.allowance, g.points, g.again);
      if (n > benefitTurns(u.allowance - points, g.points, g.again))
        await this.tell(
          o.userId,
          'benefit_news',
          `benefitturn:${g._id}:${n}`,
          `${g.emoji} ${g.title}: a ${g.kind === 'wheel' ? 'spin' : 'scratch card'} is open for you.`,
        );
    }
    const shelf = await this.shelf(net);
    const reached = shelf.rewards
      .filter(
        (r) =>
          !r.prizeOnly &&
          r.points > u.usable - points &&
          r.points <= u.usable &&
          inBenefitCountry(r.countries, country) &&
          benefitState(r, shelf.left.get(r._id)!, new Date()) === 'live',
      )
      .sort((a, b) => b.points - a.points)[0];
    if (reached)
      await this.tell(
        o.userId,
        'benefit_news',
        `benefitreach:${reached._id}`,
        `You have enough points for ${reached.title}.`,
      );
  }

  /** The account is erased: vouchers, turns and clicks go; codes stay used up. */
  async forget(net: ScopedDb, userId: string): Promise<void> {
    const orders = await net.rb_orders.find({ userId }, { projection: { _id: 1 } }).toArray();
    await net.rb_codes.updateMany({ orderId: { $in: orders.map((d) => d._id) } } as never, {
      $set: { state: 'removed' },
    });
    for (const c of ['rb_orders', 'rb_plays', 'rb_clicks', 'rb_members'] as const)
      await net[c].deleteMany({ userId } as never);
  }
}
