import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  stickerOf,
  stickerText,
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

const send = (s: Session, body: Record<string, unknown>) =>
  api<SendMessageAck>(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: uuidv7(), ...body },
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

describe('stickers', () => {
  it('sends a library sticker live, with its caption as the text', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'message:new', (m) => !!stickerOf(m));
    const r = await send(owner, {
      content: { text: stickerText('thanks'), mentions: [] },
      sticker: { id: 'thanks' },
    });
    expect(r.status).toBe(200);
    expect(stickerOf(r.body.message)?.id).toBe('thanks');
    expect(stickerOf(await live)?.id).toBe('thanks');
    sock.disconnect();
  });

  it('refuses unknown stickers and stickers mixed with other kinds', async () => {
    const text = { text: 'x', mentions: [] };
    const unknown = await send(owner, { content: text, sticker: { id: 'not-a-sticker' } });
    expect(unknown.status).toBe(400);
    const both = await send(owner, {
      content: text,
      sticker: { id: 'thanks' },
      temporary: { mode: 'once' },
    });
    expect(both.status).toBe(400);
  });

  it('stops when the owner switches stickers off for a member', async () => {
    const off = await api(h, 'PUT', `/v1/admin/entitlements/members/${ravi.user.userId}`, {
      token: owner.accessToken,
      body: { rules: { 'messaging.stickers': { access: 'off' } } },
    });
    expect(off.status).toBe(200);
    const r = await send(ravi, {
      content: { text: stickerText('thanks'), mentions: [] },
      sticker: { id: 'thanks' },
    });
    expect(r.status).toBe(403);
    expect((await send(ravi, { content: { text: 'plain words', mentions: [] } })).status).toBe(200);
  });

  it('keeps recents and favourites in the synced appearance value', async () => {
    const r = await api<AppearanceState>(h, 'PUT', '/v1/me/appearance', {
      token: owner.accessToken,
      body: { stickers: { recent: ['thanks', 'avatar:hi'], favourites: ['coffee'] } },
    });
    expect(r.status).toBe(200);
    expect(r.body.appearance?.stickers?.recent).toEqual(['thanks', 'avatar:hi']);
    const again = await api<AppearanceState>(h, 'GET', '/v1/me/appearance', {
      token: owner.accessToken,
    });
    expect(again.body.appearance?.stickers?.favourites).toEqual(['coffee']);
  });
});
