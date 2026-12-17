import { createHash } from 'node:crypto';
import { existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { unzipSync, strFromU8 } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type AdminStorage,
  type Attachment,
  type ClearStorageResult,
  type Conversation,
  type MyStorage,
  type Session,
  type StorageExportLink,
  type StorageFilePage,
  type UploadTicket,
  type WorkspaceCapacity,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { FILE_STORAGE, GridFsStorage, type FileStorage } from '../src/attachments/file-storage.js';
import { StorageJobs } from '../src/storage/storage-jobs.js';
import {
  api,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
let consoleAdmin: Session;
let owner: Session;
let ravi: Session;
let olga: Session;
let tenantId: string;
let group: Conversation;
let dm: Conversation;

type Res<T> = { status: number; body: T & { error?: { message: string; details?: any } } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body }) as Promise<Res<T>>;

/** Uploads and sends a file; returns the upload ticket response when refused. */
async function send(
  s: Session,
  c: Conversation | null,
  fileName: string,
  mimeType: string,
  size: number,
  opts: { status?: boolean } = {},
) {
  const bytes = Buffer.alloc(size, fileName.charCodeAt(0));
  const t = await as<UploadTicket>(
    s,
    'POST',
    opts.status ? '/v1/network/status-media' : '/v1/uploads',
    opts.status
      ? { fileName, mimeType, sizeBytes: size }
      : {
          conversationId: c!.conversationId,
          fileName,
          mimeType,
          sizeBytes: size,
          sha256: createHash('sha256').update(bytes).digest('hex'),
        },
  );
  if (t.status >= 300) return { refused: t } as const;
  await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: bytes,
  });
  const a = await as<Attachment>(s, 'POST', `/v1/uploads/${t.body.uploadId}/complete`);
  if (c)
    await as(s, 'POST', `/v1/conversations/${c.conversationId}/messages`, {
      clientMessageId: uuidv7(),
      content: { text: '', mentions: [] },
      attachmentIds: [a.body.attachmentId],
    });
  return { attachment: a.body } as const;
}

beforeAll(async () => {
  h = await startHarness();
  const hq = await registerTenant(h, 'SampConnect HQ');
  consoleAdmin = hq.session;
  await grantPlatformRole(h, consoleAdmin, 'owner');
  const ws = await registerTenant(h, 'Frequent Research');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  ravi = await inviteAndLogin(h, owner, ws.slug, 'Ravi Kumar');
  olga = await inviteAndLogin(h, owner, ws.slug, 'Olga Novak');
  group = (
    await as<Conversation>(owner, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Bid team',
      memberIds: [ravi.user.userId, olga.user.userId],
    })
  ).body;
  dm = (
    await as<Conversation>(ravi, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [olga.user.userId],
    })
  ).body;
}, 90_000);

afterAll(async () => {
  await h?.close();
});

describe('console capacity and owner shares', () => {
  it('a new workspace follows the console default (1 GB)', async () => {
    const r = await as<WorkspaceCapacity>(
      consoleAdmin,
      'GET',
      `/v1/platform/orgs/${tenantId}/storage`,
    );
    expect(r.status).toBe(200);
    expect(r.body.capacityBytes).toBe(1024 ** 3);
    expect(r.body.source).toBe('default');
  });

  it('only the console sets a workspace’s capacity', async () => {
    expect(
      (await as(owner, 'PUT', `/v1/platform/orgs/${tenantId}/storage`, { capacityBytes: 10 }))
        .status,
    ).toBe(403);
    const r = await as<WorkspaceCapacity>(
      consoleAdmin,
      'PUT',
      `/v1/platform/orgs/${tenantId}/storage`,
      {
        capacityBytes: 3000,
      },
    );
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ capacityBytes: 3000, source: 'workspace', members: 3 });
  });

  it('members can’t manage storage; the owner can’t give out more than the capacity', async () => {
    expect((await as(ravi, 'GET', '/v1/admin/storage')).status).toBe(403);
    const over = await as(owner, 'PUT', '/v1/admin/storage/policy', {
      memberDefaultBytes: 1200,
      retention: { enabled: false, days: 365, kinds: [] },
    });
    expect(over.status).toBe(409);
    expect(over.body.error?.message).toMatch(/gives out/);
    const ok = await as<AdminStorage>(owner, 'PUT', '/v1/admin/storage/policy', {
      memberDefaultBytes: 800,
      retention: { enabled: false, days: 365, kinds: [] },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.capacity.allocatedBytes).toBe(2400);
    expect(ok.body.unallocatedBytes).toBe(600);
    const r = await as<AdminStorage>(
      owner,
      'PUT',
      `/v1/admin/storage/members/${ravi.user.userId}`,
      {
        bytes: 1400,
      },
    );
    expect(r.status).toBe(200);
    expect(r.body.members.find((m) => m.userId === ravi.user.userId)).toMatchObject({
      allocationBytes: 1400,
      limitBytes: 1400,
    });
  });
});

