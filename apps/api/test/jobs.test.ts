import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SAM_TERMS_VERSION,
  jobTextOf,
  uuidv7,
  JOB_MAX_DAYS,
  type ApplicantPage,
  type CompanyLook,
  type Job,
  type JobAdminPage,
  type JobApplication,
  type JobComments,
  type JobCompany,
  type JobDraft,
  type JobHome,
  type JobLogo,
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
import { MongoClient, ObjectId } from 'mongodb';
import { recruitmentMigration } from '../src/database/migrations/207-recruitment.js';
import { logoLinks, lookAtCompany } from '../src/jobs/company-look.js';
import { JobCompaniesService } from '../src/jobs/job-companies.service.js';
import { JobApplicationsService } from '../src/jobs/job-applications.service.js';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

/** Jobs: companies, posting, finding, applying, interviews, comments and MADP's switches (docs/jobs.md). */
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
  category: 'sales',
  sections: {
    overview: jobTextOf('Meet shops in the city, show them what we make and keep in touch.'),
  },
  type: 'full_time',
  mode: 'onsite',
  country: 'IN',
  state: 'Maharashtra',
  city: 'Pune',
  expMin: 1,
  expMax: 2,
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
const png = (w = 64, hh = 64, more = 0) => {
  const b = Buffer.alloc(33 + more);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]).copy(b);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(hh, 20);
  return b;
};
const basics = {
  name: 'Demo Asha',
  email: 'asha@example.invalid',
  mobile: '+91 98000 00000',
  place: 'Pune, India',
};
const answers = (over: object = {}) => ({ basics, sure: true, ...over });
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
      sections: { overview: jobTextOf('short') },
      country: 'XX',
      state: '',
      city: '',
      type: 'any',
      mode: '',
      category: 'any',
      openings: 0,
      deadline: '',
    })) {
      const r = await as(boss, 'POST', '/v1/jobs', job({ [k]: v }));
      expect(r.status, k).toBe(400);
      expect(JSON.stringify(r.body), k).toContain(k === 'sections' ? 'overview' : k);
    }
    for (const deadline of [day(-2), day(JOB_MAX_DAYS + 5), '2026-02-31x'])
      expect((await as(boss, 'POST', '/v1/jobs', job({ deadline }))).status).toBe(400);
    const pay = { currency: 'INR', min: 50_000, max: 20_000, period: 'month' };
    expect((await as(boss, 'POST', '/v1/jobs', job({ salary: pay }))).status).toBe(400);
  });
  it('is open to everybody, in the panels and in the app, and only its maker changes it', async () => {
    const once = uuidv7();
    const mine = await post(boss, { clientActionId: once });
    expect(mine).toMatchObject({ mine: true, status: 'open', applicants: 0, salary: null });
    const again = await post(boss, { clientActionId: once });
    expect(again.jobId).toBe(mine.jobId);
    const theirs = await post(app, {
      title: 'Remote Designer',
      category: 'design',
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
    expect(seen.body).toMatchObject({ mine: false, canApply: true, views: null, values: null });
    for (const [m, p, b] of [
      ['PUT', '', job()],
      ['DELETE', '', undefined],
      ['POST', '/state', { to: 'closed' }],
      ['POST', '/comments/open', { on: false }],
    ] as const)
      expect((await as(asha, m, `/v1/jobs/${theirs.jobId}${p}`, b)).status, m + p).toBe(404);
    const edited = await as<Job>(boss, 'PUT', `/v1/jobs/${mine.jobId}`, job({ openings: 5 }));
    expect(edited.body.openings).toBe(5);
    expect(edited.body.values).toMatchObject({ title: 'Sales Executive', openings: 5 });
  });
  it('tells nobody a private detail of who posted it', async () => {
    const r = await as<JobPage>(asha, 'GET', '/v1/jobs');
    expect(JSON.stringify(r.body)).not.toMatch(
      /@example|email|phone|birth|demo-t2o|tenantId|creatorId/i,
    );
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
    expect(await titles(asha, 'experience=1_3')).toEqual(['Remote Designer', 'Sales Executive']);
    expect(await titles(asha, 'experience=5_8')).toEqual([]);
    expect(await titles(asha, 'categories=design&skills=figma&easy=true')).toEqual([
      'Remote Designer',
    ]);
    expect(await titles(asha, 'pay=hidden')).toEqual(['Sales Executive']);
    expect(await titles(asha, 'currency=USD&payMin=50000')).toEqual(['Remote Designer']);
    expect(await titles(asha, 'pay=5_10,10_20')).toEqual([]);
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

const company = (over: object = {}) => ({
  name: 'Demo Traders',
  website: 'demo-traders.com',
  industry: 'Retail and shops',
  size: '11_50',
  location: 'Pune, India',
  about: 'Demo Traders sells demo goods to demo shops in demo cities.',
  ...over,
});

describe('companies and logos', () => {
  const svc = () => h.app.get(JobCompaniesService);
  it('takes a real picture of 1 MB at most, and nothing else', async () => {
    const up = (b: Buffer, s = boss) =>
      send<JobLogo & { error?: { message: string } }>(s, '/v1/jobs/companies/logo', b);
    for (const bad of [
      Buffer.from('%PDF-1.4 a CV'),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      Buffer.from('GIF89a'),
      png(4, 4),
      png(3000, 20),
      png(64, 64, 1024 * 1024),
    ])
      expect((await up(bad)).status).toBeGreaterThanOrEqual(400);
    const ok = await up(png());
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    // Shown by its address alone, as a picture and nothing else.
    const pic = await fetch(`${h.url}${ok.body.url}`);
    expect(pic.status).toBe(200);
    expect(pic.headers.get('content-type')).toBe('image/png');
    expect(pic.headers.get('x-content-type-options')).toBe('nosniff');
    expect((await fetch(`${h.url}/v1/jobs/logos/${'a'.repeat(40)}`)).status).toBe(404);
    // Somebody else's logo can't be used.
    const theirs = company({ logoId: ok.body.logoId });
    expect((await as(asha, 'POST', '/v1/jobs/companies', theirs)).status).toBe(400);
  });
  it('finds the logo on the company’s own website and nowhere else', async () => {
    const asked: string[] = [];
    const page = `<title>Demo Traders | Home</title><meta name="description" content="We sell demo goods">
      <link rel="icon" href="https://elsewhere.example/logo.png"><img class="logo" src="/img/brand.png">
      <link rel="apple-touch-icon" href="/touch.png">`;
    svc().fetcher = async (url, o) => {
      asked.push(url);
      if (!url.startsWith('https:') || !o.allow!(new URL(url).hostname)) throw new Error('no');
      const html = !/png$/.test(url);
      return {
        url,
        status: url.endsWith('touch.png') ? 404 : 200,
        contentType: html ? 'text/html' : 'image/png',
        body: html ? Buffer.from(page) : png(200, 60),
      };
    };
    const r = await as<CompanyLook>(boss, 'POST', '/v1/jobs/companies/look', { website: 'demo-traders.com' }); // prettier-ignore
    expect(r.body).toMatchObject({ name: 'Demo Traders', about: 'We sell demo goods' });
    expect(r.body.logo!.url).toContain('/v1/jobs/logos/');
    expect(asked).toEqual([
      'https://demo-traders.com/',
      'https://demo-traders.com/touch.png',
      'https://demo-traders.com/img/brand.png',
    ]);
    svc().fetcher = undefined;
  });
  it('never opens a private address, and says so by finding nothing', async () => {
    for (const w of ['http://127.0.0.1:4000/', 'http://169.254.169.254/', 'https://x.internal/'])
      expect(await lookAtCompany(w)).toEqual({ name: null, about: null, logo: null });
    expect((await as(boss, 'POST', '/v1/jobs/companies/look', { website: 'javascript:1' })).status).toBe(400); // prettier-ignore
    expect(logoLinks('<img class=logo src="data:image/png;base64,x">', 'https://a.com')).toEqual([
      'https://a.com/apple-touch-icon.png',
    ]);
  });
  it('is written once, used for many jobs, and changed by its owner only', async () => {
    const logo = await send<JobLogo>(boss, '/v1/jobs/companies/logo', png());
    const c = await as<JobCompany>(boss, 'POST', '/v1/jobs/companies', company({ logoId: logo.body.logoId })); // prettier-ignore
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect(c.body).toMatchObject({ website: 'https://demo-traders.com/', verified: false });
    const id = c.body.companyId;
    expect((await as(asha, 'PUT', `/v1/jobs/companies/${id}`, company())).status).toBe(404);
    expect((await as(asha, 'POST', '/v1/jobs', job({ companyId: id }))).status).toBe(400);
    const j = await post(boss, { title: 'Shop Helper', companyId: id });
    const seen = (await as<Job>(asha, 'GET', `/v1/jobs/${j.jobId}`)).body;
    expect(seen).toMatchObject({
      company: 'Demo Traders',
      companyInfo: { email: '', openJobs: 1 },
    });
    expect(seen.brand!.logoUrl).toBe(logo.body.url);
    expect(await titles(asha, 'q=demo traders')).toEqual(['Shop Helper']);
    expect((await as(boss, 'DELETE', `/v1/jobs/companies/${id}`)).status).toBe(409);
    // A job that hides its company hides it in the search too.
    const quiet = job({ title: 'Shop Helper', companyId: id, showCompany: false });
    await as(boss, 'PUT', `/v1/jobs/${j.jobId}`, quiet);
    const now = (await as<Job>(asha, 'GET', `/v1/jobs/${j.jobId}`)).body;
    expect(JSON.stringify(now)).not.toContain('Demo Traders');
    expect(now.companyHidden).toBe(true);
    expect(await titles(asha, 'q=demo traders')).toEqual([]);
    expect(await titles(asha, `company=${id}`)).toEqual([]);
    const gone = await as(boss, 'DELETE', `/v1/jobs/${j.jobId}`);
    expect(gone.body).toEqual({ deleted: true });
    expect((await as(boss, 'DELETE', `/v1/jobs/companies/${id}`)).status).toBe(204);
    expect((await fetch(`${h.url}${logo.body.url}`)).status).toBe(404);
  });
  it('keeps a job that is being written, for its writer only', async () => {
    const values = { title: 'Half a', $odd: { 'a.b': 1 } };
    const d = await as<JobDraft>(boss, 'PUT', '/v1/jobs/drafts', { step: 1, values });
    expect(d.body).toMatchObject({ step: 1, values });
    const id = d.body.draftId;
    const more = { draftId: id, step: 2, values: { title: 'Half a job' } };
    expect((await as(asha, 'PUT', '/v1/jobs/drafts', more)).status).toBe(404);
    await as(boss, 'PUT', '/v1/jobs/drafts', more);
    const mine = (await as<JobDraft[]>(boss, 'GET', '/v1/jobs/drafts')).body;
    expect(mine).toMatchObject([{ draftId: id, step: 2, values: { title: 'Half a job' } }]);
    expect((await as<JobDraft[]>(asha, 'GET', '/v1/jobs/drafts')).body).toEqual([]);
    const j = await post(boss, { title: 'Whole Job', draftId: id });
    expect((await as<JobDraft[]>(boss, 'GET', '/v1/jobs/drafts')).body).toEqual([]);
    await as(boss, 'DELETE', `/v1/jobs/${j.jobId}`);
  });
});

describe('applying', () => {
  let j: Job, a: JobApplication;
  const inbox = async (s: Session, q = '') =>
    (await as<ApplicantPage>(s, 'GET', `/v1/jobs/applications?${q}`)).body;
  beforeAll(async () => {
    j = await post(boss, {
      title: 'Nurse',
      showSalary: false,
      salary: { currency: 'INR', min: 30_000, max: 40_000, period: 'month' },
      ask: { why: 'needed', notice: 'optional' },
      questions: [
        { id: 'shift', text: 'Which shift?', kind: 'one', options: ['Day', 'Night'], needed: true },
        { id: 'langs', text: 'Languages?', kind: 'many', options: ['Hindi', 'Marathi'] },
      ],
    });
  });
  const full = answers({
    answers: { why: 'I worked in a ward', expected: 'not asked' },
    questions: { shift: 'Night', langs: ['Hindi', 'Marathi'] },
  });
  it('hides a pay that the job does not tell, also from the filters', async () => {
    const seen = (await as<Job>(asha, 'GET', `/v1/jobs/${j.jobId}`)).body;
    expect(seen.salary).toBeNull();
    expect(JSON.stringify(seen)).not.toContain('30000');
    expect(await titles(asha, 'pay=2_5')).toEqual([]);
    expect((await as<Job>(boss, 'GET', `/v1/jobs/${j.jobId}`)).body.salary).not.toBeNull();
  });
  it('asks only what the job asks, and all of it', async () => {
    const path = `/v1/jobs/${j.jobId}/apply`;
    expect((await as(asha, 'POST', path, {})).status).toBe(400);
    const r = await as(asha, 'POST', path, answers());
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('q:shift');
    expect((await as(asha, 'POST', path, { ...full, sure: false })).status).toBe(400);
    expect((await as(asha, 'POST', path, { ...full, cvId: 'x' })).status).toBe(400);
    expect((await as(boss, 'POST', path, full)).status).toBe(403);
  });
  it('sends it once, and only the two of them ever see it', async () => {
    const path = `/v1/jobs/${j.jobId}/apply`;
    const r = await as<JobApplication>(asha, 'POST', path, full);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    a = r.body;
    expect(a).toMatchObject({ status: 'new', notes: null, tags: null });
    expect(a.ref).toMatch(/^SC-[2-9A-Z]{6}$/);
    const again = await as<JobApplication>(asha, 'POST', path, full);
    expect(again.body.applicationId).toBe(a.applicationId);
    const got = await inbox(boss, `jobId=${j.jobId}`);
    expect(got.items).toHaveLength(1);
    expect(got.items[0]).toMatchObject({
      basics,
      answers: { why: 'I worked in a ward' },
      questions: [
        { text: 'Which shift?', answer: 'Night' },
        { text: 'Languages?', answer: 'Hindi, Marathi' },
      ],
      status: 'new',
      poster: true,
    });
    expect(JSON.stringify(got)).not.toContain('not asked');
    for (const s of [bela, chen, app]) {
      expect((await as(s, 'GET', `/v1/jobs/applications/${a.applicationId}`)).status).toBe(404);
      expect((await as(s, 'GET', `/v1/jobs/applications?jobId=${j.jobId}`)).status).toBe(404);
      expect((await inbox(s)).items).toEqual([]);
    }
    // In the database nobody reads it.
    const net = await h.app.get(JobApplicationsService)['network'].net();
    const doc = await net.job_applications.findOne({ _id: a.applicationId });
    expect(JSON.stringify(doc)).not.toMatch(/ward|98000|asha@/);
    expect((await as<Job>(bela, 'GET', `/v1/jobs/${j.jobId}`)).body.applicants).toBe(1);
    expect(await soon(async () => (await news(asha)).some((n) => n.kind === 'job_sent'))).toBe(
      true,
    );
  });
  it('says "viewed" only after it was opened, and tells each step', async () => {
    const path = `/v1/jobs/applications/${a.applicationId}`;
    expect((await as(asha, 'POST', `${path}/messages`, { text: 'Hello?' })).status).toBe(403);
    expect((await as<JobApplication>(asha, 'GET', path)).body.status).toBe('new');
    await as(boss, 'GET', path);
    expect((await as<JobApplication>(asha, 'GET', path)).body.status).toBe('viewed');
    expect((await as(asha, 'PATCH', path, { status: 'selected' })).status).toBe(404);
    expect((await as(boss, 'PATCH', path, { status: 'withdrawn' })).status).toBe(400);
    expect((await as(boss, 'PATCH', path, { status: 'shortlisted' })).status).toBe(200);
    expect(
      (await as(boss, 'POST', `${path}/messages`, { text: 'Can you start in May?' })).status,
    ).toBe(200);
    const back = await as<JobApplication>(asha, 'POST', `${path}/messages`, { text: 'Yes' });
    expect(back.body.messages.map((m) => m.from)).toEqual(['poster', 'applicant']);
    expect(back.body.steps.map((x) => x.status)).toEqual(['new', 'viewed', 'shortlisted']);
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
  it('keeps notes and tags from who applied', async () => {
    const path = `/v1/jobs/applications/${a.applicationId}`;
    expect((await as(asha, 'POST', `${path}/notes`, { text: 'x' })).status).toBe(404);
    const n = await as<JobApplication>(boss, 'POST', `${path}/notes`, { text: 'Ask about nights' });
    expect(n.body.notes).toMatchObject([{ text: 'Ask about nights' }]);
    await as(boss, 'PUT', `${path}/tags`, { tags: ['top', 'top', 'ward'] });
    for (const p of [path, '/v1/jobs/mine'])
      expect(JSON.stringify((await as(asha, 'GET', p)).body)).not.toMatch(/nights|"top"/);
    expect(await inbox(boss)).toMatchObject({ tags: ['top', 'ward'], total: 1 });
    for (const [q, total] of [
      ['tag=top', 1],
      ['q=ward night', 1],
      ['q=plumber', 0],
      ['status=shortlisted', 1],
      ['status=new', 0],
    ] as const)
      expect((await inbox(boss, q)).total, q).toBe(total);
    const id = n.body.notes![0]!.noteId;
    expect((await as<JobApplication>(boss, 'DELETE', `${path}/notes/${id}`)).body.notes).toEqual(
      [],
    );
  });
  it('plans an interview: a time, an answer, another time', async () => {
    const path = `/v1/jobs/applications/${a.applicationId}/interviews`;
    const at = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
    const invite = (s: Session, over: object = {}) =>
      as<JobApplication>(s, 'POST', path, { at: at(3), place: 'Demo Clinic, room 4', ...over });
    expect((await invite(asha)).status).toBe(404);
    expect((await invite(boss, { at: at(-1) })).status).toBe(400);
    const first = await invite(boss);
    expect(first.body).toMatchObject({ status: 'interview', interviews: [{ state: 'asked' }] });
    const one = `${path}/${first.body.interviews[0]!.interviewId}`;
    expect((await as(boss, 'PATCH', one, { reply: 'accepted' })).status).toBe(404);
    expect((await as(asha, 'PATCH', one, { reply: 'other_time' })).status).toBe(400);
    const other = await as<JobApplication>(asha, 'PATCH', one, { reply: 'other_time', note: 'Friday?' }); // prettier-ignore
    expect(other.body.interviews[0]).toMatchObject({ state: 'other_time', reply: 'Friday?' });
    const again = await invite(boss, { at: at(5) });
    expect(again.body.interviews.map((x) => x.state)).toEqual(['cancelled', 'asked']);
    const two = `${path}/${again.body.interviews[1]!.interviewId}`;
    expect((await as(asha, 'PATCH', one, { reply: 'accepted' })).status).toBe(404);
    const yes = await as<JobApplication>(asha, 'PATCH', two, { reply: 'accepted' });
    expect(yes.body.interviews[1]!.state).toBe('accepted');
    expect(await soon(async () => (await news(boss)).some((n) => n.kind === 'job_interview'))).toBe(
      true,
    );
    expect((await as<JobApplication>(boss, 'DELETE', two)).body.interviews[1]!.state).toBe(
      'cancelled',
    );
  });
  it('answers many at once, but nobody else’s', async () => {
    await as(bela, 'POST', `/v1/jobs/${j.jobId}/apply`, full);
    const ids = (await inbox(boss)).items.map((x) => x.applicationId);
    const all = { status: 'review', ids };
    expect((await as(chen, 'PATCH', '/v1/jobs/applications', all)).body).toEqual({ changed: 0 });
    expect((await as(boss, 'PATCH', '/v1/jobs/applications', all)).body).toEqual({ changed: 2 });
    expect((await inbox(boss)).counts).toMatchObject({ review: 2, new: 0 });
  });
  it('is listed on both sides, and its words are gone when it is taken back', async () => {
    const mine = (await as<MyJobs>(asha, 'GET', '/v1/jobs/mine')).body;
    expect(mine.posted).toEqual([]);
    expect(mine.applied.map((x) => x.job.title)).toEqual(['Nurse']);
    const his = (await as<MyJobs>(boss, 'GET', '/v1/jobs/mine')).body;
    expect(his.posted.find((x) => x.jobId === j.jobId)).toMatchObject({
      applicants: 2,
      waiting: 0,
      counts: { review: 2 },
      views: 2,
    });
    expect((await as(asha, 'DELETE', `/v1/jobs/${j.jobId}/apply`)).status).toBe(204);
    const left = await inbox(boss, 'status=withdrawn');
    expect(left.items).toMatchObject([{ basics: null, answers: {}, questions: [], messages: [] }]);
    const back = `/v1/jobs/applications/${a.applicationId}`;
    expect((await as(boss, 'PATCH', back, { status: 'selected' })).status).toBe(403);
    expect((await as<Job>(asha, 'GET', `/v1/jobs/${j.jobId}`)).body.canApply).toBe(true);
  });
  it('ends with the job; deleting it puts it away and keeps who applied', async () => {
    const to = (state: string) => as<Job>(boss, 'POST', `/v1/jobs/${j.jobId}/state`, { to: state });
    for (const state of ['paused', 'closed', 'archived']) {
      expect((await to(state)).body.status).toBe(state);
      expect(await titles(chen, 'q=nurse')).toEqual([]);
      expect((await as(chen, 'GET', `/v1/jobs/${j.jobId}`)).status).toBe(404);
      expect((await as(chen, 'POST', `/v1/jobs/${j.jobId}/apply`, full)).status).toBe(404);
      expect((await as(asha, 'POST', `/v1/jobs/${j.jobId}/apply`, full)).status).toBe(403);
    }
    expect((await to('open')).status).toBe(200);
    expect(await titles(chen, 'q=nurse')).toEqual(['Nurse']);
    expect((await as(boss, 'DELETE', `/v1/jobs/${j.jobId}`)).body).toEqual({ deleted: false });
    const applied = (await as<MyJobs>(bela, 'GET', '/v1/jobs/mine')).body.applied;
    expect(applied).toMatchObject([{ status: 'review', job: { status: 'archived' } }]);
  });
  it('is kept for as long as MADP says', async () => {
    const svc = h.app.get(JobApplicationsService);
    expect(await svc.sweep()).toBe(0);
    await settings({ keepDays: 30 });
    expect(await svc.sweep()).toBe(0);
    const net = await svc['network'].net();
    const old = new Date(Date.now() - 40 * 86_400_000);
    await net.jobs.updateOne({ _id: j.jobId }, { $set: { closedAt: old } });
    await net.job_applications.updateMany({ jobId: j.jobId }, { $set: { updatedAt: old } });
    expect(await svc.sweep()).toBe(2);
    await settings({ keepDays: 0 });
  });
});

describe('what is suggested', () => {
  it('fits the profile and the wishes, says why, and is saved', async () => {
    const good = await post(boss, {
      title: 'Welder',
      category: 'engineering',
      skills: ['Welding'],
    });
    const home = async (s: Session) => (await as<JobHome>(s, 'GET', '/v1/jobs/home')).body;
    expect((await home(chen)).recommended).toEqual([]);
    const w = { skills: ['welding'], categories: ['engineering'] };
    expect((await as(chen, 'PUT', '/v1/jobs/wishes', w)).status).toBe(200);
    // Chen lives in another country, so the place counts against it.
    await as(chen, 'PUT', '/v1/jobs/wishes', { ...w, country: 'IN', city: 'Pune' });
    const h1 = await home(chen);
    expect(h1.recommended[0]).toMatchObject({ title: 'Welder' });
    expect(h1.recommended[0]!.why.map((x) => x.kind)).toEqual(['skills', 'category', 'place']);
    expect(h1.near.items.map((x) => x.title)).toContain('Welder');
    expect(h1.categories).toContainEqual({ category: 'engineering', open: 1 });
    expect((await home(boss)).recommended).toEqual([]);
    expect((await as(chen, 'POST', `/v1/jobs/${good.jobId}/save`, { on: true })).status).toBe(204);
    expect(await titles(chen, 'saved=true')).toEqual(['Welder']);
    expect(await titles(asha, 'saved=true')).toEqual([]);
    await as(boss, 'DELETE', `/v1/jobs/${good.jobId}`);
  });
});

describe('comments', () => {
  let j: Job;
  beforeAll(async () => {
    j = await post(boss, { title: 'Cook', discussion: false });
  });
  const path = () => `/v1/jobs/${j.jobId}/comments`;
  const list = async (s: Session) => (await as<JobComments>(s, 'GET', path())).body.items;
  it('are text, and everybody who sees the job reads them as they were written', async () => {
    const r = await as(asha, 'POST', path(), {
      text: "I'm interested, call me on +91 98765 43210 or demo@example.invalid",
      interested: true,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    for (const s of [boss, bela, app]) {
      const [c] = await list(s);
      expect(c).toMatchObject({
        interested: true,
        canDelete: s === boss,
        text: "I'm interested, call me on +91 98765 43210 or demo@example.invalid",
      });
    }
  });
  it('are answered by who posted the job only, when the job says so', async () => {
    const [c] = await list(boss);
    const answer = (s: Session) =>
      as(s, 'POST', path(), { text: 'Write to boss@example.com', replyTo: c!.commentId });
    expect((await answer(bela)).status).toBe(403);
    expect((await answer(boss)).status).toBe(200);
    expect((await list(asha))[0]!.replies[0]).toMatchObject({ poster: true });
    expect((await list(bela))[0]!.replies[0]!.text).toContain('boss@example.com');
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
  it('are liked, pinned and hidden, and can be closed', async () => {
    const [c] = await list(bela);
    const one = `/v1/jobs/comments/${c!.commentId}`;
    expect((await as(bela, 'POST', `${one}/like`, { on: true })).body).toEqual({ likes: 1 });
    expect((await as(bela, 'POST', `${one}/like`, { on: true })).body).toEqual({ likes: 1 });
    expect((await list(bela))[0]).toMatchObject({ likes: 1, liked: true });
    expect((await as(bela, 'PATCH', one, { pinned: true })).status).toBe(404);
    expect((await as(boss, 'PATCH', one, { pinned: true })).status).toBe(200);
    expect((await list(chen))[0]).toMatchObject({ pinned: true });
    await as(boss, 'PATCH', one, { hidden: true });
    expect(await list(bela)).toEqual([]);
    expect(await list(asha)).toHaveLength(1);
    expect((await as(bela, 'POST', `${one}/like`, { on: true })).status).toBe(404);
    await as(boss, 'PATCH', one, { hidden: false });
    const off = await as<JobComments>(boss, 'POST', `${path()}/open`, { on: false });
    expect(off.body).toMatchObject({ open: false, total: 2 });
    expect((await as(bela, 'POST', path(), { text: 'Hello?' })).status).toBe(403);
    await as(boss, 'POST', `${path()}/open`, { on: true });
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
  it('is shared with one’s own connections only, and not without end', async () => {
    const j = await post(boss, { title: 'Demo share' });
    const share = (s: Session, to: string[]) =>
      as<{ sent: number }>(s, 'POST', `/v1/jobs/${j.jobId}/share`, { to });
    expect((await share(asha, [chen.user.userId])).status).toBe(403);
    expect((await share(asha, [])).status).toBe(400);
    const ask = await as<{ requestId: string }>(asha, 'POST', '/v1/network/requests', {
      clientActionId: uuidv7(),
      circle: 'friends',
      toUserId: chen.user.userId,
    });
    expect(ask.status, JSON.stringify(ask.body)).toBeLessThan(300);
    const yes = await as(chen, 'POST', `/v1/network/requests/${ask.body.requestId}/respond`, {
      clientActionId: uuidv7(),
      circle: 'friends',
      accept: true,
    });
    expect(yes.status, JSON.stringify(yes.body)).toBeLessThan(300);
    expect((await share(asha, [chen.user.userId])).body.sent).toBe(1);
    expect((await share(asha, [chen.user.userId, bela.user.userId])).status).toBe(403);
    const got = (await news(chen)).filter((n) => n.kind === 'job_share');
    expect(JSON.stringify(got)).toContain(j.jobId);
    await as(boss, 'POST', `/v1/jobs/${j.jobId}/state`, { to: 'closed' });
    expect((await share(asha, [chen.user.userId])).status).not.toBe(200);
  });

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
      discovery: true,
      applications: false,
      comments: false,
    });
    const s = (await as<JobSetup>(asha, 'GET', '/v1/jobs/setup')).body;
    expect(s).toMatchObject({ enabled: true, posting: false, comments: false });
    expect((await as(asha, 'POST', '/v1/jobs', job())).status).toBe(403);
    const [j] = (await as<JobPage>(asha, 'GET', '/v1/jobs?q=cook')).body.items;
    expect((await as(asha, 'POST', `/v1/jobs/${j!.jobId}/apply`, answers())).status).toBe(403);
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
      applications: true,
      comments: true,
    });
    expect((await admin('PATCH', 'jobs/settings', { keepDays: -1 })).status).toBe(400);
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
    expect((await as(boss, 'POST', `/v1/jobs/${row!.jobId}/state`, { to: 'open' })).status).toBe(
      403,
    );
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
  it('looks at a job first that asks for money, and lets it through', async () => {
    const bad = { overview: jobTextOf('Easy work. Pay the registration fee before you start.') };
    const j = await post(boss, { title: 'Easy Typing', sections: bad });
    expect(j.status).toBe('review');
    expect(await titles(asha, 'q=typing')).toEqual([]);
    expect((await as(asha, 'GET', `/v1/jobs/${j.jobId}`)).status).toBe(404);
    const wait = (await admin<JobAdminPage>('GET', 'jobs?status=review')).body;
    expect(wait.items).toMatchObject([{ title: 'Easy Typing', marks: ['money'] }]);
    expect(wait.counts.review).toBe(1);
    await admin('POST', `jobs/${j.jobId}/release`);
    expect(await titles(asha, 'q=typing')).toEqual(['Easy Typing']);
    // The same words again are not looked at again.
    const same = await as<Job>(boss, 'PUT', `/v1/jobs/${j.jobId}`, job({ title: 'Easy Typing', sections: bad })); // prettier-ignore
    expect(same.body.status).toBe('open');
    await settings({ review: 'all' });
    expect((await post(boss, { title: 'Quiet Job' })).status).toBe('review');
    await settings({ review: 'marked' });
  });
  it('puts a job forward, checks a company, and switches choices off', async () => {
    const [row] = (await admin<JobAdminPage>('GET', 'jobs?q=cook')).body.items;
    expect((await admin('POST', `jobs/${row!.jobId}/feature`, { on: true })).status).toBe(204);
    expect(await titles(asha, 'featured=true')).toEqual(['Cook']);
    const c = await as<JobCompany>(bela, 'POST', '/v1/jobs/companies', company());
    await post(bela, { title: 'Checked Job', companyId: c.body.companyId });
    expect(await titles(asha, 'verified=true')).toEqual([]);
    const verify = (on: boolean) =>
      admin('POST', `jobs/companies/${c.body.companyId}/verify`, { on });
    expect((await verify(true)).status).toBe(204);
    expect(await titles(asha, 'verified=true')).toEqual(['Checked Job']);
    // Another name is another company.
    const path = `/v1/jobs/companies/${c.body.companyId}`;
    const other = await as<JobCompany>(bela, 'PUT', path, company({ name: 'Other Name' }));
    expect(other.body.verified).toBe(false);
    expect(await titles(asha, 'q=other name')).toEqual(['Checked Job']);
    await settings({ offCategories: ['sales'], questions: false });
    expect((await as(boss, 'POST', '/v1/jobs', job({ title: 'New One' }))).status).toBe(400);
    await settings({ offCategories: [], questions: true, discovery: false });
    expect((await as(asha, 'GET', '/v1/jobs')).status).toBe(403);
    expect((await as(boss, 'GET', '/v1/jobs/mine')).status).toBe(200);
    await settings({ discovery: true });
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

describe('what was there before', () => {
  it('stays: a job, its words and who applied', async () => {
    await post(boss, { title: 'Demo new job' });
    const mongo = await MongoClient.connect(h.mongoUrl);
    const db = mongo.db(h.dbName);
    const tenantId = (await db.collection('jobs').findOne({}))!.tenantId;
    const [jobId, applicationId] = [new ObjectId().toHexString(), new ObjectId().toHexString()];
    const createdAt = new Date(Date.now() - 86_400_000);
    await db.collection('jobs').insertOne({
      _id: jobId as never,
      tenantId,
      creatorId: boss.user.userId,
      title: 'Demo old job',
      company: 'Demo Old Shop',
      type: 'full_time',
      mode: 'onsite',
      experience: '1_2',
      description: 'Sell shoes.\n\nWeekends are free.',
      country: 'IN',
      state: 'Maharashtra',
      city: 'Pune',
      stateKey: 'maharashtra',
      cityKey: 'pune',
      skills: ['Selling'],
      salary: { currency: 'INR', min: 20000, max: 30000, period: 'month' },
      openings: 1,
      deadline: day(20),
      closesAt: new Date(Date.now() + 20 * 86_400_000),
      words: ['demo', 'old', 'job'],
      commentsOn: true,
      documents: [],
      commentCount: 0,
      createdAt,
      updatedAt: createdAt,
      closedAt: null,
      removedAt: null,
      removedReason: null,
      alertedAt: null,
    });
    await db.collection('job_applications').insertOne({
      _id: applicationId as never,
      tenantId,
      jobId,
      jobCreatorId: boss.user.userId,
      applicantId: bela.user.userId,
      note: 'I sold shoes for two years.',
      cv: null,
      status: 'seen',
      messages: [],
      createdAt,
      updatedAt: createdAt,
    });
    await recruitmentMigration.up(db);
    await recruitmentMigration.up(db); // twice changes nothing more
    await db.collection('job_files').insertOne({
      _id: new ObjectId().toHexString() as never,
      tenantId,
      ownerId: bela.user.userId,
      jobId,
      kind: 'cv',
      name: 'demo.pdf',
      mimeType: 'application/pdf',
      size: 4,
      bytes: Buffer.from('demo'),
      createdAt,
    } as never);

    const j = (await as<Job>(chen, 'GET', `/v1/jobs/${jobId}`)).body;
    expect(j).toMatchObject({
      title: 'Demo old job',
      company: 'Demo Old Shop',
      expMin: 1,
      expMax: 2,
    });
    expect(JSON.stringify(j.sections.overview)).toContain('Weekends are free.');
    expect(await titles(chen, 'q=old')).toContain('Demo old job');
    const mine = await as<unknown>(bela, 'GET', `/v1/jobs/applications/${applicationId}`);
    expect(JSON.stringify(mine.body)).toContain('I sold shoes for two years.');
    const came = await as<ApplicantPage>(boss, 'GET', `/v1/jobs/applications?jobId=${jobId}`);
    expect(came.status, JSON.stringify(came.body)).toBe(200);
    expect(JSON.stringify(came.body)).toContain(applicationId);
    // A CV from then goes when its owner takes the application back.
    const files = () => db.collection('job_files').countDocuments({ jobId });
    expect(await files()).toBe(1);
    expect((await as(bela, 'DELETE', `/v1/jobs/${jobId}/apply`)).status).toBeLessThan(300);
    expect(await files()).toBe(0);
    await mongo.close();
  });
});
