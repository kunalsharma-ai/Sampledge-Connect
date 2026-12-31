import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Filter } from 'mongodb';
import {
  AnswerChallengeRequestSchema,
  CHALLENGE_AWAY_MS,
  ChallengeRequestSchema,
  MUTE_CHALLENGES_S,
  hubGameTitle,
  matchableGame,
  type GameChallenge,
  type MyChallenges,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { GameChallengeDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PresenceService } from '../presence/presence.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { SafetyProtectionService } from '../safety/safety-protection.service.js';
import { GameMatchService } from './game-match.service.js';
import { GamesHubService } from './games-hub.service.js';
import { MatchOnline } from './match-online.js';
import { MatchPeople } from './match-people.js';

const SWEEP_MS = 5_000;
/** An answered challenge is still shown this long, so both screens can say what happened. */
const SHOW_MS = 20_000;
/** An accepted one brings the one who asked into the match for as long as it can go on. */
const JOIN_MS = 10 * 60_000;
/** A page that is just being loaded again is not "gone". */
const BACK_MS = 4_000;
/** Open challenges one person can have in front of them. */
const PILE = 5;
/** Asked this often within the hour without a yes: enough. */
const TRIES = 3;

/**
 * Challenges (docs/multiplayer.md → Challenges): one player asks another one from the list for a
 * game. No connection is needed. Yes starts the game at once; no answer in time ends it.
 */
@Injectable()
export class GameChallengeService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('GameChallenge');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly match: GameMatchService,
    private readonly online: MatchOnline,
    private readonly people: MatchPeople,
    private readonly presence: PresenceService,
    private readonly protection: SafetyProtectionService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweep() directly
    this.timer = setInterval(
      () => void runJob('games-challenges.sweep', () => this.sweep()),
      SWEEP_MS,
    );
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  async mine(ctx: Pick<TenantContext, 'tenantId' | 'userId'>): Promise<MyChallenges> {
    const now = new Date();
    const rows = await this.db
      .for(ctx.tenantId)
      .game_challenges.find(
        {
          users: ctx.userId,
          $or: [
            { status: { $in: ['open', 'starting'] }, expiresAt: { $gt: now } },
            { answeredAt: { $gt: new Date(now.getTime() - SHOW_MS) } },
            { status: 'accepted', answeredAt: { $gt: new Date(now.getTime() - JOIN_MS) } },
          ],
        } as never,
        { sort: { createdAt: -1 }, limit: 20 },
      )
      .toArray();
    const ids = rows.filter((c) => c.status === 'accepted' && c.roomId).map((c) => c.roomId!);
    const open = new Set(
      (ids.length
        ? await this.db
            .for(ctx.tenantId)
            .game_rooms.find(
              {
                _id: { $in: ids },
                members: { $elemMatch: { userId: ctx.userId, status: 'joined' } },
                $or: [
                  { status: 'active' },
                  { status: 'lobby', deadlineAt: { $gt: now.getTime() } },
                ],
              } as never,
              { projection: { _id: 1 } },
            )
            .toArray()
        : []
      ).map((r) => r._id),
    );
    // An older yes matters while its match can be gone into, and to the one who asked: back from a
    // lost connection they are told that the match did not start.
    const shown = rows.filter(
      (c) =>
        c.status !== 'accepted' ||
        c.users[0] === ctx.userId ||
        open.has(c.roomId ?? '') ||
        now.getTime() - (c.answeredAt?.getTime() ?? 0) < SHOW_MS,
    );
    const cards = await Promise.all(
      shown.map(async (c) => {
        const them = c.users.find((u) => u !== ctx.userId)!;
        return (await this.people.cards(ctx.tenantId, [them], c.game)).get(them)!;
      }),
    );
    return {
      challenges: shown.map((c, i): GameChallenge => ({
        id: c._id,
        game: c.game,
        mine: c.users[0] === ctx.userId,
        status: c.status === 'starting' ? 'open' : c.status,
        them: cards[i]!,
        createdAt: c.createdAt.getTime(),
        expiresAt: c.expiresAt.getTime(),
        roomId: c.roomId,
        ...(c.status === 'accepted' ? { live: !!c.roomId && open.has(c.roomId) } : {}),
      })),
      serverNow: now.getTime(),
    };
  }

  private async tell(tenantId: string, users: string[]) {
    for (const userId of new Set(users))
      this.realtime.toUser(
        tenantId,
        userId,
        'game-match:challenges',
        await this.mine({ tenantId, userId }),
      );
  }

  async send(ctx: TenantContext, body: unknown): Promise<MyChallenges> {
    const req = parse(ChallengeRequestSchema, body);
    await this.rateLimit.consume('game_challenge', `${ctx.tenantId}:${ctx.userId}`);
    await this.people.assertMayMeet(ctx, req.game);
    const { settings, game } = await this.games.assertGame(ctx, req.game);
    if (!matchableGame(game))
      throw new AppError(
        'VALIDATION_FAILED',
        `${game.title} is played with people you know, or with a room code`,
      );
    const them = await this.online.real(ctx, req.key);
    if (!them || them === ctx.userId) throw notFound('Player');
    const t = this.db.for(ctx.tenantId);
    const [me, target] = await Promise.all([
      this.online.look(ctx.tenantId, [ctx.userId]),
      this.online.look(ctx.tenantId, [them]),
    ]);
    const p = target[0];
    // Hidden or blocked: the same answer as for somebody who isn't there.
    if (!p || (await this.people.blocked(ctx.tenantId, ctx.userId)).includes(them))
      throw notFound('Player');
    if (me[0]?.state === 'playing')
      throw new AppError('CONFLICT', 'Finish your game first, then challenge somebody');
    if (!this.online.takes(p, (await this.online.knownOf(ctx, [them])).has(them)))
      throw new AppError(
        'CONFLICT',
        p.state === 'playing'
          ? 'This player is in a game now. Try again in a while'
          : 'This player isn’t taking challenges now',
      );
    if (
      !(await this.people.mayPair(ctx.tenantId, ctx.userId, them, game.id)) ||
      !(await this.people.mayPlay(ctx.tenantId, [ctx.userId, them], game.id))
    )
      throw new AppError('CONFLICT', `${game.title} isn’t open for the two of you`);
    // Both asked each other for the same game: that is a yes.
    const theirs = await t.game_challenges.findOne({
      users: [them, ctx.userId],
      game: game.id,
      status: 'open',
      expiresAt: { $gt: new Date() },
    } as never);
    if (theirs) return this.accept(ctx, theirs as GameChallengeDoc);
    const now = Date.now();
    const [waiting, tried] = await Promise.all([
      t.game_challenges.countDocuments({
        'users.1': them,
        status: 'open',
        expiresAt: { $gt: new Date() },
      } as never),
      t.game_challenges.countDocuments({
        users: [ctx.userId, them],
        status: { $in: ['declined', 'expired'] },
        createdAt: { $gt: new Date(now - MUTE_CHALLENGES_S * 1000) },
      } as never),
    ]);
    if (tried >= TRIES)
      throw new AppError(
        'CONFLICT',
        'You asked this player a few times already. Try somebody else for now',
      );
    if (waiting >= PILE)
      throw new AppError('CONFLICT', 'This player has many challenges now. Try again in a minute');
    // One question at a time: a new one takes the place of the last.
    await this.end(ctx.tenantId, { 'users.0': ctx.userId, status: 'open' } as never, 'cancelled');
    const away = p.state === 'offline';
    const doc = await t.game_challenges.insertOne({
      users: [ctx.userId, them],
      game: game.id,
      difficulty: req.difficulty ?? null,
      status: 'open',
      roomId: null,
      expiresAt: new Date(now + (away ? CHALLENGE_AWAY_MS : settings.challengeSeconds * 1000)),
      createdAt: new Date(now),
      answeredAt: null,
    });
    await this.tell(ctx.tenantId, doc.users);
    if (away) {
      const card = (await this.people.cards(ctx.tenantId, [ctx.userId], null)).get(ctx.userId)!;
      await this.notifications
        .notifyGame(ctx.tenantId, [them], {
          kind: 'game_waiting',
          roomId: `challenge:${doc._id}`,
          actorId: 'sampconnect',
          actorName: card.name,
          title: `⚔️ ${card.name} challenges you`,
          preview: `${hubGameTitle(game.id)}: tap to answer in the next 10 minutes`,
        })
        .catch((e) => this.log.warn(`notify ${doc._id}: ${String(e)}`));
    } else {
      // They are here, maybe in another tab: the card is on the screen already, this is heard outside it.
      const card = (await this.people.cards(ctx.tenantId, [ctx.userId], null)).get(ctx.userId)!;
      const id = `challenge:${doc._id}`;
      void this.notifications
        .pushToUsers(
          ctx.tenantId,
          [them],
          `⚔️ ${card.name} challenges you`,
          `${hubGameTitle(game.id)}: tap to answer`,
          { type: 'game', kind: 'game_waiting', messageId: id, roomId: id },
          { category: 'games' },
        )
        .catch((e) => this.log.warn(`push ${doc._id}: ${String(e)}`));
    }
    return this.mine(ctx);
  }

  async answer(ctx: TenantContext, body: unknown): Promise<MyChallenges> {
    const req = parse(AnswerChallengeRequestSchema, body);
    await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    const c = await t.game_challenges.findOne({ _id: req.id, users: ctx.userId } as never);
    if (!c) throw notFound('Challenge');
    const asked = c.users[1] === ctx.userId;
    if (req.action === 'block') {
      if (!asked) throw forbidden('That isn’t possible here');
      await this.end(ctx.tenantId, { _id: c._id, status: 'open' } as never, 'declined');
      await this.protection.block(ctx, c.users[0]);
      return this.mine(ctx);
    }
    if (req.action === 'accept') {
      if (!asked) throw forbidden('The other player has to accept');
      return this.accept(ctx, c as GameChallengeDoc);
    }
    if ((req.action === 'cancel') === asked) throw forbidden('That isn’t possible here');
    await this.end(
      ctx.tenantId,
      { _id: c._id, status: 'open' } as never,
      asked ? 'declined' : 'cancelled',
    );
    return this.mine(ctx);
  }

  private async accept(ctx: TenantContext, c: GameChallengeDoc): Promise<MyChallenges> {
    const t = this.db.for(ctx.tenantId);
    await this.people.assertMayMeet(ctx, c.game);
    if (c.status === 'accepted' || (await this.starting(ctx.tenantId, c._id)))
      return this.mine(ctx);
    // Neither of them can start two games in the same moment.
    const locks = [...c.users].sort().map((u) => `gm:start:${ctx.tenantId}:${u}`);
    const got: string[] = [];
    try {
      for (const k of locks) {
        if ((await this.redis.set(k, c._id, 'PX', 15_000, 'NX')) !== 'OK') {
          // The same yes pressed twice, or on two devices: one match, and both go into it.
          if (await this.starting(ctx.tenantId, c._id, (await this.redis.get(k)) === c._id))
            return this.mine(ctx);
          throw new AppError('CONFLICT', 'One of you is just starting another game');
        }
        got.push(k);
      }
      const now = await this.online.look(ctx.tenantId, c.users);
      if (now.some((p) => p.state === 'playing'))
        throw new AppError('CONFLICT', 'One of you is in another game now');
      if (!(await this.there(ctx.tenantId, c.users[0]))) {
        await this.end(ctx.tenantId, { _id: c._id, status: 'open' } as never, 'expired');
        throw new AppError('CONFLICT', 'The other player has left. Challenge them again later');
      }
      const game = (await this.people.mayPair(ctx.tenantId, c.users[0], c.users[1], c.game))
        ? await this.people.mayPlay(ctx.tenantId, c.users, c.game)
        : null;
      if (!game) {
        await this.end(ctx.tenantId, { _id: c._id, status: 'open' } as never, 'cancelled');
        throw new AppError('CONFLICT', 'This game isn’t open for the two of you any more');
      }
      const mine = await t.game_challenges.updateOne(
        { _id: c._id, status: 'open', expiresAt: { $gt: new Date() } },
        { $set: { status: 'starting' } },
      );
      if (!mine.modifiedCount) {
        if (await this.starting(ctx.tenantId, c._id)) return this.mine(ctx);
        throw new AppError('CONFLICT', 'This challenge is over');
      }
      try {
        // They found each other: nobody else is looked for any more.
        for (const userId of c.users) await this.match.stop(ctx.tenantId, userId);
        const room = await this.match.start(ctx.tenantId, c.users, game, `challenge:${c._id}`, {
          ...(c.difficulty ? { difficulty: c.difficulty } : {}),
        });
        await t.game_challenges.updateOne(
          { _id: c._id },
          { $set: { status: 'accepted', roomId: room._id, answeredAt: new Date() } },
        );
      } catch (e) {
        await t.game_challenges.updateOne(
          { _id: c._id, status: 'starting' },
          { $set: { status: 'cancelled', answeredAt: new Date() } },
        );
        await this.tell(ctx.tenantId, c.users);
        throw e;
      }
    } finally {
      if (got.length) await this.redis.del(...got).catch(() => undefined);
    }
    await this.done(ctx.tenantId, c, 'Accepted');
    // What the two had asked others is over; who asked them hears that they play now.
    await this.end(ctx.tenantId, { users: { $in: c.users }, status: 'open' } as never, 'cancelled');
    await this.tell(ctx.tenantId, c.users);
    return this.mine(ctx);
  }

  /** Somebody said yes to it already: waits until its match is there. */
  private async starting(tenantId: string, id: string, sure = false): Promise<boolean> {
    for (const end = Date.now() + 5_000; ; await new Promise((r) => setTimeout(r, 120))) {
      const c = await this.db
        .for(tenantId)
        .game_challenges.findOne({ _id: id }, { projection: { status: 1 } });
      if (c?.status === 'accepted') return true;
      const soon = c?.status === 'starting' || (sure && c?.status === 'open');
      if (!soon || Date.now() > end) return false;
    }
  }

  /** The one who asked has the app open, or is back in a moment (the page is loading again). */
  private async there(tenantId: string, userId: string): Promise<boolean> {
    for (const end = Date.now() + BACK_MS; ; await new Promise((r) => setTimeout(r, 250))) {
      if ((await this.presence.connected(tenantId, [userId])).size) return true;
      if (Date.now() > end) return false;
    }
  }

  /** Closes these open challenges and tells everybody in them. */
  private async end(
    tenantId: string,
    which: Filter<GameChallengeDoc>,
    status: 'declined' | 'cancelled' | 'expired',
  ): Promise<number> {
    const t = this.db.for(tenantId);
    const rows = await t.game_challenges.find(which, { limit: 200 }).toArray();
    let n = 0;
    for (const c of rows) {
      const r = await t.game_challenges.updateOne(
        { _id: c._id, status: 'open' },
        { $set: { status, answeredAt: new Date() } },
      );
      if (!r.modifiedCount) continue;
      n++;
      await this.done(
        tenantId,
        c as GameChallengeDoc,
        { declined: 'Declined', cancelled: 'Cancelled', expired: 'Over' }[status],
      );
      await this.tell(tenantId, c.users);
    }
    return n;
  }

  /** The notification about it stops asking. */
  private async done(tenantId: string, c: GameChallengeDoc, label: string) {
    await this.notifications
      .markGameDone(tenantId, `challenge:${c._id}`, [c.users[1]], label)
      .catch((e) => this.log.warn(`done ${c._id}: ${String(e)}`));
  }

  /** Challenges nobody answered, on one server at a time. */
  async sweep(): Promise<number> {
    if (this.cfg.NODE_ENV !== 'test') {
      const got = await this.redis.set('games:challenge:sweep', '1', 'PX', SWEEP_MS - 500, 'NX');
      if (got !== 'OK') return 0;
    }
    const due = await this.db.gameChallengesDue
      .find(
        { status: { $in: ['open'] }, expiresAt: { $lte: new Date() } },
        { projection: { tenantId: 1 }, limit: 200 },
      )
      .toArray();
    let n = 0;
    for (const c of due)
      n += await this.end(c.tenantId, { _id: c._id, status: 'open' } as never, 'expired');
    return n;
  }
}
