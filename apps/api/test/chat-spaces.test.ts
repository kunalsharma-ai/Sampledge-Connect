import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Attachment,
  type ChatPrefs,
  type Conversation,
  type Message,
  type Notification,
  type Reminder,
  type SearchResponse,
  type SendMessageAck,
  type Session,
  type UploadTicket,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { ChatSpacesService } from '../src/chat-spaces/chat-spaces.service.js';
import {
  api,
  connect,
  device,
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
let dm: Conversation;
let group: Conversation;

const list = async (s: Session) =>
  (await api<Conversation[]>(h, 'GET', '/v1/conversations', { token: s.accessToken })).body;
const send = async (s: Session, c: string, body: Record<string, unknown>) => {
  const r = await api<SendMessageAck>(h, 'POST', `/v1/conversations/${c}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: uuidv7(), content: { text: '', mentions: [] }, ...body },
  });
  if (r.status !== 200) throw new Error(`send ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.message;
};
const text = (s: Session, c: string, t: string) =>
  send(s, c, { content: { text: t, mentions: [] } });
const archive = (s: Session, ids: string[], archived = true) =>
  api<{ conversations: Conversation[] }>(h, 'POST', '/v1/conversations/my-archive', {
    token: s.accessToken,
    body: { conversationIds: ids, archived },
  });
const mine = async (s: Session, id: string) =>
  (await list(s)).find((c) => c.conversationId === id)!;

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
      body: { kind: 'group', name: 'Bid team', memberIds: [ravi.user.userId, mia.user.userId] },
    })
  ).body;
  await text(owner, dm.conversationId, 'hello Ravi');
  await text(ravi, group.conversationId, 'Wave 4 tracker is ready');
});
afterAll(() => h.close());

