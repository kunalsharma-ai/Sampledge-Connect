import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  LEARN_BADGES,
  LEARN_LEVELS,
  LEARN_PASS,
  LEARN_PATHS,
  LEARN_TREND_LEAST,
  LearnAnswerSchema,
  LearnItemSchema,
  LearnPrefsSchema,
  LearnSeenSchema,
  StartLearnRoundSchema,
  DEFAULT_LEARN_PREFS,
  learnDayBefore,
  learnItemKey,
  learnPathDone,
  learnRound,
  learnStreakNext,
  learnStreakNow,
  uuidv7,
  type LearnBank,
  type LearnMarked,
  type LearnMe,
  type LearnRoundView,
  SOLAR_PLANETS,
  SOLAR_QUIZZES,
  type LearnItem,
  type LearnTally,
  type LearnTrend,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { LearnMeDoc, LearnRoundDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { BANK_JSON } from './bank.js';

const SAVED_MOST = 500;
const RECENT_MOST = 24;
const RESULTS_MOST = 30;
const DAYS_KEPT = 60;
const LessonSchema = z.object({ path: z.string().max(40), lesson: z.string().max(40) }).strict();

let bank: LearnBank | null = null;
/** Read once, when the first round starts. */
const theBank = () => (bank ??= JSON.parse(BANK_JSON) as LearnBank);

const isPlanet = (i: Pick<LearnItem, 'kind' | 'id'>) =>
  i.kind === 'space' && SOLAR_PLANETS.some((p) => p.id === i.id);

/**
 * One person's Learning Hub (docs/learning-hub.md → Yours): saved things, rounds marked here and
 * never in the browser, streak, badges and paths. Only that person can read any of it. Work and
 * SampConnect accounts of the same person share one record, like their streaks.
 */
@Injectable()
export class LearningService {
  /** Who already opened what today, so one person counts once; only in memory, gone at midnight. */
  private seenDay = '';
  private readonly seen = new Set<string>();
  private trends: { at: number; list: LearnTrend[] } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
  ) {}

  private get c() {
    return this.db.learning;
  }

  private async owner(ctx: TenantContext): Promise<string> {
    return (await this.streaks.ownerOf(ctx.tenantId, ctx.userId)).userId;
  }
  /** The record, made at the first look. */
  private async mine(ctx: TenantContext): Promise<LearnMeDoc> {
    const id = await this.owner(ctx);
    const have = await this.c.me.findOne({ _id: id });
    if (have) return have;
    // Got a SampConnect profile after starting to learn: what was there moves along.
    const old = id === ctx.userId ? null : await this.c.me.findOne({ _id: ctx.userId });
    const now = new Date();
    const doc: LearnMeDoc = {
      saved: [],
      recent: [],
      prefs: DEFAULT_LEARN_PREFS,
      points: 0,
      days: {},
      streak: { n: 0, best: 0, last: null },
      results: [],
      badges: [],
      paths: {},
      dailyDone: null,
      countries: [],
      tally: { answered: 0, right: 0, rounds: 0, perfect: 0, dailies: 0, expert: 0 },
      quizzes: [],
      createdAt: now,
      ...old,
      _id: id,
      updatedAt: now,
    };
    await this.c.me.updateOne({ _id: id }, { $setOnInsert: doc }, { upsert: true });
    if (old) await this.c.me.deleteOne({ _id: ctx.userId });
    return (await this.c.me.findOne({ _id: id })) ?? doc;
  }

  /** The person's own date, at most a day from ours. */
  private day(v: unknown): string {
    const day = parse(z.string().regex(/^\d{4}-\d\d-\d\d$/), v);
    if (Math.abs(Date.parse(`${day}T12:00:00Z`) - Date.now()) > 38 * 3_600_000)
      throw new AppError('VALIDATION_FAILED', 'The date on this device is not right');
    return day;
  }

  async me(ctx: TenantContext, day: unknown): Promise<LearnMe> {
    const today = this.day(day);
    const m = await this.mine(ctx);
    return {
      saved: m.saved,
      recent: m.recent,
      prefs: { ...DEFAULT_LEARN_PREFS, ...m.prefs },
      points: m.points,
      // The database makes { 0, 1 } of what $inc counts.
      days: Object.fromEntries(Object.entries(m.days).map(([d, n]) => [d, [n[0] ?? 0, n[1] ?? 0]])),
      streak: { now: learnStreakNow(m.streak, today), best: m.streak.best },
      results: m.results,
      badges: m.badges,
      paths: m.paths,
      dailyDone: m.dailyDone,
      countries: m.countries.length,
    };
  }

  async save(ctx: TenantContext, body: unknown) {
    const item = parse(LearnItemSchema, body);
    const m = await this.mine(ctx);
    const key = learnItemKey(item);
    if (m.saved.some((x) => learnItemKey(x) === key)) return { ok: true };
    const r = await this.c.me.updateOne(
      {
        _id: m._id,
        saved: { $not: { $elemMatch: { kind: item.kind, id: item.id } } },
        [`saved.${SAVED_MOST - 1}`]: { $exists: false },
      },
      { $push: { saved: { $each: [{ ...item, at: new Date().toISOString() }], $position: 0 } } },
    );
    if (!r.matchedCount && m.saved.length >= SAVED_MOST)
      throw new AppError('CONFLICT', `You can save up to ${SAVED_MOST} things. Remove some first.`);
    await this.award(m._id);
    return { ok: true };
  }
  async unsave(ctx: TenantContext, key: string) {
    const cut = key.indexOf(':');
    const { _id } = await this.mine(ctx);
    await this.c.me.updateOne(
      { _id },
      { $pull: { saved: { kind: key.slice(0, cut) as 'thing', id: key.slice(cut + 1) } } },
    );
    return { ok: true };
  }

  async recent(ctx: TenantContext, body: unknown) {
    const item = parse(LearnItemSchema, body);
    const m = await this.mine(ctx);
    if (!m.prefs.history) return { ok: true };
    await this.c.me.updateOne(
      { _id: m._id },
      { $pull: { recent: { kind: item.kind, id: item.id } } },
    );
    await this.c.me.updateOne(
      { _id: m._id },
      {
        $push: {
          recent: {
            $each: [{ ...item, at: new Date().toISOString() }],
            $position: 0,
            $slice: RECENT_MOST,
          },
        },
        ...(item.kind === 'country' && /^[A-Z]{2}$/.test(item.id)
          ? { $addToSet: { countries: item.id } }
          : isPlanet(item)
            ? { $addToSet: { worlds: item.id } }
            : {}),
      },
    );
    if (
      (item.kind === 'country' && !m.countries.includes(item.id)) ||
      (isPlanet(item) && !m.worlds?.includes(item.id))
    )
      await this.award(m._id);
    return { ok: true };
  }
  async clearRecent(ctx: TenantContext) {
    const { _id } = await this.mine(ctx);
    await this.c.me.updateOne({ _id }, { $set: { recent: [] } });
    return { ok: true };
  }

  async prefs(ctx: TenantContext, body: unknown) {
    const p = parse(LearnPrefsSchema, body);
    const m = await this.mine(ctx);
    await this.c.me.updateOne(
      { _id: m._id },
      {
        $set: {
          prefs: { ...DEFAULT_LEARN_PREFS, ...m.prefs, ...p },
          updatedAt: new Date(),
          ...(p.history === false ? { recent: [] } : {}),
        },
      },
    );
    return { ok: true };
  }

  /** A step that is read; quiz steps are ticked off by their round. */
  async lesson(ctx: TenantContext, body: unknown) {
    const { path, lesson } = parse(LessonSchema, body);
    const l = LEARN_PATHS.find((p) => p.id === path)?.lessons.find((x) => x.id === lesson);
    if (!l) throw notFound('Step');
    if ('quiz' in l.open)
      throw new AppError('VALIDATION_FAILED', 'This step is finished by its quiz');
    const { _id } = await this.mine(ctx);
    await this.c.me.updateOne({ _id }, { $addToSet: { [`paths.${path}`]: lesson } });
    await this.award(_id);
    return { ok: true };
  }

  // ─── rounds ───────────────────────────────────────────────────────────────

  private questions(r: Pick<LearnRoundDoc, 'quiz' | 'level' | 'seed'>) {
    return learnRound(theBank(), r.quiz, r.level, r.seed);
  }

  async start(ctx: TenantContext, body: unknown): Promise<LearnRoundView> {
    const q = parse(StartLearnRoundSchema, body);
    const day = this.day(q.day);
    const m = await this.mine(ctx);
    if (q.daily && m.dailyDone && m.dailyDone >= day)
      throw new AppError('CONFLICT', 'You have done today’s challenge. The next one is tomorrow.');
    const step = LEARN_PATHS.find((p) => p.id === q.path)?.lessons.find((l) => l.id === q.lesson);
    const forStep = step && 'quiz' in step.open ? step.open : null;
    if ((q.path || q.lesson) && !forStep) throw notFound('Step');
    const doc: LearnRoundDoc = {
      _id: uuidv7(),
      owner: m._id,
      quiz: q.daily ? 'mixed' : (forStep?.quiz ?? q.quiz),
      level: q.daily ? 'intermediate' : (forStep?.level ?? q.level),
      daily: q.daily,
      day,
      path: forStep ? q.path! : null,
      lesson: forStep ? q.lesson! : null,
      // The daily one is the same for everybody on that date.
      seed: q.daily ? `daily ${day}` : randomBytes(9).toString('base64url'),
      answers: [],
      createdAt: new Date(),
    };
    const questions = this.questions(doc);
    await this.c.rounds.insertOne(doc);
    return {
      id: doc._id,
      quiz: doc.quiz,
      level: doc.level,
      daily: doc.daily,
      questions: questions.map(({ right: _r, why: _w, ...x }) => x),
    };
  }

  async answer(ctx: TenantContext, id: string, body: unknown): Promise<LearnMarked> {
    const { at, choice } = parse(LearnAnswerSchema, body);
    const owner = await this.owner(ctx);
    const r = await this.c.rounds.findOne({ _id: id, owner });
    if (!r) throw notFound('Round');
    const questions = this.questions(r);
    const q = questions[at];
    if (!q || choice >= q.options.length) throw new AppError('VALIDATION_FAILED', 'No such answer');
    const ok = q.right === choice;
    const took = await this.c.rounds.updateOne(
      { _id: id, owner, answers: { $size: at } },
      { $push: { answers: ok } },
    );
    if (!took.modifiedCount) {
      // The same answer sent again after a lost connection gets the same reply, and counts once.
      if (at >= r.answers.length) throw new AppError('CONFLICT', 'Answer the questions in order');
      return { ok, right: q.right, why: q.why };
    }
    await this.c.me.updateOne(
      { _id: owner },
      {
        $inc: {
          [`days.${r.day}.0`]: 1,
          [`days.${r.day}.1`]: ok ? 1 : 0,
          'tally.answered': 1,
          'tally.right': ok ? 1 : 0,
          points: ok ? LEARN_LEVELS[r.level].points : 0,
        },
      },
    );
    if (at === 0) await this.keepStreak(owner, r.day);
    const marked: LearnMarked = { ok, right: q.right, why: q.why };
    if (at + 1 < questions.length) return marked;
    return { ...marked, result: await this.finish(owner, r, [...r.answers, ok]) };
  }

  private async keepStreak(owner: string, day: string) {
    const m = await this.c.me.findOne({ _id: owner }, { projection: { streak: 1, days: 1 } });
    if (!m) return;
    const next = learnStreakNext(m.streak, day);
    let oldest = day;
    for (let i = 0; i < DAYS_KEPT; i++) oldest = learnDayBefore(oldest);
    const gone = Object.keys(m.days).filter((d) => d < oldest);
    await this.c.me.updateOne(
      { _id: owner, 'streak.last': m.streak.last },
      {
        $set: { streak: next, lastDay: new Date(`${day}T00:00:00Z`) },
        ...(gone.length ? { $unset: Object.fromEntries(gone.map((d) => [`days.${d}`, ''])) } : {}),
      },
    );
  }

  private async finish(owner: string, r: LearnRoundDoc, answers: boolean[]) {
    const right = answers.filter(Boolean).length;
    const total = answers.length;
    const passed = !!r.path && right >= LEARN_PASS;
    await this.c.me.updateOne(
      { _id: owner },
      {
        $inc: {
          'tally.rounds': 1,
          'tally.perfect': right === total ? 1 : 0,
          'tally.dailies': r.daily ? 1 : 0,
          'tally.expert': r.level === 'expert' && right >= 8 ? 1 : 0,
        },
        $addToSet: {
          quizzes: r.quiz,
          ...(passed ? { [`paths.${r.path}`]: r.lesson! } : {}),
        },
        $push: {
          results: {
            $each: [
              {
                at: new Date().toISOString(),
                quiz: r.quiz,
                level: r.level,
                daily: r.daily,
                right,
                total,
              },
            ],
            $position: 0,
            $slice: RESULTS_MOST,
          },
        },
        ...(r.daily ? { $max: { dailyDone: r.day } } : {}),
      },
    );
    return {
      right,
      total,
      points: right * LEARN_LEVELS[r.level].points,
      badges: await this.award(owner),
      lesson: passed,
    };
  }

  /** Badges that are earned now and weren't before. */
  private async award(owner: string): Promise<string[]> {
    const m = await this.c.me.findOne({ _id: owner });
    if (!m) return [];
    const tally: LearnTally = {
      ...m.tally,
      best: m.streak.best,
      saved: m.saved.length,
      countries: m.countries.length,
      paths: LEARN_PATHS.filter((p) => learnPathDone(p, m.paths[p.id])).length,
      quizzes: m.quizzes.length,
      worlds: m.worlds?.length ?? 0,
      space: m.quizzes.filter((q) => q in SOLAR_QUIZZES).length,
    };
    const have = new Set(m.badges.map((b) => b.id));
    const fresh = LEARN_BADGES.filter((b) => !have.has(b.id) && tally[b.of] >= b.need);
    const out: string[] = [];
    for (const b of fresh) {
      const r = await this.c.me.updateOne(
        { _id: owner, 'badges.id': { $ne: b.id } },
        { $push: { badges: { id: b.id, at: new Date().toISOString() } } },
      );
      if (r.modifiedCount) out.push(b.id);
    }
    return out;
  }

  // ─── what is popular ──────────────────────────────────────────────────────

  /** Counts that somebody opened a category or a country; who it was is not written down. */
  async countSeen(ctx: TenantContext, body: unknown) {
    const { topic } = parse(LearnSeenSchema, body);
    const day = new Date().toISOString().slice(0, 10);
    if (day !== this.seenDay || this.seen.size > 200_000) {
      this.seenDay = day;
      this.seen.clear();
    }
    const key = `${await this.owner(ctx)} ${topic}`;
    if (this.seen.has(key)) return { ok: true };
    this.seen.add(key);
    await this.c.seen.updateOne(
      { _id: `${day} ${topic}` },
      { $inc: { n: 1 }, $setOnInsert: { day, topic, at: new Date() } },
      { upsert: true },
    );
    return { ok: true };
  }
  /** The last seven days, only what enough people opened. */
  async trending(): Promise<LearnTrend[]> {
    if (this.trends && Date.now() - this.trends.at < 5 * 60_000) return this.trends.list;
    const from = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
    const rows = await this.c.seen
      .aggregate<{ _id: string; n: number }>([
        { $match: { day: { $gte: from } } },
        { $group: { _id: '$topic', n: { $sum: '$n' } } },
        { $match: { n: { $gte: LEARN_TREND_LEAST } } },
        { $sort: { n: -1, _id: 1 } },
        { $limit: 40 },
      ])
      .toArray();
    const list = rows.map((r) => ({ topic: r._id, n: r.n }));
    this.trends = { at: Date.now(), list };
    return list;
  }
}