describe('uploads are checked against the share and the workspace', () => {
  it('files go to the folder store, one folder per workspace and person, not MongoDB', async () => {
    const r = await send(olga, group, 'brief.pdf', 'application/pdf', 300);
    expect('attachment' in r).toBe(true);
    const row = await h.app
      .get(TenantDb)
      .for(tenantId)
      .attachments.findOne({ _id: (r as { attachment: Attachment }).attachment.attachmentId });
    expect(row?.storageKey).toMatch(
      new RegExp(`^fs:${tenantId}/${olga.user.userId}/Documents/\\d{4}-\\d{2}/`),
    );
    expect(row?.storage?.backend).toBe('disk');
    const root = (h.app.get(FILE_STORAGE) as unknown as { disk: { root: string } }).disk.root;
    expect(existsSync(join(root, row!.storageKey!.slice(3)))).toBe(true);
    const gridfs = await h.app
      .get(TenantDb)
      .raw.collection('attachment_files.files')
      .countDocuments();
    expect(gridfs).toBe(0);
  });

  it('refuses an upload over the person’s share with a clear message', async () => {
    await send(olga, group, 'photo.jpg', 'image/jpeg', 400);
    const r = await send(olga, group, 'big.mp4', 'video/mp4', 200);
    expect('refused' in r).toBe(true);
    const res = (r as { refused: Res<unknown> }).refused;
    expect(res.status).toBe(413);
    expect(res.body.error?.message).toMatch(/Your storage is full|needs more space than is left/);
    expect(res.body.error?.details).toMatchObject({
      reason: 'storage',
      scope: 'me',
      limitBytes: 800,
    });
  });

  it('refuses when the workspace pool is used up', async () => {
    await send(ravi, dm, 'deck.pptx', 'application/vnd.ms-powerpoint', 1300);
    await send(owner, group, 'a.png', 'image/png', 700);
    // 300 + 400 + 1300 + 700 = 2700 of 3000. Owner has 100 left in their share, workspace 300.
    const r = await send(owner, group, 'b.png', 'image/png', 90);
    expect('attachment' in r).toBe(true);
    // 2790 of 3000 used. The console lowers the capacity: Ravi is within his share (1400)
    // but the workspace isn't.
    await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/storage`, { capacityBytes: 2800 });
    const full = await send(ravi, dm, 'c.png', 'image/png', 50);
    expect((full as { refused: Res<unknown> }).refused.body.error?.details).toMatchObject({
      scope: 'workspace',
      limitBytes: 2800,
    });
    expect((full as { refused: Res<unknown> }).refused.body.error?.message).toMatch(
      /Your workspace has used/,
    );
    await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/storage`, { capacityBytes: 3000 });
  });
});

