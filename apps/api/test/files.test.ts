import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Attachment,
  type Conversation,
  type DeleteFilesResult,
  type FileList,
  type Message,
  type Session,
  type UploadTicket,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let olga: Session;
let group: Conversation;
let channel: Conversation;

async function share(s: Session, c: Conversation, fileName: string, mimeType: string) {
  const bytes = Buffer.from(`${fileName} bytes`);
  const t = await api<UploadTicket>(h, 'POST', '/v1/uploads', {
    token: s.accessToken,
    body: {
      conversationId: c.conversationId,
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
  const a = await api<Attachment>(h, 'POST', `/v1/uploads/${t.body.uploadId}/complete`, {
    token: s.accessToken,
  });
  await api(h, 'POST', `/v1/conversations/${c.conversationId}/messages`, {
    token: s.accessToken,
    body: {
      clientMessageId: uuidv7(),
      content: { text: '', mentions: [] },
      attachmentIds: [a.body.attachmentId],
    },
  });
  return a.body;
}
const list = async (s: Session, q: Record<string, string> = {}) =>
  (await api<FileList>(h, 'GET', `/v1/files?${new URLSearchParams(q)}`, { token: s.accessToken }))
    .body;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  olga = await inviteAndLogin(h, owner, t.slug, 'Olga Novak');
  const mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  group = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', name: 'Bid team', memberIds: [ravi.user.userId, mia.user.userId] },
    })
  ).body;
  channel = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'channel_public', name: 'general-files' },
    })
  ).body;
  await share(
    owner,
    group,
    'pricing.xlsx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  await share(ravi, group, 'site-photo.png', 'image/png');
  await share(owner, channel, 'brief.pdf', 'application/pdf');
  await share(owner, channel, 'export.zip', 'application/zip');
  // Uploaded but never sent: not listed.
  const bytes = Buffer.from('draft');
  await api(h, 'POST', '/v1/uploads', {
    token: owner.accessToken,
    body: {
      conversationId: channel.conversationId,
      fileName: 'draft.txt',
      mimeType: 'text/plain',
      sizeBytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    },
  });
});
afterAll(() => h.close());

describe('files', () => {
  it('lists shared files newest first with kind and storage', async () => {
    const r = await list(owner);
    expect(r.items.map((f) => f.fileName)).toEqual([
      'export.zip',
      'brief.pdf',
      'site-photo.png',
      'pricing.xlsx',
    ]);
    expect(r.items.map((f) => f.kind)).toEqual(['other', 'documents', 'images', 'documents']);
    expect(r.items.every((f) => f.storage === 'connect' && f.messageId)).toBe(true);
  });

  it('only shows files from conversations the caller can open', async () => {
    expect((await list(olga)).items.map((f) => f.fileName)).toEqual(['export.zip', 'brief.pdf']);
    expect((await list(olga, { in: group.conversationId })).items).toEqual([]);
  });

  it('filters by kind, person, conversation and name, and pages with a cursor', async () => {
    expect((await list(owner, { kind: 'documents' })).items.map((f) => f.fileName)).toEqual([
      'brief.pdf',
      'pricing.xlsx',
    ]);
    expect((await list(owner, { kind: 'images' })).items.map((f) => f.fileName)).toEqual([
      'site-photo.png',
    ]);
    expect((await list(owner, { kind: 'other' })).items.map((f) => f.fileName)).toEqual([
      'export.zip',
    ]);
    expect((await list(owner, { from: ravi.user.userId })).items).toHaveLength(1);
    expect((await list(owner, { in: group.conversationId })).items).toHaveLength(2);
    expect((await list(owner, { q: 'PRIC' })).items.map((f) => f.fileName)).toEqual([
      'pricing.xlsx',
    ]);
    const p1 = await list(owner, { limit: '3' });
    expect(p1.items).toHaveLength(3);
    expect(p1.nextBefore).not.toBeNull();
    const p2 = await list(owner, { limit: '3', before: p1.nextBefore! });
    expect(p2.items.map((f) => f.fileName)).toEqual(['pricing.xlsx']);
    expect(p2.nextBefore).toBeNull();
  });
});

