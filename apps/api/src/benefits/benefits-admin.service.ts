import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Binary, type Filter } from 'mongodb';
import {
  AddBenefitCodesSchema,
  AnswerBenefitHelpSchema,
  BENEFIT_ORDER_STATES,
  BENEFIT_PICTURE_BYTES,
  BenefitAdminOrdersQuerySchema,
  BenefitConversionsSchema,
  BenefitEarningSchema,
  BenefitOrderSchema,
  BenefitSettingsSchema,
  BenefitStatsQuerySchema,
  ConfirmBenefitsSchema,
  DEFAULT_BENEFIT_CATEGORIES,
  DecideBenefitOrderSchema,
  SaveBenefitBrandSchema,
  SaveBenefitCampaignSchema,
  SaveBenefitCategorySchema,
  SaveBenefitGameSchema,
  SaveBenefitRewardSchema,
  UpdateBenefitSettingsSchema,
  availablePoints,
  benefitChances,
  benefitState,
  cpMediaType,
  type BenefitAdminGame,
  type BenefitAdminOrders,
  type BenefitAdminReward,
  type BenefitCodeRow,
  type BenefitCodesAdded,
  type BenefitDesk,
  type BenefitEarning,
  type BenefitLiability,
  type BenefitOrderState,
  type BenefitPicture,
  type BenefitStats,
} from '@sampledge/contracts';
import {
  DEFAULT_ENGAGEMENT_CONFIG,
  DEFAULT_GAME_REWARD_CONFIG,
  HUB_GAMES,
  SaveCoinRulesSchema,
  SaveRankSettingsSchema,
  achievementAbout,
  rankSettingsOf,
  withRankSettings,
  type RankSettingsView,
  SimulateCoinsSchema,
  coinRulesOf,
  coinRulesProblem,
  simulateCoins,
  withCoinRules,
  type CoinRules,
  type CoinRulesView,
  type CoinSim,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { RbCodeDoc, RbGameDoc, RbOrderDoc, RbRewardDoc } from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { GameRewardsService } from '../games-hub/game-rewards.service.js';
import { encryptSecret } from '../integration-settings/cipher.js';
import { NetworkService } from '../network/network.service.js';
import { PanelStore } from '../panel-network/panel-store.js';
import { EngagementService } from '../streaks/engagement.service.js';
import {
  BenefitsService,
  NO_LAST_DAY,
  eventsOf,
  helpOf,
  isDuplicate,
  lookOf,
  today,
} from './benefits.service.js';

const DAY = 86_400_000;
const ID = /^[a-f0-9]{24}$/;
const low = (v: string) => v.trim().toLowerCase();
const endOf = (v: string) => (v.length > 6 ? `…${v.slice(-4)}` : '…');
const field = (path: string, message: string) =>
  new AppError('VALIDATION_FAILED', message, { fieldErrors: { [path]: [message] } });
const HELP_OPEN = { 'help.at': { $exists: true }, 'help.answer': null } as Filter<RbOrderDoc>;
type Steps = { reserved: number; issued: number; viewed: number; used: number; confirmed: number };
const NO_STEPS: Steps = { reserved: 0, issued: 0, viewed: 0, used: 0, confirmed: 0 };
const one = (when: object) => ({ $sum: { $cond: [when, 1, 0] } });
const dateOf = (v: string | null) => (v ? new Date(v) : null);

/**
 * MADP's side of Rewards & Benefits: everything that can be set, put up, looked at and decided. The
 * routes take MADP's key only (panel-network.controller.ts); MADP checks which admin may do what,
 * and every change is written into the audit log with that admin's id.
 */
@Injectable()
export class BenefitsAdminService {
  private held: { at: number; value: BenefitLiability } | null = null;

  constructor(
    private readonly benefits: BenefitsService,
    private readonly network: NetworkService,
    private readonly audit: AuditService,
    private readonly engagement: EngagementService,
    private readonly gamePoints: GameRewardsService,
    private readonly store: PanelStore,
  ) {}

  private async record(action: string, id: string, metadata: Record<string, unknown>) {
    const { tenantId } = await this.network.ids();
    await this.audit.record({
      tenantId,
      actorId: null,
      action: `benefits.${action}`,
      target: { type: 'benefit', id },
      metadata,
    });
  }

  // ─── the desk ───────────────────────────────────────────────────────────────

  private async begin(net: ScopedDb) {
    const s = await net.rb_settings.findOneAndUpdate(
      { begun: { $ne: true } } as never,
      { $set: { begun: true, partnerKey: randomBytes(18).toString('hex') } },
      { returnDocument: 'after' },
    );
    if (!s && (await net.rb_settings.findOne({}))) return;
    if (!s)
      await net.rb_settings.insertOne({
        begun: true,
        partnerKey: randomBytes(18).toString('hex'),
      });
    if (await net.rb_categories.findOne({})) return;
    for (const [order, c] of DEFAULT_BENEFIT_CATEGORIES.entries())
      await net.rb_categories.insertOne({ ...c, order, createdAt: new Date() });
  }

  async desk(): Promise<BenefitDesk> {
    const net = await this.network.net();
    await this.begin(net);
    this.benefits.forgetSettings();
    const [
      { value: settings, startedAt },
      categories,
      brands,
      rewards,
      games,
      waiting,
      earning,
      campaigns,
      helpOpen,
      steps,
    ] = await Promise.all([
      this.benefits.state(),
      net.rb_categories.find({}, { sort: { order: 1, _id: 1 } }).toArray(),
      net.rb_brands.find({}, { sort: { nameKey: 1 } }).toArray(),
      net.rb_rewards.find({}, { sort: { order: 1, _id: 1 } }).toArray(),
      net.rb_games.find({}, { sort: { _id: -1 } }).toArray(),
      net.rb_orders.countDocuments({ state: 'waiting' }),
      this.earning(),
      net.rb_campaigns.find({}, { sort: { _id: -1 } }).toArray(),
      net.rb_orders.countDocuments(HELP_OPEN),
      net.rb_orders
        .aggregate<{ _id: string } & Steps>([
          { $match: { state: { $ne: 'failed' } } },
          {
            $group: {
              _id: '$rewardId',
              reserved: one({ $in: ['$state', ['pending', 'waiting']] }),
              issued: one({ $in: ['$state', ['ready', 'used', 'expired']] }),
              viewed: one({ $gt: ['$events.viewedAt', null] }),
              used: one({ $eq: ['$state', 'used'] }),
              confirmed: one({ $gt: ['$events.confirmedAt', null] }),
            },
          },
        ])
        .toArray(),
    ]);
    const stepsOf = new Map(steps.map(({ _id, ...x }) => [_id, x]));
    const left = await this.benefits.stock(net, rewards);
    const [codes, plays] = await Promise.all([
      net.rb_codes
        .aggregate<{ _id: string; given: number; expired: number; removed: number }>([
          {
            $group: {
              _id: '$rewardId',
              given: { $sum: { $cond: [{ $eq: ['$state', 'given'] }, 1, 0] } },
              removed: { $sum: { $cond: [{ $eq: ['$state', 'removed'] }, 1, 0] } },
              expired: {
                $sum: {
                  $cond: [
                    { $and: [{ $eq: ['$state', 'free'] }, { $lt: ['$lastDay', today()] }] },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      net.rb_plays
        .aggregate<{ _id: string; n: number; wins: number; people: string[] }>([
          { $match: { state: { $in: ['open', 'sealed'] } } },
          {
            $group: {
              _id: { g: '$gameId', u: '$userId' },
              n: { $sum: 1 },
              wins: { $sum: { $cond: ['$won', 1, 0] } },
            },
          },
          {
            $group: {
              _id: '$_id.g',
              n: { $sum: '$n' },
              wins: { $sum: '$wins' },
              people: { $sum: 1 },
            },
          },
        ] as never)
        .toArray() as unknown as Promise<
        { _id: string; n: number; wins: number; people: number }[]
      >,
    ]);
    const live = rewards.filter((r) => !r.archivedAt);
    const codeOf = new Map(codes.map((c) => [c._id, c]));
    const brandName = new Map(brands.map((b) => [b._id, b.name]));
    const categoryName = new Map(categories.map((c) => [c._id, c.name]));
    const now = new Date();
    const out = (r: RbRewardDoc): BenefitAdminReward => {
      const c = codeOf.get(r._id);
      const n = left.get(r._id) ?? null;
      return {
        rewardId: r._id,
        categoryId: r.categoryId,
        brandId: r.brandId,
        title: r.title,
        description: r.description,
        how: r.how,
        terms: r.terms,
        pictureId: r.pictureId,
        delivery: r.delivery,
        worth: r.worth,
        points: r.points,
        prizeOnly: r.prizeOnly,
        url: r.url,
        affiliate: r.affiliate,
        stock: r.stock,
        countries: r.countries,
        from: r.from?.toISOString() ?? null,
        to: r.to?.toISOString() ?? null,
        validDays: r.validDays,
        perPerson: r.perPerson,
        minStreak: r.minStreak,
        featured: r.featured,
        on: r.on,
        ...lookOf(r),
        tag: r.tag,
        teaser: r.teaser,
        audience: r.audience,
        campaignId: r.campaignId,
        notify: r.notify,
        useFrom: r.useFrom?.toISOString() ?? null,
        useTo: r.useTo?.toISOString() ?? null,
        told: r.tell?.told ?? null,
        publishedAt: r.publishedAt?.toISOString() ?? null,
        brandName: (r.brandId && brandName.get(r.brandId)) ?? null,
        categoryName: categoryName.get(r.categoryId) ?? '',
        codeEnd: r.codeEnd,
        state: benefitState(r, n, now),
        stockNow: {
          left: n,
          given: r.delivery === 'codes' ? (c?.given ?? 0) : r.given,
          expired: c?.expired ?? 0,
          cancelled: c?.removed ?? 0,
          ...(stepsOf.get(r._id) ?? NO_STEPS),
        },
        archivedAt: r.archivedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      };
    };
    const byReward = new Map(rewards.map((r) => [r._id, r]));
    const playOf = new Map(plays.map((p) => [p._id, p]));
    return {
      settings,
      startedAt: startedAt?.toISOString() ?? null,
      categories: categories.map((c) => ({
        categoryId: c._id,
        name: c.name,
        description: c.description,
        emoji: c.emoji,
        colors: c.colors,
        iconId: c.iconId,
        bannerId: c.bannerId,
        on: c.on,
        rewards: live.filter((r) => r.categoryId === c._id).length,
      })),
      brands: brands.map((b) => ({
        brandId: b._id,
        name: b.name,
        color: b.color,
        logoId: b.logoId,
        website: b.website,
        logoAllowed: b.logoAllowed,
        on: b.on,
        rewards: live.filter((r) => r.brandId === b._id).length,
      })),
      rewards: rewards.map(out),
      games: games.map((g) => this.gameOut(g, byReward, left, playOf.get(g._id))),
      campaigns: campaigns.map(({ _id, title, description, colors, art, pictureId, ...c }) => ({
        campaignId: _id,
        title,
        description,
        colors,
        art,
        pictureId,
        on: c.on,
        from: c.from?.toISOString() ?? null,
        to: c.to?.toISOString() ?? null,
        state: benefitState(c, null, now),
        rewards: live.filter((r) => r.campaignId === _id).length,
        games: games.filter((g) => g.campaignId === _id && !g.archivedAt).length,
      })),
      waiting,
      helpOpen,
      earning,
    };
  }
  private gameOut(
    g: RbGameDoc,
    rewards: Map<string, RbRewardDoc>,
    left: Map<string, number | null>,
    p: { n: number; wins: number; people: number } | undefined,
  ): BenefitAdminGame {
    const now = new Date();
    const stockOf = (id: string | null) => (id ? (left.get(id) ?? null) : null);
    const comes = (x: RbGameDoc['parts'][number]) => {
      const r = x.rewardId ? rewards.get(x.rewardId) : null;
      return (
        x.on &&
        x.weight > 0 &&
        !(x.from && new Date(x.from) > now) &&
        !(x.to && new Date(x.to) <= now) &&
        (x.most === null || x.won < x.most) &&
        (!x.rewardId || (!!r && benefitState(r, stockOf(r._id), now) === 'live'))
      );
    };
    const chance = new Map(
      benefitChances(g.parts.filter(comes)).map((c) => [c.part.id, c.percent]),
    );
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
      every: g.every,
      needs: g.needs,
      bonus: g.bonus,
      teaser: g.teaser,
      audience: g.audience,
      campaignId: g.campaignId,
      perDay: g.perDay,
      perWeek: g.perWeek,
      perMonth: g.perMonth,
      countries: g.countries,
      from: g.from?.toISOString() ?? null,
      to: g.to?.toISOString() ?? null,
      on: g.on,
      parts: g.parts.map((x) => ({
        ...x,
        percent: chance.get(x.id) ?? 0,
        rewardTitle: (x.rewardId && rewards.get(x.rewardId)?.title) || null,
        stock: stockOf(x.rewardId),
      })),
      state: benefitState(g, null, now),
      plays: p?.n ?? 0,
      people: p?.people ?? 0,
      wins: p?.wins ?? 0,
      archivedAt: g.archivedAt?.toISOString() ?? null,
      createdAt: g.createdAt.toISOString(),
    };
  }

  // ─── settings ───────────────────────────────────────────────────────────────

  async saveSettings(body: unknown, by: string): Promise<BenefitDesk> {
    const patch = parse(UpdateBenefitSettingsSchema, body);
    const net = await this.network.net();
    await this.begin(net);
    this.benefits.forgetSettings();
    const { value: before, startedAt } = await this.benefits.state();
    const settings = parse(BenefitSettingsSchema, { ...before, ...patch });
    if (settings.chance) {
      if (settings.chanceNote.length < 3)
        throw field(
          'chanceNote',
          'Write who checked the law for scratch cards and wheels, and when. Without it they stay closed.',
        );
      if (!settings.chanceCountries.length)
        throw field('chanceCountries', 'Choose the countries they are open in');
    }
    await net.rb_settings.updateOne(
      {},
      {
        $set: {
          settings,
          ...(settings.enabled && !startedAt ? { startedAt: new Date() } : {}),
        },
      },
      { upsert: true },
    );
    if (settings.expireAfterDays !== before.expireAfterDays) {
      const cfg = await this.engagement.config();
      await this.engagement.save(
        { ...cfg, points: { ...cfg.points, expireAfterDays: settings.expireAfterDays } },
        by,
        'When SampCoins run out, set in MADP',
      );
    }
    this.benefits.forgetSettings();
    await this.record('settings_updated', 'settings', { by, ...patch });
    return this.desk();
  }
  private async earning(): Promise<BenefitEarning> {
    const [cfg, games] = await Promise.all([this.engagement.config(), this.gamePoints.config()]);
    return {
      activitiesDay: cfg.points.dailyCap,
      gamesDay: games.dailyCap,
      streakDay: cfg.points.streakDay,
      weeklyBonus: cfg.points.weeklyBonus,
      monthlyBonus: cfg.points.monthlyBonus,
    };
  }
  async saveEarning(body: unknown, by: string): Promise<BenefitDesk> {
    const v = parse(BenefitEarningSchema, body);
    const cfg = await this.engagement.config();
    await this.engagement.save(
      {
        ...cfg,
        points: {
          ...cfg.points,
          dailyCap: v.activitiesDay,
          streakDay: v.streakDay,
          weeklyBonus: v.weeklyBonus,
          monthlyBonus: v.monthlyBonus,
        },
      },
      by,
      'SampCoins for activities, set in MADP',
    );
    const games = await this.gamePoints.config();
    if (games.dailyCap !== v.gamesDay)
      await this.gamePoints.save(
        { ...games, dailyCap: v.gamesDay, weeklyCap: Math.max(games.weeklyCap, v.gamesDay) },
        by,
        'Most SampCoins a day, set in MADP',
      );
    await this.record('earning_updated', 'earning', { by, ...v });
    return this.desk();
  }

  // ─── how SampCoins are earned (docs/sampcoin.md → Earning rules) ─────────────

  async rules(): Promise<CoinRulesView> {
    const [cfg, games, versions, doc] = await Promise.all([
      this.engagement.config(),
      this.gamePoints.config(),
      this.gamePoints.history(),
      this.engagement.doc(),
    ]);
    return {
      rules: coinRulesOf(games, cfg.points),
      builtIn: coinRulesOf(DEFAULT_GAME_REWARD_CONFIG, DEFAULT_ENGAGEMENT_CONFIG.points),
      games: HUB_GAMES.map((g) => ({ id: g.id, title: g.title })),
      history: [
        ...versions.map((v) => ({ ...v, at: v.effectiveFrom })),
        ...(doc?.engagement ?? []).map((v) => ({ ...v, at: v.createdAt })),
      ]
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        // One save of MADP writes both sets: shown once.
        .filter(
          (v, i, all) =>
            !all
              .slice(0, i)
              .some((o) => o.note === v.note && Math.abs(o.at.getTime() - v.at.getTime()) < 5000),
        )
        .slice(0, 30)
        .map((v) => ({ id: v.id, at: v.at.toISOString(), by: v.createdBy, note: v.note })),
    };
  }

  private async merged(rules: CoinRules) {
    const [cfg, games] = await Promise.all([this.engagement.config(), this.gamePoints.config()]);
    const next = withCoinRules(games, cfg.points, rules);
    const all = { ...cfg, points: next.points };
    const problem = coinRulesProblem(next.games, all);
    if (problem) throw new AppError('VALIDATION_FAILED', problem);
    return { before: coinRulesOf(games, cfg.points), games: next.games, all };
  }

  async saveRules(body: unknown, by: string): Promise<CoinRulesView> {
    const { rules, note } = parse(SaveCoinRulesSchema, body);
    const x = await this.merged(rules);
    await this.engagement.save(x.all, by, note);
    await this.gamePoints.save(x.games, by, note);
    await this.record('rules_updated', 'rules', { by, note, before: x.before, after: rules });
    return this.rules();
  }

  /** Thirty days of made-up members under rules that are not saved yet. Writes nothing. */
  async simulate(body: unknown): Promise<{ now: CoinSim; next: CoinSim }> {
    const { rules, members } = parse(SimulateCoinsSchema, body);
    const [cfg, games, x] = await Promise.all([
      this.engagement.config(),
      this.gamePoints.config(),
      this.merged(rules),
    ]);
    return {
      now: simulateCoins(games, cfg.points, members, cfg.ranks),
      next: simulateCoins(x.games, x.all.points, members, cfg.ranks),
    };
  }

  // ─── ranks, streak titles, achievements ─────────────────────────────────────

  async ranks(): Promise<RankSettingsView> {
    return {
      settings: rankSettingsOf(await this.engagement.config()),
      builtIn: rankSettingsOf(DEFAULT_ENGAGEMENT_CONFIG),
      achievements: achievementAbout(),
    };
  }

  /** Ranks already reached and achievements already earned stay; only what comes next follows. */
  async saveRanks(body: unknown, by: string): Promise<RankSettingsView> {
    const { settings, note } = parse(SaveRankSettingsSchema, body);
    const cfg = await this.engagement.config();
    const before = rankSettingsOf(cfg);
    await this.engagement.save(withRankSettings(cfg, settings), by, note);
    await this.record('ranks_updated', 'ranks', { by, note, before, after: settings });
    return this.ranks();
  }

  // ─── categories, brands, pictures ───────────────────────────────────────────

  private async one<T>(id: string, find: () => Promise<T | null>, what: string): Promise<T> {
    const d = ID.test(id) ? await find() : null;
    if (!d) throw notFound(what);
    return d;
  }
  private async pictures(net: ScopedDb, ids: (string | null | undefined)[]) {
    const want = [...new Set(ids.filter((x): x is string => !!x))];
    if ((await net.rb_pictures.countDocuments({ _id: { $in: want } })) !== want.length)
      throw new AppError('VALIDATION_FAILED', 'A picture is gone. Add it again.');
  }
  async saveCategory(id: string | null, body: unknown, by: string): Promise<BenefitDesk> {
    const v = parse(SaveBenefitCategorySchema, body);
    const net = await this.network.net();
    await this.begin(net);
    await this.pictures(net, [v.iconId, v.bannerId]);
    if (id) {
      await this.one(id, () => net.rb_categories.findOne({ _id: id! }), 'Category');
      await net.rb_categories.updateOne({ _id: id! }, { $set: v });
    } else {
      const last = await net.rb_categories.findOne({}, { sort: { order: -1 } });
      if ((await net.rb_categories.countDocuments({})) >= 100)
        throw new AppError('VALIDATION_FAILED', '100 categories at most');
      id = (
        await net.rb_categories.insertOne({
          ...v,
          order: (last?.order ?? -1) + 1,
          createdAt: new Date(),
        })
      )._id;
    }
    await this.record('category_saved', id, { by, name: v.name, on: v.on });
    return this.desk();
  }
  async order(what: 'categories' | 'rewards', body: unknown, by: string): Promise<BenefitDesk> {
    const { ids } = parse(BenefitOrderSchema, body);
    const net = await this.network.net();
    const c = what === 'categories' ? net.rb_categories : net.rb_rewards;
    for (const [order, id] of ids.entries())
      await c.updateOne({ _id: id } as never, { $set: { order } } as never);
    await this.record(`${what}_ordered`, what, { by });
    return this.desk();
  }
  /** Gone for good only while nothing hangs on it; else switched off. */
  async dropCategory(id: string, by: string): Promise<BenefitDesk> {
    const net = await this.network.net();
    const c = await this.one(id, () => net.rb_categories.findOne({ _id: id! }), 'Category');
    if (await net.rb_rewards.findOne({ categoryId: id }))
      throw new AppError(
        'VALIDATION_FAILED',
        'There are rewards in this category. Move them first, or switch the category off.',
      );
    await net.rb_categories.deleteMany({ _id: id });
    await this.record('category_deleted', id, { by, name: c.name });
    return this.desk();
  }
  async saveBrand(id: string | null, body: unknown, by: string): Promise<BenefitDesk> {
    const v = parse(SaveBenefitBrandSchema, body);
    const net = await this.network.net();
    await this.pictures(net, [v.logoId]);
    try {
      if (id) {
        await this.one(id, () => net.rb_brands.findOne({ _id: id! }), 'Brand');
        await net.rb_brands.updateOne({ _id: id }, { $set: { ...v, nameKey: low(v.name) } });
      } else
        id = (await net.rb_brands.insertOne({ ...v, nameKey: low(v.name), createdAt: new Date() }))
          ._id;
    } catch (e) {
      if (isDuplicate(e)) throw field('name', 'There is a brand with this name already');
      throw e;
    }
    await this.record('brand_saved', id, { by, name: v.name, on: v.on });
    return this.desk();
  }
  async dropBrand(id: string, by: string): Promise<BenefitDesk> {
    const net = await this.network.net();
    const b = await this.one(id, () => net.rb_brands.findOne({ _id: id! }), 'Brand');
    if (await net.rb_rewards.findOne({ brandId: id }))
      throw new AppError(
        'VALIDATION_FAILED',
        'There are rewards of this brand. Switch the brand off instead.',
      );
    await net.rb_brands.deleteMany({ _id: id });
    await this.record('brand_deleted', id, { by, name: b.name });
    return this.desk();
  }
  async addPicture(bytes: Buffer): Promise<BenefitPicture> {
    const type = cpMediaType(bytes);
    if (!type || !['image/png', 'image/jpeg', 'image/webp'].includes(type))
      throw new AppError('VALIDATION_FAILED', 'Use a PNG, JPEG or WebP picture');
    if (bytes.length > BENEFIT_PICTURE_BYTES)
      throw new AppError('VALIDATION_FAILED', 'A picture can be up to 900 KB');
    const net = await this.network.net();
    const d = await net.rb_pictures.insertOne({
      mimeType: type,
      bytes: new Binary(bytes),
      createdAt: new Date(),
    });
    return { pictureId: d._id };
  }
  async picture(id: string): Promise<{ type: string; bytes: Buffer }> {
    const net = await this.network.net();
    const d = await this.one(id, () => net.rb_pictures.findOne({ _id: id! }), 'Picture');
    return { type: d.mimeType, bytes: Buffer.from(d.bytes.buffer) };
  }

  // ─── campaigns ──────────────────────────────────────────────────────────────

  private async campaignThere(net: ScopedDb, id: string | null) {
    if (id && !(await net.rb_campaigns.findOne({ _id: id })))
      throw field('campaignId', 'This campaign is gone. Choose again.');
  }
  async saveCampaign(id: string | null, body: unknown, by: string): Promise<BenefitDesk> {
    const { from, to, ...v } = parse(SaveBenefitCampaignSchema, body);
    const net = await this.network.net();
    await this.pictures(net, [v.pictureId]);
    const doc = { ...v, from: dateOf(from), to: dateOf(to) };
    if (id) {
      await this.one(id, () => net.rb_campaigns.findOne({ _id: id! }), 'Campaign');
      await net.rb_campaigns.updateOne({ _id: id }, { $set: doc });
    } else id = (await net.rb_campaigns.insertOne({ ...doc, createdAt: new Date() }))._id;
    await this.record('campaign_saved', id, { by, title: v.title, on: v.on });
    return this.desk();
  }
  async dropCampaign(id: string, by: string): Promise<BenefitDesk> {
    const net = await this.network.net();
    const c = await this.one(id, () => net.rb_campaigns.findOne({ _id: id! }), 'Campaign');
    if (
      (await net.rb_rewards.findOne({ campaignId: id })) ||
      (await net.rb_games.findOne({ campaignId: id }))
    )
      throw new AppError(
        'VALIDATION_FAILED',
        'There are rewards or games in this campaign. Switch the campaign off instead.',
      );
    await net.rb_campaigns.deleteMany({ _id: id });
    await this.record('campaign_deleted', id, { by, title: c.title });
    return this.desk();
  }

  // ─── rewards and codes ──────────────────────────────────────────────────────

  async saveReward(id: string | null, body: unknown, by: string): Promise<BenefitDesk> {
    const { code, from, to, useFrom, useTo, ...v } = parse(SaveBenefitRewardSchema, body);
    const net = await this.network.net();
    await this.campaignThere(net, v.campaignId);
    await this.pictures(net, [v.pictureId]);
    if (!(await net.rb_categories.findOne({ _id: v.categoryId })))
      throw field('categoryId', 'Choose a category');
    if (v.brandId && !(await net.rb_brands.findOne({ _id: v.brandId })))
      throw field('brandId', 'Choose a brand');
    const before = id
      ? await this.one(id, () => net.rb_rewards.findOne({ _id: id! }), 'Reward')
      : null;
    if (before && before.delivery !== v.delivery) {
      const used =
        before.given ||
        (await net.rb_codes.findOne({ rewardId: before._id })) ||
        (await net.rb_orders.findOne({ rewardId: before._id }));
      if (used)
        throw field('delivery', 'People have it already. Make a new reward for another way.');
    }
    if (v.delivery === 'shared' && !code && !before?.codeEnc) throw field('code', 'Add the code');
    const doc = {
      ...v,
      // The number of codes is the stock.
      stock: v.delivery === 'codes' ? null : v.stock,
      from: dateOf(from),
      to: dateOf(to),
      useFrom: dateOf(useFrom),
      useTo: dateOf(useTo),
      publishedAt: before?.publishedAt ?? (v.on ? new Date() : null),
      ...(code ? { codeEnc: encryptSecret(code), codeEnd: endOf(code) } : {}),
    };
    if (before) await net.rb_rewards.updateOne({ _id: before._id }, { $set: doc });
    else {
      const last = await net.rb_rewards.findOne({}, { sort: { order: -1 } });
      id = (
        await net.rb_rewards.insertOne({
          codeEnc: null,
          codeEnd: null,
          ...doc,
          given: 0,
          holds: [],
          order: (last?.order ?? -1) + 1,
          archivedAt: null,
          createdAt: new Date(),
        })
      )._id;
    }
    await this.record('reward_saved', id!, {
      by,
      title: v.title,
      points: v.points,
      stock: v.stock,
      on: v.on,
      audience: { ...v.audience, people: v.audience.people.length },
      notify: v.notify.on,
      before: before ? { points: before.points, stock: before.stock, on: before.on } : null,
    });
    return this.desk();
  }
  /** Out of the shop and the lists, kept for the people who have it. Wheels stop giving it. */
  async archive(
    what: 'rewards' | 'games',
    id: string,
    on: boolean,
    by: string,
  ): Promise<BenefitDesk> {
    const net = await this.network.net();
    const c = what === 'rewards' ? net.rb_rewards : net.rb_games;
    const d = await this.one(
      id,
      async () => (await c.findOne({ _id: id } as never)) as { title: string } | null,
      'It',
    );
    await c.updateOne(
      { _id: id } as never,
      { $set: { archivedAt: on ? new Date() : null, on: false } } as never,
    );
    await this.record(on ? 'archived' : 'restored', id, { by, title: d.title, what });
    return this.desk();
  }
  async tellMembers(id: string, by: string): Promise<BenefitDesk> {
    const net = await this.network.net();
    const r = await this.one(id, () => net.rb_rewards.findOne({ _id: id! }), 'Reward');
    const left = (await this.benefits.stock(net, [r])).get(id)!;
    if (benefitState(r, left, new Date()) !== 'live' || r.prizeOnly)
      throw new AppError('CONFLICT', 'Only a reward that is open in the shop can be told about');
    if (r.tell) throw new AppError('CONFLICT', 'Members were told about this reward already');
    await net.rb_rewards.updateOne(
      { _id: id },
      { $set: { tell: { state: 'waiting', after: '', busyUntil: null, told: 0 } } },
    );
    await this.record('members_told', id, { by, title: r.title });
    return this.desk();
  }

  async addCodes(id: string, body: unknown, by: string): Promise<BenefitCodesAdded> {
    const v = parse(AddBenefitCodesSchema, body);
    const net = await this.network.net();
    const r = await this.one(id, () => net.rb_rewards.findOne({ _id: id! }), 'Reward');
    if (r.delivery !== 'codes')
      throw new AppError('VALIDATION_FAILED', 'This reward has no codes of its own');
    const day = today();
    const seen = new Map<string, (typeof v.codes)[number]>();
    let twice = 0;
    let old = 0;
    for (const c of v.codes) {
      const h = this.benefits.hash('code', c.code);
      if (c.expiresOn && c.expiresOn < day) old++;
      else if (seen.has(h)) twice++;
      else seen.set(h, c);
    }
    const there = new Set(
      (
        await net.rb_codes
          .find({ hash: { $in: [...seen.keys()] } }, { projection: { hash: 1 } })
          .toArray()
      ).map((c) => c.hash),
    );
    let added = 0;
    for (const [hash, c] of seen) {
      if (there.has(hash)) {
        twice++;
        continue;
      }
      if (!v.dry)
        try {
          await net.rb_codes.insertOne({
            rewardId: id,
            codeEnc: encryptSecret(c.code),
            pinEnc: c.pin ? encryptSecret(c.pin) : null,
            hash,
            end: endOf(c.code),
            lastDay: c.expiresOn ?? NO_LAST_DAY,
            state: 'free',
            batch: v.batch,
            createdAt: new Date(),
          });
        } catch (e) {
          if (!isDuplicate(e)) throw e;
          twice++;
          continue;
        }
      added++;
    }
    if (!v.dry && added)
      await this.record('codes_added', id, { by, title: r.title, added, batch: v.batch });
    return { added, twice, old };
  }
  async codes(id: string, page: number): Promise<{ items: BenefitCodeRow[]; total: number }> {
    const net = await this.network.net();
    const day = today();
    const [rows, total] = await Promise.all([
      net.rb_codes
        .find({ rewardId: id }, { sort: { _id: -1 }, skip: (page - 1) * 50, limit: 50 })
        .toArray(),
      net.rb_codes.countDocuments({ rewardId: id }),
    ]);
    const orders = new Map(
      (
        await net.rb_orders
          .find(
            { _id: { $in: rows.flatMap((c) => (c.orderId ? [c.orderId] : [])) } },
            { projection: { ref: 1, state: 1, events: 1 } },
          )
          .toArray()
      ).map((o) => [o._id, o]),
    );
    const stateOf = (c: RbCodeDoc): BenefitCodeRow['state'] => {
      if (c.state === 'removed') return 'cancelled';
      if (c.state === 'free') return c.lastDay < day ? 'expired' : 'available';
      const o = c.orderId ? orders.get(c.orderId) : undefined;
      if (o && ['pending', 'waiting'].includes(o.state)) return 'reserved';
      if (o?.events?.confirmedAt) return 'redeemed';
      return o?.state === 'expired' ? 'expired' : 'issued';
    };
    return {
      total,
      items: rows.map((c) => ({
        codeId: c._id,
        end: c.end,
        hasPin: !!c.pinEnc,
        expiresOn: c.lastDay === NO_LAST_DAY ? null : c.lastDay,
        state: stateOf(c),
        ref: (c.orderId && orders.get(c.orderId)?.ref) || null,
        batch: c.batch,
        addedAt: c.createdAt.toISOString(),
      })),
    };
  }
  /** One code, or a whole batch, out of the list. Codes somebody has stay theirs. */
  async dropCodes(
    id: string,
    q: { codeId?: string; batch?: string },
    by: string,
  ): Promise<{ removed: number }> {
    if (!q.codeId && !q.batch) throw new AppError('VALIDATION_FAILED', 'Choose what to remove');
    const net = await this.network.net();
    const r = await net.rb_codes.updateMany(
      {
        rewardId: id,
        state: 'free',
        ...(q.codeId ? { _id: q.codeId } : { batch: q.batch }),
      } as never,
      { $set: { state: 'removed' } },
    );
    await this.record('codes_removed', id, { by, removed: r.modifiedCount, batch: q.batch });
    return { removed: r.modifiedCount };
  }

  // ─── scratch cards and wheels ───────────────────────────────────────────────

  async saveGame(id: string | null, body: unknown, by: string): Promise<BenefitDesk> {
    const { parts, from, to, ...v } = parse(SaveBenefitGameSchema, body);
    const net = await this.network.net();
    await this.campaignThere(net, v.campaignId);
    await this.pictures(net, [v.pictureId, ...parts.map((p) => p.pictureId)]);
    const want = [...new Set(parts.map((p) => p.rewardId).filter((x): x is string => !!x))];
    if (
      (await net.rb_rewards.countDocuments({ _id: { $in: want }, archivedAt: null })) !==
      want.length
    )
      throw field('parts', 'One of the rewards is gone. Choose again.');
    const before = id ? await this.one(id, () => net.rb_games.findOne({ _id: id! }), 'Game') : null;
    if (before && before.kind !== v.kind)
      throw field('kind', 'A wheel stays a wheel. Make a new one for the other kind.');
    const base = { ...v, from: dateOf(from), to: dateOf(to) };
    if (before) {
      // Wins that come in while MADP saves are kept: the counts are read again until they fit.
      for (let i = 0; ; i++) {
        const now = (await net.rb_games.findOne({ _id: before._id }))!;
        const won = new Map(now.parts.map((p) => [p.id, p.won]));
        const r = await net.rb_games.updateOne({ _id: now._id, parts: now.parts } as never, {
          $set: { ...base, parts: parts.map((p) => ({ ...p, won: won.get(p.id) ?? 0 })) },
        });
        if (r.matchedCount) break;
        if (i > 20) throw new AppError('CONFLICT', 'Very busy right now. Save it again.');
      }
    } else
      id = (
        await net.rb_games.insertOne({
          ...base,
          parts: parts.map((p) => ({ ...p, won: 0 })),
          archivedAt: null,
          createdAt: new Date(),
        })
      )._id;
    await this.record('game_saved', id!, {
      by,
      title: v.title,
      kind: v.kind,
      on: v.on,
      points: v.points,
      turn: v.turn,
      parts: parts.map((p) => ({
        label: p.label,
        weight: p.weight,
        most: p.most,
        points: p.points,
        on: p.on,
      })),
    });
    return this.desk();
  }

  // ─── orders ─────────────────────────────────────────────────────────────────

  private range(q: { from?: string; to?: string }) {
    return q.from || q.to
      ? {
          at: {
            ...(q.from ? { $gte: new Date(`${q.from}T00:00:00Z`) } : {}),
            ...(q.to ? { $lt: new Date(Date.parse(`${q.to}T00:00:00Z`) + DAY) } : {}),
          },
        }
      : {};
  }
  async orders(query: unknown): Promise<BenefitAdminOrders> {
    const q = parse(BenefitAdminOrdersQuerySchema, query);
    const net = await this.network.net();
    const word = q.q?.toUpperCase();
    const f = {
      ...this.range(q),
      ...(q.state ? { state: q.state } : {}),
      ...(q.source ? { source: q.source } : {}),
      ...(q.offer ? { 'look.offer': q.offer } : {}),
      ...(q.help ? HELP_OPEN : {}),
      ...(q.rewardId ? { rewardId: q.rewardId } : {}),
      ...(q.brandId ? { brandId: q.brandId } : {}),
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.gameId ? { gameId: q.gameId } : {}),
      ...(q.country ? { country: q.country } : {}),
      ...(q.who ? { member: q.who === 'members' } : {}),
      ...(word ? { $or: [{ ref: word }, { userId: q.q }] } : {}),
    } as Filter<RbOrderDoc>;
    const [rows, total] = await Promise.all([
      net.rb_orders
        .find(f, { sort: { at: -1, _id: -1 }, skip: (q.page - 1) * q.limit, limit: q.limit })
        .toArray(),
      net.rb_orders.countDocuments(f),
    ]);
    const [people, brands] = await Promise.all([
      net.network_profiles
        .find(
          { userId: { $in: [...new Set(rows.map((r) => r.userId))] } },
          { projection: { userId: 1, displayName: 1 } },
        )
        .toArray(),
      net.rb_brands.find({}).toArray(),
    ]);
    const name = new Map(people.map((p) => [p.userId, p.displayName]));
    const members = await this.store.people
      .find({ userId: { $in: rows.filter((r) => r.member).map((r) => r.userId) } })
      .project<{ _id: string; userId: string }>({ userId: 1 })
      .toArray();
    const personOf = new Map(members.map((m) => [m._id, m.userId]));
    const accounts = new Map<string, BenefitAdminOrders['items'][number]['accounts']>();
    for (const a of await this.store.accounts
      .find({ personId: { $in: [...personOf.keys()] } })
      .toArray()) {
      const u = personOf.get(a.personId)!;
      accounts.set(u, [
        ...(accounts.get(u) ?? []),
        { panel: a.panel, externalUserId: a.externalUserId },
      ]);
    }
    const brand = new Map(brands.map((b) => [b._id, b.name]));
    return {
      total,
      pages: Math.max(1, Math.ceil(total / q.limit)),
      items: rows.map((d) => ({
        orderId: d._id,
        ref: d.ref,
        userId: d.userId,
        accounts: accounts.get(d.userId) ?? [],
        name: name.get(d.userId) ?? 'Deleted account',
        member: d.member,
        country: d.country,
        title: d.title,
        brandName: (d.brandId && brand.get(d.brandId)) || null,
        worth: d.worth,
        delivery: d.delivery,
        source: d.source,
        points: d.points,
        state: d.state,
        checks: d.checks,
        note: d.note,
        events: eventsOf(d),
        help: helpOf(d),
        at: d.at.toISOString(),
        until: d.until?.toISOString() ?? null,
      })),
    };
  }
  async decide(id: string, body: unknown, by: string): Promise<{ state: BenefitOrderState }> {
    const v = parse(DecideBenefitOrderSchema, body);
    const net = await this.network.net();
    const d = await this.one(id, () => net.rb_orders.findOne({ _id: id! }), 'Order');
    if (d.state !== 'waiting') throw new AppError('CONFLICT', 'Somebody decided this already');
    if (v.decision === 'refuse') {
      const s = (await this.benefits.state()).value;
      const r = await this.benefits.fail(net, d, v.note, s);
      if (r.state !== 'failed' || r.note !== v.note)
        throw new AppError('CONFLICT', 'Somebody decided this already');
    } else {
      if (d.delivery === 'manual' && !v.code && !v.note)
        throw field('code', 'Write the code, or how the person gets it');
      await this.benefits.deliver(net, d, {
        note: v.note,
        codeEnc: d.delivery === 'manual' && v.code ? encryptSecret(v.code) : null,
      });
    }
    await this.record(`order_${v.decision}`, id, { by, ref: d.ref, note: v.note });
    return { state: v.decision === 'refuse' ? 'failed' : 'ready' };
  }

  async answer(id: string, body: unknown, by: string): Promise<{ ok: true }> {
    const { answer } = parse(AnswerBenefitHelpSchema, body);
    const net = await this.network.net();
    const d = await this.one(id, () => net.rb_orders.findOne({ _id: id! }), 'Order');
    if (!d.help) throw notFound('Question');
    await this.benefits.answer(net, d, answer, by);
    await this.record('help_answered', id, { by, ref: d.ref });
    return { ok: true };
  }
  /** Used at the shop: only when the shop or the partner said so. Counts once. */
  private async confirmRefs(net: ScopedDb, refs: string[]): Promise<number> {
    const r = await net.rb_orders.updateMany(
      {
        ref: { $in: refs },
        state: { $in: ['ready', 'used', 'expired'] },
        'events.confirmedAt': { $exists: false },
      } as never,
      { $set: { state: 'used', 'events.confirmedAt': new Date() } } as never,
    );
    return r.modifiedCount;
  }
  async confirm(body: unknown, by: string): Promise<{ counted: number }> {
    const { refs } = parse(ConfirmBenefitsSchema, body);
    const counted = await this.confirmRefs(await this.network.net(), [...new Set(refs)]);
    await this.record('confirmed', 'orders', { by, sent: refs.length, counted });
    return { counted };
  }

  // ─── partners ───────────────────────────────────────────────────────────────

  private async convert(net: ScopedDb, ids: string[]) {
    const r = await net.rb_clicks.updateMany(
      { _id: { $in: ids }, convertedAt: null },
      { $set: { convertedAt: new Date() } },
    );
    return r.modifiedCount;
  }
  async conversions(body: unknown, by: string): Promise<{ counted: number }> {
    const { clicks } = parse(BenefitConversionsSchema, body);
    const counted = await this.convert(await this.network.net(), clicks);
    await this.record('conversions_added', 'offers', { by, sent: clicks.length, counted });
    return { counted };
  }
  /**
   * Called by a partner's server: with the number of the click, or with the reference of a voucher
   * that was used at the till. Says nothing about anybody.
   */
  async partnerSaid(key: string, click: unknown, ref: unknown): Promise<void> {
    const net = await this.network.net();
    const s = await net.rb_settings.findOne({});
    if (!s?.partnerKey || s.partnerKey !== key) throw notFound();
    const used = ConfirmBenefitsSchema.safeParse({ refs: [ref] });
    if (used.success) await this.confirmRefs(net, used.data.refs);
    else if (typeof click === 'string' && ID.test(click)) await this.convert(net, [click]);
    else throw notFound();
  }
  async partnerPath(): Promise<{ path: string }> {
    const net = await this.network.net();
    await this.begin(net);
    const key = (await net.rb_settings.findOne({}))!.partnerKey!;
    return { path: `/api/v1/benefits/partner/${key}?click={click}` };
  }

  // ─── numbers ────────────────────────────────────────────────────────────────

  async stats(query: unknown): Promise<BenefitStats> {
    const q = parse(BenefitStatsQuerySchema, query);
    const net = await this.network.net();
    const to = q.to ?? today();
    const from = q.from ?? today(new Date(Date.parse(to) - 29 * DAY));
    if (Date.parse(to) < Date.parse(from) || Date.parse(to) - Date.parse(from) > 400 * DAY)
      throw new AppError('VALIDATION_FAILED', 'Choose up to 400 days');
    const at = this.range({ from, to });
    const who = {
      ...(q.country ? { country: q.country } : {}),
      ...(q.who ? { member: q.who === 'members' } : {}),
    };
    const of = {
      ...at,
      ...who,
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.brandId ? { brandId: q.brandId } : {}),
      ...(q.gameId ? { gameId: q.gameId } : {}),
      ...(q.offer ? { 'look.offer': q.offer } : {}),
      ...(q.state ? { state: q.state } : {}),
      ...(q.campaignId
        ? {
            rewardId: {
              $in: (await net.rb_rewards.find({ campaignId: q.campaignId }).toArray()).map(
                (r) => r._id,
              ),
            },
          }
        : {}),
    } as Filter<RbOrderDoc>;
    const played = {
      ...at,
      ...who,
      ...(q.gameId ? { gameId: q.gameId } : {}),
      state: { $in: ['open', 'sealed'] },
    };
    const day = { $dateToString: { date: '$at', format: '%Y-%m-%d' } };
    const [
      states,
      days,
      playDays,
      top,
      games,
      clicks,
      countries,
      ledger,
      people,
      rewards,
      all,
      brands,
      steps,
    ] = await Promise.all([
      net.rb_orders
        .aggregate<{ _id: BenefitOrderState; n: number }>([
          { $match: of },
          { $group: { _id: '$state', n: { $sum: 1 } } },
        ])
        .toArray(),
      net.rb_orders
        .aggregate<{ _id: string; n: number; points: number }>([
          { $match: { $and: [of, { state: { $ne: 'failed' } }] } },
          { $group: { _id: day, n: { $sum: 1 }, points: { $sum: '$points' } } },
        ])
        .toArray(),
      net.rb_plays
        .aggregate<{ _id: string; n: number }>([
          { $match: played },
          { $group: { _id: day, n: { $sum: 1 } } },
        ])
        .toArray(),
      net.rb_orders
        .aggregate<{ _id: string; n: number; points: number }>([
          { $match: { $and: [of, { state: { $ne: 'failed' } }] } },
          { $group: { _id: '$rewardId', n: { $sum: 1 }, points: { $sum: '$points' } } },
          { $sort: { n: -1, _id: 1 } },
          { $limit: 20 },
        ])
        .toArray(),
      net.rb_plays
        .aggregate<{ _id: string; n: number; wins: number; people: number }>([
          { $match: played },
          {
            $group: {
              _id: { g: '$gameId', u: '$userId' },
              n: { $sum: 1 },
              wins: { $sum: { $cond: ['$won', 1, 0] } },
            },
          },
          {
            $group: {
              _id: '$_id.g',
              n: { $sum: '$n' },
              wins: { $sum: '$wins' },
              people: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      net.rb_clicks
        .aggregate<{ _id: string; n: number; people: number; done: number }>([
          { $match: at },
          {
            $group: {
              _id: { r: '$rewardId', u: '$userId' },
              n: { $sum: 1 },
              done: { $sum: { $cond: [{ $ne: ['$convertedAt', null] }, 1, 0] } },
            },
          },
          {
            $group: {
              _id: '$_id.r',
              n: { $sum: '$n' },
              done: { $sum: '$done' },
              people: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      net.rb_orders
        .aggregate<{ _id: string | null; n: number }>([
          { $match: { $and: [of, { state: { $ne: 'failed' } }] } },
          { $group: { _id: '$country', n: { $sum: 1 } } },
          { $sort: { n: -1 } },
          { $limit: 50 },
        ])
        .toArray(),
      net.reward_ledger
        .aggregate<{ _id: { type: string; here: boolean }; n: number }>([
          {
            $match: {
              ...at,
              status: 'completed',
              type: { $in: ['earned', 'match_win', 'redeemed', 'refunded', 'prize'] },
            },
          },
          {
            $group: {
              _id: {
                type: '$type',
                here: { $eq: [{ $substrCP: [{ $ifNull: ['$item', ''] }, 0, 8] }, 'benefit:'] },
              },
              n: { $sum: '$amount' },
            },
          },
        ])
        .toArray(),
      Promise.all([
        net.rb_orders.distinct('userId', of),
        net.rb_plays.distinct('userId', played as never),
      ]),
      net.rb_rewards.find({}).toArray(),
      net.rb_games.find({}).toArray(),
      net.rb_brands.find({}).toArray(),
      net.rb_orders
        .aggregate<BenefitStats['steps']>([
          { $match: { $and: [of, { state: { $in: ['ready', 'used', 'expired'] } }] } },
          {
            $group: {
              _id: null,
              issued: { $sum: 1 },
              viewed: one({ $gt: ['$events.viewedAt', null] }),
              copied: one({ $gt: ['$events.copiedAt', null] }),
              used: one({ $eq: ['$state', 'used'] }),
              confirmed: one({ $gt: ['$events.confirmedAt', null] }),
            },
          },
          { $project: { _id: 0 } },
        ])
        .toArray(),
    ]);
    const title = new Map(rewards.map((r) => [r._id, r]));
    const brandName = new Map(brands.map((b) => [b._id, b.name]));
    const game = new Map(all.map((g) => [g._id, g]));
    const n = new Map(states.map((x) => [x._id, x.n]));
    const byDay = new Map(days.map((d) => [d._id, d]));
    const playsOn = new Map(playDays.map((d) => [d._id, d.n]));
    const sum = (types: string[], here?: boolean) =>
      ledger
        .filter((l) => types.includes(l._id.type) && (here === undefined || l._id.here === here))
        .reduce((a, l) => a + l.n, 0);
    const span = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
    return {
      from,
      to,
      points: {
        earned: sum(['earned', 'match_win']),
        used: sum(['redeemed'], true),
        back: sum(['refunded'], true),
      },
      people: new Set(
        (q.gameId || q.state || q.brandId || q.categoryId || q.offer || q.campaignId
          ? [people[0]]
          : people
        ).flat(),
      ).size,
      orders: Object.fromEntries(BENEFIT_ORDER_STATES.map((s) => [s, n.get(s) ?? 0])) as Record<
        BenefitOrderState,
        number
      >,
      steps: steps[0] ?? { issued: 0, viewed: 0, copied: 0, used: 0, confirmed: 0 },
      won: sum(['prize']),
      days: Array.from({ length: span }, (_, i) => {
        const d = today(new Date(Date.parse(from) + i * DAY));
        return {
          day: d,
          orders: byDay.get(d)?.n ?? 0,
          points: byDay.get(d)?.points ?? 0,
          plays: playsOn.get(d) ?? 0,
        };
      }),
      top: top.map((t) => {
        const r = title.get(t._id);
        return {
          rewardId: t._id,
          title: r?.title ?? '',
          brandName: (r?.brandId && brandName.get(r.brandId)) || null,
          orders: t.n,
          points: t.points,
        };
      }),
      games: games.map((g) => ({
        gameId: g._id,
        title: game.get(g._id)?.title ?? '',
        kind: game.get(g._id)?.kind ?? 'wheel',
        plays: g.n,
        people: g.people,
        wins: g.wins,
      })),
      offers: clicks.map((c) => ({
        rewardId: c._id,
        title: title.get(c._id)?.title ?? '',
        clicks: c.n,
        people: c.people,
        conversions: c.done,
      })),
      countries: countries.map((c) => ({ country: c._id, orders: c.n })),
    };
  }

  /** Points people hold against the rewards there are. Counted at most once a minute. */
  async liability(fresh = false): Promise<BenefitLiability> {
    if (!fresh && this.held && Date.now() - this.held.at < 60_000) return this.held.value;
    const net = await this.network.net();
    const { value: s, startedAt } = await this.benefits.state();
    const rewards = (await net.rb_rewards.find({ archivedAt: null, on: true }).toArray()).filter(
      (r) => !r.to || r.to > new Date(),
    );
    const left = await this.benefits.stock(net, rewards);
    // Earned since the start, per person; the same sum as RewardsService.usable().
    const freshOf = new Map(
      startedAt
        ? (
            await net.reward_ledger
              .aggregate<{ _id: string; n: number }>(
                [
                  {
                    $match: {
                      status: 'completed',
                      type: { $in: ['earned', 'match_win', 'prize'] },
                      at: { $gte: startedAt },
                    },
                  },
                  { $group: { _id: '$userId', n: { $sum: '$amount' } } },
                ],
                { allowDiskUse: true },
              )
              .toArray()
          ).map((r) => [r._id, r.n])
        : [],
    );
    let people = 0;
    let held = 0;
    let usable = 0;
    for await (const p of net.reward_profiles.find(
      {},
      {
        projection: {
          userId: 1,
          xp: 1,
          spent: 1,
          comp: 1,
          prizes: 1,
          lapsed: 1,
          benefitUsed: 1,
          benefitOld: 1,
        },
      },
    )) {
      const has = availablePoints(p);
      if (!has) continue;
      people++;
      held += has;
      const f = freshOf.get(p.userId) ?? 0;
      const old = Math.min(p.benefitOld ?? Math.max(0, has - f), s.oldPoints);
      usable += Math.max(0, Math.min(has, f + old - (p.benefitUsed ?? 0)));
    }
    const priced = rewards.filter((r) => r.points > 0 && !r.prizeOnly);
    const stockPoints = priced.reduce((n, r) => n + r.points * (left.get(r._id) ?? 0), 0);
    const currencies = [...new Set(rewards.flatMap((r) => (r.worth ? [r.worth.currency] : [])))];
    const waiting = await net.rb_orders
      .aggregate<{ n: number; points: number }>([
        { $match: { state: { $in: ['waiting', 'pending'] } } },
        { $group: { _id: null, n: { $sum: 1 }, points: { $sum: '$points' } } },
      ])
      .toArray();
    const value: BenefitLiability = {
      people,
      held,
      usable,
      stockPoints,
      covered: usable ? Math.round((stockPoints / usable) * 100) : 100,
      money: currencies.map((currency) => {
        const mine = rewards.filter((r) => r.worth?.currency === currency);
        const rates = mine.filter((r) => r.points > 0 && !r.prizeOnly);
        // The dearest way everybody could use everything: the most careful number.
        const most = Math.max(0, ...rates.map((r) => r.worth!.amount / r.points));
        return {
          currency,
          stock: mine.reduce((n, r) => n + r.worth!.amount * (left.get(r._id) ?? 0), 0),
          ifAllUsed: rates.length ? Math.round(usable * most) : null,
        };
      }),
      waiting: { orders: waiting[0]?.n ?? 0, points: waiting[0]?.points ?? 0 },
      low: rewards
        .flatMap((r) => {
          const n = left.get(r._id) ?? null;
          return n !== null && n <= s.lowStock
            ? [{ rewardId: r._id, title: r.title, left: n }]
            : [];
        })
        .sort((a, b) => a.left - b.left)
        .slice(0, 50),
      unlimited: rewards.filter((r) => left.get(r._id) === null).length,
    };
    this.held = { at: Date.now(), value };
    return value;
  }
}
