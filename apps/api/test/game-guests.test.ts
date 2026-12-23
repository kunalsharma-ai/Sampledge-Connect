import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type GuestInvite,
  type GuestJoined,
  type GuestLinkInfo,
  type GuestRoomView,
  type MyGames,
  type RoomView,
  type Session,
  type SoloSession,
} from '@sampledge/contracts';
import { GamesHubService } from '../src/games-hub/games-hub.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
const call = <T>(s: Session | null, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s?.accessToken, body });
const make = async (extra: object) =>
  (
    await call<RoomView>(owner, 'POST', '/v1/games/rooms', {
      clientId: uuidv7(),
      game: 'ludo',
      mode: 'group',
      ...extra,
    })
  ).body;
const linkFor = async (roomId: string, body: object = {}) =>
  (await call<GuestLinkInfo>(owner, 'POST', `/v1/games/rooms/${roomId}/guest-link`, body)).body;
const tokenOf = (l: GuestLinkInfo) => l.url.split('/g/')[1]!;
const joinAs = (token: string, name: string) =>
  call<GuestJoined>(null, 'POST', `/v1/game-guest/${token}/join`, { name });
const act = (s: Session, roomId: string, body: object) =>
  call<RoomView>(s, 'POST', `/v1/games/rooms/${roomId}/actions`, body);

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
});
afterAll(() => h?.close());

describe('guest links', () => {
  it('lets a friend without an account into that one room and nowhere else', async () => {
    const room = await make({ guests: true });
    // Only the host gets a link.
    expect((await call(ravi, 'POST', `/v1/games/rooms/${room.roomId}/guest-link`, {})).status).toBe(404); // prettier-ignore
    const link = await linkFor(room.roomId);
    // Asking again gives the same link.
    expect((await linkFor(room.roomId)).url).toBe(link.url);
    const token = tokenOf(link);
    const seen = (await call<GuestInvite>(null, 'GET', `/v1/game-guest/${token}`)).body;
    expect(seen).toMatchObject({ game: 'ludo', state: 'open', joined: 1, max: 4 });
    // A changed link opens nothing.
    const wrong = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A');
    expect((await call(null, 'GET', `/v1/game-guest/${wrong}`)).status).toBe(404);

    expect((await joinAs(token, 'x')).status).toBe(400);
    const asha = (await joinAs(token, 'Asha')).body;
    expect((await joinAs(token, 'asha')).status).toBe(409);
    expect(asha.room.names[asha.room.me]).toBe('Asha (guest)');
    // Nothing private: no titles, emails or who was asked.
    expect(JSON.stringify(asha.room)).not.toMatch(/@|invitedBy":"/);
    // The guest's key isn't a session.
    expect((await call({ accessToken: asha.key } as Session, 'GET', '/v1/games/hub')).status).toBe(401); // prettier-ignore

    // Guests can't host.
    const path = `/v1/game-guest/play/${asha.key}`;
    expect((await call(null, 'POST', `${path}/actions`, { action: 'start' })).status).toBe(400);
    const started = (await act(owner, room.roomId, { action: 'start' })).body;
    expect(started.status).toBe('active');
    expect(started.members.find((m) => m.kind === 'guest')?.name).toBe('Asha');
    // The link stops at the start: nobody new gets in.
    expect((await joinAs(token, 'Late')).status).toBe(409);

    // Chat goes both ways.
    await call(null, 'POST', `${path}/chat`, { text: 'Hi all' });
    const said = await call<RoomView>(owner, 'POST', `/v1/games/rooms/${room.roomId}/guest-chat`, { text: 'Welcome!' }); // prettier-ignore
    expect(said.body.guestChat?.map((m) => m.text)).toEqual(['Hi all', 'Welcome!']);

    // They play by the same rules: not on someone else's turn, then on their own.
    expect((await call(null, 'POST', `${path}/actions`, { action: 'move', move: { roll: true } })).status).toBe(409); // prettier-ignore
    let v = started;
    while (v.toMove[0] === owner.user.userId)
      v = (await act(owner, room.roomId, { action: 'move', move: v.board && (v.board as { dice: number | null }).dice ? { token: 0 } : { roll: true } })).body; // prettier-ignore
    const moved = await call<GuestRoomView>(null, 'POST', `${path}/actions`, { action: 'move', move: { roll: true } }); // prettier-ignore
    expect(moved.status).toBe(200);
    // Chat survives moves, and "nothing new" is one small answer.
    expect(moved.body.guestChat).toHaveLength(2);
    const first = (await call<{ mark?: string }>(null, 'GET', `${path}?known=none`)).body;
    expect(first).toHaveProperty('names');

    // Removed: out at once.
    await act(owner, room.roomId, { action: 'remove', userId: asha.room.me });
    expect((await call(null, 'GET', path)).status).toBe(403);
    // A guest never gets a score row, and the host's game against guests only counts as one
    // against the computer.
    await expect
      .poll(async () => {
        const t = h.app.get(TenantDb).for(owner.tenant.tenantId);
        const rows = await t.game_scores.find({ sourceId: room.roomId }).toArray();
        return rows.map((r) => [r.userId, r.mode, r.difficulty]);
      })
      .toEqual([[owner.user.userId, 'computer', 'beginner']]);
  });

  it('expires, renews and switches off', async () => {
    const room = await make({ guests: true });
    const a = await linkFor(room.roomId, { hours: 1 });
    const b = await linkFor(room.roomId, { hours: 1, renew: true });
    expect(b.url).not.toBe(a.url);
    expect((await call(null, 'GET', `/v1/game-guest/${tokenOf(a)}`)).status).toBe(404);
    expect((await call(null, 'GET', `/v1/game-guest/${tokenOf(b)}`)).status).toBe(200);
    const t = h.app.get(TenantDb).for(owner.tenant.tenantId);
    await t.game_rooms.updateOne({ _id: room.roomId }, { $set: { 'guestLink.expiresAt': Date.now() - 1 } } as never); // prettier-ignore
    expect((await call(null, 'GET', `/v1/game-guest/${tokenOf(b)}`)).status).toBe(404);
    const c = await linkFor(room.roomId);
    expect((await call(owner, 'DELETE', `/v1/games/rooms/${room.roomId}/guest-link`)).status).toBe(200); // prettier-ignore
    expect((await call(null, 'GET', `/v1/game-guest/${tokenOf(c)}`)).status).toBe(404);
    // The owner's switch closes every link.
    const d = await linkFor(room.roomId);
    await call(owner, 'PUT', '/v1/games/admin/settings', { guestLinks: false });
    expect((await call(null, 'GET', `/v1/game-guest/${tokenOf(d)}`)).status).toBe(404);
    expect((await call(owner, 'POST', `/v1/games/rooms/${room.roomId}/guest-link`, {})).status).toBe(403); // prettier-ignore
    await call(owner, 'PUT', '/v1/games/admin/settings', { guestLinks: true });
  });

  it('takes a guest along to the rematch', async () => {
    const room = await make({ game: 'tictactoe', mode: 'two', guests: true });
    const guest = (await joinAs(tokenOf(await linkFor(room.roomId)), 'Noor')).body;
    // Two players: it starts when the guest comes in.
    expect(guest.room.status).toBe('active');
    await act(owner, room.roomId, { action: 'leave' });
    // The host left, so ask from a finished game.
    const next = (await act(owner, room.roomId, { action: 'rematch' })).body;
    expect(next.status).toBe('active');
    const old = (await call<GuestRoomView>(null, 'GET', `/v1/game-guest/play/${guest.key}`)).body;
    expect(old.nextRoomId).toBe(next.roomId);
    const key = [next.roomId, ...guest.key.split('.').slice(1)].join('.');
    const there = await call<GuestRoomView>(null, 'GET', `/v1/game-guest/play/${key}`);
    expect(there.body.roomId).toBe(next.roomId);
  });
});

