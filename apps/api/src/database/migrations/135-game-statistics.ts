import type { AnyBulkWriteOperation, Document } from 'mongodb';
import type { Migration } from './runner.js';

/**
 * Correct game statistics (docs/games-hub.md → Statistics). Every score row gets one `outcome`
 * (win, loss, draw or left) and the older flags are put right:
 * - a tie at the top was stored as a win and a draw at once, and as a draw for people who lost;
 * - leaving a match others finished wasn't counted at all;
 * then the win runs (all games, and per game) are worked out again in order. Points already
 * earned don't change. Safe to run twice.
 */
export const gameStatisticsMigration: Migration = {
  id: '135-game-statistics',
  async up(db) {
    const col = db.collection('game_scores');
    // Rooms that ended level: everyone in them who isn't one of the tied winners lost.
    const tied = new Set<string>();
    for await (const r of col.find(
      { won: true, draw: true },
      { projection: { tenantId: 1, sourceId: 1 } },
    ))
      tied.add(`${r.tenantId}:${r.sourceId}`);
    let ops: AnyBulkWriteOperation<Document>[] = [];
    const flush = async () => {
      if (ops.length) await col.bulkWrite(ops, { ordered: false });
      ops = [];
    };
    let who = '';
    let run = 0;
    let games = new Map<string, number>();
    const rows = col
      .find(
        {},
        {
          projection: {
            tenantId: 1,
            userId: 1,
            game: 1,
            mode: 1,
            won: 1,
            draw: 1,
            lost: 1,
            outcome: 1,
            score: 1,
            points: 1,
            summary: 1,
            sourceId: 1,
          },
        },
      )
      .sort({ tenantId: 1, userId: 1, at: 1 })
      .allowDiskUse();
    for await (const r of rows) {
      const key = `${r.tenantId}:${r.userId}`;
      if (key !== who) {
        who = key;
        run = 0;
        games = new Map();
      }
      const people = ['two', 'group', 'teams'].includes(r.mode as string);
      const outcome: string =
        (r.outcome as string | undefined) ??
        (r.summary === 'no moves for a week' && people
          ? 'left'
          : r.draw && !r.won && tied.has(`${r.tenantId}:${r.sourceId}`)
            ? 'loss'
            : r.draw
              ? 'draw'
              : r.won
                ? 'win'
                : people
                  ? r.lost === false && r.summary === 'a player was removed'
                    ? 'left'
                    : 'loss'
                  : r.lost === false || (r.lost === undefined && !r.score && !r.points)
                    ? 'left'
                    : 'loss');
      const won = outcome === 'win';
      run = won ? run + 1 : 0;
      const gameRun = won ? (games.get(r.game as string) ?? 0) + 1 : 0;
      games.set(r.game as string, gameRun);
      ops.push({
        updateOne: {
          filter: { _id: r._id },
          update: {
            $set: {
              outcome,
              won,
              draw: outcome === 'draw',
              lost: outcome === 'loss',
              run,
              gameRun,
            },
          },
        },
      });
      if (ops.length >= 1000) await flush();
    }
    await flush();
    // Solo games given up in the last month (older ones are gone) start the "Left early" count.
    if (await db.collection('game_prefs').findOne({ leftEarly: { $exists: true } })) return;
    const left = await db
      .collection('game_solo')
      .aggregate<{ _id: { t: string; u: string; m: string; g: string }; n: number }>([
        { $match: { status: 'abandoned', result: { $ne: null } } },
        {
          $group: {
            _id: { t: '$tenantId', u: '$userId', m: '$mode', g: '$game' },
            n: { $sum: 1 },
          },
        },
      ])
      .toArray();
    for (const x of left)
      await db
        .collection('game_prefs')
        .updateOne(
          { tenantId: x._id.t, userId: x._id.u },
          { $set: { [`leftEarly.${x._id.m}.${x._id.g}`]: x.n } },
        );
  },
};