describe('Archived Chats', () => {
  it('archives a DM and a group for you only, privately, and keeps every message', async () => {
    const sock = await connect(h, owner.accessToken);
    const raviSock = await connect(h, ravi.accessToken);
    let raviHeard = false;
    raviSock.on('conversation:upsert', (c) => {
      if (c.conversationId === dm.conversationId) raviHeard = true;
    });
    const upsert = nextEvent(
      sock,
      'conversation:upsert',
      (c) => c.conversationId === dm.conversationId && !!c.myArchivedAt,
    );
    const r = await archive(owner, [dm.conversationId, group.conversationId]);
    expect(r.status).toBe(200);
    expect(r.body.conversations.every((c) => !!c.myArchivedAt)).toBe(true);
    await upsert;
    const d = await mine(owner, dm.conversationId);
    expect(d.myArchivedAt).toBeTruthy();
    expect(d.archivedAt).toBeNull(); // not the organization archive: still writable
    expect(d.memberIds).toContain(ravi.user.userId);
    // The others see nothing change.
    expect((await mine(ravi, dm.conversationId)).myArchivedAt ?? null).toBeNull();
    await new Promise((res) => setTimeout(res, 200));
    expect(raviHeard).toBe(false);
    // History is all there and you can still send.
    const hist = await api<Message[]>(h, 'GET', `/v1/conversations/${dm.conversationId}/messages`, {
      token: owner.accessToken,
    });
    expect(hist.body.map((m) => m.content.text)).toContain('hello Ravi');
    await text(owner, dm.conversationId, 'sent from the archive');
    expect((await mine(owner, dm.conversationId)).myArchivedAt).toBeTruthy();
    sock.disconnect();
    raviSock.disconnect();
  });

  it('is idempotent and skips conversations you are not in', async () => {
    const other = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: ravi.accessToken,
        body: { kind: 'dm', memberIds: [mia.user.userId] },
      })
    ).body;
    const r = await archive(owner, [dm.conversationId, other.conversationId]);
    expect(r.status).toBe(200);
    expect(r.body.conversations.map((c) => c.conversationId)).toEqual([dm.conversationId]);
  });

  it('keeps chats archived on new messages by default', async () => {
    expect(
      (await api<ChatPrefs>(h, 'GET', '/v1/me/chat-prefs', { token: owner.accessToken })).body,
    ).toEqual({ keepArchived: true, showFilters: false });
    await text(ravi, dm.conversationId, 'are you there?');
    await new Promise((res) => setTimeout(res, 150));
    expect((await mine(owner, dm.conversationId)).myArchivedAt).toBeTruthy();
  });

  it('restores chats on a new message when you choose that, on all your devices', async () => {
    const sock = await connect(h, owner.accessToken);
    const changed = nextEvent(sock, 'chat-prefs:changed', (p) => p.keepArchived === false);
    const put = await api<ChatPrefs>(h, 'PUT', '/v1/me/chat-prefs', {
      token: owner.accessToken,
      body: { keepArchived: false },
    });
    expect(put.body).toEqual({ keepArchived: false, showFilters: false });
    await changed;
    const back = nextEvent(
      sock,
      'conversation:upsert',
      (c) => c.conversationId === group.conversationId && !c.myArchivedAt,
    );
    await text(mia, group.conversationId, 'new numbers are in');
    await back;
    expect((await mine(owner, group.conversationId)).myArchivedAt).toBeNull();
    sock.disconnect();
    await api(h, 'PUT', '/v1/me/chat-prefs', {
      token: owner.accessToken,
      body: { keepArchived: true },
    });
  });

  it('hides filter chips by default and keeps the choice when an older app saves', async () => {
    const sock = await connect(h, owner.accessToken);
    const changed = nextEvent(sock, 'chat-prefs:changed', (p) => p.showFilters === true);
    const on = await api<ChatPrefs>(h, 'PUT', '/v1/me/chat-prefs', {
      token: owner.accessToken,
      body: { keepArchived: true, showFilters: true },
    });
    expect(on.body).toEqual({ keepArchived: true, showFilters: true });
    await changed;
    sock.disconnect();
    // An app that only knows keepArchived leaves showFilters as it was.
    const old = await api<ChatPrefs>(h, 'PUT', '/v1/me/chat-prefs', {
      token: owner.accessToken,
      body: { keepArchived: true },
    });
    expect(old.body).toEqual({ keepArchived: true, showFilters: true });
    const off = await api<ChatPrefs>(h, 'PUT', '/v1/me/chat-prefs', {
      token: owner.accessToken,
      body: { keepArchived: true, showFilters: false },
    });
    expect(off.body.showFilters).toBe(false);
  });

  it('restores archived chats and searches inside the archive only', async () => {
    await archive(owner, [group.conversationId]);
    const s = await api<SearchResponse>(h, 'GET', '/v1/search?q=archive&scope=archived', {
      token: owner.accessToken,
    });
    expect(s.status).toBe(200);
    expect(s.body.messages.items.map((m) => m.conversationId)).toEqual([dm.conversationId]);
    const byName = await api<SearchResponse>(
      h,
      'GET',
      '/v1/conversations/my-archive/search?q=bid',
      {
        token: owner.accessToken,
      },
    );
    expect(byName.body.conversations.items.map((c) => c.conversationId)).toEqual([
      group.conversationId,
    ]);
    const r = await archive(owner, [dm.conversationId, group.conversationId], false);
    expect(r.body.conversations.every((c) => !c.myArchivedAt)).toBe(true);
    const none = await api<SearchResponse>(h, 'GET', '/v1/search?q=archive&scope=archived', {
      token: owner.accessToken,
    });
    expect(none.body.messages.items).toHaveLength(0);
  });
});

describe('Favourites', () => {
  it('marks chats as favourites for you only, idempotently', async () => {
    const fav = (s: Session, ids: string[], favourite = true) =>
      api<{ conversations: Conversation[] }>(h, 'POST', '/v1/conversations/my-favourites', {
        token: s.accessToken,
        body: { conversationIds: ids, favourite },
      });
    const r = await fav(owner, [group.conversationId]);
    expect(r.status).toBe(200);
    expect(r.body.conversations[0]!.myFavouriteAt).toBeTruthy();
    const again = await fav(owner, [group.conversationId]);
    expect(again.body.conversations[0]!.myFavouriteAt).toBe(r.body.conversations[0]!.myFavouriteAt);
    expect((await mine(owner, group.conversationId)).myFavouriteAt).toBeTruthy();
    expect((await mine(ravi, group.conversationId)).myFavouriteAt ?? null).toBeNull();
    await fav(owner, [group.conversationId], false);
    expect((await mine(owner, group.conversationId)).myFavouriteAt).toBeNull();
  });
});

