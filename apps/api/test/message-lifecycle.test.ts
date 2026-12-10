import { createHash } from 'node:crypto';
import type { Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Attachment,
  type Conversation,
  type DeleteResult,
  type Message,
  type RecentlyDeletedActionResult,
  type RecentlyDeletedList,
  type SendMessageAck,
  type Session,
  type SyncResponse,
  type UploadTicket,
} from '@sampledge/contracts';
import { MessageLifecycleService } from '../src/messages/message-lifecycle.service.js';
import { MONGO_DB } from '../src/database/database.module.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let dm: Conversation;
let group: Conversation;

const send = async (s: Session, c: string, t: string, attachmentIds: string[] = []) => {
  const r = await api<SendMessageAck>(h, 'POST', `/v1/conversations/${c}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: uuidv7(), content: { text: t, mentions: [] }, attachmentIds },
  });
  if (r.status !== 200) throw new Error(`send ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.message;
};
const del = (s: Session, id: string, scope?: 'me' | 'everyone') =>
  api<Message>(h, 'DELETE', `/v1/messages/${id}${scope ? `?scope=${scope}` : ''}`, {
    token: s.accessToken,
  });
const restore = (s: Session, items: { id: string; type: 'message' | 'chat' }[]) =>
  api<RecentlyDeletedActionResult>(h, 'POST', '/v1/recently-deleted/restore', {
    token: s.accessToken,
    body: { items },
  });
const recentlyDeleted = async (s: Session) =>
  (await api<RecentlyDeletedList>(h, 'GET', '/v1/recently-deleted', { token: s.accessToken })).body;
const history = async (s: Session, c: string) =>
  (
    await api<Message[]>(h, 'GET', `/v1/conversations/${c}/messages?limit=100`, {
      token: s.accessToken,
    })
  ).body;
const syncAll = async (s: Session, c: string, after = 0) =>
  (
    await api<SyncResponse>(h, 'POST', '/v1/sync', {
      token: s.accessToken,
      body: {
        cursors: [{ conversationId: c, afterChangeSequence: after }],
        limitPerConversation: 500,
      },
    })
  ).body;
const changes = async (s: Session, c: string, after = 0) =>
  (await syncAll(s, c, after)).results.find((r) => r.conversationId === c)?.changes ?? [];
const conv = async (s: Session, id: string) =>
  (await api<Conversation>(h, 'GET', `/v1/conversations/${id}`, { token: s.accessToken })).body;
const sweep = (at: Date) => h.app.get(MessageLifecycleService).sweep(at);
const rawDb = () => h.app.get<Db>(MONGO_DB);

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
});
afterAll(() => h.close());

describe('Delete for me', () => {
  it('hides a message on my devices only, waits in Recently Deleted, and restores', async () => {
    const m = await send(ravi, dm.conversationId, 'only hide this for me');
    const r = await del(owner, m.messageId, 'me');
    expect(r.status).toBe(200);
    expect(r.body.hiddenForMe).toBe(true);
    expect(r.body.content.text).toBe('');

    // My devices learn through sync; the other person still has it.
    const mineNow = (await changes(owner, dm.conversationId)).find(
      (x) => x.messageId === m.messageId,
    );
    expect(mineNow?.hiddenForMe).toBe(true);
    const theirs = (await changes(ravi, dm.conversationId)).find(
      (x) => x.messageId === m.messageId,
    );
    expect(theirs?.hiddenForMe).toBeUndefined();
    expect(theirs?.content.text).toBe('only hide this for me');
    expect((await history(owner, dm.conversationId)).some((x) => x.messageId === m.messageId)).toBe(
      false,
    );
    expect((await history(ravi, dm.conversationId)).some((x) => x.messageId === m.messageId)).toBe(
      true,
    );

    const list = await recentlyDeleted(owner);
    const item = list.items.find((i) => i.id === m.messageId)!;
    expect(item).toMatchObject({ type: 'message', scope: 'me', kind: 'text' });
    expect(item.preview).toBe('only hide this for me');
    expect(list.days).toBe(30);
    expect((await recentlyDeleted(ravi)).items.some((i) => i.id === m.messageId)).toBe(false);

    const back = await restore(owner, [{ id: m.messageId, type: 'message' }]);
    expect(back.body.done).toHaveLength(1);
    expect(back.body.messages[0]!.content.text).toBe('only hide this for me');
    const after = (await changes(owner, dm.conversationId)).find(
      (x) => x.messageId === m.messageId,
    );
    expect(after?.hiddenForMe).toBeUndefined();
    expect(after?.content.text).toBe('only hide this for me');
  });

  it('works on other people’s messages and on several at once', async () => {
    const a = await send(ravi, group.conversationId, 'one');
    const b = await send(mia, group.conversationId, 'two');
    const r = await api<DeleteResult>(h, 'POST', '/v1/messages/delete', {
      token: owner.accessToken,
      body: { messageIds: [a.messageId, b.messageId], scope: 'me' },
    });
    expect(r.status).toBe(200);
    expect(r.body.messages.every((m) => m.hiddenForMe)).toBe(true);
    expect(r.body.failed).toEqual([]);
    expect(r.body.undoUntil).toBeTruthy();
  });

  it('“Delete now” keeps it hidden but it can no longer be restored', async () => {
    const m = await send(ravi, dm.conversationId, 'purge me');
    await del(owner, m.messageId, 'me');
    const p = await api<RecentlyDeletedActionResult>(h, 'POST', '/v1/recently-deleted/purge', {
      token: owner.accessToken,
      body: { items: [{ id: m.messageId, type: 'message' }] },
    });
    expect(p.body.done).toHaveLength(1);
    expect((await recentlyDeleted(owner)).items.some((i) => i.id === m.messageId)).toBe(false);
    const r = await restore(owner, [{ id: m.messageId, type: 'message' }]);
    expect(r.body.failed[0]!.reason).toMatch(/can’t be restored/);
    expect((await history(owner, dm.conversationId)).some((x) => x.messageId === m.messageId)).toBe(
      false,
    );
  });
});

