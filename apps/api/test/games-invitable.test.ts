import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidv7, type InvitablePeople, type RoomView, type Session } from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Who you can invite to games (docs/games-hub.md → "Who you can invite"). */
let h: Harness;
const act = () => ({ clientActionId: uuidv7() });
const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const room = (s: Session, invite: string[]) =>
  call<RoomView>(s, 'POST', '/v1/games/rooms', {
    clientId: uuidv7(),
    game: 'tictactoe',
    mode: 'two',
    invite,
  });
const ids = async (s: Session, q = '') =>
  (await call<InvitablePeople>(s, 'GET', `/v1/games/invitable${q ? `?q=${q}` : ''}`)).body;

async function link(s: Session) {
  const r = await call<Session>(s, 'POST', '/v1/network/link', { device: device() });
  if (r.status !== 200) throw new Error(`link ${r.status}`);
  return r.body;
}

let acmeOwner: Session;
let ravi: Session;
let priyaNet: Session; // Acme owner in Network
let raviNet: Session; // colleague
let gloriaNet: Session; // other company, connected
let tomNet: Session; // other company, follows Priya
let zoeNet: Session; // other company, stranger

beforeAll(async () => {
  h = await startHarness();
  const acme = await registerTenant(h, 'Acme Games');
  acmeOwner = acme.session;
  ravi = await inviteAndLogin(h, acmeOwner, acme.slug, 'Ravi Kumar');
  priyaNet = await link(acmeOwner);
  raviNet = await link(ravi);
  gloriaNet = await link((await registerTenant(h, 'Globex Games')).session);
  tomNet = await link((await registerTenant(h, 'Initech Games')).session);
  zoeNet = await link((await registerTenant(h, 'Umbrella Games')).session);
  const req = await call<{ requestId: string }>(gloriaNet, 'POST', '/v1/network/requests', {
    ...act(),
    toUserId: priyaNet.user.userId,
    circle: 'friends',
  });
  await call(priyaNet, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    ...act(),
    accept: true,
    circle: 'friends',
  });
  await call(tomNet, 'PUT', `/v1/network/follows/user/${priyaNet.user.userId}`);
}, 90_000);
afterAll(() => h?.close());

describe('who you can invite to games', () => {
  it('work account: active colleagues, and the server accepts exactly them', async () => {
    const w = await ids(acmeOwner);
    expect(w.account).toBe('work');
    expect(w.people.map((p) => [p.userId, p.reason])).toEqual([[ravi.user.userId, 'colleague']]);
    expect((await ids(acmeOwner, 'rav')).people).toHaveLength(1);
    expect((await ids(acmeOwner, 'zzz')).people).toHaveLength(0);
    expect((await room(acmeOwner, [ravi.user.userId])).status).toBe(200);
  });

  it('network: connections, colleagues and followers; strangers are refused', async () => {
    const n = await ids(priyaNet);
    expect(n.account).toBe('network');
    const by = new Map(n.people.map((p) => [p.userId, p.reason]));
    expect(by.get(gloriaNet.user.userId)).toBe('connection');
    expect(by.get(raviNet.user.userId)).toBe('colleague');
    expect(by.get(tomNet.user.userId)).toBe('follower');
    expect(by.has(zoeNet.user.userId)).toBe(false);
    // Search by @ID.
    const handle = n.people.find((p) => p.userId === gloriaNet.user.userId)!.handle!;
    expect((await ids(priyaNet, `@${handle}`)).people.map((p) => p.userId)).toContain(
      gloriaNet.user.userId,
    );
    for (const who of [gloriaNet, raviNet, tomNet])
      expect((await room(priyaNet, [who.user.userId])).status).toBe(200);
    expect((await room(priyaNet, [zoeNet.user.userId])).status).toBe(400);
  });

  it('blocked people and people with invites off drop out', async () => {
    await call(priyaNet, 'PUT', `/v1/network/blocks/${tomNet.user.userId}`);
    await call(raviNet, 'PUT', '/v1/games/me/prefs', { invites: 'nobody' });
    const n = await ids(priyaNet);
    expect(n.people.map((p) => p.userId)).not.toContain(tomNet.user.userId);
    expect(n.people.map((p) => p.userId)).not.toContain(raviNet.user.userId);
    expect(n.notTakingInvites).toBe(1);
    expect((await room(priyaNet, [tomNet.user.userId])).status).toBe(400);
    expect((await room(priyaNet, [raviNet.user.userId])).status).toBe(403);
  });
});