describe('Pinned chats', () => {
  const pin = (s: Session, ids: string[], pinned = true) =>
    api<{ conversations: Conversation[] }>(h, 'POST', '/v1/conversations/my-pins', {
      token: s.accessToken,
      body: { conversationIds: ids, pinned },
    });

  it('pins chats for you only, idempotently, and unpins them', async () => {
    const r = await pin(owner, [group.conversationId]);
    expect(r.status).toBe(200);
    const at = r.body.conversations[0]!.myPinnedAt;
    expect(at).toBeTruthy();
    expect((await pin(owner, [group.conversationId])).body.conversations[0]!.myPinnedAt).toBe(at);
    expect((await mine(owner, group.conversationId)).myPinnedAt).toBe(at);
    expect((await mine(ravi, group.conversationId)).myPinnedAt ?? null).toBeNull();
    await pin(owner, [group.conversationId], false);
    expect((await mine(owner, group.conversationId)).myPinnedAt).toBeNull();
  });

  it('keeps at most five pinned chats', async () => {
    const extra: string[] = [];
    for (let i = 0; i < 5; i++) {
      const c = await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: owner.accessToken,
        body: {
          kind: 'group',
          name: `Pin group ${i}`,
          memberIds: [ravi.user.userId, mia.user.userId],
        },
      });
      extra.push(c.body.conversationId);
    }
    expect((await pin(owner, extra)).status).toBe(200);
    const sixth = await pin(owner, [group.conversationId]);
    expect(sixth.status).toBe(400);
    await pin(owner, extra, false);
    expect((await pin(owner, [group.conversationId])).status).toBe(200);
    await pin(owner, [group.conversationId], false);
  });
});

describe('My Personal Space', () => {
  it('is gone, and what somebody kept there is neither shown nor deleted', async () => {
    const t = h.app.get(TenantDb).for(owner.tenant.tenantId);
    const at = new Date();
    const old = await t.conversations.insertOne({
      workspaceId: owner.workspaceId,
      kind: 'personal',
      name: 'My Personal Space',
      topic: null,
      dmKey: `self:${owner.user.userId}`,
      createdBy: owner.user.userId,
      createdAt: at,
      archivedAt: null,
      lastChangeSequence: 1,
      lastMessageAt: at,
    } as never);
    await t.conversation_members.insertOne({
      conversationId: old._id,
      userId: owner.user.userId,
      role: 'owner',
      joinedAt: at,
    } as never);
    expect((await list(owner)).some((c) => c.kind === 'personal')).toBe(false);
    for (const p of ['', '/messages'])
      expect(
        (await api(h, 'GET', `/v1/conversations/${old._id}${p}`, { token: owner.accessToken }))
          .status,
      ).toBe(404);
    const note = await api(h, 'POST', `/v1/conversations/${old._id}/messages`, {
      token: owner.accessToken,
      body: { clientMessageId: uuidv7(), content: { text: 'note', mentions: [] } },
    });
    expect(note.status).toBe(404);
    expect((await api(h, 'GET', '/v1/personal-space', { token: owner.accessToken })).status).toBe(
      404,
    );
    expect(await t.conversations.countDocuments({ _id: old._id })).toBe(1);
  });
});

