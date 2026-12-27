import { randomInt } from 'node:crypto';
import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import {
  LIVE_BATTLE_ROUNDS,
  LIVE_BATTLE_ROUND_SECONDS,
  LiveAskSchema,
  LiveBattleRequestSchema,
  LivePollRequestSchema,
  LiveQuestionActionSchema,
  LiveVoteSchema,
  TRIVIA,
  liveBattleWinner,
  liveBlockedWord,
  type LiveQuestion,
  type LiveView,
} from '@sampledge/contracts';
import { MongoServerError } from 'mongodb';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { LiveBattleDoc, LiveQuestionDoc, LiveSessionDoc } from '../database/documents.js';
import { newId, type ScopedDb } from '../database/tenant-db.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { toQuestion } from './live-present.js';
import { LiveService, mutedOut } from './live.service.js';

const isTwice = (e: unknown) => e instanceof MongoServerError && e.code === 11000;

function shuffled<T>(list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
/** Brain Arena's general knowledge questions, in a new order every time. */
function battleRounds(): LiveBattleDoc['rounds'] {
  return shuffled(TRIVIA)
    .slice(0, LIVE_BATTLE_ROUNDS)
    .map((t) => {
      const options = shuffled(t.options);
      return { q: t.q, options, right: options.indexOf(t.options[t.a]!) };
    });
}

/**
 * Questions, polls, quizzes and battles of a broadcast (docs/vibelive.md). One vote each is kept
 * by a unique index, the counts are the server's, and a quiz's answer isn't sent before it closes.
 */
@Injectable()
export class LiveActivitiesService implements OnApplicationShutdown {
  private readonly log = new Logger('VibeLiveActivities');
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly live: LiveService,
    private readonly network: NetworkService,
    private readonly rateLimit: RateLimitService,
    private readonly safety: SafetyService,
  ) {
    live.hooks.tick = (net, id, now) => this.tick(net, id, now);
    live.hooks.offStage = (net, l, userId) => this.offStage(net, l, userId);
  }
  onApplicationShutdown() {
    for (const t of this.timers.values()) clearTimeout(t);
  }

  /** Does what is due then. The sweep does it too, should this server stop in between. */
  private arm(net: ScopedDb, liveId: string, at: Date) {
    const key = `${liveId}:${at.getTime()}`;
    if (this.timers.has(key)) return;
    const t = setTimeout(
      () => {
        this.timers.delete(key);
        void this.tick(net, liveId, new Date()).catch((e) =>
          this.log.warn(`timer of ${liveId}: ${String(e)}`),
        );
      },
      Math.max(0, at.getTime() - Date.now()) + 20,
    );
    t.unref();
    this.timers.set(key, t);
  }

  async tick(net: ScopedDb, liveId: string, now: Date): Promise<void> {
    const l = await net.live_sessions.findOne({ _id: liveId, state: 'live' });
    if (!l) return;
    for (const g of l.stage)
      if (g.until)
        if (g.until <= now) await this.live.offStage(net, l, g.userId);
        else this.arm(net, liveId, g.until);
    if (l.pollId) {
      const p = await net.live_polls.findOne({ _id: l.pollId, open: true });
      if (p?.endsAt)
        if (p.endsAt <= now) await this.closePoll(net, liveId, p._id);
        else this.arm(net, liveId, p.endsAt);
    }
    const b = l.battle;
    if (!b?.open) return;
    if (b.roundEndsAt && b.roundEndsAt <= now) return this.nextRound(net, liveId, b, now);
    if (!b.rounds.length && b.endsAt <= now) return this.endBattle(net, liveId, b.id);
    this.arm(net, liveId, b.roundEndsAt ?? b.endsAt);
  }

  private async assertAllowed(ctx: TenantContext, l: LiveSessionDoc) {
    const host = await this.network.requireProfile(l.hostId);
    if (!(await this.live.allowed({ ...ctx, userId: l.hostId }, host, 'live.activities')))
      throw forbidden('Polls, quizzes and battles aren’t included for this account');
  }

  /** One vote each. False when they had voted. */
  private async vote(
    net: ScopedDb,
    liveId: string,
    topic: string,
    userId: string,
    v: { choices?: number[]; choice?: string },
  ): Promise<boolean> {
    try {
      await net.live_votes.insertOne({
        liveId,
        topic,
        userId,
        choices: v.choices ?? [],
        choice: v.choice ?? null,
        at: new Date(),
      });
      return true;
    } catch (e) {
      if (!isTwice(e)) throw e;
      return false;
    }
  }
  private async watching(ctx: TenantContext, liveId: string) {
    const a = await this.live.access(ctx, liveId);
    if (a.live.state !== 'live') throw new AppError('CONFLICT', 'This broadcast isn’t on air');
    // A vote counts for somebody who is really there.
    if (!a.isHost && !a.mine?.joins) throw forbidden('Watch the broadcast first');
    await this.rateLimit.consume('live_vote', ctx.userId);
    return a;
  }

  // ─── questions ────────────────────────────────────────────────────────────

  async questions(
    ctx: TenantContext,
    liveId: string,
    sort: string | undefined,
  ): Promise<{ questions: LiveQuestion[] }> {
    const { net, live, rights } = await this.live.access(ctx, liveId);
    const manage = rights.includes('questions');
    if (live.state === 'ended' && !manage) return { questions: [] };
    const hidden = manage ? [] : [...(await this.network.hiddenFor(ctx.userId))];
    const rows = await net.live_questions
      .find(
        {
          liveId,
          ...(manage ? {} : { state: { $ne: 'hidden' }, userId: { $nin: hidden } }),
        } as never,
        { sort: sort === 'new' ? { _id: -1 } : { votes: -1, _id: 1 }, limit: 200 },
      )
      .toArray();
    return { questions: await this.toQuestions(net, live, rows, ctx.userId) };
  }
  private async toQuestions(
    net: ScopedDb,
    live: LiveSessionDoc,
    rows: LiveQuestionDoc[],
    me: string,
  ): Promise<LiveQuestion[]> {
    if (!rows.length) return [];
    const [people, votes] = await Promise.all([
      net.network_profiles.find({ userId: { $in: rows.map((r) => r.userId) } }).toArray(),
      net.live_votes.find({ topic: { $in: rows.map((r) => r._id) }, userId: me }).toArray(),
    ]);
    const who = new Map(people.map((p) => [p.userId, toPerson(p)]));
    const mine = new Set(votes.map((v) => v.topic));
    return rows.map((q) =>
      toQuestion(q, who.get(q.userId) ?? null, live, { userId: me, voted: mine.has(q._id) }),
    );
  }

  async ask(ctx: TenantContext, liveId: string, body: unknown): Promise<LiveQuestion> {
    const { net, live, isHost, mine } = await this.live.access(ctx, liveId);
    const req = parse(LiveAskSchema, body);
    const key = { liveId, userId: ctx.userId, clientQuestionId: req.clientQuestionId };
    let q = await net.live_questions.findOne(key);
    if (!q) {
      if (live.state !== 'live') throw new AppError('CONFLICT', 'This broadcast isn’t on air');
      if (!live.allow.questions && !isHost) throw forbidden('The host turned questions off');
      if (mutedOut(mine?.mutedUntil)) throw forbidden('The host stopped your comments for now');
      if (liveBlockedWord(req.text, live.blockedWords))
        throw new AppError('CONTENT_BLOCKED', 'The host doesn’t allow a word in this question');
      await this.rateLimit.consume('live_question', ctx.userId);
      await this.safety.check(ctx, { surface: 'comment', texts: [req.text] });
      try {
        q = await net.live_questions.insertOne({
          ...key,
          text: req.text,
          anonymous: req.anonymous,
          votes: 0,
          state: 'open',
          createdAt: new Date(),
        });
      } catch (e) {
        if (!isTwice(e)) throw e;
        return this.ask(ctx, liveId, body);
      }
      await net.live_sessions.updateOne({ _id: liveId }, { $inc: { questions: 1 } });
      this.live.tellLists(live, 'questions');
    }
    return (await this.toQuestions(net, live, [q], ctx.userId))[0]!;
  }

  private async question(net: ScopedDb, liveId: string, id: string) {
    const q = await net.live_questions.findOne({ _id: id, liveId });
    if (!q) throw notFound('Question');
    return q;
  }

  async upvote(ctx: TenantContext, liveId: string, id: string, on: boolean) {
    const { net, live } = await this.watching(ctx, liveId);
    const q = await this.question(net, liveId, id);
    if (q.userId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'This is your own question');
    if (q.state === 'hidden') throw notFound('Question');
    const changed = on
      ? await this.vote(net, liveId, id, ctx.userId, {})
      : (await net.live_votes.deleteMany({ topic: id, userId: ctx.userId })).deletedCount > 0;
    if (changed) {
      await net.live_questions.updateOne({ _id: id }, { $inc: { votes: on ? 1 : -1 } });
      this.live.tellLists(live, 'questions');
      if (live.questionId === id) this.live.statusSoon(net, liveId);
    }
    return (
      await this.toQuestions(net, live, [await this.question(net, liveId, id)], ctx.userId)
    )[0]!;
  }

  /** Answer it now, mark it answered, hide it, or keep it on screen for everyone. */
  async manageQuestion(ctx: TenantContext, liveId: string, id: string, body: unknown) {
    const { net, live } = await this.live.managing(ctx, liveId, 'questions');
    const req = parse(LiveQuestionActionSchema, body);
    await this.question(net, liveId, id);
    if (req.state) {
      if (req.state === 'answering')
        // Only one at a time; the one before is done.
        await this.live.raw
          .collection('live_questions')
          .updateMany(
            { tenantId: live.tenantId, liveId, state: 'answering', _id: { $ne: id } } as never,
            { $set: { state: 'answered' } },
          );
      await net.live_questions.updateOne({ _id: id }, { $set: { state: req.state } });
    }
    const shown =
      req.state === 'answering' || req.pinned
        ? id
        : live.questionId === id && (req.state || req.pinned === false)
          ? null
          : live.questionId;
    if (shown !== live.questionId)
      await net.live_sessions.updateOne({ _id: liveId }, { $set: { questionId: shown } });
    this.live.tellLists(live, 'questions');
    await this.live.tellStatus(net, liveId);
    return this.questions(ctx, liveId, undefined);
  }

  // ─── polls and quizzes ────────────────────────────────────────────────────

  async createPoll(ctx: TenantContext, liveId: string, body: unknown): Promise<LiveView> {
    const { net, live } = await this.live.running(ctx, liveId);
    await this.assertAllowed(ctx, live);
    const req = parse(LivePollRequestSchema, body);
    await this.safety.check(ctx, { surface: 'post', texts: [req.question, ...req.options] });
    if (live.pollId) await this.closePoll(net, liveId, live.pollId, true);
    const now = new Date();
    let id: string;
    try {
      const p = await net.live_polls.insertOne({
        liveId,
        clientPollId: req.clientPollId,
        kind: req.kind,
        question: req.question,
        options: req.options.map((text) => ({ text, votes: 0 })),
        multiple: req.kind === 'poll' && req.multiple,
        correct: req.kind === 'quiz' ? req.correct : null,
        voters: 0,
        open: true,
        endsAt: req.seconds ? new Date(now.getTime() + req.seconds * 1000) : null,
        createdAt: now,
      });
      id = p._id;
      if (p.endsAt) this.arm(net, liveId, p.endsAt);
    } catch (e) {
      if (!isTwice(e)) throw e;
      return this.live.view(ctx, liveId);
    }
    await net.live_sessions.updateOne({ _id: liveId }, { $set: { pollId: id } });
    await this.live.tellStatus(net, liveId);
    return this.live.view(ctx, liveId);
  }

  async votePoll(
    ctx: TenantContext,
    liveId: string,
    pollId: string,
    body: unknown,
  ): Promise<LiveView> {
    const { net, isHost } = await this.watching(ctx, liveId);
    const { choices } = parse(LiveVoteSchema, body);
    if (isHost) throw forbidden('You ask, your viewers answer');
    const p = await net.live_polls.findOne({ _id: pollId, liveId });
    if (!p) throw notFound('Poll');
    if (!p.open || (p.endsAt && p.endsAt <= new Date()))
      throw new AppError('CONFLICT', 'This poll is closed');
    if ((!p.multiple && choices.length > 1) || choices.some((c) => c >= p.options.length))
      throw new AppError('VALIDATION_FAILED', 'Choose one of the answers');
    if (!(await this.vote(net, liveId, pollId, ctx.userId, { choices })))
      throw new AppError('CONFLICT', 'You have answered already');
    await net.live_polls.updateOne({ _id: pollId }, {
      $inc: { voters: 1, ...Object.fromEntries(choices.map((c) => [`options.${c}.votes`, 1])) },
    } as never);
    this.live.statusSoon(net, liveId);
    return this.live.view(ctx, liveId);
  }

  /** `clear`: also off the screen. */
  async stopPoll(ctx: TenantContext, liveId: string, clear: boolean): Promise<LiveView> {
    const { net, live } = await this.live.running(ctx, liveId);
    if (live.pollId) await this.closePoll(net, liveId, live.pollId, true);
    if (clear) await net.live_sessions.updateOne({ _id: liveId }, { $set: { pollId: null } });
    await this.live.tellStatus(net, liveId);
    return this.live.view(ctx, liveId);
  }

  private async closePoll(net: ScopedDb, liveId: string, pollId: string, quiet = false) {
    const p = await net.live_polls.findOneAndUpdate(
      { _id: pollId, open: true },
      { $set: { open: false } },
    );
    if (!p) return;
    if (p.kind === 'quiz')
      await this.live.raw
        .collection('live_votes')
        .updateMany(
          { tenantId: p.tenantId, topic: pollId, choices: p.correct },
          { $set: { right: true } },
        );
    if (!quiet) await this.live.tellStatus(net, liveId);
  }

  // ─── battles ──────────────────────────────────────────────────────────────

  async startBattle(ctx: TenantContext, liveId: string, body: unknown): Promise<LiveView> {
    const { net, live } = await this.live.running(ctx, liveId);
    await this.assertAllowed(ctx, live);
    const req = parse(LiveBattleRequestSchema, body);
    if (!live.stage.some((s) => s.userId === req.userId))
      throw new AppError('CONFLICT', 'Bring them on screen first');
    await this.safety.check(ctx, { surface: 'post', texts: [req.topic] });
    const now = new Date();
    const quiz = req.mode === 'quiz';
    const roundMs = LIVE_BATTLE_ROUND_SECONDS * 1000;
    const battle: LiveBattleDoc = {
      id: newId(),
      mode: req.mode,
      topic: req.topic,
      sides: [live.hostId, req.userId].map((id) => ({ id, votes: 0, points: 0 })),
      open: true,
      endsAt: new Date(now.getTime() + (quiz ? LIVE_BATTLE_ROUNDS * roundMs : req.seconds * 1000)),
      rounds: quiz ? battleRounds() : [],
      round: 0,
      roundEndsAt: quiz ? new Date(now.getTime() + roundMs) : null,
      answers: {},
      last: null,
    };
    const r = await net.live_sessions.updateOne(
      { _id: liveId, $or: [{ battle: null }, { 'battle.open': false }] } as never,
      { $set: { battle, layout: 'auto', focusUserId: null } },
    );
    if (!r.modifiedCount) throw new AppError('CONFLICT', 'A battle is on already');
    this.arm(net, liveId, battle.roundEndsAt ?? battle.endsAt);
    await this.live.tellStatus(net, liveId);
    return this.live.view(ctx, liveId);
  }

  private battleOf(l: LiveSessionDoc, battleId: string): LiveBattleDoc {
    if (l.battle?.id !== battleId) throw notFound('Battle');
    if (!l.battle.open) throw new AppError('CONFLICT', 'This battle is over');
    return l.battle;
  }

  async voteBattle(ctx: TenantContext, liveId: string, battleId: string, userId: string) {
    const { net, live } = await this.watching(ctx, liveId);
    const b = this.battleOf(live, battleId);
    const i = b.sides.findIndex((s) => s.id === userId);
    if (i < 0) throw notFound('Person');
    if (b.sides.some((s) => s.id === ctx.userId))
      throw forbidden('Your viewers decide, not the two of you');
    if (!(await this.vote(net, liveId, battleId, ctx.userId, { choice: userId })))
      throw new AppError('CONFLICT', 'You have voted already');
    await net.live_sessions.updateOne(
      { _id: liveId, 'battle.id': battleId } as never,
      {
        $inc: { [`battle.sides.${i}.votes`]: 1 },
      } as never,
    );
    this.live.statusSoon(net, liveId);
    return this.live.view(ctx, liveId);
  }

  /** One of the two answers the question on screen. */
  async answerBattle(
    ctx: TenantContext,
    liveId: string,
    battleId: string,
    body: { round?: unknown; choice?: unknown },
  ): Promise<LiveView> {
    const { net, live } = await this.live.access(ctx, liveId);
    const b = this.battleOf(live, battleId);
    if (!b.sides.some((s) => s.id === ctx.userId)) throw forbidden('Only the two on screen answer');
    const q = b.rounds[b.round];
    const choice = Number(body?.choice);
    if (!q || Number(body?.round) !== b.round + 1)
      throw new AppError('CONFLICT', 'That question is over');
    if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length)
      throw new AppError('VALIDATION_FAILED', 'Choose one of the answers');
    const saved = await net.live_sessions.findOneAndUpdate(
      {
        _id: liveId,
        'battle.id': battleId,
        'battle.round': b.round,
        'battle.open': true,
        [`battle.answers.${ctx.userId}`]: { $exists: false },
      } as never,
      { $set: { [`battle.answers.${ctx.userId}`]: choice } } as never,
      { returnDocument: 'after' },
    );
    if (!saved) throw new AppError('CONFLICT', 'You have answered already');
    if (saved.battle!.sides.every((s) => s.id in saved.battle!.answers))
      await this.nextRound(net, liveId, saved.battle!, new Date());
    else await this.live.tellStatus(net, liveId);
    return this.live.view(ctx, liveId);
  }

  private async nextRound(net: ScopedDb, liveId: string, seen: LiveBattleDoc, now: Date) {
    const l = await net.live_sessions.findOne({ _id: liveId });
    const b = l?.battle;
    if (!b?.open || b.id !== seen.id || b.round !== seen.round) return;
    const q = b.rounds[b.round]!;
    const right = b.sides.filter((s) => b.answers[s.id] === q.right).map((s) => s.id);
    const more = b.round + 1 < b.rounds.length;
    const roundEndsAt = more ? new Date(now.getTime() + LIVE_BATTLE_ROUND_SECONDS * 1000) : null;
    const next: LiveBattleDoc = {
      ...b,
      round: b.round + 1,
      answers: {},
      roundEndsAt,
      last: { question: q.q, answer: q.options[q.right]!, right },
    };
    const set: Record<string, unknown> = {
      'battle.round': next.round,
      'battle.answers': {},
      'battle.roundEndsAt': roundEndsAt,
      'battle.last': next.last,
    };
    b.sides.forEach((s, i) => {
      set[`battle.sides.${i}.points`] = s.points + Number(right.includes(s.id));
    });
    const r = await net.live_sessions.updateOne(
      { _id: liveId, 'battle.id': b.id, 'battle.round': b.round } as never,
      { $set: set } as never,
    );
    if (!r.modifiedCount) return;
    if (!more) return this.endBattle(net, liveId, b.id);
    this.arm(net, liveId, roundEndsAt!);
    await this.live.tellStatus(net, liveId);
  }

  private async endBattle(net: ScopedDb, liveId: string, battleId: string) {
    const l = await net.live_sessions.findOneAndUpdate(
      { _id: liveId, 'battle.id': battleId, 'battle.open': true } as never,
      { $set: { 'battle.open': false, 'battle.roundEndsAt': null } } as never,
      { returnDocument: 'after' },
    );
    if (!l?.battle) return;
    const [a, b] = l.battle.sides as [LiveBattleDoc['sides'][0], LiveBattleDoc['sides'][0]];
    const names = new Map(
      (await net.network_profiles.find({ userId: { $in: [a.id, b.id] } }).toArray()).map((p) => [
        p.userId,
        p.displayName,
      ]),
    );
    const winner = liveBattleWinner(l.battle);
    await net.live_sessions.updateOne({ _id: liveId }, {
      $push: {
        battles: {
          names: [names.get(a.id) ?? '', names.get(b.id) ?? ''],
          votes: [a.votes, b.votes],
          winner: winner ? (names.get(winner) ?? null) : null,
        },
      },
    } as never);
    await this.live.tellStatus(net, liveId);
  }

  /** `clear`: off the screen when it is over. */
  async stopBattle(ctx: TenantContext, liveId: string): Promise<LiveView> {
    const { net, live } = await this.live.running(ctx, liveId);
    if (live.battle?.open) await this.endBattle(net, liveId, live.battle.id);
    else {
      await net.live_sessions.updateOne({ _id: liveId }, { $set: { battle: null } });
      await this.live.tellStatus(net, liveId);
    }
    return this.live.view(ctx, liveId);
  }

  private async offStage(net: ScopedDb, l: LiveSessionDoc, userId: string) {
    if (l.battle?.open && l.battle.sides.some((s) => s.id === userId))
      await this.endBattle(net, l._id, l.battle.id);
  }
}
