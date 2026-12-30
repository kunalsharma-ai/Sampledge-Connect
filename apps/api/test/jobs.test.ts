import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SAM_TERMS_VERSION,
  uuidv7,
  JOB_MAX_DAYS,
  type Job,
  type JobAdminPage,
  type JobApplication,
  type JobComments,
  type JobPage,
  type JobSettings,
  type JobSetup,
  type MyJobs,
  type Notification,
  type PanelLaunchTicket,
  type PeopleOption,
  type ProvisionResult,
  type Session,
} from '@sampledge/contracts';
import { NetworkTenant } from '../src/network/network-tenant.js';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

/** Jobs: posting, finding, applying, comments, files and MADP's switches (docs/jobs.md). */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const AGREED = { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' };
let h: Harness;
let key = '';
const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const as = <T = { error?: { message: string; details?: { reason?: string } } }>(
  s: Session,
  method: string,
  path: string,
  body?: unknown,
) => api<T>(h, method, path, { token: s.accessToken, body });

async function member(id: string, over: object = {}) {
  const r = await admin<ProvisionResult>('POST', 'people', {
    people: [
      {
        personId: `demo-${id}`,
        displayName: `Demo ${id}`,
        audience: 'adult',
        accounts: [{ panel: 't2o', externalUserId: `demo-t2o-${id}` }],
        noticeAt: new Date(Date.now() - 20 * 86_400_000).toISOString(),
        place: { country: 'IN', city: 'Pune' },
        ...over,
      },
    ],
  });
  expect(r.body.outcomes[0]!.result, JSON.stringify(r.body)).toBe('created');
}
async function enter(id: string): Promise<Session> {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: { externalUserId: `demo-t2o-${id}`, terms: AGREED },
  });
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device('Browser') },
  });
  return s.body;
}

const attributes = (s: Session, primary: string) =>
  as(s, 'PUT', '/v1/me/profile/attributes', { primary, secondary: [] }).then((r) =>
    expect(r.status, JSON.stringify(r.body)).toBe(200),
  );
