import { Injectable } from '@nestjs/common';
import {
  LU_DATA,
  LU_IMPORT_MOST,
  LU_KINDS,
  LU_PACK,
  LU_PAGE,
  LU_STATES,
  LuAudioInputSchema,
  LuBetaSchema,
  LuCourseStepSchema,
  LuEntryInputSchema,
  LuEntryQuerySchema,
  LuImportSchema,
  LuLanguageInputSchema,
  LuMoveSchema,
  LuPolicySchema,
  LuPublishSchema,
  LuReportAnswerSchema,
  luId,
  luIssues,
  luTitle,
  type LuAudioRow,
  type LuData,
  type LuDesk,
  type LuDone,
  type LuEntry,
  type LuEntryInput,
  type LuEntryPage,
  type LuEntryRow,
  type LuHistoryRow,
  type LuImported,
  type LuKind,
  type LuLanguage,
  type LuPack,
  type LuPolicy,
  type LuReport,
} from '@sampledge/contracts';
import { Binary, type Filter } from 'mongodb';
import { z } from 'zod';
import { AppError, notFound, parse } from '../../common/errors.js';
import { newId } from '../../database/tenant-db.js';
import type { LuAudioDoc, LuEntryDoc } from './docs.js';
import { LanguageStore } from './language-store.service.js';
import { PREPARED } from './prepared/index.js';

const DAY = 86_400_000;
const PREPARER = 'madp:Prepared draft';
const wrong = (text: string) => new AppError('VALIDATION_FAILED', text);
const who = (by: string | null) => by?.replace(/^madp:/, '') ?? null;
const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
/** The database keeps the order of keys, and an import may bring another one. */
const sorted = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sorted)
    : v && typeof v === 'object'
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) // prettier-ignore
      : v;
