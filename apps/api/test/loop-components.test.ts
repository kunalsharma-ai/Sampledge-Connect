import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  loopOf,
  newLoopDraft,
  uuidv7,
  type Conversation,
  type LoopDraft,
  type LoopOp,
  type Message,
  type Notification,
  type Session,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';
import { LoopService } from '../src/loop/loop.service.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let outsider: Session;
let group: Conversation;

const send = (s: Session, c: Conversation, loop: LoopDraft, extra: Record<string, unknown> = {}) =>
  api<{ message: Message }>(h, 'POST', `/v1/conversations/${c.conversationId}/messages`, {
    token: s.accessToken,
    body: {
      conversationId: c.conversationId,
      clientMessageId: uuidv7(),
      content: { text: '' },
      loop,
      ...extra,
    },
  });
const ops = (s: Session, m: Message, list: LoopOp[], opId = uuidv7()) =>
  api<Message & { details?: { loopConflict?: unknown } }>(
    h,
    'POST',
    `/v1/messages/${m.messageId}/loop`,
    {
      token: s.accessToken,
      body: { opId, ops: list },
    },
  );
const view = (m: Message) => loopOf(m)!;
const notes = async (s: Session) =>
  (await api<{ items: Notification[] }>(h, 'GET', '/v1/notifications', { token: s.accessToken }))
    .body.items;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  outsider = await inviteAndLogin(h, owner, t.slug, 'Olga Out');
  group = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', name: 'Launch crew', memberIds: [ravi.user.userId, mia.user.userId] },
    })
  ).body;
});
afterAll(() => h.close());

