import { Injectable } from '@nestjs/common';
import {
  LU_BADGES,
  LU_KNOWN_DAYS,
  LU_PASS,
  LU_RATES,
  LU_XP,
  LuAnswerSchema,
  LuMyWordsQuerySchema,
  LuPrefsSchema,
  LuRateSchema,
  LuReportSchema,
  LuStartSchema,
  learnOfDay,
  learnStreakNext,
  learnStreakNow,
  luMark,
  luNextIn,
  luPlain,
  uuidv7,
  type LuAnswered,
  type LuBadgeId,
  type LuCard,
  type LuCourseView,
  type LuFinished,
  type LuHome,
  type LuLearning,
  type LuLevel,
  type LuMyWords,
  type LuPrefs,
  type LuRate,
  type LuRound,
  type LuStep,
} from '@sampledge/contracts';
import type { UpdateFilter } from 'mongodb';
import { z } from 'zod';
import { AppError, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { newId } from '../../database/tenant-db.js';
import { StreaksService } from '../../streaks/streaks.service.js';
import { tell, type Book, type Course, type Lesson, type Live } from './book.js';
import type { LuCardDoc, LuKey, LuMeDoc, LuRoundDoc } from './docs.js';
import { LanguageStore } from './language-store.service.js';
import { PREPARED } from './prepared/index.js';
import { ladder, lessonSteps, mixSteps } from './questions.js';

const DAYS_KEPT = 90;
const PAGE = 40;
/** A pause longer than this is not learning time. */
const PAUSE = 90;
const LADDER_EACH = 6;
const LADDER_ASKED = 10;
const closed = (text: string) => new AppError('CONFLICT', text);
const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const daysTo = (from: string, to: string) =>
  Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000));

/**
 * One person learning (docs/language-universe.md → Learning). Rounds are made and marked here, so
 * nothing is earned by asking twice, and nobody but that person can read any of it.
 */
@Injectable()
export class LanguageLearnService {
  /** Tests make it predictable. */
  dice = Math.random;
  constructor(
    private readonly store: LanguageStore,
    private readonly streaks: StreaksService,
  ) {}
  private get c() {
    return this.store.c;
  }
  private async owner(ctx: TenantContext) {
    return (await this.streaks.ownerOf(ctx.tenantId, ctx.userId)).userId;
  }
  private async mine(ctx: TenantContext): Promise<LuMeDoc> {
    const id = await this.owner(ctx);
    const have = await this.c.me.findOne({ _id: id });
    if (have) return have;
    const now = new Date();
    const doc: LuMeDoc = {
      _id: id, prefs: {}, xp: 0, days: {}, streak: { n: 0, best: 0, last: null }, done: [], langs: [],
      placed: [], tests: { right: 0, of: 0 }, heard: 0, daily: null, votes: [], badges: [],
      createdAt: now, updatedAt: now,
    }; // prettier-ignore
    await this.c.me.updateOne({ _id: id }, { $setOnInsert: doc }, { upsert: true });
    return doc;
  }
  private day(v: unknown): string {
    const day = parse(z.string().regex(/^\d{4}-\d\d-\d\d$/), v);
    if (Math.abs(Date.parse(`${day}T12:00:00Z`) - Date.now()) > 38 * 3_600_000)
      throw new AppError('VALIDATION_FAILED', 'The date on this device is not right');
    return day;
  }
  private async open(): Promise<Book> {
    const [policy, book] = await Promise.all([this.store.policy(), this.store.book()]);
    if (!policy.on) throw new AppError('FORBIDDEN', 'Language Universe is closed at the moment');
    return book;
  }
  /** English unless they chose, and never the language they learn. */
  private prefs(m: LuMeDoc): LuPrefs {
    return { base: 'en', goal: 'Fun', minutes: 10, ...m.prefs };
  }
  private baseFor(book: Book, lang: string, base: string) {
    const all = book.bases(lang);
    return all.includes(base) ? base : base !== lang && book.language(base) && lang !== 'en' ? base : (all.find((b) => b === 'en') ?? all[0] ?? 'en'); // prettier-ignore
  }

