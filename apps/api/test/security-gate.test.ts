import { createHash } from 'node:crypto';
import { createServer, type Server, type Socket } from 'node:net';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { MongoClient, type Db } from 'mongodb';
import { strToU8, zipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  REMOVED_LINKS,
  uuidv7,
  type Attachment,
  type Conversation,
  type SecurityIncidentPage,
  type SecurityNotice,
  type SecurityOverview,
  type Session,
  type ThreatIncident,
  type UploadTicket,
} from '@sampledge/contracts';
import type { OneResponse } from '../src/link-previews/safe-fetch.js';
import { Antivirus } from '../src/security/antivirus.service.js';
import { SecurityGate } from '../src/security/security-gate.service.js';
import { SecurityJobs } from '../src/security/security-jobs.service.js';
import { SecuritySettings } from '../src/security/security-settings.service.js';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** The harmless test file every virus scanner knows, in two parts so this file isn't one. */
const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}', '$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join(
  '',
);
const pdf = (extra = '') =>
  Buffer.from(
    `%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n${extra}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`,
  );
const docx = (files: Record<string, string> = {}) =>
  Buffer.from(
    zipSync({
      '[Content_Types].xml': strToU8('<Types/>'),
      'word/document.xml': strToU8('<w:document><w:t>Hello</w:t></w:document>'),
      ...Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])),
    }),
  );
const PE = (() => {
  const b = Buffer.alloc(400);
  b.write('MZ');
  b.writeUInt32LE(0x80, 0x3c);
  b.write('PE\0\0', 0x80, 'latin1');
  return b;
})();

/** A small made-up internet. */
const web: Record<string, Partial<OneResponse>> = {
  'https://good.example.com/': { body: Buffer.from('<title>Good</title>') },
  'https://bit.ly/abc': { status: 301, location: 'https://login-paypal.secure-pay.top/signin' },
  'https://login-paypal.secure-pay.top/signin': {
    body: Buffer.from('<title>PayPal: Log in</title><form><input type="password"></form>'),
  },
  'https://dl.example.org/setup': { contentType: 'application/x-msdownload', body: PE },
};
const visited: string[] = [];

/** A tiny clamd: knows the test file, answers VERSION, can be stopped or made to hang. */
let signatures = 100;
let hang = false;
let extra = '';
let broken = '';
/** Every piece has arrived, up to the zero length (four zeros inside a file are not the end). */
const whole = (b: Buffer) => {
  let at = 'zINSTREAM\0'.length;
  while (at + 4 <= b.length) {
    const n = b.readUInt32BE(at);
    if (!n) return true;
    at += 4 + n;
  }
  return false;
};
const clamd = (): Server =>
  createServer((sock: Socket) => {
    let buf = Buffer.alloc(0);
    sock.on('error', () => undefined);
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, Buffer.from(d as Buffer)]);
      const s = buf.toString('latin1');
      if (s.startsWith('zVERSION'))
        return sock.end(`ClamAV 1.5.5/${signatures}/Sun Dec 13 06:26:32 2026\0`);
      if (hang || !whole(buf)) return;
      if (broken && s.includes(broken)) return sock.destroy();
      const bad = s.includes('EICAR-STANDARD') || (extra && s.includes(extra));
      sock.end(bad ? 'stream: Eicar-Signature FOUND\0' : 'stream: OK\0');
    });
  });

let h: Harness;
let db: Db;
let mongo: MongoClient;
let owner: Session;
let ravi: Session;
let boss: Session;
let group: Conversation;
let gate: SecurityGate;

type Refused = { error: { code: string; details: { security: SecurityNotice } } };
async function send(s: Session, name: string, bytes: Buffer, mime = 'application/octet-stream') {
  const t = await api<UploadTicket>(h, 'POST', '/v1/uploads', {
    token: s.accessToken,
    body: {
      conversationId: group.conversationId,
      fileName: name,
      mimeType: mime,
      sizeBytes: bytes.length,
    },
  });
  if (t.status !== 201) return { ...t, id: '' } as never;
  await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: bytes,
  });
  const r = await complete(s, t.body.uploadId);
  return { ...r, id: t.body.uploadId };
}
const complete = (s: Session, id: string) =>
  api<Attachment & Refused>(h, 'POST', `/v1/uploads/${id}/complete`, { token: s.accessToken });
