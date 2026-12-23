import {
  tallyOf,
  type GameOutcomeKind,
  type GameStats,
  type GameTally,
  type GameTallyParts,
} from '@sampledge/contracts';
import type { GameScoreDoc } from '../database/documents.js';
import type { TenantDb } from '../database/tenant-db.js';

/**
 * Player statistics from the verified score rows (docs/games-hub.md → Statistics). The database
 * only counts and adds; percentages and averages are worked out by `tallyOf` in contracts, the
 * same code everywhere.
 */

/** How a row counts (`outcome`, or the older flags on rows a migration hasn't reached). */
export const OUTCOME_EXPR = {
  $ifNull: [
    '$outcome',
    {
      $switch: {
        branches: [
          { case: { $eq: ['$draw', true] }, then: 'draw' },
          { case: { $eq: ['$won', true] }, then: 'win' },
          { case: { $eq: ['$lost', false] }, then: 'left' },
        ],
        default: 'loss',
      },
    },
  ],
};
export const isOutcome = (o: GameOutcomeKind) => ({ $eq: [OUTCOME_EXPR, o] });
export const countIf = (cond: unknown, value: unknown = 1) => ({
  $sum: { $cond: [cond, value, 0] },
});

const DONE = { $ne: [OUTCOME_EXPR, 'left'] };
/** Play time only means something on the device's play clock (not in week-long rooms). */
const TIMED = {
  $and: [
    DONE,
    { $in: ['$mode', ['solo', 'computer', 'daily']] },
    { $gt: [{ $ifNull: ['$elapsedMs', 0] }, 0] },
  ],
};
const TALLY_GROUP = {
  wins: countIf(isOutcome('win')),
  losses: countIf(isOutcome('loss')),
  draws: countIf(isOutcome('draw')),
  leftEarly: countIf(isOutcome('left')),
  bestScore: { $max: '$score' },
  scoreSum: countIf(DONE, '$score'),
  // $avg and $min skip nulls.
  avgTimeMs: { $avg: { $cond: [TIMED, '$elapsedMs', null] } },
  bestTimeMs: {
    $min: { $cond: [{ $and: [TIMED, isOutcome('win')] }, '$elapsedMs', null] },
  },
  accuracy: { $avg: { $cond: [DONE, '$accuracy', null] } },
  reactionMs: { $avg: { $cond: [DONE, '$reactionMs', null] } },
};
const modeOf = {
  $switch: {
    branches: [
      { case: { $eq: ['$mode', 'computer'] }, then: 'computer' },
      { case: { $in: ['$mode', ['solo', 'daily']] }, then: 'solo' },
    ],
    default: 'people',
  },
};

type Row = GameTallyParts & { _id: string | null };

/** Everything My stats shows about one person's results. */
export async function playerStats(
  db: TenantDb,
  tenantId: string,
  userId: string,
): Promise<Pick<GameStats, 'record' | 'byMode' | 'perGame' | 'bestPerformance' | 'points'>> {
  const t = db.for(tenantId);
  const [facets, best, last, prefs] = await Promise.all([
    t.game_scores
      .aggregate<{
        all: (Row & { points: number; run: number })[];
        mode: Row[];
        game: (Row & { run: number; last: number })[];
      }>([
        { $match: { userId } },
        { $sort: { at: 1 } },
        {
          $facet: {
            all: [
              {
                $group: {
                  _id: null,
                  ...TALLY_GROUP,
                  points: { $sum: '$points' },
                  run: { $max: { $ifNull: ['$run', 0] } },
                },
              },
            ],
            mode: [{ $group: { _id: modeOf, ...TALLY_GROUP } }],
            game: [
              {
                $group: {
                  _id: '$game',
                  ...TALLY_GROUP,
                  run: { $max: { $ifNull: ['$gameRun', 0] } },
                  last: { $last: { $ifNull: ['$gameRun', 0] } },
                },
              },
            ],
          },
        },
      ])
      .toArray(),
    t.game_scores.findOne(
      { userId, points: { $gt: 0 } },
      { sort: { points: -1, score: -1, at: -1 } },
    ),
    t.game_scores.findOne({ userId }, { sort: { at: -1 }, projection: { run: 1 } }),
    t.game_prefs.findOne({ userId }, { projection: { leftEarly: 1 } }),
  ]);
  const f = facets[0];
  const none: GameTallyParts = { wins: 0, losses: 0, draws: 0, leftEarly: 0 };
  const all = f?.all[0];
  // Solo games given up are counted on the person (they never make a score row).
  const left = { solo: prefs?.leftEarly?.solo ?? {}, computer: prefs?.leftEarly?.computer ?? {} };
  const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
  const plus = <T extends GameTallyParts>(p: T, n: number): T => ({
    ...p,
    leftEarly: p.leftEarly + n,
  });
  const mode = (id: 'solo' | 'computer' | 'people'): GameTally =>
    tallyOf(plus(f?.mode.find((m) => m._id === id) ?? none, id === 'people' ? 0 : sum(left[id])));
  return {
    record: tallyOf(
      plus(
        all ? { ...all, winStreak: last?.run ?? 0, bestWinStreak: all.run } : none,
        sum(left.solo) + sum(left.computer),
      ),
    ),
    points: all?.points ?? 0,
    byMode: { solo: mode('solo'), computer: mode('computer'), people: mode('people') },
    perGame: (f?.game ?? [])
      .map((g) => {
        const id = g._id!;
        const x = tallyOf(
          plus(
            { ...g, winStreak: g.last, bestWinStreak: g.run },
            (left.solo[id] ?? 0) + (left.computer[id] ?? 0),
          ),
        );
        return { game: id, ...x, best: x.bestScore };
      })
      .sort((a, b) => b.played - a.played || b.wins - a.wins || a.game.localeCompare(b.game)),
    bestPerformance: best
      ? {
          game: best.game,
          score: best.score,
          points: best.points,
          difficulty: best.difficulty,
          at: best.at.toISOString(),
        }
      : null,
  };
}

/** The win runs a new row continues: over all games, and in that game. */
export async function runsAfter(
  db: TenantDb,
  tenantId: string,
  row: Pick<GameScoreDoc, 'userId' | 'game' | 'won'>,
): Promise<{ run: number; gameRun: number }> {
  if (!row.won) return { run: 0, gameRun: 0 };
  const t = db.for(tenantId);
  const opts = { sort: { at: -1 }, projection: { run: 1, gameRun: 1, won: 1 } } as const;
  const [prev, prevGame] = await Promise.all([
    t.game_scores.findOne({ userId: row.userId }, opts),
    t.game_scores.findOne({ userId: row.userId, game: row.game }, opts),
  ]);
  return {
    run: (prev?.won ? (prev.run ?? 1) : 0) + 1,
    gameRun: (prevGame?.won ? (prevGame.gameRun ?? 1) : 0) + 1,
  };
}