  /** What of a course somebody may open: in order, or straight away after the level test. */
  private standing(m: LuMeDoc, c: Course) {
    const done = new Set(m.done.map((d) => d.id));
    const placed = Math.max(-1, ...m.placed.map((p) => c.lessons.findIndex((l) => l.id === p.id)));
    const far = Math.max(-1, ...c.lessons.map((l, i) => (done.has(l.id) ? i : -1)));
    const state = c.lessons.map((l, i) =>
      done.has(l.id) ? 'done' : i <= Math.max(placed, far + 1) ? 'open' : 'closed',
    );
    const next = state.findIndex((s, i) => s === 'open' && i >= placed);
    return { state, done: state.filter((s) => s === 'done').length, next: next < 0 ? state.indexOf('open') : next }; // prettier-ignore
  }
  private met(m: LuMeDoc, c: Course): Lesson[] {
    const done = new Set(m.done.map((d) => d.id));
    return c.lessons.filter((l) => done.has(l.id) && l.data.words.length);
  }
  private learning(book: Book, m: LuMeDoc, base: string): LuLearning[] {
    return m.langs.flatMap((l): LuLearning[] => {
      const c = book.courseOf(l.lang, l.level);
      if (!c) return [];
      const s = this.standing(m, c);
      const next = c.lessons[s.next];
      return [{ lang: l.lang, level: l.level, title: tell(c.data.title, base), next: next ? { key: next.key, title: tell(next.data.title, base) } : null, done: s.done, lessons: c.lessons.length, at: l.at.toISOString() }]; // prettier-ignore
    });
  }

  async home(ctx: TenantContext, day: unknown): Promise<LuHome> {
    const today = this.day(day);
    const [policy, m] = await Promise.all([this.store.policy(), this.mine(ctx)]);
    const book = await this.store.book();
    const prefs = this.prefs(m);
    const open = new Set(policy.on ? book.open() : []);
    const learning = policy.on ? this.learning(book, m, prefs.base) : [];
    const words = await this.c.cards.countDocuments({ owner: m._id, due: { $ne: null } });
    const now = learning[0];
    let todays: LuHome['today'] = null;
    if (now) {
      const c = book.courseOf(now.lang, now.level)!;
      const base = this.baseFor(book, now.lang, prefs.base);
      // From what is close to where they stand, so it is neither old nor far too hard.
      const near = c.lessons.slice(0, Math.max(3, now.done + 2));
      const pick = <T>(all: (T | undefined)[], salt: number) => learnOfDay(all.filter((x): x is T => !!x), today, salt); // prettier-ignore
      const w = pick(near.flatMap((l) => l.data.words.map((k) => book.get(now.lang, 'word', k))), 3); // prettier-ignore
      const s = pick(near.flatMap((l) => l.data.sentences.map((k) => book.get(now.lang, 'sentence', k))), 5); // prettier-ignore
      todays = {
        lang: now.lang,
        word: w ? book.word(w, base) : null,
        sentence: s ? book.sentence(s, base) : null,
        cards: await this.c.cards.countDocuments({ owner: m._id, lang: now.lang, due: { $ne: null, $lte: today } }), // prettier-ignore
        daily: m.daily === today ? 'done' : this.met(m, c).length ? 'open' : 'later',
      };
    }
    const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
    return {
      policy,
      prefs,
      languages: book.languages.map((l) => ({
        ...l,
        open: open.has(l.code),
        beta: open.has(l.code) && book.beta(l.code),
        soon: !open.has(l.code) && l.code in PREPARED,
        levels: open.has(l.code) ? book.levels(l.code) : [],
        bases: open.has(l.code) ? book.bases(l.code) : [],
        wanted: m.votes.includes(l.code),
      })),
      learning,
      today: todays,
      me: {
        xp: m.xp,
        streak: learnStreakNow(m.streak, today),
        words,
        right: m.tests.of ? Math.round((m.tests.right / m.tests.of) * 100) : null,
        week: week.map((d) => ({ day: d, minutes: Math.round((m.days[d]?.s ?? 0) / 60), xp: m.days[d]?.x ?? 0 })), // prettier-ignore
        badges: m.badges,
      },
    };
  }
  async setPrefs(ctx: TenantContext, body: unknown) {
    const p = parse(LuPrefsSchema, body);
    const m = await this.mine(ctx);
    if (p.base && !(await this.store.book()).language(p.base))
      throw new AppError('VALIDATION_FAILED', 'Choose a language from the list');
    const $set = Object.fromEntries(Object.entries(p).map(([k, v]) => [`prefs.${k}`, v]));
    if (Object.keys($set).length) await this.c.me.updateOne({ _id: m._id }, { $set });
    return this.prefs({ ...m, prefs: { ...m.prefs, ...(p as Partial<LuPrefs>) } });
  }
  async vote(ctx: TenantContext, body: unknown) {
    const { lang, on } = parse(z.object({ lang: z.string().max(10), on: z.boolean() }).strict(), body); // prettier-ignore
    const m = await this.mine(ctx);
    if (!(await this.store.book()).language(lang)) throw notFound('Language');
    await this.c.me.updateOne({ _id: m._id }, on ? { $addToSet: { votes: lang } } : { $pull: { votes: lang } }); // prettier-ignore
    return { ok: true };
  }