describe('Reminders', () => {
  let target: Message;
  let reminder: Reminder;
  const fire = (at: Date) => h.app.get(ChatSpacesService).fireDue(at);

  it('sets a reminder on any message you can read (idempotent, synced)', async () => {
    target = (
      await api<Message[]>(h, 'GET', `/v1/conversations/${group.conversationId}/messages`, {
        token: owner.accessToken,
      })
    ).body.find((m) => m.content.text === 'Wave 4 tracker is ready')!;
    const sock = await connect(h, owner.accessToken);
    const ev = nextEvent(sock, 'reminder:updated', (r) => r.messageId === target.messageId);
    const body = {
      clientReminderId: uuidv7(),
      messageId: target.messageId,
      remindAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      note: 'Check the tracker',
    };
    const r = await api<Reminder>(h, 'POST', '/v1/reminders', { token: owner.accessToken, body });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'scheduled', preview: 'Wave 4 tracker is ready' });
    reminder = r.body;
    await ev;
    sock.disconnect();
    const again = await api<Reminder>(h, 'POST', '/v1/reminders', {
      token: owner.accessToken,
      body,
    });
    expect(again.body.reminderId).toBe(reminder.reminderId);
    const listed = await api<{ items: Reminder[] }>(h, 'GET', '/v1/reminders', {
      token: owner.accessToken,
    });
    expect(listed.body.items.map((x) => x.reminderId)).toEqual([reminder.reminderId]);
    const ownersOnly = await text(owner, dm.conversationId, 'Only for Ravi');
    // Someone who can't read the message can't set one (and learns nothing).
    const outsider = (
      await api(h, 'POST', '/v1/reminders', {
        token: mia.accessToken,
        body: { ...body, clientReminderId: uuidv7(), messageId: ownersOnly.messageId },
      })
    ).status;
    expect(outsider).toBe(404);
  });

  it('refuses times in the past', async () => {
    const r = await api(h, 'POST', '/v1/reminders', {
      token: owner.accessToken,
      body: {
        clientReminderId: uuidv7(),
        messageId: target.messageId,
        remindAt: new Date(Date.now() - 60_000).toISOString(),
      },
    });
    expect(r.status).toBe(400);
  });

  it('fires once: a notification that opens the message itself', async () => {
    const sock = await connect(h, owner.accessToken);
    const note = nextEvent(sock, 'notification:new', (n) => n.kind === 'reminder');
    expect(await fire(new Date(Date.now() + 10_000))).toBe(0); // not due yet
    expect(await fire(new Date(Date.now() + 31 * 60_000))).toBe(1);
    expect(await fire(new Date(Date.now() + 31 * 60_000))).toBe(0);
    const n: Notification = await note;
    expect(n.preview).toContain('Check the tracker');
    sock.disconnect();
    expect(n).toMatchObject({
      conversationId: group.conversationId,
      messageId: target.messageId,
    });
    const fired = await api<{ items: Reminder[] }>(h, 'GET', '/v1/reminders?status=fired', {
      token: owner.accessToken,
    });
    expect(fired.body.items[0]).toMatchObject({ status: 'fired' });
  });

  it('snoozes a fired reminder and cancels it', async () => {
    const s = await api<Reminder>(h, 'PATCH', `/v1/reminders/${reminder.reminderId}`, {
      token: owner.accessToken,
      body: { remindAt: new Date(Date.now() + 3600_000).toISOString() },
    });
    expect(s.body.status).toBe('scheduled');
    const c = await api<Reminder>(h, 'DELETE', `/v1/reminders/${reminder.reminderId}`, {
      token: owner.accessToken,
    });
    expect(c.body.status).toBe('cancelled');
    expect(await fire(new Date(Date.now() + 2 * 3600_000))).toBe(0);
    // Someone else's reminder looks like it does not exist.
    expect(
      (await api(h, 'DELETE', `/v1/reminders/${reminder.reminderId}`, { token: ravi.accessToken }))
        .status,
    ).toBe(404);
  });
});

describe('in the personal (SampConnect Network) account too', () => {
  it('archives and fires reminders there', async () => {
    const link = async (s: Session) =>
      (
        await api<Session>(h, 'POST', '/v1/network/link', {
          token: s.accessToken,
          body: { device: device() },
        })
      ).body;
    const a = await link(owner);
    // Someone outside the organization: colleagues chat in their work chat (docs/unified-app.md).
    const b = await link((await registerTenant(h, 'Outside Panels')).session);
    expect(a.tenant.tenantId).not.toBe(owner.tenant.tenantId);
    const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
      token: a.accessToken,
      body: { clientActionId: uuidv7(), toUserId: b.user.userId, circle: 'friends', message: 'Hi' },
    });
    await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
      token: b.accessToken,
      body: { clientActionId: uuidv7(), accept: true, circle: 'friends' },
    });
    const chat = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: a.accessToken,
        body: { kind: 'dm', memberIds: [b.user.userId] },
      })
    ).body;
    const m = await text(b, chat.conversationId, 'Dinner on Friday?');
    expect((await archive(a, [chat.conversationId])).status).toBe(200);
    expect((await mine(a, chat.conversationId)).myArchivedAt).toBeTruthy();
    const found = await api<SearchResponse>(
      h,
      'GET',
      '/v1/conversations/my-archive/search?q=dinner',
      { token: a.accessToken },
    );
    expect(found.status).toBe(200);
    expect(found.body.messages.items.map((x) => x.messageId)).toEqual([m.messageId]);

    const r = await api<Reminder>(h, 'POST', '/v1/reminders', {
      token: a.accessToken,
      body: {
        clientReminderId: uuidv7(),
        messageId: m.messageId,
        remindAt: new Date(Date.now() + 60_000).toISOString(),
      },
    });
    expect(r.status).toBe(200);
    expect(await h.app.get(ChatSpacesService).fireDue(new Date(Date.now() + 120_000))).toBe(1);
    const news = await api<{ notifications: Notification[] }>(h, 'GET', '/v1/notifications', {
      token: a.accessToken,
    });
    expect(JSON.stringify(news.body)).toContain(m.messageId);
  });
});