describe('Manage storage', () => {
  it('shows usage by type and chat, and the biggest files first', async () => {
    const me = await as<MyStorage>(olga, 'GET', '/v1/storage/me');
    expect(me.status).toBe(200);
    expect(me.body.account).toBe('workspace');
    expect(me.body.me).toMatchObject({
      usedBytes: 700,
      limitBytes: 800,
      source: 'default',
      files: 2,
    });
    expect(me.body.store).toBe('disk');
    expect(me.body.byKind.map((k) => k.kind).sort()).toEqual(['documents', 'photos']);
    expect(me.body.byChat[0]).toMatchObject({ title: 'Bid team', bytes: 700, files: 2 });
    const files = await as<StorageFilePage>(olga, 'GET', '/v1/storage/me/files?sort=largest');
    expect(files.body.items.map((f) => f.fileName)).toEqual(['photo.jpg', 'brief.pdf']);
    expect(files.body.totalBytes).toBe(700);
    expect(files.body.items[0]!.thumbUrl).toBeTruthy();
    const ravis = await as<MyStorage>(ravi, 'GET', '/v1/storage/me');
    expect(ravis.body.byChat[0]!.title).toBe('Olga Novak');
  });

  it('downloads my files and a chat export as ZIPs', async () => {
    const link = await as<StorageExportLink>(olga, 'POST', '/v1/storage/me/export', {
      selection: { kinds: ['photos', 'documents'] },
    });
    expect(link.status).toBe(200);
    expect(link.body.files).toBe(2);
    const zip = unzipSync(
      new Uint8Array(
        await (
          await fetch(link.body.url.startsWith('http') ? link.body.url : h.url + link.body.url)
        ).arrayBuffer(),
      ),
    );
    expect(Object.keys(zip).sort()).toEqual(['Documents/brief.pdf', 'Photos/photo.jpg']);
    expect(zip['Photos/photo.jpg']!.length).toBe(400);

    const chat = await as<StorageExportLink>(olga, 'POST', '/v1/storage/me/export', {
      chatId: group.conversationId,
    });
    expect(chat.status).toBe(200);
    const c = unzipSync(
      new Uint8Array(
        await (
          await fetch(chat.body.url.startsWith('http') ? chat.body.url : h.url + chat.body.url)
        ).arrayBuffer(),
      ),
    );
    expect(Object.keys(c)).toContain('chat.txt');
    expect(strFromU8(c['chat.txt']!)).toMatch(/Bid team/);
    expect(Object.keys(c).filter((n) => n !== 'chat.txt').length).toBe(4);
  });

  it('frees space by deleting files (asks first with a dry run)', async () => {
    const dry = await as<ClearStorageResult>(olga, 'POST', '/v1/storage/me/clear', {
      selection: { kinds: ['photos'] },
      dryRun: true,
    });
    expect(dry.body).toMatchObject({ files: 1, bytes: 400, held: 0, dryRun: true });
    expect(dry.body.me.usedBytes).toBe(700);
    const done = await as<ClearStorageResult>(olga, 'POST', '/v1/storage/me/clear', {
      selection: { kinds: ['photos'] },
    });
    expect(done.body).toMatchObject({ files: 1, bytes: 400, dryRun: false });
    expect(done.body.me.usedBytes).toBe(300);
    // The message shows the file as deleted, and the bytes are gone.
    const row = await h.app
      .get(TenantDb)
      .for(tenantId)
      .attachments.findOne({ uploaderId: olga.user.userId, fileName: 'photo.jpg' });
    expect(row?.deletedAt).toBeTruthy();
    expect(row?.storageKey).toBeNull();
    // Now the upload that was refused fits.
    expect('attachment' in (await send(olga, group, 'big.mp4', 'video/mp4', 200))).toBe(true);
  });

  it('can’t delete someone else’s files', async () => {
    const theirs = await as<StorageFilePage>(ravi, 'GET', '/v1/storage/me/files');
    const r = await as<ClearStorageResult>(olga, 'POST', '/v1/storage/me/clear', {
      selection: { attachmentIds: theirs.body.items.map((i) => i.attachmentId) },
    });
    expect(r.body.files).toBe(0);
  });
});

describe('legal holds and retention', () => {
  it('files under a legal hold can’t be deleted; retention skips them too', async () => {
    const hold = await as(owner, 'POST', '/v1/compliance/holds', {
      name: 'Vendor dispute',
      reason: 'Notice of arbitration received from the vendor',
      authorityReference: 'ARB/2026/114',
      scope: { conversationIds: [group.conversationId] },
    });
    expect(hold.status).toBe(201);
    const files = await as<StorageFilePage>(olga, 'GET', '/v1/storage/me/files');
    expect(files.body.items.every((f) => f.held)).toBe(true);
    const r = await as<ClearStorageResult>(olga, 'POST', '/v1/storage/me/clear', {
      selection: { conversationId: group.conversationId },
    });
    expect(r.body).toMatchObject({ files: 0, held: 2 });

    const set = await as<AdminStorage>(owner, 'PUT', '/v1/admin/storage/policy', {
      memberDefaultBytes: 800,
      retention: { enabled: true, days: 30, kinds: [] },
    });
    expect(set.body.holdActive).toBe(true);
    const n = await h.app.get(StorageJobs).runRetention(new Date(Date.now() + 40 * 86_400_000));
    // Ravi's DM file goes; the held group files stay.
    expect(n).toBe(1);
    expect((await as<MyStorage>(ravi, 'GET', '/v1/storage/me')).body.me.usedBytes).toBe(0);
    expect((await as<MyStorage>(olga, 'GET', '/v1/storage/me')).body.me.usedBytes).toBe(500);
  });
});