  async course(ctx: TenantContext, lang: string, query: { base?: unknown; level?: unknown }): Promise<LuCourseView> {
    const book = await this.open();
    const m = await this.mine(ctx);
    const levels = book.levels(lang);
    const level = levels.find((l) => l === query.level) ?? m.langs.find((l) => l.lang === lang && levels.includes(l.level))?.level ?? levels[0];
    const c = level && book.courseOf(lang, level);
    if (!c) throw notFound('Course');
    const base = this.baseFor(book, lang, String(query.base ?? this.prefs(m).base));
    const { state, done } = this.standing(m, c);
    const at = new Map(c.lessons.map((l, i) => [l.key, i]));
    const metAt = (kind: 'grammar' | 'talk' | 'reading') => {
      const seen = new Map<string, boolean>();
      c.lessons.forEach((l, i) => {
        const key = l.data[kind];
        if (key) seen.set(key, seen.get(key) || state[i] !== 'closed');
      });
      return [...seen];
    };
    return {
      lang: book.language(lang)!,
      level: c.level,
      beta: c.beta,
      title: tell(c.data.title, base),
      aim: tell(c.data.aim, base),
      words: new Set(c.lessons.flatMap((l) => l.data.words)).size,
      sentences: new Set(c.lessons.flatMap((l) => l.data.sentences)).size,
      units: c.units.map((u) => ({
        title: tell(u.title, base),
        lessons: u.lessons.map((l) => ({
          key: l.key,
          title: tell(l.data.title, base),
          art: l.data.art,
          test: l.data.test,
          words: l.data.words.length,
          sentences: l.data.sentences.length,
          state: state[at.get(l.key)!] as 'done',
        })),
      })),
      done,
      lessons: c.lessons.length,
      bases: c.bases,
      grammar: metAt('grammar').map(([key, met]) => ({ key, met, title: tell(book.get(lang, 'grammar', key)!.data.title, base) })),
      talks: metAt('talk').map(([key, met]) => {
        const d = book.get(lang, 'talk', key)!.data;
        return { key, met, title: tell(d.title, base), scene: tell(d.scene, base), art: d.art };
      }),
      readings: metAt('reading').map(([key, met]) => ({ key, met, title: tell(book.get(lang, 'reading', key)!.data.title, base) })),
      lab: book.of(lang, 'lab').filter((e) => e.level === c.level).map((e) => ({
        id: e.id,
        mean: tell(e.data.mean, base),
        ways: e.data.ways.map((w) => ({ text: w.text, tone: w.tone, note: tell(w.note, base) })),
        note: tell(e.data.note, base),
      })),
      levels,
    };
  } // prettier-ignore

  // ─── rounds ───────────────────────────────────────────────────────────────

