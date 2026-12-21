import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  inMainChat,
  threadReplyOf,
  uuidv7,
  type Conversation,
  type SendMessageAck,
  type Session,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let dm: Conversation;

const send = (s: Session, body: Record<string, unknown>) =>
  api<SendMessageAck>(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: uuidv7(), content: { text: 'hi', mentions: [] }, ...body },
  });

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

describe('Teams-style threads', () => {
  it('keeps thread replies in the thread, with the first message as root at any depth', async () => {
    const root = (await send(owner, {})).body.message;
    const r1 = await send(ravi, { replyToMessageId: root.messageId, thread: {} });
    expect(r1.status).toBe(200);
    expect(threadReplyOf(r1.body.message)).toEqual({ rootId: root.messageId, alsoInChat: false });
    expect(inMainChat(r1.body.message)).toBe(false);

    // A reply to a reply still belongs to the first message's thread.
    const r2 = await send(owner, {
      replyToMessageId: r1.body.message.messageId,
      thread: { alsoInChat: true },
    });
    expect(threadReplyOf(r2.body.message)).toEqual({ rootId: root.messageId, alsoInChat: true });
    expect(inMainChat(r2.body.message)).toBe(true);

    // A plain quote reply stays in the chat as before.
    const q = await send(ravi, { replyToMessageId: root.messageId });
    expect(threadReplyOf(q.body.message)).toBeNull();
  });

  it('refuses a thread reply without the message it answers, and unknown keys', async () => {
    expect((await send(owner, { thread: {} })).status).toBe(400);
    const root = (await send(owner, {})).body.message;
    expect(
      (await send(owner, { replyToMessageId: root.messageId, thread: { pinned: true } })).status,
    ).toBe(400);
  });

  it('stops new thread replies when the owner turns threads off for a member', async () => {
    const root = (await send(owner, {})).body.message;
    const off = await api(h, 'PUT', `/v1/admin/entitlements/members/${ravi.user.userId}`, {
      token: owner.accessToken,
      body: { rules: { 'messaging.threads': { access: 'off' } } },
    });
    expect(off.status).toBe(200);
    expect((await send(ravi, { replyToMessageId: root.messageId, thread: {} })).status).toBe(403);
    // A plain reply in the chat still works.
    expect((await send(ravi, { replyToMessageId: root.messageId })).status).toBe(200);
  });
});
