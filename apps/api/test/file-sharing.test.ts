import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Attachment,
  type Conversation,
  type FileSharingState,
  type SendMessageAck,
  type Session,
  type UploadProgress,
  type UploadTicket,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let meera: Session;
let dm: Conversation;
let group: Conversation;

const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(3000, 0x41)]);

async function ticket(
  s: Session,
  conversationId: string,
  fileName: string,
  bytes: Buffer,
  mime: string,
) {
  return api<UploadTicket>(h, 'POST', '/v1/uploads', {
    token: s.accessToken,
    body: {
      conversationId,
      fileName,
      mimeType: mime,
      sizeBytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    },
  });
}

const putRange = (
  s: Session,
  path: string,
  bytes: Buffer,
  start: number,
  end: number,
  total: number,
) =>
  fetch(h.url + path, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
      'content-range': `bytes ${start}-${end}/${total}`,
    },
    body: bytes.subarray(start, end + 1),
  });

const complete = (s: Session, id: string) =>
  api<Attachment>(h, 'POST', `/v1/uploads/${id}/complete`, { token: s.accessToken });

async function uploadWhole(
  s: Session,
  conversationId: string,
  fileName: string,
  bytes: Buffer,
  mime: string,
) {
  const t = await ticket(s, conversationId, fileName, bytes, mime);
  expect(t.status).toBe(201);
  const put = await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: bytes,
  });
  expect(put.status).toBe(200);
  return complete(s, t.body.uploadId);
}

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  meera = await inviteAndLogin(h, owner, t.slug, 'Meera Shah');
  dm = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    })
  ).body;
  group = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', name: 'Field team', memberIds: [ravi.user.userId] },
    })
  ).body;
});
afterAll(() => h.close());

