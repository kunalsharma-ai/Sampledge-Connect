import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  LU_PACK,
  luId,
  type LuAnswered,
  type LuCard,
  type LuCourseView,
  type LuDesk,
  type LuDone,
  type LuEntry,
  type LuEntryInput,
  type LuEntryPage,
  type LuFinished,
  type LuHistoryRow,
  type LuHome,
  type LuImported,
  type LuMyWords,
  type LuPack,
  type LuReport,
  type LuRound,
  type LuRoundKind,
  type LuStep,
  type Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import type { LuKey } from '../src/learning/languages/docs.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Language Universe from an empty database to a finished lesson (docs/language-universe.md). */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const MP3 = Buffer.concat([Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00', 'latin1'), Buffer.alloc(400, 0x55)]); // prettier-ignore
const day = (n = 0) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
let h: Harness;
let mia: Session;
let sam: Session;

/** Like `api`, with the name of the MADP admin. */
const admin = async <T>(method: string, path = '', body?: unknown, by = 'Asha') => {
  const r = await fetch(`${h.url}/v1/panel-network/admin/languages${path}`, { method, headers: { authorization: `Bearer ${MADP}`, 'content-type': 'application/json', 'x-madp-actor': by }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); // prettier-ignore
  return { status: r.status, body: (await r.json()) as T };
};
const as = <T>(who: Session, method: string, path = '', body?: unknown) =>
  api<T>(h, method, `/v1/learning/universe${path}`, { token: who.accessToken, ...(body === undefined ? {} : { body }) }); // prettier-ignore
const ok = async <T>(r: Promise<{ status: number; body: T }>) => {
  const x = await r;
  expect(x.status, JSON.stringify(x.body)).toBe(200);
  return x.body;
};
const c = () => h.app.get(TenantDb).languageUniverse;

const E = (kind: LuEntryInput['kind'], key: string, data: Record<string, unknown>): LuEntryInput => ({ lang: 'fr', kind, key, level: 'a1', data, source: 'Written for this test', licence: 'Our own' }); // prettier-ignore
const W: [string, string, string, string][] = [
  ['hello', 'Bonjour', 'Hello', 'नमस्ते'], ['thanks', 'Merci', 'Thank you', 'धन्यवाद'], ['yes', 'Oui', 'Yes', 'हाँ'],
  ['no', 'Non', 'No', 'नहीं'], ['bye', 'Au revoir', 'Goodbye', 'अलविदा'], ['water', 'eau', 'Water', 'पानी'],
  ['bread', 'pain', 'Bread', 'रोटी'], ['milk', 'lait', 'Milk', 'दूध'], ['tea', 'thé', 'Tea', 'चाय'],
]; // prettier-ignore
const S: [string, string, string, string][] = [
  ['how-are-you', 'Bonjour, comment allez-vous ?', 'Hello, how are you?', 'नमस्ते, आप कैसे हैं?'],
  ['im-well', 'Je vais très bien.', 'I am very well.', 'मैं बहुत ठीक हूँ।'],
  ['soon', 'À bientôt !', 'See you soon!', 'फिर मिलेंगे!'],
  ['some-water', "Je voudrais de l'eau.", 'I would like some water.', 'मुझे पानी चाहिए।'],
  ['drink-tea', 'Je bois du thé.', 'I drink tea.', 'मैं चाय पीता हूँ।'],
]; // prettier-ignore
const t = (en: string, hi = en) => ({ en, hi });
const PACK: LuEntryInput[] = [
  ...W.map(([k, text, en, hi]) => E('word', k, { text, mean: { en, hi }, type: 'phrase', topic: 'first', sound: { en: text } })), // prettier-ignore
  ...S.map(([k, text, en, hi]) => E('sentence', k, { text, mean: { en, hi }, topic: 'first' })),
  E('grammar', 'vous-tu', { title: t('Vous or tu'), text: { en: 'Two words for you.' }, parts: [{ title: t('Vous'), examples: [{ text: 'vous allez', mean: t('you go') }] }], quiz: [{ q: t('Which one for your manager?'), opts: ['tu', 'vous'], right: 1, why: t('It is polite.') }] }), // prettier-ignore
  E('talk', 'meeting', { title: t('Meeting'), scene: t('Two people meet'), topic: 'first', roles: ['Asha', 'Paul'], lines: ['Bonjour !', 'Bonjour, ça va ?', 'Ça va, merci.', 'Au revoir !'].map((text, i) => ({ who: i % 2, text, mean: t(text), not: 'Non.' })) }), // prettier-ignore
  E('lab', 'thanks', { mean: t('Thank you'), ways: [{ text: 'Merci', tone: 'any', note: t('Always right') }] }), // prettier-ignore
  E('lesson', 'greetings', { title: t('Basic greetings'), aim: t('Say hello'), words: ['hello', 'thanks', 'yes', 'no', 'bye'], sentences: ['how-are-you', 'im-well', 'soon'], grammar: 'vous-tu', talk: 'meeting' }), // prettier-ignore
  E('lesson', 'cafe', { title: t('At the café'), aim: t('Order'), words: ['water', 'bread', 'milk', 'tea'], sentences: ['some-water', 'drink-tea'] }), // prettier-ignore
  E('lesson', 'test-1', { title: t('Unit test'), aim: t('What you know'), test: true }),
  E('course', 'a1', { title: t('French, A1'), aim: t('First words'), units: [{ title: t('First meetings'), lessons: ['greetings', 'cafe'] }, { title: t('Check'), lessons: ['test-1'] }] }), // prettier-ignore
];
const ids = (list = PACK) => list.map((e) => luId(e.lang, e.kind, e.key));
const move = (to: string, list = ids(), who = 'Asha') => admin<LuDone>('POST', '/move', { ids: list, to }, who); // prettier-ignore
const publish = (list: string[], who = 'Ravi') => admin<LuDone>('POST', '/publish', { ids: list }, who); // prettier-ignore
/** Everything out, by two people. */
async function out() {
  await ok(admin('POST', '/import', { format: LU_PACK, entries: PACK }));
  expect((await ok(move('review'))).left).toEqual([]);
  expect((await ok(move('approved'))).done).toBe(PACK.length);
  expect((await ok(publish(ids()))).left).toEqual([]);
}
const start = (who: Session, kind: LuRoundKind, key?: string, base = 'en', d = day()) =>
  as<LuRound>(who, 'POST', '/rounds', { lang: 'fr', base, kind, ...(key ? { key } : {}), day: d });
type Q = Extract<LuStep, { q: number }>;
const asks = (r: LuRound) => r.steps.filter((s): s is Q => 'q' in s);
/** The answers, read from the database as no browser can. */
async function keyOf(id: string) {
  return (await c().rounds.findOne({ _id: id }))!.keys;
}
const right = (k: LuKey) => (k.is === 'pick' ? k.right : k.accept[0]!);
async function play(who: Session, r: LuRound, wrong = 0) {
  let bad = wrong;
  for (let i = 0; i < asks(r).length; i++) {
    const s = asks(r)[i]!;
    const k = (await keyOf(r.id))[s.q]!;
    const miss = bad-- > 0;
    const answer = !miss ? right(k) : k.is === 'pick' ? (k.right + 1) % (s as { opts: string[] }).opts.length : 'xx'; // prettier-ignore
    let m = await ok(as<LuAnswered>(who, 'POST', `/rounds/${r.id}/answers`, { q: s.q, answer }));
    if (m.again) m = await ok(as<LuAnswered>(who, 'POST', `/rounds/${r.id}/answers`, { q: s.q, answer })); // prettier-ignore
    expect(m.is, JSON.stringify([s, k])).toBe(miss ? 'wrong' : 'right');
    if (m.next) r.steps.push(m.next);
  }
  return ok(as<LuFinished>(who, 'POST', `/rounds/${r.id}/finish`));
}

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP } as never);
  const tenant = await registerTenant(h);
  mia = await inviteAndLogin(h, tenant.session, tenant.slug, 'Mia Chen');
  sam = await inviteAndLogin(h, tenant.session, tenant.slug, 'Sam Roy');
});
beforeEach(async () => {
  for (const x of Object.values(c())) await x.deleteMany({} as never);
  // Most tests are about the way through the check; the first four languages are open without it.
  await c().settings.insertOne({ _id: 'beta', langs: [] });
});
afterAll(() => h.close());

