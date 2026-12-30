import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  ENGAGEMENT_LEDGER,
  COMPETITION_TYPE_LABELS,
  CompetitiveConfigSchema,
  DEFAULT_COMPETITIVE_CONFIG,
  DEFAULT_RATING,
  DecisionRequestSchema,
  DisputeRequestSchema,
  HUB_GAME_BY_ID,
  ReverseRequestSchema,
  STAKES_LABELS,
  compareCompetitive,
  hubGameTitle,
  localDayHour,
  rankOpponents,
  ratingUpdate,
  roomOutcomeFor,
  settleMatch,
  stakesPreview,
  tenantCan,
  winRateOf,
  skillTierFor,
  type ChallengeStatus,
  type ChallengeView,
  type CompetitiveConfig,
  type CompetitiveRow,
  type HeadToHead,
  type MatchEnd,
  type MatchView,
  type OpponentSuggestion,
  type PlayerRecords,
  type Stakes,
  lockCompetitive,
  leftTooEarly,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  GameMatchDoc,
  GameRoomDoc,
  RewardLedgerDoc,
  RewardProfileDoc,
} from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { PlayerRanksService } from './player-ranks.service.js';
import { StreaksService, type Owner } from '../streaks/streaks.service.js';

const DAY_MS = 86_400_000;
type Line = GameMatchDoc['lines'][number];

/** Raw balance (may be negative under `allow_negative`). */
const rawBalance = (p: Pick<RewardProfileDoc, 'xp' | 'spent' | 'comp'>) =>
  p.xp + (p.comp?.earned ?? 0) - (p.spent ?? 0) - (p.comp?.deducted ?? 0);

/**
 * Competitive play (docs/game-competition.md): settles verified room results into win/loss
 * points on the one rewards wallet (reward_ledger + reward_profiles.comp), keeps skill
 * ratings, head-to-head records and the dispute/reversal trail. Never touches XP or levels.
 */