describe('Delete for everyone and Undo', () => {
  it('erases it for everyone; only the deleter can undo, and only while the server allows', async () => {
    const m = await send(owner, group.conversationId, 'oops, wrong chat');
    await api(h, 'PATCH', `/v1/messages/${m.messageId}`, {
      token: owner.accessToken,
      body: { content: { text: 'oops, wrong chat!', mentions: [] } },
    });
    const r = await del(owner, m.messageId, 'everyone');
    expect(r.status).toBe(200);
    expect(r.body.deletedAt).toBeTruthy();
    expect(r.body.content.text).toBe('');
    const seen = (await changes(ravi, group.conversationId)).find(
      (x) => x.messageId === m.messageId,
    );
    expect(seen?.deletedAt).toBeTruthy();

    // Someone else can't take it back.
    expect((await restore(ravi, [{ id: m.messageId, type: 'message' }])).body.failed).toHaveLength(
      1,
    );
    const u = await restore(owner, [{ id: m.messageId, type: 'message' }]);
    expect(u.body.done).toHaveLength(1);
    expect(u.body.messages[0]!.content.text).toBe('oops, wrong chat!');
    expect(u.body.messages[0]!.deletedAt).toBeNull();
    // The edit history came back with it.
    const edits = await api<{ versions: unknown[] }>(
      h,
      'GET',
      `/v1/messages/${m.messageId}/edits`,
      {
        token: ravi.accessToken,
      },
    );
    expect(edits.body.versions.length).toBeGreaterThan(1);
    const again = (await changes(ravi, group.conversationId)).find(
      (x) => x.messageId === m.messageId,
    );
    expect(again?.content.text).toBe('oops, wrong chat!');
  });

  it('after the Undo window it is gone for good', async () => {
    const m = await send(owner, group.conversationId, 'gone for good');
    await del(owner, m.messageId);
    const done = await sweep(new Date(Date.now() + 11_000));
    expect(done.trashed).toBeGreaterThanOrEqual(1);
    const r = await restore(owner, [{ id: m.messageId, type: 'message' }]);
    expect(r.body.done).toHaveLength(0);
    expect(r.body.failed[0]!.reason).toMatch(/can’t be restored/);
  });

  it('the organization’s time limit stops senders but not moderators, and never Delete for me', async () => {
    const policy = await api(h, 'PUT', '/v1/admin/message-editing', {
      token: owner.accessToken,
      body: {
        allowEditing: true,
        editWindowMinutes: null,
        historyVisibleTo: 'everyone',
        deleteWindowMinutes: 5,
      },
    });
    expect(policy.status).toBe(200);
    const old = await send(ravi, group.conversationId, 'sent long ago');
    await rawDb()
      .collection('messages')
      .updateOne(
        { _id: old.messageId as never },
        { $set: { createdAt: new Date(Date.now() - 3_600_000) } },
      );
    const r = await del(ravi, old.messageId, 'everyone');
    expect(r.status).toBe(403);
    expect(JSON.stringify(r.body)).toMatch(/delete it for yourself/);
    expect((await del(ravi, old.messageId, 'me')).status).toBe(200);
    // The group owner moderates: no limit.
    expect((await del(owner, old.messageId, 'everyone')).status).toBe(200);
    await api(h, 'PUT', '/v1/admin/message-editing', {
      token: owner.accessToken,
      body: { allowEditing: true, editWindowMinutes: null, historyVisibleTo: 'everyone' },
    });
  });
});