describe('MADP', () => {
  it('is the only one that may write, with its key', async () => {
    for (const [m, p] of [['GET', ''], ['GET', '/entries'], ['PUT', '/entries'], ['POST', '/publish'], ['GET', '/export?lang=fr']] as const) // prettier-ignore
      for (const token of [mia.accessToken, 'wrong-key-wrong-key-wrong-key-000000'])
        expect((await api(h, m, `/v1/panel-network/admin/languages${p}`, { token, ...(m === 'GET' ? {} : { body: {} }) })).status).toBeGreaterThanOrEqual(401); // prettier-ignore
  });

  it('imports, looks first when asked, and says what is wrong with each line', async () => {
    const entries = [...PACK, { ...PACK[0], key: 'Bad Key' }, E('word', 'x', { text: 'x' }), PACK[1], { ...PACK[2], lang: 'xx' }]; // prettier-ignore
    const look = await ok(admin<LuImported>('POST', '/import', { format: LU_PACK, dry: true, entries })); // prettier-ignore
    expect(look).toMatchObject({ added: PACK.length, changed: 0, same: 0 });
    expect(look.wrong.map((w) => w.at)).toEqual([0, 1, 2, 3].map((n) => PACK.length + n));
    expect(look.wrong.map((w) => w.why).join(' ')).toMatch(/small letters.*twice.*Add the language xx/s); // prettier-ignore
    expect(await c().entries.countDocuments()).toBe(0);
    await ok(admin('POST', '/import', { format: LU_PACK, entries: PACK }));
    const again = await ok(
      admin<LuImported>('POST', '/import', { format: LU_PACK, entries: PACK }),
    );
    expect(again).toEqual({ added: 0, changed: 0, same: PACK.length, wrong: [] });
    // What comes out goes in again unchanged.
    const pack = await ok(admin<LuPack>('GET', '/export?lang=fr'));
    expect(pack.entries).toHaveLength(PACK.length);
    expect((await ok(admin<LuImported>('POST', '/import', pack))).same).toBe(PACK.length);
  });

  it('needs a checker and another person to publish, and stops what is wrong', async () => {
    await ok(admin('POST', '/import', { format: LU_PACK, entries: PACK }));
    const lesson = 'fr:lesson:greetings';
    expect((await ok(publish([lesson]))).left[0]!.why).toMatch(/not approved/);
    // Straight to approved is not possible.
    expect((await ok(move('approved'))).done).toBe(0);
    await ok(move('review'));
    await ok(move('approved', ids().filter((i) => i !== 'fr:word:bye'))); // prettier-ignore
    expect((await ok(publish([lesson]))).left[0]!.why).toMatch(/fr:word:bye is not approved/);
    await ok(move('approved', ['fr:word:bye']));
    expect((await ok(publish([lesson], 'Asha'))).left[0]!.why).toMatch(/another admin/);
    // A lesson takes its 5 words, 3 sentences, grammar and conversation along.
    expect(await ok(publish([lesson]))).toEqual({ done: 11, left: [] });

    // Letters of another script and a lesson that names something unknown never get to review.
    await ok(admin('PUT', '/entries', E('word', 'odd', { text: 'Bonjоur', mean: t('Hello'), type: 'phrase', topic: 'first' }))); // prettier-ignore
    await ok(admin('PUT', '/entries', E('lesson', 'broken', { title: t('B'), aim: t('B'), words: ['hello', 'yes', 'gone'], sentences: ['soon', 'im-well'] }))); // prettier-ignore
    const { left } = await ok(move('review', ['fr:word:odd', 'fr:lesson:broken']));
    expect(left.map((l) => l.why).sort().join()).toMatch(/fr:word:gone does not exist.*letters that are not Latin/s); // prettier-ignore
  });

  it('keeps showing the checked version while a change waits', async () => {
    await out();
    const e = await ok(admin<LuEntry>('GET', '/entries/fr:word:hello'));
    const body = { ...E('word', 'hello', { ...e.data, text: 'Bonjour !' }) };
    expect((await admin('PUT', '/entries', body)).status).toBe(409);
    expect((await admin('PUT', '/entries?version=7', body)).status).toBe(409);
    const saved = await ok(admin<LuEntry>('PUT', `/entries?version=${e.version}`, body, 'Ravi'));
    expect(saved).toMatchObject({ state: 'draft', live: true, changed: true, by: 'Ravi' });
    const shown = async () => ((await ok(start(mia, 'lesson', 'greetings'))).steps[1] as { word: { text: string } }).word.text; // prettier-ignore
    expect(await shown()).toBe('Bonjour');
    const changed = await ok(admin<LuEntryPage>('GET', '/entries?state=changed'));
    expect(changed.items.map((i) => i.id)).toEqual(['fr:word:hello']);
    await ok(move('review', ['fr:word:hello']));
    await ok(move('approved', ['fr:word:hello']));
    await ok(publish(['fr:word:hello']));
    expect(await shown()).toBe('Bonjour !');
  });

  it('does not delete or take off what a lesson teaches', async () => {
    await out();
    expect((await admin('DELETE', '/entries/fr:word:hello')).status).toBe(400);
    expect((await ok(admin<LuDone>('POST', '/take-off', { ids: ['fr:word:hello'] }))).left[0]!.why).toMatch(/greetings/); // prettier-ignore
    expect((await ok(admin<LuDone>('POST', '/take-off', { ids: ['fr:lesson:greetings'] }))).done).toBe(1); // prettier-ignore
    const course = await ok(as<LuCourseView>(mia, 'GET', '/courses/fr'));
    expect(course.units[0]!.lessons.map((l) => l.key)).toEqual(['cafe']);
    const log = await ok(admin<LuHistoryRow[]>('GET', '/history?lang=fr'));
    expect(log.map((l) => l.did)).toEqual(['taken off', 'published', 'approved', 'sent to review', 'imported']); // prettier-ignore
  });

  it('plays a voice only after somebody approved it, a native one first', async () => {
    await out();
    const q = (kind: string, speaker: string) => `/audio?${new URLSearchParams({ entry: 'fr:word:hello', kind, speaker, licence: 'CC BY 4.0', source: 'Recorded for this test' })}`; // prettier-ignore
    const up = async (path: string, bytes: Buffer) => {
      const r = await fetch(`${h.url}/v1/panel-network/admin/languages${path}`, { method: 'POST', headers: { authorization: `Bearer ${MADP}`, 'content-type': 'application/octet-stream', 'x-madp-actor': 'Asha' }, body: Uint8Array.from(bytes) }); // prettier-ignore
      return { status: r.status, body: (await r.json()) as LuEntry };
    };
    expect((await up(q('native', 'Claire'), Buffer.from('<svg onload=alert(1)>'))).status).toBeGreaterThanOrEqual(400); // prettier-ignore
    const first = (await ok(up(q('computer', 'Piper, Siwis'), MP3))).audio[0]!;
    const native = (await ok(up(q('native', 'Claire'), MP3))).audio.find((a) => a.kind === 'native')!; // prettier-ignore
    const heard = async () => ((await ok(start(mia, 'lesson', 'greetings'))).steps[1] as { word: { hear: unknown } }).word.hear; // prettier-ignore
    const get = (id: string) => fetch(`${h.url}/v1/learning/universe/audio/${id}`);
    expect(await heard()).toBeNull();
    expect((await get(first.id)).status).toBe(404);
    await ok(admin('PATCH', `/audio/${first.id}`, { ok: true }));
    expect(await heard()).toMatchObject({ kind: 'computer', speaker: 'Piper, Siwis' });
    await ok(admin('PATCH', `/audio/${native.id}`, { ok: true }));
    expect(await heard()).toMatchObject({ kind: 'native', speaker: 'Claire', id: native.id });
    const r = await get(native.id);
    expect([r.status, r.headers.get('content-type')]).toEqual([200, 'audio/mpeg']);
    expect(Buffer.from(await r.arrayBuffer()).equals(MP3)).toBe(true);
  });

  it('takes a whole level one step further at once, still with two people', async () => {
    await ok(admin('POST', '/import', { format: LU_PACK, entries: PACK }));
    const step = (to: string, by: string) => admin<LuDone>('POST', '/course', { lang: 'fr', level: 'a1', to }, by); // prettier-ignore
    expect((await ok(step('approved', 'Asha'))).done).toBe(0);
    expect(await ok(step('review', 'Asha'))).toEqual({ done: PACK.length, left: [] });
    expect(await ok(step('approved', 'Asha'))).toEqual({ done: PACK.length, left: [] });
    const own = await ok(step('published', 'Asha'));
    expect(own.done).toBe(0);
    expect(own.left[0]!.why).toMatch(/another admin/);
    expect(await ok(step('published', 'Ravi'))).toEqual({ done: PACK.length, left: [] });
    expect((await ok(as<LuCourseView>(mia, 'GET', '/courses/fr'))).beta).toBe(false);
    expect((await admin('POST', '/course', { lang: 'fr', level: 'a1', to: 'draft' })).status).toBe(400); // prettier-ignore
  });

  it('opens the four prepared courses by itself, as Beta, until MADP says otherwise', async () => {
    await c().settings.deleteMany({});
    const open = async () => (await ok(as<LuHome>(mia, 'GET', `?day=${day()}`))).languages.filter((l) => l.open); // prettier-ignore
    const all = await open();
    expect(all.map((l) => l.code).sort()).toEqual(['en', 'es', 'fr', 'hi']);
    expect(all.every((l) => l.beta && l.levels.includes('a1'))).toBe(true);
    const course = await ok(as<LuCourseView>(mia, 'GET', '/courses/en?base=hi'));
    expect(course).toMatchObject({ beta: true, lessons: 42 });
    expect(course.bases).toContain('hi');
    // Loading the drafts to check them changes nothing for members; switching one off leaves the others.
    await ok(admin('POST', '/prepared/fr'));
    expect(await open()).toHaveLength(4);
    await ok(admin('POST', '/beta', { lang: 'fr', on: false }));
    expect((await open()).map((l) => l.code).sort()).toEqual(['en', 'es', 'hi']);
  });

  it('shows a language before the check only when asked, and says so', async () => {
    const home = async () => (await ok(as<LuHome>(mia, 'GET', `?day=${day()}`))).languages;
    const at = async (code: string) => (await home()).find((l) => l.code === code)!;
    expect(await at('es')).toMatchObject({ open: false, beta: false, soon: true });
    expect(await at('sw')).toMatchObject({ open: false, soon: false });
    expect((await admin('POST', '/beta', { lang: 'sw', on: true })).status).toBe(400);
    // The prepared course comes along as drafts; nothing counts as checked.
    await ok(admin('POST', '/beta', { lang: 'es', on: true }));
    expect(await at('es')).toMatchObject({ open: true, beta: true, soon: false, levels: ['a1'] });
    const desk = (await ok(admin<LuDesk>('GET'))).languages.find((l) => l.code === 'es')!;
    expect(desk).toMatchObject({ beta: true, prepared: 0, counts: { live: 0, approved: 0 } });
    const course = await ok(as<LuCourseView>(mia, 'GET', '/courses/es'));
    expect(course).toMatchObject({ beta: true, lessons: 42 });
    const key = course.units[0]!.lessons[0]!.key;
    const round = await ok(as<LuRound>(mia, 'POST', '/rounds', { lang: 'es', base: 'en', kind: 'lesson', key, day: day() })); // prettier-ignore
    expect(asks(round).length).toBeGreaterThan(5);

    // A correction is seen at once.
    const e = await ok(admin<LuEntry>('GET', '/entries/es:course:a1'));
    const { lang, kind, key: k, level, source, licence } = e;
    await ok(admin('PUT', `/entries?version=${e.version}`, { lang, kind, key: k, level, source, licence, data: { ...e.data, title: t('Spanish for you') } })); // prettier-ignore
    expect((await ok(as<LuCourseView>(mia, 'GET', '/courses/es'))).title).toBe('Spanish for you');

    // Checked and published: the label goes by itself, and hiding the unchecked changes nothing.
    for (const [to, by] of [['review', 'Asha'], ['approved', 'Asha'], ['published', 'Ravi']] as const) // prettier-ignore
      expect((await ok(admin<LuDone>('POST', '/course', { lang: 'es', level: 'a1', to }, by))).left).toEqual([]); // prettier-ignore
    expect(await at('es')).toMatchObject({ open: true, beta: false });

    await ok(admin('POST', '/beta', { lang: 'fr', on: true }));
    expect((await at('fr')).open).toBe(true);
    await ok(admin('POST', '/beta', { lang: 'fr', on: false }));
    expect(await at('fr')).toMatchObject({ open: false, soon: true });
    await ok(admin('POST', '/beta', { lang: 'es', on: false }));
    expect((await at('es')).open).toBe(true);
  });

  it('adds a language and learns it from another one by the shared keys', async () => {
    const de = { code: 'xq', name: 'Testish', native: 'Testo', hello: 'Ola', voice: 'xq', script: 'Latin' }; // prettier-ignore
    expect((await admin('PUT', '/language', { ...de, script: 'Klingon' })).status).toBe(400);
    await ok(admin('PUT', '/language', de));
    await out();
    const own = [...W, ...S].map(([k], i) => ({ ...E(i < W.length ? 'word' : 'sentence', k, { text: `testo ${'abcdefghijklmnop'[i]}`, mean: t('x'), topic: 'first', ...(i < W.length ? { type: 'phrase' } : {}) }), lang: 'xq' })); // prettier-ignore
    await ok(admin('POST', '/import', { format: LU_PACK, entries: own }));
    await ok(move('review', ids(own)));
    await ok(move('approved', ids(own)));
    await ok(publish(ids(own)));
    const course = await ok(as<LuCourseView>(mia, 'GET', '/courses/fr'));
    expect(course.bases.sort()).toEqual(['en', 'hi', 'xq']);
    const r = await ok(start(mia, 'lesson', 'greetings', 'xq'));
    expect(r.steps[1]).toMatchObject({ k: 'word', word: { text: 'Bonjour', mean: 'testo a' } });
  });
});