const badge = (s: Session, over: object) =>
  as(s, 'PUT', '/v1/me/profile/badge', {
    kind: 'open-to-work',
    style: 'pill',
    color: 'violet',
    audience: 'everyone',
    on: true,
    days: 30,
    ...over,
  }).then((r) => expect(r.status, JSON.stringify(r.body)).toBe(200));
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const job = (over: object = {}) => ({
  title: 'Sales Executive',
  company: 'Demo Traders',
  description: 'Meet shops in the city, show them what we make and keep in touch with them.',
  type: 'full_time',
  mode: 'onsite',
  country: 'IN',
  state: 'Maharashtra',
  city: 'Pune',
  experience: '1_2',
  openings: 2,
  skills: ['Negotiation'],
  deadline: day(30),
  salary: null,
  ...over,
});
const post = async (s: Session, over: object = {}) => {
  const r = await as<Job>(s, 'POST', '/v1/jobs', job(over));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
const titles = async (s: Session, query = '') => {
  const r = await as<JobPage>(s, 'GET', `/v1/jobs?${query}`);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.items.map((j) => j.title).sort();
};
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF');
const send = async <T = { error?: { message: string } }>(
  s: Session,
  path: string,
  bytes: Buffer,
) => {
  const r = await fetch(`${h.url}${path}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: new Uint8Array(bytes),
  });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as T };
};
const open = (s: Session, path: string) =>
  fetch(`${h.url}${path}`, { headers: { authorization: `Bearer ${s.accessToken}` } });
const settings = (patch: Partial<JobSettings>) =>
  admin<JobSettings>('PATCH', 'jobs/settings', patch).then((r) =>
    expect(r.status, JSON.stringify(r.body)).toBe(200),
  );
const news = async (s: Session) =>
  (await as<{ items: Notification[] }>(s, 'GET', '/v1/notifications')).body.items.filter((n) =>
    n.kind.startsWith('job_'),
  );
const soon = async (what: () => Promise<boolean>) => {
  for (let i = 0; i < 40; i++) {
    if (await what()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

// boss posts; asha, bela, chen are members; app is somebody of SampConnect's own app.
let boss: Session, asha: Session, bela: Session, chen: Session, app: Session;
beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  await admin('PATCH', 'settings', { enabled: true });
  await admin('PUT', 'panels/t2o', {
    name: 'T2O',
    origins: ['https://t2o.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  for (const id of ['boss', 'asha', 'bela']) await member(id);
  await member('chen', { place: { country: 'US', city: 'Boston' } });
  boss = await enter('boss');
  asha = await enter('asha');
  bela = await enter('bela');
  await settings({ postsPerDay: 50 });
  chen = await enter('chen');
  const t = (await registerTenant(h, 'Demo Studio')).session;
  app = (await as<Session>(t, 'POST', '/v1/network/link', { device: device() })).body;
}, 90_000);
afterAll(() => h?.close());

describe('posting a job', () => {
  it('asks for every field it needs, by name', async () => {
    for (const [k, v] of Object.entries({
      title: '',
      description: 'short',
      country: 'XX',
      state: '',
      city: '',
      type: 'any',
      mode: '',
      experience: '',
      openings: 0,
      deadline: '',
    })) {
      const r = await as(boss, 'POST', '/v1/jobs', job({ [k]: v }));
      expect(r.status, k).toBe(400);
      expect(JSON.stringify(r.body), k).toContain(k);
    }
    for (const deadline of [day(-2), day(JOB_MAX_DAYS + 5), '2026-02-31x'])
      expect((await as(boss, 'POST', '/v1/jobs', job({ deadline }))).status).toBe(400);
    const pay = { currency: 'INR', min: 50_000, max: 20_000, period: 'month' };
    expect((await as(boss, 'POST', '/v1/jobs', job({ salary: pay }))).status).toBe(400);
  });
  it('is open to everybody, in the panels and in the app, and only its maker changes it', async () => {
    const once = uuidv7();
    const mine = await post(boss, { clientActionId: once });
    expect(mine).toMatchObject({ mine: true, status: 'open', applications: 0, salary: null });
    const again = await post(boss, { clientActionId: once });
    expect(again.jobId).toBe(mine.jobId);
    const theirs = await post(app, {
      title: 'Remote Designer',
      company: '',
      mode: 'remote',
      state: '',
      city: '',
      type: 'freelance',
      skills: ['Figma'],
      salary: { currency: 'USD', min: 20, max: 30, period: 'hour' },
    });
    for (const s of [asha, app])
      expect(await titles(s)).toEqual(['Remote Designer', 'Sales Executive']);
    const seen = await as<Job>(asha, 'GET', `/v1/jobs/${theirs.jobId}`);
    expect(seen.body).toMatchObject({ mine: false, canApply: true, applications: null });
    for (const [m, p, b] of [
      ['PUT', '', job()],
      ['DELETE', '', undefined],
      ['POST', '/close', {}],
      ['GET', '/applications', undefined],
    ] as const)
      expect((await as(asha, m, `/v1/jobs/${theirs.jobId}${p}`, b)).status, m + p).toBe(404);
    const edited = await as<Job>(boss, 'PUT', `/v1/jobs/${mine.jobId}`, job({ openings: 5 }));
    expect(edited.body.openings).toBe(5);
  });
  it('tells nobody a private detail of who posted it', async () => {
    const r = await as<JobPage>(asha, 'GET', '/v1/jobs');
    expect(JSON.stringify(r.body)).not.toMatch(/@example|email|phone|birth|demo-t2o|tenantId/i);
  });
});

describe('finding a job', () => {
  it('by words, place and filters together', async () => {
    expect(await titles(asha, 'q=sales jobs in india')).toEqual(['Sales Executive']);
    expect(await titles(asha, 'q=sales executives')).toEqual(['Sales Executive']);
    expect(await titles(asha, 'q=remote designer')).toEqual(['Remote Designer']);
    expect(await titles(asha, 'q=plumber')).toEqual([]);
    expect(await titles(asha, 'modes=remote')).toEqual(['Remote Designer']);
    expect(await titles(asha, 'types=full_time,internship')).toEqual(['Sales Executive']);
    expect(await titles(asha, 'countries=IN&states=maharashtra&cities=pune')).toEqual([
      'Sales Executive',
    ]);
    expect(await titles(asha, 'experience=1_2&paid=true')).toEqual(['Remote Designer']);
    expect(await titles(asha, 'days=1&sort=deadline')).toHaveLength(2);
    expect(await titles(asha, `by=${boss.user.userId}`)).toEqual(['Sales Executive']);
    expect((await as(asha, 'GET', '/v1/jobs?types=boss')).status).toBe(400);
    const cities = await as<PeopleOption[]>(
      asha,
      'GET',
      '/v1/jobs/options?field=cities&countries=IN',
    );
    expect(cities.body).toEqual([{ value: 'pune', label: 'Pune', count: 1 }]);
  });
  it('goes page by page', async () => {
    const a = await as<JobPage>(asha, 'GET', '/v1/jobs?limit=1&sort=newest');
    expect(a.body).toMatchObject({ total: 2, next: '1' });
    const b = await as<JobPage>(asha, 'GET', `/v1/jobs?limit=1&sort=newest&cursor=${a.body.next}`);
    expect(b.body.items[0]!.jobId).not.toBe(a.body.items[0]!.jobId);
    expect(b.body.next).toBeNull();
  });
});

describe('applying', () => {
  let j: Job, a: JobApplication, cvId: string;
  beforeAll(async () => {
    j = await post(boss, { title: 'Nurse' });
  });
  it('takes a PDF or Word CV of 3 MB at most', async () => {
    const up = (b: Buffer, name = 'cv.pdf') =>
      send<{ fileId: string }>(asha, `/v1/jobs/cv?name=${name}`, b);
    expect((await up(Buffer.from('MZ program'), 'cv.exe')).status).toBeGreaterThanOrEqual(400);
    expect((await up(Buffer.from('MZ program'), 'cv.pdf')).status).toBeGreaterThanOrEqual(400);
    expect(
      (await up(Buffer.concat([PDF, Buffer.from('/JavaScript (x)')]))).status,
    ).toBeGreaterThanOrEqual(400);
    expect(
      (await up(Buffer.concat([PDF, Buffer.alloc(3 * 1024 * 1024)]))).status,
    ).toBeGreaterThanOrEqual(400);
    const ok = await up(PDF);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    cvId = ok.body.fileId;
  });
  it('sends it once, and only the two of them ever see it', async () => {
    const path = `/v1/jobs/${j.jobId}/apply`;
    expect((await as(asha, 'POST', path, {})).status).toBe(400);
    expect((await as(boss, 'POST', path, { note: 'me' })).status).toBe(403);
    expect((await as(bela, 'POST', path, { note: 'x', cvId })).status).toBe(400);
    const r = await as<JobApplication>(asha, 'POST', path, { note: 'I worked in a ward', cvId });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    a = r.body;
    expect(
      (await as<JobApplication>(asha, 'POST', path, { note: 'again' })).body.applicationId,
    ).toBe(a.applicationId);
    const list = await as<JobApplication[]>(boss, 'GET', `/v1/jobs/${j.jobId}/applications`);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({
      note: 'I worked in a ward',
      status: 'sent',
      poster: true,
    });
    const cv = `/v1/jobs/applications/${a.applicationId}/cv`;
    for (const s of [bela, chen, app]) {
      expect((await open(s, cv)).status).toBe(404);
      expect((await as(s, 'GET', `/v1/jobs/applications/${a.applicationId}`)).status).toBe(404);
      expect((await as(s, 'GET', `/v1/jobs/${j.jobId}/applications`)).status).toBe(404);
      expect((await open(s, `/v1/jobs/${j.jobId}/documents/${cvId}`)).status).toBe(404);
    }
    const file = await open(boss, cv);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toContain('application/pdf');
    expect(file.headers.get('cache-control')).toContain('no-store');
    expect(file.headers.get('x-content-type-options')).toBe('nosniff');
    expect(Buffer.from(await file.arrayBuffer()).equals(PDF)).toBe(true);
  });
  it('shows a simple status, and words about it open no chat', async () => {
    const path = `/v1/jobs/applications/${a.applicationId}`;
    expect((await as(asha, 'POST', `${path}/messages`, { text: 'Hello?' })).status).toBe(403);
    await as(boss, 'GET', path);
    expect((await as<JobApplication>(asha, 'GET', path)).body.status).toBe('seen');
    expect((await as(asha, 'PATCH', path, { status: 'selected' })).status).toBe(404);
    expect((await as(boss, 'PATCH', path, { status: 'shortlisted' })).status).toBe(200);
    expect(
      (await as(boss, 'POST', `${path}/messages`, { text: 'Can you start in May?' })).status,
    ).toBe(200);
    const back = await as<JobApplication>(asha, 'POST', `${path}/messages`, { text: 'Yes' });
    expect(back.body.messages.map((m) => m.from)).toEqual(['poster', 'applicant']);
    expect(back.body.status).toBe('shortlisted');
    const dm = await as(boss, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [asha.user.userId],
    });
    expect(dm.status).toBe(403);
    expect(
      await soon(async () => (await news(boss)).some((n) => n.kind === 'job_application')),
    ).toBe(true);
    expect(await soon(async () => (await news(asha)).some((n) => n.kind === 'job_answer'))).toBe(
      true,
    );
    expect(JSON.stringify(await news(asha))).not.toContain('start in May');
  });
  it('is listed under My jobs, and gone when it is taken back', async () => {
    const mine = (await as<MyJobs>(asha, 'GET', '/v1/jobs/mine')).body;
    expect(mine.posted).toEqual([]);
    expect(mine.applied.map((x) => x.job.title)).toEqual(['Nurse']);
    const his = (await as<MyJobs>(boss, 'GET', '/v1/jobs/mine')).body;
    expect(his.posted.find((x) => x.jobId === j.jobId)).toMatchObject({
      applications: 1,
      waiting: 0,
    });
    expect((await as(asha, 'DELETE', `/v1/jobs/${j.jobId}/apply`)).status).toBe(204);
    expect((await open(boss, `/v1/jobs/applications/${a.applicationId}/cv`)).status).toBe(404);
    expect(
      (await as<JobApplication[]>(boss, 'GET', `/v1/jobs/${j.jobId}/applications`)).body,
    ).toEqual([]);
    expect((await as<Job>(asha, 'GET', `/v1/jobs/${j.jobId}`)).body.canApply).toBe(true);
  });
  it('ends with the job', async () => {
    expect((await as(boss, 'POST', `/v1/jobs/${j.jobId}/close`)).status).toBe(200);
    expect(await titles(bela, 'q=nurse')).toEqual([]);
    expect((await as(bela, 'GET', `/v1/jobs/${j.jobId}`)).status).toBe(404);
    expect((await as(bela, 'POST', `/v1/jobs/${j.jobId}/apply`, { note: 'x' })).status).toBe(404);
    expect((await as(asha, 'POST', `/v1/jobs/${j.jobId}/apply`, { note: 'x' })).status).toBe(403);
    expect((await as(boss, 'POST', `/v1/jobs/${j.jobId}/reopen`)).status).toBe(200);
    expect(await titles(bela, 'q=nurse')).toEqual(['Nurse']);
    expect((await as(boss, 'DELETE', `/v1/jobs/${j.jobId}`)).status).toBe(204);
    expect((await as<MyJobs>(asha, 'GET', '/v1/jobs/mine')).body.applied).toEqual([]);
  });
});

describe('documents of a job', () => {
  it('come from its maker only and are looked at by everybody', async () => {
    const j = await post(boss, { title: 'Driver' });
    const path = `/v1/jobs/${j.jobId}/documents`;
    expect((await send(asha, `${path}?name=a.pdf`, PDF)).status).toBe(404);
    expect(
      (await send(boss, `${path}?name=a.html`, Buffer.from('<script>1</script>'))).status,
    ).toBeGreaterThanOrEqual(400);
    const ok = await send<Job>(boss, `${path}?name=Details.pdf`, PDF);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const id = ok.body.documents[0]!.fileId;
    expect((await open(asha, `${path}/${id}`)).status).toBe(200);
    expect((await fetch(`${h.url}${path}/${id}`)).status).toBe(401);
    expect((await as(asha, 'DELETE', `${path}/${id}`)).status).toBe(404);
    for (let i = 0; i < 2; i++) await send(boss, `${path}?name=b.pdf`, PDF);
    expect((await send(boss, `${path}?name=c.pdf`, PDF)).status).toBe(400);
    expect((await as<Job>(boss, 'DELETE', `${path}/${id}`)).body.documents).toHaveLength(2);
    expect((await open(asha, `${path}/${id}`)).status).toBe(404);
    await as(boss, 'DELETE', `/v1/jobs/${j.jobId}`);
  });
});

describe('comments', () => {
  let j: Job;
  beforeAll(async () => {
    j = await post(boss, { title: 'Cook' });
  });
  const path = () => `/v1/jobs/${j.jobId}/comments`;
  const list = async (s: Session) => (await as<JobComments>(s, 'GET', path())).body.items;
  it('are text without a phone number, an address or a link', async () => {
    for (const text of [
      'Call me on +91 98765 43210',
      'Write to demo@example.invalid',
      'See my-cooking.xyz/menu',
    ]) {
      const no = await as(asha, 'POST', path(), { text, interested: true });
      expect(no.status, text).toBe(422);
      expect(no.body).toMatchObject({ error: { code: 'SECURITY_BLOCKED' } });
    }
    const r = await as(asha, 'POST', path(), { text: "I'm interested", interested: true });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await list(boss))[0]).toMatchObject({ contact: false, interested: true });
  });
  it('from before keep contact details for who posted the job', async () => {
    const [c] = await list(boss);
    const net = await h.app.get(NetworkTenant).scoped();
    await net.job_comments.updateOne(
      { _id: c!.commentId },
      { $set: { text: "I'm interested, call me on +91 98765 43210 or demo@example.invalid" } },
    );
    expect((await list(boss))[0]!.text).toContain('98765');
    for (const s of [bela, app]) {
      const [seen] = await list(s);
      expect(seen).toMatchObject({ contact: false, masked: true, canDelete: false });
      expect(seen!.text).not.toMatch(/98765|example/);
    }
  });
  it('are answered by who posted the job, to one person', async () => {
    const [c] = await list(boss);
    const answer = (s: Session) =>
      as(s, 'POST', path(), { text: 'Please apply here', replyTo: c!.commentId });
    expect((await answer(bela)).status).toBe(403);
    expect((await answer(boss)).status).toBe(200);
    expect((await list(asha))[0]!.replies[0]).toMatchObject({ poster: true, masked: false });
    expect(await soon(async () => (await news(asha)).some((n) => n.kind === 'job_comment'))).toBe(
      true,
    );
  });
  it('are not repeated, and limited', async () => {
    expect((await as(bela, 'POST', path(), { text: 'Is lunch free?' })).status).toBe(200);
    expect((await as(bela, 'POST', path(), { text: 'is lunch free? ' })).status).toBe(400);
    await settings({ commentsPerHour: 1 });
    expect((await as(bela, 'POST', path(), { text: 'And dinner?' })).status).toBe(429);
    await settings({ commentsPerHour: 20 });
  });
  it('are taken away by their writer or who posted the job', async () => {
    const mine = (await list(bela)).find((c) => c.canDelete)!;
    expect((await as(asha, 'DELETE', `/v1/jobs/comments/${mine.commentId}`)).status).toBe(404);
    expect((await as(boss, 'DELETE', `/v1/jobs/comments/${mine.commentId}`)).status).toBe(204);
    expect(await list(boss)).toHaveLength(1);
    expect((await as<Job>(boss, 'GET', `/v1/jobs/${j.jobId}`)).body.comments).toBe(2);
  });
  it('can be reported, and a job too', async () => {
    const [c] = await list(bela);
    const report = (targetType: string, targetId: string) =>
      as(bela, 'POST', '/v1/network/reports', {
        targetType,
        targetId,
        reason: 'spam',
        clientActionId: uuidv7(),
      });
    const r = await report('job_comment', c!.commentId);
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    expect((await report('job', j.jobId)).status).toBeLessThan(300);
    const told = await admin<JobAdminPage>('GET', 'jobs?status=reported');
    expect(told.body.items).toMatchObject([{ title: 'Cook', reports: 1 }]);
  });
  it('and the job are gone for somebody who is blocked', async () => {
    const on = await as(boss, 'PUT', `/v1/network/blocks/${chen.user.userId}`, {
      clientActionId: uuidv7(),
    });
    expect(on.status).toBeLessThan(300);
    expect(await titles(chen, 'q=cook')).toEqual([]);
    expect((await as(chen, 'GET', `/v1/jobs/${j.jobId}`)).status).toBe(404);
    expect((await as(chen, 'GET', path())).status).toBe(404);
    await as(boss, 'DELETE', `/v1/network/blocks/${chen.user.userId}`);
  });
});

describe('a new job', () => {
  it('is told to people who look for work that fits, a few a day', async () => {
    await attributes(asha, 'sales-executive');
    await attributes(chen, 'sales-executive');
    await attributes(bela, 'gamer');
    for (const s of [asha, bela, chen]) await badge(s, {});
    const fit = await post(boss, { title: 'Sales Manager' });
    const has = async (s: Session, id: string) =>
      (await news(s)).some((n) => n.kind === 'job_match' && JSON.stringify(n).includes(id));
    expect(await soon(() => has(asha, fit.jobId))).toBe(true);
    // Another trade, another country, and who posted it.
    for (const s of [bela, chen, boss, app]) expect(await has(s, fit.jobId)).toBe(false);
    await badge(asha, { on: false });
    const quiet = await post(boss, { title: 'Sales Trainer' });
    await new Promise((r) => setTimeout(r, 600));
    expect(await has(asha, quiet.jobId)).toBe(false);
    await badge(asha, {});
    await settings({ alertsPerDay: 1 });
    const third = await post(app, { title: 'Sales Lead' });
    await new Promise((r) => setTimeout(r, 600));
    expect(await has(asha, third.jobId)).toBe(false);
  });
});

describe('MADP', () => {
  it('limits jobs a day and switches every part off', async () => {
    await settings({ postsPerDay: 1 });
    expect((await as(boss, 'POST', '/v1/jobs', job())).status).toBe(429);
    await settings({
      postsPerDay: 50,
      posting: false,
      cv: false,
      applications: false,
      documents: false,
      comments: false,
    });
    const s = (await as<JobSetup>(asha, 'GET', '/v1/jobs/setup')).body;
    expect(s).toMatchObject({ enabled: true, posting: false, cv: false, comments: false });
    expect((await as(asha, 'POST', '/v1/jobs', job())).status).toBe(403);
    expect((await send(asha, '/v1/jobs/cv?name=cv.pdf', PDF)).status).toBe(403);
    const [j] = (await as<JobPage>(asha, 'GET', '/v1/jobs?q=cook')).body.items;
    expect((await as(asha, 'POST', `/v1/jobs/${j!.jobId}/apply`, { note: 'x' })).status).toBe(403);
    expect((await as(asha, 'POST', `/v1/jobs/${j!.jobId}/comments`, { text: 'x' })).status).toBe(
      403,
    );
    expect(
      (await as<JobComments>(asha, 'GET', `/v1/jobs/${j!.jobId}/comments`)).body.items,
    ).toEqual([]);
    await settings({ enabled: false });
    expect((await as(asha, 'GET', '/v1/jobs')).status).toBe(403);
    expect((await as(app, 'GET', '/v1/jobs')).status).toBe(403);
    await settings({
      enabled: true,
      posting: true,
      cv: true,
      applications: true,
      documents: true,
      comments: true,
    });
    expect((await admin('PATCH', 'jobs/settings', { maxFileMb: 9 })).status).toBe(400);
  });
  it('takes a job down with a reason and brings it back', async () => {
    const [row] = (await admin<JobAdminPage>('GET', 'jobs?q=cook')).body.items;
    expect(row).toMatchObject({ title: 'Cook', by: { name: 'Demo boss' }, reports: 1 });
    expect((await admin('POST', `jobs/${row!.jobId}/remove`, {})).status).toBe(400);
    expect(
      (await admin('POST', `jobs/${row!.jobId}/remove`, { reason: 'Not a real job' })).status,
    ).toBe(204);
    expect(await titles(asha, 'q=cook')).toEqual([]);
    expect((await as(asha, 'GET', `/v1/jobs/${row!.jobId}`)).status).toBe(404);
    expect((await as(boss, 'POST', `/v1/jobs/${row!.jobId}/reopen`)).status).toBe(403);
    const gone = (await admin<JobAdminPage>('GET', 'jobs?status=removed')).body;
    expect(gone.items).toMatchObject([
      { removedReason: 'Not a real job', status: 'removed', reports: 0 },
    ]);
    expect((await admin('POST', `jobs/${row!.jobId}/restore`)).status).toBe(204);
    expect(await titles(asha, 'q=cook')).toEqual(['Cook']);
    expect((await as(asha, 'GET', '/v1/panel-network/admin/jobs')).status).toBeGreaterThanOrEqual(
      401,
    );
  });
  it('closes the section for the panels, not for the app, and to teens always', async () => {
    await admin('PATCH', 'settings', { sectionsOff: ['jobs'] });
    expect((await as(asha, 'GET', '/v1/jobs')).status).toBe(403);
    expect((await as(app, 'GET', '/v1/jobs')).status).toBe(200);
    await admin('PATCH', 'settings', { sectionsOff: [] });
    expect((await as(asha, 'GET', '/v1/jobs')).status).toBe(200);
    await member('teen', {
      audience: 'teen',
      teenAccess: true,
      guardianConsentAt: new Date().toISOString(),
    }).catch(() => undefined);
    const t = await enter('teen').catch(() => null);
    if (t?.accessToken)
      for (const p of ['/v1/jobs', '/v1/jobs/mine', '/v1/jobs/options?field=countries'])
        expect((await as(t, 'GET', p)).status, p).toBe(403);
  });
});
