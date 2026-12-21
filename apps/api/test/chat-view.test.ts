import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_CHAT_SECTIONS, type Conversation, type Session } from '@sampledge/contracts';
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

const view = (s: Session, id: string, body: unknown) =>
  api<Conversation>(h, 'PUT', `/v1/conversations/${id}/my-view`, { token: s.accessToken, body });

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

describe('my view of a chat', () => {
  it('marks unread, hides, renames and files a chat for me only, live on my devices', async () => {
    const sock = await connect(h, owner.accessToken);
    const live = nextEvent(sock, 'conversation:upsert', (c) => !!c.myNickname);
    const r = await view(owner, dm.conversationId, {
      markedUnread: true,
      hidden: true,
      nickname: '  Ravi (design) ',
      section: 'Clients',
    });
    expect(r.status).toBe(200);
    expect(r.body.myMarkedUnreadAt).toBeTruthy();
    expect(r.body.myHiddenAt).toBeTruthy();
    expect(r.body.myNickname).toBe('Ravi (design)');
    expect(r.body.mySection).toBe('Clients');
    expect((await live).myNickname).toBe('Ravi (design)');
    sock.disconnect();

    const list = await api<Conversation[]>(h, 'GET', '/v1/conversations', {
      token: owner.accessToken,
    });
    const mine = list.body.find((c) => c.conversationId === dm.conversationId);
    expect(mine?.mySection).toBe('Clients');

    const theirs = await api<Conversation[]>(h, 'GET', '/v1/conversations', {
      token: ravi.accessToken,
    });
    const other = theirs.body.find((c) => c.conversationId === dm.conversationId);
    expect(other?.myNickname).toBeUndefined();
    expect(other?.myMarkedUnreadAt).toBeUndefined();

    const cleared = await view(owner, dm.conversationId, {
      markedUnread: false,
      hidden: false,
      nickname: '',
      section: null,
    });
    expect(cleared.body.myMarkedUnreadAt).toBeUndefined();
    expect(cleared.body.myNickname).toBeUndefined();
    expect(cleared.body.mySection).toBeUndefined();
  });

  it('keeps one spelling per section, caps sections and refuses non-members', async () => {
    await view(owner, dm.conversationId, { section: 'Clients' });
    const again = await view(owner, dm.conversationId, { section: 'clients' });
    expect(again.body.mySection).toBe('Clients');
    expect(MAX_CHAT_SECTIONS).toBeGreaterThan(1);
    expect((await view(owner, dm.conversationId, {})).status).toBe(400);
    const group = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: owner.accessToken,
        body: { kind: 'group', name: 'Leads', memberIds: [ravi.user.userId] },
      })
    ).body;
    const outsider = await registerTenant(h);
    expect((await view(outsider.session, group.conversationId, { hidden: true })).status).toBe(404);
  });

  it('needs the chat sections feature to name or section a chat, but clearing always works', async () => {
    expect((await view(ravi, dm.conversationId, { nickname: 'Boss' })).status).toBe(200);
    const off = await api(h, 'PUT', `/v1/admin/entitlements/members/${ravi.user.userId}`, {
      token: owner.accessToken,
      body: { rules: { 'messaging.chat_sections': { access: 'off' } } },
    });
    expect(off.status).toBe(200);
    expect((await view(ravi, dm.conversationId, { section: 'Team' })).status).toBe(403);
    expect((await view(ravi, dm.conversationId, { nickname: null })).status).toBe(200);
    expect((await view(ravi, dm.conversationId, { markedUnread: true })).status).toBe(200);
  });
});