/** What somebody hears when they press play: only sound files a browser can play. */
function soundType(b: Buffer): string | null {
  const at = (n: number, t: string) => b.toString('latin1', n, n + t.length) === t;
  if (at(0, 'ID3') || (b[0] === 0xff && ((b[1] ?? 0) & 0xe6) === 0xe2)) return 'audio/mpeg';
  if (at(0, 'OggS')) return 'audio/ogg';
  if (at(0, 'RIFF') && at(8, 'WAVE')) return 'audio/wav';
  if (at(4, 'ftyp') && /^(M4A|mp4|isom|dash)/.test(b.toString('latin1', 8, 12))) return 'audio/mp4';
  if (b.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex'))) return 'audio/webm';
  return null;
}
/** Everything a lesson or a course names. */
function uses(kind: LuKind, lang: string, data: LuData): string[] {
  if (kind === 'course')
    return (data as LuData<'course'>).units.flatMap((u) => u.lessons.map((k) => luId(lang, 'lesson', k))); // prettier-ignore
  if (kind !== 'lesson') return [];
  const d = data as LuData<'lesson'>;
  return [
    ...d.words.map((k) => luId(lang, 'word', k)),
    ...d.sentences.map((k) => luId(lang, 'sentence', k)),
    ...(d.grammar ? [luId(lang, 'grammar', d.grammar)] : []),
    ...(d.talk ? [luId(lang, 'talk', d.talk)] : []),
    ...(d.reading ? [luId(lang, 'reading', d.reading)] : []),
  ];
}
const usedBy = (d: Pick<LuEntryDoc, 'lang' | 'kind' | 'key'>): Filter<LuEntryDoc> | null => {
  const kind = d.kind === 'lesson' ? 'course' : 'lesson';
  const field = { word: 'words', sentence: 'sentences', grammar: 'grammar', talk: 'talk', reading: 'reading', lesson: 'units.lessons', course: '', lab: '' }[d.kind]; // prettier-ignore
  if (!field) return null;
  return { lang: d.lang, kind, $or: [{ [`data.${field}`]: d.key }, { [`live.data.${field}`]: d.key }] }; // prettier-ignore
};

/**
 * Language Universe run from MADP (docs/language-universe.md → MADP): writing, checking, voices,
 * import and export. SampConnect holds the rules, so nothing reaches a member past them.
 */
@Injectable()
export class LanguageDeskService {
  constructor(private readonly store: LanguageStore) {}
  private get c() {
    return this.store.c;
  }

  // ─── overview ─────────────────────────────────────────────────────────────

  async desk(): Promise<LuDesk> {
    const week = new Date(Date.now() - 7 * DAY);
    const [policy, beta, languages, states, votes, langs, learners, activeWeek, done, openReports] =
      await Promise.all([
        this.store.policy(),
        this.store.beta(),
        this.store.languages(),
        this.c.entries
          .aggregate<{ _id: { lang: string; kind: LuKind; state: (typeof LU_STATES)[number]; live: boolean; changed: boolean }; n: number }>([
            { $group: { _id: { lang: '$lang', kind: '$kind', state: '$state', live: { $ne: ['$live', null] }, changed: { $and: [{ $ne: ['$live', null] }, { $ne: ['$live.version', '$version'] }] } }, n: { $sum: 1 } } },
          ])
          .toArray(),
        this.c.me.aggregate<{ _id: string; n: number }>([{ $unwind: '$votes' }, { $group: { _id: '$votes', n: { $sum: 1 } } }]).toArray(),
        this.c.me.aggregate<{ _id: string; n: number }>([{ $unwind: '$langs' }, { $group: { _id: '$langs.lang', n: { $sum: 1 } } }]).toArray(),
        this.c.me.countDocuments({ 'langs.0': { $exists: true } }),
        this.c.me.countDocuments({ 'langs.0': { $exists: true }, updatedAt: { $gte: week } }),
        this.c.me.aggregate<{ n: number }>([{ $group: { _id: null, n: { $sum: { $size: '$done' } } } }]).toArray(),
        this.c.reports.countDocuments({ open: true }),
      ]); // prettier-ignore
    const prepared = new Map(
      await Promise.all(
        Object.entries(PREPARED).map(async ([lang, load]): Promise<[string, number]> => {
          const all = await load();
          const have = states.filter((s) => s._id.lang === lang).reduce((n, s) => n + s.n, 0);
          return [lang, Math.max(0, all.length - have)];
        }),
      ),
    );
    return {
      policy,
      languages: languages.map((l) => {
        const mine = states.filter((s) => s._id.lang === l.code);
        const sum = (f: (s: (typeof mine)[number]['_id']) => boolean) => mine.filter((s) => f(s._id)).reduce((n, s) => n + s.n, 0); // prettier-ignore
        return {
          ...l,
          counts: {
            ...(Object.fromEntries(LU_STATES.map((x) => [x, sum((s) => s.state === x)])) as Record<(typeof LU_STATES)[number], number>), // prettier-ignore
            live: sum((s) => s.live),
            changed: sum((s) => s.changed),
          },
          kinds: Object.fromEntries(LU_KINDS.map((k) => [k, sum((s) => s.kind === k)])) as Record<LuKind, number>, // prettier-ignore
          votes: votes.find((v) => v._id === l.code)?.n ?? 0,
          learners: langs.find((v) => v._id === l.code)?.n ?? 0,
          prepared: prepared.get(l.code) ?? 0,
          beta: beta.includes(l.code),
        };
      }),
      learners,
      activeWeek,
      lessonsDone: done[0]?.n ?? 0,
      openReports,
    };
  }
  async setPolicy(body: unknown, by: string): Promise<LuPolicy> {
    const policy = parse(LuPolicySchema, body);
    await this.c.settings.updateOne({ _id: 'policy' }, { $set: { policy } }, { upsert: true });
    await this.store.note(by, 'switched', '', `Members see it: ${policy.on ? 'yes' : 'no'}. Speech check: ${policy.speechCheck ? 'on' : 'off'}`); // prettier-ignore
    await this.store.changed();
    return policy;
  }
  /** Shows a language before it is checked, or hides what is not checked. The prepared course comes along as drafts. */
  async setBeta(body: unknown, by: string): Promise<{ ok: true }> {
    const { lang, on } = parse(LuBetaSchema, body);
    await this.language(lang);
    if (on && PREPARED[lang]) await this.loadPrepared(lang, by);
    if (on && !(await this.c.entries.findOne({ lang, kind: 'course' }, { projection: { _id: 1 } })))
      throw wrong('There is no course in this language yet');
    const langs = (await this.store.beta()).filter((x) => x !== lang);
    await this.c.settings.updateOne({ _id: 'beta' }, { $set: { langs: on ? [...langs, lang] : langs } }, { upsert: true }); // prettier-ignore
    await this.store.note(by, on ? 'shown before the check' : 'hidden until checked', lang, '');
    await this.store.changed();
    return { ok: true };
  }
  /** Members of a language that is shown before the check see a change at once. */
  private async seen(...langs: string[]) {
    const beta = await this.store.beta();
    if (langs.some((l) => beta.includes(l))) await this.store.changed();
  }
  async saveLanguage(body: unknown, by: string): Promise<LuLanguage> {
    const l = parse(LuLanguageInputSchema, body);
    try {
      for (const s of l.script.split(',')) new RegExp(`\\p{Script=${s}}`, 'u');
    } catch {
      throw wrong('This script name is not known. Examples: Latin, Devanagari, Arabic, Cyrillic');
    }
    await this.c.languages.updateOne(
      { _id: l.code },
      { $set: { ...l, updatedAt: new Date(), by } },
      { upsert: true },
    );
    await this.store.note(by, 'language saved', l.code, `${l.name}${l.hidden ? ', hidden' : ''}`);
    await this.store.changed();
    return l;
  }
  private async language(code: string): Promise<LuLanguage> {
    const l = (await this.store.languages()).find((x) => x.code === code);
    if (!l) throw wrong(`Add the language ${code} first`);
    return l;
  }

  // ─── entries ──────────────────────────────────────────────────────────────

  async list(query: unknown): Promise<LuEntryPage> {
    const q = parse(LuEntryQuerySchema, query);
    const and: Filter<LuEntryDoc>[] = [{}];
    if (q.lang) and.push({ lang: q.lang });
    if (q.kind) and.push({ kind: q.kind });
    if (q.level) and.push({ level: q.level });
    if (q.state === 'live') and.push({ live: { $ne: null } });
    else if (q.state === 'changed') and.push({ live: { $ne: null }, state: { $ne: 'published' } });
    else if (q.state === 'no-audio') {
      const have = await this.c.audio.distinct('entry', { ok: true });
      and.push({ kind: { $in: ['word', 'sentence'] }, _id: { $nin: have } });
    } else if (q.state !== 'all') and.push({ state: q.state });
    if (q.lesson && q.lang) {
      const id = luId(q.lang, 'lesson', q.lesson);
      const l = await this.c.entries.findOne({ _id: id });
      and.push({ _id: { $in: [id, ...(l ? uses('lesson', q.lang, l.data) : [])] } });
    }
    if (q.q) {
      const re = { $regex: q.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      and.push({ $or: ['key', 'data.text', 'data.mean.en', 'data.mean.hi', 'data.title.en', 'data.ways.text'].map((f) => ({ [f]: re })) } as Filter<LuEntryDoc>); // prettier-ignore
    }
    const [docs, total] = await Promise.all([
      this.c.entries.find({ $and: and }, { sort: { lang: 1, kind: 1, key: 1 }, skip: q.page * LU_PAGE, limit: LU_PAGE }).toArray(), // prettier-ignore
      this.c.entries.countDocuments({ $and: and }),
    ]);
    const audio = await this.c.audio.find({ entry: { $in: docs.map((d) => d._id) } }, { projection: { entry: 1, kind: 1 } }).toArray(); // prettier-ignore
    return {
      items: docs.map((d) => {
        const mine = audio.filter((a) => a.entry === d._id);
        const [title, about] = luTitle(d.kind, d.data);
        return { ...head(d), title, about, audio: mine.length, native: mine.some((a) => a.kind === 'native') }; // prettier-ignore
      }),
      total,
    };
  }
  private async doc(id: string) {
    const d = await this.c.entries.findOne({ _id: id });
    if (!d) throw notFound('Entry');
    return d;
  }
  async one(id: string): Promise<LuEntry> {
    const d = await this.doc(id);
    const [lang, audio] = await Promise.all([
      this.language(d.lang),
      this.c.audio.find({ entry: id }, { projection: { data: 0 }, sort: { createdAt: 1 } }).toArray(), // prettier-ignore
    ]);
    return {
      ...head(d),
      data: d.data,
      audio: audio.map(sound),
      issues: await this.issues(lang, d),
    };
  }
  private async issues(lang: LuLanguage, d: LuEntryDoc) {
    const out = luIssues(lang, d.kind, d.data);
    const need = uses(d.kind, d.lang, d.data);
    if (need.length) {
      const have = new Set((await this.c.entries.find({ _id: { $in: need } }, { projection: { _id: 1 } }).toArray()).map((x) => x._id)); // prettier-ignore
      for (const id of need) if (!have.has(id)) out.push({ stop: true, text: `${id} does not exist` }); // prettier-ignore
      if (new Set(need).size !== need.length) out.push({ stop: true, text: 'Something is listed twice' }); // prettier-ignore
    }
    if (d.kind === 'word' || d.kind === 'sentence') {
      const text = (d.data as LuData<'word'>).text;
      const twin = await this.c.entries.findOne({ lang: d.lang, kind: d.kind, _id: { $ne: d._id }, 'data.text': text } as Filter<LuEntryDoc>); // prettier-ignore
      if (twin) out.push({ stop: false, text: `The same text is in ${twin._id} too` });
    }
    return out;
  }

  /** Reads one entry as a person or a file gives it, with a message that says what is wrong. */
  private read(body: unknown): LuEntryInput & { data: LuData } {
    const e = parse(LuEntryInputSchema, body);
    const r = LU_DATA[e.kind].safeParse(e.data);
    if (!r.success) {
      const i = r.error.issues[0]!;
      throw wrong(`${i.path.join('.') || e.key}: ${i.message}`);
    }
    if (e.kind === 'course' && e.key !== e.level)
      throw wrong('The key of a course is its level, such as a1');
    return { ...e, data: r.data as LuData };
  }
  private async put(e: LuEntryInput & { data: LuData }, by: string, was: LuEntryDoc | null) {
    const now = new Date();
    const { lang, kind, key, level, data, source, licence } = e;
    if (was && same([was.data, was.level, was.source, was.licence], [data, level, source, licence]))
      return 'same';
    if (was) {
      const r = await this.c.entries.updateOne(
        { _id: was._id, version: was.version },
        { $set: { level, data, source, licence, state: 'draft', version: was.version + 1, note: '', by, updatedAt: now, checkedBy: null, checkedAt: null } },
      ); // prettier-ignore
      if (!r.matchedCount)
        throw new AppError('CONFLICT', 'Somebody else changed this. Open it again.');
      return 'changed';
    }
    await this.c.entries.insertOne({
      _id: luId(lang, kind, key), lang, kind, key, level, data, source, licence,
      state: 'draft', version: 1, live: null, note: '', by, createdAt: now, updatedAt: now,
      checkedBy: null, checkedAt: null, publishedBy: null, publishedAt: null,
    }); // prettier-ignore
    return 'added';
  }
  /** `version`: what the editor had open; without it a new entry is made. */
  async save(body: unknown, version: unknown, by: string): Promise<LuEntry> {
    const e = this.read(body);
    await this.language(e.lang);
    const id = luId(e.lang, e.kind, e.key);
    const was = await this.c.entries.findOne({ _id: id });
    if (was && version === undefined)
      throw new AppError('CONFLICT', 'There is already an entry with this key');
    if (was && Number(version) !== was.version)
      throw new AppError('CONFLICT', 'Somebody else changed this. Open it again.');
    const did = await this.put(e, by, was);
    if (did !== 'same') {
      await this.store.note(by, did, e.lang, `${id}: ${luTitle(e.kind, e.data)[0]}`);
      await this.seen(e.lang);
    }
    return this.one(id);
  }
  async remove(id: string, by: string) {
    const d = await this.doc(id);
    const filter = usedBy(d);
    const user = filter && (await this.c.entries.findOne(filter, { projection: { _id: 1 } }));
    if (user) throw wrong(`It is used in ${user._id}. Take it out there first.`);
    if (d.live) throw wrong('Members see it now. Take it off first.');
    await this.c.entries.deleteOne({ _id: id });
    await this.c.audio.deleteMany({ entry: id });
    await this.store.note(by, 'deleted', d.lang, `${id}: ${luTitle(d.kind, d.data)[0]}`);
    await this.seen(d.lang);
    return { ok: true };
  }

  // ─── the way to members ───────────────────────────────────────────────────

  move = (body: unknown, by: string) => this.moveAll(parse(LuMoveSchema, body), by);
  publish = (body: unknown, by: string) => this.publishAll(parse(LuPublishSchema, body), by);
  /** A whole language or level at once: what is a draft, what waits, or what is approved. The same rules as one by one. */
  async step(body: unknown, by: string): Promise<LuDone> {
    const { lang, level, to } = parse(LuCourseStepSchema, body);
    const state = ({ review: 'draft', approved: 'review', published: 'approved' } as const)[to];
    const ids = (await this.c.entries.find({ lang, ...(level ? { level } : {}), state }, { projection: { _id: 1 } }).toArray()).map((d) => d._id); // prettier-ignore
    return to === 'published' ? this.publishAll({ ids }, by) : this.moveAll({ ids, to, note: '' }, by); // prettier-ignore
  }

  private async moveAll(
    { ids, to, note }: { ids: string[]; to: 'draft' | 'review' | 'approved'; note: string },
    by: string,
  ): Promise<LuDone> {
    // prettier-ignore
    const docs = await this.c.entries.find({ _id: { $in: ids } }).toArray();
    const langs = new Map((await this.store.languages()).map((l) => [l.code, l]));
    const left: LuDone['left'] = ids.filter((id) => !docs.some((d) => d._id === id)).map((id) => ({ id, why: 'It does not exist any more' })); // prettier-ignore
    const now = new Date();
    let done = 0;
    for (const d of docs) {
      const skip = (why: string) => left.push({ id: d._id, why });
      const from = { draft: ['review', 'approved'], review: ['draft'], approved: ['review'] }[to];
      if (!from.includes(d.state)) {
        skip(`It is ${d.state} now`);
        continue;
      }
      if (to !== 'draft') {
        const lang = langs.get(d.lang);
        const bad = lang && (await this.issues(lang, d)).find((i) => i.stop);
        if (bad) {
          skip(bad.text);
          continue;
        }
      }
      const r = await this.c.entries.updateOne(
        { _id: d._id, version: d.version, state: d.state },
        { $set: { state: to, note: to === 'draft' ? note : '', updatedAt: now, ...(to === 'approved' ? { checkedBy: by, checkedAt: now } : { checkedBy: null, checkedAt: null }) } },
      ); // prettier-ignore
      if (r.matchedCount) done++;
      else skip('Somebody else changed it');
    }
    if (done) await this.store.note(by, { draft: 'sent back', review: 'sent to review', approved: 'approved' }[to], docs[0]!.lang, `${done} ${done === 1 ? `entry: ${docs[0]!._id}` : 'entries'}${note ? `. ${note}` : ''}`); // prettier-ignore
    return { done, left };
  }

  /**
   * Shows entries to members. A lesson takes along what it teaches. Nobody publishes what they
   * approved themselves, so two people have looked at everything a member learns.
   */
  private async publishAll({ ids }: { ids: string[] }, by: string): Promise<LuDone> {
    const asked = await this.c.entries.find({ _id: { $in: ids } }).toArray();
    const need = [...new Set(asked.filter((d) => d.kind === 'lesson').flatMap((d) => uses('lesson', d.lang, d.data)))]; // prettier-ignore
    const rest = need.length ? await this.c.entries.find({ _id: { $in: need } }).toArray() : [];
    const all = new Map([...rest, ...asked].map((d) => [d._id, d]));
    const ready = (d: LuEntryDoc | undefined): string => {
      if (!d) return 'does not exist';
      if (d.state === 'published') return '';
      if (d.state !== 'approved') return d.live ? '' : 'is not approved yet';
      return d.checkedBy === by ? 'was approved by you; another admin has to publish it' : '';
    };
    const left: LuDone['left'] = [];
    const out = new Map<string, LuEntryDoc>();
    for (const id of ids) {
      const d = all.get(id);
      if (!d || d.state !== 'approved') {
        if (d?.state !== 'published') left.push({ id, why: d ? 'It is not approved yet' : 'It does not exist' }); // prettier-ignore
        continue;
      }
      const mine = ready(d);
      const parts = d.kind === 'lesson' ? uses('lesson', d.lang, d.data) : [];
      const bad = mine ? `It ${mine}` : parts.map((p) => [p, ready(all.get(p))] as const).find(([, w]) => w); // prettier-ignore
      if (bad) {
        left.push({ id, why: typeof bad === 'string' ? bad : `${bad[0]} ${bad[1]}` });
        continue;
      }
      for (const p of [id, ...parts]) if (all.get(p)!.state === 'approved') out.set(p, all.get(p)!);
    }
    const now = new Date();
    for (const d of out.values())
      await this.c.entries.updateOne(
        { _id: d._id, version: d.version, state: 'approved' },
        { $set: { state: 'published', live: { data: d.data, level: d.level, version: d.version }, publishedBy: by, publishedAt: now, updatedAt: now } },
      ); // prettier-ignore
    if (out.size) {
      await this.store.note(by, 'published', [...out.values()][0]!.lang, out.size === 1 ? [...out.keys()][0]! : `${out.size} entries`); // prettier-ignore
      await this.store.changed();
    }
    return { done: out.size, left };
  }
  /** Members don't see it any more; it stays here, approved. */
  async takeOff(body: unknown, by: string): Promise<LuDone> {
    const { ids } = parse(LuPublishSchema, body);
    const left: LuDone['left'] = [];
    let done = 0;
    for (const d of await this.c.entries
      .find({ _id: { $in: ids }, live: { $ne: null } })
      .toArray()) {
      const f = d.kind === 'lesson' ? null : usedBy(d);
      const user = f && (await this.c.entries.findOne({ ...f, live: { $ne: null } }, { projection: { _id: 1 } })); // prettier-ignore
      if (user) {
        left.push({ id: d._id, why: `It is taught in ${user._id}. Take that off first.` });
        continue;
      }
      await this.c.entries.updateOne({ _id: d._id }, { $set: { live: null, updatedAt: new Date(), ...(d.state === 'published' ? { state: 'approved' } : {}) } }); // prettier-ignore
      await this.store.note(by, 'taken off', d.lang, d._id);
      done++;
    }
    if (done) await this.store.changed();
    return { done, left };
  }

  // ─── files ────────────────────────────────────────────────────────────────

  async import(body: unknown, by: string): Promise<LuImported> {
    const f = parse(LuImportSchema, body);
    const out: LuImported = { added: 0, changed: 0, same: 0, wrong: [] };
    const known = new Set((await this.store.languages()).map((l) => l.code));
    for (const l of f.languages) {
      if (!known.has(l.code) && !f.dry) await this.saveLanguage(l, by);
      known.add(l.code);
    }
    const read: { at: number; e: LuEntryInput & { data: LuData } }[] = [];
    const seen = new Set<string>();
    f.entries.forEach((raw, at) => {
      const r = raw as Partial<LuEntryInput> | null;
      const id = `${r?.lang ?? '?'}:${r?.kind ?? '?'}:${r?.key ?? '?'}`;
      try {
        const e = this.read(raw);
        if (!known.has(e.lang)) throw wrong(`Add the language ${e.lang} first`);
        if (seen.has(id)) throw wrong('It is in the file twice');
        seen.add(id);
        read.push({ at, e });
      } catch (x) {
        out.wrong.push({ at, id, why: said(x) });
      }
    });
    const have = new Map((await this.c.entries.find({ _id: { $in: [...seen] } }).toArray()).map((d) => [d._id, d])); // prettier-ignore
    for (const { at, e } of read) {
      const id = luId(e.lang, e.kind, e.key);
      const was = have.get(id) ?? null;
      if (f.dry) {
        const eq = was && same([was.data, was.level, was.source, was.licence], [e.data, e.level, e.source, e.licence]); // prettier-ignore
        out[!was ? 'added' : eq ? 'same' : 'changed']++;
        continue;
      }
      try {
        out[await this.put(e, by, was)]++;
      } catch (x) {
        out.wrong.push({ at, id, why: said(x) });
      }
    }
    if (!f.dry && out.added + out.changed) {
      await this.store.note(by, 'imported', read[0]!.e.lang, `${out.added} new, ${out.changed} changed`); // prettier-ignore
      await this.seen(...read.map((r) => r.e.lang));
    }
    return out;
  }
  async export(query: unknown, by: string): Promise<LuPack> {
    const q = parse(LuEntryQuerySchema.pick({ lang: true, level: true, kind: true }), query);
    if (!q.lang) throw wrong('Choose a language');
    const docs = await this.c.entries.find({ lang: q.lang, ...(q.level ? { level: q.level } : {}), ...(q.kind ? { kind: q.kind } : {}) }, { sort: { kind: 1, key: 1 } }).toArray(); // prettier-ignore
    await this.store.note(by, 'exported', q.lang, `${docs.length} entries`);
    return {
      format: LU_PACK,
      languages: [await this.language(q.lang)],
      entries: docs.map(({ lang, kind, key, level, data, source, licence }) => ({ lang, kind, key, level, data: data as Record<string, unknown>, source, licence })), // prettier-ignore
    };
  }
  /** A course we wrote ourselves, as drafts. What is there already is never touched. */
  async loadPrepared(lang: string, by: string): Promise<LuImported> {
    const load = PREPARED[lang];
    if (!load) throw wrong('There is no prepared course for this language');
    const all = await load();
    const have = new Set((await this.c.entries.find({ lang }, { projection: { _id: 1 } }).toArray()).map((d) => d._id)); // prettier-ignore
    const fresh = all.filter((e) => !have.has(luId(e.lang, e.kind, e.key)));
    const out: LuImported = { added: 0, changed: 0, same: all.length - fresh.length, wrong: [] };
    for (let i = 0; i < fresh.length; i += LU_IMPORT_MOST) {
      const r = await this.import({ format: LU_PACK, entries: fresh.slice(i, i + LU_IMPORT_MOST) }, PREPARER); // prettier-ignore
      out.added += r.added;
      out.wrong.push(...r.wrong);
    }
    await this.store.note(by, 'prepared course loaded', lang, `${out.added} drafts`);
    return out;
  }

  // ─── voices ───────────────────────────────────────────────────────────────

  async addAudio(query: unknown, data: Buffer, by: string): Promise<LuEntry> {
    const a = parse(LuAudioInputSchema, query);
    const d = await this.doc(a.entry);
    const type = soundType(data);
    if (!type) throw wrong('Use an MP3, M4A, OGG, WebM or WAV file');
    if ((await this.c.audio.countDocuments({ entry: a.entry })) >= 6)
      throw wrong('There are six recordings already. Delete one first.');
    await this.c.audio.insertOne({ _id: newId(), ...a, type, data: new Binary(data), ok: false, by, checkedBy: null, createdAt: new Date() }); // prettier-ignore
    await this.store.note(by, 'voice added', d.lang, `${a.entry}: ${a.speaker}`);
    return this.one(a.entry);
  }
  async setAudio(id: string, body: unknown, by: string): Promise<LuEntry> {
    const { ok } = parse(z.object({ ok: z.boolean() }).strict(), body);
    const a = await this.c.audio.findOneAndUpdate({ _id: id }, { $set: { ok, checkedBy: ok ? by : null } }, { projection: { data: 0 } }); // prettier-ignore
    if (!a) throw notFound('Recording');
    await this.store.note(by, ok ? 'voice approved' : 'voice stopped', a.entry.split(':')[0]!, `${a.entry}: ${a.speaker}`); // prettier-ignore
    await this.store.changed();
    return this.one(a.entry);
  }
  async dropAudio(id: string, by: string): Promise<LuEntry> {
    const a = await this.c.audio.findOneAndDelete({ _id: id }, { projection: { data: 0 } });
    if (!a) throw notFound('Recording');
    await this.store.note(by, 'voice deleted', a.entry.split(':')[0]!, `${a.entry}: ${a.speaker}`);
    if (a.ok) await this.store.changed();
    return this.one(a.entry);
  }
  /** `live`: for members, only what somebody listened to and approved. */
  async audio(id: string, live: boolean): Promise<{ type: string; data: Buffer }> {
    const a = /^[a-f0-9]{24}$/.test(id) ? await this.c.audio.findOne({ _id: id, ...(live ? { ok: true } : {}) }) : null; // prettier-ignore
    if (!a) throw notFound('Recording');
    return { type: a.type, data: Buffer.from(a.data.buffer) };
  }

  // ─── corrections and history ──────────────────────────────────────────────

  async reports(open: unknown): Promise<LuReport[]> {
    const docs = await this.c.reports.find(open === 'all' ? {} : { open: true }, { sort: { open: -1, createdAt: -1 }, limit: 200 }).toArray(); // prettier-ignore
    const names = new Map((await this.c.entries.find({ _id: { $in: docs.map((d) => d.entry) } }).toArray()).map((d) => [d._id, luTitle(d.kind, d.data)[0]])); // prettier-ignore
    return docs.map((d) => ({ id: d._id, entry: d.entry, title: names.get(d.entry) ?? d.entry, text: d.text, open: d.open, answer: d.answer, at: d.createdAt.toISOString() })); // prettier-ignore
  }
  async answer(id: string, body: unknown, by: string) {
    const p = parse(LuReportAnswerSchema, body);
    const d = await this.c.reports.findOneAndUpdate({ _id: id }, { $set: p });
    if (!d) throw notFound('Report');
    await this.store.note(by, p.open ? 'report opened' : 'report closed', d.entry.split(':')[0]!, `${d.entry}${p.answer ? `: ${p.answer}` : ''}`); // prettier-ignore
    return { ok: true };
  }
  async history(lang: unknown): Promise<LuHistoryRow[]> {
    const docs = await this.c.log.find(typeof lang === 'string' && lang ? { lang } : {}, { sort: { at: -1 }, limit: 200 }).toArray(); // prettier-ignore
    return docs.map((d) => ({ at: d.at.toISOString(), by: who(d.by)!, did: d.did, lang: d.lang, text: d.text })); // prettier-ignore
  }
}

/** Why something of a file was refused; a fault of the server is not the file's. */
function said(x: unknown): string {
  if (x instanceof AppError) return x.message;
  if (!(x instanceof z.ZodError)) throw x;
  const i = x.issues[0]!;
  return [i.path.join('.'), i.message].filter(Boolean).join(': ');
}
const head = (d: LuEntryDoc): Omit<LuEntryRow, 'title' | 'about' | 'audio' | 'native'> => ({
  id: d._id,
  lang: d.lang,
  kind: d.kind,
  key: d.key,
  level: d.level,
  source: d.source,
  licence: d.licence,
  state: d.state,
  live: !!d.live,
  changed: !!d.live && d.live.version !== d.version,
  version: d.version,
  note: d.note,
  by: who(d.by)!,
  updatedAt: d.updatedAt.toISOString(),
  checkedBy: who(d.checkedBy),
  checkedAt: d.checkedAt?.toISOString() ?? null,
  publishedBy: who(d.publishedBy),
  publishedAt: d.publishedAt?.toISOString() ?? null,
});
const sound = (a: Omit<LuAudioDoc, 'data'>): LuAudioRow => ({
  id: a._id,
  kind: a.kind,
  speaker: a.speaker,
  licence: a.licence,
  source: a.source,
  ok: a.ok,
  by: who(a.by)!,
  checkedBy: who(a.checkedBy),
  at: a.createdAt.toISOString(),
});
