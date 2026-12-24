import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { MongoServerError } from 'mongodb';
import {
  CreateAchievementSchema,
  MAX_ACHIEVEMENTS,
  MILESTONE_RULES,
  UpdateAchievementSchema,
  categoryInfo,
  offeredCategories,
  type Achievement,
  type AchievementList,
  type BirthdayWindow,
  type CelebrationActivity,
  type CelebrationPolicy,
  type MilestoneRuleId,
  matchRanges,
} from '@sampledge/contracts';
import { MAX_TIME_MS, allTerms } from '../search/terms.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { AchievementDoc, UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { CelebrationsService, localDate, tzOf } from './celebrations.service.js';

const EVAL_EVERY_S = 300;

export const toAchievement = (d: AchievementDoc): Achievement => ({
  id: d._id,
  userId: d.userId,
  kind: d.kind,
  ruleId: d.ruleId,
  title: d.title,
  description: d.description,
  date: d.date,
  category: d.category,
  imageUrl: d.imageUrl,
  emoji: d.emoji,
  visibility: d.visibility,
  createdAt: d.createdAt.toISOString(),
  updatedAt: d.updatedAt.toISOString(),
});

/** How much of a profile is filled in (0–100): the parts a rich profile has. */
export function profileCompletion(u: UserDoc): number {
  const parts = [
    !!(u.avatarKey || u.linkedAvatarUrl),
    !!u.bannerKey,
    !!(u.headline || u.title),
    !!u.bio,
    !!u.birthday,
    !!u.location,
    (u.socials?.length ?? 0) > 0,
    !!u.mood,
    !!u.pronouns,
    !!u.phone,
  ];
  return Math.round((parts.filter(Boolean).length / parts.length) * 100);
}

/**
 * Achievements (docs/celebrations.md): what people add themselves, plus milestones the app
 * recognises (profile, participation, networking, anniversaries, celebrations) and a record of
 * each birthday. Milestones are checked when achievements are read (at most every five
 * minutes per person) and after birthday wishes, and each is awarded once.
 */
@Injectable()
export class AchievementsService {
  constructor(
    private readonly db: TenantDb,
    private readonly celebrations: CelebrationsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    celebrations.onBirthdayStarted = (tenantId, user, w) => this.recordBirthday(tenantId, user, w);
    celebrations.onWishPosted = async (tenantId, ownerId, authorId) => {
      await this.evaluate(tenantId, ownerId, true);
      await this.evaluate(tenantId, authorId, true);
    };
  }

  private async assertEnabled(tenantId: string): Promise<CelebrationPolicy> {
    const policy = await this.celebrations.policy(tenantId);
    if (!policy.achievementsEnabled)
      throw new AppError('FORBIDDEN', 'Achievements are turned off in this space');
    return policy;
  }

