import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  BRAIN_SECTION,
  DEFAULT_STREAK_PREFS,
  OVERALL,
  SAM_TERMS_VERSION,
  brainGamesIn,
  onBoard,
  streakPrefsWith,
  type BrainCategoryId,
  type ConnectSection,
  type RankingBoardId,
  type RankingPeriod,
} from '@sampledge/contracts';
import { TenantDb } from '../database/tenant-db.js';
import type { NetworkProfileDoc } from '../database/documents.js';
import { periodRange } from '../games-hub/game-ranks.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PanelAccess, sectionsFor } from '../panel-network/panel-access.js';
import { REDIS } from '../redis/redis.module.js';
import { EngagementService } from '../streaks/engagement.service.js';
import type { Owner } from '../streaks/people.service.js';

const DAY_MS = 86_400_000;
/** Boards are worked out again this often; a slow one is kept longer (`BUILD_SHARE`). */
const TTL_S = 30;
const BUILD_SHARE = 20;
const LOCK_S = 60;
const CHUNK = 1000;
/** People of one company that are read. */
const MAX_COMPANY = 5000;

export interface ScoreQuery {
  board: RankingBoardId;
  period: RankingPeriod;
  game?: string;
  skill?: string;
  improved?: boolean;
}
/** Everybody, the people somebody is connected to, or one country. */
export type ScoreSet = 'e' | 'c' | `n:${string}`;

/** The section a member of a panel needs for a board. */
export const BOARD_SECTION: Record<RankingBoardId, ConnectSection> = {
  overall: 'rankings',
  games: 'games',
  brain: 'brain-arena',
  streaks: 'streaks-rewards',
  learning: 'discovery-hub',
};

/** Whose points count for which account of this account space. */
interface Crowd {
  network: boolean;
  /** Null: everybody in the Network. */
  owners: Map<string, Owner> | null;
}

/**
 * The scores behind the rankings (docs/rankings.md → How a board is made). Each board is read from
 * the verified records, without the people who may not be on it, and kept in Redis as sorted sets:
 * a place, the neighbours and the next one are then cheap however many people there are.
 */