describe('Loop components', () => {
  it('sends a table as a message, edits it live from several people, keeps history', async () => {
    const draft = newLoopDraft('table');
    draft.title = 'Budget';
    const r = await send(owner, group, draft);
    expect(r.status).toBe(200);
    let m = r.body.message;
    const v = view(m);
    expect(v).toMatchObject({
      type: 'table',
      title: 'Budget',
      version: 1,
      createdBy: owner.user.userId,
    });
    expect(v.componentId).toBe(m.clientMessageId);
    expect(m.content.text).toMatch(/^🧩 Budget/);
    const [c1] = v.columns;
    const row = v.items[0]!.id;

    // Ravi and Mia edit different cells at the same time: both land.
    const a = await ops(ravi, m, [{ op: 'set', item: row, key: c1!.id, value: 'Venue', base: 0 }]);
    const b = await ops(mia, m, [
      { op: 'set', item: v.items[1]!.id, key: c1!.id, value: 'Food', base: 0 },
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    m = b.body;
    expect(view(m).items.map((i) => i.cells[c1!.id])).toEqual(['Venue', 'Food', '']);
    expect(view(m).contributors).toEqual([owner.user.userId, ravi.user.userId, mia.user.userId]);

    // Mia edits Ravi's cell from the old version: refused, with what's there now.
    const clash = await ops(mia, m, [
      { op: 'set', item: row, key: c1!.id, value: 'Hall', base: 0 },
    ]);
    expect(clash.status).toBe(409);
    expect(JSON.stringify(clash.body)).toMatch(/Venue/);

    // A retried batch applies once.
    const opId = uuidv7();
    const ins = await ops(ravi, m, [{ op: 'insert', item: 'extra1', after: null }], opId);
    const again = await ops(ravi, m, [{ op: 'insert', item: 'extra2', after: null }], opId);
    expect(again.body.changeSequence).toBe(ins.body.changeSequence);
    expect(view(again.body).items).toHaveLength(4);

    const hist = await api<{
      revisions: { version: number; userId: string; changes: { label: string }[] }[];
    }>(h, 'GET', `/v1/messages/${m.messageId}/loop/history`, { token: mia.accessToken });
    expect(hist.body.revisions.map((x) => x.version)).toEqual([4, 3, 2]);
    expect(hist.body.revisions[2]!.changes[0]!.label).toBe('changed Column 1');

    // People outside the chat can't see or change it (looks like not found).
    expect((await ops(outsider, m, [{ op: 'delete', item: row }])).status).toBe(404);
    expect(
      (
        await api(h, 'GET', `/v1/messages/${m.messageId}/loop/history`, {
          token: outsider.accessToken,
        })
      ).status,
    ).toBe(404);

    // It can't be edited as text or forwarded.
    expect(
      (
        await api(h, 'PATCH', `/v1/messages/${m.messageId}`, {
          token: owner.accessToken,
          body: { content: { text: 'hi' } },
        })
      ).status,
    ).toBe(409);
  });

  it('checklists: anyone ticks, creator-only editing is enforced, the creator hears about it once', async () => {
    const draft = newLoopDraft('checklist');
    draft.title = 'Launch';
    draft.items[0]!.cells.text = 'Final review';
    draft.permissions = { mode: 'creator', editors: [] };
    let m = (await send(owner, group, draft)).body.message;
    const item = view(m).items[0]!.id;
    expect((await ops(ravi, m, [{ op: 'set', item, key: 'text', value: 'x' }])).status).toBe(403);
    const tick = await ops(ravi, m, [{ op: 'set', item, key: 'done', value: true }]);
    expect(tick.status).toBe(200);
    m = tick.body;
    expect(view(m).items[0]!.cells.done).toBe(true);
    await new Promise((r) => setTimeout(r, 300));
    const mine = (await notes(owner)).filter((n) => n.messageId === m.messageId);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ kind: 'loop_update', actorId: ravi.user.userId });
    expect(mine[0]!.preview).toMatch(/Ravi completed “Final review” in Launch/);
    // A second tick soon after doesn't make another one.
    await ops(ravi, m, [{ op: 'set', item, key: 'done', value: false }]);
    await ops(mia, m, [{ op: 'set', item, key: 'done', value: true }]);
    await new Promise((r) => setTimeout(r, 300));
    expect((await notes(owner)).filter((n) => n.messageId === m.messageId)).toHaveLength(1);
    // View only: nobody changes it until the creator unlocks.
    m = (await ops(owner, m, [{ op: 'perm', mode: 'view', editors: [] }])).body;
    expect((await ops(mia, m, [{ op: 'set', item, key: 'done', value: false }])).status).toBe(403);
    expect((await ops(ravi, m, [{ op: 'perm', mode: 'everyone', editors: [] }])).status).toBe(403);
  });

  it('task lists: assigning notifies the assignee, who can update their own status; due reminders', async () => {
    const draft = newLoopDraft('tasks');
    draft.title = 'Sprint';
    draft.items[0]!.cells.title = 'Write the brief';
    draft.permissions = { mode: 'selected', editors: [mia.user.userId] };
    let m = (await send(owner, group, draft)).body.message;
    const task = view(m).items[0]!.id;
    const today = new Date().toISOString().slice(0, 10);
    const set = await ops(mia, m, [
      { op: 'set', item: task, key: 'assignee', value: ravi.user.userId },
      { op: 'set', item: task, key: 'due', value: today },
    ]);
    expect(set.status).toBe(200);
    m = set.body;
    await new Promise((r) => setTimeout(r, 300));
    const n = (await notes(ravi)).find((x) => x.messageId === m.messageId)!;
    expect(n).toMatchObject({ kind: 'loop_assigned' });
    expect(n.preview).toMatch(/Mia assigned you “Write the brief” in Sprint/);
    // Assigning someone outside the chat is refused.
    expect(
      (
        await ops(owner, m, [
          { op: 'set', item: task, key: 'assignee', value: outsider.user.userId },
        ])
      ).status,
    ).toBe(400);

    // Due today: the sweep reminds the assignee once.
    const svc = h.app.get(LoopService);
    expect(await svc.sweep()).toBeGreaterThanOrEqual(1);
    expect(await svc.sweep()).toBe(0);
    await new Promise((r) => setTimeout(r, 200));
    expect((await notes(ravi)).find((x) => x.messageId === m.messageId)).toMatchObject({
      kind: 'loop_due',
    });

    // Ravi isn't an editor but can move his own task along.
    expect((await ops(ravi, m, [{ op: 'set', item: task, key: 'title', value: 'x' }])).status).toBe(
      403,
    );
    m = (await ops(ravi, m, [{ op: 'set', item: task, key: 'status', value: 'completed' }])).body;
    expect(view(m).items[0]!.cells).toMatchObject({ status: 'completed', done: true });
  });

  it('voting: anonymous votes stay private, my own vote is readable, closing posts the result', async () => {
    const draft = newLoopDraft('voting');
    draft.title = 'Team lunch';
    draft.items[0]!.cells.text = 'Pizza';
    draft.items[1]!.cells.text = 'Sushi';
    draft.voting = { ...draft.voting!, anonymous: true };
    let m = (await send(owner, group, draft)).body.message;
    const [pizza, sushi] = view(m).items.map((i) => i.id);
    await ops(ravi, m, [{ op: 'vote', options: [pizza!] }]);
    await ops(mia, m, [{ op: 'vote', options: [pizza!] }]);
    m = (await ops(owner, m, [{ op: 'vote', options: [sushi!] }])).body;
    const v = view(m).voting!;
    expect(v.counts).toEqual({ [pizza!]: 2, [sushi!]: 1 });
    expect(v.voters[pizza!]).toEqual([]);
    expect(JSON.stringify(m)).not.toContain(ravi.user.userId);
    const mine = await api<{ vote: string[] }>(h, 'GET', `/v1/messages/${m.messageId}/loop/mine`, {
      token: ravi.accessToken,
    });
    expect(mine.body.vote).toEqual([pizza]);
    expect((await ops(ravi, m, [{ op: 'close' }])).status).toBe(403);
    m = (await ops(owner, m, [{ op: 'close' }])).body;
    expect(view(m).voting!.closedAt).toBeTruthy();
    expect((await ops(mia, m, [{ op: 'vote', options: [sushi!] }])).status).toBe(409);
    await new Promise((r) => setTimeout(r, 300));
    const msgs = await api<Message[]>(
      h,
      'GET',
      `/v1/conversations/${group.conversationId}/messages?limit=5`,
      { token: mia.accessToken },
    );
    const line = msgs.body.find(
      (x) => x.messageType === 'system' && /Voting closed/.test(x.content.text),
    );
    expect(line?.content.text).toMatch(/“Pizza” won with 2 of 3 votes/);
  });

  it('refuses a component together with a card or a temporary message', async () => {
    const r = await send(owner, group, newLoopDraft('bulleted'), {
      temporary: { mode: 'once' },
    });
    expect(r.status).toBe(400);
  });
});