  async start(ctx: TenantContext, body: unknown): Promise<LuRound> {
    const p = parse(LuStartSchema, body);
    this.day(p.day);
    const book = await this.open();
    const m = await this.mine(ctx);
    const base = this.baseFor(book, p.lang, p.base);
    const found = p.key ? this.where(book, p.lang, p.kind, p.key) : null;
    const level = found?.course.level ?? m.langs.find((l) => l.lang === p.lang)?.level;
    const course = found?.course ?? (level && book.courseOf(p.lang, level)) ?? book.coursesWith(p.lang)[0]; // prettier-ignore
    if (!course) throw notFound('Course');
    const { state } = this.standing(m, course);
    if (p.key && (!found || state[found.at] === 'closed'))
      throw closed('Finish the lessons before it first');
    if (!p.key && !['level', 'daily', 'listen'].includes(p.kind)) throw notFound('Lesson');
    const lesson = found?.lesson;
    const kind = p.kind === 'lesson' && lesson?.data.test ? 'test' : p.kind;

    // Left in the middle: it goes on where it was.
    if (kind === 'lesson' || kind === 'test') {
      const half = await this.c.rounds.findOne(
        { owner: m._id, lang: p.lang, base, kind, key: p.key!, done: false },
        { sort: { createdAt: -1 } },
      );
      if (half && kind === 'lesson' && Object.keys(half.marks).length) return view(half);
      if (half && kind === 'test') return view(half);
    }

    const doc: LuRoundDoc = {
      _id: uuidv7(), owner: m._id, lang: p.lang, base, kind, key: p.key ?? null, level: course.level, day: p.day,
      title: '', aim: '', art: 'target', steps: [], keys: {}, marks: {}, words: [], last: new Date(), done: false, createdAt: new Date(),
    }; // prettier-ignore
    const met = this.met(m, course);
    const single = (s: { steps: LuStep[]; keys: Record<string, LuKey> }) => Object.assign(doc, s);
    if (kind === 'lesson') {
      Object.assign(doc, lessonSteps(book, course, found!.at, base, this.dice), { title: tell(lesson!.data.title, base), aim: tell(lesson!.data.aim, base), art: lesson!.data.art }); // prettier-ignore
    } else if (kind === 'test') {
      // Over everything since the test before it.
      const before = course.lessons.slice(0, found!.at);
      const from = before.findLastIndex((l) => l.data.test) + 1;
      single(mixSteps(book, course, before.slice(from).length ? before.slice(from) : before, base, 12, 'test', this.dice)); // prettier-ignore
      Object.assign(doc, { title: tell(lesson!.data.title, base), aim: tell(lesson!.data.aim, base), art: lesson!.data.art }); // prettier-ignore
    } else if (kind === 'daily' || kind === 'listen') {
      if (!met.length) throw closed('Finish your first lesson. Then this has words to ask you.');
      single(mixSteps(book, course, met, base, kind === 'daily' ? 5 : 8, kind, this.dice));
      if (kind === 'listen') doc.art = 'note';
    } else if (kind === 'level') {
      const pool = ladder(book, course, base, LADDER_EACH, this.dice);
      const at = Math.min(1, pool.length - 1);
      const first = pool[at]?.[0] ?? pool.flat()[0];
      if (!first || pool.length < 2) throw closed('There are too few lessons to find a level yet');
      doc.ladder = { pool, at, starts: course.units.map((u) => ({ unit: tell(u.title, base), lesson: u.lessons[0]!.key })) }; // prettier-ignore
      this.ask(doc, at);
    } else {
      const e = book.get(p.lang, kind, p.key!)!;
      const only = lessonSteps(book, course, found!.at, base, this.dice);
      // The part of the lesson that is about it, with its questions.
      const from = only.steps.findIndex((s) => s.k === kind);
      let to = from + 1;
      while (only.steps[to]?.k === 'pick' && (only.steps[to] as { ask: string }).ask === 'own') to++; // prettier-ignore
      const steps = [...only.steps.slice(from, to), ...(kind === 'grammar' ? only.steps.filter((s) => s.k === 'order') : [])]; // prettier-ignore
      const qs = new Set(steps.flatMap((s) => ('q' in s ? [String(s.q)] : [])));
      single({ steps, keys: Object.fromEntries(Object.entries(only.keys).filter(([q]) => qs.has(q))) }); // prettier-ignore
      Object.assign(doc, { title: tell((e as Live<'grammar'>).data.title, base), art: { grammar: 'headgears', reading: 'openbook', talk: 'people' }[kind] }); // prettier-ignore
    }
    await this.c.rounds.insertOne(doc);
    if (kind !== 'level') await this.touch(m, p.lang, course.level);
    return view(doc);
  }
  /** The first lesson that teaches it, which decides whether it is open. */
  private where(book: Book, lang: string, kind: string, key: string) {
    if (kind === 'lesson' || kind === 'test') return book.lesson(lang, key);
    if (kind !== 'grammar' && kind !== 'talk' && kind !== 'reading') return null;
    for (const course of book.coursesWith(lang)) {
      const at = course.lessons.findIndex((l) => l.data[kind] === key);
      if (at >= 0) return { course, lesson: course.lessons[at]!, at };
    }
    return null;
  }
  /** The language somebody used last stands first. */
  private async touch(m: LuMeDoc, lang: string, level: LuLevel) {
    const langs = [{ lang, level, at: new Date() }, ...m.langs.filter((l) => l.lang !== lang)];
    await this.c.me.updateOne({ _id: m._id }, { $set: { langs: langs.slice(0, 20), updatedAt: new Date() } }); // prettier-ignore
  }
  /** The next question of a level test, from the unit it stands at or the nearest one with any left. */
  private ask(doc: LuRoundDoc, want: number): LuStep | undefined {
    const l = doc.ladder!;
    const near = l.pool.map((_, i) => i).sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
    const at = near.find((i) => l.pool[i]!.length);
    if (at === undefined) return undefined;
    l.at = at;
    const { step, key } = l.pool[at]!.shift()!;
    doc.steps.push(step);
    doc.keys[step.q] = key;
    return step;
  }

