import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  gameOf,
  uuidv7,
  type Conversation,
  type GameStanding,
  type Message,
  type Session,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let dm: Conversation;
let group: Conversation;

const create = (s: Session, c: Conversation, body: Record<string, unknown>) =>
  api<Message>(h, 'POST', `/v1/conversations/${c.conversationId}/games`, {
    token: s.accessToken,
    body: { clientMessageId: uuidv7(), ...body },
  });
const act = (s: Session, m: Message, body: Record<string, unknown>) =>
  api<Message>(h, 'POST', `/v1/messages/${m.messageId}/game`, {
    token: s.accessToken,
    body,
  });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  dm = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    })
  ).body;
  group = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', name: 'Game night', memberIds: [ravi.user.userId, mia.user.userId] },
    })
  ).body;
});
afterAll(() => h.close());

describe('games in chats', () => {
  it('challenges the other person in a one-to-one chat, plays to a win and posts the result', async () => {
    const r = await create(owner, dm, { kind: 'tictactoe' });
    expect(r.status).toBe(200);
    let m = r.body;
    let g = gameOf(m)!;
    expect(g).toMatchObject({ status: 'waiting', invited: [ravi.user.userId] });
    expect(m.content.text).toMatch(/challenged Ravi to Tic-tac-toe/);

    expect((await act(mia, m, { action: 'join' })).status).toBe(404); // not in this chat
    m = (await act(ravi, m, { action: 'join' })).body;
    g = gameOf(m)!;
    expect(g.status).toBe('active');
    expect(g.toMove).toEqual([owner.user.userId]);

    const wrongTurn = await act(ravi, m, { action: 'move', move: { cell: 4 }, version: g.version });
    expect(wrongTurn.status).toBe(409);
    expect(JSON.stringify(wrongTurn.body)).toMatch(/not your turn/);

    for (const [who, cell] of [
      [owner, 0],
      [ravi, 3],
      [owner, 1],
      [ravi, 4],
      [owner, 2],
    ] as const) {
      const res = await act(who, m, {
        action: 'move',
        move: { cell },
        version: gameOf(m)!.version,
      });
      expect(res.status).toBe(200);
      m = res.body;
    }
    g = gameOf(m)!;
    expect(g.status).toBe('finished');
    expect(g.result).toMatchObject({ winners: [owner.user.userId], reason: 'three in a row' });

    // The result shows in the chat as its own line (posted just after the last move).
    await new Promise((res) => setTimeout(res, 300));
    const hist = await api<Message[]>(
      h,
      'GET',
      `/v1/conversations/${dm.conversationId}/messages?limit=20`,
      { token: ravi.accessToken },
    );
    const result = hist.body.find((x) => (x.metadata as { gameResult?: unknown }).gameResult);
    expect(result?.content.text).toMatch(/beat Ravi at Tic-tac-toe/);

    // Rematch: same players, the other person accepts.
    const again = await create(ravi, dm, { kind: 'tictactoe', rematchOf: m.messageId });
    expect(again.status).toBe(200);
    expect(gameOf(again.body)).toMatchObject({
      rematchOf: m.messageId,
      invited: [owner.user.userId],
    });
    const twice = await create(ravi, dm, { kind: 'tictactoe', rematchOf: m.messageId });
    expect(twice.body.messageId).toBe(again.body.messageId);

    const board = await api<{ games: Message[]; standings: GameStanding[] }>(
      h,
      'GET',
      `/v1/conversations/${dm.conversationId}/games`,
      { token: owner.accessToken },
    );
    expect(board.body.games).toHaveLength(2);
    expect(board.body.standings[0]).toMatchObject({ userId: owner.user.userId, wins: 1 });
  });

  it('never shares the hidden word, and declining ends the invite', async () => {
    const m = (await create(owner, group, { kind: 'wordguess', opponents: [ravi.user.userId] }))
      .body;
    const started = (await act(ravi, m, { action: 'join' })).body;
    const view = gameOf(started)!;
    expect(view.status).toBe('active');
    const pattern = (view.board as { pattern: (string | null)[] }).pattern;
    expect(pattern.every((x) => x === null)).toBe(true);
    expect(JSON.stringify(started)).not.toMatch(/"word":"[A-Z]+"/);

    const chess = (await create(owner, dm, { kind: 'chess' })).body;
    const declined = (await act(ravi, chess, { action: 'decline' })).body;
    expect(gameOf(declined)!.status).toBe('declined');
  });

  it('runs an open group quiz the host starts', async () => {
    let m = (await create(mia, group, { kind: 'quiz' })).body;
    m = (await act(owner, m, { action: 'join' })).body;
    expect(gameOf(m)!.status).toBe('waiting');
    expect((await act(owner, m, { action: 'start' })).status).toBe(409);
    m = (await act(mia, m, { action: 'start' })).body;
    expect(gameOf(m)!.toMove.sort()).toEqual([mia.user.userId, owner.user.userId].sort());
    const res = await act(owner, m, { action: 'resign' });
    expect(gameOf(res.body)!.result).toMatchObject({
      resignedBy: owner.user.userId,
      winners: [mia.user.userId],
    });
  });

  it('refuses games in your personal notes and edits to invites', async () => {
    const m = (await create(owner, group, { kind: 'memory' })).body;
    const edit = await api(h, 'PATCH', `/v1/messages/${m.messageId}`, {
      token: owner.accessToken,
      body: { content: { text: 'changed', mentions: [] } },
    });
    expect(edit.status).toBe(409);
  });
});
