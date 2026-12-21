import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Conversation,
  type MessageSeenBy,
  type Receipt,
  type SendMessageAck,
  type Session,
  type SyncResponse,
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

const setReceipts = async (s: Session, on: boolean) => {
  const cur = await api<Record<string, unknown>>(h, 'GET', '/v1/me/presence-settings', {
    token: s.accessToken,
  });
  const put = await api(h, 'PUT', '/v1/me/presence-settings', {
    token: s.accessToken,
    body: { ...cur.body, readReceipts: on },
  });
  expect(put.status).toBe(200);
};

describe('read receipts off', () => {
  it('shows a read as delivered to the sender, live, in sync and in Seen by', async () => {
    await setReceipts(ravi, false);
    const m = await send('Did you see the deck?');
    const sock = await connect(h, owner.accessToken);
    const live = nextEvent<Receipt>(sock, 'receipt:updated');
    await api(h, 'POST', '/v1/messages/receipts', {
      token: ravi.accessToken,
      body: { conversationId: dm.conversationId, kind: 'read', upToSequence: m.serverSequence },
    });
    const got = await live;
    expect(got.userId).toBe(ravi.user.userId);
    expect(got.readUpTo).toBe(0);
    expect(got.deliveredUpTo).toBeGreaterThanOrEqual(m.serverSequence!);
    sock.disconnect();

    const seen = await api<MessageSeenBy>(h, 'GET', `/v1/messages/${m.messageId}/seen`, {
      token: owner.accessToken,
    });
    expect(seen.body.read).toHaveLength(0);
    expect(seen.body.delivered.map((r) => r.userId)).toEqual([ravi.user.userId]);

    const sync = await api<SyncResponse>(h, 'POST', '/v1/sync', {
      token: owner.accessToken,
      body: { cursors: [{ conversationId: dm.conversationId, afterChangeSequence: 0 }] },
    });
    const r = sync.body.results
      .find((c) => c.conversationId === dm.conversationId)
      ?.receipts.find((x) => x.userId === ravi.user.userId);
    expect(r?.readUpTo ?? 0).toBe(0);
  });

  it('turned back on, reads show again', async () => {
    await setReceipts(ravi, true);
    const m = await send('And the budget?');
    await api(h, 'POST', '/v1/messages/receipts', {
      token: ravi.accessToken,
      body: { conversationId: dm.conversationId, kind: 'read', upToSequence: m.serverSequence },
    });
    const seen = await api<MessageSeenBy>(h, 'GET', `/v1/messages/${m.messageId}/seen`, {
      token: owner.accessToken,
    });
    expect(seen.body.read.map((r) => r.userId)).toEqual([ravi.user.userId]);
  });
});
