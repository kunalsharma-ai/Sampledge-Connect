import { createHash } from 'node:crypto';
import type { Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  temporaryOf,
  uuidv7,
  type Attachment,
  type AttachmentUrl,
  type Conversation,
  type Message,
  type Notification,
  type SendMessageAck,
  type Session,
  type SyncResponse,
  type TemporaryOptions,
  type TemporaryView,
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

const send = async (
  s: Session,
  c: string,
  text: string,
  temporary?: TemporaryOptions,
  attachmentIds: string[] = [],
) => {
  const r = await api<SendMessageAck>(h, 'POST', `/v1/conversations/${c}/messages`, {
    token: s.accessToken,
    body: {
      clientMessageId: uuidv7(),
      content: { text, mentions: [] },
      attachmentIds,
      ...(temporary ? { temporary } : {}),
    },
  });
  if (r.status !== 200) throw new Error(`send ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.message;
};
const view = (s: Session, id: string) =>
  api<TemporaryView>(h, 'POST', `/v1/messages/${id}/view`, { token: s.accessToken });
const close = (s: Session, id: string) =>
  api(h, 'POST', `/v1/messages/${id}/view/close`, { token: s.accessToken });
const changes = async (s: Session, c: string) =>
  (
    await api<SyncResponse>(h, 'POST', '/v1/sync', {
      token: s.accessToken,
      body: { cursors: [{ conversationId: c, afterChangeSequence: 0 }], limitPerConversation: 500 },
    })
  ).body.results.find((r) => r.conversationId === c)?.changes ?? [];
const latest = async (s: Session, c: string, id: string) =>
  (await changes(s, c)).find((m) => m.messageId === id)!;
const sweep = (at: Date) => h.app.get(MessageLifecycleService).sweep(at);
const rawDb = () => h.app.get<Db>(MONGO_DB);
const fetchFile = (url: string) => fetch(url.startsWith('http') ? url : h.url + url);

async function upload(s: Session, c: string, name: string, mimeType: string) {
  const bytes = Buffer.from(`bytes of ${name}`);
  const t = await api<UploadTicket>(h, 'POST', '/v1/uploads', {
    token: s.accessToken,
    body: {
      conversationId: c,
      fileName: name,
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
}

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
      body: { kind: 'group', name: 'Snaps', memberIds: [ravi.user.userId, mia.user.userId] },
    })
  ).body;
});
afterAll(() => h.close());

describe('Temporary messages', () => {
  it('seals a view-once photo everywhere and serves it once, with session-bound links', async () => {
    const file = await upload(owner, dm.conversationId, 'beach.jpg', 'image/jpeg');
    const m = await send(owner, dm.conversationId, 'guess where', { mode: 'once' }, [
      file.attachmentId,
    ]);
    // Sealed for everyone, sender included: no text, no files, only what it is.
    expect(m.content.text).toBe('');
    expect(m.attachments).toEqual([]);
    expect(temporaryOf(m)).toMatchObject({ mode: 'once', views: 1, kind: 'image', files: 1 });
    const synced = await latest(ravi, dm.conversationId, m.messageId);
    expect(synced.content.text).toBe('');
    expect(synced.attachments).toEqual([]);
    const hist = await api<Message[]>(h, 'GET', `/v1/conversations/${dm.conversationId}/messages`, {
      token: ravi.accessToken,
    });
    expect(hist.body.find((x) => x.messageId === m.messageId)?.content.text).toBe('');

    // Ordinary file links are refused.
    expect(
      (await api(h, 'GET', `/v1/attachments/${file.attachmentId}/url`, { token: ravi.accessToken }))
        .status,
    ).toBe(404);
    const batch = await api<{ items: AttachmentUrl[] }>(h, 'POST', '/v1/attachments/urls', {
      token: ravi.accessToken,
      body: { attachmentIds: [file.attachmentId] },
    });
    expect(batch.body.items).toEqual([]);

    // Not searchable and push/notification previews never show the content.
    const search = await api<{ messages?: { items: Message[] } }>(h, 'GET', `/v1/search?q=guess`, {
      token: ravi.accessToken,
    });
    expect(JSON.stringify(search.body)).not.toContain(m.messageId);

    // A downloaded chat says what it was, never what was in it.
    const out = await fetch(`${h.url}/v1/conversations/${dm.conversationId}/export`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ravi.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ format: 'txt' }),
    });
    const text = await out.text();
    expect(text).toContain('View once photo');
    expect(text).not.toContain('guess where');
    expect(text).not.toContain('beach.jpg');

    // Ravi opens it: content + a link that works during the session only.
    const v = await view(ravi, m.messageId);
    expect(v.status).toBe(200);
    expect(v.body.text).toBe('guess where');
    expect(v.body.used).toBe(1);
    expect(v.body.left).toBe(0);
    expect(v.body.files[0]!.downloadUrl).toBeNull();
    const fileRes = await fetchFile(v.body.files[0]!.url);
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers.get('cache-control')).toBe('no-store');
    expect(await fileRes.text()).toBe('bytes of beach.jpg');
    // Asking for a download with a view link breaks the signature.
    const dl = await fetchFile(v.body.files[0]!.url + '&download=1');
    expect(dl.status).toBe(403);

    // Reopening while the session is open (a reload) doesn't count again.
    expect((await view(ravi, m.messageId)).body.used).toBe(1);

    // The sender sees it was opened, on every device, and gets a notification.
    const forSender = temporaryOf(await latest(owner, dm.conversationId, m.messageId))!;
    expect(forSender.viewers).toMatchObject([{ userId: ravi.user.userId, count: 1 }]);
    const notes = await api<{ items: Notification[] }>(h, 'GET', '/v1/notifications', {
      token: owner.accessToken,
    });
    const note = notes.body.items.find((n) => n.messageId === m.messageId)!;
    expect(note.preview).toBe('Opened your view once photo');

    // Closing the viewer kills the link and there are no views left.
    await close(ravi, m.messageId);
    const after = await fetchFile(v.body.files[0]!.url);
    expect(after.status).toBe(404);
    const again = await view(ravi, m.messageId);
    expect(again.status).toBe(410);
    expect(again.body).toMatchObject({ error: { code: 'GONE' } });

    // The last view of the last recipient: erased soon, bubble says "Opened".
    const doc = await rawDb()
      .collection('messages')
      .findOne({ _id: m.messageId as never });
    const due = Date.parse(doc!.metadata.expiresAt as string);
    expect(due - Date.now()).toBeLessThan(60_000);
    await sweep(new Date(due + 1000));
    const ended = await latest(owner, dm.conversationId, m.messageId);
    expect(ended.deletedAt).not.toBeNull();
    expect(temporaryOf(ended)!.ended?.reason).toBe('viewed');
    const a = await rawDb()
      .collection('attachments')
      .findOne({ _id: file.attachmentId as never });
    expect(a!.deletedAt).toBeTruthy();
    expect(a!.storageKey).toBeNull();
  });

  it('limits views per person in a group, with one replay, and the sender is never counted', async () => {
    const m = await send(ravi, group.conversationId, 'code is 4417', {
      mode: 'limited',
      maxViews: 2,
      allowReplay: true,
    });
    expect(temporaryOf(m)!.views).toBe(3);
    // The sender can look at their own as often as they like, without counting.
    expect((await view(ravi, m.messageId)).body.left).toBeNull();
    expect(temporaryOf(await latest(owner, group.conversationId, m.messageId))!.viewers).toEqual(
      [],
    );

    for (let i = 1; i <= 3; i++) {
      const v = await view(mia, m.messageId);
      expect(v.status).toBe(200);
      expect(v.body.used).toBe(i);
      await close(mia, m.messageId);
    }
    expect((await view(mia, m.messageId)).status).toBe(410);
    // Owner still has all three.
    const o = await view(owner, m.messageId);
    expect(o.body.left).toBe(2);
  });

  it('timed views end on the server, even if the app never closes them', async () => {
    const m = await send(owner, dm.conversationId, 'ten seconds', {
      mode: 'timed',
      viewSeconds: 10,
    });
    const v = await view(ravi, m.messageId);
    expect(v.body.viewSeconds).toBe(10);
    const ends = Date.parse(v.body.sessionEndsAt) - Date.now();
    expect(ends).toBeGreaterThan(10_000);
    expect(ends).toBeLessThan(30_000);
    // Pretend the session is over.
    await rawDb()
      .collection('messages')
      .updateOne(
        { _id: m.messageId as never },
        { $set: { 'viewSessions.0.endsAt': new Date(Date.now() - 1000) } },
      );
    expect((await view(ravi, m.messageId)).status).toBe(410);
  });

  it('expiring messages open freely until the time, then show Expired and notify', async () => {
    const m = await send(owner, group.conversationId, 'party at 8', {
      mode: 'expiring',
      expiresInSeconds: 3600,
    });
    expect(temporaryOf(m)!.views).toBeNull();
    for (let i = 0; i < 3; i++) {
      expect((await view(ravi, m.messageId)).status).toBe(200);
      await close(ravi, m.messageId);
    }
    const at = Date.parse(m.metadata.expiresAt as string);
    expect(at - Date.now()).toBeGreaterThan(3500_000);
    expect((await sweep(new Date(at + 1000))).expired).toBeGreaterThanOrEqual(1);
    const ended = await latest(mia, group.conversationId, m.messageId);
    expect(temporaryOf(ended)!.ended?.reason).toBe('expired');
    expect(ended.content.text).toBe('');
    expect((await view(mia, m.messageId)).status).toBe(410);
    // Mia never opened it: she is told it expired; the sender is told too.
    const miaNotes = await api<{ items: Notification[] }>(h, 'GET', '/v1/notifications', {
      token: mia.accessToken,
    });
    expect(miaNotes.body.items.find((n) => n.messageId === m.messageId)?.preview).toMatch(
      /expired before you opened it/,
    );
    const ownerNotes = await api<{ items: Notification[] }>(h, 'GET', '/v1/notifications', {
      token: owner.accessToken,
    });
    expect(ownerNotes.body.items.find((n) => n.messageId === m.messageId)?.preview).toMatch(
      /expired before everyone opened it/,
    );
  });

  it('enforces forward, save, download and keep permissions', async () => {
    const file = await upload(owner, dm.conversationId, 'plan.pdf', 'application/pdf');
    const locked = await send(owner, dm.conversationId, 'secret plan', { mode: 'once' }, [
      file.attachmentId,
    ]);
    const fwd = await api(h, 'POST', `/v1/conversations/${group.conversationId}/messages`, {
      token: ravi.accessToken,
      body: {
        clientMessageId: uuidv7(),
        content: { text: '', mentions: [] },
        forwardOf: locked.messageId,
      },
    });
    expect(fwd.status).toBe(403);
    expect(
      (
        await api(h, 'PUT', `/v1/messages/${locked.messageId}/bookmark`, {
          token: ravi.accessToken,
        })
      ).status,
    ).toBe(403);
    expect(
      (await api(h, 'POST', `/v1/messages/${locked.messageId}/keep`, { token: ravi.accessToken }))
        .status,
    ).toBe(403);
    // Can't be edited either.
    const edit = await api(h, 'PATCH', `/v1/messages/${locked.messageId}`, {
      token: owner.accessToken,
      body: { content: { text: 'changed', mentions: [] } },
    });
    expect(edit.status).toBe(409);

    const file2 = await upload(owner, dm.conversationId, 'menu.pdf', 'application/pdf');
    const open = await send(
      owner,
      dm.conversationId,
      'menu',
      { mode: 'once', allowForward: true, allowSave: true, allowDownload: true },
      [file2.attachmentId],
    );
    const v = await view(ravi, open.messageId);
    expect(v.body.canKeep).toBe(true);
    const dl = v.body.files[0]!.downloadUrl!;
    const res = await fetchFile(dl);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toMatch(/^attachment/);
    const kept = await api<Message>(h, 'POST', `/v1/messages/${open.messageId}/keep`, {
      token: ravi.accessToken,
    });
    expect(kept.status).toBe(200);
    await close(ravi, open.messageId);
    // Kept: opens again beyond the limit.
    expect((await view(ravi, open.messageId)).status).toBe(200);
    const forwarded = await api<SendMessageAck>(
      h,
      'POST',
      `/v1/conversations/${group.conversationId}/messages`,
      {
        token: ravi.accessToken,
        body: {
          clientMessageId: uuidv7(),
          content: { text: '', mentions: [] },
          forwardOf: open.messageId,
        },
      },
    );
    expect(forwarded.status).toBe(200);
  });

  it('never outlives the chat’s disappearing timer and rejects bad options', async () => {
    await api(h, 'PUT', `/v1/conversations/${dm.conversationId}/disappearing`, {
      token: owner.accessToken,
      body: { seconds: 3600 },
    });
    const m = await send(owner, dm.conversationId, 'short', { mode: 'once' });
    expect(Date.parse(m.metadata.expiresAt as string) - Date.now()).toBeLessThanOrEqual(3600_000);
    await api(h, 'PUT', `/v1/conversations/${dm.conversationId}/disappearing`, {
      token: owner.accessToken,
      body: { seconds: null },
    });
    const bad = await api(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
      token: owner.accessToken,
      body: {
        clientMessageId: uuidv7(),
        content: { text: 'x', mentions: [] },
        temporary: { mode: 'limited', maxViews: 1 },
      },
    });
    expect(bad.status).toBe(400);
    // Outsiders can't open it.
    const other = await registerTenant(h);
    expect((await view(other.session, m.messageId)).status).toBe(404);
  });
});
