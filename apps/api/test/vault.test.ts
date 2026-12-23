import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { MongoClient } from 'mongodb';
import {
  uuidv7,
  type Attachment,
  type Conversation,
  type FileList,
  type MyStorage,
  type NotificationPage,
  type Session,
  type UploadTicket,
  type VaultBackupLinks,
  type VaultDeleteResult,
  type VaultDuplicates,
  type VaultFile,
  type VaultFileDetails,
  type VaultFilePage,
  type VaultFolder,
  type VaultOverview,
} from '@sampledge/contracts';
import {
  api,
  connect,
  grantPlatformRole,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
  device,
} from './harness.js';
import { VaultJobs } from '../src/vault/vault.jobs.js';
import { StorageJobs } from '../src/storage/storage-jobs.js';

/** Vault (docs/vault.md): uploads, chat files by reference, folders, Trash, warnings, backups. */
let h: Harness;
let owner: Session;
let ravi: Session;
let olga: Session;
let superAdmin: Session;
let group: Conversation;
let mongo: MongoClient;

type Err = { error?: { code: string; message: string; details?: { reason?: string } } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T & Err>(h, method as never, path, { token: s.accessToken, body });
const put = (s: Session, url: string, bytes: Buffer) =>
  fetch(h.url + url, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: new Uint8Array(bytes),
  });

async function vaultUpload(
  s: Session,
  fileName: string,
  content = `${fileName} bytes`,
  opts: { mimeType?: string; folderId?: string } = {},
) {
  const bytes = Buffer.from(content);
  const t = await as<UploadTicket>(s, 'POST', '/v1/vault/uploads', {
    fileName,
    mimeType: opts.mimeType ?? 'application/pdf',
    sizeBytes: bytes.length,
    folderId: opts.folderId ?? null,
  });
  if (t.status >= 300) return { status: t.status, body: t.body as unknown as VaultFile & Err };
  await put(s, t.body.uploadUrl, bytes);
  return as<VaultFile>(s, 'POST', `/v1/vault/uploads/${t.body.uploadId}/complete`);
}

async function chatFile(s: Session, c: Conversation, fileName: string, mimeType: string) {
  const bytes = Buffer.from(`${fileName} from chat`);
  const t = await as<UploadTicket>(s, 'POST', '/v1/uploads', {
    conversationId: c.conversationId,
    fileName,
    mimeType,
    sizeBytes: bytes.length,
  });
  await put(s, t.body.uploadUrl, bytes);
  const a = await as<Attachment>(s, 'POST', `/v1/uploads/${t.body.uploadId}/complete`);
  await as(s, 'POST', `/v1/conversations/${c.conversationId}/messages`, {
    clientMessageId: uuidv7(),
    content: { text: '', mentions: [] },
    attachmentIds: [a.body.attachmentId],
  });
  return a.body.attachmentId;
}

const list = async (s: Session, q: Record<string, string> = {}) =>
  (await as<VaultFilePage>(s, 'GET', `/v1/vault/files?${new URLSearchParams(q)}`)).body;
const names = async (s: Session, q: Record<string, string> = {}) =>
  (await list(s, q)).items.map((f) => f.fileName).sort();
const overview = async (s: Session) => (await as<VaultOverview>(s, 'GET', '/v1/vault')).body;
const folder = (s: Session, name: string, parentId: string | null = null) =>
  as<VaultFolder>(s, 'POST', '/v1/vault/folders', { name, parentId });
const alerts = async (s: Session, kind: string) =>
  (await as<NotificationPage>(s, 'GET', '/v1/notifications')).body.items.filter(
    (n) => n.kind === kind,
  );
const until = async (fn: () => Promise<boolean>) => {
  for (let i = 0; i < 50; i++) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('timed out');
};

beforeAll(async () => {
  h = await startHarness();
  mongo = await MongoClient.connect(h.mongoUrl);
  const hq = await registerTenant(h, 'SampConnect HQ');
  superAdmin = hq.session;
  await grantPlatformRole(h, superAdmin, 'owner');
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  olga = await inviteAndLogin(h, owner, t.slug, 'Olga Novak');
  group = (
    await as<Conversation>(owner, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Bid team',
      memberIds: [ravi.user.userId],
    })
  ).body;
});
afterAll(async () => {
  await mongo.close();
  await h.close();
});

