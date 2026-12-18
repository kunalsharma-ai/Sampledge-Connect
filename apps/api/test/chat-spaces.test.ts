import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PERSONAL_SPACE_NAME,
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
const personal = async (s: Session) =>
  (await api<Conversation>(h, 'GET', '/v1/personal-space', { token: s.accessToken })).body;
const upload = async (s: Session, c: string, fileName: string, mimeType: string) => {
  const bytes = Buffer.from(`bytes of ${fileName}`);
  const t = await api<UploadTicket>(h, 'POST', '/v1/uploads', {
    token: s.accessToken,
    body: {
      conversationId: c,
      fileName,
      mimeType,
      sizeBytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    },
  });
  await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: bytes,
  });
  return (
    await api<Attachment>(h, 'POST', `/v1/uploads/${t.body.uploadId}/complete`, {
      token: s.accessToken,
    })
  ).body;
};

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
  let space: Conversation;

  it('exists for everyone, once, with only its owner in it', async () => {
    space = await personal(owner);
    expect(space.kind).toBe('personal');
    expect(space.name).toBe(PERSONAL_SPACE_NAME);
    expect(space.memberIds).toEqual([owner.user.userId]);
    expect((await personal(owner)).conversationId).toBe(space.conversationId);
    const listed = (await list(owner)).filter((c) => c.kind === 'personal');
    expect(listed.map((c) => c.conversationId)).toEqual([space.conversationId]);
  });

  it('takes notes, files, edits, deletes and pins', async () => {
    const note = await text(owner, space.conversationId, 'Call the panel vendor about Q4');
    expect(note.senderId).toBe(owner.user.userId);
    const edited = await api<Message>(h, 'PATCH', `/v1/messages/${note.messageId}`, {
      token: owner.accessToken,
      body: { content: { text: 'Call the panel vendor about Q4 pricing', mentions: [] } },
    });
    expect(edited.status).toBe(200);
    const pdf = await upload(owner, space.conversationId, 'brief.pdf', 'application/pdf');
    await send(owner, space.conversationId, { attachmentIds: [pdf.attachmentId] });
    const img = await upload(owner, space.conversationId, 'whiteboard.png', 'image/png');
    await send(owner, space.conversationId, { attachmentIds: [img.attachmentId] });
    await text(owner, space.conversationId, 'Deck: https://example.com/deck');
    const gone = await text(owner, space.conversationId, 'scratch');
    expect(
      (await api(h, 'DELETE', `/v1/messages/${gone.messageId}`, { token: owner.accessToken }))
        .status,
    ).toBe(200);
    const pin = await api<Message>(h, 'PUT', `/v1/messages/${note.messageId}/pin`, {
      token: owner.accessToken,
    });
    expect(pin.body.pinned).toBeTruthy();
  });

  it('receives forwards from other chats with their files', async () => {
    const csv = await upload(ravi, group.conversationId, 'quota.csv', 'text/csv');
    const src = await send(ravi, group.conversationId, {
      content: { text: 'quota sheet', mentions: [] },
      attachmentIds: [csv.attachmentId],
    });
    const fwd = await send(owner, space.conversationId, { forwardOf: src.messageId });
    expect(fwd.metadata.forwarded).toMatchObject({ text: 'quota sheet' });
    expect(fwd.attachments.map((a) => a.fileName)).toEqual(['quota.csv']);
  });

  it('filters and searches saved items, and labels them', async () => {
    const items = (f: string) =>
      api<{ items: Message[]; labels: { label: string; count: number }[] }>(
        h,
        'GET',
        `/v1/personal-space/items?${f}`,
        { token: owner.accessToken },
      );
    expect(
      (await items('filter=documents')).body.items.map((m) => m.attachments[0]?.fileName),
    ).toEqual(['quota.csv', 'brief.pdf']);
    expect((await items('filter=photos')).body.items).toHaveLength(1);
    expect((await items('filter=links')).body.items[0]!.content.text).toContain('example.com');
    expect((await items('filter=pinned')).body.items).toHaveLength(1);
    expect((await items('q=vendor')).body.items).toHaveLength(1);
    expect((await items('q=scratch')).body.items).toHaveLength(0); // deleted
    const oldest = (await items('order=oldest')).body.items[0]!;
    expect(oldest.content.text).toContain('panel vendor');

    const sock = await connect(h, owner.accessToken);
    const upd = nextEvent(sock, 'message:updated', (m) => m.messageId === oldest.messageId);
    const r = await api<Message>(h, 'PUT', `/v1/messages/${oldest.messageId}/labels`, {
      token: owner.accessToken,
      body: { labels: ['To do', ' to do ', 'Vendors'] },
    });
    expect(r.status).toBe(200);
    expect(r.body.metadata.labels).toEqual(['To do', 'Vendors']);
    await upd;
    sock.disconnect();
    const byLabel = await items('label=Vendors');
    expect(byLabel.body.items.map((m) => m.messageId)).toEqual([oldest.messageId]);
    expect(byLabel.body.labels).toEqual([
      { label: 'To do', count: 1 },
      { label: 'Vendors', count: 1 },
    ]);
    // Labels are for your Personal Space only.
    const msg = (
      await api<Message[]>(h, 'GET', `/v1/conversations/${dm.conversationId}/messages`, {
        token: owner.accessToken,
      })
    ).body[0]!;
    expect(
      (
        await api(h, 'PUT', `/v1/messages/${msg.messageId}/labels`, {
          token: owner.accessToken,
          body: { labels: ['x'] },
        })
      ).status,
    ).toBe(400);
  });

  it('is private: nobody else can find, open, join or post in it', async () => {
    const id = space.conversationId;
    expect((await list(ravi)).some((c) => c.conversationId === id)).toBe(false);
    for (const [m, p, b] of [
      ['GET', `/v1/conversations/${id}`, undefined],
      ['GET', `/v1/conversations/${id}/messages`, undefined],
      ['POST', `/v1/conversations/${id}/join`, undefined],
      [
        'POST',
        `/v1/conversations/${id}/messages`,
        { clientMessageId: uuidv7(), content: { text: 'hi', mentions: [] } },
      ],
    ] as const) {
      expect((await api(h, m, p, { token: ravi.accessToken, body: b })).status).toBe(404);
    }
    const s = await api<SearchResponse>(h, 'GET', '/v1/search?q=vendor', {
      token: ravi.accessToken,
    });
    expect(s.body.messages.items).toHaveLength(0);
    expect(
      (
        await api(h, 'POST', `/v1/conversations/${id}/members`, {
          token: owner.accessToken,
          body: { userIds: [ravi.user.userId] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api(h, 'PATCH', `/v1/conversations/${id}`, {
          token: owner.accessToken,
          body: { archived: true },
        })
      ).status,
    ).toBe(400);
    // Ravi has his own, separate space.
    expect((await personal(ravi)).conversationId).not.toBe(id);
  });

  it('is never archived and stays in the main list', async () => {
    const r = await archive(owner, [space.conversationId]);
    expect(r.body.conversations).toHaveLength(0);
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
    // Someone who can't read the message can't set one (and learns nothing).
    const outsider = (
      await api(h, 'POST', '/v1/reminders', {
        token: mia.accessToken,
        body: { ...body, clientReminderId: uuidv7(), messageId: (await personalNote()).messageId },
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

  it('fires once: a card in your Personal Space plus a notification', async () => {
    const sock = await connect(h, owner.accessToken);
    const note = nextEvent(sock, 'notification:new', (n) => n.kind === 'reminder');
    expect(await fire(new Date(Date.now() + 10_000))).toBe(0); // not due yet
    expect(await fire(new Date(Date.now() + 31 * 60_000))).toBe(1);
    expect(await fire(new Date(Date.now() + 31 * 60_000))).toBe(0);
    const n: Notification = await note;
    expect(n.preview).toContain('Check the tracker');
    sock.disconnect();
    const space = await personal(owner);
    expect(n.conversationId).toBe(space.conversationId);
    const card = (
      await api<Message[]>(h, 'GET', `/v1/conversations/${space.conversationId}/messages`, {
        token: owner.accessToken,
      })
    ).body.find((m) => m.messageId === n.messageId)!;
    expect(card.metadata.reminder).toMatchObject({
      reminderId: reminder.reminderId,
      messageId: target.messageId,
      conversationId: group.conversationId,
    });
    const fired = await api<{ items: Reminder[] }>(h, 'GET', '/v1/reminders?status=fired', {
      token: owner.accessToken,
    });
    expect(fired.body.items[0]).toMatchObject({ status: 'fired', cardMessageId: card.messageId });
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

async function personalNote() {
  const space = await personal(owner);
  return (
    await api<Message[]>(h, 'GET', `/v1/conversations/${space.conversationId}/messages`, {
      token: owner.accessToken,
    })
  ).body[0]!;
}

describe('in the personal (SampConnect Network) account too', () => {
  it('archives, keeps a Personal Space and fires reminders there', async () => {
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

    const space = await personal(a);
    expect(space.kind).toBe('personal');
    expect(space.tenantId).toBe(a.tenant.tenantId);
    const fwd = await send(a, space.conversationId, { forwardOf: m.messageId });
    expect(fwd.metadata.forwarded).toMatchObject({ text: 'Dinner on Friday?' });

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
    const items = await api<{ items: Message[] }>(
      h,
      'GET',
      '/v1/personal-space/items?filter=reminders',
      { token: a.accessToken },
    );
    expect(items.body.items.some((x) => !!x.metadata.reminder)).toBe(true);
  });
});
