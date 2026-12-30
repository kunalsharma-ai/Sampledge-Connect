import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  AWAY_MS,
  GUEST_CHAT_KEEP,
  GuestActionRequestSchema,
  GuestJoinRequestSchema,
  GuestLinkRequestSchema,
  GuestMessageRequestSchema,
  guestGameOk,
  guestRoomView,
  isAccount,
  type GuestInvite,
  type GuestJoined,
  type GuestLinkInfo,
  type GuestRoomView,
  type RoomGuestMessage,
  type RoomView,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { GameRoomDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { GamesHubService } from './games-hub.service.js';
import { SafetyService } from '../safety/safety.service.js';

const LINK = /^([0-9a-f]{24})\.([A-Za-z0-9_-]{32})$/;
const KEY = /^([0-9a-f]{24})\.([0-9a-f]{24})\.([A-Za-z0-9_-]{32})$/;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const same = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Friends without an account in one game room (docs/game-guests.md). The host's link is
 * `<web>/g/<room>.<signature>`: an HMAC over the workspace, the room and a nonce, so it can't be
 * guessed, runs out, and a new one (or switching it off) kills the old. Joining gives the
 * browser a key of its own for that one seat; the server keeps only its hash. Neither opens
 * anything outside the room.
 */
@Injectable()
export class GameGuestsService {
  private readonly secret: Buffer;
  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly safety: SafetyService,
  ) {
    this.secret = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('game-guest-links').digest()
      : randomBytes(32);
  }

  private sign(doc: Pick<GameRoomDoc, '_id' | 'tenantId'>, nonce: string) {
    return createHmac('sha256', this.secret)
      .update(`game|${doc.tenantId}|${doc._id}|${nonce}`)
      .digest('base64url')
      .slice(0, 32);
  }

  // ---------------------------------------------------------------- host

  private async hosted(ctx: TenantContext, roomId: string): Promise<GameRoomDoc> {
    const doc = await this.db.for(ctx.tenantId).game_rooms.findOne({ _id: roomId });
    if (!doc || !doc.memberIds.includes(ctx.userId)) throw notFound('Game room');
    if (doc.hostId !== ctx.userId) throw forbidden('Only the host can share a guest link');
    return doc;
  }

  /** The room's guest link: makes one, or gives back the one it has. */
  async link(ctx: TenantContext, roomId: string, body: unknown): Promise<GuestLinkInfo> {
    const req = parse(GuestLinkRequestSchema, body ?? {});
    const doc = await this.hosted(ctx, roomId);
    const { settings, game } = await this.games.assertGame(ctx, doc.game);
    if (!settings.guestLinks) throw forbidden('Guest links are switched off in this workspace');
    if (!guestGameOk(game)) throw forbidden(`${game.title} needs an account to play`);
    if (doc.match) throw forbidden('This game has a code to share instead');
    if (doc.competition) throw forbidden('Guests can’t play in competitive matches');
    if (doc.status !== 'lobby')
      throw new AppError('CONFLICT', 'Invite guests before the game starts');
    let link = doc.guestLink;
    if (!link || req.renew || link.expiresAt <= Date.now()) {
      await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
      link = {
        nonce: randomBytes(12).toString('base64url'),
        expiresAt: Date.now() + req.hours * 3_600_000,
      };
      const next = await this.db
        .for(ctx.tenantId)
        .game_rooms.findOneAndUpdate(
          { _id: roomId },
          { $set: { guestLink: link } },
          { returnDocument: 'after' },
        );
      if (next) this.games.broadcast(ctx.tenantId, next);
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'games.guest_link_created',
        target: { type: 'game_room', id: roomId },
        metadata: { game: doc.game, expiresAt: new Date(link.expiresAt).toISOString() },
      });
    }
    const base = (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    return {
      url: `${base}/g/${roomId}.${this.sign(doc, link.nonce)}`,
      expiresAt: link.expiresAt,
      text: `Join my ${game.title} game on SampConnect. No account needed:`,
    };
  }

  /** Switches the link off. Guests already in stay until the host removes them. */
  async revoke(ctx: TenantContext, roomId: string): Promise<{ ok: true }> {
    const doc = await this.hosted(ctx, roomId);
    if (!doc.guestLink) return { ok: true };
    // The room keeps its chat; an expired link with a fresh nonce matches nothing.
    const link = { nonce: randomBytes(12).toString('base64url'), expiresAt: 0 };
    const next = await this.db
      .for(ctx.tenantId)
      .game_rooms.findOneAndUpdate(
        { _id: roomId },
        { $set: { guestLink: link } },
        { returnDocument: 'after' },
      );
    if (next) this.games.broadcast(ctx.tenantId, next);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'games.guest_link_revoked',
      target: { type: 'game_room', id: roomId },
      metadata: { game: doc.game },
    });
    return { ok: true };
  }

  /** A player with an account writes in the room's guest chat. */
  async say(ctx: TenantContext, roomId: string, body: unknown): Promise<RoomView> {
    const { text } = parse(GuestMessageRequestSchema, body);
    await this.rateLimit.consume('game_guest_chat', `${ctx.tenantId}:${ctx.userId}`);
    const doc = await this.db.for(ctx.tenantId).game_rooms.findOne({ _id: roomId });
    const me = doc?.members.find((m) => m.userId === ctx.userId && m.status === 'joined');
    if (!doc || !me) throw notFound('Game room');
    if (!doc.guestLink && !doc.members.some((m) => m.kind === 'guest'))
      throw forbidden('This room has no guests');
    const names = await this.names(doc);
    await this.post(doc, ctx.userId, names[ctx.userId] ?? 'Player', text);
    return this.games.getRoom(ctx, roomId);
  }

  private async post(doc: GameRoomDoc, by: string, name: string, text: string) {
    const msg: RoomGuestMessage = { id: newId(), by, name, text, at: new Date().toISOString() };
    const next = await this.db
      .for(doc.tenantId)
      .game_rooms.findOneAndUpdate(
        { _id: doc._id },
        { $push: { guestChat: { $each: [msg], $slice: -GUEST_CHAT_KEEP } } } as never,
        { returnDocument: 'after' },
      );
    if (next) this.games.broadcast(doc.tenantId, next);
    return next;
  }

  // ---------------------------------------------------------------- guests

  /** What a guest calls people: gaming names, or first names. Never an email, title or photo. */
  private async names(doc: GameRoomDoc): Promise<Record<string, string>> {
    const ids = doc.members.filter((m) => m.status === 'joined').map((m) => m.userId);
    const all = [...new Set([...ids, ...doc.seats, doc.hostId])];
    const names = await this.games.roomNames(doc.tenantId, doc, all);
    const gaming = await this.db
      .for(doc.tenantId)
      .game_prefs.find(
        { userId: { $in: all }, gamerKey: { $type: 'string' } },
        { projection: { userId: 1, gamerName: 1 } },
      )
      .toArray();
    for (const g of gaming) if (g.gamerName) names.set(g.userId, g.gamerName);
    return Object.fromEntries(all.map((u) => [u, names.get(u) ?? 'Player']));
  }

  private async byLink(token: string): Promise<GameRoomDoc> {
    const m = LINK.exec(token);
    const doc = m ? await this.db.gameRoomsDue.findOne({ _id: m[1]! }) : null;
    const link = doc?.guestLink;
    if (!m || !doc || !link || !same(m[2]!, this.sign(doc, link.nonce)))
      throw notFound('Game link');
    if (link.expiresAt <= Date.now()) throw new AppError('NOT_FOUND', 'This game link has expired');
    // The game, games as a whole and guest links can be switched off at any time.
    const { settings } = await this.games.assertGame(
      { tenantId: doc.tenantId, userId: doc.hostId } as TenantContext,
      doc.game,
    );
    if (!settings.guestLinks) throw notFound('Game link');
    return doc;
  }

  async invite(token: string): Promise<GuestInvite> {
    const doc = await this.byLink(token);
    const joined = doc.members.filter((m) => m.status === 'joined').length;
    return {
      game: doc.game,
      hostName: (await this.names(doc))[doc.hostId]!,
      joined,
      max: doc.max,
      state:
        doc.status === 'active'
          ? 'started'
          : doc.status !== 'lobby'
            ? 'ended'
            : joined >= doc.max
              ? 'full'
              : 'open',
      expiresAt: doc.guestLink!.expiresAt,
    };
  }

  async join(token: string, body: unknown): Promise<GuestJoined> {
    const { name } = parse(GuestJoinRequestSchema, body);
    const doc = await this.byLink(token);
    const taken = Object.values(await this.names(doc)).map((n) => n.toLowerCase());
    if (taken.some((n) => n === name.toLowerCase() || n === `${name.toLowerCase()} (guest)`))
      throw new AppError('CONFLICT', 'Someone in this game already uses that name');
    // A room can't be flooded by joining and leaving over and over.
    if (doc.members.filter((m) => m.kind === 'guest').length >= 40)
      throw new AppError('CONFLICT', 'Too many guests have used this room. Ask for a new game');
    const guestId = newId();
    const secret = randomBytes(24).toString('base64url');
    const next = await this.games.apply(
      doc.tenantId,
      doc._id,
      guestId,
      { action: 'join' },
      false,
      { guest: { name } },
      { [`guestKeys.${guestId}`]: sha(secret) },
    );
    await this.audit.record({
      tenantId: doc.tenantId,
      actorId: null,
      action: 'games.guest_joined',
      target: { type: 'game_room', id: doc._id },
      metadata: { game: doc.game, guest: name },
    });
    return { key: `${doc._id}.${guestId}.${secret}`, room: await this.view(next!, guestId) };
  }

  /** The room and seat a guest's key opens. Removed guests are out at once. */
  private async byKey(key: string): Promise<{ doc: GameRoomDoc; me: string }> {
    const m = KEY.exec(key);
    const doc = m ? await this.db.gameRoomsDue.findOne({ _id: m[1]! }) : null;
    const hash = m && doc?.guestKeys?.[m[2]!];
    if (!m || !doc || !hash || !same(hash, sha(m[3]!))) throw notFound('Game');
    const me = doc.members.find((x) => x.userId === m[2]);
    if (me?.status === 'removed') throw forbidden('The host removed you from this game');
    if (me?.status !== 'joined' && doc.status !== 'finished')
      throw forbidden('You left this game. Open the link again to join');
    return { doc, me: m[2]! };
  }

  private async view(doc: GameRoomDoc, me: string): Promise<GuestRoomView> {
    return guestRoomView(
      this.games.view(doc, me),
      me,
      await this.names(doc),
      GameGuestsService.mark(doc),
    );
  }

  /**
   * The room for a guest's page, which asks every second or two. `known` is what the page
   * already shows: when nothing changed the answer is one small line.
   */
  async room(key: string, known?: string): Promise<GuestRoomView | { same: true; mark: string }> {
    const { doc: found, me } = await this.byKey(key);
    let doc = found;
    if (doc.deadlineAt !== null && doc.deadlineAt <= Date.now())
      doc = (await this.games.apply(doc.tenantId, doc._id, me, { action: 'tick' }, true)) ?? doc;
    await this.games.seen(doc.tenantId, doc, me);
    const mark = GameGuestsService.mark(doc);
    if (known === mark) return { same: true, mark };
    return this.view(doc, me);
  }

  /** Changes when a guest would see something new. */
  static mark(doc: GameRoomDoc): string {
    const away = doc.members.map((m) =>
      m.status === 'joined' && isAccount(m) && Date.now() - Date.parse(m.seenAt ?? '') > AWAY_MS
        ? 1
        : 0,
    );
    return `${doc.version}.${doc.guestChat?.at(-1)?.id ?? ''}.${doc.nextRoomId ?? ''}.${away.join('')}`;
  }

  async act(key: string, body: unknown): Promise<GuestRoomView> {
    const req = parse(GuestActionRequestSchema, body);
    const { doc, me } = await this.byKey(key);
    await this.rateLimit.consume('game_action', me);
    const next = await this.games.apply(doc.tenantId, doc._id, me, req, req.action === 'tick');
    return this.view(next ?? doc, me);
  }

  async chat(key: string, body: unknown): Promise<GuestRoomView> {
    const { text } = parse(GuestMessageRequestSchema, body);
    const { doc, me } = await this.byKey(key);
    await this.rateLimit.consume('game_guest_chat', me);
    await this.safety.checkGuest(doc.tenantId, 'chat_group', text);
    const name = doc.members.find((m) => m.userId === me)?.name ?? 'Guest';
    return this.view((await this.post(doc, me, `${name} (guest)`, text)) ?? doc, me);
  }
}
