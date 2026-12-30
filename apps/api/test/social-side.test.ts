import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Conversation,
  type Session,
  type SocialSideStatus,
} from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Work and Social mode, and Clear chat (docs/messaging.md). */
let h: Harness;
let priya: Session; // Acme owner
let ravi: Session; // connected with Priya
let sam: Session; // same organization, not connected with anyone
let tara: Session; // connected with Ravi only
let priyaNet: Session;
let raviNet: Session;
let samNet: Session;
let taraNet: Session;
let dm: Conversation;
let group: Conversation;

const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });

async function link(s: Session) {
  const r = await as<Session>(s, 'POST', '/v1/network/link', { device: device() });
  if (r.status !== 200) throw new Error(`link ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}
async function connect(a: Session, b: Session) {
  const req = await as<{ requestId: string }>(a, 'POST', '/v1/network/requests', {
    clientActionId: uuidv7(),
    toUserId: b.user.userId,
    circle: 'business',
    // No words: a greeting would open the chat when it is accepted (docs/ready-messages.md).
    message: '',
  });
  const ok = await as(b, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    clientActionId: uuidv7(),
    accept: true,
    circle: 'business',
  });
  expect(ok.status).toBe(200);
}
const send = (s: Session, conversationId: string, text: string) =>
  as<{ message: { messageId: string } }>(
    s,
    'POST',
    `/v1/conversations/${conversationId}/messages`,
    {
      clientMessageId: uuidv7(),
      content: { text, mentions: [] },
    },
  );
const texts = async (s: Session, conversationId: string) => {
  const r = await as<{ messages: { content: { text: string } }[] }>(
    s,
    'GET',
    `/v1/conversations/${conversationId}/messages`,
  );
  return { status: r.status, text: JSON.stringify(r.body) };
};
const status = (s: Session, id: string) =>
  as<SocialSideStatus>(s, 'GET', `/v1/network/social-side/${id}`);
const open = (s: Session, id: string) =>
  as<Conversation>(s, 'POST', '/v1/network/social-side', { workConversationId: id });

beforeAll(async () => {
  h = await startHarness();
  const acme = await registerTenant(h, 'Acme Research');
  priya = acme.session;
  // A long name used to give a handle ending in a dot, which failed linking with a 500.
  ravi = await inviteAndLogin(h, priya, acme.slug, 'Ravi Venkataraghavan Subramaniam');
  sam = await inviteAndLogin(h, priya, acme.slug, 'Sam Stone');
  tara = await inviteAndLogin(h, priya, acme.slug, 'Tara Mehta');
  [priyaNet, raviNet, samNet, taraNet] = [
    await link(priya),
    await link(ravi),
    await link(sam),
    await link(tara),
  ];
  await connect(priyaNet, raviNet);
  await connect(raviNet, taraNet);
  dm = (
    await as<Conversation>(priya, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [ravi.user.userId],
    })
  ).body;
  group = (
    await as<Conversation>(priya, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Launch',
      memberIds: [ravi.user.userId, sam.user.userId, tara.user.userId],
    })
  ).body;
}, 90_000);
afterAll(async () => {
  await h?.close();
});

describe('Social side of a direct chat', () => {
  let social: Conversation;

  it('says which colleagues are connected', async () => {
    const r = await as<{ colleagues: { workUserId: string; connected: boolean }[] }>(
      priyaNet,
      'GET',
      '/v1/network/colleagues',
    );
    const by = Object.fromEntries(r.body.colleagues.map((c) => [c.workUserId, c.connected]));
    expect(by).toEqual({
      [ravi.user.userId]: true,
      [sam.user.userId]: false,
      [tara.user.userId]: false,
    });
  });

  it('opens one separate chat for both people', async () => {
    expect((await status(priyaNet, dm.conversationId)).body).toMatchObject({
      available: true,
      conversationId: null,
    });
    const a = await open(priyaNet, dm.conversationId);
    expect(a.status).toBe(200);
    social = a.body;
    expect(social.kind).toBe('dm');
    expect(social.tenantId).not.toBe(dm.tenantId);
    expect((await open(raviNet, dm.conversationId)).body.conversationId).toBe(
      social.conversationId,
    );
  });

  it('keeps the two histories apart', async () => {
    expect((await send(priya, dm.conversationId, 'work words')).status).toBeLessThan(300);
    expect((await send(priyaNet, social.conversationId, 'social words')).status).toBeLessThan(300);
    const work = await texts(ravi, dm.conversationId);
    const soc = await texts(raviNet, social.conversationId);
    expect(work.text).toContain('work words');
    expect(work.text).not.toContain('social words');
    expect(soc.text).toContain('social words');
    expect(soc.text).not.toContain('work words');
  });

  it('is out of reach of the organization owner and its admins', async () => {
    // Priya owns Acme; even that work session can't open the Social chat, and it isn't audited.
    expect((await texts(priya, social.conversationId)).status).toBe(404);
    expect((await as(priya, 'GET', `/v1/conversations/${social.conversationId}`)).status).toBe(404);
    const audit = await as(priya, 'GET', '/v1/admin/audit');
    expect(audit.status).toBe(200);
    expect(JSON.stringify(audit.body)).not.toContain(social.conversationId);
  });

  it('refuses people who are not connected, not in the chat, or in the work account', async () => {
    const other = (
      await as<Conversation>(priya, 'POST', '/v1/conversations', {
        kind: 'dm',
        memberIds: [sam.user.userId],
      })
    ).body;
    expect((await status(priyaNet, other.conversationId)).body).toMatchObject({
      available: false,
      reason: 'not_connected',
    });
    expect((await open(priyaNet, other.conversationId)).status).toBe(403);
    expect((await open(samNet, dm.conversationId)).status).toBe(404);
    expect((await open(priya, dm.conversationId)).status).toBe(403);
  });
});

describe('Social side of a group', () => {
  let social: Conversation;

  it('starts with the people you are connected with', async () => {
    expect((await status(priyaNet, group.conversationId)).body).toMatchObject({
      available: true,
      people: 1,
    });
    const r = await open(priyaNet, group.conversationId);
    social = r.body;
    expect(social).toMatchObject({
      kind: 'group',
      name: 'Launch',
      socialOf: { conversationId: group.conversationId },
    });
    expect([...social.memberIds].sort()).toEqual(
      [priyaNet.user.userId, raviNet.user.userId].sort(),
    );
    expect((await send(raviNet, social.conversationId, 'fun')).status).toBeLessThan(300);
  });

  it('lets a group member join when connected with someone inside, and nobody else', async () => {
    const t = await open(taraNet, group.conversationId);
    expect(t.status).toBe(200);
    expect(t.body.conversationId).toBe(social.conversationId);
    expect(t.body.memberIds).toContain(taraNet.user.userId);
    expect((await status(samNet, group.conversationId)).body.available).toBe(false);
    expect((await open(samNet, group.conversationId)).status).toBe(403);
    expect((await texts(samNet, social.conversationId)).status).toBe(404);
  });

  it('has no invite link and no adding from outside', async () => {
    const path = `/v1/conversations/${social.conversationId}`;
    expect((await as(priyaNet, 'POST', `${path}/invite`, {})).status).toBe(400);
    expect(
      (await as(priyaNet, 'POST', `${path}/members`, { userIds: [samNet.user.userId] })).status,
    ).toBe(403);
  });

  it('two people starting it at once share one group', async () => {
    const g = (
      await as<Conversation>(priya, 'POST', '/v1/conversations', {
        kind: 'group',
        name: 'Race',
        memberIds: [ravi.user.userId],
      })
    ).body;
    const [a, b] = await Promise.all([
      open(priyaNet, g.conversationId),
      open(raviNet, g.conversationId),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.body.conversationId).toBe(b.body.conversationId);
  });

  it('closes a Social group everyone left, so nobody walks into its old messages', async () => {
    const g = (
      await as<Conversation>(priya, 'POST', '/v1/conversations', {
        kind: 'group',
        name: 'Left',
        memberIds: [ravi.user.userId],
      })
    ).body;
    const first = (await open(priyaNet, g.conversationId)).body.conversationId;
    for (const s of [priyaNet, raviNet])
      expect(
        (await as(s, 'DELETE', `/v1/conversations/${first}/members/${s.user.userId}`)).status,
      ).toBeLessThan(300);
    const mongo = await new MongoClient(h.mongoUrl).connect();
    await mongo
      .db(h.dbName)
      .collection<{ _id: string }>('conversations')
      .updateOne({ _id: first }, { $set: { createdAt: new Date(Date.now() - 60_000) } });
    await mongo.close();
    const again = await open(raviNet, g.conversationId);
    expect(again.status).toBe(200);
    expect(again.body.conversationId).not.toBe(first);
  });

  it('keeps your Social history reachable after you disconnect', async () => {
    const r = await as(priyaNet, 'DELETE', `/v1/network/connections/${raviNet.user.userId}`);
    expect(r.status).toBeLessThan(300);
    const s = await status(priyaNet, dm.conversationId);
    expect(s.body.available).toBe(true);
    expect(s.body.conversationId).toBeTruthy();
  });
});

describe('Clear chat', () => {
  it('clears only my copy, keeps the chat in my list, and can be undone', async () => {
    await send(ravi, dm.conversationId, 'before the clear');
    const r = await as<Conversation>(priya, 'POST', `/v1/conversations/${dm.conversationId}/clear`);
    expect(r.status).toBe(200);
    expect(r.body.myClearedThrough).toBeGreaterThan(0);
    expect(r.body.myDeletedAt ?? null).toBeNull();
    // Ravi still has everything, and nothing says it was cleared.
    expect((await texts(ravi, dm.conversationId)).text).toContain('before the clear');
    const again = await as<Conversation>(
      priya,
      'POST',
      `/v1/conversations/${dm.conversationId}/clear`,
    );
    expect(again.body.myClearedThrough).toBe(r.body.myClearedThrough);
    const list = await as<{ items: { id: string; type: string }[] }>(
      priya,
      'GET',
      '/v1/recently-deleted',
    );
    expect(list.body.items).toContainEqual(
      expect.objectContaining({ id: dm.conversationId, type: 'chat' }),
    );
    const back = await as<{ conversations: Conversation[] }>(
      priya,
      'POST',
      '/v1/recently-deleted/restore',
      { items: [{ type: 'chat', id: dm.conversationId }] },
    );
    expect(back.body.conversations[0]?.myClearedThrough ?? 0).toBe(0);
  });

  it('is refused for a chat you are not in', async () => {
    const r = await as(sam, 'POST', `/v1/conversations/${dm.conversationId}/clear`);
    expect(r.status).toBe(404);
  });
});