describe('file sharing (docs/file-sharing.md)', () => {
  it('uploads in pieces, resumes from where the server stopped, and ignores repeated pieces', async () => {
    const bytes = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(25_000, 0x42)]);
    const t = await ticket(owner, dm.conversationId, 'Report.pdf', bytes, 'application/pdf');
    expect(t.status).toBe(201);
    const path = t.body.uploadUrl;

    expect((await putRange(owner, path, bytes, 0, 9_999, bytes.length)).status).toBe(200);
    // The same piece again (an accidental retry) is acknowledged without being written twice.
    const again = await putRange(owner, path, bytes, 0, 9_999, bytes.length);
    expect(((await again.json()) as UploadProgress).received).toBe(10_000);
    // A gap is refused with what the server has.
    const gap = await putRange(owner, path, bytes, 15_000, 19_999, bytes.length);
    expect(gap.status).toBe(409);

    const p = await api<UploadProgress>(h, 'GET', `/v1/uploads/${t.body.uploadId}`, {
      token: owner.accessToken,
    });
    expect(p.body).toMatchObject({ received: 10_000, sizeBytes: bytes.length, status: 'pending' });
    // Someone else can't see or add to the upload.
    const other = await api(h, 'GET', `/v1/uploads/${t.body.uploadId}`, {
      token: ravi.accessToken,
    });
    expect(other.status).toBe(404);

    expect((await putRange(owner, path, bytes, 10_000, 19_999, bytes.length)).status).toBe(200);
    const last = await putRange(owner, path, bytes, 20_000, bytes.length - 1, bytes.length);
    expect(((await last.json()) as UploadProgress).received).toBe(bytes.length);

    const done = await complete(owner, t.body.uploadId);
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ status: 'ready', sizeBytes: bytes.length });
    // The stored file is byte-for-byte the original.
    const url = await api<{ url: string }>(h, 'GET', `/v1/attachments/${t.body.uploadId}/url`, {
      token: owner.accessToken,
    });
    const got = Buffer.from(await (await fetch(h.url + url.body.url)).arrayBuffer());
    expect(got.equals(bytes)).toBe(true);
  });

  it('applies the workspace rules: size limit, kinds of files, blocked extensions', async () => {
    const start = await api<FileSharingState>(h, 'GET', '/v1/file-sharing', {
      token: owner.accessToken,
    });
    expect(start.body.canManage).toBe(true);
    expect(start.body.policy.maxFileMb).toBe(100);

    // Members can read the rules but not change them.
    const asRavi = await api<FileSharingState>(h, 'GET', '/v1/file-sharing', {
      token: ravi.accessToken,
    });
    expect(asRavi.body.canManage).toBe(false);
    const denied = await api(h, 'PUT', '/v1/file-sharing', {
      token: ravi.accessToken,
      body: { maxFileMb: 5 },
    });
    expect(denied.status).toBe(403);

    const set = await api<FileSharingState>(h, 'PUT', '/v1/file-sharing', {
      token: owner.accessToken,
      body: { maxFileMb: 1, allowed: { videos: false }, blockedExtensions: ['.PSD'] },
    });
    expect(set.status).toBe(200);
    expect(set.body.policy).toMatchObject({
      maxFileMb: 1,
      allowed: { videos: false, documents: true },
      blockedExtensions: ['psd'],
    });

    const big = await ticket(
      owner,
      group.conversationId,
      'big.pdf',
      Buffer.alloc(2 * 1024 * 1024),
      'application/pdf',
    );
    expect(big.status).toBe(400);
    expect(JSON.stringify(big.body)).toContain('up to 1 MB');
    const video = await ticket(
      owner,
      group.conversationId,
      'clip.mp4',
      Buffer.alloc(100),
      'video/mp4',
    );
    expect(JSON.stringify(video.body)).toContain('Videos aren’t allowed');
    const psd = await ticket(
      owner,
      group.conversationId,
      'art.psd',
      Buffer.alloc(100),
      'image/vnd.adobe.photoshop',
    );
    expect(JSON.stringify(psd.body)).toContain('.psd files aren’t allowed');
    const pdf = await ticket(owner, group.conversationId, 'ok.pdf', PDF, 'application/pdf');
    expect(pdf.status).toBe(201);

    // Back to the defaults for the other tests.
    await api(h, 'PUT', '/v1/file-sharing', { token: owner.accessToken, body: {} });
  });

  it('refuses programs and scripts in disguise', async () => {
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(500, 0x90)]);
    const disguised = await uploadWhole(
      owner,
      dm.conversationId,
      'invoice.pdf',
      exe,
      'application/pdf',
    );
    expect(disguised.status).toBe(400);
    expect(JSON.stringify(disguised.body)).toContain('Programs and scripts');

    const script = await uploadWhole(
      owner,
      dm.conversationId,
      'photo.png',
      Buffer.from('#!/bin/sh\nrm -rf ~'),
      'image/png',
    );
    expect(script.status).toBe(400);
    // A phone that saved a PNG under a .jpg name is fine.
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    expect(
      (await uploadWhole(owner, dm.conversationId, 'photo.jpg', png, 'image/jpeg')).status,
    ).toBe(200);

    const real = await uploadWhole(
      owner,
      dm.conversationId,
      'Notes.txt',
      Buffer.from('fine'),
      'text/plain',
    );
    expect(real.status).toBe(200);
  });

  it('uses the workspace ClamAV server when one is set', async () => {
    // A tiny fake clamd: PONG for pings, FOUND when the bytes contain "EICAR".
    const clam: Server = createServer((sock) => {
      let buf = Buffer.alloc(0);
      sock.on('data', (d) => {
        buf = Buffer.concat([buf, Buffer.from(d as Buffer)]);
        if (buf.toString('latin1').startsWith('zPING')) return sock.end('PONG\0');
        if (buf.length >= 4 && buf.subarray(buf.length - 4).equals(Buffer.alloc(4)))
          sock.end(buf.includes('EICAR') ? 'stream: Eicar-Test-Signature FOUND\0' : 'stream: OK\0');
      });
    });
    await new Promise<void>((r) => clam.listen(0, '127.0.0.1', () => r()));
    const port = (clam.address() as { port: number }).port;
    try {
      const test = await api<{ ok: boolean }>(h, 'POST', '/v1/file-sharing/scanner/test', {
        token: owner.accessToken,
        body: { mode: 'clamav', host: '127.0.0.1', port },
      });
      expect(test.body.ok).toBe(true);
      await api(h, 'PUT', '/v1/file-sharing', {
        token: owner.accessToken,
        body: { scanner: { mode: 'clamav', host: '127.0.0.1', port } },
      });
      const bad = await uploadWhole(
        owner,
        dm.conversationId,
        'readme.txt',
        Buffer.from('X5O EICAR test'),
        'text/plain',
      );
      expect(bad.status).toBe(400);
      expect(JSON.stringify(bad.body)).toContain('Eicar-Test-Signature');
      const good = await uploadWhole(
        owner,
        dm.conversationId,
        'readme.txt',
        Buffer.from('all good'),
        'text/plain',
      );
      expect(good.status).toBe(200);
    } finally {
      clam.close();
      await api(h, 'PUT', '/v1/file-sharing', { token: owner.accessToken, body: {} });
    }
  });

  it('shares a file from one chat into another (drag between chats)', async () => {
    const a = await uploadWhole(owner, dm.conversationId, 'Plan.pdf', PDF, 'application/pdf');
    await api<SendMessageAck>(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
      token: owner.accessToken,
      body: {
        clientMessageId: uuidv7(),
        content: { text: '' },
        attachmentIds: [a.body.attachmentId],
      },
    });
    const copy = await api<Attachment>(h, 'POST', `/v1/attachments/${a.body.attachmentId}/share`, {
      token: owner.accessToken,
      body: { conversationId: group.conversationId },
    });
    expect(copy.status).toBe(200);
    expect(copy.body).toMatchObject({ conversationId: group.conversationId, status: 'ready' });
    const sent = await api<SendMessageAck>(
      h,
      'POST',
      `/v1/conversations/${group.conversationId}/messages`,
      {
        token: owner.accessToken,
        body: {
          clientMessageId: uuidv7(),
          content: { text: 'For the team' },
          attachmentIds: [copy.body.attachmentId],
        },
      },
    );
    expect(sent.status).toBe(200);
    expect(sent.body.message.attachments?.[0]?.fileName).toBe('Plan.pdf');

    // Not into a chat you are not in, and not a file you can't read.
    const outsiderChat = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: ravi.accessToken,
        body: { kind: 'dm', memberIds: [meera.user.userId] },
      })
    ).body;
    const intoTheirs = await api(h, 'POST', `/v1/attachments/${a.body.attachmentId}/share`, {
      token: owner.accessToken,
      body: { conversationId: outsiderChat.conversationId },
    });
    expect(intoTheirs.status).toBe(404);
  });
});
