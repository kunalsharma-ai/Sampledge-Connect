import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_LEARN_POLICY,
  LEARN_PATHS,
  LEARN_SUBJECTS,
  SOLAR_PLANETS,
  SOLAR_QUIZZES,
  learnRound,
  solarMoons,
  type LearnArticle,
  type LearnArticleRow,
  type LearnBank,
  type LearnBoard,
  type LearnCertificate,
  type LearnMarked,
  type LearnMe,
  type LearnPolicyView,
  type LearnReport,
  type LearnRoundView,
  type LearnTrend,
  type LearnUsage,
  type Session,
} from '@sampledge/contracts';
import { BANK_JSON } from '../src/learning/bank.js';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
let mia: Session;
let ravi: Session;
let staff: Session;
const bank = JSON.parse(BANK_JSON) as LearnBank;
const today = new Date().toISOString().slice(0, 10);

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = <T>(s: Session, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const me = async (s: Session) =>
  (await call<LearnMe>(s, 'GET', `/v1/learning/me?day=${today}`)).body;

/** Answers a round, `right` of them correctly, by looking the answers up in the bank. */
async function play(s: Session, start: Record<string, unknown>, right: number) {
  const r = await call<LearnRoundView>(s, 'POST', '/v1/learning/rounds', { day: today, ...start });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  expect(JSON.stringify(r.body)).not.toMatch(/"right"|"why"/);
  const seed = (await h.app.get((await import('../src/database/tenant-db.js')).TenantDb).learning.rounds.findOne({ _id: r.body.id }))!.seed; // prettier-ignore
  const key = learnRound(bank, r.body.quiz, r.body.level, seed);
  let last!: LearnMarked;
  for (const [at, q] of key.entries()) {
    const choice = at < right ? q.right : (q.right + 1) % q.options.length;
    const a = await call<LearnMarked>(s, 'POST', `/v1/learning/rounds/${r.body.id}/answers`, { at, choice }); // prettier-ignore
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect(a.body.ok).toBe(at < right);
    last = a.body;
  }
  return { round: r.body, last };
}

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  mia = await inviteAndLogin(h, t.session, t.slug, 'Mia Chen');
  ravi = await inviteAndLogin(h, t.session, t.slug, 'Ravi Kumar');
  staff = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, staff, 'admin');
});
afterAll(() => h.close());

describe('rounds are marked by the server', () => {
  it('counts points, the day, the streak and the first badges', async () => {
    const { last } = await play(mia, { quiz: 'flags' }, 10);
    expect(last.result).toMatchObject({ right: 10, total: 10, points: 10 });
    expect(last.result!.badges.sort()).toEqual(['first', 'perfect']);
    const m = await me(mia);
    expect(m.points).toBe(10);
    expect(m.days[today]).toEqual([10, 10]);
    expect(m.streak).toEqual({ now: 1, best: 1 });
    expect(m.results[0]).toMatchObject({ quiz: 'flags', right: 10, total: 10 });
  });

  it('answers count once, in order, and only for the person whose round it is', async () => {
    const r = (await call<LearnRoundView>(mia, 'POST', '/v1/learning/rounds', { quiz: 'capitals', day: today })).body; // prettier-ignore
    const url = `/v1/learning/rounds/${r.id}/answers`;
    const before = (await me(mia)).days[today]![0];
    expect((await call(mia, 'POST', url, { at: 3, choice: 0 })).status).toBe(409);
    const [a, b] = await Promise.all([
      call(mia, 'POST', url, { at: 0, choice: 0 }),
      call(mia, 'POST', url, { at: 0, choice: 1 }),
    ]);
    expect([a.status, b.status].filter((x) => x === 200).length).toBeGreaterThan(0);
    expect((await me(mia)).days[today]![0]).toBe(before + 1);
    expect((await call(ravi, 'POST', url, { at: 1, choice: 0 })).status).toBe(404);
  });

  it('gives everybody the same daily challenge, once a day', async () => {
    const a = await play(mia, { quiz: 'mixed', daily: true }, 5);
    const b = await play(ravi, { quiz: 'mixed', daily: true }, 5);
    expect(a.round.questions).toEqual(b.round.questions);
    const again = await call(mia, 'POST', '/v1/learning/rounds', { quiz: 'mixed', daily: true, day: today }); // prettier-ignore
    expect(again.status).toBe(409);
    const far = await call(mia, 'POST', '/v1/learning/rounds', { quiz: 'mixed', day: '2020-01-01' }); // prettier-ignore
    expect(far.status).toBe(400);
  });

  it('finishes a path: read steps by the person, quiz steps only by passing', async () => {
    const path = LEARN_PATHS.find((p) => p.id === 'how-things-work')!;
    for (const l of path.lessons) {
      const r = await call(ravi, 'POST', '/v1/learning/me/lessons', { path: path.id, lesson: l.id }); // prettier-ignore
      expect(r.status).toBe('quiz' in l.open ? 400 : 200);
    }
    const step = path.lessons.find((l) => 'quiz' in l.open)!;
    const lost = await play(ravi, { quiz: 'flags', path: path.id, lesson: step.id }, 5);
    expect(lost.round.quiz).toBe('science');
    expect(lost.last.result!.lesson).toBe(false);
    const won = await play(ravi, { quiz: 'flags', path: path.id, lesson: step.id }, 6);
    expect(won.last.result!.lesson).toBe(true);
    expect(won.last.result!.badges).toContain('path');
  });
});