const say = (s: Session, text: string, attachmentIds: string[] = []) =>
  api<Refused & { message: { messageId: string } }>(
    h,
    'POST',
    `/v1/conversations/${group.conversationId}/messages`,
    {
      token: s.accessToken,
      body: { clientMessageId: uuidv7(), content: { text }, attachmentIds },
    },
  );
const notice = (r: { body: Refused }) => r.body.error.details.security;
const incidentsOf = (s: Session, q = '') =>
  api<SecurityIncidentPage>(h, 'GET', `/v1/security/incidents${q}`, { token: s.accessToken });
const decide = (s: Session, id: string, action: string, where = '') =>
  api<ThreatIncident & Refused>(h, 'POST', `/v1${where}/security/incidents/${id}/decision`, {
    token: s.accessToken,
    body: { action, note: 'checked' },
  });
const find = async (ref: string | null) => (await incidentsOf(owner, `?q=${ref}`)).body.items[0]!;

beforeAll(async () => {
  h = await startHarness({}, { strictSecurity: true });
  gate = h.app.get(SecurityGate);
  gate.opener = async (u) => {
    visited.push(u.href);
    const r = web[u.href];
    if (!r) throw new Error('nothing there');
    return {
      status: 200,
      location: null,
      contentType: 'text/html',
      disposition: '',
      body: Buffer.alloc(0),
      ...r,
    };
  };
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  boss = (await registerTenant(h, 'Console Co')).session;
  await grantPlatformRole(h, boss);
  group = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', name: 'Field team', memberIds: [ravi.user.userId] },
    })
  ).body;
});
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});
beforeEach(() => {
  visited.length = 0;
});