  async answer(ctx: TenantContext, id: string, body: unknown): Promise<LuAnswered> {
    const p = parse(LuAnswerSchema, body);
    const owner = await this.owner(ctx);
    const r = await this.c.rounds.findOne({ _id: id, owner });
    if (!r) throw notFound('Lesson');
    const key = r.keys[p.q];
    const step = r.steps.find((s) => 'q' in s && s.q === p.q);
    if (!key || !step || !('q' in step)) throw notFound('Question');
    const before = r.marks[p.q];
    // The first answer counts; sent again it gets the same mark.
    if (before && !before.again) return before;
    const said = Array.isArray(p.answer) ? p.answer.join(' ') : String(p.answer);
    let is: LuAnswered['is'];
    if (key.is === 'pick') is = p.answer === key.right ? 'right' : 'wrong';
    else is = luMark(said, key.accept);
    const again = key.is === 'text' && is === 'wrong' && !step.test && key.tries < 1;
    const mark: LuAnswered = {
      is,
      answer: again ? '' : key.answer,
      why: again ? '' : key.why,
      given: typeof p.answer === 'number' ? p.answer : null,
      again,
    };
    const now = new Date();
    if (r.ladder && Object.keys(r.marks).length + 1 < LADDER_ASKED) {
      const was = r.ladder.at;
      const next = this.ask(r, Math.max(0, Math.min(r.ladder.pool.length - 1, was + (is === 'wrong' ? -1 : 1)))); // prettier-ignore
      if (next) mark.next = next;
    }
    const w = await this.c.rounds.updateOne(
      { _id: id, owner, done: false, [`marks.${p.q}`]: before ?? { $exists: false } },
      { $set: { [`marks.${p.q}`]: mark, last: now, ...(r.ladder ? { ladder: r.ladder, steps: r.steps, keys: r.keys } : { [`keys.${p.q}.tries`]: key.tries + 1 }) } },
    ); // prettier-ignore
    if (!w.matchedCount) {
      const other = await this.c.rounds.findOne({ _id: id, owner });
      if (other?.marks[p.q]) return other.marks[p.q]!;
      throw closed('This lesson is finished');
    }
    await this.spent(owner, r, now);
    return mark;
  }
  private async spent(owner: string, r: LuRoundDoc, now: Date) {
    const s = Math.min(PAUSE, Math.max(0, Math.round((+now - +r.last) / 1000)));
    if (s) await this.c.me.updateOne({ _id: owner }, { $inc: { [`days.${r.day}.s`]: s }, $set: { updatedAt: now } }); // prettier-ignore
  }

