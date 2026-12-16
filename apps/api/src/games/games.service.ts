import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { MongoServerError } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  CreateGameRequestSchema,
  GAME_CATALOG,
  GameActionRequestSchema,
  GameMoveError,
  applyGameAction,
  gameInviteText,
  gameOf,
  gameStandings,
  newGameRecord,
  publicGame,
  type GameRecord,
  type GameStanding,
  type Message,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { MessageDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MessagesService, expiresMeta } from '../messages/messages.service.js';
import { toMessage } from '../messages/message.mapper.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { withLock } from '../redis/lock.js';

export interface ChatGames {
  /** Newest first: games waiting for players or being played, then finished ones. */
  games: Message[];
  standings: GameStanding[];
}

/**
 * Games in chats (docs/games.md). A game is a message carrying a GameRecord; every action
 * runs under the conversation lock, bumps changeSequence and broadcasts `message:updated`, so
 * moves reach every device live and offline devices catch up through sync.
 */
/** Seconds between two "your move" notifications for the same player and game. */
const TURN_PUSH_EVERY_S = 60;

@Injectable()
export class GamesService {
  private readonly log = new Logger(GamesService.name);

  constructor(
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  private async names(tenantId: string, ids: string[]): Promise<Map<string, string>> {
    const rows = await this.db
      .for(tenantId)
      .users.find({ _id: { $in: ids } }, { projection: { displayName: 1 } })
      .toArray();
    return new Map(rows.map((u) => [u._id, (u.displayName ?? '').split(' ')[0] || 'Someone']));
  }

  /** Invite the chat (or chosen people) to a game. Idempotent on clientMessageId. */
  async create(ctx: TenantContext, conversationId: string, input: unknown): Promise<Message> {
    const req = parse(CreateGameRequestSchema, input);
    const t = this.db.for(ctx.tenantId);
    const existing = await t.messages.findOne({ clientMessageId: req.clientMessageId });
    if (existing) {
      if (existing.conversationId !== conversationId || !existing.game)
        throw new AppError('CONFLICT', 'clientMessageId already used');
      return toMessage(existing);
    }
    await this.rateLimit.consume('message_send', `${ctx.tenantId}:${ctx.userId}`);
    const { conversation } = await this.conversations.authorize(
      ctx,
      conversationId,
      'message.send',
    );
    if (conversation.kind === 'personal')
      throw new AppError('VALIDATION_FAILED', 'Games need someone to play with');
    const memberIds = (
      await t.conversation_members.find({ conversationId }, { projection: { userId: 1 } }).toArray()
    ).map((m) => m.userId);

    let kind = req.kind;
    let invited: string[];
    let source: MessageDoc | null = null;
    if (req.rematchOf) {
      source = await t.messages.findOne({ _id: req.rematchOf, conversationId });
      if (!source?.game || source.deletedAt) throw notFound('Game');
      if (!source.game.players.includes(ctx.userId))
        throw forbidden('Only the players can ask for a rematch');
      if (source.game.status !== 'finished')
        throw new AppError('CONFLICT', 'Finish this game before a rematch');
      if (source.game.rematchId) {
        const again = await t.messages.findOne({ _id: source.game.rematchId });
        if (again && !again.deletedAt) return toMessage(again);
      }
      kind = source.game.kind;
      invited = source.game.players.filter((u) => u !== ctx.userId && memberIds.includes(u));
      if (!invited.length) throw new AppError('CONFLICT', 'The other players have left this chat');
    } else if (conversation.kind === 'dm') {
      invited = memberIds.filter((u) => u !== ctx.userId);
    } else {
      invited = [...new Set(req.opponents)].filter((u) => u !== ctx.userId);
      if (invited.some((u) => !memberIds.includes(u)))
        throw new AppError('VALIDATION_FAILED', 'You can only challenge people in this chat');
    }
    const info = GAME_CATALOG[kind];
    if (invited.length + 1 > info.maxPlayers)
      throw new AppError(
        'VALIDATION_FAILED',
        `${info.title} is for up to ${info.maxPlayers} players`,
      );

    const names = await this.names(ctx.tenantId, [ctx.userId, ...invited]);
    const text = gameInviteText(
      kind,
      names.get(ctx.userId) ?? 'Someone',
      invited.map((u) => names.get(u) ?? 'Someone'),
    );
    const now = new Date();
    const game: GameRecord = newGameRecord({
      kind,
      hostId: ctx.userId,
      invited,
      seed: randomInt(2 ** 31),
      now,
      rematchOf: source?._id ?? null,
    });
    let doc: MessageDoc;
    try {
      doc = await withLock(
        this.redis,
        this.messages.lockKey(ctx.tenantId, conversationId),
        async () => {
          const seq = await this.messages.nextSequence(ctx.tenantId, conversationId, true);
          return t.messages.insertOne({
            conversationId,
            clientMessageId: req.clientMessageId,
            senderId: ctx.userId,
            senderDeviceId: ctx.deviceId,
            messageType: 'text',
            // Older apps show the invite as plain text.
            content: { text, mentions: invited },
            attachmentIds: [],
            replyToMessageId: null,
            serverSequence: seq,
            changeSequence: seq,
            createdAt: now,
            editedAt: null,
            deletedAt: null,
            metadata: expiresMeta(conversation.disappearingSeconds),
            game,
          });
        },
      );
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const winner = await t.messages.findOne({ clientMessageId: req.clientMessageId });
        if (winner?.game) return toMessage(winner);
      }
      throw e;
    }
    const message = toMessage(doc);
    this.realtime.toConversation(ctx.tenantId, conversationId, 'message:new', message);
    if (source) await this.linkRematch(ctx, source, doc._id);
    void this.conversations
      .restoreOnNewMessage(ctx.tenantId, conversationId, ctx.userId)
      .catch((e) => this.log.warn(`archive restore failed for ${doc._id}: ${String(e)}`));
    void this.conversations
      .reviveDeletedChats(ctx.tenantId, conversationId)
      .catch((e) => this.log.warn(`deleted chat revive failed for ${doc._id}: ${String(e)}`));
    try {
      await this.notifications.onMessageCreated(ctx.tenantId, doc, null);
    } catch (e) {
      this.log.error(`notification fan-out failed for ${doc._id}: ${String(e)}`);
    }
    return message;
  }