describe('computers in rooms', () => {
  it('fill seats and play by themselves', async () => {
    const room = await make({ computers: 2, settings: { difficulty: 'hard' } });
    expect(room.members.filter((m) => m.kind === 'computer')).toHaveLength(2);
    let v = (await act(owner, room.roomId, { action: 'computer' })).body;
    expect(v.members.filter((m) => m.status === 'joined')).toHaveLength(4);
    expect((await act(owner, room.roomId, { action: 'computer' })).status).toBe(409);
    v = (await act(owner, room.roomId, { action: 'start' })).body;
    for (let k = 0; k < 40 && v.toMove[0] === owner.user.userId; k++) {
      const { dice, tokens } = v.board as { dice: number | null; tokens: number[][] };
      const token = tokens[0]!.findIndex((p) => (p < 0 ? dice === 6 : p + dice! <= 56));
      v = (await act(owner, room.roomId, { action: 'move', move: dice ? { token } : { roll: true } })).body; // prettier-ignore
    }
    expect(v.deadlineAt).toBeGreaterThan(Date.now());
    // Not before its time; then the sweep (or any player's page) lets it move.
    const before = v.moves;
    v = (await act(owner, room.roomId, { action: 'tick' })).body;
    expect(v.moves).toBe(before);
    await h.app.get(GamesHubService).sweep(Date.now() + 5000);
    await new Promise((r) => setTimeout(r, 1200));
    v = (await act(owner, room.roomId, { action: 'tick' })).body;
    expect(v.moves).toBeGreaterThan(before);
  });
  it('sit at a table of four in a game on the device', async () => {
    const start = (computers: number, game = 'ludo') =>
      call<SoloSession>(owner, 'POST', '/v1/games/solo', {
        clientId: uuidv7(),
        game,
        mode: 'computer',
        computers,
      });
    expect((await start(3)).body.rules).toBe('vs:ludo/4');
    expect((await start(1)).body.rules).toBe('vs:ludo');
    expect((await start(3, 'chess')).status).toBe(400);
    expect((await call<MyGames>(owner, 'GET', '/v1/games/me')).status).toBe(200);
  });
});