  async finish(ctx: TenantContext, id: string): Promise<LuFinished> {
    const m = await this.mine(ctx);
    const open = await this.c.rounds.findOne({ _id: id, owner: m._id });
    if (!open) throw notFound('Lesson');
    const left = Object.keys(open.keys).filter((q) => !open.marks[q] || open.marks[q].again);
    if (left.length) throw closed('There are questions without an answer');
    const now = new Date();
    // Only one of two requests finishes it, so nothing is counted twice.
    const first = await this.c.rounds.updateOne({ _id: id, owner: m._id, done: false }, { $set: { done: true } }); // prettier-ignore
    const r = open;
    const tested = r.steps.filter((s): s is Extract<LuStep, { q: number }> => 'q' in s && s.test);
    const right = tested.filter((s) => r.marks[s.q]!.is !== 'wrong').length;
    const of = tested.length;
    const passed = r.kind === 'test' ? right / Math.max(1, of) >= LU_PASS : null;
    const out: LuFinished = { right, of, xp: 0, repeated: true, passed, words: 0, badges: [] };
    if (r.ladder) {
      const start = r.ladder.starts[place(r)]!;
      out.startAt = start;
      out.repeated = false;
      if (first.matchedCount)
        await this.c.me.updateOne({ _id: m._id }, { $push: { placed: { id: `${r.lang}:lesson:${start.lesson}` } } }); // prettier-ignore
      if (first.matchedCount) await this.touch(m, r.lang, r.level);
      return out;
    }
    if (!first.matchedCount) return out;
    await this.spent(m._id, r, now);

    const heard = Object.entries(r.keys).filter(([q, k]) => k.is === 'pick' && k.heard && r.marks[q]!.is === 'right').length; // prettier-ignore
    const inc: Record<string, number> = { heard, ...(r.kind === 'level' ? {} : { 'tests.right': right, 'tests.of': of }) }; // prettier-ignore
    if (r.kind === 'lesson' || (r.kind === 'test' && passed)) {
      const lesson = `${r.lang}:lesson:${r.key}`;
      const xp = r.kind === 'lesson' ? LU_XP.lesson : LU_XP.test;
      const once = await this.c.me.updateOne(
        { _id: m._id, 'done.id': { $ne: lesson } },
        { $push: { done: { id: lesson, lang: r.lang, at: now } }, $inc: { xp, [`days.${r.day}.x`]: xp } },
      ); // prettier-ignore
      if (once.modifiedCount) Object.assign(out, { xp, repeated: false });
      out.words = await this.learn(m._id, r);
    } else if (r.kind === 'daily') {
      const once = await this.c.me.updateOne(
        { _id: m._id, daily: { $ne: r.day } },
        { $set: { daily: r.day }, $inc: { xp: LU_XP.daily, [`days.${r.day}.x`]: LU_XP.daily } },
      );
      if (once.modifiedCount) Object.assign(out, { xp: LU_XP.daily, repeated: false });
    }
    await this.c.me.updateOne({ _id: m._id }, { $inc: inc, $set: { streak: learnStreakNext(m.streak, r.day), updatedAt: now } }); // prettier-ignore
    out.badges = await this.award(m._id, r);
    await this.tidy(m._id, r.day);
    return out;
  }
  /** New words come back tomorrow; those already on a card stay where they are. */
  private async learn(owner: string, r: LuRoundDoc) {
    if (!r.words.length) return 0;
    const now = new Date();
    const due = addDays(r.day, 1);
    const w = await this.c.cards.bulkWrite(
      r.words.flatMap((item) => [
        { updateOne: { filter: { _id: `${owner}:${item}` }, update: { $setOnInsert: { owner, lang: r.lang, item, saved: false, due, days: 1, last: null, at: now } }, upsert: true } },
        // Saved by hand before it was taught.
        { updateOne: { filter: { _id: `${owner}:${item}`, due: null }, update: { $set: { due, days: 1 } } } },
      ]),
    ); // prettier-ignore
    return w.upsertedCount + w.modifiedCount;
  }
  private async award(owner: string, r: LuRoundDoc): Promise<LuBadgeId[]> {
    const m = (await this.c.me.findOne({ _id: owner }))!;
    const words = m.badges.includes('hundred') ? 100 : await this.c.cards.countDocuments({ owner, due: { $ne: null } }); // prettier-ignore
    const course = (await this.store.book()).courseOf(r.lang, r.level);
    const last = course?.lessons.at(-1);
    const has: Record<LuBadgeId, boolean> = {
      first: m.done.length > 0,
      unit: r.kind === 'test' && m.done.some((d) => d.id === `${r.lang}:lesson:${r.key}`),
      ear: m.heard >= 50,
      hundred: words >= 100,
      week: m.streak.best >= 7,
      two: new Set(m.done.map((d) => d.lang)).size >= 2,
      course: !!last?.data.test && m.done.some((d) => d.id === last.id),
    };
    const fresh = LU_BADGES.map((b) => b.id).filter((b) => has[b] && !m.badges.includes(b));
    if (fresh.length) await this.c.me.updateOne({ _id: owner }, { $addToSet: { badges: { $each: fresh } } }); // prettier-ignore
    return fresh;
  }
  private async tidy(owner: string, today: string) {
    const m = await this.c.me.findOne({ _id: owner }, { projection: { days: 1 } });
    const old = Object.keys(m?.days ?? {}).filter((d) => d < addDays(today, -DAYS_KEPT));
    if (old.length)
      await this.c.me.updateOne({ _id: owner }, { $unset: Object.fromEntries(old.map((d) => [`days.${d}`, ''])) } as UpdateFilter<LuMeDoc>); // prettier-ignore
  }