describe('Vault', () => {
  it('keeps uploads private to the person, admins included', async () => {
    const up = await vaultUpload(ravi, 'passport.pdf');
    expect(up.status).toBe(200);
    expect(up.body).toMatchObject({ source: 'vault', chatTitle: null, folderId: null });
    const id = up.body.attachmentId;
    expect(await names(ravi, { view: 'mine' })).toEqual(['passport.pdf']);
    const link = await as<{ url: string }>(ravi, 'GET', `/v1/attachments/${id}/url`);
    expect(await (await fetch(h.url + link.body.url)).text()).toBe('passport.pdf bytes');
    // The workspace owner can't list, open, change or share it.
    expect(await names(owner)).toEqual([]);
    for (const [m, p, b] of [
      ['GET', `/v1/attachments/${id}/url`, undefined],
      ['GET', `/v1/vault/files/${id}`, undefined],
      ['PATCH', `/v1/vault/files/${id}`, { favourite: true }],
      ['POST', `/v1/vault/files/${id}/share`, { conversationId: group.conversationId }],
      ['POST', '/v1/vault/files/trash', { attachmentIds: [id] }],
      ['POST', '/v1/vault/files/copy', { attachmentIds: [id], folderId: null }],
    ] as const)
      expect((await as(owner, m, p, b)).status, `${m} ${p}`).toBeGreaterThanOrEqual(403);
    expect(
      (
        await as<{ items: unknown[] }>(owner, 'POST', '/v1/attachments/urls', {
          attachmentIds: [id],
        })
      ).body.items,
    ).toEqual([]);
    // Vault files are not chat files.
    expect((await as<FileList>(ravi, 'GET', '/v1/files')).body.items).toEqual([]);
  });

  it('collects chat files by reference, with who sent them and where', async () => {
    const sock = await connect(h, ravi.accessToken);
    const quote = await chatFile(owner, group, 'quote.pdf', 'application/pdf');
    await chatFile(owner, group, 'site.png', 'image/png');
    await chatFile(ravi, group, 'reply.docx', 'application/msword');
    sock.close();
    expect(await names(ravi, { view: 'received' })).toEqual(['quote.pdf', 'site.png']);
    expect(await names(ravi, { view: 'sent' })).toEqual(['reply.docx']);
    expect(await names(ravi)).toEqual(['passport.pdf', 'quote.pdf', 'reply.docx', 'site.png']);
    const f = (await list(ravi, { view: 'received', q: 'quote' })).items[0]!;
    expect(f).toMatchObject({
      attachmentId: quote,
      source: 'received',
      senderName: owner.user.displayName,
      chatTitle: 'Bid team',
      conversationId: group.conversationId,
    });
    expect(f.messageId).toBeTruthy();
    // Nobody outside the chat sees them, and nothing was stored twice.
    expect(await names(olga)).toEqual([]);
    expect(
      await mongo.db(h.dbName).collection('attachments').countDocuments({ fileName: 'quote.pdf' }),
    ).toBe(1);
  });

  it('searches by name, sender and tag, and filters by type and date', async () => {
    expect(await names(ravi, { q: owner.user.displayName.split(' ')[0]! })).toContain('quote.pdf');
    const f = (await list(ravi, { q: 'passport' })).items[0]!;
    await as(ravi, 'PATCH', `/v1/vault/files/${f.attachmentId}`, {
      tags: ['Identity', 'identity'],
    });
    expect((await list(ravi, { q: 'identity' })).items[0]).toMatchObject({ tags: ['Identity'] });
    expect(await names(ravi, { tag: 'Identity' })).toEqual(['passport.pdf']);
    expect(await names(ravi, { kind: 'images' })).toEqual(['site.png']);
    const today = new Date().toISOString().slice(0, 10);
    expect((await list(ravi, { since: today, until: today })).total).toBe(4);
    expect((await list(ravi, { until: '2020-01-01' })).total).toBe(0);
    // Pages don't overlap or skip.
    const a = await list(ravi, { limit: '3', sort: 'name' });
    const b = await list(ravi, { limit: '3', sort: 'name', offset: String(a.next) });
    expect([...a.items, ...b.items].map((x) => x.fileName)).toEqual([
      'passport.pdf',
      'quote.pdf',
      'reply.docx',
      'site.png',
    ]);
    expect(b.next).toBeNull();
  });

  it('organises files and folders: create, rename, move, copy', async () => {
    const clients = (await folder(ravi, 'Clients')).body;
    const acme = (await folder(ravi, 'Acme', clients.folderId)).body;
    expect((await folder(ravi, 'clients')).status).toBe(409);
    expect((await folder(owner, 'X', clients.folderId)).status).toBe(404);
    const quote = (await list(ravi, { q: 'quote' })).items[0]!;
    await as(ravi, 'POST', '/v1/vault/files/move', {
      attachmentIds: [quote.attachmentId],
      folderId: acme.folderId,
    });
    await vaultUpload(ravi, 'contract.pdf', 'contract', { folderId: acme.folderId });
    expect(await names(ravi, { folder: acme.folderId })).toEqual(['contract.pdf', 'quote.pdf']);
    expect(await names(ravi, { folder: 'none' })).not.toContain('quote.pdf');
    // Filing is personal: the sender's own Vault is unchanged.
    expect((await list(owner, { q: 'quote' })).items[0]).toMatchObject({ folderId: null });
    const loop = await as(ravi, 'PATCH', `/v1/vault/folders/${clients.folderId}`, {
      parentId: acme.folderId,
    });
    expect(loop.status).toBe(400);
    const renamed = await as<VaultFolder>(ravi, 'PATCH', `/v1/vault/folders/${acme.folderId}`, {
      name: 'Acme Ltd',
    });
    expect(renamed.body.name).toBe('Acme Ltd');
    // Copying a folder copies its files without using space.
    const before = (await as<MyStorage>(ravi, 'GET', '/v1/storage/me')).body.me.usedBytes;
    const copy = await as<VaultFolder>(ravi, 'POST', `/v1/vault/folders/${clients.folderId}/copy`, {
      parentId: null,
    });
    expect(copy.body.name).toBe('Clients (2)');
    const o = await overview(ravi);
    const sub = o.folders.find((f) => f.parentId === copy.body.folderId)!;
    expect(sub).toMatchObject({ name: 'Acme Ltd', files: 2 });
    expect((await as<MyStorage>(ravi, 'GET', '/v1/storage/me')).body.me.usedBytes).toBe(before);
    // Chat files can't be renamed (others see the name); uploads can.
    expect(
      (await as(ravi, 'PATCH', `/v1/vault/files/${quote.attachmentId}`, { fileName: 'x.pdf' }))
        .status,
    ).toBe(403);
  });

  it('favourites, recently opened and details follow the person to other devices', async () => {
    const f = (await list(ravi, { q: 'passport' })).items[0]!;
    const sock = await connect(h, ravi.accessToken);
    const heard = nextEvent(sock, 'vault:changed');
    await as(ravi, 'PATCH', `/v1/vault/files/${f.attachmentId}`, { favourite: true });
    expect(await heard).toMatchObject({ scope: 'files' });
    sock.close();
    await as(ravi, 'POST', `/v1/vault/files/${f.attachmentId}/opened`);
    const o = await overview(ravi);
    expect(o.counts.favourites).toBe(1);
    expect(o.recent.map((r) => r.fileName)).toEqual(['passport.pdf']);
    const d = (await as<VaultFileDetails>(ravi, 'GET', `/v1/vault/files/${f.attachmentId}`)).body;
    expect(d.activity.map((a) => a.action)).toContain('uploaded');
  });

  it('finds duplicates', async () => {
    await vaultUpload(ravi, 'scan.pdf', 'same content');
    await vaultUpload(ravi, 'scan-again.pdf', 'same content');
    const d = (await as<VaultDuplicates>(ravi, 'GET', '/v1/vault/duplicates')).body;
    expect(d.groups).toHaveLength(1);
    expect(d.groups[0]!.files.map((f) => f.fileName)).toEqual(['scan.pdf', 'scan-again.pdf']);
    expect(d.wastedBytes).toBe('same content'.length);
  });

  it('shares a file into a chat', async () => {
    const f = (await list(ravi, { q: 'contract', view: 'mine' })).items[0]!;
    const r = await as<Attachment>(ravi, 'POST', `/v1/vault/files/${f.attachmentId}/share`, {
      conversationId: group.conversationId,
    });
    expect(r.status).toBe(200);
    expect(r.body.conversationId).toBe(group.conversationId);
  });

  it('Trash brings files and folders back; only emptying it erases uploads', async () => {
    const top = (await folder(ravi, 'Old')).body;
    const sub = (await folder(ravi, 'Older', top.folderId)).body;
    await vaultUpload(ravi, 'old.pdf', 'old!', { folderId: sub.folderId });
    const site = (await list(ravi, { q: 'site' })).items[0]!;
    await as(ravi, 'POST', '/v1/vault/files/move', {
      attachmentIds: [site.attachmentId],
      folderId: sub.folderId,
    });
    await as(ravi, 'DELETE', `/v1/vault/folders/${top.folderId}`);
    let o = await overview(ravi);
    expect(o.trashedFolders.map((f) => f.name)).toEqual(['Old']);
    expect(await names(ravi, { view: 'trash' })).toEqual(['old.pdf']);
    // The chat file is still in the Vault, in no folder.
    expect((await list(ravi, { q: 'site' })).items[0]).toMatchObject({ folderId: null });
    await as(ravi, 'POST', `/v1/vault/folders/${top.folderId}/restore`);
    expect(await names(ravi, { folder: sub.folderId })).toEqual(['old.pdf', 'site.png']);

    // Permanent delete refuses anything that isn't in Trash.
    const old = (await list(ravi, { q: 'old' })).items[0]!;
    const nope = await as<VaultDeleteResult>(ravi, 'POST', '/v1/vault/files/delete', {
      attachmentIds: [old.attachmentId],
    });
    expect(nope.body.files).toBe(0);
    await as(ravi, 'DELETE', `/v1/vault/folders/${top.folderId}`);
    await as(ravi, 'POST', '/v1/vault/files/trash', { attachmentIds: [site.attachmentId] });
    const dry = await as<VaultDeleteResult>(ravi, 'POST', '/v1/vault/files/delete', {
      dryRun: true,
    });
    expect(dry.body).toMatchObject({ files: 1, bytes: 4, inChats: 1, dryRun: true });
    const used = (await as<MyStorage>(ravi, 'GET', '/v1/storage/me')).body.me.usedBytes;
    await as(ravi, 'POST', '/v1/vault/files/delete', {});
    expect((await as<MyStorage>(ravi, 'GET', '/v1/storage/me')).body.me.usedBytes).toBe(used - 4);
    o = await overview(ravi);
    expect(o.counts.trash).toBe(0);
    expect(o.trashedFolders).toEqual([]);
    // Gone from Ravi's Vault, still in the chat for everyone.
    expect(await names(ravi, { q: 'site' })).toEqual([]);
    expect((await list(owner, { q: 'site' })).items).toHaveLength(1);
    expect(
      (await as<FileList>(ravi, 'GET', `/v1/files?in=${group.conversationId}`)).body.items.map(
        (f) => f.fileName,
      ),
    ).toContain('site.png');
  });

  it('warns when storage fills up, refuses new files and deletes nothing', async () => {
    const mine = await names(olga);
    expect(mine).toEqual([]);
    await as(owner, 'PUT', `/v1/admin/storage/members/${olga.user.userId}`, { bytes: 1000 });
    await vaultUpload(olga, 'half.pdf', 'x'.repeat(500));
    // One file that is too big is not a full Vault.
    expect((await vaultUpload(olga, 'huge.pdf', 'x'.repeat(900))).status).toBe(413);
    await new Promise((r) => setTimeout(r, 300));
    expect(await alerts(olga, 'storage_alert')).toEqual([]);
    await vaultUpload(olga, 'more.pdf', 'y'.repeat(350));
    await until(async () => (await alerts(olga, 'storage_alert')).length === 1);
    expect((await alerts(olga, 'storage_alert'))[0]!.preview).toMatch(/of 1000 B used/);
    await vaultUpload(olga, 'last.pdf', 'z'.repeat(120));
    const full = await vaultUpload(olga, 'one-too-many.pdf', 'w'.repeat(100));
    expect(full.status).toBe(413);
    expect(full.body.error?.details?.reason).toBe('storage');
    await until(async () =>
      (await alerts(olga, 'storage_alert')).some((n) =>
        /Nothing you have was deleted/.test(n.preview),
      ),
    );
    // Replaced, not stacked.
    expect(await alerts(olga, 'storage_alert')).toHaveLength(1);
    expect(await names(olga)).toEqual(['half.pdf', 'last.pdf', 'more.pdf']);
  });

  it('reminds about end dates and backups, once each', async () => {
    const jobs = h.app.get(VaultJobs);
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const f = (await list(ravi, { q: 'passport' })).items[0]!;
    await as(ravi, 'PATCH', `/v1/vault/files/${f.attachmentId}`, { expiresOn: day(5) });
    expect((await overview(ravi)).expiring.map((x) => x.fileName)).toEqual(['passport.pdf']);
    expect((await jobs.remind()).expiry).toBe(1);
    expect((await jobs.remind()).expiry).toBe(0);
    expect((await alerts(ravi, 'vault_expiry'))[0]!.preview).toContain('passport.pdf runs out on');
    expect((await jobs.remind(Date.now() + 5 * 86_400_000)).expiry).toBe(1);
    const later = Date.now() + 31 * 86_400_000;
    // Ravi and Olga uploaded to their Vault; the owner never did and hears nothing.
    expect((await jobs.remind(later)).backup).toBe(2);
    expect((await jobs.remind(later)).backup).toBe(0);
    expect(await alerts(owner, 'vault_backup')).toEqual([]);
  });

  it('backs up everything in folders, and counts it only once downloaded', async () => {
    const r = await as<VaultBackupLinks>(ravi, 'POST', '/v1/vault/backup');
    expect(r.body.parts).toHaveLength(1);
    expect((await overview(ravi)).backup.lastAt).toBeNull();
    const zip = unzipSync(
      new Uint8Array(await (await fetch(h.url + r.body.parts[0]!.url)).arrayBuffer()),
    );
    const paths = Object.keys(zip);
    expect(paths).toContain('Clients/Acme Ltd/quote.pdf');
    expect(paths).toContain('My files/passport.pdf');
    expect(paths).toContain('From chats/Bid team/reply.docx');
    expect(strFromU8(zip['Clients/Acme Ltd/contract.pdf']!)).toBe('contract');
    expect(paths).toHaveLength(r.body.files);
    await until(async () => (await overview(ravi)).backup.lastAt !== null);
  });

  it('a personal account has its own Vault, apart from the work one', async () => {
    const link = await as<Session>(ravi, 'POST', '/v1/network/link', { device: device() });
    expect(link.status).toBe(200);
    const personal = link.body;
    expect(await names(personal)).toEqual([]);
    const up = await vaultUpload(personal, 'rent agreement.pdf');
    expect(up.status).toBe(200);
    expect(await names(personal)).toEqual(['rent agreement.pdf']);
    expect(await names(ravi)).not.toContain('rent agreement.pdf');
    const b = await as<VaultBackupLinks>(personal, 'POST', '/v1/vault/backup');
    expect(b.body.files).toBe(1);
    expect((await fetch(h.url + b.body.parts[0]!.url)).status).toBe(200);
  });

  it('retention never takes Vault files', async () => {
    const db = mongo.db(h.dbName);
    const tenantId = (await db.collection('attachments').findOne({ fileName: 'passport.pdf' }))!
      .tenantId as string;
    await as(owner, 'PUT', '/v1/admin/storage/policy', {
      memberDefaultBytes: null,
      retention: { enabled: true, days: 7, kinds: [] },
    });
    await h.app.get(StorageJobs).runRetention(new Date(Date.now() + 30 * 86_400_000));
    expect(await names(ravi, { view: 'mine' })).toContain('passport.pdf');
    expect(
      await db.collection('attachments').countDocuments({
        tenantId,
        conversationId: /^vault:/,
        deletedBy: null,
        deletedAt: { $ne: null },
      }),
    ).toBe(0);
    await as(owner, 'PUT', '/v1/admin/storage/policy', {
      memberDefaultBytes: null,
      retention: { enabled: false, days: 7, kinds: [] },
    });
  });

  it('the console can switch collecting, sharing and Vault off; reading stays', async () => {
    const tenantId = (await mongo
      .db(h.dbName)
      .collection('users')
      .findOne({ _id: ravi.user.userId as never }))!.tenantId as string;
    const set = (rules: Record<string, unknown>) =>
      as(superAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/entitlements`, { rules });
    expect((await set({ 'vault.collect': { access: 'off' } })).status).toBe(200);
    expect(await names(ravi, { view: 'received' })).toEqual([]);
    await set({ 'vault.sharing': { access: 'off' } });
    const f = (await list(ravi, { view: 'mine', q: 'passport' })).items[0]!;
    expect(
      (
        await as(ravi, 'POST', `/v1/vault/files/${f.attachmentId}/share`, {
          conversationId: group.conversationId,
        })
      ).status,
    ).toBe(403);
    await set({ 'vault.hub': { access: 'off' } });
    expect((await vaultUpload(ravi, 'new.pdf')).status).toBe(403);
    expect(await names(ravi, { view: 'mine' })).toContain('passport.pdf');
  });
});