describe('Delete chat', () => {
  it('clears and hides the chat for me; a new message brings it back empty; restore brings history back', async () => {
    const first = await send(ravi, dm.conversationId, 'before the delete');
    const r = await api<Conversation>(
      h,
      'POST',
      `/v1/conversations/${dm.conversationId}/delete-for-me`,
      {
        token: owner.accessToken,
      },
    );
    expect(r.status).toBe(200);
    expect(r.body.myDeletedAt).toBeTruthy();
    expect(r.body.myClearedThrough).toBeGreaterThanOrEqual(first.serverSequence);
    expect(await history(owner, dm.conversationId)).toEqual([]);
    expect((await history(ravi, dm.conversationId)).length).toBeGreaterThan(0);
    expect((await conv(ravi, dm.conversationId)).myDeletedAt).toBeUndefined();
    const listed = (await recentlyDeleted(owner)).items.find((i) => i.id === dm.conversationId);
    expect(listed).toMatchObject({ type: 'chat', kind: 'chat' });

    const next = await send(ravi, dm.conversationId, 'are you there?');
    await new Promise((res) => setTimeout(res, 150));
    const back = await conv(owner, dm.conversationId);
    expect(back.myDeletedAt).toBeUndefined();
    expect((await history(owner, dm.conversationId)).map((m) => m.messageId)).toEqual([
      next.messageId,
    ]);

    const restored = await restore(owner, [{ id: dm.conversationId, type: 'chat' }]);
    expect(restored.body.done).toHaveLength(1);
    expect(restored.body.conversations[0]!.myClearedThrough).toBeUndefined();
    expect(
      (await history(owner, dm.conversationId)).some((m) => m.messageId === first.messageId),
    ).toBe(true);
  });
});