describe('a member', () => {
  it('sees no lessons before any are published, and can ask for a language', async () => {
    await ok(admin('POST', '/import', { format: LU_PACK, entries: PACK }));
    const home = await ok(as<LuHome>(mia, 'GET', `?day=${day()}`));
    expect(home.languages.filter((l) => l.open)).toEqual([]);
    expect(home.languages.length).toBeGreaterThan(35);
    expect((await as(mia, 'GET', '/courses/fr')).status).toBe(404);
    for (const on of [true, true]) await ok(as(mia, 'POST', '/votes', { lang: 'sw', on }));
    await ok(as(sam, 'POST', '/votes', { lang: 'sw', on: true }));
    const desk = await ok(admin<LuDesk>('GET'));
    expect(desk.languages.find((l) => l.code === 'sw')!.votes).toBe(2);
    expect(desk.languages.find((l) => l.code === 'fr')!.counts.draft).toBe(PACK.length);
  });

  it('walks a lesson: marked here, counted once, words come back tomorrow', async () => {
    await out();
    expect((await start(mia, 'lesson', 'cafe')).status).toBe(409);
    expect((await start(mia, 'daily')).status).toBe(409);
    const r = await ok(start(mia, 'lesson', 'greetings', 'hi'));
    expect(r.title).toBe('Basic greetings');
    expect([...new Set(r.steps.map((s) => s.k))].sort()).toEqual(['grammar', 'intro', 'order', 'pick', 'sentences', 'speak', 'talk', 'word', 'write']); // prettier-ignore
    expect(JSON.stringify(r)).not.toMatch(/"right"|accept/);
    expect(r.steps.find((s) => s.k === 'grammar')).toMatchObject({ grammar: { english: true } });
    // Nothing can be finished without the answers.
    expect((await as(mia, 'POST', `/rounds/${r.id}/finish`)).status).toBe(409);
    expect((await as(sam, 'POST', `/rounds/${r.id}/finish`)).status).toBe(404);
    const done = await play(mia, r);
    expect(done).toMatchObject({ xp: 20, repeated: false, words: 5, badges: ['first'], passed: null }); // prettier-ignore
    expect(done.right).toBe(done.of);
    expect(await ok(as(mia, 'POST', `/rounds/${r.id}/finish`))).toMatchObject({ xp: 0, repeated: true }); // prettier-ignore

    // The same lesson again teaches, and earns nothing.
    const again = await play(mia, await ok(start(mia, 'lesson', 'greetings')));
    expect(again).toMatchObject({ xp: 0, repeated: true, words: 0 });
    const home = await ok(as<LuHome>(mia, 'GET', `?day=${day()}`));
    expect(home.me).toMatchObject({ xp: 20, streak: 1, words: 5, right: 100, badges: ['first'] });
    expect(home.learning[0]).toMatchObject({ lang: 'fr', done: 1, lessons: 3, next: { key: 'cafe' } }); // prettier-ignore
    expect(home.today).toMatchObject({ lang: 'fr', cards: 0, daily: 'open' });
    // Somebody else's record is their own.
    expect((await ok(as<LuHome>(sam, 'GET', `?day=${day()}`))).me).toMatchObject({ xp: 0, words: 0 }); // prettier-ignore
  });

  it('gives a second try when writing, and lets accents pass with a note', async () => {
    await out();
    const r = await ok(start(mia, 'lesson', 'greetings'));
    const w = asks(r).find((s) => s.k === 'write')!;
    const say = (answer: unknown) => ok(as<LuAnswered>(mia, 'POST', `/rounds/${r.id}/answers`, { q: w.q, answer })); // prettier-ignore
    expect(await say('nope')).toMatchObject({ is: 'wrong', again: true, answer: '' });
    const text = ((await keyOf(r.id))[w.q] as { answer: string }).answer;
    const bare = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const m = await say(bare.toUpperCase());
    expect(m).toMatchObject({ is: bare === text ? 'right' : 'near', again: false, answer: text });
    // The first mark stays.
    expect(await say('nope')).toEqual(m);
    // Closed in the middle, it goes on where it was.
    const back = await ok(start(mia, 'lesson', 'greetings'));
    expect(back.id).toBe(r.id);
    expect(back.marks[w.q]).toMatchObject({ is: m.is });
  });

  it('passes a unit test at 70 percent, not below', async () => {
    await out();
    for (const k of ['greetings', 'cafe']) await play(mia, await ok(start(mia, 'lesson', k)));
    const r = await ok(start(mia, 'lesson', 'test-1'));
    expect(r.kind).toBe('test');
    expect(asks(r).every((s) => s.test)).toBe(true);
    // Asking again gives no other questions.
    expect((await ok(start(mia, 'lesson', 'test-1'))).id).toBe(r.id);
    const lost = await play(mia, r, Math.ceil(asks(r).length * 0.4));
    expect(lost).toMatchObject({ passed: false, xp: 0 });
    const won = await play(mia, await ok(start(mia, 'lesson', 'test-1')), 1);
    expect(won).toMatchObject({ passed: true, xp: 30, badges: ['unit', 'course'] });
  });

  it('gives the daily challenge once a day, and brings cards back by what was said', async () => {
    await out();
    await play(mia, await ok(start(mia, 'lesson', 'greetings')));
    expect(await play(mia, await ok(start(mia, 'daily')))).toMatchObject({ xp: 10, of: 5 });
    expect(await play(mia, await ok(start(mia, 'daily')))).toMatchObject({ xp: 0, repeated: true });
    expect(asks(await ok(start(mia, 'listen'))).every((s) => /hear/.test((s as { ask: string }).ask))).toBe(true); // prettier-ignore

    const cards = (d = day(1)) => ok(as<LuCard[]>(mia, 'GET', `/courses/fr/cards?day=${d}&base=hi`)); // prettier-ignore
    expect(await cards(day())).toEqual([]);
    const all = await cards();
    expect(all).toHaveLength(5);
    expect(all[0]!.back).toEqual({ forgot: 0, hard: 1, good: 3, easy: 7 });
    const rate = (id: string, rate: string) => ok(as<{ due: string; xp: number }>(mia, 'POST', `/cards/${id}`, { rate, day: day(1) })); // prettier-ignore
    expect(await rate(all[0]!.word.id, 'good')).toEqual({ due: day(4), xp: 1 });
    // Not due any more: pressing again changes nothing.
    expect(await rate(all[0]!.word.id, 'easy')).toEqual({ due: day(4), xp: 0 });
    expect(await rate(all[1]!.word.id, 'forgot')).toEqual({ due: day(1), xp: 1 });
    expect(await rate(all[1]!.word.id, 'hard')).toEqual({ due: day(2), xp: 0 });
    expect(await cards()).toHaveLength(3);
  });

  it('keeps My Words: saved, searched, taken out again', async () => {
    await out();
    const mine = (q = '') => ok(as<LuMyWords>(mia, 'GET', `/courses/fr/words?day=${day()}&base=en${q}`)); // prettier-ignore
    await ok(as(mia, 'POST', '/saved', { item: 'fr:word:tea', on: true }));
    expect((await mine()).items).toMatchObject([{ text: 'thé', saved: true, due: null }]);
    await play(mia, await ok(start(mia, 'lesson', 'greetings')));
    expect((await mine()).counts).toEqual({ all: 6, saved: 1, due: 0, known: 0 });
    expect((await mine('&q=the')).items.map((w) => w.text)).toEqual(['thé']);
    expect((await mine('&show=saved')).total).toBe(1);
    await ok(as(mia, 'POST', '/saved', { item: 'fr:word:tea', on: false }));
    expect((await mine()).counts.all).toBe(5);
    expect((await as(mia, 'POST', '/saved', { item: 'fr:lesson:cafe', on: true })).status).toBe(404); // prettier-ignore
  });

  it('finds a level: right answers go up, wrong ones stay at the start', async () => {
    await out();
    const well = await play(mia, await ok(start(mia, 'level')));
    expect(well.startAt).toBeTruthy();
    const course = await ok(as<LuCourseView>(mia, 'GET', '/courses/fr'));
    expect(course.units.flatMap((u) => u.lessons).map((l) => l.state)[0]).toBe('open');
    const bad = await play(sam, await ok(start(sam, 'level')), 99);
    expect(bad.startAt!.lesson).toBe('greetings');
    expect((await start(sam, 'lesson', 'cafe')).status).toBe(409);
  });

  it('sends a mistake to the checkers', async () => {
    await out();
    await ok(as(mia, 'POST', '/reports', { entry: 'fr:word:tea', text: 'The meaning is wrong' }));
    expect((await as(mia, 'POST', '/reports', { entry: 'fr:word:none', text: 'abc' })).status).toBe(404); // prettier-ignore
    const [r] = await ok(admin<LuReport[]>('GET', '/reports'));
    expect(r).toMatchObject({ title: 'thé', open: true });
    expect(JSON.stringify(r)).not.toContain(mia.user.userId);
    await ok(admin('PATCH', `/reports/${r!.id}`, { open: false, answer: 'Put right' }));
    expect(await ok(admin('GET', '/reports'))).toEqual([]);
  });

  it('is closed when MADP switches it off, and no route tells who learns what', async () => {
    await out();
    await play(mia, await ok(start(mia, 'lesson', 'greetings')));
    const desk = await ok(admin<LuDesk>('GET'));
    expect(desk).toMatchObject({ learners: 1, activeWeek: 1, lessonsDone: 1 });
    expect(JSON.stringify(desk)).not.toContain(mia.user.userId);
    await ok(admin('PUT', '/policy', { on: false }));
    expect((await start(mia, 'lesson', 'greetings')).status).toBe(403);
    const home = await ok(as<LuHome>(mia, 'GET', `?day=${day()}`));
    expect([home.policy.on, home.learning]).toEqual([false, []]);
  });
});
