import { Injectable, Logger } from '@nestjs/common';
import {
  BRAIN_SECTION,
  EMPTY_BRAIN_RATING,
  RANK_SYSTEM_TITLE,
  bestRated,
  brainRatingRoom,
  hubGameTitle,
  rankAt,
  rankColors,
  rankForRivals,
  rankProgress,
  rateBrainRun,
  type BrainRating,
  type Difficulty,
  type MyRanks,
  type RankProgress,
  type RankRules,
  type RankStep,
  type RankSystem,
} from '@sampledge/contracts';
import { MongoServerError } from 'mongodb';
import { scoreRowToRun } from '../brain-performance/score-run.js';
import type { PlayerRankDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { EngagementService } from '../streaks/engagement.service.js';

const BATCH = 500;
const TRIES = 4;

/**
 * Games and Brain Arena ranks (docs/player-ranks.md): one small row per person and system, worked
 * out from checked results only. Nothing here reads or writes SampCoins.
 */
@Injectable()
export class PlayerRanksService {
  private readonly log = new Logger('PlayerRanks');

  /** Set by GamesHubService: a new rank can be an achievement. */
  onRank: ((tenantId: string, userId: string) => Promise<void>) | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
    private readonly engagement: EngagementService,
  ) {}

  /** Names and thresholds in force (as last read). */
  rules(): RankRules {
    return this.engagement.current().players;
  }

  /** Achievements as they are set now; `all` also those that are switched off. */
  achievements(all = false) {
    return this.engagement.achievements(all);
  }
  isOn(id: string): boolean {
    return this.engagement.current().achievements[id]?.on !== false;
  }
  achievement(id: string) {
    return this.engagement.achievement(id);
  }

  // ─── Games ─────────────────────────────────────────────────────────────────

  /** After every rated match, and after one was taken back. Never throws. */
  async matchRated(tenantId: string, users: readonly string[]): Promise<void> {
    for (const u of users)
      await this.games(tenantId, u).catch((e) =>
        this.log.error(`Games rank of ${u}: ${(e as Error).message}`),
      );
  }

  private async games(tenantId: string, userId: string): Promise<PlayerRankDoc | null> {
    await this.engagement.config();
    const t = this.db.for(tenantId);
    const [rows, meets, matches] = await Promise.all([
      t.game_ratings.find({ userId, games: { $gte: 1 }, game: { $not: BRAIN_SECTION } }).toArray(),
      t.game_meets.distinct('users', {
        users: userId,
        rated: true,
        endedAt: { $ne: null },
        game: { $not: BRAIN_SECTION },
      }),
      t.game_matches.distinct('playerIds', {
        playerIds: userId,
        counts: true,
        state: { $ne: 'voided' },
        type: { $ne: 'friendly' },
        game: { $not: BRAIN_SECTION },
      }),
    ]);
    const before = await t.player_ranks.findOne({ userId, system: 'games' });
    if (!rows.length && !before) return null;
    const rivals = new Set([...(meets as string[]), ...(matches as string[])]);
    rivals.delete(userId);
    const top = bestRated(rows, this.rules().placement);
    return this.save(tenantId, userId, 'games', before, {
      rating: top?.rating ?? 0,
      game: top?.game ?? null,
      runs: rows.reduce((a, r) => a + r.games, 0),
      variety: rivals.size,
      rank: Math.min(rankAt(this.rules().games, top?.rating ?? 0), rankForRivals(rivals.size)),
    });
  }

  // ─── Brain Arena ───────────────────────────────────────────────────────────

  /** After a checked Brain Arena run. Never throws. */
  async brainPlayed(tenantId: string, userId: string): Promise<void> {
    await this.brain(tenantId, userId).catch((e) =>
      this.log.error(`Brain rank of ${userId}: ${(e as Error).message}`),
    );
  }

  /** A run that was left in the middle counts as a miss, so quitting is no way out of one. */
  async brainLeft(tenantId: string, userId: string, game: string, difficulty: Difficulty | null) {
    try {
      await this.brain(tenantId, userId, (s) => {
        const run = scoreRowToRun({
          _id: 'left',
          game,
          difficulty,
          right: 0,
          wrong: 0,
          elapsedMs: 0,
          won: false,
          lost: true,
          points: 0,
          at: new Date(s.upTo),
        } as never);
        return run ? rateBrainRun(s, run, true) : s;
      });
    } catch (e) {
      this.log.error(`Brain rank of ${userId}: ${(e as Error).message}`);
    }
  }

  /** Folds in every run not counted yet (each once), then `more`. */
  private async brain(
    tenantId: string,
    userId: string,
    more?: (s: BrainRating) => BrainRating,
  ): Promise<PlayerRankDoc | null> {
    await this.engagement.config();
    const t = this.db.for(tenantId);
    for (let i = 0; i < TRIES; i++) {
      const before = await t.player_ranks.findOne({ userId, system: 'brain' });
      let s: BrainRating = before
        ? {
            value: before.rating,
            runs: before.runs,
            games: before.games ?? [],
            upTo: before.upTo ?? 0,
          }
        : EMPTY_BRAIN_RATING;
      const from = s;
      for (;;) {
        const rows = await t.game_scores
          .find(
            { userId, game: { $regex: BRAIN_SECTION }, at: { $gt: new Date(s.upTo) } },
            { sort: { at: 1 }, limit: BATCH },
          )
          .toArray();
        for (const r of rows) {
          const run = r.real === false ? null : scoreRowToRun(r);
          s = run ? rateBrainRun(s, run) : { ...s, upTo: r.at.getTime() };
        }
        if (rows.length < BATCH) break;
      }
      if (more) s = more(s);
      if (s === from) return before;
      const saved = await this.save(tenantId, userId, 'brain', before, {
        rating: s.value,
        runs: s.runs,
        games: s.games,
        upTo: s.upTo,
        variety: s.games.length,
        rank: rankAt(this.rules().brain, s.value),
      });
      if (saved) return saved;
    }
    return t.player_ranks.findOne({ userId, system: 'brain' });
  }

  // ─── saving, and the moment of a new rank ──────────────────────────────────

  /** Null when somebody else wrote in between. */
  private async save(
    tenantId: string,
    userId: string,
    system: RankSystem,
    before: PlayerRankDoc | null,
    next: Pick<PlayerRankDoc, 'rating' | 'runs' | 'variety' | 'rank'> & Partial<PlayerRankDoc>,
  ): Promise<PlayerRankDoc | null> {
    const t = this.db.for(tenantId);
    const now = new Date();
    const up = next.rank > (before?.best ?? 1);
    const set = {
      ...next,
      best: Math.max(next.rank, before?.best ?? 1),
      bestAt: up ? now : (before?.bestAt ?? null),
      updatedAt: now,
    };
    let saved: PlayerRankDoc | null;
    if (before)
      saved = await t.player_ranks.findOneAndUpdate(
        { _id: before._id, v: before.v },
        { $set: set, $inc: { v: 1 } },
        { returnDocument: 'after' },
      );
    else
      try {
        saved = await t.player_ranks.insertOne({ userId, system, ...set, v: 1 });
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        saved = null;
      }
    // Somebody's earlier results counted for the first time are no news of today.
    if (saved && up && (before || next.runs <= 1))
      await this.celebrate(tenantId, userId, system, next.rank);
    if (saved && up) await this.onRank?.(tenantId, userId);
    return saved;
  }

  private async celebrate(tenantId: string, userId: string, system: RankSystem, rank: number) {
    const step = this.rules()[system][rank - 1]!;
    await this.streaks.moment(tenantId, userId, {
      key: `rank:${system}:${rank}`,
      celebration: {
        kind: system === 'games' ? 'rank_games' : 'rank_brain',
        title: step.title,
        body: `${RANK_SYSTEM_TITLE[system]} ${rank} of 10, earned by playing.`,
        emoji: system === 'games' ? '🛡️' : '🧠',
        color: rankColors(system, step.art)[1],
        value: rank,
        art: step.art,
      },
      notify: {
        title: `New ${RANK_SYSTEM_TITLE[system]}: ${step.title}`,
        body: `You reached rank ${rank} of 10 by playing well.`,
      },
    });
  }

  /** A new achievement: its SampCoins (once, whatever happens) and its moment. */
  async achieved(tenantId: string, userId: string, id: string): Promise<void> {
    const a = this.achievement(id);
    if (!a) return;
    const key = `achievement:${a.id}`;
    const paid = await this.streaks.bonus(tenantId, userId, {
      key,
      amount: a.coins,
      title: `Achievement: ${a.title}`,
      detail: a.description,
      ref: { kind: 'badge', id: a.id },
    });
    await this.streaks.moment(tenantId, userId, {
      key,
      celebration: {
        kind: 'achievement',
        title: a.title,
        body: a.description,
        emoji: a.emoji,
        color: '#7c3aed',
        value: paid,
      },
      notify: null,
    });
  }

  // ─── reading ───────────────────────────────────────────────────────────────

  private of(ladder: readonly RankStep[], d: PlayerRankDoc | null): RankProgress {
    const p = rankProgress(ladder, d?.rating ?? 0);
    // Held back by the number of rivals: the rating is there, the next rank waits.
    if (d && d.rank < p.rank) return { rank: d.rank, next: d.rank + 1, progress: 1, left: 0 };
    return p;
  }

  async mine(tenantId: string, userId: string): Promise<MyRanks> {
    await this.engagement.config();
    const [games, brain, [nearest]] = await Promise.all([
      this.games(tenantId, userId),
      this.brain(tenantId, userId),
      this.db
        .for(tenantId)
        .game_ratings.find(
          { userId, games: { $gte: 1 }, game: { $not: BRAIN_SECTION } },
          { sort: { games: -1, updatedAt: -1 }, limit: 1 },
        )
        .toArray(),
    ]);
    const rules = this.rules();
    const base = (d: PlayerRankDoc | null) => ({
      rating: Math.round(d?.rating ?? 0),
      best: Math.max(1, d?.best ?? 1),
      bestAt: d?.bestAt?.toISOString() ?? null,
    });
    const g = this.of(rules.games, games);
    const rivals = games?.variety ?? 0;
    const b = this.of(rules.brain, brain);
    const different = brain?.variety ?? 0;
    const full = brainRatingRoom(different);
    return {
      games: {
        ...g,
        ...base(games),
        matches: games?.runs ?? 0,
        rivals,
        game: games?.game ?? null,
        towards: !games?.game && nearest ? { game: nearest.game, done: nearest.games } : null,
        need: !games?.game
          ? `Finish ${rules.placement} rated matches in one game to get your rating.`
          : g.next && rankForRivals(rivals) < g.next
            ? 'Play a rated match against somebody new to open the next rank.'
            : null,
      },
      brain: {
        ...b,
        ...base(brain),
        runs: brain?.runs ?? 0,
        different,
        need:
          b.next && brain && full < rules.brain[b.next - 1]!.from
            ? 'Try a different Brain Arena game to open the next rank.'
            : null,
      },
      rules,
    };
  }

  /** The stored rows of several people (profiles, boards). */
  async stored(tenantId: string, users: string[], system: RankSystem) {
    const rows = await this.db
      .for(tenantId)
      .player_ranks.find({ userId: { $in: users }, system })
      .toArray();
    return new Map(rows.map((r) => [r.userId, r]));
  }

  /** Where a Games rank comes from, in words. */
  gameTitle(d: PlayerRankDoc | null): string | null {
    return d?.game ? hubGameTitle(d.game) : null;
  }
}