describe('Disappearing messages', () => {
  it('group admins set the timer, everyone sees a notice, and the server erases messages and files', async () => {
    const refused = await api(h, 'PUT', `/v1/conversations/${group.conversationId}/disappearing`, {
      token: ravi.accessToken,
      body: { seconds: 86_400 },
    });
    expect(refused.status).toBe(403);
    const r = await api<Conversation>(
      h,
      'PUT',
      `/v1/conversations/${group.conversationId}/disappearing`,
      {
        token: owner.accessToken,
        body: { seconds: 7 * 86_400 },
      },
    );
    expect(r.status).toBe(200);
    expect(r.body.disappearingSeconds).toBe(7 * 86_400);
    expect((await conv(mia, group.conversationId)).disappearingSeconds).toBe(7 * 86_400);
    const notice = (await history(mia, group.conversationId)).at(-1)!;
    expect(notice.messageType).toBe('system');
    expect(notice.content.text).toMatch(/7 days/);

    const bytes = Buffer.from('a photo');
    const t = await api<UploadTicket>(h, 'POST', '/v1/uploads', {
      token: mia.accessToken,
      body: {
        conversationId: group.conversationId,
        fileName: 'photo.png',
        mimeType: 'image/png',
        sizeBytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      },
    });
    await fetch(h.url + t.body.uploadUrl, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${mia.accessToken}`,
        'content-type': 'application/octet-stream',
      },
      body: bytes,
    });
    const file = (
      await api<Attachment>(h, 'POST', `/v1/uploads/${t.body.uploadId}/complete`, {
        token: mia.accessToken,
      })
    ).body;
    const m = await send(mia, group.conversationId, 'see you soon', [file.attachmentId]);
    expect(typeof m.metadata.expiresAt).toBe('string');
    const at = Date.parse(m.metadata.expiresAt as string);
    expect(at - Date.now()).toBeGreaterThan(7 * 86_400_000 - 60_000);

    // Not due yet: nothing happens.
    expect((await sweep(new Date())).expired).toBe(0);
    // Past the time, whether or not anyone is online.
    expect((await sweep(new Date(at + 1000))).expired).toBe(1);
    const gone = (await changes(ravi, group.conversationId)).find(
      (x) => x.messageId === m.messageId,
    )!;
    expect(gone.metadata.expired).toBe(true);
    expect(gone.content.text).toBe('');
    expect(gone.attachments).toEqual([]);
    const a = await rawDb()
      .collection('attachments')
      .findOne({ _id: file.attachmentId as never });
    expect(a?.deletedAt).toBeTruthy();

    const off = await api<Conversation>(
      h,
      'PUT',
      `/v1/conversations/${group.conversationId}/disappearing`,
      {
        token: owner.accessToken,
        body: { seconds: null },
      },
    );
    expect(off.body.disappearingSeconds).toBeUndefined();
    const plain = await send(mia, group.conversationId, 'this one stays');
    expect(plain.metadata.expiresAt).toBeUndefined();
  });

  it('either person can set it in a one-to-one chat; custom times are checked', async () => {
    const r = await api<Conversation>(
      h,
      'PUT',
      `/v1/conversations/${dm.conversationId}/disappearing`,
      {
        token: ravi.accessToken,
        body: { seconds: 90 * 60 },
      },
    );
    expect(r.status).toBe(200);
    expect(r.body.disappearingSeconds).toBe(5400);
    const bad = await api(h, 'PUT', `/v1/conversations/${dm.conversationId}/disappearing`, {
      token: ravi.accessToken,
      body: { seconds: 10 },
    });
    expect(bad.status).toBe(400);
  });
});

describe('Theme for both', () => {
  const aurora = { name: 'Aurora', background: { kind: 'preset', presetId: 'aurora' } };
  const notes = async (s: Session) =>
    (
      await api<{ items: { kind: string; conversationId: string | null }[] }>(
        h,
        'GET',
        '/v1/notifications',
        { token: s.accessToken },
      )
    ).body.items;

  it('either person shares a theme in a one-to-one chat; the other is told', async () => {
    const before = (await notes(owner)).length;
    const r = await api<Conversation>(h, 'PUT', `/v1/conversations/${dm.conversationId}/theme`, {
      token: ravi.accessToken,
      body: { theme: aurora },
    });
    expect(r.status).toBe(200);
    expect(r.body.sharedTheme).toMatchObject({ name: 'Aurora', setBy: ravi.user.userId });
    // The other person sees it on their copy of the chat, and gets a notice and a notification.
    expect((await conv(owner, dm.conversationId)).sharedTheme?.name).toBe('Aurora');
    const last = (await history(owner, dm.conversationId)).at(-1)!;
    expect(last.messageType).toBe('system');
    expect(last.content.text).toContain('“Aurora” for both of you');
    const after = await notes(owner);
    expect(after.length).toBe(before + 1);
    expect(after[0]).toMatchObject({ kind: 'alert', conversationId: dm.conversationId });
  });

  it('checks the theme and the organization rules', async () => {
    const bad = await api(h, 'PUT', `/v1/conversations/${dm.conversationId}/theme`, {
      token: ravi.accessToken,
      body: { theme: { name: 'x', background: { kind: 'preset', presetId: 'nope' } } },
    });
    expect(bad.status).toBe(400);
    const pic = await api(h, 'PUT', `/v1/conversations/${dm.conversationId}/theme`, {
      token: ravi.accessToken,
      body: {
        theme: { name: 'Pic', background: { kind: 'image', imageId: 'a'.repeat(32) } },
      },
    });
    expect(pic.status).toBe(400);
  });

  it('only group admins share a theme in a group; removing it is announced', async () => {
    const denied = await api(h, 'PUT', `/v1/conversations/${group.conversationId}/theme`, {
      token: mia.accessToken,
      body: { theme: aurora },
    });
    expect(denied.status).toBe(403);
    const ok = await api<Conversation>(
      h,
      'PUT',
      `/v1/conversations/${group.conversationId}/theme`,
      { token: owner.accessToken, body: { theme: aurora } },
    );
    expect(ok.body.sharedTheme?.name).toBe('Aurora');
    const off = await api<Conversation>(
      h,
      'DELETE',
      `/v1/conversations/${group.conversationId}/theme`,
      { token: owner.accessToken },
    );
    expect(off.status).toBe(200);
    expect(off.body.sharedTheme).toBeUndefined();
    const last = (await history(mia, group.conversationId)).at(-1)!;
    expect(last.content.text).toBe('Removed the shared chat theme.');
  });
});