@Injectable()
export class RankingScores {
  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly panel: PanelAccess,
    private readonly engagement: EngagementService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** The Redis key of one set of a board, made when it is missing or old. */
  async key(tenantId: string, q: ScoreQuery, set: ScoreSet): Promise<string> {
    const base = `rank:${tenantId}:${q.board}:${q.period}:${q.game ?? ''}:${q.skill ?? ''}:${q.improved ? 1 : 0}`;
    for (let i = 0; i < 40; i++) {
      const at = await this.redis.get(`${base}:at`);
      if (at) return `${base}:${at}:${set}`;
      if (await this.redis.set(`${base}:lock`, '1', 'EX', LOCK_S, 'NX')) {
        try {
          return `${base}:${await this.build(tenantId, q, base)}:${set}`;
        } finally {
          await this.redis.del(`${base}:lock`);
        }
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    return `${base}:${await this.build(tenantId, q, base)}:${set}`;
  }

  private async build(tenantId: string, q: ScoreQuery, base: string): Promise<string> {
    const began = Date.now();
    const crowd = await this.crowd(tenantId);
    const scores = await this.scores(tenantId, crowd, q);
    const sets = await this.listed(tenantId, crowd, q.board, [...scores.keys()]);
    // Every build has its own name, so nobody reads a half-made board.
    const id = randomUUID().slice(0, 8);
    const ttl = Math.max(TTL_S, Math.ceil(((Date.now() - began) * BUILD_SHARE) / 1000));
    const pipe = this.redis.pipeline();
    for (const [set, ids] of sets) {
      const key = `${base}:${id}:${set}`;
      for (let i = 0; i < ids.length; i += CHUNK)
        pipe.zadd(key, ...ids.slice(i, i + CHUNK).flatMap((u) => [scores.get(u)!, u]));
      pipe.expire(key, ttl + 60);
    }
    pipe.set(`${base}:at`, id, 'EX', ttl);
    await pipe.exec();
    return id;
  }

  private async crowd(tenantId: string): Promise<Crowd> {
    if (await this.network.isNetwork(tenantId)) return { network: true, owners: null };
    const users = await this.db
      .for(tenantId)
      .users.find({ status: 'active' }, { projection: { _id: 1 }, limit: MAX_COMPANY })
      .toArray();
    return {
      network: false,
      owners: await this.owners(
        tenantId,
        users.map((u) => u._id),
      ),
    };
  }

  /** Who the points of these accounts belong to (as `StreaksService.ownerOf`, for many at once). */
  async owners(tenantId: string, ids: string[]): Promise<Map<string, Owner>> {
    const out = new Map<string, Owner>(ids.map((userId) => [userId, { tenantId, userId }]));
    if (await this.network.isNetwork(tenantId)) return out;
    const netId = await this.network.id();
    const net = await this.network.scoped();
    const linked = await net.network_profiles
      .find(
        { homeTenantId: tenantId, homeUserId: { $in: ids }, suspendedAt: null },
        { projection: { userId: 1, homeUserId: 1 } },
      )
      .toArray();
    for (const p of linked) out.set(p.homeUserId!, { tenantId: netId, userId: p.userId });
    return out;
  }

  /** Reads per owner and gives the result back per account. */
  private async perOwner(
    tenantId: string,
    owners: Map<string, Owner> | null,
    read: (tenantId: string, ids: string[] | null) => Promise<Map<string, number>>,
  ): Promise<Map<string, number>> {
    if (!owners) return read(tenantId, null);
    const by = new Map<string, string[]>();
    for (const o of owners.values()) by.set(o.tenantId, [...(by.get(o.tenantId) ?? []), o.userId]);
    const got = new Map<string, Map<string, number>>();
    await Promise.all([...by].map(async ([t, ids]) => got.set(t, await read(t, ids))));
    const out = new Map<string, number>();
    for (const [id, o] of owners) {
      const n = got.get(o.tenantId)?.get(o.userId);
      if (n) out.set(id, n);
    }
    return out;
  }

  /** Points earned in days `from` … `to` (without `to`), by account. */
  async points(
    tenantId: string,
    owners: Map<string, Owner> | null,
    from: string,
    to: string,
  ): Promise<Map<string, number>> {
    return this.perOwner(tenantId, owners, async (t, ids) => {
      const rows = await this.db
        .for(t)
        .activity_days.aggregate<{ _id: string; n: number }>([
          { $match: { day: { $gte: from, $lt: to }, ...(ids ? { userId: { $in: ids } } : {}) } },
          { $group: { _id: '$userId', n: { $sum: '$xp' } } },
          { $match: { n: { $gt: 0 } } },
        ])
        .toArray();
      return new Map(rows.map((r) => [r._id, r.n]));
    });
  }

  private async scores(
    tenantId: string,
    crowd: Crowd,
    q: ScoreQuery,
  ): Promise<Map<string, number>> {
    const { from, to } = periodRange(q.period, 0);
    const day = (d: Date) => d.toISOString().slice(0, 10);
    switch (q.board) {
      case 'games':
      case 'brain': {
        const inSkill = q.skill ? brainGamesIn(q.skill as BrainCategoryId).map((g) => g.id) : null;
        const game = q.game
          ? q.game
          : inSkill
            ? { $in: inSkill }
            : q.board === 'brain'
              ? { $regex: BRAIN_SECTION }
              : { $not: BRAIN_SECTION };
        const best = q.board === 'brain' && q.game;
        const rows = await this.db
          .for(tenantId)
          .game_scores.aggregate<{ _id: string; n: number }>([
            { $match: { ...(from ? { at: { $gte: from, $lt: to } } : {}), hidden: false, game } },
            { $group: { _id: '$userId', n: best ? { $max: '$score' } : { $sum: '$points' } } },
            { $match: { n: { $gt: 0 } } },
          ])
          .toArray();
        return new Map(rows.map((r) => [r._id, r.n]));
      }
      case 'streaks': {
        // A streak that has already ended is only settled later, so the last day decides.
        const since = day(new Date(Date.now() - 2 * DAY_MS));
        return this.perOwner(tenantId, crowd.owners, async (t, ids) => {
          const rows = await this.db
            .for(t)
            .streaks.find(
              {
                kind: OVERALL,
                current: { $gt: 0 },
                lastDay: { $gte: since },
                ...(ids ? { userId: { $in: ids } } : {}),
              },
              { projection: { userId: 1, current: 1 } },
            )
            .toArray();
          return new Map(rows.map((r) => [r.userId, r.current]));
        });
      }
      case 'learning': {
        const month = day(new Date()).slice(0, 7);
        const which =
          q.period === 'all'
            ? { challenge: { $exists: true } }
            : { [`challenge.${month}`]: { $gt: 0 } };
        // Accounts of companies are among these for the Network, and fall out when people are listed.
        return this.perOwner(tenantId, crowd.owners, async (_t, ids) => {
          const rows = await this.db.learning.me
            .find(
              {
                ...which,
                ...(ids ? { _id: { $in: ids } } : {}),
                // Inside a company everybody has their own name there, so people join themselves.
                ...(crowd.network ? {} : { 'prefs.board': true }),
              },
              { projection: { challenge: 1 } },
            )
            .toArray();
          return new Map(
            rows.flatMap((r) => {
              const n =
                q.period === 'all'
                  ? Object.values(r.challenge ?? {}).reduce((a, b) => a + b, 0)
                  : (r.challenge?.[month] ?? 0);
              return n > 0 ? [[r._id, n] as const] : [];
            }),
          );
        });
      }
      default: {
        if (!from) {
          return this.perOwner(tenantId, crowd.owners, async (t, ids) => {
            const rows = await this.db
              .for(t)
              .reward_profiles.find(
                { xp: { $gt: 0 }, ...(ids ? { userId: { $in: ids } } : {}) },
                { projection: { userId: 1, xp: 1 } },
              )
              .toArray();
            return new Map(rows.map((r) => [r.userId, r.xp]));
          });
        }
        const now = await this.points(tenantId, crowd.owners, day(from), day(to!));
        if (!q.improved) return now;
        const last = periodRange(q.period, 1);
        const was = await this.points(tenantId, crowd.owners, day(last.from!), day(last.to!));
        // Only people who were there before: the first week is not an improvement.
        return new Map(
          [...now].flatMap(([id, n]) => {
            const more = n - (was.get(id) ?? n);
            return more > 0 ? [[id, more] as const] : [];
          }),
        );
      }
    }
  }

  /** Which of these people are on which set: their own switches, MADP's rules and closed accounts. */
  async listed(
    tenantId: string,
    crowd: Crowd,
    board: RankingBoardId,
    ids: string[],
  ): Promise<Map<ScoreSet, string[]>> {
    const cfg = await this.engagement.config();
    const settings = await this.panel.settings();
    const out = new Map<ScoreSet, string[]>([
      ['e', []],
      ['c', []],
    ]);
    const outside = new Map<string, boolean>();
    for (let i = 0; i < ids.length; i += CHUNK) {
      const some = ids.slice(i, i + CHUNK);
      const owners = crowd.owners;
      const [prefs, rewards, profiles] = await Promise.all([
        this.db
          .for(tenantId)
          .game_prefs.find(
            {
              userId: { $in: some },
              $or: [{ 'prefs.leaderboards': false }, { 'prefs.countryBoard': true }],
            },
            { projection: { userId: 1, prefs: 1 } },
          )
          .toArray(),
        this.rewards(tenantId, some, owners),
        crowd.network
          ? this.db
              .for(tenantId)
              .network_profiles.find(
                { userId: { $in: some } },
                {
                  projection: {
                    userId: 1,
                    suspendedAt: 1,
                    accountOff: 1,
                    'privacy.privateAccount': 1,
                    colleaguesOnly: 1,
                    homeTenantId: 1,
                    panel: 1,
                    'discovery.country': 1,
                  },
                },
              )
              .toArray()
          : ([] as NetworkProfileDoc[]),
      ]);
      const pref = new Map(prefs.map((p) => [p.userId, p.prefs]));
      const profile = new Map(profiles.map((p) => [p.userId, p]));
      for (const id of some) {
        const p = pref.get(id);
        if (p?.leaderboards === false) continue;
        const r = rewards.get(id);
        if (r?.suspended) continue;
        const mine = streakPrefsWith(DEFAULT_STREAK_PREFS, cfg.social, r?.prefs);
        if (!onBoard(mine, false)) continue;
        if (!crowd.network) {
          // Colleagues are "network" people of each other (docs/streaks.md → Who sees what).
          if (mine.visibility !== 'accepted') {
            out.get('e')!.push(id);
            out.get('c')!.push(id);
          }
          continue;
        }
        const n = profile.get(id);
        if (!n || n.suspendedAt || n.accountOff || n.colleaguesOnly) continue;
        if (n.panel) {
          const m = {
            state: n.panel.state,
            audience: n.panel.audience,
            groups: n.panel.groups,
            terms: n.panel.terms === SAM_TERMS_VERSION,
          };
          if (m.audience !== 'adult' || m.state !== 'listed' || !m.terms) continue;
          const on = sectionsFor(settings, m);
          if (!on.includes('rankings') || !on.includes(BOARD_SECTION[board])) continue;
        }
        out.get('c')!.push(id);
        if (!onBoard(mine, true) || n.privacy?.privateAccount) continue;
        if (n.homeTenantId) {
          let may = outside.get(n.homeTenantId);
          if (may === undefined)
            outside.set(
              n.homeTenantId,
              (may = (await this.engagement.companyOf(n.homeTenantId)).outside),
            );
          if (!may) continue;
        }
        out.get('e')!.push(id);
        const country = n.discovery?.country?.toLowerCase();
        if (country && p?.countryBoard) {
          const set = `n:${country}` as const;
          if (!out.has(set)) out.set(set, []);
          out.get(set)!.push(id);
        }
      }
    }
    return out;
  }

  /** Streak choices and pauses by account. */
  private async rewards(tenantId: string, ids: string[], owners: Map<string, Owner> | null) {
    const projection = { tenantId: 1, userId: 1, prefs: 1, suspended: 1 };
    const back = new Map<string, string>();
    const by = new Map<string, string[]>();
    for (const id of ids) {
      const o = owners?.get(id) ?? { tenantId, userId: id };
      back.set(`${o.tenantId}:${o.userId}`, id);
      by.set(o.tenantId, [...(by.get(o.tenantId) ?? []), o.userId]);
    }
    const rows = await Promise.all(
      [...by].map(([t, list]) =>
        this.db
          .for(t)
          .reward_profiles.find({ userId: { $in: list } }, { projection })
          .toArray(),
      ),
    );
    return new Map(rows.flat().map((r) => [back.get(`${r.tenantId}:${r.userId}`) ?? '', r]));
  }

  /** May these people be shown to somebody who does or doesn't know them? */
  async shown(tenantId: string, board: RankingBoardId, ids: string[]) {
    const crowd: Crowd = {
      network: await this.network.isNetwork(tenantId),
      owners: await this.owners(tenantId, ids),
    };
    if (crowd.network) crowd.owners = null;
    const sets = await this.listed(tenantId, crowd, board, ids);
    return { everyone: new Set(sets.get('e')), circle: new Set(sets.get('c')) };
  }
}
