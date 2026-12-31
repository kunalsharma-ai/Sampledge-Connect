import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { MongoServerError } from 'mongodb';
import {
  FeedbackSettingsSchema,
  LoyaltySettingsSchema,
  addMonths,
  levelAt,
  type EntryKind,
} from '@sampledge/contracts';
import { AppError } from '../../common/errors.js';
import type {
  LoyaltyClaimDoc,
  LoyaltyEntryDoc,
  LoyaltyMemberDoc,
  LoyaltyProgramDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { withLock } from '../../redis/lock.js';
import { REDIS } from '../../redis/redis.module.js';
import { BusinessAccessService } from '../business-access.service.js';
import { AutomationBus } from '../marketing/automation.bus.js';

export const dupKey = (e: unknown) => e instanceof MongoServerError && e.code === 11000;
/** No letters and digits that are mixed up when read aloud. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = (n: number) =>
  Array.from({ length: n }, () => LETTERS[randomInt(LETTERS.length)]).join('');

/**
 * The points of members (docs/loyalty.md). What somebody has is always worked out from their
 * entries, and every change of one member goes through one lock, so points can't be given or
 * spent twice.
 */
@Injectable()
export class LoyaltyPoints {
  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly bus: AutomationBus,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  program(tenantId: string): Promise<LoyaltyProgramDoc | null> {
    return this.db.for(tenantId).loyalty_programs.findOne({});
  }

  /** Made the first time somebody opens the section, switched off. */
  async ensure(tenantId: string, name: string): Promise<LoyaltyProgramDoc> {
    const have = await this.program(tenantId);
    if (have) return have;
    const base =
      name
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 30)
        .replace(/-+$/, '') || 'business';
    for (let i = 0; ; i++)
      try {
        return await this.db.for(tenantId).loyalty_programs.insertOne({
          slug:
            i || base.length < 3 || base === 'card' ? `${base}-${newCode(4).toLowerCase()}` : base,
          settings: LoyaltySettingsSchema.parse({}),
          feedback: FeedbackSettingsSchema.parse({}),
          seenAt: new Date(),
          pointsSince: new Date(),
          askSince: new Date(),
          updatedBy: '',
          updatedAt: new Date(0),
        });
      } catch (e) {
        if (!dupKey(e) || i > 5) throw e;
        const now = await this.program(tenantId);
        if (now) return now;
      }
  }

  private locked<T>(memberId: string, fn: () => Promise<T>) {
    return withLock(this.redis, `lock:loyalty:${memberId}`, fn, { ttlMs: 10_000, waitMs: 8000 });
  }

  /** The member of a contact, or null while they have not joined. */
  of(tenantId: string, contactId: string) {
    return this.db.for(tenantId).loyalty_members.findOne({ contactId });
  }

  /** Joins once; `isNew` for the one call that did it. */
  async join(p: LoyaltyProgramDoc, contactId: string) {
    const t = this.db.for(p.tenantId);
    const have = await this.of(p.tenantId, contactId);
    if (have) return { member: have, isNew: false };
    const [{ maxMembers }, n] = await Promise.all([
      this.access.supportLimits(p.tenantId),
      t.loyalty_members.countDocuments({}),
    ]);
    if (maxMembers !== null && n >= maxMembers)
      throw new AppError(
        'CONFLICT',
        `Your points programme can have ${maxMembers} members. Ask SampConnect for more.`,
        { reason: 'limit', limit: 'maxMembers', max: maxMembers },
      );
    const now = new Date();
    for (let i = 0; ; i++)
      try {
        const member = await t.loyalty_members.insertOne({
          contactId,
          code: newCode(6),
          points: 0,
          earned: 0,
          levelId: null,
          joinedAt: now,
          lastAt: now,
        });
        await this.add(p, member, {
          key: 'welcome',
          kind: 'welcome',
          points: p.settings.welcome,
          text: 'Welcome',
        });
        return { member: (await this.of(p.tenantId, contactId)) ?? member, isNew: true };
      } catch (e) {
        if (!dupKey(e) || i > 5) throw e;
        const now = await this.of(p.tenantId, contactId);
        if (now) return { member: now, isNew: false };
      }
  }

  /** Known for sure: the card is in their SampConnect account from now on. */
  async belongsTo(m: LoyaltyMemberDoc, personId: string) {
    if (m.personId) return;
    await this.db.for(m.tenantId).loyalty_members.updateOne({ _id: m._id }, { $set: { personId } });
  }

  /** Gives or takes points. Answers false when this was done before (same key). */
  async add(
    p: LoyaltyProgramDoc,
    m: LoyaltyMemberDoc,
    e: {
      key: string;
      kind: EntryKind;
      points: number;
      text: string;
      about?: string;
      by?: string | null;
      /** Only while they have enough. */
      spend?: boolean;
    },
  ): Promise<boolean> {
    return this.locked(m._id, async () => {
      const t = this.db.for(p.tenantId);
      if (e.spend || (e.kind === 'team' && e.points < 0)) {
        if (await t.loyalty_entries.findOne({ memberId: m._id, key: e.key })) return false;
        const { points } = await this.sum(p.tenantId, m._id);
        if (points + e.points < 0)
          throw new AppError('CONFLICT', `There are only ${points} ${p.settings.pointsName}.`);
      }
      try {
        await t.loyalty_entries.insertOne({
          memberId: m._id,
          key: e.key,
          kind: e.kind,
          points: e.points,
          text: e.text,
          about: e.about ?? null,
          by: e.by ?? null,
          at: new Date(),
        });
      } catch (err) {
        if (dupKey(err)) return false;
        throw err;
      }
      await this.settle(p, m._id, e.kind !== 'ended');
      return true;
    });
  }

  /**
   * What one order or booking is worth now. Paid later, returned or corrected: only the
   * difference to what was given before is added.
   */
  async setFor(
    p: LoyaltyProgramDoc,
    m: LoyaltyMemberDoc,
    about: string,
    kind: 'order' | 'booking',
    text: string,
    worth: (times: number) => number,
  ): Promise<number> {
    return this.locked(m._id, async () => {
      const t = this.db.for(p.tenantId);
      const had = await t.loyalty_entries.find({ memberId: m._id, about }).toArray();
      const given = had.reduce((n, x) => n + x.points, 0);
      const times =
        had.find((e) => e.times)?.times ??
        levelAt(p.settings.levels, (await this.sum(p.tenantId, m._id)).earned).level?.times ??
        1;
      const diff = worth(times) - given;
      if (!diff) return 0;
      await t.loyalty_entries.insertOne({
        memberId: m._id,
        key: `${about}:${had.length}`,
        kind,
        points: diff,
        times,
        text: had.length ? `${text}, corrected` : text,
        about,
        by: null,
        at: new Date(),
      });
      await this.settle(p, m._id, diff > 0);
      return diff;
    });
  }

  private async sum(tenantId: string, memberId: string) {
    const [r] = await this.db
      .for(tenantId)
      .loyalty_entries.aggregate<{ points: number; earned: number }>([
        { $match: { memberId } },
        {
          $group: {
            _id: null,
            points: { $sum: '$points' },
            // Spent, returned rewards and ended points don't change what was earned.
            earned: {
              $sum: { $cond: [{ $in: ['$kind', ['reward', 'back', 'ended']] }, 0, '$points'] },
            },
          },
        },
      ])
      .toArray();
    return { points: r?.points ?? 0, earned: Math.max(0, r?.earned ?? 0) };
  }

  private async settle(p: LoyaltyProgramDoc, memberId: string, active: boolean) {
    const t = this.db.for(p.tenantId);
    const s = await this.sum(p.tenantId, memberId);
    const { level } = levelAt(p.settings.levels, s.earned);
    const before = await t.loyalty_members.findOneAndUpdate(
      { _id: memberId },
      {
        $set: {
          ...s,
          levelId: level?.id ?? null,
          ...(active ? { lastAt: new Date() } : {}),
        },
      },
      { returnDocument: 'before' },
    );
    if (!before || !level || before.levelId === level.id) return;
    const old = p.settings.levels.find((l) => l.id === before.levelId);
    if (old && old.from >= level.from) return;
    if (level.tag) {
      const r = await t.crm_contacts.updateOne(
        { _id: before.contactId, tags: { $ne: level.tag }, 'tags.19': { $exists: false } } as never,
        { $addToSet: { tags: level.tag }, $set: { updatedAt: new Date() } } as never,
      );
      if (r.modifiedCount)
        this.bus.emit({
          tenantId: p.tenantId,
          type: 'tag_added',
          contactId: before.contactId,
          tag: level.tag,
        });
    }
    this.bus.emit({
      tenantId: p.tenantId,
      type: 'level_reached',
      contactId: before.contactId,
      level: level.name,
    });
  }

  /** Levels were changed: everybody is put where they belong now, without telling it as news. */
  async relevel(p: LoyaltyProgramDoc) {
    const t = this.db.for(p.tenantId);
    const up = [...p.settings.levels].sort((a, b) => a.from - b.from);
    await t.loyalty_members.updateMany(up.length ? { earned: { $lt: up[0]!.from } } : {}, {
      $set: { levelId: null },
    });
    for (const [i, l] of up.entries())
      await t.loyalty_members.updateMany(
        { earned: { $gte: l.from, ...(up[i + 1] ? { $lt: up[i + 1]!.from } : {}) } },
        { $set: { levelId: l.id } },
      );
  }

  /** Nobody bought or booked for so long: what is left ends (the last thing before is `lastAt`). */
  async endOld(p: LoyaltyProgramDoc, now = new Date()) {
    const months = p.settings.endAfterMonths;
    if (!months) return;
    const old = await this.db
      .for(p.tenantId)
      .loyalty_members.find(
        {
          points: { $gt: 0 },
          lastAt: {
            $lt: new Date(`${addMonths(now.toISOString().slice(0, 10), -months)}T00:00:00Z`),
          },
        },
        { limit: 500 },
      )
      .toArray();
    for (const m of old)
      await this.add(p, m, {
        key: `ended:${m.lastAt.toISOString()}`,
        kind: 'ended',
        points: -m.points,
        text: `Not used for ${months} months`,
      });
  }

  /** Two contacts are one person: the points of both stay. */
  async merge(tenantId: string, keepId: string, goneId: string) {
    const t = this.db.for(tenantId);
    const [keep, gone] = await Promise.all([this.of(tenantId, keepId), this.of(tenantId, goneId)]);
    if (!gone) return;
    if (!keep) {
      await t.loyalty_members.updateOne({ _id: gone._id }, { $set: { contactId: keepId } });
      return;
    }
    const p = await this.program(tenantId);
    if (!p) return;
    await this.locked(gone._id, () =>
      this.locked(keep._id, async () => {
        const [rows, claims]: [LoyaltyEntryDoc[], LoyaltyClaimDoc[]] = await Promise.all([
          t.loyalty_entries.find({ memberId: gone._id }).toArray(),
          t.loyalty_claims.find({ memberId: gone._id }).toArray(),
        ]);
        for (const e of rows)
          try {
            await t.loyalty_entries.updateOne({ _id: e._id }, { $set: { memberId: keep._id } });
          } catch (err) {
            // Both were welcomed: that counts once.
            if (!dupKey(err)) throw err;
            await t.loyalty_entries.deleteMany({ _id: e._id });
          }
        for (const c of claims)
          await t.loyalty_claims.updateOne({ _id: c._id }, { $set: { memberId: keep._id } });
        await t.loyalty_members.deleteMany({ _id: gone._id });
        if (gone.personId && !keep.personId)
          await t.loyalty_members.updateOne(
            { _id: keep._id },
            { $set: { personId: gone.personId } },
          );
        await this.settle(p, keep._id, false);
      }),
    );
  }
}
