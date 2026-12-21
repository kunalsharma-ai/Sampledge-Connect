import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Conversation,
  type MessageSeenBy,
  type SendMessageAck,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Read / unread management (docs/read-unread.md): personal marks never touch receipts. */
let h: Harness;
let owner: Session;
let ravi: Session;
let dm: Conversation;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  dm = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    })
  ).body;
});
afterAll(() => h.close());

const send = async (text: string) =>
  (
    await api<SendMessageAck>(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
      token: owner.accessToken,
      body: { clientMessageId: uuidv7(), content: { text } },
    })
  ).body.message;
const ack = (s: Session, kind: 'delivered' | 'read', upTo: number) =>
  api(h, 'POST', '/v1/messages/receipts', {
    token: s.accessToken,
    body: { conversationId: dm.conversationId, kind, upToSequence: upTo },
  });
const view = (s: Session, body: unknown) =>
  api<Conversation>(h, 'PUT', `/v1/conversations/${dm.conversationId}/my-view`, {
    token: s.accessToken,
    body,
  });
const seenBy = async (messageId: string) =>
  (
    await api<MessageSeenBy>(h, 'GET', `/v1/messages/${messageId}/seen`, {
      token: owner.accessToken,
    })
  ).body;

describe('read and unread', () => {
  it('moves a message from sent to delivered to read only when each is confirmed', async () => {
    const m = await send('Delivered first');
    let seen = await seenBy(m.messageId!);
    expect(seen.read).toHaveLength(0);
    expect(seen.delivered).toHaveLength(0);
    await ack(ravi, 'delivered', m.serverSequence!);
    seen = await seenBy(m.messageId!);
    expect(seen.delivered.map((r) => r.userId)).toEqual([ravi.user.userId]);
    expect(seen.read).toHaveLength(0);
    await ack(ravi, 'read', m.serverSequence!);
    seen = await seenBy(m.messageId!);
    expect(seen.read.map((r) => r.userId)).toEqual([ravi.user.userId]);
  });

  it('marks a read message unread for me only: no receipt goes to the sender', async () => {
    const a = await send('One');
    const b = await send('Two');
    expect((await ack(ravi, 'read', b.serverSequence!)).status).toBe(200);

    const sender = await connect(h, owner.accessToken);
    const mine = await connect(h, ravi.accessToken);
    const receipts: unknown[] = [];
    sender.on('receipt:updated', (r: unknown) => receipts.push(r));
    const otherDevice = nextEvent(mine, 'conversation:upsert', (c) => !!c.myUnreadFrom);
    const r = await view(ravi, { unreadFrom: a.serverSequence });
    expect(r.status).toBe(200);
    expect(r.body.myUnreadFrom).toBe(a.serverSequence);
    // Every device of mine hears it; the sender hears nothing.
    expect((await otherDevice).myUnreadFrom).toBe(a.serverSequence);
    await new Promise((res) => setTimeout(res, 300));
    expect(receipts).toHaveLength(0);
    sender.disconnect();
    mine.disconnect();

    // The real read history is unchanged: the sender still sees both as read.
    const seen = await seenBy(a.messageId!);
    expect(seen.read.map((x) => x.userId)).toEqual([ravi.user.userId]);
    // And the sender's own view of the chat has no mark.
    const theirs = await api<Conversation[]>(h, 'GET', '/v1/conversations', {
      token: owner.accessToken,
    });
    expect(
      theirs.body.find((c) => c.conversationId === dm.conversationId)?.myUnreadFrom,
    ).toBeUndefined();
  });

  it('clears both marks on Mark as read or reopening, and keeps a far-ahead mark in range', async () => {
    await view(ravi, { markedUnread: true });
    let r = await view(ravi, { markedUnread: false });
    expect(r.body.myMarkedUnreadAt).toBeUndefined();
    expect(r.body.myUnreadFrom).toBeUndefined();

    r = await view(ravi, { unreadFrom: 999_999 });
    expect(r.body.myUnreadFrom).toBeLessThanOrEqual(r.body.lastChangeSequence);
    r = await view(ravi, { unreadFrom: null });
    expect(r.body.myUnreadFrom).toBeUndefined();
    expect((await view(ravi, { unreadFrom: 0 })).status).toBe(400);
  });

  it('a new message after a manual mark still counts for the sender as unread until read', async () => {
    const m = await send('Three');
    await view(ravi, { unreadFrom: m.serverSequence });
    const seen = await seenBy(m.messageId!);
    expect(seen.read).toHaveLength(0);
    await ack(ravi, 'read', m.serverSequence!);
    expect((await seenBy(m.messageId!)).read.map((x) => x.userId)).toEqual([ravi.user.userId]);
  });
});