describe('subjects, the weekly challenge and the leaderboard', () => {
  it('walks a subject journey to its end, with the date it was finished', async () => {
    const id = LEARN_SUBJECTS[7].id;
    for (const l of LEARN_PATHS.find((p) => p.id === id)!.lessons)
      if ('subject' in l.open) expect((await call(mia, 'POST', '/v1/learning/me/lessons', { path: id, lesson: l.id })).status).toBe(200); // prettier-ignore
    expect((await me(mia)).finished[id]).toBeUndefined();
    const { round, last } = await play(mia, { quiz: id, level: 'expert', path: id, lesson: 'quiz' }, 10); // prettier-ignore
    // A subject has one level, whatever was asked for.
    expect(round.level).toBe('intermediate');
    expect(last.result).toMatchObject({ right: 10, points: 20, lesson: true });
    const m = await me(mia);
    expect(m.finished[id]!.slice(0, 10)).toBe(today);
    const card = await call<LearnCertificate>(mia, 'GET', `/v1/learning/certificates/${id}`);
    expect(card.body).toMatchObject({ name: 'Mia Chen', at: m.finished[id] });
    expect((await call(ravi, 'GET', `/v1/learning/certificates/${id}`)).status).toBe(404);
    const item = { kind: 'read', id: `${id}:light`, name: 'A reading', shelf: id };
    expect((await call(mia, 'POST', '/v1/learning/me/saved', item)).status).toBe(200);
    await call(mia, 'DELETE', `/v1/learning/me/saved/${encodeURIComponent(`read:${id}:light`)}`);
    expect((await me(mia)).saved).toEqual([]);
  });

  it('a challenge that was left goes on where it stopped, and is played once a week', async () => {
    const start = () => call<LearnRoundView>(mia, 'POST', '/v1/learning/rounds', { quiz: 'weekly', day: today }); // prettier-ignore
    const a = (await start()).body;
    expect(a.questions).toHaveLength(LEARN_SUBJECTS.length);
    await call(mia, 'POST', `/v1/learning/rounds/${a.id}/answers`, { at: 0, choice: 0 });
    const b = (await start()).body;
    expect(b.id).toBe(a.id);
    expect(b.done).toHaveLength(1);
    for (let at = 1; at < a.questions.length; at++)
      await call(mia, 'POST', `/v1/learning/rounds/${a.id}/answers`, { at, choice: 1 });
    expect((await start()).status).toBe(409);
    const m = await me(mia);
    expect(m.weeklyDone).toBeTruthy();
    expect(m.badges.map((x) => x.id)).toContain('weekly');
  });

  it('shows only people who joined, with their challenge answers', async () => {
    const board = async (s: Session, circle = 'mine') =>
      (await call<LearnBoard>(s, 'GET', `/v1/learning/board?circle=${circle}&day=${today}`)).body;
    expect(await board(ravi)).toMatchObject({ rows: [], joined: false, score: 5 });
    await call(mia, 'PATCH', '/v1/learning/me/prefs', { board: true });
    const seen = await board(ravi);
    expect(seen.rows).toHaveLength(1);
    expect(seen.rows[0]).toMatchObject({ name: 'Mia Chen', me: false, rank: 1 });
    await call(ravi, 'PATCH', '/v1/learning/me/prefs', { board: true });
    const both = await board(mia);
    expect(both.rows.map((r) => r.name).sort()).toEqual(['Mia Chen', 'Ravi Kumar']);
    expect(both.rows.find((r) => r.me)!.name).toBe('Mia Chen');
    // Somebody from another organization does not see them among colleagues.
    expect((await board(staff)).rows).toEqual([]);
    await call(mia, 'PATCH', '/v1/learning/me/prefs', { board: false });
    expect((await board(ravi)).rows.map((r) => r.name)).toEqual(['Ravi Kumar']);
  });
});

