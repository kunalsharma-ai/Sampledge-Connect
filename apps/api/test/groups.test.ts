import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Conversation,
  type GroupInvitePreview,
  type Message,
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

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let zoe: Session;
let group: Conversation;

// A 1x1 PNG.
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const send = async (s: Session, c: string, text: string) => {
  const r = await api<SendMessageAck>(h, 'POST', `/v1/conversations/${c}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: uuidv7(), content: { text, mentions: [] } },
  });
  return r;
};
const history = async (s: Session, c: string) =>
  (
    await api<Message[]>(h, 'GET', `/v1/conversations/${c}/messages?limit=100`, {
      token: s.accessToken,
    })
  ).body;
const notices = async (c: string) =>
  (await history(owner, c)).filter((m) => m.messageType === 'system').map((m) => m.content.text);
const get = async (s: Session, c: string) =>
  (await api<Conversation>(h, 'GET', `/v1/conversations/${c}`, { token: s.accessToken })).body;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  zoe = await inviteAndLogin(h, owner, t.slug, 'Zoe Park');
});
afterAll(() => h.close());

describe('Group chats', () => {
  it('creates a group with one other person, a description and a notice', async () => {
    const r = await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: {
        kind: 'group',
        name: 'Weekend trip',
        topic: 'Plans for Goa',
        memberIds: [ravi.user.userId],
      },
    });
    expect(r.status).toBe(201);
    group = r.body;
    expect(group.topic).toBe('Plans for Goa');
    expect(group.adminIds).toEqual([owner.user.userId]);
    expect(group.groupSettings).toEqual({
      editInfo: 'admins',
      addMembers: 'admins',
      sendMessages: 'everyone',
    });
    expect((await notices(group.conversationId))[0]).toMatch(/created the group “Weekend trip”/);
  });

  it('sets an emoji icon and a photo icon, live for every member', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(
      sock,
      'conversation:upsert',
      (c) => c.conversationId === group.conversationId && c.icon?.kind === 'emoji',
    );
    const e = await api<Conversation>(h, 'PUT', `/v1/conversations/${group.conversationId}/icon`, {
      token: owner.accessToken,
      body: { kind: 'emoji', emoji: '🏖️', color: 'ocean' },
    });
    expect(e.status).toBe(200);
    expect(e.body.icon).toEqual({ kind: 'emoji', emoji: '🏖️', color: 'ocean' });
    expect((await live).icon?.kind).toBe('emoji');
    sock.disconnect();

    const bad = await api(h, 'PUT', `/v1/conversations/${group.conversationId}/icon`, {
      token: owner.accessToken,
      body: { kind: 'emoji', emoji: 'hello', color: 'ocean' },
    });
    expect(bad.status).toBe(400);

    const p = await api<Conversation>(h, 'PUT', `/v1/conversations/${group.conversationId}/icon`, {
      token: owner.accessToken,
      body: { kind: 'image', image: PNG },
    });
    expect(p.status).toBe(200);
    expect(p.body.icon?.kind).toBe('image');
    const url = (p.body.icon as { url: string }).url;
    const img = await fetch(h.url + url);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/png');
    // Replacing it removes the old picture.
    await api(h, 'PUT', `/v1/conversations/${group.conversationId}/icon`, {
      token: owner.accessToken,
      body: { kind: 'emoji', emoji: '🌴', color: 'emerald' },
    });
    expect((await fetch(h.url + url)).status).toBe(404);
    expect((await notices(group.conversationId)).filter((t) => /group icon/.test(t!))).toHaveLength(
      3,
    );
  });

  it('only admins edit info and add people, until the admins allow everyone', async () => {
    const id = group.conversationId;
    const rename = (s: Session, name: string) =>
      api<Conversation>(h, 'PATCH', `/v1/conversations/${id}`, {
        token: s.accessToken,
        body: { name },
      });
    expect((await rename(ravi, 'Ravi’s trip')).status).toBe(403);
    expect(
      (
        await api(h, 'POST', `/v1/conversations/${id}/members`, {
          token: ravi.accessToken,
          body: { userIds: [mia.user.userId] },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await api(h, 'PUT', `/v1/conversations/${id}/group-settings`, {
          token: ravi.accessToken,
          body: { editInfo: 'everyone' },
        })
      ).status,
    ).toBe(403);
    const s = await api<Conversation>(h, 'PUT', `/v1/conversations/${id}/group-settings`, {
      token: owner.accessToken,
      body: { editInfo: 'everyone', addMembers: 'everyone' },
    });
    expect(s.status).toBe(200);
    expect(s.body.groupSettings?.editInfo).toBe('everyone');
    const r = await rename(ravi, 'Goa 2027');
    expect(r.status).toBe(200);
    expect(r.body.name).toBe('Goa 2027');
    const add = await api<Conversation>(h, 'POST', `/v1/conversations/${id}/members`, {
      token: ravi.accessToken,
      body: { userIds: [mia.user.userId] },
    });
    expect(add.status).toBe(200);
    expect(add.body.memberIds).toContain(mia.user.userId);
    const t = await notices(id);
    expect(t).toContain('Ravi Kumar changed the name to “Goa 2027”');
    expect(t).toContain('Ravi Kumar added Mia Chen');
    // Members still can't remove people or change the permissions.
    expect(
      (
        await api(h, 'DELETE', `/v1/conversations/${id}/members/${mia.user.userId}`, {
          token: ravi.accessToken,
        })
      ).status,
    ).toBe(403);
  });

  it('announcement mode: only admins send', async () => {
    const id = group.conversationId;
    await api(h, 'PUT', `/v1/conversations/${id}/group-settings`, {
      token: owner.accessToken,
      body: { sendMessages: 'admins' },
    });
    expect((await send(mia, id, 'hi')).status).toBe(403);
    expect((await send(owner, id, 'Admins only for now')).status).toBe(200);
    expect((await get(mia, id)).groupSettings?.sendMessages).toBe('admins');
    await api(h, 'PUT', `/v1/conversations/${id}/group-settings`, {
      token: owner.accessToken,
      body: { sendMessages: 'everyone' },
    });
    expect((await send(mia, id, 'hi')).status).toBe(200);
  });

  it('makes and dismisses admins; the owner can’t be removed or demoted', async () => {
    const id = group.conversationId;
    const make = await api<Conversation>(
      h,
      'PUT',
      `/v1/conversations/${id}/members/${ravi.user.userId}/role`,
      { token: owner.accessToken, body: { role: 'moderator' } },
    );
    expect(make.status).toBe(200);
    expect(make.body.adminIds).toContain(ravi.user.userId);
    expect((await get(ravi, id)).myRole).toBe('moderator');
    // A new admin can't remove or demote the owner.
    expect(
      (
        await api(h, 'DELETE', `/v1/conversations/${id}/members/${owner.user.userId}`, {
          token: ravi.accessToken,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await api(h, 'PUT', `/v1/conversations/${id}/members/${owner.user.userId}/role`, {
          token: ravi.accessToken,
          body: { role: 'member' },
        })
      ).status,
    ).toBe(403);
    // But can remove a member.
    expect(
      (
        await api(h, 'DELETE', `/v1/conversations/${id}/members/${mia.user.userId}`, {
          token: ravi.accessToken,
        })
      ).status,
    ).toBe(204);
    const t = await notices(id);
    expect(t.some((x) => /made Ravi Kumar a group admin$/.test(x!))).toBe(true);
    expect(t).toContain('Ravi Kumar removed Mia Chen');
  });

  it('when the owner leaves, the longest-serving admin becomes owner', async () => {
    const id = group.conversationId;
    const r = await api(h, 'DELETE', `/v1/conversations/${id}/members/${owner.user.userId}`, {
      token: owner.accessToken,
    });
    expect(r.status).toBe(204);
    const c = await get(ravi, id);
    expect(c.myRole).toBe('owner');
    const t = (await history(ravi, id)).map((m) => m.content.text);
    expect(t.some((x) => /left$/.test(x!))).toBe(true);
    expect(t).toContain('Ravi Kumar is now the group owner');
  });

  it('invite link: preview, join, reset stops the old link', async () => {
    const id = group.conversationId;
    await api(h, 'PUT', `/v1/conversations/${id}/group-settings`, {
      token: ravi.accessToken,
      body: { addMembers: 'admins' },
    });
    const inv = await api<Conversation>(h, 'POST', `/v1/conversations/${id}/invite`, {
      token: ravi.accessToken,
    });
    expect(inv.status).toBe(200);
    const code = inv.body.invite!.code;
    const pv = await api<GroupInvitePreview>(h, 'GET', `/v1/group-invites/${code}`, {
      token: zoe.accessToken,
    });
    expect(pv.status).toBe(200);
    expect(pv.body.name).toBe('Goa 2027');
    expect(pv.body.alreadyMember).toBe(false);
    const j = await api<Conversation>(h, 'POST', `/v1/group-invites/${code}/join`, {
      token: zoe.accessToken,
    });
    expect(j.status).toBe(200);
    expect(j.body.memberIds).toContain(zoe.user.userId);
    expect(j.body.invite).toBeUndefined(); // members don't see the link unless they can add
    const reset = await api<Conversation>(h, 'POST', `/v1/conversations/${id}/invite`, {
      token: ravi.accessToken,
      body: { reset: true },
    });
    expect(reset.body.invite!.code).not.toBe(code);
    expect(
      (await api(h, 'GET', `/v1/group-invites/${code}`, { token: mia.accessToken })).status,
    ).toBe(404);
    await api(h, 'DELETE', `/v1/conversations/${id}/invite`, { token: ravi.accessToken });
    expect((await get(ravi, id)).invite).toBeUndefined();
  });

  it('seen by: who read your message and when', async () => {
    const id = group.conversationId; // Ravi (owner) and Zoe
    const sent = await send(ravi, id, 'Tickets booked!');
    const m = sent.body.message;
    const before = await api<MessageSeenBy>(h, 'GET', `/v1/messages/${m.messageId}/seen`, {
      token: ravi.accessToken,
    });
    expect(before.status).toBe(200);
    expect(before.body.waiting).toEqual([zoe.user.userId]);
    await api(h, 'POST', '/v1/messages/receipts', {
      token: zoe.accessToken,
      body: { conversationId: id, kind: 'read', upToSequence: m.serverSequence },
    });
    const after = await api<MessageSeenBy>(h, 'GET', `/v1/messages/${m.messageId}/seen`, {
      token: ravi.accessToken,
    });
    expect(after.body.read).toHaveLength(1);
    expect(after.body.read[0]!.userId).toBe(zoe.user.userId);
    expect(after.body.read[0]!.at).toBeTruthy();
    // Only the sender can see it.
    expect(
      (await api(h, 'GET', `/v1/messages/${m.messageId}/seen`, { token: zoe.accessToken })).status,
    ).toBe(403);
  });

  it('a group with a new message sorts by that message like any chat', async () => {
    const dm = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: zoe.accessToken,
        body: { kind: 'dm', memberIds: [mia.user.userId] },
      })
    ).body;
    await send(zoe, dm.conversationId, 'hey');
    await send(ravi, group.conversationId, 'newest');
    const list = (
      await api<Conversation[]>(h, 'GET', '/v1/conversations', { token: zoe.accessToken })
    ).body.filter((c) => c.kind !== 'personal');
    const g = list.find((c) => c.conversationId === group.conversationId)!;
    const d = list.find((c) => c.conversationId === dm.conversationId)!;
    expect(g.lastMessageAt! > d.lastMessageAt!).toBe(true);
  });
});
