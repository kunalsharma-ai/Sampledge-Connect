import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Conversation,
  type RoomChatInfo,
  type RoomView,
  type SendMessageAck,
  type Session,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Chat inside a multiplayer game (docs/games-hub.md → Chat inside a game). */
let h: Harness;
let owner: Session;
let ravi: Session;
let meera: Session;
let arjun: Session;
const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const act = (s: Session, r: RoomView, body: Record<string, unknown>) =>
  call<RoomView>(s, 'POST', `/v1/games/rooms/${r.roomId}/actions`, body);
const open = (s: Session, roomId: string) =>
  call<RoomChatInfo>(s, 'POST', `/v1/games/rooms/${roomId}/chat`);
const say = (s: Session, conversationId: string, text: string) =>
  call<SendMessageAck>(s, 'POST', `/v1/conversations/${conversationId}/messages`, {
    clientMessageId: uuidv7(),
    content: { text },
  });
const memberIds = async (s: Session, id: string) =>
  (await call<Conversation>(s, 'GET', `/v1/conversations/${id}`)).body.memberIds.sort();

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Room Chat Co');
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  meera = await inviteAndLogin(h, owner, t.slug, 'Meera Iyer');
  arjun = await inviteAndLogin(h, owner, t.slug, 'Arjun Rao');
}, 90_000);
afterAll(() => h?.close());

describe('chat inside a game room', () => {
  it('players share one room chat that follows who is in the room', async () => {
    let room = (
      await call<RoomView>(owner, 'POST', '/v1/games/rooms', {
        clientId: uuidv7(),
        game: 'wordchain',
        mode: 'group',
        invite: [ravi.user.userId, meera.user.userId],
      })
    ).body;
    expect(room.status).toBe('lobby');
    room = (await act(ravi, room, { action: 'join' })).body;

    // Invited but not joined yet: no chat. Strangers: not found.
    expect((await open(meera, room.roomId)).status).toBe(403);
    expect((await open(arjun, room.roomId)).status).toBe(404);

    const a = (await open(owner, room.roomId)).body;
    expect(a.teamConversationId).toBeNull();
    expect(a.players.map((p) => p.userId).sort()).toEqual(
      [owner.user.userId, ravi.user.userId].sort(),
    );
    const b = (await open(ravi, room.roomId)).body;
    expect(b.conversationId).toBe(a.conversationId);

    const conv = (await call<Conversation>(owner, 'GET', `/v1/conversations/${a.conversationId}`))
      .body;
    expect(conv.kind).toBe('channel_private');
    expect(conv.gameRoomId).toBe(room.roomId);
    expect(conv.myNotifyLevel).toBe('mentions');

    expect((await say(ravi, a.conversationId, 'Good luck! 🍀')).status).toBe(200);
    // Not a player: can't read or post.
    expect((await say(arjun, a.conversationId, 'hi')).status).toBe(404);

    // Meera joins: she is added to the chat without opening it. Ravi leaves: he is taken out.
    room = (await act(meera, room, { action: 'join' })).body;
    await new Promise((r) => setTimeout(r, 300));
    expect(await memberIds(owner, a.conversationId)).toEqual(
      [owner.user.userId, ravi.user.userId, meera.user.userId].sort(),
    );
    room = (await act(ravi, room, { action: 'leave' })).body;
    await new Promise((r) => setTimeout(r, 300));
    expect(await memberIds(owner, a.conversationId)).toEqual(
      [owner.user.userId, meera.user.userId].sort(),
    );
    expect((await say(ravi, a.conversationId, 'still here?')).status).toBe(404);

    // People can't be added to it by hand.
    expect(
      (
        await call(owner, 'POST', `/v1/conversations/${a.conversationId}/members`, {
          userIds: [arjun.user.userId],
        })
      ).status,
    ).toBeGreaterThanOrEqual(400);
    expect(await memberIds(owner, a.conversationId)).not.toContain(arjun.user.userId);
  });

  it('team games get a private chat per team, plus the room chat', async () => {
    let room = (
      await call<RoomView>(owner, 'POST', '/v1/games/rooms', {
        clientId: uuidv7(),
        game: 'teamquiz',
        mode: 'teams',
        invite: [ravi.user.userId, meera.user.userId, arjun.user.userId],
        teams: [0, 1, 1],
        hostTeam: 0,
      })
    ).body;
    for (const s of [ravi, meera, arjun]) room = (await act(s, room, { action: 'join' })).body;

    const o = (await open(owner, room.roomId)).body;
    const m = (await open(meera, room.roomId)).body;
    const ar = (await open(arjun, room.roomId)).body;
    expect(o.conversationId).toBe(m.conversationId);
    expect(o.team).toBe(0);
    expect(m.team).toBe(1);
    expect(m.teamConversationId).toBeTruthy();
    expect(ar.teamConversationId).toBe(m.teamConversationId);
    expect(o.teamConversationId).not.toBe(m.teamConversationId);
    expect(await memberIds(meera, m.teamConversationId!)).toEqual(
      [meera.user.userId, arjun.user.userId].sort(),
    );
    // The other team can't read our team chat.
    expect((await say(owner, m.teamConversationId!, 'peek')).status).toBe(404);

    // Arjun switches to team 0: team chats follow.
    room = (await act(owner, room, { action: 'team', userId: arjun.user.userId, team: 0 })).body;
    await new Promise((r) => setTimeout(r, 300));
    expect(await memberIds(meera, m.teamConversationId!)).toEqual([meera.user.userId]);
  });

  it('mute and report from inside the room', async () => {
    const room = (
      await call<RoomView>(owner, 'POST', '/v1/games/rooms', {
        clientId: uuidv7(),
        game: 'tictactoe',
        mode: 'two',
        invite: [ravi.user.userId],
      })
    ).body;
    await act(ravi, room, { action: 'join' });
    const info = (await open(owner, room.roomId)).body;
    const sent = (await say(ravi, info.conversationId, 'you are bad at this')).body;

    const muted = (
      await call<RoomChatInfo>(owner, 'PUT', `/v1/games/rooms/${room.roomId}/chat/mute`, {
        userId: ravi.user.userId,
        muted: true,
      })
    ).body;
    expect(muted.muted).toContain(ravi.user.userId);

    expect(
      (
        await call(ravi, 'POST', `/v1/games/rooms/${room.roomId}/chat/report`, {
          messageId: sent.message.messageId,
          reason: 'abuse',
        })
      ).status,
    ).toBe(400);
    const rep = await call(owner, 'POST', `/v1/games/rooms/${room.roomId}/chat/report`, {
      messageId: sent.message.messageId,
      reason: 'abuse',
    });
    expect(rep.status).toBe(200);
    const activity = (
      await call<{ reports: { roomId: string; userId: string | null }[] }>(
        owner,
        'GET',
        '/v1/games/admin/activity',
      )
    ).body;
    expect(activity.reports.some((r) => r.roomId === room.roomId)).toBe(true);
  });
});