describe('older files move out of MongoDB', () => {
  it('relocates GridFS files into the folder store and they still download', async () => {
    const db = h.app.get(TenantDb);
    const id = 'legacy00000000000000001';
    const legacyKey = `${tenantId}/${id}`;
    await new GridFsStorage(db.raw).put(legacyKey, Readable.from([Buffer.from('old bytes')]), {
      tenantId,
      contentType: 'text/plain',
    });
    await db.for(tenantId).attachments.insertOne({
      _id: id,
      conversationId: dm.conversationId,
      uploaderId: ravi.user.userId,
      fileName: 'old.txt',
      mimeType: 'text/plain',
      sizeBytes: 9,
      storedBytes: 9,
      sha256: null,
      width: null,
      height: null,
      status: 'ready',
      storageKey: legacyKey,
      messageId: null,
      createdAt: new Date(),
      completedAt: new Date(),
      deletedAt: null,
      deletedBy: null,
    });
    expect(await h.app.get(StorageJobs).moveFromGridFs()).toBe(1);
    const row = await db.for(tenantId).attachments.findOne({ _id: id });
    expect(row?.storageKey).toBe(
      `fs:${tenantId}/${ravi.user.userId}/Documents/${row!.createdAt.toISOString().slice(0, 7)}/${id}`,
    );
    expect(await db.raw.collection('attachment_files.files').countDocuments()).toBe(0);
    const storage = h.app.get<FileStorage>(FILE_STORAGE);
    const chunks: Buffer[] = [];
    for await (const c of storage.get(row!.storageKey!)) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe('old bytes');
  });
});

describe('personal accounts', () => {
  it('get the console’s personal size, checked on every upload', async () => {
    const d = await as(consoleAdmin, 'PUT', '/v1/platform/storage/defaults', {
      workspaceBytes: 1024 ** 3,
      personalBytes: 500,
    });
    expect(d.status).toBe(200);
    const net = (await as<Session>(ravi, 'POST', '/v1/network/link', { device: device() })).body;
    const ok = await send(net, null, 'me.jpg', 'image/jpeg', 300, { status: true });
    expect('attachment' in ok).toBe(true);
    const no = await send(net, null, 'me2.jpg', 'image/jpeg', 300, { status: true });
    expect((no as { refused: Res<unknown> }).refused.body.error?.details).toMatchObject({
      scope: 'personal',
      limitBytes: 500,
    });
    const me = await as<MyStorage>(net, 'GET', '/v1/storage/me');
    expect(me.body).toMatchObject({ account: 'personal', workspace: null });
    expect(me.body.me).toMatchObject({ source: 'personal', limitBytes: 500, usedBytes: 300 });
    expect(me.body.byKind[0]!.kind).toBe('status');
  });
});

describe('missing bytes', () => {
  it('answers 404 (not a broken stream) when a file’s bytes are gone from the folder', async () => {
    const r = await send(olga, group, 'clip.mp4', 'video/mp4', 120);
    const id = (r as { attachment: Attachment }).attachment.attachmentId;
    const row = await h.app.get(TenantDb).for(tenantId).attachments.findOne({ _id: id });
    const links = await as<{ items: { url: string }[] }>(olga, 'POST', '/v1/attachments/urls', {
      attachmentIds: [id],
    });
    const url = links.body.items[0]!.url;
    const full = url.startsWith('http') ? url : h.url + url;
    expect((await fetch(full)).status).toBe(200);
    const root = (h.app.get(FILE_STORAGE) as unknown as { disk: { root: string } }).disk.root;
    unlinkSync(join(root, row!.storageKey!.slice(3)));
    expect((await fetch(full)).status).toBe(404);
  });
});