  private async linkRematch(ctx: TenantContext, source: MessageDoc, rematchId: string) {
    const t = this.db.for(ctx.tenantId);
    const updated = await withLock(
      this.redis,
      this.messages.lockKey(ctx.tenantId, source.conversationId),
      async () => {
        const seq = await this.messages.nextSequence(ctx.tenantId, source.conversationId, false);
        return t.messages.findOneAndUpdate(
          { _id: source._id, 'game.rematchId': null },
          { $set: { 'game.rematchId': rematchId, changeSequence: seq } },
          { returnDocument: 'after' },
        );
      },
    );
    if (updated)
      this.realtime.toConversation(
        ctx.tenantId,
        source.conversationId,
        'message:updated',
        toMessage(updated),
      );
  }

  /** Join, decline, start, cancel, move or resign. */
  async act(ctx: TenantContext, messageId: string, input: unknown): Promise<Message> {
    const req = parse(GameActionRequestSchema, input);
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m?.game) throw notFound('Game');
    await this.conversations.authorize(ctx, m.conversationId, 'message.react');
    if (m.deletedAt) throw new AppError('CONFLICT', 'This game was deleted');
    const result = await withLock(
      this.redis,
      this.messages.lockKey(ctx.tenantId, m.conversationId),
      async () => {
        const cur = await t.messages.findOne({ _id: messageId });
        if (!cur?.game || cur.deletedAt) throw new AppError('CONFLICT', 'This game was deleted');
        let next: ReturnType<typeof applyGameAction>;
        try {
          next = applyGameAction(cur.game, ctx.userId, req, new Date());
        } catch (e) {
          if (e instanceof GameMoveError) throw new AppError('CONFLICT', e.message);
          throw e;
        }
        if (next.game === cur.game) return { doc: cur, events: next.events };
        const seq = await this.messages.nextSequence(ctx.tenantId, m.conversationId, false);
        const doc = await t.messages.findOneAndUpdate(
          { _id: messageId, 'game.version': cur.game.version },
          { $set: { game: next.game, changeSequence: seq } },
          { returnDocument: 'after' },
        );
        if (!doc) throw new AppError('CONFLICT', 'The game moved on. Have a look and try again');
        return { doc, events: next.events };
      },
    );
    const dto = toMessage(result.doc);
    if (!result.events.length) return dto;
    this.realtime.toConversation(ctx.tenantId, m.conversationId, 'message:updated', dto);
    void this.afterAction(ctx, result.doc, result.events).catch((e) =>
      this.log.warn(`game follow-up failed for ${messageId}: ${String(e)}`),
    );
    return dto;
  }

  private async afterAction(ctx: TenantContext, doc: MessageDoc, events: string[]) {
    const g = doc.game!;
    const info = GAME_CATALOG[g.kind];
    // Notification lifecycle: an answered invite, or a game that is over, stops being active.
    if (events.includes('joined'))
      await this.notifications.markGameDone(ctx.tenantId, doc._id, [ctx.userId], 'Accepted');
    if (events.includes('declined'))
      await this.notifications.markGameDone(ctx.tenantId, doc._id, [ctx.userId], 'Declined');
    if (events.includes('finished') || events.includes('cancelled') || g.status === 'declined')
      await this.notifications.markGameDone(
        ctx.tenantId,
        doc._id,
        null,
        events.includes('finished') ? 'Game over' : 'Cancelled',
      );
    if (events.includes('started')) {
      // Tell the other players (the host above all) that the game is on.
      const names = await this.names(ctx.tenantId, [ctx.userId]);
      const others = g.players.filter((u) => u !== ctx.userId);
      await this.notifications.notifyAbout(
        ctx.tenantId,
        {
          _id: doc._id,
          conversationId: doc.conversationId,
          senderId: ctx.userId,
          content: {
            text: `🎮 ${names.get(ctx.userId)} joined. ${info.title} is on!`,
            mentions: [],
          },
          attachments: [],
        },
        others,
        'alert',
        `${info.title}: game on`,
        { category: 'games' },
      );
    }
    // Your move: whoever is up next hears about it outside the app too (at most once a
    // minute per game, so a fast game doesn't buzz on every move).
    if (events.includes('moved') && !events.includes('finished') && g.status === 'active') {
      const next = publicGame(g).toMove.filter((u) => u !== ctx.userId);
      const due: string[] = [];
      for (const u of next) {
        const fresh = await this.redis.set(
          `game:turn-push:${ctx.tenantId}:${doc._id}:${u}`,
          '1',
          'EX',
          TURN_PUSH_EVERY_S,
          'NX',
        );
        if (fresh) due.push(u);
      }
      if (due.length) {
        const names = await this.names(ctx.tenantId, [ctx.userId]);
        await this.notifications.pushToUsers(
          ctx.tenantId,
          due,
          `Your move in ${info.title}`,
          g.lastMove?.text
            ? `${names.get(ctx.userId) ?? 'Someone'}: ${g.lastMove.text}`
            : `${names.get(ctx.userId) ?? 'Someone'} played. It’s your turn.`,
          {
            type: 'game',
            kind: 'game_turn',
            conversationId: doc.conversationId,
            messageId: doc._id,
            actorId: ctx.userId,
            tag: `game-${doc._id}`,
          },
          { category: 'games' },
        );
      }
    }
    if (events.includes('finished') && g.result) {
      const names = await this.names(ctx.tenantId, g.players);
      const name = (u: string) => names.get(u) ?? 'Someone';
      const r = g.result;
      const losers = g.players.filter((u) => !r.winners.includes(u));
      const text = r.draw
        ? `🤝 ${g.players.map(name).join(' and ')} drew at ${info.title} (${r.reason})`
        : r.winners.length
          ? `🏆 ${r.winners.map(name).join(' and ')} beat ${losers.map(name).join(', ')} at ${info.title} (${r.reason})`
          : `🎮 ${info.title} is over (${r.reason})`;
      // The result reaches the other players outside the app too (the line below doesn't push).
      void this.notifications
        .pushToUsers(
          ctx.tenantId,
          g.players.filter((u) => u !== ctx.userId),
          `${info.title}: game over`,
          text,
          {
            type: 'game',
            kind: 'game_over',
            conversationId: doc.conversationId,
            messageId: doc._id,
            actorId: ctx.userId,
            tag: `game-${doc._id}`,
          },
          { category: 'games' },
        )
        .catch((e) => this.log.warn(`game result push failed for ${doc._id}: ${String(e)}`));
      await this.messages.postSystem(ctx.tenantId, doc.conversationId, ctx.userId, text, {
        gameResult: {
          gameMessageId: doc._id,
          kind: g.kind,
          winners: r.winners,
          draw: r.draw,
          players: g.players,
          scores: r.scores,
          reason: r.reason,
          moves: g.moves,
        },
      });
    }
  }

  /** The chat's games, newest first, and who has won the most. */
  async list(ctx: TenantContext, conversationId: string): Promise<ChatGames> {
    await this.conversations.authorize(ctx, conversationId, 'conversation.read');
    const docs = await this.db
      .for(ctx.tenantId)
      .messages.find({ conversationId, game: { $exists: true }, deletedAt: null })
      .sort({ serverSequence: -1 })
      .limit(200)
      .toArray();
    const games = docs.map(toMessage);
    return {
      games: games.slice(0, 60),
      standings: gameStandings(games.map((m) => gameOf(m)!).filter(Boolean)),
    };
  }
}
