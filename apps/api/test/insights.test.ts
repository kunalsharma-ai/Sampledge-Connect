import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import {
  uuidv7,
  type InsightContentDetail,
  type InsightsDashboard,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';
import { loadConfig } from '../src/config/config.js';
import { backfillInsights } from '../src/database/migrations/070-insights.js';

let h: Harness;
const act = () => ({ clientActionId: uuidv7() });
const TZ = 'Asia/Kolkata';

async function link(s: Session) {
  const r = await api<Session>(h, 'POST', '/v1/network/link', {
    token: s.accessToken,
    body: { device: device() },
  });
  if (r.status !== 200) throw new Error(`link ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}

async function raw(path: string, token: string) {
  const res = await fetch(h.url + path, { headers: { authorization: `Bearer ${token}` } });
  return {
    status: res.status,
    type: res.headers.get('content-type') ?? '',
    body: Buffer.from(await res.arrayBuffer()),
  };
}

const dash = async (s: Session, q = `period=last_7_days&tz=${encodeURIComponent(TZ)}`) => {
  const r = await api<InsightsDashboard>(h, 'GET', `/v1/network/insights?${q}`, {
    token: s.accessToken,
  });
  expect(r.status).toBe(200);
  return r.body;
};

let work: Session;
let ana: Session; // the person whose insights we check
let ben: Session;
let cara: Session;
let dev: Session; // a work account that never joined the network
let statusId: string;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Insight Labs');
  work = t.session;
  const b = await inviteAndLogin(h, t.session, t.slug, 'Ben Insight');
  const c = await inviteAndLogin(h, t.session, t.slug, 'Cara Insight');
  ana = await link(t.session);
  ben = await link(b);
  cara = await link(c);
  dev = await inviteAndLogin(h, t.session, t.slug, 'Dev Insight');
}, 60_000);

afterAll(async () => {
  await h?.close();
});

describe('Analytics & Insights', () => {
  it('works in the personal space and in a linked work account, not before joining', async () => {
    const r = await api<{ details?: { reason?: string } }>(h, 'GET', '/v1/network/insights', {
      token: dev.accessToken,
    });
    expect(r.status).toBe(403);
    expect(JSON.stringify(r.body)).toContain('not_linked');
    // The work account reads the network profile it is linked to.
    expect((await dash(work)).totals).toEqual((await dash(ana)).totals);
    const empty = await dash(ana);
    expect(empty.totals.followers).toBe(0);
    expect(empty.totals.engagementRate).toBeNull();
    expect(empty.daily).toHaveLength(7);
    expect(empty.dataSince).toBeNull();
  });

  it('records followers gained and lost, live on every device', async () => {
    const sock = await connect(h, ana.accessToken);
    const live = nextEvent(sock, 'network:changed', (e) => e.scope === 'insights', 8000);
    // The same person's work-account devices refresh too.
    const workSock = await connect(h, work.accessToken);
    const workLive = nextEvent(workSock, 'network:changed', (e) => e.scope === 'insights', 8000);
    for (const s of [ben, cara])
      expect(
        (
          await api(h, 'PUT', `/v1/network/follows/user/${ana.user.userId}`, {
            token: s.accessToken,
          })
        ).status,
      ).toBeLessThan(300);
    // A repeat follow is not a second follower.
    await api(h, 'PUT', `/v1/network/follows/user/${ana.user.userId}`, { token: ben.accessToken });
    await api(h, 'DELETE', `/v1/network/follows/user/${ana.user.userId}`, {
      token: cara.accessToken,
    });
    await live;
    await workLive;
    sock.close();
    workSock.close();
    await new Promise((r) => setTimeout(r, 200));
    const d = await dash(ana);
    expect((await dash(work)).totals.followers).toBe(1);
    expect(d.totals).toMatchObject({
      followers: 1,
      followersGained: 2,
      followersLost: 1,
      netFollowers: 1,
      audienceGrowthPct: null, // started from zero: no made-up percentage
    });
    expect(d.daily.at(-1)!.followers).toBe(1);
    expect(d.achievements.find((a) => a.id === 'followers.1')?.earnedAt).toBeTruthy();
    expect(d.achievements.find((a) => a.id === 'followers.10')?.progress).toEqual({
      current: 1,
      target: 10,
    });
  });

  it('counts profile visits once per person per 30 minutes, never your own', async () => {
    for (let i = 0; i < 3; i++)
      await api(h, 'GET', `/v1/network/people/${ana.user.userId}`, { token: ben.accessToken });
    await api(h, 'GET', `/v1/network/people/${ana.user.userId}`, { token: cara.accessToken });
    await api(h, 'GET', `/v1/network/people/${ana.user.userId}`, { token: ana.accessToken });
    const me = await api<{ handle: string }>(h, 'GET', '/v1/network/me', {
      token: ana.accessToken,
    });
    await api(h, 'GET', `/v1/network/search?q=${me.body.handle}`, { token: ben.accessToken });
    await api(h, 'GET', `/v1/network/search?q=${me.body.handle}`, { token: ben.accessToken });
    await new Promise((r) => setTimeout(r, 200));
    const d = await dash(ana);
    expect(d.totals.profileVisits).toBe(2);
    expect(d.totals.uniqueProfileVisitors).toBe(2);
    expect(d.totals.profileImpressions).toBe(1);
    expect(d.totals.followerConversion).toBe(100); // 2 gained ÷ 2 visits
  });

  it('tracks status views, replies, connections and requests', async () => {
    const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
      token: ben.accessToken,
      body: { ...act(), toUserId: ana.user.userId, circle: 'business', message: 'Hi' },
    });
    expect(req.status).toBe(201);
    await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
      token: ana.accessToken,
      body: { ...act(), accept: true, circle: 'business' },
    });
    const st = await api<{ statusId: string }>(h, 'POST', '/v1/network/statuses', {
      token: ana.accessToken,
      body: {
        clientStatusId: uuidv7(),
        kind: 'text',
        text: 'Launch day!',
        audience: 'connections',
      },
    });
    expect(st.status).toBe(201);
    statusId = st.body.statusId;
    for (let i = 0; i < 2; i++)
      await api(h, 'PUT', `/v1/network/statuses/${statusId}/view`, { token: ben.accessToken });
    const reply = await api(h, 'POST', `/v1/network/statuses/${statusId}/reply`, {
      token: ben.accessToken,
      body: { clientMessageId: uuidv7(), text: 'Congrats!' },
    });
    expect(reply.status).toBe(201);
    await new Promise((r) => setTimeout(r, 300));
    const d = await dash(ana);
    expect(d.totals).toMatchObject({
      connectionRequests: 1,
      connectionsGained: 1,
      statusesPublished: 1,
      statusViews: 1,
      uniqueStatusViewers: 1,
      replies: 1,
      statusInteractions: 1,
      engagements: 1,
      impressions: 1,
      reach: 1,
      engagementRate: 100,
    });
    expect(d.topStatuses[0]).toMatchObject({ subjectId: statusId, text: 'Launch day!', views: 1 });
    expect(d.highlights.bestStatus?.subjectId).toBe(statusId);
    expect(d.audience.segments.find((s) => s.key === 'business')?.count).toBe(1);
    expect(d.audience.activeHours.flat().reduce((a, b) => a + b, 0)).toBeGreaterThan(0);

    const detail = await api<InsightContentDetail>(
      h,
      'GET',
      `/v1/network/insights/content/status/${statusId}?tz=${TZ}`,
      { token: ana.accessToken },
    );
    expect(detail.status).toBe(200);
    expect(detail.body.content).toMatchObject({ views: 1, comments: 1, engagements: 1 });
    expect(detail.body.timeline.length).toBeGreaterThan(0);
    // Only the owner sees it.
    const other = await api(h, 'GET', `/v1/network/insights/content/status/${statusId}`, {
      token: ben.accessToken,
    });
    expect(other.status).toBe(404);
  });

  it('counts status likes, reactions, comments and shares once, undoing take-backs', async () => {
    const before = (await dash(ana)).totals;
    const sid = statusId;
    const T = { token: ben.accessToken };
    await api(h, 'PUT', `/v1/network/statuses/${sid}/like`, T);
    await api(h, 'PUT', `/v1/network/statuses/${sid}/like`, T); // repeat: no change
    await api(h, 'DELETE', `/v1/network/statuses/${sid}/like`, T);
    await api(h, 'PUT', `/v1/network/statuses/${sid}/like`, T);
    await api(h, 'PUT', `/v1/network/statuses/${sid}/reaction`, { ...T, body: { emoji: '🔥' } });
    await api(h, 'PUT', `/v1/network/statuses/${sid}/reaction`, { ...T, body: { emoji: '🎉' } });
    const cid = uuidv7();
    for (let i = 0; i < 2; i++)
      await api(h, 'POST', `/v1/network/statuses/${sid}/comments`, {
        ...T,
        body: { clientCommentId: cid, text: 'Well done' },
      });
    // The author answering on their own status is not an engagement.
    await api(h, 'POST', `/v1/network/statuses/${sid}/comments`, {
      token: ana.accessToken,
      body: { clientCommentId: uuidv7(), text: 'Thanks' },
    });
    const share = await api<{ sent: string[] }>(h, 'POST', `/v1/network/statuses/${sid}/share`, {
      ...T,
      body: { clientActionId: uuidv7(), userIds: [ana.user.userId] },
    });
    expect(share.status).toBeLessThan(300);
    await new Promise((r) => setTimeout(r, 300));
    const d = await dash(ana);
    expect(d.totals.reactions - before.reactions).toBe(2); // one like + one emoji
    expect(d.totals.comments - before.comments).toBe(1);
    expect(d.totals.shares - before.shares).toBe(share.body.sent.length);
    expect(d.reactionTypes.find((r) => r.key === '🔥')?.count ?? 0).toBe(0);
    expect(d.reactionTypes.find((r) => r.key === '🎉')?.count).toBe(1);
  });

  it('accepts client events once, only for things the person can see', async () => {
    const id1 = uuidv7();
    const ev = (clientEventId: string, extra: object = {}) => ({
      clientEventId,
      kind: 'profile.link_click',
      subjectType: 'profile',
      subjectId: ana.user.userId,
      link: 'website',
      ...extra,
    });
    const r = await api<{ accepted: number; ignored: number }>(
      h,
      'POST',
      '/v1/network/insights/events',
      {
        token: ben.accessToken,
        body: {
          events: [
            ev(id1),
            ev(uuidv7(), { link: 'social', network: 'linkedin' }),
            // Unknown post: ignored (no posts feed resolves it).
            {
              clientEventId: uuidv7(),
              kind: 'post.impression',
              subjectType: 'post',
              subjectId: 'nope',
            },
            // Mismatched kind and subject: ignored.
            {
              clientEventId: uuidv7(),
              kind: 'status.share',
              subjectType: 'profile',
              subjectId: ana.user.userId,
            },
          ],
        },
      },
    );
    expect(r.status).toBe(202);
    expect(r.body).toEqual({ accepted: 2, ignored: 2 });
    // A replay is stored once.
    const again = await api<{ accepted: number }>(h, 'POST', '/v1/network/insights/events', {
      token: ben.accessToken,
      body: { events: [ev(id1)] },
    });
    expect(again.body.accepted).toBe(0);
    // Your own clicks don't count.
    const self = await api<{ accepted: number }>(h, 'POST', '/v1/network/insights/events', {
      token: ana.accessToken,
      body: { events: [ev(uuidv7())] },
    });
    expect(self.body.accepted).toBe(0);
    const bad = await api(h, 'POST', '/v1/network/insights/events', {
      token: ben.accessToken,
      body: { events: [] },
    });
    expect(bad.status).toBe(400);
    await new Promise((r) => setTimeout(r, 200));
    const d = await dash(ana);
    expect(d.totals.profileLinkClicks).toBe(2);
    expect(d.profileLinks.map((l) => l.label).sort()).toEqual(['Linkedin', 'Website']);
  });

  it('compares periods, keeps history after a status is deleted, and validates input', async () => {
    const prev = await dash(ana, `period=previous_month&tz=${TZ}`);
    expect(prev.totals.followersGained).toBe(0);
    expect(prev.range.days).toBeGreaterThan(27);
    const custom = await dash(ana, 'period=custom&from=2026-01-01&to=2026-01-31&tz=UTC');
    expect(custom.daily).toHaveLength(31);
    expect(
      (await api(h, 'GET', '/v1/network/insights?period=custom', { token: ana.accessToken }))
        .status,
    ).toBe(400);
    expect(
      (await api(h, 'GET', '/v1/network/insights?tz=Mars/Base', { token: ana.accessToken })).status,
    ).toBe(400);

    await api(h, 'DELETE', `/v1/network/statuses/${statusId}`, { token: ana.accessToken });
    await new Promise((r) => setTimeout(r, 200));
    const d = await dash(ana);
    expect(d.totals.statusViews).toBe(1);
    expect(d.topStatuses[0]).toMatchObject({ subjectId: statusId, deleted: true, text: '' });
  });

  it('downloads PDF, Excel and CSV reports', async () => {
    const q = `period=this_month&tz=${TZ}`;
    const pdf = await raw(`/v1/network/insights/report?format=pdf&${q}`, ana.accessToken);
    expect(pdf.status).toBe(200);
    expect(pdf.type).toContain('application/pdf');
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
    const xlsx = await raw(`/v1/network/insights/report?format=xlsx&${q}`, ana.accessToken);
    expect(xlsx.type).toContain('spreadsheetml');
    expect(xlsx.body.subarray(0, 2).toString()).toBe('PK');
    const csv = await raw(`/v1/network/insights/report?format=csv&${q}`, ana.accessToken);
    const text = csv.body.toString('utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain('New followers,2,0,');
    expect(text).toContain('# How we count');
  });

  it('backfills existing network history idempotently', async () => {
    const cfg = loadConfig({ ...process.env, NODE_ENV: 'test', MONGO_DB: h.dbName });
    const c = await MongoClient.connect(cfg.MONGO_URL);
    try {
      // Everything already recorded live has the same keys as the backfill, except the
      // connection rows and the request (live keys match too), so nothing new is written.
      const db = c.db(h.dbName);
      const before = await db.collection('insight_events').countDocuments();
      const wrote = await backfillInsights(db);
      const after = await db.collection('insight_events').countDocuments();
      expect(after - before).toBe(wrote);
      expect(await backfillInsights(db)).toBe(0);
    } finally {
      await c.close();
    }
  });
});