  async mine(ctx: TenantContext): Promise<AchievementList> {
    const policy = await this.celebrations.policy(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    const me = await t.users.findOne({ _id: ctx.userId });
    if (!me) throw notFound('Person');
    if (policy.achievementsEnabled) await this.evaluate(ctx.tenantId, ctx.userId);
    const rows = await t.achievements
      .find(
        { userId: ctx.userId, deletedAt: { $exists: false } },
        { sort: { date: -1, _id: -1 }, limit: MAX_ACHIEVEMENTS + 50 },
      )
      .toArray();
    return {
      items: policy.achievementsEnabled ? rows.map(toAchievement) : [],
      profileCompletion: profileCompletion(me),
      hiddenCount: 0,
    };
  }

  /** Your own achievements by title or description (Find). Nobody else's are searchable. */
  async search(ctx: TenantContext, terms: string[], page: { limit: number; offset: number }) {
    const policy = await this.celebrations.policy(ctx.tenantId);
    if (!policy.achievementsEnabled) return { items: [], more: false };
    const rows = await this.db
      .for(ctx.tenantId)
      .achievements.find(
        {
          userId: ctx.userId,
          deletedAt: { $exists: false },
          ...allTerms<AchievementDoc>(terms, ['title', 'description']),
        },
        {
          sort: { date: -1, _id: -1 },
          skip: page.offset,
          limit: page.limit + 1,
          maxTimeMS: MAX_TIME_MS,
        },
      )
      .toArray();
    return {
      more: rows.length > page.limit,
      items: rows.slice(0, page.limit).map((a) => ({
        achievementId: a._id,
        title: a.title,
        description: a.description,
        emoji: a.emoji,
        date: a.date,
        matches: matchRanges(a.title, terms),
      })),
    };
  }

  async ofUser(ctx: TenantContext, userId: string): Promise<AchievementList> {
    if (userId === ctx.userId) return this.mine(ctx);
    if (!/^[a-f0-9]{24}$/.test(userId)) throw notFound('Person');
    const policy = await this.celebrations.policy(ctx.tenantId);
    const people = await this.celebrations.people(ctx.tenantId, [userId]);
    const p = people.get(userId);
    if (!p) throw notFound('Person');
    const rel = await this.celebrations.relation(ctx.tenantId, ctx.userId, userId);
    if (rel.blocked) throw notFound('Person');
    if (!policy.achievementsEnabled) return { items: [], profileCompletion: null, hiddenCount: 0 };
    await this.evaluate(ctx.tenantId, userId);
    const limited = this.celebrations.limitedFor(p.user, ctx.userId, rel);
    const rows = await this.db
      .for(ctx.tenantId)
      .achievements.find(
        { userId, deletedAt: { $exists: false } },
        { sort: { date: -1, _id: -1 }, limit: MAX_ACHIEVEMENTS + 50 },
      )
      .toArray();
    const ok = (a: AchievementDoc) =>
      !limited && (a.visibility === 'public' || (a.visibility === 'connections' && rel.connection));
    const items = rows.filter(ok);
    return {
      items: items.map(toAchievement),
      profileCompletion: null,
      hiddenCount: rows.length - items.length,
    };
  }

  async create(ctx: TenantContext, body: unknown): Promise<Achievement> {
    const policy = await this.assertEnabled(ctx.tenantId);
    const req = parse(CreateAchievementSchema, body);
    const t = this.db.for(ctx.tenantId);
    const prior = await t.achievements.findOne({ userId: ctx.userId, clientId: req.clientId });
    if (prior) return toAchievement(prior);
    if (!offeredCategories(policy).some((c) => c.id === req.category))
      throw new AppError('VALIDATION_FAILED', 'Pick one of the categories on offer');
    if (
      (await t.achievements.countDocuments({ userId: ctx.userId, kind: 'user' })) >=
      MAX_ACHIEVEMENTS
    )
      throw new AppError('VALIDATION_FAILED', `You can add up to ${MAX_ACHIEVEMENTS} achievements`);
    this.assertOwnImage(ctx, req.imageUrl);
    const now = new Date();
    let doc: AchievementDoc;
    try {
      doc = await t.achievements.insertOne({
        userId: ctx.userId,
        kind: 'user',
        ruleId: null,
        clientId: req.clientId,
        title: req.title,
        description: req.description,
        date: req.date,
        category: req.category,
        imageUrl: req.imageUrl,
        emoji: categoryInfo(policy, req.category).emoji,
        visibility: req.visibility,
        createdAt: now,
        updatedAt: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const w = await t.achievements.findOne({ userId: ctx.userId, clientId: req.clientId });
        if (w) return toAchievement(w);
      }
      throw e;
    }
    await this.changed(ctx.tenantId, ctx.userId);
    await this.evaluate(ctx.tenantId, ctx.userId, true);
    return toAchievement(doc);
  }

  /** An image path must be one of this space's (uploaded by POST /v1/celebrations/images). */
  private assertOwnImage(ctx: TenantContext, url: string | null | undefined) {
    if (url && !url.startsWith(`/v1/avatars/${ctx.tenantId}/`))
      throw new AppError('VALIDATION_FAILED', 'Upload the picture first');
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<Achievement> {
    const policy = await this.assertEnabled(ctx.tenantId);
    const patch = parse(UpdateAchievementSchema, body);
    const t = this.db.for(ctx.tenantId);
    const a = await t.achievements.findOne({ _id: id, userId: ctx.userId });
    if (!a || a.deletedAt) throw notFound('Achievement');
    // Milestones and birthdays are the app's records: only who sees them can change.
    const allowed =
      a.kind === 'user' ? patch : patch.visibility ? { visibility: patch.visibility } : {};
    if (allowed.category && !offeredCategories(policy).some((c) => c.id === allowed.category))
      throw new AppError('VALIDATION_FAILED', 'Pick one of the categories on offer');
    this.assertOwnImage(ctx, allowed.imageUrl);
    const set: Partial<AchievementDoc> = { ...allowed, updatedAt: new Date() };
    if (allowed.category) set.emoji = categoryInfo(policy, allowed.category).emoji;
    await t.achievements.updateOne({ _id: id }, { $set: set });
    await this.changed(ctx.tenantId, ctx.userId);
    return toAchievement((await t.achievements.findOne({ _id: id }))!);
  }

  /** Delete (idempotent). A deleted milestone is not awarded again. */
  async remove(ctx: TenantContext, id: string): Promise<{ ok: true }> {
    const t = this.db.for(ctx.tenantId);
    const a = await t.achievements.findOne({ _id: id, userId: ctx.userId });
    if (!a || a.deletedAt) return { ok: true };
    if (a.kind === 'user') await t.achievements.deleteMany({ _id: id });
    // Keep the rule's row (hidden) so it is never awarded twice.
    else await t.achievements.updateOne({ _id: id }, { $set: { deletedAt: new Date() } });
    await this.changed(ctx.tenantId, ctx.userId);
    return { ok: true };
  }

  async activity(ctx: TenantContext): Promise<CelebrationActivity> {
    const base = await this.celebrations.activity(ctx);
    const list = await this.mine(ctx);
    return {
      ...base,
      recentAchievements: list.items.slice(0, 8),
      achievementCount: list.items.filter((a) => a.kind === 'user').length,
      badgeCount: list.items.filter((a) => a.kind !== 'user').length,
    };
  }

  private async changed(tenantId: string, userId: string) {
    await this.celebrations.emitWall(tenantId, userId, [], 'achievements');
  }

  /** The birthday itself becomes an entry on the timeline. */
  async recordBirthday(tenantId: string, user: UserDoc, w: BirthdayWindow): Promise<void> {
    const policy = await this.celebrations.policy(tenantId);
    if (!policy.achievementsEnabled) return;
    const now = new Date();
    try {
      await this.db.for(tenantId).achievements.insertOne({
        userId: user._id,
        kind: 'birthday',
        ruleId: `birthday:${w.year}`,
        clientId: null,
        title: `Birthday ${w.year}`,
        description: 'Celebrated on SampConnect',
        date: localDate(w.start, tzOf(user)),
        category: 'personal',
        imageUrl: null,
        emoji: '🎂',
        // The day and month only show to people who may see the birthday.
        visibility: 'connections',
        createdAt: now,
        updatedAt: now,
      });
      await this.changed(tenantId, user._id);
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
    }
  }

  /** Awards any milestone now earned. `force` skips the five-minute throttle. */
  async evaluate(tenantId: string, userId: string, force = false): Promise<void> {
    const key = `ach:eval:${tenantId}:${userId}`;
    if (!force && (await this.redis.set(key, '1', 'EX', EVAL_EVERY_S, 'NX')) !== 'OK') return;
    const policy = await this.celebrations.policy(tenantId);
    if (!policy.achievementsEnabled || !policy.milestonesEnabled) return;
    const t = this.db.for(tenantId);
    const user = await t.users.findOne({ _id: userId });
    if (!user) return;
    const have = new Set(
      (
        await t.achievements
          .find({ userId, kind: 'milestone' }, { projection: { ruleId: 1 } })
          .toArray()
      ).map((a) => a.ruleId),
    );
    const todo = MILESTONE_RULES.filter(
      (r) => !have.has(r.id) && !policy.disabledMilestones.includes(r.id),
    );
    if (!todo.length) return;
    const network = await this.celebrations.isNetwork(tenantId);
    const need = new Set(todo.map((r) => r.group));
    const [messages, connections, wishStar, wishesSent] = await Promise.all([
      need.has('participation')
        ? t.messages.countDocuments({ senderId: userId }, { limit: 1000 })
        : 0,
      need.has('networking')
        ? network
          ? t.network_connections.countDocuments({ userId }, { limit: 50 })
          : t.conversation_members.countDocuments({ userId }, { limit: 50 })
        : 0,
      need.has('celebrations')
        ? t.birthday_wishes
            .aggregate<{ n: number }>([
              { $match: { userId, removedAt: null } },
              { $group: { _id: '$year', a: { $addToSet: '$authorId' } } },
              { $project: { n: { $size: '$a' } } },
              { $sort: { n: -1 } },
              { $limit: 1 },
            ])
            .toArray()
            .then((r) => r[0]?.n ?? 0)
        : 0,
      need.has('celebrations')
        ? t.birthday_wishes
            .aggregate<{ n: number }>([
              { $match: { authorId: userId, removedAt: null } },
              { $group: { _id: { u: '$userId', y: '$year' } } },
              { $count: 'n' },
            ])
            .toArray()
            .then((r) => r[0]?.n ?? 0)
        : 0,
    ]);
    const completion = profileCompletion(user);
    const years = Math.floor(
      (Date.now() - (user.createdAt?.getTime?.() ?? Date.now())) / (365.25 * 86_400_000),
    );
    const value = (id: MilestoneRuleId): number => {
      if (id.startsWith('profile_')) return completion;
      if (id === 'first_message' || id.startsWith('messages_')) return messages;
      if (id === 'first_connection' || id.startsWith('connections_')) return connections;
      if (id.startsWith('anniversary_')) return years;
      if (id === 'birthday_star') return wishStar;
      return wishesSent;
    };
    const earned = todo.filter((r) => value(r.id) >= r.threshold);
    if (!earned.length) return;
    const now = new Date();
    const date = localDate(now, tzOf(user));
    const created: AchievementDoc[] = [];
    for (const r of earned) {
      try {
        created.push(
          await t.achievements.insertOne({
            userId,
            kind: 'milestone',
            ruleId: r.id,
            clientId: null,
            title: r.title,
            description:
              !network && r.group === 'networking'
                ? r.description.replace('connections', 'conversations')
                : r.description,
            date,
            category: r.group === 'anniversary' ? 'anniversary' : 'award',
            imageUrl: null,
            emoji: r.emoji,
            visibility: 'public',
            createdAt: now,
            updatedAt: now,
          }),
        );
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      }
    }
    if (!created.length) return;
    // One notification per group (the highest earned), so a backfill doesn't flood the bell.
    const top = new Map<string, AchievementDoc>();
    for (const c of created) {
      const g = MILESTONE_RULES.find((r) => r.id === c.ruleId)!.group;
      top.set(g, c);
    }
    const people = await this.celebrations.people(tenantId, [userId]);
    const me = people.get(userId);
    for (const c of top.values())
      await this.celebrations.notify(
        tenantId,
        userId,
        'achievement',
        c._id,
        {
          userId,
          displayName: me?.displayName ?? user.displayName,
          avatarUrl: me?.avatarUrl ?? null,
        },
        `${c.emoji} New achievement: ${c.title}. ${c.description}.`,
        `${c.emoji} New achievement unlocked: ${c.title}`,
        policy,
        { achievementId: c._id },
      );
    await this.changed(tenantId, userId);
  }
}
