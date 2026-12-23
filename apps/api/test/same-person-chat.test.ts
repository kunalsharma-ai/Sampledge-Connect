import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidv7, type Conversation, type Session } from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * One chat per person (docs/unified-app.md): colleagues reached through SampConnect Network
 * are messaged in their work chat, so the same person never has an Internal and an External
 * chat. People outside the organization still get Network chats.
 */
let h: Harness;
let priya: Session; // Acme owner (work)
let priyaNet: Session;
let ravi: Session; // Acme member (work)
let raviNet: Session;
let gloriaNet: Session; // Globex owner, outside Acme

async function link(s: Session) {
  const r = await api<Session>(h, 'POST', '/v1/network/link', {
    token: s.accessToken,
    body: { device: device() },
  });
  if (r.status !== 200) throw new Error(`link ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}

async function connectPair(a: Session, b: Session) {
  const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
    token: a.accessToken,
    body: { clientActionId: uuidv7(), toUserId: b.user.userId, circle: 'business', message: 'Hi' },
  });
  expect(req.status).toBe(201);
  const ok = await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    token: b.accessToken,
    body: { clientActionId: uuidv7(), accept: true, circle: 'business' },
  });
  expect(ok.status).toBe(200);
}

beforeAll(async () => {
  h = await startHarness();
  const acme = await registerTenant(h, 'Acme Research');
  const globex = await registerTenant(h, 'Globex Panels');
  priya = acme.session;
  ravi = await inviteAndLogin(h, priya, acme.slug, 'Ravi Kumar');
  priyaNet = await link(priya);
  raviNet = await link(ravi);
  gloriaNet = await link(globex.session);
  await connectPair(priyaNet, raviNet);
  await connectPair(priyaNet, gloriaNet);
}, 60_000);

afterAll(async () => {
  await h?.close();
});

describe('one chat per person', () => {
  it('lists colleagues with their work user id', async () => {
    const r = await api<{ colleagues: { userId: string; workUserId: string }[] }>(
      h,
      'GET',
      '/v1/network/colleagues',
      { token: priyaNet.accessToken },
    );
    expect(r.body.colleagues).toEqual([
      { userId: raviNet.user.userId, workUserId: ravi.user.userId, connected: true },
    ]);
  });

  it('turns away a Network DM with a colleague and points to the work chat', async () => {
    const r = await api<{
      error: { code: string; details: { reason: string; workUserId: string } };
    }>(h, 'POST', '/v1/conversations', {
      token: priyaNet.accessToken,
      body: { kind: 'dm', memberIds: [raviNet.user.userId] },
    });
    expect(r.status).toBe(409);
    expect(r.body.error.details).toEqual({ reason: 'colleague', workUserId: ravi.user.userId });
    // The work chat is where they talk.
    const work = await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: priya.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    });
    expect(work.status).toBe(201);
  });

  it('still lets you message people outside your organization in Network', async () => {
    const r = await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: priyaNet.accessToken,
      body: { kind: 'dm', memberIds: [gloriaNet.user.userId] },
    });
    expect(r.status).toBe(201);
    expect(r.body.kind).toBe('dm');
  });
});
