import { Injectable, Logger } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { MongoServerError, type UpdateFilter } from 'mongodb';
import {
  PARTY_CODE_LENGTH,
  PARTY_INVITE_MS,
  PARTY_MAX,
  PartyAnswerRequestSchema,
  PartyInviteRequestSchema,
  PartyJoinRequestSchema,
  PartyMemberRequestSchema,
  PartyPlayRequestSchema,
  ROOM_CODE_CHARS,
  cleanRoomCode,
  hubGameTitle,
  isPartyCode,
  partySizes,
  roomGame,
  teamGame,
  type GamingParty,
  type MyParty,
  type RoomView,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { GamePartyDoc, GameRoomDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyProtectionService } from '../safety/safety-protection.service.js';
import { GameMatchService } from './game-match.service.js';
import { GamesHubService } from './games-hub.service.js';
import { MatchOnline } from './match-online.js';
import { MatchPeople } from './match-people.js';

type Who = Pick<TenantContext, 'tenantId' | 'userId'>;
/** Invitations of one party that wait for an answer. */
const ASKED_MAX = 12;
/** A no counts for this long in this party. */
const NO_MS = 3_600_000;

/** An account goes for good: out of its party, and no invitation is left. */
export async function forgetParties(t: ReturnType<TenantDb['for']>, userId: string) {
  // The last one closes it; nobody is left in the others who can't answer.
  await t.game_parties.deleteMany({ members: [userId] } as never);
  await t.game_parties.updateMany(
    { members: userId } as never,
    { $pull: { members: userId } } as never,
  );
  await t.game_parties.updateMany(
    { $or: [{ 'invited.userId': userId }, { 'invited.by': userId }] } as never,
    { $pull: { invited: { $or: [{ userId }, { by: userId }] } } } as never,
  );
}

/**
 * Gaming Party (docs/multiplayer.md → Gaming Party): people who stay together from one game to the
 * next. One party per person, which the database itself guarantees; the first member leads.
 */
@Injectable()
export class GamePartyService {
  private readonly log = new Logger('GameParty');

  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly match: GameMatchService,
    private readonly online: MatchOnline,
    private readonly people: MatchPeople,
    private readonly protection: SafetyProtectionService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
  ) {}

  private col(tenantId: string) {
    return this.db.for(tenantId).game_parties;
  }
  private of(who: Who): Promise<GamePartyDoc | null> {
    return this.col(who.tenantId).findOne({ members: who.userId } as never);
  }
  private open(p: GamePartyDoc) {
    return p.invited.filter((i) => !i.declined && Date.now() - i.at.getTime() < PARTY_INVITE_MS);
  }

  // ---------------------------------------------------------------- what you see

  async mine(ctx: Who): Promise<MyParty> {
    const none: MyParty = { party: null, invites: [], serverNow: Date.now() };
    let p = await this.of(ctx);
    if (!(await this.people.sections(ctx.tenantId, ctx.userId)).length) {
      if (p) await this.out(ctx.tenantId, p, ctx.userId);
      return none;
    }
    const blocked = await this.people.blocked(ctx.tenantId, ctx.userId);
    if (p) p = await this.apart(ctx, p, blocked);
    const asked = (
      await this.col(ctx.tenantId)
        .find({ 'invited.userId': ctx.userId } as never, { limit: 20 })
        .toArray()
    ).filter(
      (x) =>
        !x.members.includes(ctx.userId) &&
        this.open(x).some((i) => i.userId === ctx.userId) &&
        !x.members.some((u) => blocked.includes(u)),
    );
    const by = (x: GamePartyDoc) => x.invited.find((i) => i.userId === ctx.userId)!;
    const cards = await this.people.cards(
      ctx.tenantId,
      asked.map((x) => by(x).by),
      null,
    );
    return {
      party: p ? await this.view(ctx, p) : null,
      invites: asked.map((x) => {
        const c = cards.get(by(x).by)!;
        return {
          id: x._id,
          from: { name: c.name, avatar: c.avatar },
          size: x.members.length,
          expiresAt: by(x).at.getTime() + PARTY_INVITE_MS,
        };
      }),
      serverNow: Date.now(),
    };
  }

  private async view(ctx: Who, p: GamePartyDoc): Promise<GamingParty> {
    const asked = this.open(p).map((i) => i.userId);
    const all = [...p.members, ...asked];
    const [cards, now, room] = await Promise.all([
      this.people.cards(ctx.tenantId, all, null),
      this.online.look(ctx.tenantId, p.members),
      p.roomId ? this.db.for(ctx.tenantId).game_rooms.findOne({ _id: p.roomId }) : null,
      this.online.keep(ctx, all),
    ]);
    const one = (u: string) => {
      const c = cards.get(u)!;
      return {
        key: this.games.mask.id(ctx.userId, u),
        name: c.name,
        avatar: c.avatar,
      };
    };
    const live = room && (room.status === 'lobby' || room.status === 'active') ? room : null;
    return {
      id: p._id,
      code: p.code,
      members: p.members.map((u) => {
        const s = now.find((x) => x.userId === u);
        return {
          ...one(u),
          me: u === ctx.userId,
          leader: u === p.members[0],
          state: s?.state ?? 'offline',
          game: s?.game ?? null,
        };
      }),
      invited: asked.map(one),
      room: live
        ? {
            roomId: live._id,
            game: live.game,
            status: live.status as 'lobby' | 'active',
            joined: this.match.inRoom(live, ctx.userId),
            players: live.members.filter((m) => m.status === 'joined').length,
            max: live.max,
          }
        : null,
    };
  }

  /** Tells these people how it looks now, each with their own view. */
  private async tell(tenantId: string, users: string[]) {
    await Promise.all(
      [...new Set(users)].map(async (userId) =>
        this.realtime.toUser(
          tenantId,
          userId,
          'game-match:party',
          await this.mine({ tenantId, userId }),
        ),
      ),
    ).catch((e) => this.log.warn(`tell: ${String(e)}`));
  }

  /** Two who blocked each other don't stay in one party: the one who came later goes. */
  private async apart(ctx: Who, p: GamePartyDoc, blocked: string[]): Promise<GamePartyDoc | null> {
    const at = p.members.indexOf(ctx.userId);
    const off = p.members.filter((u) => blocked.includes(u));
    if (!off.length) return p;
    if (off.some((u) => p.members.indexOf(u) < at)) {
      await this.out(ctx.tenantId, p, ctx.userId);
      return null;
    }
    for (const u of off) await this.out(ctx.tenantId, p, u);
    return this.of(ctx);
  }

  // ---------------------------------------------------------------- together

  private async assertOpen(ctx: TenantContext) {
    await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
    await this.people.assertMayMeet(ctx);
  }

  /** Your party; a new one when you have none. */
  async create(ctx: TenantContext): Promise<MyParty> {
    await this.assertOpen(ctx);
    if (!(await this.of(ctx))) {
      await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
      await this.make(ctx);
    }
    return this.mine(ctx);
  }

  private async make(ctx: Who): Promise<GamePartyDoc> {
    for (let i = 0; i < 6; i++) {
      try {
        return await this.col(ctx.tenantId).insertOne({
          code: Array.from(
            { length: PARTY_CODE_LENGTH },
            () => ROOM_CODE_CHARS[randomInt(ROOM_CODE_CHARS.length)],
          ).join(''),
          members: [ctx.userId],
          invited: [],
          roomId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        // The code is taken, or it was pressed twice.
        const mine = await this.of(ctx);
        if (mine) return mine;
      }
    }
    throw new AppError('CONFLICT', 'Try again');
  }

  /** Asks somebody into your party; it is made with the first invitation. */
  async invite(ctx: TenantContext, body: unknown): Promise<MyParty> {
    const req = parse(PartyInviteRequestSchema, body);
    await this.assertOpen(ctx);
    await this.rateLimit.consume('game_challenge', `${ctx.tenantId}:${ctx.userId}`);
    const them = 'key' in req ? await this.online.real(ctx, req.key) : req.userId;
    if (!them || them === ctx.userId) throw notFound('Player');
    const known = (await this.online.knownOf(ctx, [them])).has(them);
    // By their account only who already knows them.
    if (!('key' in req) && !known) throw notFound('Player');
    const [target] = await this.online.look(ctx.tenantId, [them]);
    if (!target || !(await this.people.mayMeet(ctx.tenantId, ctx.userId, them)))
      throw notFound('Player');
    if (
      !target.available ||
      target.invites === 'nobody' ||
      (target.invites === 'connections' && !known)
    )
      throw new AppError('CONFLICT', 'This player isn’t taking invitations now');
    const p = (await this.of(ctx)) ?? (await this.make(ctx));
    if (p.members.includes(them))
      throw new AppError('CONFLICT', 'This player is already in your party');
    if (p.members.length >= PARTY_MAX)
      throw new AppError('CONFLICT', `A party has ${PARTY_MAX} players at most`);
    if (!(await this.fits(ctx.tenantId, them, p)))
      throw new AppError('CONFLICT', 'This player can’t join your party');
    const old = p.invited.find((i) => i.userId === them);
    const since = old ? Date.now() - old.at.getTime() : Infinity;
    if (old?.declined && since < NO_MS)
      throw new AppError('CONFLICT', 'This player said no a while ago. Ask again later');
    if (old && !old.declined && since < PARTY_INVITE_MS) return this.mine(ctx);
    if (this.open(p).length >= ASKED_MAX)
      throw new AppError('CONFLICT', 'Wait for an answer to the invitations you sent');
    const now = new Date();
    await this.col(ctx.tenantId).updateOne(
      { _id: p._id },
      {
        $set: {
          invited: [
            ...p.invited.filter(
              (i) => i.userId !== them && now.getTime() - i.at.getTime() < PARTY_INVITE_MS,
            ),
            { userId: them, by: ctx.userId, at: now, declined: false },
          ],
          updatedAt: now,
        },
      },
    );
    await this.tell(ctx.tenantId, [...p.members, them]);
    if (target.state === 'offline') {
      const card = (await this.people.cards(ctx.tenantId, [ctx.userId], null)).get(ctx.userId)!;
      await this.notifications
        .notifyGame(ctx.tenantId, [them], {
          kind: 'game_waiting',
          roomId: `party:${p._id}`,
          actorId: 'sampconnect',
          actorName: card.name,
          title: `🎉 ${card.name} invites you to a Gaming Party`,
          preview: 'Tap to see it in Games',
        })
        .catch((e) => this.log.warn(`notify ${p._id}: ${String(e)}`));
    }
    return this.mine(ctx);
  }

  /** May this person be with everybody who is in it? */
  private async fits(tenantId: string, userId: string, p: GamePartyDoc): Promise<boolean> {
    for (const u of p.members)
      if (u !== userId && !(await this.people.mayMeet(tenantId, userId, u))) return false;
    return true;
  }

  async answer(ctx: TenantContext, body: unknown): Promise<MyParty> {
    const req = parse(PartyAnswerRequestSchema, body);
    await this.assertOpen(ctx);
    const p = await this.col(ctx.tenantId).findOne({
      _id: req.id,
      'invited.userId': ctx.userId,
    } as never);
    const ask = p && this.open(p).find((i) => i.userId === ctx.userId);
    if (!p || !ask) throw new AppError('CONFLICT', 'This invitation is over');
    if (req.action === 'accept') return this.into(ctx, p);
    await this.col(ctx.tenantId).updateOne(
      { _id: p._id, 'invited.userId': ctx.userId } as never,
      { $set: { 'invited.$.declined': true, 'invited.$.at': new Date() } } as never,
    );
    await this.done(ctx.tenantId, p, ctx.userId, 'Declined');
    if (req.action === 'block') await this.protection.block(ctx, ask.by);
    await this.tell(ctx.tenantId, p.members);
    return this.mine(ctx);
  }

  async join(ctx: TenantContext, body: unknown): Promise<MyParty> {
    const code = cleanRoomCode(parse(PartyJoinRequestSchema, body).code);
    await this.rateLimit.consume('game_match_code', `${ctx.tenantId}:${ctx.userId}`);
    await this.assertOpen(ctx);
    const p = isPartyCode(code) ? await this.col(ctx.tenantId).findOne({ code }) : null;
    if (!p) throw new AppError('NOT_FOUND', 'No party has this code. Check it and try again');
    if (p.members.includes(ctx.userId)) return this.mine(ctx);
    return this.into(ctx, p);
  }

  private async into(ctx: TenantContext, p: GamePartyDoc): Promise<MyParty> {
    // Not told why: a block stays private.
    if (!(await this.fits(ctx.tenantId, ctx.userId, p)))
      throw new AppError('NOT_FOUND', 'This party is not open any more');
    const before = await this.of(ctx);
    if (before && before._id !== p._id) {
      if (before.members.length > 1)
        throw new AppError('CONFLICT', 'Leave your party first, then join this one');
      await this.out(ctx.tenantId, before, ctx.userId);
    }
    let r: GamePartyDoc | null;
    try {
      r = await this.col(ctx.tenantId).findOneAndUpdate(
        {
          _id: p._id,
          members: { $ne: ctx.userId },
          [`members.${PARTY_MAX - 1}`]: { $exists: false },
        } as never,
        {
          $push: { members: ctx.userId },
          $pull: { invited: { userId: ctx.userId } },
          $set: { updatedAt: new Date() },
        } as never,
        { returnDocument: 'after' },
      );
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError('CONFLICT', 'You are in another party already');
      throw e;
    }
    if (!r) {
      const now = await this.of(ctx);
      if (now?._id === p._id) return this.mine(ctx);
      throw new AppError('CONFLICT', 'This party is full or over');
    }
    await this.done(ctx.tenantId, r, ctx.userId, 'Joined');
    await this.tell(ctx.tenantId, r.members);
    return this.mine(ctx);
  }

  async leave(ctx: TenantContext): Promise<MyParty> {
    const p = await this.of(ctx);
    if (p) await this.out(ctx.tenantId, p, ctx.userId);
    return this.mine(ctx);
  }

  /** The leader takes somebody out (also an invitation back), or hands the party over. */
  async member(ctx: TenantContext, body: unknown): Promise<MyParty> {
    const req = parse(PartyMemberRequestSchema, body);
    await this.assertOpen(ctx);
    const p = await this.of(ctx);
    const them = await this.online.real(ctx, req.key);
    if (!p || !them || them === ctx.userId) throw notFound('Player');
    if (p.members[0] !== ctx.userId) throw forbidden('Only the leader of the party can do that');
    if (req.action === 'remove') {
      if (p.members.includes(them)) await this.out(ctx.tenantId, p, them);
      else {
        await this.col(ctx.tenantId).updateOne({ _id: p._id }, {
          $pull: { invited: { userId: them } },
        } as never);
        await this.done(ctx.tenantId, p, them, 'Cancelled');
        await this.tell(ctx.tenantId, [...p.members, them]);
      }
    } else {
      if (!p.members.includes(them)) throw notFound('Player');
      await this.col(ctx.tenantId).updateOne(
        // Only while it is still this list: nobody gets lost.
        { _id: p._id, members: p.members } as never,
        { $set: { members: [them, ...p.members.filter((u) => u !== them)] } } as never,
      );
      await this.tell(ctx.tenantId, p.members);
    }
    return this.mine(ctx);
  }

  /** Out of the party; the last one closes it. */
  private async out(tenantId: string, p: GamePartyDoc, userId: string) {
    const r = await this.col(tenantId).findOneAndUpdate(
      { _id: p._id, members: userId, 'members.1': { $exists: true } } as never,
      {
        $pull: { members: userId },
        $set: { updatedAt: new Date() },
      } as UpdateFilter<GamePartyDoc> as never,
      { returnDocument: 'after' },
    );
    if (!r) await this.col(tenantId).deleteMany({ _id: p._id, members: [userId] } as never);
    await this.tell(tenantId, [
      ...(r?.members ?? []),
      userId,
      ...(r ? [] : this.open(p).map((i) => i.userId)),
    ]);
  }

  private async done(tenantId: string, p: GamePartyDoc, userId: string, label: string) {
    await this.notifications
      .markGameDone(tenantId, `party:${p._id}`, [userId], label)
      .catch((e) => this.log.warn(`done ${p._id}: ${String(e)}`));
  }

  // ---------------------------------------------------------------- playing

  /** The leader opens a room; everybody in the party hears about it and joins with one press. */
  async play(ctx: TenantContext, body: unknown): Promise<RoomView> {
    const req = parse(PartyPlayRequestSchema, body);
    await this.assertOpen(ctx);
    const p = await this.of(ctx);
    if (!p) throw new AppError('CONFLICT', 'You are not in a party');
    if (p.members[0] !== ctx.userId) throw forbidden('The leader of the party picks the game');
    if (p.members.length < 2)
      throw new AppError('CONFLICT', 'Invite somebody first: a party plays together');
    const { game } = await this.games.assertGame(ctx, req.game);
    if (
      !roomGame(game, false) ||
      !partySizes(game, p.members.length, teamGame(game)).some(
        (s) => s.size === req.size && s.teams === req.teams,
      )
    )
      throw new AppError(
        'VALIDATION_FAILED',
        `${game.title} can’t be played like that by ${p.members.length}`,
      );
    const cur = p.roomId
      ? await this.db.for(ctx.tenantId).game_rooms.findOne({ _id: p.roomId })
      : null;
    if (cur?.status === 'active' && this.match.inRoom(cur, ctx.userId))
      throw new AppError('CONFLICT', 'Finish your game first');
    const room = await this.match.open(ctx, {
      clientId: req.clientId,
      game: game.id,
      mode: req.teams ? 'teams' : req.size === 2 ? 'two' : 'group',
      maxPlayers: req.size,
      ...(req.difficulty ? { difficulty: req.difficulty } : {}),
    });
    await this.col(ctx.tenantId).updateOne(
      { _id: p._id },
      { $set: { roomId: room.roomId, updatedAt: new Date() } },
    );
    await this.tell(ctx.tenantId, p.members);
    void this.call(ctx, p, room.roomId, hubGameTitle(game.id));
    return room;
  }

  /** Who has the app closed gets a notification. */
  private async call(ctx: TenantContext, p: GamePartyDoc, roomId: string, title: string) {
    try {
      const here = await this.online.look(ctx.tenantId, p.members);
      const away = p.members.filter(
        (u) => u !== ctx.userId && here.find((x) => x.userId === u)?.state === 'offline',
      );
      if (!away.length) return;
      const card = (await this.people.cards(ctx.tenantId, [ctx.userId], null)).get(ctx.userId)!;
      await this.notifications.notifyGame(ctx.tenantId, away, {
        kind: 'game_waiting',
        roomId: `party:${p._id}`,
        actorId: 'sampconnect',
        actorName: card.name,
        title: `🎮 Your party plays ${title}`,
        preview: `${card.name} opened a room: tap to join`,
      });
    } catch (e) {
      this.log.warn(`call ${roomId}: ${String(e)}`);
    }
  }

  /** Into the room your party plays in. */
  async enter(ctx: TenantContext): Promise<RoomView> {
    await this.assertOpen(ctx);
    const p = await this.of(ctx);
    const room = p?.roomId
      ? ((await this.db
          .for(ctx.tenantId)
          .game_rooms.findOne({ _id: p.roomId })) as GameRoomDoc | null)
      : null;
    if (!p || !room || !['lobby', 'active'].includes(room.status))
      throw new AppError('CONFLICT', 'Your party is not in a game now');
    if (this.match.inRoom(room, ctx.userId)) return this.games.view(room, ctx.userId);
    const doc = await this.match.enter(ctx, room);
    await this.tell(ctx.tenantId, p.members);
    return this.games.view(doc, ctx.userId);
  }
}