  // ─── cards and My Words ───────────────────────────────────────────────────

  async cards(ctx: TenantContext, lang: string, query: { day?: unknown; base?: unknown }): Promise<LuCard[]> {
    const today = this.day(query.day);
    const book = await this.open();
    const owner = await this.owner(ctx);
    const base = this.baseFor(book, lang, String(query.base ?? 'en'));
    const docs = await this.c.cards.find({ owner, lang, due: { $ne: null, $lte: today } }, { sort: { due: 1, days: 1 }, limit: 20 }).toArray();
    return docs.flatMap((d): LuCard[] => {
      const e = book.byId(d.item) as Live<'word'> | undefined;
      if (!e) return [];
      return [{ word: book.word(e, base), back: Object.fromEntries(LU_RATES.map((x) => [x, luNextIn(d.days, x)])) as Record<LuRate, number> }];
    });
  } // prettier-ignore
  async rate(ctx: TenantContext, item: string, body: unknown) {
    const { rate, day } = parse(LuRateSchema, body);
    const today = this.day(day);
    const m = await this.mine(ctx);
    const _id = `${m._id}:${item}`;
    const d = await this.c.cards.findOne({ _id });
    // Not due: rated on another device a moment ago.
    if (!d || !d.due || d.due > today) return { due: d?.due ?? null, xp: 0 };
    const days = luNextIn(d.days, rate);
    const due = addDays(today, days);
    const w = await this.c.cards.updateOne({ _id, due: d.due, days: d.days }, { $set: { due, days, last: today, at: new Date() } }); // prettier-ignore
    let xp = 0;
    if (w.matchedCount && d.last !== today && (m.days[today]?.c ?? 0) < LU_XP.cardsADay) {
      xp = LU_XP.card;
      await this.c.me.updateOne({ _id: m._id }, { $inc: { xp, [`days.${today}.x`]: xp, [`days.${today}.c`]: 1, [`days.${today}.s`]: 5 }, $set: { streak: learnStreakNext(m.streak, today), updatedAt: new Date() } }); // prettier-ignore
    }
    return { due, xp };
  }
  async save(ctx: TenantContext, body: unknown) {
    const { item, on } = parse(z.object({ item: z.string().max(90), on: z.boolean() }).strict(), body); // prettier-ignore
    const book = await this.open();
    const owner = await this.owner(ctx);
    const _id = `${owner}:${item}`;
    const e = book.byId(item);
    if (!on) {
      await this.c.cards.updateOne({ _id }, { $set: { saved: false } });
      await this.c.cards.deleteOne({ _id, saved: false, due: null });
      return { ok: true };
    }
    if (e?.kind !== 'word') throw notFound('Word');
    await this.c.cards.updateOne(
      { _id },
      { $set: { saved: true }, $setOnInsert: { owner, lang: e.lang, item, due: null, days: 0, last: null, at: new Date() } }, // prettier-ignore
      { upsert: true },
    );
    return { ok: true };
  }
  async words(ctx: TenantContext, lang: string, query: unknown): Promise<LuMyWords> {
    const q = parse(LuMyWordsQuerySchema, query);
    const book = await this.open();
    const owner = await this.owner(ctx);
    const base = this.baseFor(book, lang, q.base);
    const docs = await this.c.cards.find({ owner, lang }, { sort: { at: -1, _id: 1 } }).toArray();
    const all = docs.flatMap((d) => {
      const e = book.byId(d.item) as Live<'word'> | undefined;
      return e ? [{ d, e }] : [];
    });
    const is: Record<typeof q.show, (d: LuCardDoc) => boolean> = {
      all: () => true,
      saved: (d) => d.saved,
      due: (d) => !!d.due && d.due <= q.day,
      known: (d) => !!d.due && d.days >= LU_KNOWN_DAYS,
    };
    const want = luPlain(q.q);
    const list = all.filter(
      ({ d, e }) =>
        is[q.show](d) &&
        (!q.topic || e.data.topic === q.topic) &&
        (!want || luPlain(`${e.data.text} ${book.mean(e, base)}`).includes(want)),
    );
    const n = (f: (d: LuCardDoc) => boolean) => all.filter(({ d }) => f(d)).length;
    return {
      items: list.slice(q.page * PAGE, (q.page + 1) * PAGE).map(({ d, e }) => ({ ...book.word(e, base), saved: d.saved, due: d.due ? daysTo(q.day, d.due) : null, known: is.known(d) })), // prettier-ignore
      total: list.length,
      counts: { all: all.length, saved: n(is.saved), due: n(is.due), known: n(is.known) },
      topics: [...new Set(all.map(({ e }) => e.data.topic))].sort(),
    };
  }

