import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type GameShare,
  type GameShareCard,
  type RoomView,
  type Session,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let roomId: string;
const call = <T>(s: Session | null, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s?.accessToken, body });
const share = (s: Session, body: object) =>
  call<GameShare & { error?: { message: string } }>(s, 'POST', '/v1/games/shares', body);

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  // Ravi beats the owner at tic-tac-toe.
  const room = (
    await call<RoomView>(ravi, 'POST', '/v1/games/rooms', {
      clientId: uuidv7(),
      game: 'tictactoe',
      mode: 'two',
      invite: [owner.user.userId],
    })
  ).body;
  roomId = room.roomId;
  const act = (s: Session, body: object) =>
    call<RoomView>(s, 'POST', `/v1/games/rooms/${roomId}/actions`, body);
  let r = (await act(owner, { action: 'join' })).body;
  if (r.status === 'lobby') r = (await act(ravi, { action: 'start' })).body;
  await act(owner, { action: 'leave' });
});
afterAll(() => h?.close());

describe('sharing scores outside', () => {
  it('shares only a verified result, with a player name and nothing about the workspace', async () => {
    await expect
      .poll(async () => (await share(ravi, { kind: 'result', ref: roomId })).status)
      .toBe(201);
    const s = (await share(ravi, { kind: 'result', ref: roomId })).body;
    expect(s.card).toMatchObject({ kind: 'result', name: 'Ravi' });
    expect(s.card.headline).toMatch(/^Won/);
    const code = s.url.split('/share/')[1]!;
    const seen = await call<GameShareCard>(null, 'GET', `/v1/game-share/${code}`);
    expect(seen.body).toEqual(s.card);
    const text = JSON.stringify(seen.body);
    for (const secret of ['Kumar', 'Acme', '@', 'Priya', ravi.user.userId, roomId])
      expect(text).not.toContain(secret);
    // Without a name it is a different link.
    const anon = (await share(ravi, { kind: 'result', ref: roomId, showName: false })).body;
    expect(anon.card.name).toBeNull();
    expect(anon.code).not.toBe(s.code);
    // Someone else's result, or an unearned badge or certificate, can't be shared.
    expect((await share(ravi, { kind: 'result', ref: 'nope' })).status).toBe(404);
    expect((await share(owner, { kind: 'certificate', ref: 'tictactoe' })).status).toBe(409);
    expect((await share(owner, { kind: 'achievement', ref: 'marathon' })).status).toBe(404);
    expect((await share(ravi, { kind: 'certificate', ref: 'tictactoe' })).body.card).toMatchObject({
      headline: 'Won the game',
    });
    expect((await share(ravi, { kind: 'record' })).body.card.headline).toBe('1 win in 1 game');
    expect((await share(ravi, { kind: 'streak' })).status).toBe(409);
  });

  it('closes a link for everyone when its owner does, or when sharing is switched off', async () => {
    const list = (await call<GameShare[]>(ravi, 'GET', '/v1/games/shares')).body;
    expect(list).toHaveLength(4);
    const [a, b] = list;
    await call(owner, 'DELETE', `/v1/games/shares/${a!.code}`); // not theirs: nothing happens
    expect((await call(null, 'GET', `/v1/game-share/${a!.code}`)).status).toBe(200);
    await call(ravi, 'DELETE', `/v1/games/shares/${a!.code}`);
    expect((await call(null, 'GET', `/v1/game-share/${a!.code}`)).status).toBe(404);
    await call(owner, 'PUT', '/v1/games/admin/settings', { sharing: false });
    expect((await call(null, 'GET', `/v1/game-share/${b!.code}`)).status).toBe(404);
    expect((await share(ravi, { kind: 'record' })).status).toBe(403);
  });
});