describe('deleting files from the Files screen', () => {
  const del = async (s: Session, ids: string[], dryRun = false) =>
    api<DeleteFilesResult>(h, 'POST', '/v1/files/delete', {
      token: s.accessToken,
      body: { attachmentIds: ids, dryRun },
    });
  const byName = async (s: Session) => new Map((await list(s)).items.map((f) => [f.fileName, f]));

  it('marks what each person may delete', async () => {
    const forRavi = await byName(ravi);
    expect(forRavi.get('site-photo.png')?.canDelete).toBe(true); // his own
    expect(forRavi.get('pricing.xlsx')?.canDelete).toBe(false); // the owner's
    const forOwner = await byName(owner);
    // Group owner (and workspace owner in it) moderates: may delete Ravi's file too.
    expect(forOwner.get('site-photo.png')?.canDelete).toBe(true);
    // Olga reads the public channel without being in it: nothing there is hers to delete.
    const forOlga = await byName(olga);
    expect(forOlga.get('brief.pdf')?.canDelete).toBe(false);
    expect([...forOwner.values()].every((f) => f.held === false)).toBe(true);
  });

  it('in a DM only the sender can delete a file', async () => {
    const dm = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: owner.accessToken,
        body: { kind: 'dm', memberIds: [ravi.user.userId] },
      })
    ).body;
    const a = await share(owner, dm, 'dm-notes.txt', 'text/plain');
    const mine = (await byName(owner)).get('dm-notes.txt');
    const theirs = (await byName(ravi)).get('dm-notes.txt');
    expect(mine?.canDelete).toBe(true);
    expect(theirs?.canDelete).toBe(false);
    const r = await del(ravi, [a.attachmentId]);
    expect(r.body).toMatchObject({ deleted: [], denied: [a.attachmentId] });
    expect((await del(owner, [a.attachmentId])).body.deleted).toEqual([a.attachmentId]);
  });

  it('refuses other people’s files and a dry run deletes nothing', async () => {
    const files = await byName(ravi);
    const pricing = files.get('pricing.xlsx')!.attachmentId;
    const photo = files.get('site-photo.png')!.attachmentId;
    const r = await del(ravi, [pricing, photo, 'nosuchfile00000000000001'], true);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ deleted: [photo], held: [], dryRun: true });
    expect(r.body.denied.sort()).toEqual([pricing, 'nosuchfile00000000000001'].sort());
    expect((await byName(ravi)).has('site-photo.png')).toBe(true);
  });

  it('deletes your own file for everyone; the message says it was deleted', async () => {
    const photo = (await byName(ravi)).get('site-photo.png')!;
    const r = await del(ravi, [photo.attachmentId]);
    expect(r.body.deleted).toEqual([photo.attachmentId]);
    expect(r.body.bytes).toBeGreaterThan(0);
    expect((await byName(owner)).has('site-photo.png')).toBe(false);
    const msgs = await api<Message[]>(
      h,
      'GET',
      `/v1/conversations/${group.conversationId}/messages`,
      { token: owner.accessToken },
    );
    const m = msgs.body.find((x) => x.messageId === photo.messageId);
    expect(m?.attachments?.[0]?.deletedAt).toBeTruthy();
    // Its link stops working.
    const url = await api(h, 'GET', `/v1/attachments/${photo.attachmentId}/url`, {
      token: owner.accessToken,
    });
    expect(url.status).toBe(404);
  });

  it('keeps files under a legal hold and says so', async () => {
    const hold = await api(h, 'POST', '/v1/compliance/holds', {
      token: owner.accessToken,
      body: {
        name: 'Tender review',
        reason: 'Audit of the tender files requested by finance',
        authorityReference: 'AUD/2026/7',
        scope: { conversationIds: [channel.conversationId] },
      },
    });
    expect(hold.status).toBe(201);
    const brief = (await byName(owner)).get('brief.pdf')!;
    expect(brief.held).toBe(true);
    expect(brief.canDelete).toBe(true);
    const r = await del(owner, [brief.attachmentId]);
    expect(r.body).toMatchObject({ deleted: [], held: [brief.attachmentId] });
    expect((await byName(owner)).has('brief.pdf')).toBe(true);
  });
});