describe('files (docs/security.md)', () => {
  it('lets clean files through', async () => {
    expect((await send(ravi, 'Report.pdf', pdf(), 'application/pdf')).status).toBe(200);
    expect((await send(ravi, 'Letter.docx', docx())).status).toBe(200);
    expect((await send(ravi, 'notes.txt', Buffer.from('hello'), 'text/plain')).status).toBe(200);
    expect(
      (await send(ravi, 'photos.zip', Buffer.from(zipSync({ 'a.txt': strToU8('a') })))).status,
    ).toBe(200);
  });

  it('quarantines malware at once; nobody can release it, and nobody ever gets it', async () => {
    const r = await send(ravi, 'invoice.txt', Buffer.from(EICAR), 'text/plain');
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('SECURITY_BLOCKED');
    expect(notice(r)).toMatchObject({ level: 'critical', item: 'invoice.txt', ackToken: null });
    expect(notice(r).ref).toMatch(/^SEC-/);
    expect(await db.collection('attachments').countDocuments({ fileName: 'invoice.txt' })).toBe(0);
    // Kept encrypted, away from the normal files.
    const i = await find(notice(r).ref);
    expect(i).toMatchObject({
      status: 'blocked',
      quarantined: true,
      can: { release: false, confirm: true },
    });
    const dir = join(tmpdir(), `sc-files-${h.dbName}`, '.quarantine');
    expect(await readdir(dir)).toEqual([i.incidentId]);
    expect((await readFile(join(dir, i.incidentId))).includes('EICAR')).toBe(false);
    expect((await decide(owner, i.incidentId, 'release')).status).toBe(403);
    expect((await decide(boss, i.incidentId, 'release', '/platform')).status).toBe(403);
    // The same file under another name, and inside a ZIP in a ZIP.
    expect((await send(ravi, 'other.dat', Buffer.from(EICAR))).status).toBe(422);
    const nested = zipSync({ 'inner.zip': zipSync({ 'x.txt': strToU8(EICAR) }) });
    expect(notice(await send(ravi, 'holiday.zip', Buffer.from(nested))).level).toBe('critical');
  });

  it('never trusts a name: programs, scripts and tricks are blocked', async () => {
    for (const [name, bytes] of [
      ['photo.jpg', PE],
      ['invoice.pdf', Buffer.concat([Buffer.from('#!/bin/sh\n'), Buffer.from('rm -rf ~')])],
      ['tools.zip', Buffer.from(zipSync({ 'setup.exe': new Uint8Array(PE) }))],
      ['cv\u202Efdp.txt', Buffer.from('hello')],
    ] as const) {
      const r = await send(ravi, name, Buffer.from(bytes));
      expect([name, r.status]).toEqual([name, 422]);
      expect(['high', 'critical']).toContain(notice(r).level);
    }
  });

  it('holds what it can’t look into, and a security admin decides', async () => {
    const locked = Buffer.from(zipSync({ 'plan.docx': strToU8('x') }));
    // The "encrypted" bit in both headers.
    locked.writeUInt16LE(1, 6);
    locked.writeUInt16LE(1, locked.indexOf(Buffer.from([0x50, 0x4b, 1, 2])) + 8);
    const r = await send(ravi, 'plan.zip', locked);
    expect(notice(r)).toMatchObject({ level: 'unverified', title: 'Security verification needed' });
    // Again: the same record, not a new one.
    expect(notice(await send(ravi, 'plan.zip', locked)).ref).toBe(notice(r).ref);
    const i = await find(notice(r).ref);
    expect(i).toMatchObject({
      status: 'held',
      destination: 'Group chat · Field team',
      person: { name: 'Ravi Kumar' },
    });

    // Employees see their own, without the powers; and nobody else's list.
    expect((await incidentsOf(ravi)).status).toBe(403);
    expect((await decide(ravi, i.incidentId, 'release')).status).toBe(403);
    const mine = await api<{ items: ThreatIncident[] }>(h, 'GET', '/v1/security/mine', {
      token: ravi.accessToken,
    });
    expect(mine.body.items[0]).toMatchObject({
      ref: i.ref,
      scanner: null,
      history: [],
      can: { release: false },
    });
    // Another workspace can't reach it.
    const stranger = (await registerTenant(h, 'Other Co')).session;
    expect((await decide(stranger, i.incidentId, 'release')).status).toBe(404);

    const done = await decide(owner, i.incidentId, 'release');
    expect(done.body).toMatchObject({ status: 'released', quarantined: false });
    expect((await send(ravi, 'plan.zip', locked)).status).toBe(200);
    const bell = await db
      .collection('notifications')
      .findOne({ userId: ravi.user.userId, kind: 'security_result' });
    expect(bell?.preview).toContain('plan.zip');
    expect(
      await db.collection('audit_logs').countDocuments({ action: 'security.incident_release' }),
    ).toBe(1);
  });

  it('macros are held; unknown and damaged files too; a web page asks the sender first', async () => {
    const macro = docx({ 'word/vbaProject.bin': 'Attribut' });
    expect(['suspicious', 'high']).toContain(notice(await send(ravi, 'sheet.docm', macro)).level);
    expect(notice(await send(ravi, 'data.xyz', Buffer.from([1, 2, 3, 0, 255, 254]))).level).toBe(
      'unverified',
    );
    expect(notice(await send(ravi, 'broken.pdf', Buffer.from([9, 9, 9, 0, 255]))).level).toBe(
      'unverified',
    );

    const page = Buffer.from('<html><body><script>var a=1</script><p>Offer</p></body></html>');
    const r = await send(ravi, 'offer.html', page, 'text/html');
    expect(notice(r).level).toBe('low');
    const ack = (s: Session) =>
      api(h, 'POST', '/v1/security/acknowledge', {
        token: s.accessToken,
        body: { token: notice(r).ackToken },
      });
    expect((await ack(owner)).status).toBe(409); // not the owner's warning
    expect((await complete(ravi, r.id)).status).toBe(422);
    expect((await ack(ravi)).status).toBe(200);
    expect((await complete(ravi, r.id)).status).toBe(200);
  });

  it('stops archive bombs without unpacking them', async () => {
    const zeros = new Uint8Array(20 * 1024 * 1024);
    const layer = zipSync(
      Object.fromEntries(Array.from({ length: 20 }, (_, k) => [`f${k}.txt`, zeros])),
      { level: 9 },
    );
    const at = Date.now();
    const r = await send(ravi, 'big.zip', Buffer.from(layer));
    expect(r.status).toBe(422);
    expect(['high', 'unverified']).toContain(notice(r).level);
    expect(Date.now() - at).toBeLessThan(15_000);
  });

  it('checks many files at once', async () => {
    const all = await Promise.all(
      Array.from({ length: 12 }, (_, k) =>
        send(
          k % 2 ? ravi : owner,
          `f${k}.txt`,
          Buffer.from(k % 3 ? `note ${k}` : EICAR),
          'text/plain',
        ),
      ),
    );
    expect(all.map((r) => r.status)).toEqual(all.map((_, k) => (k % 3 ? 200 : 422)));
  });

  it('checks raw uploads and pictures inside requests too', async () => {
    const cover = await fetch(`${h.url}/v1/me/call-backgrounds?name=x.png`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ravi.accessToken}`, 'content-type': 'image/png' },
      body: PE,
    });
    expect([422, 404]).toContain(cover.status);
    const photo = await api<Refused>(h, 'PUT', '/v1/me/avatar', {
      token: ravi.accessToken,
      body: { image: `data:image/png;base64,${PE.toString('base64')}` },
    });
    expect(photo.body.error.code).toBe('SECURITY_BLOCKED');
  });
});

describe('links', () => {
  const said = async (r: Awaited<ReturnType<typeof say>>) => {
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return (await db.collection('messages').findOne({ _id: r.body.message.messageId } as never))!
      .content.text as string;
  };
  it('sends good and unknown links as they are, and takes only the dangerous one out', async () => {
    for (const t of [
      'see https://good.example.com/',
      'nobody knows https://nothing-here.example.net/page?token=1',
    ])
      expect(await said(await say(ravi, t))).toBe(t);
    expect(await said(await say(ravi, 'urgent https://bit.ly/abc call +91 98123 45678'))).toBe(
      `urgent ${REMOVED_LINKS.fake} call +91 98123 45678`,
    );
    expect(await said(await say(ravi, 'https://dl.example.org/setup'))).toBe(REMOVED_LINKS.program);
    expect(await db.collection('messages').countDocuments({ 'content.text': /bit\.ly/ })).toBe(0);
    const [i] = (await incidentsOf(owner, '?subject=link')).body.items;
    expect(i).toMatchObject({ level: 'high', status: 'blocked' });
    expect(i!.history[0]!.action).toBe('Link removed, the rest was delivered');
  });

  it('takes it out of polls and planned messages too', async () => {
    const bad = 'https://login-paypal.secure-pay.top/signin';
    const at = `/v1/conversations/${group.conversationId}`;
    const poll = await api(h, 'POST', `${at}/polls`, {
      token: ravi.accessToken,
      body: {
        clientMessageId: uuidv7(),
        question: `Which? ${bad}`,
        options: ['one', `two ${bad}`],
      },
    });
    const later = await api(h, 'POST', `${at}/scheduled-messages`, {
      token: ravi.accessToken,
      body: {
        clientMessageId: uuidv7(),
        content: { text: `later ${bad}` },
        sendAt: new Date(Date.now() + 86_400_000).toISOString(),
      },
    });
    for (const r of [poll, later]) {
      expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
      expect(JSON.stringify(r.body)).toContain('Link removed');
      expect(JSON.stringify(r.body)).not.toContain('secure-pay.top');
    }
  });

  it('covers other sections, and addresses inside documents', async () => {
    const post = await api<Refused>(h, 'PATCH', '/v1/me/profile', {
      token: ravi.accessToken,
      body: { website: 'https://bit.ly/abc' },
    });
    expect(post.body.error?.code).toBe('SECURITY_BLOCKED');
    const letter = docx({
      'word/_rels/document.xml.rels':
        '<Relationships><Relationship Id="r1" Type="http://x/hyperlink" Target="https://bit.ly/abc" TargetMode="External"/></Relationships>',
    });
    expect(notice(await send(ravi, 'letter.docx', letter)).level).toBe('high');
  });

  it('a workspace blocks a website for itself, and can’t loosen the platform’s rules', async () => {
    const body = {
      rules: { macros: 'allow', shortLinks: 'block' },
      blockedDomains: ['good.example.com'],
    };
    expect(
      (await api(h, 'PUT', '/v1/security/policy', { token: ravi.accessToken, body })).status,
    ).toBe(403);
    expect(
      (await api(h, 'PUT', '/v1/security/policy', { token: owner.accessToken, body })).status,
    ).toBe(200);
    expect(await said(await say(ravi, 'https://good.example.com/'))).toBe(REMOVED_LINKS.listed);
    expect(notice(await send(ravi, 'b.docm', docx({ 'word/vbaProject.bin': 'y' }))).level).not.toBe(
      'low',
    );
    await api(h, 'PUT', '/v1/security/policy', { token: owner.accessToken, body: {} });
    expect((await say(ravi, 'https://good.example.com/')).status).toBe(200);
  });
});

describe('ClamAV', () => {
  let server: Server;
  let av: Antivirus;
  const listen = (port = 0) =>
    new Promise<number>((r) => {
      server = clamd();
      server.listen(port, '127.0.0.1', () => r((server.address() as { port: number }).port));
    });
  let port: number;
  beforeAll(async () => {
    av = h.app.get(Antivirus);
    port = await listen();
  });
  afterAll(() => server.close());

  it('is optional until it first answers, then no file passes without it', async () => {
    expect((await av.state()).required).toBe(false);
    const p = await api<{ policy: Record<string, unknown> }>(
      h,
      'GET',
      '/v1/platform/security/policy',
      {
        token: boss.accessToken,
      },
    );
    const saved = await api(h, 'PUT', '/v1/platform/security/policy', {
      token: boss.accessToken,
      body: { ...p.body.policy, antivirus: { host: '127.0.0.1', port } },
    });
    expect(saved.status).toBe(200);
    expect(await av.state()).toMatchObject({
      required: true,
      online: true,
      version: 'ClamAV 1.5.5',
    });
    expect((await send(ravi, 'a1.txt', Buffer.from('scanned'), 'text/plain')).status).toBe(200);
    expect(await db.collection('security_files').findOne({ engine: /ClamAV/ })).toBeTruthy();
  });

  it('files wait while it is down, and go through when it is back', async () => {
    await new Promise((r) => server.close(r));
    const r = await send(ravi, 'wait.txt', Buffer.from('wait for me'), 'text/plain');
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('SCAN_PENDING');
    expect(notice(r).level).toBe('pending');
    // Not usable in the meantime, by nobody and in no way.
    expect((await say(ravi, 'look', [r.id])).status).not.toBe(200);
    expect(
      (await api(h, 'GET', `/v1/attachments/${r.id}/url`, { token: ravi.accessToken })).status,
    ).not.toBe(200);
    await listen(port);
    await av.check();
    await db.collection('security_pending').updateMany({}, { $set: { nextAt: new Date(0) } });
    await h.app.get(SecurityJobs).retryWaiting();
    expect(await db.collection('security_pending').countDocuments()).toBe(0);
    expect((await complete(ravi, r.id)).status).toBe(200);
  });

  it('a scan that takes too long is not a pass', async () => {
    hang = true;
    gate.patienceMs = 300;
    const r = await send(ravi, 'slow.txt', Buffer.from('slow one'), 'text/plain');
    expect(r.body.error.code).toBe('SCAN_PENDING');
    hang = false;
    gate.patienceMs = 20_000;
  });

  it('takes a delivered file back when new signatures know it', async () => {
    // An older file whose scan keeps failing must not stop the ones after it.
    expect((await send(ravi, 'odd.txt', Buffer.from('breaks the scan'), 'text/plain')).status).toBe(
      200,
    );
    broken = 'breaks the scan';
    const a = await send(ravi, 'later.txt', Buffer.from('zero-day-sample'), 'text/plain');
    const m = await say(ravi, 'here', [a.body.attachmentId]);
    expect(m.status).toBe(200);
    signatures++;
    extra = 'zero-day-sample';
    await av.check();
    expect(await h.app.get(SecurityJobs).scanDelivered()).toBe(1);
    broken = '';
    const get = await api(h, 'GET', `/v1/attachments/${a.body.attachmentId}/url`, {
      token: owner.accessToken,
    });
    expect(get.status).toBe(403);
    const msg = await db
      .collection('messages')
      .findOne({ 'attachments.attachmentId': a.body.attachmentId });
    expect((msg as unknown as { attachments: Attachment[] }).attachments[0]!.screen).toBe(
      'blocked',
    );
  });

  it('only a Console Admin can go back to "without a scan"', async () => {
    const put = (s: Session) =>
      api(h, 'PUT', '/v1/platform/security/antivirus', {
        token: s.accessToken,
        body: { required: false },
      });
    expect((await put(owner)).status).toBe(403);
    expect((await put(boss)).status).toBe(200);
    expect(
      await db
        .collection('platform_audit')
        .countDocuments({ action: 'security.antivirus_optional' }),
    ).toBe(1);
  });
});

describe('Security Command Center', () => {
  it('counts, filters and keeps workspaces apart', async () => {
    const all = await api<SecurityOverview>(h, 'GET', '/v1/platform/security/overview?days=7', {
      token: boss.accessToken,
    });
    expect(all.status).toBe(200);
    expect(all.body.totals.files).toBeGreaterThan(20);
    expect(all.body.totals.malware).toBeGreaterThan(1);
    expect(all.body.totals.linksBlocked).toBeGreaterThan(0);
    expect(all.body.workspaces[0]!.name).toBe('Acme Research');
    expect(all.body.days).toHaveLength(7);
    expect(
      (await api(h, 'GET', '/v1/platform/security/overview', { token: owner.accessToken })).status,
    ).toBe(403);
    expect((await api(h, 'GET', '/v1/security/overview', { token: ravi.accessToken })).status).toBe(
      403,
    );
    const links = await incidentsOf(owner, '?subject=link&level=high');
    expect(links.body.items.every((i) => i.subject === 'link' && i.level === 'high')).toBe(true);
    const ws = await api<SecurityOverview>(h, 'GET', '/v1/security/overview', {
      token: owner.accessToken,
    });
    expect(ws.body.antivirus.host).toBe('');
  });

  it('an employee reports a file; confirming it takes it back and blocks it for good', async () => {
    const bytes = Buffer.from('looks fine');
    const a = await send(owner, 'odd.txt', bytes, 'text/plain');
    await say(owner, 'file', [a.body.attachmentId]);
    const rep = await api<{ ref: string }>(h, 'POST', '/v1/security/reports', {
      token: ravi.accessToken,
      body: { attachmentId: a.body.attachmentId, note: 'Strange' },
    });
    expect(rep.status).toBe(201);
    const i = await find(rep.body.ref);
    expect((await decide(owner, i.incidentId, 'confirm')).body.status).toBe('confirmed');
    expect(
      (
        await api(h, 'GET', `/v1/attachments/${a.body.attachmentId}/url`, {
          token: ravi.accessToken,
        })
      ).status,
    ).toBe(403);
    expect(notice(await send(ravi, 'renamed.txt', bytes, 'text/plain')).level).toBe('critical');
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(i.file!.sha256);
  });

  it('works in personal accounts too, which see only their own', async () => {
    const link = await api<Session>(h, 'POST', '/v1/network/link', {
      token: ravi.accessToken,
      body: { device: { deviceId: crypto.randomUUID(), name: 'Phone', platform: 'web' } },
    });
    const get = (path: string) => api(h, 'GET', path, { token: link.body.accessToken });
    expect((await get('/v1/security/mine')).status).toBe(200);
    expect((await get('/v1/security/overview')).status).toBe(403);
    expect((await get('/v1/security/incidents')).status).toBe(403);
    const check = await api<{ level: string }>(h, 'POST', '/v1/security/links/check', {
      token: link.body.accessToken,
      body: { url: 'https://bit.ly/abc' },
    });
    expect(check.body.level).toBe('high');
  });

  it('clears old quarantined files', async () => {
    await db
      .collection('security_threats')
      .updateMany({ quarantine: { $ne: null } }, { $set: { 'quarantine.until': new Date(0) } });
    const { Incidents } = await import('../src/security/incidents.service.js');
    expect(await h.app.get(Incidents).sweep()).toBeGreaterThan(0);
    expect(await readdir(join(tmpdir(), `sc-files-${h.dbName}`, '.quarantine'))).toEqual([]);
    expect(h.app.get(SecuritySettings)).toBeTruthy();
  });
});
