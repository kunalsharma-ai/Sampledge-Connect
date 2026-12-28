import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  creativeOf,
  uuidv7,
  type AppearanceState,
  type Conversation,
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

let h: Harness;
let owner: Session;
let ravi: Session;
let dm: Conversation;

const party = {
  kind: 'emoji',
  items: [
    { e: '🥳', s: 'anim' },
    { e: '🎉', s: '3d' },
  ],
  effect: 'bounce',
};
const send = (s: Session, body: Record<string, unknown>) =>
  api<SendMessageAck>(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: uuidv7(), content: { text: '', mentions: [] }, ...body },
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

describe('creative studio', () => {
  it('sends animated emoji live, with a plain version written by the server', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'message:new', (m) => !!creativeOf(m));
    const r = await send(owner, {
      content: { text: 'something else\nWe did it!', mentions: [] },
      creative: party,
    });
    expect(r.status).toBe(200);
    const got = await live;
    expect(creativeOf(got)).toEqual(party);
    expect(got.content.text).toBe('🥳🎉\nWe did it!');
    sock.disconnect();
  });

  it('refuses anything that is not an emoji, and mixing with other kinds', async () => {
    const bad = await send(owner, { creative: { ...party, items: [{ e: '../../etc', s: '3d' }] } });
    expect(bad.status).toBe(400);
    const both = await send(owner, { creative: party, sticker: { id: 'thanks' } });
    expect(both.status).toBe(400);
  });

  it('keeps the emoji when forwarded', async () => {
    const first = await send(owner, { creative: party });
    const r = await send(ravi, {
      forwardOf: first.body.message.messageId,
    });
    expect(r.status).toBe(200);
    expect(creativeOf(r.body.message)).toEqual(party);
  });

  it('stops when the owner switches the studio off for a member', async () => {
    const off = await api(h, 'PUT', `/v1/admin/entitlements/members/${ravi.user.userId}`, {
      token: owner.accessToken,
      body: { rules: { 'messaging.creative': { access: 'off' } } },
    });
    expect(off.status).toBe(200);
    expect((await send(ravi, { creative: party })).status).toBe(403);
    expect((await send(ravi, { content: { text: 'plain', mentions: [] } })).status).toBe(200);
  });

  it('keeps recents, favourites and collections in the synced appearance value', async () => {
    const creative = {
      recent: ['a:🥳'],
      favourites: ['3:🎉'],
      collections: [{ id: 'c1', name: 'Office', refs: ['e:👍'] }],
      tone: 0,
    };
    const r = await api<AppearanceState>(h, 'PUT', '/v1/me/appearance', {
      token: owner.accessToken,
      body: { creative },
    });
    expect(r.status).toBe(200);
    expect(r.body.appearance?.creative).toMatchObject({
      favourites: ['3:🎉'],
      collections: [{ name: 'Office' }],
    });
  });
});