  /** Somebody found a mistake. It goes to the people who check the course. */
  async report(ctx: TenantContext, body: unknown) {
    const p = parse(LuReportSchema, body);
    const owner = await this.owner(ctx);
    if (!(await this.open()).byId(p.entry)) throw notFound('Entry');
    const since = new Date(Date.now() - 86_400_000);
    if ((await this.c.reports.countDocuments({ owner, createdAt: { $gte: since } })) >= 20)
      throw new AppError('RATE_LIMITED', 'Thank you. That is enough for one day.');
    await this.c.reports.insertOne({ _id: newId(), ...p, owner, open: true, answer: '', createdAt: new Date() }); // prettier-ignore
    return { ok: true };
  }
}

/** The highest unit somebody got more right than wrong in; the first one when there is none. */
function place(r: LuRoundDoc): number {
  const units = r.ladder!.starts.length;
  // Where it stood after the last answer says it best: it went up with each right one.
  const last = Object.values(r.marks).filter((m) => m.is !== 'wrong').length;
  const share = last / Math.max(1, Object.keys(r.marks).length);
  return share < 0.35 ? 0 : Math.max(0, Math.min(units - 1, r.ladder!.at));
}
const view = (r: LuRoundDoc): LuRound => ({
  id: r._id,
  kind: r.kind,
  lang: r.lang,
  title: r.title,
  aim: r.aim,
  art: r.art,
  steps: r.steps,
  marks: Object.fromEntries(Object.entries(r.marks).map(([q, { next: _, ...m }]) => [q, m])),
});