@Injectable()
export class CompetitionService {
  private readonly log = new Logger('GameCompetition');
  /**
   * Taking points for a loss is closed for everybody until a lawyer has said yes: no setting opens
   * it. Only the tests that keep the settling code honest set it.
   */
  deductionsAllowed = false;

  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly ranks: PlayerRanksService,
  ) {}

  // ---------------------------------------------------------------- configuration

  async config(tenantId: string): Promise<CompetitiveConfig> {
    const s = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { gameCompetition: 1 } });
    return lockCompetitive(
      s?.gameCompetition
        ? CompetitiveConfigSchema.parse(s.gameCompetition)
        : DEFAULT_COMPETITIVE_CONFIG,
      this.deductionsAllowed,
    );
  }

  private assertAdmin(ctx: TenantContext) {
    if (!tenantCan(ctx, 'tenant.manage'))
      throw forbidden('Only the workspace owner can change SampCoins rules');
  }

  /** Rules anyone can read before playing (stakes, deductions on/off, tie-breaks). */
  async publicConfig(ctx: TenantContext) {
    const s = await this.db
      .for(ctx.tenantId)
      .tenant_settings.findOne({}, { projection: { gameCompetitionVersion: 1 } });
    return { config: await this.config(ctx.tenantId), version: s?.gameCompetitionVersion ?? 0 };
  }

  async setConfig(ctx: TenantContext, body: unknown) {
    this.assertAdmin(ctx);
    const next = lockCompetitive(parse(CompetitiveConfigSchema, body), this.deductionsAllowed);
    next.games = Object.fromEntries(Object.entries(next.games).filter(([g]) => HUB_GAME_BY_ID[g]));
    if (next.minDeduction > next.maxDeduction)
      throw new AppError('VALIDATION_FAILED', 'The smallest deduction is above the largest');
    const t = this.db.for(ctx.tenantId);
    const before = await this.config(ctx.tenantId);
    const cur = await t.tenant_settings.findOne({}, { projection: { gameCompetitionVersion: 1 } });
    const version = (cur?.gameCompetitionVersion ?? 0) + 1;
    const now = new Date();
    try {
      await t.game_config_versions.insertOne({
        area: 'competition',
        version,
        config: next,
        by: ctx.userId,
        at: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError(
          'CONFLICT',
          'Someone else saved the rules just now. Reload and try again',
        );
      throw e;
    }
    await t.tenant_settings.updateOne(
      {},
      { $set: { gameCompetition: next, gameCompetitionVersion: version, updatedAt: now } },
      { upsert: true },
    );
    const changed = Object.keys(next).filter(
      (k) =>
        JSON.stringify((before as Record<string, unknown>)[k]) !==
        JSON.stringify((next as Record<string, unknown>)[k]),
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'games.competition_rules_changed',
      target: { type: 'game_config', id: `competition:${version}` },
      metadata: { version, fields: changed },
    });
    this.realtime.toTenant(ctx.tenantId, 'games:changed', { scope: 'competition' });
    return { config: next, version };
  }

  async configHistory(ctx: TenantContext) {
    this.assertAdmin(ctx);
    const rows = await this.db
      .for(ctx.tenantId)
      .game_config_versions.find({ area: 'competition' }, { sort: { version: -1 }, limit: 50 })
      .toArray();
    const names = await this.names(
      ctx.tenantId,
      rows.map((r) => r.by),
    );
    return rows.map((r) => ({
      version: r.version,
      config: r.config as CompetitiveConfig,
      by: names.get(r.by) ?? 'Someone',
      at: r.at.toISOString(),
    }));
  }

  // ---------------------------------------------------------------- people

  async names(tenantId: string, ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const rows = await this.db
      .for(tenantId)
      .users.find({ _id: { $in: [...new Set(ids)] } }, { projection: { displayName: 1 } })
      .toArray();
    return new Map(rows.map((u) => [u._id, u.displayName || 'Someone']));
  }

  private async rating(tenantId: string, userId: string, game: string) {
    const r = await this.db.for(tenantId).game_ratings.findOne({ userId, game });
    return { rating: r?.rating ?? DEFAULT_RATING, games: r?.games ?? 0 };
  }

  /** Ranked challenges can be limited to players close in skill (config `maxRatingGap`). */
  async assertFairPairing(
    tenantId: string,
    a: string,
    b: string,
    game: string,
    type: string,
  ): Promise<void> {
    if (type === 'friendly') return;
    const c = await this.config(tenantId);
    if (!c.maxRatingGap) return;
    const [ra, rb] = await Promise.all([
      this.rating(tenantId, a, game),
      this.rating(tenantId, b, game),
    ]);
    if (Math.abs(ra.rating - rb.rating) > c.maxRatingGap)
      throw new AppError(
        'VALIDATION_FAILED',
        `Ranked matches here are for players within ${c.maxRatingGap} rating points of each other. Try a friendly match`,
      );
  }

  // ---------------------------------------------------------------- wallet lines

  /**
   * Writes one competitive wallet line: history row first (unique key, a repeat is a no-op),
   * then the profile (guarded by recentKeys), then the row is completed. The zero-balance
   * policy is checked again against the fresh balance inside the same compare-and-set.
   */
  /** One competitive wallet line (unique key: never applied twice). Also used by team battles. */
  async walletLine(
    o: Owner,
    key: string,
    kind: 'match_win' | 'match_loss' | 'match_hold' | 'match_reversal',
    change: { earned: number; deducted: number },
    text: {
      title: string;
      detail: string;
      matchId: string;
      refKind?: 'match' | 'battle' | 'tournament' | 'season';
    },
    policy: CompetitiveConfig | null,
  ): Promise<{ earned: number; deducted: number; balance: number | null }> {
    if (!change.earned && !change.deducted) return { earned: 0, deducted: 0, balance: null };
    const t = this.db.for(o.tenantId);
    const p0 = await this.streaks.profile(o);
    const day = localDayHour(new Date(), p0.tz).day;
    let row: RewardLedgerDoc | null = null;
    try {
      row = await t.reward_ledger.insertOne({
        ...ENGAGEMENT_LEDGER,
        userId: o.userId,
        key,
        type: kind,
        sign: change.earned - change.deducted >= 0 ? 1 : -1,
        category: 'game',
        amount: Math.abs(change.earned || change.deducted),
        wanted: null,
        status: 'pending',
        title: text.title,
        detail: text.detail,
        reason: 'Being applied to your balance.',
        ref: { kind: text.refKind ?? 'match', id: text.matchId },
        uncapped: true,
        day,
        at: new Date(),
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      row = await t.reward_ledger.findOne({ userId: o.userId, key });
      if (!row || row.status !== 'pending') return { earned: 0, deducted: 0, balance: null };
    }
    let applied = { ...change };
    const p = await this.streaks.updateProfile(o, (p) => {
      if (p.recentKeys?.includes(key)) return null;
      applied = { ...change };
      if (policy && applied.deducted > 0) {
        const bal = rawBalance(p);
        if (policy.zeroBalance === 'skip' && bal < applied.deducted) applied.deducted = 0;
        else if (policy.zeroBalance === 'floor')
          applied.deducted = Math.max(0, Math.min(applied.deducted, bal));
        else applied.deducted = Math.max(0, Math.min(applied.deducted, bal - policy.negativeLimit));
      }
      return {
        set: {
          comp: {
            earned: (p.comp?.earned ?? 0) + applied.earned,
            deducted: (p.comp?.deducted ?? 0) + applied.deducted,
          },
          recentKeys: [...(p.recentKeys ?? []), key].slice(-100),
        },
      };
    });
    const amount = Math.abs(applied.earned || applied.deducted);
    await t.reward_ledger.updateOne(
      { _id: row._id },
      {
        $set: {
          status: 'completed',
          amount,
          reason:
            amount < row.amount
              ? `Only ${amount} of ${row.amount} could be deducted (balance rule).`
              : null,
        },
      },
    );
    if (p) await this.streaks.ping(o);
    return { ...applied, balance: p ? rawBalance(p) : null };
  }

  // ---------------------------------------------------------------- settlement

  /**
   * Settles a finished competitive room once (unique per room). Returns each player's line so
   * the result notification can say exactly what changed.
   */
  async settleRoom(tenantId: string, doc: GameRoomDoc): Promise<Map<string, Line> | null> {
    const comp = doc.competition;
    const r = doc.result;
    if (!comp || !r || doc.status !== 'finished') return null;
    const t = this.db.for(tenantId);
    const config = await this.config(tenantId);
    const end: MatchEnd = leftTooEarly(doc) ? 'early' : r.leftBy ? 'forfeit' : 'completed';
    const players = doc.seats.map((userId) => ({
      userId,
      // Tied at the top is a draw, not a win for both (docs/games-hub.md → Statistics).
      result: ((o) => (o === 'left' ? (r.winners.includes(userId) ? 'win' : 'loss') : o))(
        roomOutcomeFor(r, userId),
      ) as 'win' | 'loss' | 'draw',
    }));
    const pairKey = doc.seats.length === 2 ? [...doc.seats].sort().join(':') : null;
    const now = new Date();
    const pairCountToday = pairKey
      ? await t.game_matches.countDocuments({
          pairKey,
          counts: true,
          at: { $gte: new Date(now.getTime() - DAY_MS) },
        })
      : 0;
    const owners = new Map<string, Owner>();
    const balances: Record<string, number> = {};
    for (const u of doc.seats) {
      const o = await this.streaks.ownerOf(tenantId, u);
      owners.set(u, o);
      balances[u] = rawBalance(await this.streaks.profile(o));
    }
    const out = settleMatch({
      config,
      type: comp.type,
      stakes: comp.stakes,
      game: doc.game,
      end,
      players,
      leftBy: r.leftBy,
      balances,
      pairCountToday,
    });
    let match: GameMatchDoc;
    try {
      match = await t.game_matches.insertOne({
        roomId: doc._id,
        game: doc.game,
        type: comp.type,
        stakes: comp.stakes,
        end,
        reason: out.reason,
        scored: out.scored,
        counts: out.counts,
        playerIds: doc.seats,
        pairKey,
        lines: out.lines.map((l) => ({
          ...l,
          score: r.scores?.[l.userId] ?? null,
          ratingBefore: null,
          ratingAfter: null,
          balanceAfter: null,
          owner: owners.get(l.userId)!,
        })),
        state: 'settling',
        dispute: null,
        decision: null,
        at: now,
        disputeUntil: new Date(now.getTime() + config.disputeHours * 3600_000),
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const m = await t.game_matches.findOne({ roomId: doc._id });
        return m ? new Map(m.lines.map((l) => [l.userId, l])) : null;
      }
      throw e;
    }
    return this.finishSettling(tenantId, match, config);
  }

  /** Applies a match's lines and ratings (also finishes ones a crash left `settling`). */
  private async finishSettling(
    tenantId: string,
    m: GameMatchDoc,
    config: CompetitiveConfig,
  ): Promise<Map<string, Line>> {
    const t = this.db.for(tenantId);
    const title = hubGameTitle(m.game);
    const lines: Line[] = [];
    for (const l of m.lines) {
      const res =
        l.earned || l.deducted
          ? await this.walletLine(
              l.owner,
              `match:${m._id}:${l.userId}`,
              l.earned ? 'match_win' : 'match_loss',
              { earned: l.earned, deducted: l.deducted },
              {
                title: `${l.result === 'win' ? 'Won' : l.result === 'draw' ? 'Drew' : 'Lost'} ${title}`,
                detail: `${COMPETITION_TYPE_LABELS[m.type]} · ${STAKES_LABELS[m.stakes]} · ${l.why}`,
                matchId: m._id,
              },
              config,
            )
          : { earned: 0, deducted: 0, balance: null };
      // A retry finds the line already applied (balance null): keep what was recorded.
      lines.push(
        res.balance === null
          ? l
          : { ...l, earned: res.earned, deducted: res.deducted, balanceAfter: res.balance },
      );
    }
    for (const l of lines)
      if (l.balanceAfter === null) l.balanceAfter = rawBalance(await this.streaks.profile(l.owner));
    // Skill ratings: counted, non-friendly two-player matches only.
    if (m.counts && m.type !== 'friendly' && m.playerIds.length === 2) {
      const [a, b] = m.playerIds as [string, string];
      const la = lines.find((x) => x.userId === a)!;
      const [ra, rb] = await Promise.all([
        this.rating(tenantId, a, m.game),
        this.rating(tenantId, b, m.game),
      ]);
      const score = la.result === 'win' ? 1 : la.result === 'draw' ? 0.5 : 0;
      const next = ratingUpdate(ra, rb, score);
      for (const [u, before, after] of [
        [a, ra.rating, next.a],
        [b, rb.rating, next.b],
      ] as const) {
        const line = lines.find((x) => x.userId === u)!;
        line.ratingBefore = before;
        line.ratingAfter = after;
        await t.game_ratings.updateOne(
          { userId: u, game: m.game, recent: { $ne: m._id } },
          {
            $inc: {
              rating: after - before,
              games: 1,
              wins: line.result === 'win' ? 1 : 0,
              losses: line.result === 'loss' ? 1 : 0,
              draws: line.result === 'draw' ? 1 : 0,
            },
            $push: { recent: { $each: [m._id], $slice: -20 } },
            $set: { updatedAt: new Date() },
          },
        );
        await t.game_ratings
          .insertOne({
            userId: u,
            game: m.game,
            rating: after,
            games: 1,
            wins: line.result === 'win' ? 1 : 0,
            losses: line.result === 'loss' ? 1 : 0,
            draws: line.result === 'draw' ? 1 : 0,
            recent: [m._id],
            updatedAt: new Date(),
          })
          .catch((e) => {
            if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
          });
      }
    }
    await t.game_matches.updateOne(
      { _id: m._id, state: 'settling' },
      { $set: { lines, state: 'settled' } },
    );
    if (lines.some((l) => l.ratingAfter !== null))
      void this.ranks.matchRated(tenantId, m.playerIds);
    this.realtime.toUsers(tenantId, m.playerIds, 'games:changed', { scope: 'competition' });
    return new Map(lines.map((l) => [l.userId, l]));
  }

  /**
   * The skill rating after a match with somebody from the Gaming Arena (docs/multiplayer.md): the
   * same formula as competitive matches, without any points. Applied once per room.
   */
  async rateMatch(
    tenantId: string,
    game: string,
    roomId: string,
    [a, b]: [string, string],
    score: 0 | 0.5 | 1,
  ): Promise<Record<string, number>> {
    const t = this.db.for(tenantId);
    const [ra, rb] = await Promise.all([
      this.rating(tenantId, a, game),
      this.rating(tenantId, b, game),
    ]);
    const next = ratingUpdate(ra, rb, score);
    const change: Record<string, number> = {};
    for (const [u, before, after, s] of [
      [a, ra.rating, next.a, score],
      [b, rb.rating, next.b, 1 - score],
    ] as const) {
      const inc = {
        games: 1,
        wins: s === 1 ? 1 : 0,
        losses: s === 0 ? 1 : 0,
        draws: s === 0.5 ? 1 : 0,
      };
      change[u] = after - before;
      const res = await t.game_ratings.updateOne(
        { userId: u, game, recent: { $ne: roomId } },
        {
          $inc: { rating: after - before, ...inc },
          $push: { recent: { $each: [roomId], $slice: -20 } },
          $set: { updatedAt: new Date() },
        },
      );
      if (!res.matchedCount)
        await t.game_ratings
          .insertOne({
            userId: u,
            game,
            rating: after,
            ...inc,
            recent: [roomId],
            updatedAt: new Date(),
          })
          .catch((e) => {
            if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
          });
    }
    return change;
  }

  /** Finishes matches a crash left half-settled (called from the games sweep). */
  async sweep(tenantIds: string[]): Promise<number> {
    let n = 0;
    for (const tenantId of tenantIds) {
      const t = this.db.for(tenantId);
      const stuck = await t.game_matches
        .find({ state: 'settling', at: { $lt: new Date(Date.now() - 60_000) } })
        .limit(20)
        .toArray();
      for (const m of stuck) {
        try {
          await this.finishSettling(tenantId, m, await this.config(tenantId));
          n++;
        } catch (e) {
          this.log.warn(`settling ${m._id} failed: ${String(e)}`);
        }
      }
    }
    return n;
  }

  /** Text for the result notification. */
  static resultText(l: Line | undefined, title: string): string | null {
    if (!l) return null;
    const bal = l.balanceAfter !== null ? ` Your balance is ${l.balanceAfter} SC.` : '';
    if (l.result === 'win')
      return l.earned ? `Victory! You earned ${l.earned} SC in ${title}.${bal}` : null;
    if (l.result === 'draw')
      return l.earned ? `Draw in ${title}: ${l.earned} SC each.${bal}` : null;
    if (l.deducted) return `Match lost: ${l.deducted} SC were deducted (${l.why}).${bal}`;
    return null;
  }

  // ---------------------------------------------------------------- views

  private async matchView(tenantId: string, m: GameMatchDoc): Promise<MatchView> {
    const names = await this.names(tenantId, [
      ...m.playerIds,
      ...(m.dispute ? [m.dispute.by] : []),
      ...(m.decision ? [m.decision.by] : []),
    ]);
    return {
      id: m._id,
      roomId: m.roomId,
      game: m.game,
      type: m.type,
      stakes: m.stakes,
      end: m.end,
      reason: m.reason,
      state: m.state === 'settling' ? 'settled' : m.state,
      scored: m.scored,
      lines: m.lines.map(({ owner: _o, ...l }) => ({
        ...l,
        name: names.get(l.userId) ?? 'Someone',
      })),
      dispute: m.dispute
        ? {
            by: names.get(m.dispute.by) ?? 'Someone',
            reason: m.dispute.reason,
            at: m.dispute.at.toISOString(),
          }
        : null,
      decision: m.decision
        ? {
            by: names.get(m.decision.by) ?? 'An admin',
            note: m.decision.note,
            at: m.decision.at.toISOString(),
          }
        : null,
      at: m.at.toISOString(),
      disputeUntil: m.disputeUntil.toISOString(),
    };
  }

  async match(ctx: TenantContext, id: string): Promise<MatchView> {
    const m = await this.db.for(ctx.tenantId).game_matches.findOne({ _id: id });
    if (!m || (!m.playerIds.includes(ctx.userId) && !tenantCan(ctx, 'tenant.manage')))
      throw notFound('Match');
    return this.matchView(ctx.tenantId, m);
  }

  async matchForRoom(ctx: TenantContext, roomId: string): Promise<MatchView | null> {
    const m = await this.db.for(ctx.tenantId).game_matches.findOne({ roomId });
    if (!m || !m.playerIds.includes(ctx.userId)) return null;
    return this.matchView(ctx.tenantId, m);
  }

  challengeStatus(doc: GameRoomDoc): ChallengeStatus {
    switch (doc.status) {
      case 'lobby':
        return 'pending';
      case 'active':
        return 'accepted';
      case 'finished':
        return 'finished';
      case 'expired':
        return 'expired';
      default:
        return doc.members.some((m) => m.status === 'declined') ? 'declined' : 'cancelled';
    }
  }

  async challengeViews(tenantId: string, rooms: GameRoomDoc[]): Promise<ChallengeView[]> {
    const config = await this.config(tenantId);
    const names = await this.names(
      tenantId,
      rooms.flatMap((r) => r.members.map((m) => m.userId)),
    );
    const matches = await this.db
      .for(tenantId)
      .game_matches.find({ roomId: { $in: rooms.map((r) => r._id) } })
      .toArray();
    const out: ChallengeView[] = [];
    for (const r of rooms) {
      const c = r.competition!;
      const to = r.members.find((m) => m.userId !== r.hostId)?.userId ?? r.hostId;
      const m = matches.find((x) => x.roomId === r._id);
      out.push({
        id: r._id,
        roomId: r._id,
        game: r.game,
        type: c.type,
        stakes: c.stakes,
        fromId: r.hostId,
        toId: to,
        fromName: names.get(r.hostId) ?? 'Someone',
        toName: names.get(to) ?? 'Someone',
        message: r.title,
        status: this.challengeStatus(r),
        roomStatus: r.status,
        deadlineAt: new Date(r.deadlineAt ?? Date.parse(r.createdAt)).toISOString(),
        createdAt: r.createdAt,
        preview: stakesPreview(config, c.type, c.stakes, r.game),
        result: m ? await this.matchView(tenantId, m) : null,
      });
    }
    return out;
  }

  // ---------------------------------------------------------------- disputes and reversals

  /** A player disputes a result: deductions are held (given back) until an admin decides. */
  async dispute(ctx: TenantContext, id: string, body: unknown): Promise<MatchView> {
    const req = parse(DisputeRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const m = await t.game_matches.findOne({ _id: id });
    if (!m || !m.playerIds.includes(ctx.userId)) throw notFound('Match');
    if (m.state !== 'settled') throw new AppError('CONFLICT', 'This result can’t be disputed now');
    if (m.disputeUntil.getTime() < Date.now())
      throw new AppError('CONFLICT', 'The time to dispute this result has passed');
    const now = new Date();
    const upd = await t.game_matches.findOneAndUpdate(
      { _id: id, state: 'settled' },
      { $set: { state: 'under_review', dispute: { by: ctx.userId, reason: req.reason, at: now } } },
      { returnDocument: 'after' },
    );
    if (!upd) throw new AppError('CONFLICT', 'This result is already being reviewed');
    for (const l of upd.lines)
      if (l.deducted)
        await this.walletLine(
          l.owner,
          `match:${m._id}:hold:${l.userId}`,
          'match_hold',
          { earned: 0, deducted: -l.deducted },
          {
            title: `Held: ${hubGameTitle(m.game)} deduction`,
            detail:
              'The result is under review, so the deduction is given back until an admin decides.',
            matchId: m._id,
          },
          null,
        );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'games.result_disputed',
      target: { type: 'game_match', id: m._id },
      metadata: { reason: req.reason },
    });
    const title = hubGameTitle(m.game);
    await this.notifications.notifyGame(ctx.tenantId, m.playerIds, {
      kind: 'game_result',
      roomId: m.roomId,
      actorId: ctx.userId,
      title: `⚖️ ${title}: result under review`,
      preview: 'A player disputed the result. Any deduction is on hold until an admin decides.',
      push: false,
    });
    this.realtime.toUsers(ctx.tenantId, m.playerIds, 'games:changed', { scope: 'competition' });
    return this.matchView(ctx.tenantId, upd);
  }

  async adminMatches(ctx: TenantContext, q: Record<string, string>) {
    this.assertAdmin(ctx);
    const f: Record<string, unknown> = {};
    if (q.state && q.state !== 'all') f.state = q.state;
    if (q.userId) f.playerIds = q.userId;
    if (q.deductions === '1') f['lines.deducted'] = { $gt: 0 };
    const rows = await this.db
      .for(ctx.tenantId)
      .game_matches.find(f, { sort: { at: -1 }, limit: Math.min(Number(q.limit) || 50, 200) })
      .toArray();
    const views = [];
    for (const m of rows) views.push(await this.matchView(ctx.tenantId, m));
    const totals = await this.db
      .for(ctx.tenantId)
      .game_matches.aggregate<{ _id: null; earned: number; deducted: number; matches: number }>([
        { $match: { state: { $in: ['settled', 'upheld'] } } },
        { $unwind: '$lines' },
        {
          $group: {
            _id: null,
            earned: { $sum: '$lines.earned' },
            deducted: { $sum: '$lines.deducted' },
            matches: { $addToSet: '$_id' },
          },
        },
        { $project: { earned: 1, deducted: 1, matches: { $size: '$matches' } } },
      ])
      .toArray();
    return {
      items: views,
      totals: totals[0]
        ? { earned: totals[0].earned, deducted: totals[0].deducted, matches: totals[0].matches }
        : { earned: 0, deducted: 0, matches: 0 },
      underReview: await this.db
        .for(ctx.tenantId)
        .game_matches.countDocuments({ state: 'under_review' }),
    };
  }

  /** Undo every point of a match (voided dispute or an admin reversal). */
  private async undo(m: GameMatchDoc, note: string, held: boolean) {
    for (const l of m.lines) {
      if (l.earned)
        await this.walletLine(
          l.owner,
          `match:${m._id}:undo:${l.userId}`,
          'match_reversal',
          { earned: -l.earned, deducted: 0 },
          {
            title: `Reversed: ${hubGameTitle(m.game)} win`,
            detail: note,
            matchId: m._id,
          },
          null,
        );
      // A held deduction was already given back; otherwise give it back now.
      if (l.deducted && !held)
        await this.walletLine(
          l.owner,
          `match:${m._id}:undo:${l.userId}:loss`,
          'match_reversal',
          { earned: 0, deducted: -l.deducted },
          {
            title: `Reversed: ${hubGameTitle(m.game)} deduction`,
            detail: note,
            matchId: m._id,
          },
          null,
        );
    }
    // Ratings: take the change back.
    const t = this.db.for(m.tenantId);
    for (const l of m.lines)
      if (l.ratingBefore !== null && l.ratingAfter !== null)
        await t.game_ratings.updateOne(
          { userId: l.userId, game: m.game, recent: m._id },
          {
            $inc: {
              rating: l.ratingBefore - l.ratingAfter,
              games: -1,
              wins: l.result === 'win' ? -1 : 0,
              losses: l.result === 'loss' ? -1 : 0,
              draws: l.result === 'draw' ? -1 : 0,
            },
            $pull: { recent: m._id },
          },
        );
    await this.ranks.matchRated(
      m.tenantId,
      m.lines.map((l) => l.userId),
    );
  }

  async decide(ctx: TenantContext, id: string, body: unknown): Promise<MatchView> {
    this.assertAdmin(ctx);
    const req = parse(DecisionRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const m = await t.game_matches.findOne({ _id: id });
    if (!m) throw notFound('Match');
    const now = new Date();
    const upd = await t.game_matches.findOneAndUpdate(
      { _id: id, state: 'under_review' },
      {
        $set: {
          state: req.decision === 'uphold' ? 'upheld' : 'voided',
          decision: { by: ctx.userId, note: req.note, at: now, decision: req.decision },
        },
      },
      { returnDocument: 'after' },
    );
    if (!upd) throw new AppError('CONFLICT', 'This result isn’t under review');
    const config = await this.config(ctx.tenantId);
    if (req.decision === 'uphold') {
      for (const l of upd.lines)
        if (l.deducted)
          await this.walletLine(
            l.owner,
            `match:${m._id}:upheld:${l.userId}`,
            'match_loss',
            { earned: 0, deducted: l.deducted },
            {
              title: `Result upheld: ${hubGameTitle(m.game)}`,
              detail: req.note,
              matchId: m._id,
            },
            config,
          );
    } else await this.undo(upd, req.note, true);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: req.decision === 'uphold' ? 'games.result_upheld' : 'games.result_voided',
      target: { type: 'game_match', id: m._id },
      metadata: { note: req.note, players: m.playerIds },
    });
    await this.notifications.notifyGame(ctx.tenantId, m.playerIds, {
      kind: 'game_result',
      roomId: m.roomId,
      actorId: ctx.userId,
      title: `⚖️ ${hubGameTitle(m.game)}: review finished`,
      preview:
        req.decision === 'uphold'
          ? `The result stands. ${req.note}`
          : `The result was cancelled and its SampCoins undone. ${req.note}`,
      push: false,
      done: req.decision === 'uphold' ? 'Upheld' : 'Cancelled',
    });
    this.realtime.toUsers(ctx.tenantId, m.playerIds, 'games:changed', { scope: 'competition' });
    return this.matchView(ctx.tenantId, upd);
  }

  /** Admin reversal of an incorrect result (also for verified technical failures). */
  async reverse(ctx: TenantContext, id: string, body: unknown): Promise<MatchView> {
    this.assertAdmin(ctx);
    const req = parse(ReverseRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    const upd = await t.game_matches.findOneAndUpdate(
      { _id: id, state: { $in: ['settled', 'upheld'] } },
      {
        $set: {
          state: 'reversed',
          decision: { by: ctx.userId, note: req.note, at: now, decision: 'reverse' },
        },
      },
      { returnDocument: 'after' },
    );
    if (!upd) throw new AppError('CONFLICT', 'Only a settled result can be reversed');
    await this.undo(upd, req.note, false);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'games.result_reversed',
      target: { type: 'game_match', id },
      metadata: {
        note: req.note,
        lines: upd.lines.map((l) => ({ userId: l.userId, earned: l.earned, deducted: l.deducted })),
      },
    });
    await this.notifications.notifyGame(ctx.tenantId, upd.playerIds, {
      kind: 'game_result',
      roomId: upd.roomId,
      actorId: ctx.userId,
      title: `↩️ ${hubGameTitle(upd.game)}: result reversed`,
      preview: `An admin reversed this result and undid its SampCoins. ${req.note}`,
      push: false,
      done: 'Reversed',
    });
    this.realtime.toUsers(ctx.tenantId, upd.playerIds, 'games:changed', { scope: 'competition' });
    return this.matchView(ctx.tenantId, upd);
  }

  // ---------------------------------------------------------------- records and rankings

  /** What a line is worth now (held, voided and reversed results don't count). */
  private effective(m: GameMatchDoc, l: Line) {
    if (m.state === 'voided' || m.state === 'reversed') return { earned: 0, deducted: 0 };
    if (m.state === 'under_review') return { earned: l.earned, deducted: 0 };
    return { earned: l.earned, deducted: l.deducted };
  }

  async records(ctx: TenantContext, userId?: string): Promise<PlayerRecords> {
    const who = userId || ctx.userId;
    const t = this.db.for(ctx.tenantId);
    if (who !== ctx.userId) {
      const prefs = await t.game_prefs.findOne({ userId: who });
      if (prefs?.prefs?.leaderboards === false)
        throw forbidden('This player keeps their game records private');
      const u = await t.users.findOne({ _id: who, status: 'active' }, { projection: { _id: 1 } });
      if (!u) throw notFound('Player');
    }
    const rows = await t.game_matches
      .find(
        { playerIds: who, counts: true, state: { $nin: ['voided', 'reversed'] } },
        {
          sort: { at: -1 },
          limit: 1000,
        },
      )
      .toArray();
    const ratings = await t.game_ratings.find({ userId: who }, { sort: { games: -1 } }).toArray();
    const opp = new Map<string, HeadToHead>();
    const perGame = new Map<string, number>();
    let wins = 0,
      losses = 0,
      draws = 0,
      hi = 0,
      sum = 0,
      scored = 0,
      earned = 0,
      deducted = 0;
    const defeated = new Set<string>();
    const order: Stakes[] = ['easy', 'medium', 'hard'];
    let hardest = -1;
    const recentRaw: { m: GameMatchDoc; l: Line; other: string | null }[] = [];
    for (const m of rows) {
      const l = m.lines.find((x) => x.userId === who);
      if (!l) continue;
      const e = this.effective(m, l);
      earned += e.earned;
      deducted += e.deducted;
      if (l.result === 'win') {
        wins++;
        perGame.set(m.game, (perGame.get(m.game) ?? 0) + 1);
        hardest = Math.max(hardest, order.indexOf(m.stakes));
        for (const x of m.lines) if (x.result === 'loss') defeated.add(x.userId);
      } else if (l.result === 'loss') losses++;
      else draws++;
      if (l.score !== null) {
        hi = Math.max(hi, l.score);
        sum += l.score;
        scored++;
      }
      const other = m.playerIds.length === 2 ? m.playerIds.find((x) => x !== who)! : null;
      if (recentRaw.length < 10) recentRaw.push({ m, l, other });
      if (other) {
        const h =
          opp.get(other) ??
          ({
            opponentId: other,
            name: '',
            played: 0,
            wins: 0,
            losses: 0,
            draws: 0,
            lastAt: null,
            recent: [],
          } as HeadToHead);
        h.played++;
        if (l.result === 'win') h.wins++;
        else if (l.result === 'loss') h.losses++;
        else h.draws++;
        h.lastAt ??= m.at.toISOString();
        if (h.recent.length < 5)
          h.recent.push({ matchId: m._id, game: m.game, result: l.result, at: m.at.toISOString() });
        opp.set(other, h);
      }
    }
    const h2h = [...opp.values()].sort((a, b) => b.played - a.played).slice(0, 6);
    const names = await this.names(ctx.tenantId, [
      who,
      ...h2h.map((h) => h.opponentId),
      ...recentRaw.map((r) => r.other ?? '').filter(Boolean),
    ]);
    h2h.forEach((h) => (h.name = names.get(h.opponentId) ?? 'Someone'));
    const best = [...perGame.entries()].sort((a, b) => b[1] - a[1])[0];
    const total = wins + losses + draws;
    return {
      userId: who,
      name: names.get(who) ?? 'Someone',
      matches: total,
      wins,
      losses,
      draws,
      winPercent: winRateOf(wins, losses, draws),
      highestScore: hi,
      averageScore: scored ? Math.round((sum / scored) * 10) / 10 : 0,
      highestDifficulty: hardest >= 0 ? order[hardest]! : null,
      playersDefeated: defeated.size,
      bestGame: best ? { game: best[0], wins: best[1] } : null,
      points: { earned, deducted, net: earned - deducted },
      ratings: ratings.map((r) => ({
        game: r.game,
        rating: r.rating,
        tier: skillTierFor(r.rating, this.ranks.rules().games),
        games: r.games,
      })),
      recent: recentRaw.map(({ m, l, other }) => ({
        matchId: m._id,
        game: m.game,
        result: l.result,
        opponent: other ? (names.get(other) ?? 'Someone') : 'Several players',
        at: m.at.toISOString(),
      })),
      headToHead: h2h,
    };
  }

  /** Head-to-head between me and one person (any time). */
  async headToHead(ctx: TenantContext, other: string): Promise<HeadToHead> {
    const pairKey = [ctx.userId, other].sort().join(':');
    const rows = await this.db
      .for(ctx.tenantId)
      .game_matches.find(
        { pairKey, counts: true, state: { $nin: ['voided', 'reversed'] } },
        { sort: { at: -1 }, limit: 500 },
      )
      .toArray();
    const names = await this.names(ctx.tenantId, [other]);
    const h: HeadToHead = {
      opponentId: other,
      name: names.get(other) ?? 'Someone',
      played: rows.length,
      wins: 0,
      losses: 0,
      draws: 0,
      lastAt: rows[0]?.at.toISOString() ?? null,
      recent: [],
    };
    for (const m of rows) {
      const l = m.lines.find((x) => x.userId === ctx.userId)!;
      if (l.result === 'win') h.wins++;
      else if (l.result === 'loss') h.losses++;
      else h.draws++;
      if (h.recent.length < 10)
        h.recent.push({ matchId: m._id, game: m.game, result: l.result, at: m.at.toISOString() });
    }
    return h;
  }

  /** Fair opponents for a game among the people I may invite. */
  async opponents(
    ctx: TenantContext,
    game: string,
    candidates: string[],
  ): Promise<OpponentSuggestion[]> {
    if (!HUB_GAME_BY_ID[game]) throw notFound('Game');
    const t = this.db.for(ctx.tenantId);
    const me = await this.rating(ctx.tenantId, ctx.userId, game);
    const ids = candidates.filter((u) => u !== ctx.userId).slice(0, 300);
    const rows = await t.game_ratings.find({ game, userId: { $in: ids } }).toArray();
    const by = new Map(rows.map((r) => [r.userId, r]));
    const list = rankOpponents(
      me,
      ids.map((u) => ({
        userId: u,
        rating: by.get(u)?.rating ?? DEFAULT_RATING,
        games: by.get(u)?.games ?? 0,
      })),
      12,
    );
    const names = await this.names(
      ctx.tenantId,
      list.map((x) => x.userId),
    );
    return list.map((x) => ({
      ...x,
      name: names.get(x.userId) ?? 'Someone',
      why: x.games
        ? x.fair
          ? `Close to your level (${x.gap} rating points apart)`
          : `${x.gap} rating points apart: a friendly match is fairer`
        : 'New to ranked play in this game',
    }));
  }

  /** Net competitive standings with the published tie-breaks. */
  async standings(ctx: TenantContext, period: string): Promise<CompetitiveRow[]> {
    const since =
      period === 'week'
        ? new Date(Date.now() - 7 * DAY_MS)
        : period === 'month'
          ? new Date(Date.now() - 30 * DAY_MS)
          : new Date(0);
    const t = this.db.for(ctx.tenantId);
    const hidden = new Set(
      (
        await t.game_prefs
          .find({ 'prefs.leaderboards': false }, { projection: { userId: 1 } })
          .toArray()
      ).map((p) => p.userId),
    );
    const rows = await t.game_matches
      .aggregate<{
        _id: string;
        earned: number;
        deducted: number;
        wins: number;
        losses: number;
        draws: number;
        firstAt: Date;
      }>([
        {
          $match: {
            counts: true,
            at: { $gte: since },
            state: { $in: ['settled', 'upheld', 'under_review'] },
          },
        },
        { $unwind: '$lines' },
        {
          $group: {
            _id: '$lines.userId',
            earned: { $sum: '$lines.earned' },
            deducted: {
              $sum: { $cond: [{ $eq: ['$state', 'under_review'] }, 0, '$lines.deducted'] },
            },
            wins: { $sum: { $cond: [{ $eq: ['$lines.result', 'win'] }, 1, 0] } },
            losses: { $sum: { $cond: [{ $eq: ['$lines.result', 'loss'] }, 1, 0] } },
            draws: { $sum: { $cond: [{ $eq: ['$lines.result', 'draw'] }, 1, 0] } },
            firstAt: { $max: '$at' },
          },
        },
      ])
      .toArray();
    const list = rows
      .filter((r) => !hidden.has(r._id) || r._id === ctx.userId)
      .map((r) => ({ ...r, net: r.earned - r.deducted, first: r.firstAt.getTime() }))
      .sort((a, b) => compareCompetitive({ ...a, firstAt: a.first }, { ...b, firstAt: b.first }));
    const top = list.slice(0, 50);
    const mine = list.findIndex((r) => r._id === ctx.userId);
    if (mine >= 50) top.push(list[mine]!);
    const names = await this.names(
      ctx.tenantId,
      top.map((r) => r._id),
    );
    return top.map((r) => ({
      rank: list.indexOf(r) + 1,
      userId: r._id,
      name: names.get(r._id) ?? 'Someone',
      earned: r.earned,
      deducted: r.deducted,
      net: r.net,
      wins: r.wins,
      losses: r.losses,
      winPercent: winRateOf(r.wins, r.losses, r.draws),
      me: r._id === ctx.userId,
    }));
  }
}
