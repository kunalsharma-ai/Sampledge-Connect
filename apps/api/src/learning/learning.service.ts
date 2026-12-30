import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  LEARN_BADGES,
  LEARN_CIRCLES,
  LEARN_CLASSIC_QUIZZES,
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
  isLearnSubject,
  learnItemKey,
  learnLevelOf,
  learnPathDone,
  learnRound,
  learnStreakNext,
  learnStreakNow,
  learnWeekOf,
  uuidv7,
  type LearnBank,
  type LearnBoard,
  type LearnCertificate,
  type LearnCircle,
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
import { StreakPeople, ownerKey } from '../streaks/people.service.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { BANK_JSON } from './bank.js';

const SAVED_MOST = 500;
const RECENT_MOST = 24;
const RESULTS_MOST = 30;
const DAYS_KEPT = 60;
const BOARD_READ = 1000;
const BOARD_SHOWN = 50;
const DAY = 86_400_000;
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
    private readonly people: StreakPeople,
  ) {}

  private get c() {
    return this.db.learning;
  }

  async owner(ctx: TenantContext): Promise<string> {
    return (await this.streaks.ownerOf(ctx.tenantId, ctx.userId)).userId;
  }
  /** The record, made at the first look. */
  async mine(ctx: TenantContext): Promise<LearnMeDoc> {
    const owner = await this.streaks.ownerOf(ctx.tenantId, ctx.userId);
    const id = owner.userId;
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
      ...(old?.owner ? { owner } : {}),
      _id: id,
      updatedAt: now,
    };
    await this.c.me.updateOne({ _id: id }, { $setOnInsert: doc }, { upsert: true });
    if (old) {
      await this.c.reading.updateMany({ owner: ctx.userId }, { $set: { owner: id } });
      await this.c.me.deleteOne({ _id: ctx.userId });
    }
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
      weeklyDone: m.weeklyDone ?? null,
      finished: m.finished ?? {},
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
          ...(p.board ? { owner: await this.streaks.ownerOf(ctx.tenantId, ctx.userId) } : {}),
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

  /** Only for a journey the server saw finished. */
  async certificate(ctx: TenantContext, id: string): Promise<LearnCertificate> {
    const path = LEARN_PATHS.find((p) => p.id === id);
    const at = (await this.mine(ctx)).finished?.[id];
    if (!path || !at) throw notFound('Finished journey');
    const card = await this.people.card(await this.streaks.ownerOf(ctx.tenantId, ctx.userId));
    return { name: card?.name ?? '', label: path.label, at };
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
    const quiz = q.daily ? 'mixed' : (forStep?.quiz ?? q.quiz);
    const week = quiz === 'weekly' ? learnWeekOf(day) : null;
    if (week && m.weeklyDone && m.weeklyDone >= week)
      throw new AppError('CONFLICT', 'You have done this week’s challenge. The next one starts on Monday.'); // prettier-ignore
    const doc: LearnRoundDoc = {
      // One id per challenge: whoever leaves it goes on where they stopped, and can't start over.
      _id: week ? `week-${week}-${m._id}` : q.daily ? `day-${day}-${m._id}` : uuidv7(),
      owner: m._id,
      quiz,
      level: q.daily ? 'intermediate' : learnLevelOf(quiz, forStep?.level ?? q.level),
      daily: q.daily,
      day,
      path: forStep ? q.path! : null,
      lesson: forStep ? q.lesson! : null,
      // The daily one is the same for everybody on that date.
      seed: week ? `weekly ${week}` : q.daily ? `daily ${day}` : randomBytes(9).toString('base64url'), // prettier-ignore
      answers: [],
      ...(week
        ? { until: new Date(Date.parse(`${week}T00:00:00Z`) + 9 * DAY) }
        : { createdAt: new Date() }),
    };
    const questions = this.questions(doc);
    let done: boolean[] = [];
    if (week || q.daily) {
      await this.c.rounds.updateOne({ _id: doc._id }, { $setOnInsert: doc }, { upsert: true });
      done = (await this.c.rounds.findOne({ _id: doc._id }))?.answers ?? [];
    } else await this.c.rounds.insertOne(doc);
    return {
      id: doc._id,
      quiz: doc.quiz,
      level: doc.level,
      daily: doc.daily,
      questions: questions.map(({ right: _r, why: _w, ...x }) => x),
      ...(done.length ? { done } : {}),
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
    const weekly = r.quiz === 'weekly';
    await this.c.me.updateOne(
      { _id: owner },
      {
        $inc: {
          'tally.rounds': 1,
          'tally.perfect': right === total ? 1 : 0,
          'tally.dailies': r.daily ? 1 : 0,
          'tally.expert': r.level === 'expert' && right >= 8 ? 1 : 0,
          'tally.weeklies': weekly ? 1 : 0,
          // Only what is the same for everybody counts on the leaderboard.
          ...(weekly || r.daily ? { [`challenge.${r.day.slice(0, 7)}`]: right } : {}),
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
        ...(r.daily
          ? { $max: { dailyDone: r.day } }
          : weekly
            ? { $max: { weeklyDone: learnWeekOf(r.day) } }
            : {}),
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
    const finished = LEARN_PATHS.filter((p) => learnPathDone(p, m.paths[p.id]));
    const dated = finished.filter((p) => !m.finished?.[p.id]);
    if (dated.length)
      await this.c.me.updateOne(
        { _id: owner },
        { $set: Object.fromEntries(dated.map((p) => [`finished.${p.id}`, new Date().toISOString()])) }, // prettier-ignore
      );
    const classic = new Set<string>(LEARN_CLASSIC_QUIZZES);
    const tally: LearnTally = {
      ...m.tally,
      weeklies: m.tally.weeklies ?? 0,
      best: m.streak.best,
      saved: m.saved.length,
      countries: m.countries.length,
      paths: finished.length,
      journeys: finished.filter((p) => isLearnSubject(p.id)).length,
      quizzes: m.quizzes.filter((q) => classic.has(q)).length,
      subjects: m.quizzes.filter(isLearnSubject).length,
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

  // ─── knowledge leaderboard ────────────────────────────────────────────────

  /**
   * This month's right answers in the daily and weekly challenges, of the people who joined. Who
   * sees whom follows the same rule as the streak boards (people.service.ts): blocks, private
   * accounts and what each organization shows outside count here too.
   */
  async board(ctx: TenantContext, circle: unknown, day: unknown): Promise<LearnBoard> {
    const which = parse(z.enum(Object.keys(LEARN_CIRCLES) as [LearnCircle]).catch('mine'), circle);
    const month = this.day(day).slice(0, 7);
    const m = await this.mine(ctx);
    const joined = !!m.prefs.board;
    const key = `challenge.${month}`;
    const [rows, viewer] = await Promise.all([
      this.c.me
        .find(
          { 'prefs.board': true, [key]: { $gt: 0 } },
          { projection: { owner: 1, challenge: 1 }, sort: { [key]: -1 }, limit: BOARD_READ },
        )
        .toArray(),
      this.streaks
        .ownerOf(ctx.tenantId, ctx.userId)
        .then((owner) => this.people.viewer(ctx, owner)),
    ]);
    const known = rows.filter((r) => r.owner);
    const cards = await this.people.cards(known.map((r) => ownerKey(r.owner!)));
    const out: LearnBoard['rows'] = [];
    for (const r of known) {
      const card = cards.get(ownerKey(r.owner!));
      if (!card || !this.people.listed(viewer, card, which === 'everyone')) continue;
      const f = this.people.facts(viewer, card);
      if (which === 'mine' && !f.self && !f.connected && !f.colleague) continue;
      const score = r.challenge![month]!;
      const { userId, name, avatarUrl, handle, me } = this.people.person(viewer, card);
      const last = out.at(-1);
      // Equal scores share a place.
      const rank = last?.score === score ? last.rank : out.length + 1;
      out.push({ userId, name, avatarUrl, handle, me, rank, score });
    }
    return {
      month,
      joined,
      score: m.challenge?.[month] ?? 0,
      rows: out.filter((r, i) => i < BOARD_SHOWN || r.me),
    };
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
