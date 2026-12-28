import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type CommunitySide,
  type HubBoard,
  type HubCampaign,
  type HubCampaignList,
  type HubCampaignResults,
  type HubChannelPage,
  type HubComment,
  type HubHighlights,
  type HubHome,
  type HubLibraryItem,
  type HubLibraryPage,
  type HubLibraryRecording,
  type HubListPage,
  type HubPost,
  type HubSearchResult,
  type Notification,
  type Session,
} from '@sampledge/contracts';
import { HubCampaignsService } from '../src/community-hub/hub-campaigns.service.js';
import { HubRecognitionService } from '../src/community-hub/hub-recognition.service.js';
import { TenantDb, newId } from '../src/database/tenant-db.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Leaderboard, campaigns and libraries of Teams & Channels (docs/community-hub.md). */
let h: Harness;
let owner: Session;
let ravi: Session; // runs the channels
let mia: Session; // member
let zoe: Session; // colleague, in nothing
let guest: Session;
let other: Session; // another workspace
let channelId: string;
let secretId: string;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = <T>(s: Session, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const write = (s: Session, body: Record<string, unknown>) =>
  call<HubPost>(s, 'POST', '/v1/hub/posts', { clientId: uuidv7(), channelId, ...body });
const post = async (s: Session, body: Record<string, unknown>) => {
  const r = await write(s, body);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const react = (s: Session, id: string) =>
  call(s, 'PUT', `/v1/hub/posts/${id}/me`, { reaction: 'like' });
const vote = (s: Session, id: string, on = true) =>
  call<HubPost>(s, 'PUT', `/v1/hub/posts/${id}/me`, { vote: on ? [0] : [] });
const say = (s: Session, id: string, text: string) =>
  call<HubComment>(s, 'POST', `/v1/hub/posts/${id}/comments`, { clientId: uuidv7(), text });
const db = () => h.app.get(TenantDb).for(owner.tenant.tenantId);
const bell = async (s: Session, kind: string) =>
  (await call<{ items: Notification[] }>(s, 'GET', '/v1/notifications?limit=50')).body.items.filter(
    (n) => n.kind === kind,
  );
const until = async (ok: () => Promise<boolean>) => {
  for (let i = 0; i < 40; i++) {
    if (await ok()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('Waited too long');
};

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  zoe = await inviteAndLogin(h, owner, t.slug, 'Zoe Lang');
  guest = await inviteAndLogin(h, owner, t.slug, 'Gus Guest', 'guest');
  other = (await registerTenant(h)).session;
  const make = async (body: Record<string, unknown>) =>
    (
      await call<HubChannelPage>(ravi, 'POST', '/v1/hub/channels', {
        clientId: uuidv7(),
        memberIds: [mia.user.userId],
        ...body,
      })
    ).body.channelId;
  channelId = await make({
    type: 'community',
    visibility: 'open',
    name: 'Idea desk',
    rules: { post: 'admins', comment: 'everyone' },
  });
  secretId = await make({ type: 'private', visibility: 'invite', name: 'Zebra plans' });
});
afterAll(() => h.close());

describe('the leaderboard', () => {
  const board = async (s: Session, q = '') =>
    (await call<HubBoard>(s, 'GET', `/v1/hub/board?period=week${q}`)).body;
  const pointsOf = (b: HubBoard, s: Session) =>
    b.rows.find((r) => r.person.userId === s.user.userId)?.points ?? 0;

  it('counts what people really did, never on their own posts, and not in secret channels', async () => {
    const p = await post(ravi, { text: 'Welcome everyone' });
    await react(ravi, p.postId); // his own post
    await react(mia, p.postId);
    await say(zoe, p.postId, 'Hello!');
    const b = await board(zoe);
    // Ravi: a post 10, a reaction received 2, a comment received 3.
    expect(pointsOf(b, ravi)).toBe(15);
    expect(pointsOf(b, mia)).toBe(1);
    expect(b.me).toMatchObject({ points: 4, rank: 2, did: { comment: 1 } });
    await post(ravi, { channelId: secretId, text: 'Between us' });
    expect(pointsOf(await board(mia), ravi)).toBe(15);
    expect(pointsOf(await board(mia, `&channelId=${secretId}`), ravi)).toBe(10);
    expect((await call(zoe, 'GET', `/v1/hub/board?channelId=${secretId}`)).status).toBe(404);
    expect((await call(guest, 'GET', '/v1/hub/board')).status).toBe(403);
    // Taking the reaction back takes the points back.
    await call(mia, 'PUT', `/v1/hub/posts/${p.postId}/me`, { reaction: null });
    expect(pointsOf(await board(zoe), ravi)).toBe(13);
  });

  it('uses the points and the daily limit the company set', async () => {
    const { settings } = (await call<HubHome>(owner, 'GET', '/v1/hub')).body;
    const recognition = {
      ...settings.recognition,
      points: { ...settings.recognition.points, post: 100 },
      dailyMax: 60,
    };
    expect((await call(ravi, 'PUT', '/v1/hub/settings', { ...settings, recognition })).status).toBe(
      403,
    );
    expect(
      (await call(owner, 'PUT', '/v1/hub/settings', { ...settings, recognition })).status,
    ).toBe(200);
    expect(pointsOf(await board(zoe), ravi)).toBe(60);
    await call(owner, 'PUT', '/v1/hub/settings', settings);
  });

  it('lets a person stay off it', async () => {
    await call(ravi, 'PUT', '/v1/hub/board/me', { hidden: true });
    expect(pointsOf(await board(zoe), ravi)).toBe(0);
    const own = await board(ravi);
    expect(own.hidden).toBe(true);
    expect(own.me.points).toBe(13);
    await call(ravi, 'PUT', '/v1/hub/board/me', { hidden: false });
  });

  it('gives badges by itself once, and by people who run a channel', async () => {
    const sync = () => h.app.get(HubRecognitionService).syncBadges(owner.tenant.tenantId);
    await sync();
    await sync();
    const mine = (await board(ravi)).me.badges;
    expect(mine.map((b) => b.badgeId)).toEqual(['first']);
    await until(async () => (await bell(ravi, 'hub_badge')).length === 1);
    const give = (s: Session, badgeId: string, to: Session) =>
      call(s, 'POST', '/v1/hub/badges', { badgeId, userId: to.user.userId, note: 'Thank you' });
    expect((await give(zoe, 'spirit', mia)).status).toBe(403);
    expect((await give(ravi, 'first', mia)).status).toBe(400);
    expect((await give(ravi, 'spirit', ravi)).status).toBe(400);
    expect((await give(ravi, 'spirit', other)).status).toBe(404);
    expect((await give(ravi, 'spirit', mia)).status).toBe(204);
    expect((await give(ravi, 'spirit', mia)).status).toBe(409);
    expect((await board(mia)).me.badges[0]).toMatchObject({
      badgeId: 'spirit',
      byName: 'Ravi Kumar',
      note: 'Thank you',
    });
    const back = (s: Session) => call(s, 'DELETE', `/v1/hub/badges/${mia.user.userId}/spirit`);
    expect((await back(zoe)).status).toBe(403);
    expect((await back(ravi)).status).toBe(204);
    expect((await board(mia)).me.badges).toEqual([]);
  });

  it('shows the week, only from channels the reader can open', async () => {
    const zoes = (await call<HubHighlights>(zoe, 'GET', '/v1/hub/highlights')).body;
    const mias = (await call<HubHighlights>(mia, 'GET', '/v1/hub/highlights')).body;
    expect(mias.posts).toBe(zoes.posts + 1);
    expect(zoes.channels.map((c) => c.channel.name)).not.toContain('Zebra plans');
    expect(zoes.topPosts[0]?.text).toBe('Welcome everyone');
  });
});

describe('campaigns', () => {
  let c: HubCampaign;
  const make = (s: Session, body: Record<string, unknown> = {}) =>
    call<HubCampaign>(s, 'POST', '/v1/hub/campaigns', {
      clientId: uuidv7(),
      kind: 'ideas',
      title: 'A better website',
      goal: 'Ten ideas we can build',
      hashtag: '#BetterSite',
      channelIds: [channelId],
      votesEach: 1,
      ...body,
    });
  const idea = (s: Session, title: string, body: Record<string, unknown> = {}) =>
    write(s, { kind: 'idea', campaignId: c.campaignId, title, ...body });
  const read = async (s: Session) =>
    (await call<HubCampaign>(s, 'GET', `/v1/hub/campaigns/${c.campaignId}`)).body;

  it('is started by who runs its channels, and its followers hear of it once', async () => {
    expect((await make(mia)).status).toBe(403);
    expect((await make(zoe, { channelIds: [secretId] })).status).toBe(404);
    expect((await make(ravi, { hashtag: 'two words' })).status).toBe(400);
    const r = await make(ravi);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    c = r.body;
    expect(c).toMatchObject({ state: 'running', hashtag: 'bettersite', votesLeft: 1 });
    expect((await make(ravi)).status).toBe(409); // the hashtag is taken
    await until(async () => (await bell(mia, 'hub_campaign')).length === 1);
    expect(await h.app.get(HubCampaignsService).started()).toBe(0);
    expect(await bell(zoe, 'hub_campaign')).toHaveLength(0);
  });

  it('takes ideas and votes from everyone who can read the channel', async () => {
    expect((await write(zoe, { text: 'Hi' })).status).toBe(403); // only admins post here
    const a = await idea(zoe, 'Dark mode');
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(a.body.idea).toMatchObject({ state: 'new', votes: 0, canVote: false, canAnswer: false });
    expect((await idea(zoe, '')).status).toBe(400);
    expect((await idea(guest, 'Let me in')).status).toBe(404);
    expect((await idea(mia, 'Elsewhere', { channelId: secretId })).status).toBe(404);
    const b = (await idea(mia, 'Faster search')).body;
    expect((await vote(zoe, a.body.postId)).status).toBe(400); // her own
    expect((await vote(mia, a.body.postId)).body.idea).toMatchObject({ votes: 1, voted: true });
    // Ravi has one vote: he takes it back before he can use it again.
    expect((await vote(ravi, b.postId)).status).toBe(200);
    expect((await vote(ravi, a.body.postId)).status).toBe(409);
    expect((await read(ravi)).votesLeft).toBe(0);
    await vote(ravi, b.postId, false);
    expect((await vote(ravi, a.body.postId)).body.idea?.votes).toBe(2);
    const list = (
      await call<HubListPage<HubPost>>(
        zoe,
        'GET',
        `/v1/hub/feed?view=ideas&campaignId=${c.campaignId}`,
      )
    ).body.items;
    expect(list.map((p) => p.title)).toEqual(['Dark mode', 'Faster search']);
    await until(async () => (await bell(ravi, 'hub_idea')).length >= 1);
    // Other people are not told about every idea.
    expect((await bell(mia, 'hub_post')).some((n) => n.preview.includes('Dark mode'))).toBe(false);

    const answer = (s: Session) =>
      call<HubPost>(s, 'PUT', `/v1/hub/ideas/${a.body.postId}`, {
        state: 'planned',
        answer: 'In March',
      });
    expect((await answer(mia)).status).toBe(403);
    expect((await answer(ravi)).body.idea).toMatchObject({ state: 'planned', answer: 'In March' });
    await until(async () => (await bell(zoe, 'hub_idea')).length === 1);
  });

  it('counts posts with its hashtag, and shows results to who runs it', async () => {
    await post(ravi, { text: 'Tell us more #bettersite' });
    await post(ravi, { text: 'Something else' });
    expect((await read(zoe)).counts).toMatchObject({ people: 3, posts: 1, ideas: 2, votes: 2 });
    const path = `/v1/hub/campaigns/${c.campaignId}/results`;
    expect((await call(mia, 'GET', path)).status).toBe(403);
    expect((await call(other, 'GET', path)).status).toBe(404);
    const now = new Date();
    const socialPostId = newId();
    await db().social_posts.insertOne({
      _id: socialPostId,
      userId: owner.user.userId,
      company: true,
      clientId: uuidv7(),
      status: 'published',
      format: 'text',
      caption: 'Help us build a #BetterSite!',
      hashtags: [],
      title: '',
      link: null,
      media: [],
      thumbnailId: null,
      targets: [],
      scheduledAt: null,
      fromPostId: null,
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
      notifiedStatus: null,
    } as never);
    // Social media is its own part: only people who publish for the company see it here.
    const ravis = (await call<HubCampaignResults>(ravi, 'GET', path)).body;
    expect(ravis.social).toBeNull();
    expect(ravis.topPosts[0]?.title).toBe('Dark mode');
    const owners = (await call<HubCampaignResults>(owner, 'GET', path)).body;
    expect(owners.social?.map((p) => p.socialPostId)).toEqual([socialPostId]);
    expect(owners.social![0]!.accounts).toEqual([]);
  });

  it('is in the panel while it runs, and closes for ideas and votes when it ends', async () => {
    const side = async () => (await call<CommunitySide>(zoe, 'GET', '/v1/hub/side')).body.campaigns;
    expect((await side()).map((x) => x.campaignId)).toEqual([c.campaignId]);
    const path = `/v1/hub/campaigns/${c.campaignId}`;
    expect((await call(mia, 'PATCH', path, { end: true })).status).toBe(403);
    expect((await call<HubCampaign>(ravi, 'PATCH', path, { end: true })).body.state).toBe('over');
    expect(await side()).toEqual([]);
    expect((await idea(mia, 'Too late')).status).toBe(409);
    const over = (await call<HubCampaignList>(zoe, 'GET', '/v1/hub/campaigns?state=over')).body;
    expect(over.items).toHaveLength(1);
    expect(over.canCreate).toBe(false);
    // Deleting it leaves people's ideas where they are.
    const first = (
      await call<HubListPage<HubPost>>(zoe, 'GET', `/v1/hub/feed?view=latest&kind=idea`)
    ).body.items[0]!;
    expect((await call(ravi, 'DELETE', path)).status).toBe(204);
    const kept = (await call<HubPost>(zoe, 'GET', `/v1/hub/posts/${first.postId}`)).body;
    expect(kept.idea).toMatchObject({ campaign: null, canVote: false });
  });
});

describe('the library', () => {
  const add = (s: Session, body: Record<string, unknown>) =>
    call<HubLibraryItem>(s, 'POST', '/v1/hub/library', {
      clientId: uuidv7(),
      channelId: secretId,
      kind: 'link',
      title: 'Travel policy',
      source: { type: 'link', url: 'https://example.com/travel' },
      ...body,
    });
  const list = async (s: Session, q = '') =>
    (await call<HubLibraryPage>(s, 'GET', `/v1/hub/library?${q}`)).body;

  it('belongs to its channel, and only its readers find it', async () => {
    const r = await add(mia, { kind: 'policy', tags: ['#Travel'] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ tags: ['travel'], can: { edit: true, pin: false } });
    expect((await add(zoe, {})).status).toBe(404);
    expect((await add(mia, { channelId })).status).toBe(403); // only admins post there
    expect((await add(mia, { source: { type: 'link', url: 'javascript:alert(1)' } })).status).toBe(
      400,
    );
    expect((await list(zoe)).items).toEqual([]);
    expect((await list(mia, 'q=travel&kind=policy')).items).toHaveLength(1);
    const found = async (s: Session) =>
      (await call<HubSearchResult>(s, 'GET', '/v1/hub/search?q=travel')).body.library?.items.length;
    expect(await found(mia)).toBe(1);
    expect(await found(zoe)).toBe(0);
  });

  it('is changed by who added it, pinned and cleaned up by who runs the channel', async () => {
    const mine = (await add(mia, { title: 'Office map' })).body;
    const path = `/v1/hub/library/${mine.itemId}`;
    expect((await call(mia, 'PATCH', path, { pinned: true })).status).toBe(403);
    expect((await call(zoe, 'PATCH', path, { title: 'X' })).status).toBe(404);
    const ravis = (await add(ravi, { title: 'Plan' })).body;
    expect((await call(mia, 'DELETE', `/v1/hub/library/${ravis.itemId}`)).status).toBe(403);
    expect((await call<HubLibraryItem>(ravi, 'PATCH', path, { pinned: true })).body.pinned).toBe(
      true,
    );
    expect((await list(mia)).items[0]!.itemId).toBe(mine.itemId);
    expect((await call(ravi, 'DELETE', path)).status).toBe(204);
  });

  it('keeps the rules of recordings', async () => {
    const recordId = newId();
    const now = new Date();
    await db().call_records.insertOne({
      _id: recordId,
      callId: newId(),
      conversationId: secretId,
      title: 'Planning call',
      media: 'video',
      engine: 'livekit',
      callStartedAt: now,
      callEndedAt: now,
      participants: [{ userId: ravi.user.userId, name: 'Ravi Kumar' }],
      viewerIds: [ravi.user.userId],
      session: null,
      files: [{ fileId: 'f1', kind: 'video', hidden: false, status: 'ready' }],
      speakerTurns: [],
      wantsTranscript: false,
      recordedBy: ravi.user.userId,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    } as never);
    const pick = async (s: Session) =>
      (
        await call<HubLibraryRecording[]>(
          s,
          'GET',
          `/v1/hub/library/recordings?channelId=${secretId}`,
        )
      ).body;
    expect((await pick(ravi)).map((r) => r.recordId)).toEqual([recordId]);
    const source = { type: 'recording', recordId };
    const r = await add(ravi, { kind: 'recording', title: 'Planning call', source });
    expect(r.body.source).toMatchObject({ open: true });
    expect(await pick(ravi)).toEqual([]);
    const mias = (await list(mia, 'kind=recording')).items[0]!;
    const allowed = (await call(mia, 'GET', `/v1/call-records/${recordId}`)).status === 200;
    expect(mias.source).toMatchObject({ open: allowed });
  });
});