describe('saved and recent things are private', () => {
  it('saves once, lists newest first, removes, and empties the history on request', async () => {
    const jp = { kind: 'country', id: 'JP', name: 'Japan', cc: 'JP' };
    const q = { kind: 'thing', id: 'Q12501', name: 'Great Wall of China', shelf: 'heritage' };
    for (const x of [jp, jp, q]) expect((await call(mia, 'POST', '/v1/learning/me/saved', x)).status).toBe(200); // prettier-ignore
    expect((await me(mia)).saved.map((x) => x.id)).toEqual(['Q12501', 'JP']);
    expect((await me(ravi)).saved).toEqual([]);
    await call(mia, 'DELETE', `/v1/learning/me/saved/${encodeURIComponent('country:JP')}`);
    expect((await me(mia)).saved.map((x) => x.id)).toEqual(['Q12501']);
    for (const x of [jp, q, jp]) await call(mia, 'POST', '/v1/learning/me/recent', x);
    const m = await me(mia);
    expect(m.recent.map((x) => x.id)).toEqual(['JP', 'Q12501']);
    expect(m.countries).toBe(1);
    await call(mia, 'PATCH', '/v1/learning/me/prefs', { history: false });
    await call(mia, 'POST', '/v1/learning/me/recent', jp);
    expect((await me(mia)).recent).toEqual([]);
  });

  it('space: worlds count once for their badge, facts can be kept, quizzes give the usual points', async () => {
    const world = (id: string, name: string) => ({ kind: 'space', id, name, shelf: 'solar' });
    for (const p of [...SOLAR_PLANETS, SOLAR_PLANETS[0]!]) expect((await call(ravi, 'POST', '/v1/learning/me/recent', world(p.id, p.name))).status).toBe(200); // prettier-ignore
    await call(ravi, 'POST', '/v1/learning/me/recent', world('titan', 'Titan'));
    const m = await me(ravi);
    expect(m.recent[0]).toMatchObject({ kind: 'space', id: 'titan' });
    expect(m.badges.map((b) => b.id)).toContain('grand-tour');
    const fact = world('fact:sun-share', 'How much of the solar system is the Sun?');
    expect((await call(ravi, 'POST', '/v1/learning/me/saved', fact)).status).toBe(200);
    expect((await me(ravi)).saved.map((x) => x.id)).toContain('fact:sun-share');
    const before = m.points;
    for (const quiz of Object.keys(SOLAR_QUIZZES)) await play(ravi, { quiz }, 9);
    const after = await me(ravi);
    expect(after.points).toBe(before + 9 * Object.keys(SOLAR_QUIZZES).length);
    expect(after.badges.map((b) => b.id)).toContain('astronomer');
  });

  it('popularity counts a person once a day and needs enough people', async () => {
    for (let i = 0; i < 6; i++) await call(mia, 'POST', '/v1/learning/seen', { topic: 'country:JP' }); // prettier-ignore
    expect((await call(mia, 'POST', '/v1/learning/seen', { topic: 'my name' })).status).toBe(400);
    expect((await call<LearnTrend[]>(mia, 'GET', '/v1/learning/trending')).body).toEqual([]);
  });
});

describe('the console', () => {
  const article = {
    category: 'culture',
    title: 'How paper folding spread',
    summary: 'A short history of folding paper in many countries.',
    body: 'Paper folding is known in several traditions.\n\nThis text is long enough.',
    countries: ['JP'],
    source: { name: 'A museum', url: 'https://example.org/paper', licence: 'CC BY 4.0', checked: '2026-12-27' },
  }; // prettier-ignore

  it('only the console changes the look, and everybody gets it', async () => {
    const policy = { ...DEFAULT_LEARN_POLICY, motion: 'calm' as const, own: [{ id: 'team-picks', label: 'Team picks', text: '', palette: 'teal' as const, on: true }] }; // prettier-ignore
    expect((await call(mia, 'PUT', '/v1/platform/learning/policy', policy)).status).toBe(403);
    expect((await call(staff, 'PUT', '/v1/platform/learning/policy', policy)).status).toBe(200);
    const got = (await call<LearnPolicyView>(mia, 'GET', '/v1/learning/policy')).body.policy;
    expect(got.motion).toBe('calm');
    expect(got.own[0]!.label).toBe('Team picks');
    const twice = { ...policy, own: [{ ...policy.own[0]!, id: 'space' }] };
    expect((await call(staff, 'PUT', '/v1/platform/learning/policy', twice)).status).toBe(400);
  });

  it('keeps moon counts and missions up to date, only for worlds that exist', async () => {
    const v = (await call<LearnPolicyView>(staff, 'GET', '/v1/learning/policy')).body.policy;
    const url = 'https://science.nasa.gov/saturn/moons/';
    const put = (solar: object) => call<LearnPolicyView>(staff, 'PUT', '/v1/platform/learning/policy', { ...v, solar }); // prettier-ignore
    expect((await put({ moons: { saturn: { n: 301, asOf: '2027-03', url } }, missions: {} })).status).toBe(200); // prettier-ignore
    const seen = (await call<LearnPolicyView>(mia, 'GET', '/v1/learning/policy')).body.policy;
    expect(solarMoons(seen, 'saturn')).toMatchObject({ n: 301, asOf: '2027-03' });
    expect((await put({ moons: { krypton: { n: 1, asOf: '2027-03', url } }, missions: {} })).status).toBe(400); // prettier-ignore
  });

  it('an article needs a source and an approval before people read it', async () => {
    const bad = { ...article, source: { ...article.source, url: 'javascript:alert(1)' } };
    expect((await call(staff, 'POST', '/v1/platform/learning/articles', bad)).status).toBe(400);
    expect((await call(mia, 'POST', '/v1/platform/learning/articles', article)).status).toBe(403);
    let a = (await call<LearnArticleRow>(staff, 'POST', '/v1/platform/learning/articles', article)).body; // prettier-ignore
    const move = (state: string, version = a.version) =>
      call<LearnArticleRow>(staff, 'POST', `/v1/platform/learning/articles/${a.id}/state`, { state, version }); // prettier-ignore
    expect((await move('published')).status).toBe(400);
    const shown = async () => (await call<LearnArticle[]>(mia, 'GET', '/v1/learning/articles')).body; // prettier-ignore
    for (const s of ['review', 'approved', 'published']) {
      expect(await shown()).toEqual([]);
      const r = await move(s);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      a = r.body;
    }
    expect((await shown())[0]).toMatchObject({ id: a.id, title: article.title });
    expect((await shown())[0]).not.toHaveProperty('history');
    expect((await move('archived', 1)).status).toBe(409);
    const edited = await call<LearnArticleRow>(staff, 'PUT', `/v1/platform/learning/articles/${a.id}?version=${a.version}`, { ...article, title: 'Paper folding' }); // prettier-ignore
    expect(edited.body.state).toBe('draft');
    expect(await shown()).toEqual([]);
  });

  it('gets corrections without the sender, and totals without names', async () => {
    const r = { about: 'Japan', item: 'country:JP', text: 'The area looks wrong to me.' };
    expect((await call(mia, 'POST', '/v1/learning/reports', r)).status).toBe(200);
    const list = await call<LearnReport[]>(staff, 'GET', '/v1/platform/learning/reports');
    expect(list.body[0]).toMatchObject({ ...r, open: true });
    expect(JSON.stringify(list.body)).not.toContain(mia.user.userId);
    await call(staff, 'PATCH', `/v1/platform/learning/reports/${list.body[0]!.id}`, { open: false, note: 'Checked' }); // prettier-ignore
    expect((await call(mia, 'GET', '/v1/platform/learning/usage')).status).toBe(403);
    const u = (await call<LearnUsage>(staff, 'GET', '/v1/platform/learning/usage')).body;
    expect(u.countries).toEqual([{ topic: 'country:JP', n: 1 }]);
    expect(u.learners.week).toBe(2);
    expect(u.openReports).toBe(0);
    expect(u.articles).toEqual({ draft: 1 });
  });
});
