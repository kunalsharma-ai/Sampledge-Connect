import { createHash, createPublicKey, verify } from 'node:crypto';
import { unzipSync, strFromU8 } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type AuditVerifyResult,
  type ComplianceBackup,
  type ComplianceOverview,
  type Conversation,
  type EvidenceExport,
  type LegalHold,
  type LegalRequest,
  type Message,
  type RestoreResult,
  type SendMessageAck,
  type Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { ArchiveService } from '../src/compliance/archive.service.js';
import { AuditChainService } from '../src/compliance/audit-chain.service.js';
import { KeyVault } from '../src/compliance/key-vault.service.js';
import { RetentionService } from '../src/compliance/retention.service.js';
import { complianceStore } from '../src/compliance/store.js';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Security & Compliance (docs/compliance.md). */
let h: Harness;
let acme: Awaited<ReturnType<typeof registerTenant>>;
let owner: Session;
let admin: Session;
let ravi: Session;
let lena: Session;
let officer: Session;
let group: Conversation;
let other: Conversation;
let hq1: Session;
let hq2: Session;

const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const send = async (s: Session, conv: Conversation, text: string) =>
  (
    await as<SendMessageAck>(s, 'POST', `/v1/conversations/${conv.conversationId}/messages`, {
      clientMessageId: uuidv7(),
      content: { text },
    })
  ).body.message;
const tid = () => owner.tenant.tenantId;
const archiveNow = async (c: Conversation) =>
  h.app.get(ArchiveService).archiveConversation(tid(), c.conversationId);

async function until<T>(fn: () => Promise<T>, ok: (v: T) => boolean, ms = 15_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (ok(v) || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function download(s: Session, path: string) {
  const res = await fetch(h.url + path, { headers: { authorization: `Bearer ${s.accessToken}` } });
  return {
    status: res.status,
    body: Buffer.from(await res.arrayBuffer()),
    sha: res.headers.get('x-content-sha256'),
  };
}

let deletedId: string;
let editedId: string;

beforeAll(async () => {
  h = await startHarness();
  acme = await registerTenant(h, 'Acme Legal');
  owner = acme.session;
  admin = await inviteAndLogin(h, owner, acme.slug, 'Asha Admin', 'admin');
  ravi = await inviteAndLogin(h, owner, acme.slug, 'Ravi Kumar');
  lena = await inviteAndLogin(h, owner, acme.slug, 'Lena Fischer');
  officer = await inviteAndLogin(h, owner, acme.slug, 'Omar Officer');
  group = (
    await as<Conversation>(owner, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Vendor deal',
      memberIds: [ravi.user.userId, lena.user.userId],
    })
  ).body;
  other = (
    await as<Conversation>(owner, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Lunch plans',
      memberIds: [lena.user.userId, admin.user.userId],
    })
  ).body;
  await send(ravi, group, 'The price is 40 lakh, final.');
  const e = await send(lena, group, 'Agreed at 40');
  editedId = e.messageId;
  await as(lena, 'PATCH', `/v1/messages/${editedId}`, { content: { text: 'Agreed at 45' } });
  const d = await send(ravi, group, 'Delete this: side payment of 5 lakh');
  deletedId = d.messageId;
  await as(ravi, 'DELETE', `/v1/messages/${deletedId}`);
  await send(lena, other, 'Pizza?');
  hq1 = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, hq1, 'owner');
  hq2 = (await registerTenant(h, 'SampConnect Legal')).session;
  await grantPlatformRole(h, hq2, 'admin');
}, 90_000);

afterAll(async () => {
  await h.app
    .get(KeyVault)
    .database.dropDatabase()
    .catch(() => undefined);
  await h?.close();
});

describe('access', () => {
  it('members and admins see nothing until the owner grants a compliance role', async () => {
    expect((await as(ravi, 'GET', '/v1/compliance/overview')).status).toBe(403);
    expect((await as(admin, 'GET', '/v1/compliance/overview')).status).toBe(403);
    expect(
      (await as<{ permissions: string[] }>(admin, 'GET', '/v1/compliance/me')).body.permissions,
    ).toEqual([]);
    const me = await as<{ owner: boolean; permissions: string[] }>(
      owner,
      'GET',
      '/v1/compliance/me',
    );
    expect(me.body.owner).toBe(true);
    expect(me.body.permissions).toContain('compliance.export.approve');
  });

  it('only the owner grants roles, and a role gives only its permissions', async () => {
    const byAdmin = await as(admin, 'PUT', `/v1/compliance/grants/${officer.user.userId}`, {
      roles: ['compliance_officer'],
    });
    expect(byAdmin.status).toBe(403);
    const r = await as(owner, 'PUT', `/v1/compliance/grants/${officer.user.userId}`, {
      roles: ['compliance_officer'],
      note: 'DPO',
    });
    expect(r.status).toBe(200);
    expect((await as(officer, 'GET', '/v1/compliance/overview')).status).toBe(200);
    // A compliance officer can't rotate keys or restore backups.
    expect((await as(officer, 'POST', '/v1/compliance/keys/rotate')).status).toBe(403);
    expect((await as(officer, 'POST', '/v1/compliance/backups', { kind: 'full' })).status).toBe(
      403,
    );
  });
});

describe('encrypted archive', () => {
  it('keeps every version, encrypted, with keys stored elsewhere', async () => {
    await archiveNow(group);
    await archiveNow(other);
    const db = h.app.get(TenantDb);
    const entries = await complianceStore(db, tid())
      .archive.find({ conversationId: group.conversationId })
      .toArray();
    const deleted = entries.filter((e) => e.messageId === deletedId);
    expect(deleted.length).toBe(2); // as sent, then as deleted
    expect(entries.filter((e) => e.messageId === editedId).length).toBe(2);
    expect(entries.some((e) => e.kind === 'members')).toBe(true);
    for (const e of entries)
      expect(Buffer.from(e.ct.buffer).toString('utf8')).not.toContain('side payment');
    // No key material in the main database.
    const names = (await db.raw.listCollections().toArray()).map((c) => c.name);
    expect(names).not.toContain('tenant_data_keys');
    const keyDocs = await h.app
      .get(KeyVault)
      .database.collection('tenant_data_keys')
      .find({ tenantId: tid() })
      .toArray();
    expect(keyDocs).toHaveLength(1);
    expect(String(keyDocs[0]!.wrapped)).toMatch(/^v1:/);
    const read = await h.app.get(ArchiveService).read(tid(), { messageId: deletedId });
    expect((read[0]!.record.content as { text: string }).text).toBe(
      'Delete this: side payment of 5 lakh',
    );
  });

  it('detects tampering with the archive', async () => {
    const svc = h.app.get(ArchiveService);
    expect((await svc.verifyConversation(tid(), group.conversationId, true)).ok).toBe(true);
    const col = complianceStore(h.app.get(TenantDb), tid()).archive;
    const e = await col.findOne({ messageId: editedId }, { sort: { seq: 1 } });
    const orig = e!.contentHash;
    await col.updateOne({ _id: e!._id }, { $set: { contentHash: 'f'.repeat(64) } });
    const bad = await svc.verifyConversation(tid(), group.conversationId);
    expect(bad.ok).toBe(false);
    expect(bad.brokenAt).toBe(e!.seq);
    await col.updateOne({ _id: e!._id }, { $set: { contentHash: orig } });
    expect((await svc.verifyConversation(tid(), group.conversationId, true)).ok).toBe(true);
  });

  it('a record can not be opened as another workspace', async () => {
    const ov = await as<ComplianceOverview>(owner, 'GET', '/v1/compliance/overview');
    expect(ov.status).toBe(200);
    expect(ov.body.isolation.checks.every((c) => c.ok)).toBe(true);
    expect(ov.body.archive.versions).toBeGreaterThan(4);
    expect(ov.body.encryption.algorithm).toBe('AES-256-GCM');
  });
});

describe('tamper-evident audit log', () => {
  it('seals, verifies and catches an edited entry', async () => {
    await h.app.get(AuditChainService).seal(tid(), true);
    const ok = await as<AuditVerifyResult>(owner, 'POST', '/v1/compliance/audit/verify');
    expect(ok.body.ok).toBe(true);
    expect(ok.body.checked).toBeGreaterThan(3);
    const col = h.app.get(TenantDb).raw.collection('audit_logs');
    const e = await col.findOne({
      tenantId: tid(),
      sealed: true,
      action: 'compliance.role_changed',
    });
    await col.updateOne({ _id: e!._id }, { $set: { 'metadata.after.roles': ['security_admin'] } });
    const bad = await as<AuditVerifyResult>(owner, 'POST', '/v1/compliance/audit/verify');
    expect(bad.body.ok).toBe(false);
    expect(bad.body.firstBrokenSeq).toBe(e!.chainSeq);
    await col.updateOne({ _id: e!._id }, { $set: { metadata: e!.metadata } });
  });
});

describe('legal holds and retention', () => {
  let hold: LegalHold;
  it('a hold preserves its conversations past retention; others are pruned', async () => {
    expect((await as(ravi, 'POST', '/v1/compliance/holds', {})).status).toBe(403);
    const r = await as<LegalHold>(officer, 'POST', '/v1/compliance/holds', {
      name: 'Vendor dispute',
      reason: 'Notice of arbitration received from the vendor',
      authorityReference: 'ARB/2026/114',
      scope: { conversationIds: [group.conversationId] },
    });
    expect(r.status).toBe(201);
    hold = r.body;
    expect(hold.preservedCount).toBeGreaterThan(3);
    await as(owner, 'PUT', '/v1/compliance/retention', { archiveDays: 1 });
    const later = new Date(Date.now() + 10 * 86_400_000);
    await h.app.get(RetentionService).pruneArchive(tid(), later);
    const store = complianceStore(h.app.get(TenantDb), tid());
    expect(
      await store.archive.countDocuments({
        conversationId: group.conversationId,
        messageId: deletedId,
      }),
    ).toBe(2);
    // The unheld conversation keeps only its newest entry (the chain head).
    expect(await store.archive.countDocuments({ conversationId: other.conversationId })).toBe(1);
    expect(
      (await h.app.get(ArchiveService).verifyConversation(tid(), other.conversationId, true)).ok,
    ).toBe(true);
  });

  it('releasing needs a reason, is audited, and lets retention apply', async () => {
    expect(
      (await as(officer, 'POST', `/v1/compliance/holds/${hold.id}/release`, { reason: 'x' }))
        .status,
    ).toBe(400);
    const r = await as<LegalHold>(officer, 'POST', `/v1/compliance/holds/${hold.id}/release`, {
      reason: 'Arbitration settled',
    });
    expect(r.body.status).toBe('released');
    const audit = await as<{ action: string }[]>(owner, 'GET', '/v1/compliance/audit?q=hold');
    expect(audit.body.map((a) => a.action)).toEqual(
      expect.arrayContaining(['compliance.hold_placed', 'compliance.hold_released']),
    );
    await as(owner, 'PUT', '/v1/compliance/retention', { archiveDays: 730 });
  });
});

describe('evidence export', () => {
  let exp: EvidenceExport;
  it('needs a second person to approve', async () => {
    // Fresh hold so the pruned history isn't the point of this test.
    const r = await as<EvidenceExport>(owner, 'POST', '/v1/compliance/exports', {
      scope: { conversationIds: [group.conversationId] },
      legalBasis: {
        authority: 'Cyber Crime Police Station, Pune',
        referenceNumber: 'CR-88/2026',
        provision: 'BNSS 2023 s.94',
      },
      reason: 'Notice to produce records of the vendor chat',
    });
    expect(r.status).toBe(201);
    exp = r.body;
    expect(exp.status).toBe('pending_approval');
    const self = await as<{ error: { details?: { reason: string } } }>(
      owner,
      'POST',
      `/v1/compliance/exports/${exp.id}/decision`,
      { approve: true },
    );
    expect(self.status).toBe(403);
    expect(self.body.error.details?.reason).toBe('two_person_rule');
    expect(
      (await as(ravi, 'POST', `/v1/compliance/exports/${exp.id}/decision`, { approve: true }))
        .status,
    ).toBe(403);
    const ok = await as<EvidenceExport>(
      officer,
      'POST',
      `/v1/compliance/exports/${exp.id}/decision`,
      { approve: true, note: 'Notice checked with the station' },
    );
    expect(ok.status).toBe(200);
    const ready = await until(
      async () =>
        (await as<EvidenceExport[]>(owner, 'GET', '/v1/compliance/exports')).body.find(
          (x) => x.id === exp.id,
        )!,
      (x) => x.status === 'ready' || x.status === 'failed',
    );
    expect(ready.error).toBeNull();
    expect(ready.status).toBe('ready');
    expect(ready.signature).toBeTruthy();
    exp = ready;
  });

  it('produces a signed, hash-verified pack that includes deleted and edited messages', async () => {
    expect((await download(ravi, `/v1/compliance/exports/${exp.id}/download`)).status).toBe(403);
    const d = await download(owner, `/v1/compliance/exports/${exp.id}/download`);
    expect(d.status).toBe(200);
    expect(EvidenceSha(d.body)).toBe(d.sha);
    const files = unzipSync(new Uint8Array(d.body));
    const manifestBytes = Buffer.from(files['manifest.json']!);
    const manifest = JSON.parse(manifestBytes.toString()) as {
      files: { name: string; sha256: string }[];
      authorization: { decisions: { approve: boolean }[] };
    };
    for (const f of manifest.files) expect(EvidenceSha(Buffer.from(files[f.name]!))).toBe(f.sha256);
    const sig = strFromU8(files['manifest.sig']!).trim();
    const pub = createPublicKey(strFromU8(files['signing-public-key.pem']!));
    expect(verify(null, manifestBytes, pub, Buffer.from(sig, 'base64'))).toBe(true);
    // One changed byte breaks the signature.
    const tampered = Buffer.from(manifestBytes);
    tampered[20] = tampered[20]! ^ 1;
    expect(verify(null, tampered, pub, Buffer.from(sig, 'base64'))).toBe(false);
    const msgs = JSON.parse(strFromU8(files['messages.json']!)) as {
      messages: { messageId: string; text: string; version: number; deletedAt: string | null }[];
    };
    const del = msgs.messages.filter((m) => m.messageId === deletedId);
    expect(del.map((m) => m.text)).toContain('Delete this: side payment of 5 lakh');
    expect(del.some((m) => m.deletedAt)).toBe(true);
    expect(msgs.messages.filter((m) => m.messageId === editedId).map((m) => m.text)).toEqual([
      'Agreed at 40',
      'Agreed at 45',
    ]);
    expect(files['transcript.pdf']!.slice(0, 4)).toEqual(new Uint8Array(Buffer.from('%PDF')));
    expect(strFromU8(files['messages.csv']!)).toContain('side payment');
    expect(strFromU8(files['certificate-bsa-s63-template.txt']!)).toContain('TEMPLATE');
    const v = await api<{ signatureValid: boolean; matchesRecord: boolean }>(
      h,
      'POST',
      '/v1/evidence/verify',
      {
        body: { manifest: manifestBytes.toString(), signature: sig },
      },
    );
    expect(v.body).toMatchObject({ signatureValid: true, matchesRecord: true });
    const after = (await as<EvidenceExport[]>(owner, 'GET', '/v1/compliance/exports')).body.find(
      (x) => x.id === exp.id,
    )!;
    expect(after.custody.map((c) => c.action)).toEqual([
      'requested',
      'approved',
      'generated',
      'downloaded',
    ]);
  });
});

function EvidenceSha(b: Buffer) {
  return createHash('sha256').update(b).digest('hex');
}

describe('backups and restore', () => {
  let full: ComplianceBackup;
  it('makes an encrypted full backup and verifies it', async () => {
    const owner2 = owner;
    const r = await as<ComplianceBackup>(owner2, 'POST', '/v1/compliance/backups', {
      kind: 'full',
    });
    expect(r.status).toBe(201);
    full = r.body;
    expect(full.status).toBe('ready');
    expect(full.verifyResult).toBe('ok');
    expect(full.counts.messages).toBeGreaterThan(3);
    const file = await h.app.get(TenantDb).raw.collection('compliance_backups.chunks').findOne({});
    expect(
      Buffer.from((file!.data as { buffer: Uint8Array }).buffer)
        .subarray(0, 4)
        .toString(),
    ).toBe('SCE1');
  });

  it('restores a lost conversation with original ids, times and order', async () => {
    const before = (
      await as<Message[]>(owner, 'GET', `/v1/conversations/${group.conversationId}/messages`)
    ).body;
    expect(before.length).toBeGreaterThan(2);
    const raw = h.app.get(TenantDb).raw;
    await raw
      .collection('messages')
      .deleteMany({ tenantId: tid(), conversationId: group.conversationId });
    expect(
      (await as<Message[]>(owner, 'GET', `/v1/conversations/${group.conversationId}/messages`))
        .body,
    ).toHaveLength(0);
    const r = await as<RestoreResult>(owner, 'POST', '/v1/compliance/restore', {
      backupId: full.id,
      conversationIds: [group.conversationId],
      reason: 'Messages lost in a storage failure',
    });
    expect(r.status).toBe(200);
    expect(r.body.restored.messages).toBe(before.length);
    expect(r.body.skippedExisting.conversations).toBe(1);
    const after = (
      await as<Message[]>(owner, 'GET', `/v1/conversations/${group.conversationId}/messages`)
    ).body;
    const pick = (m: Message) => [
      m.messageId,
      m.senderId,
      m.serverSequence,
      m.createdAt,
      m.content.text,
    ];
    expect(after.map(pick)).toEqual(before.map(pick));
    // New change numbers, so devices that already synced past them get them again.
    expect(Math.min(...after.map((m) => m.changeSequence))).toBeGreaterThan(
      Math.max(...before.map((m) => m.changeSequence)),
    );
    // Another workspace's people can't restore into this one.
    expect(
      (await as(ravi, 'POST', '/v1/compliance/restore', { backupId: full.id, reason: 'try it' }))
        .status,
    ).toBe(403);
  });

  it('incremental backups carry only what changed', async () => {
    await send(lena, other, 'New message after the full backup');
    const r = await as<ComplianceBackup>(owner, 'POST', '/v1/compliance/backups', {
      kind: 'incremental',
    });
    expect(r.body.kind).toBe('incremental');
    expect(r.body.baseId).toBeTruthy();
    expect(r.body.verifyResult).toBe('ok');
    // The restored conversation got new change numbers, plus the new message in the other one.
    expect(r.body.counts.messages).toBeLessThan(full.counts.messages! + 2);
  });
});

describe('key rotation', () => {
  it('new data uses the new key; old data is re-encrypted and still opens', async () => {
    const r = await as<{ active: { version: number } }>(
      owner,
      'POST',
      '/v1/compliance/keys/rotate',
    );
    expect(r.body.active.version).toBe(2);
    await send(ravi, group, 'After rotation');
    await archiveNow(group);
    const svc = h.app.get(ArchiveService);
    await svc.reencrypt(tid());
    const store = complianceStore(h.app.get(TenantDb), tid());
    expect(await store.archive.countDocuments({ keyVersion: 1 })).toBe(0);
    expect((await svc.verifyConversation(tid(), group.conversationId, true)).ok).toBe(true);
  });
});

describe('console legal requests', () => {
  let req: LegalRequest & { export: EvidenceExport | null };
  it('needs explicit legal roles, not just platform admin', async () => {
    expect((await as(hq1, 'GET', '/v1/platform/legal/requests')).status).toBe(403);
    expect((await as(owner, 'GET', '/v1/platform/legal/requests')).status).toBe(403);
    // Only the Super admin grants legal roles.
    expect(
      (
        await as(
          hq2,
          'PUT',
          `/v1/platform/legal/people/${hq1.tenant.tenantId}/${hq1.user.userId}`,
          { roles: ['legal_intake'] },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await as(
          hq1,
          'PUT',
          `/v1/platform/legal/people/${hq1.tenant.tenantId}/${hq1.user.userId}`,
          { roles: ['legal_intake', 'legal_approver'] },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await as(
          hq1,
          'PUT',
          `/v1/platform/legal/people/${hq2.tenant.tenantId}/${hq2.user.userId}`,
          { roles: ['legal_approver'] },
        )
      ).status,
    ).toBe(200);
  });

  it('records, checks and (by someone else) approves before anything is produced', async () => {
    const c = await as<LegalRequest>(hq1, 'POST', '/v1/platform/legal/requests', {
      tenantId: tid(),
      legalBasis: {
        authority: 'Court of the Chief Judicial Magistrate, Pune',
        referenceNumber: 'CC 1234/2026',
        provision: 'BNSS 2023 s.94',
      },
      requesterName: 'Inspector R. Patil',
      receivedAt: new Date().toISOString(),
      scope: { userIds: [ravi.user.userId] },
      notifyOwner: true,
    });
    expect(c.status).toBe(201);
    expect(c.body.holdId).toBeTruthy();
    const holds = (await as<LegalHold[]>(owner, 'GET', '/v1/compliance/holds')).body;
    const hold = holds.find((x) => x.id === c.body.holdId)!;
    expect(hold.origin).toBe('platform');
    // The workspace can't release SampConnect's preservation hold.
    expect(
      (
        await as(owner, 'POST', `/v1/compliance/holds/${hold.id}/release`, {
          reason: 'We want it gone',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await as(hq2, 'POST', `/v1/platform/legal/requests/${c.body.id}/decision`, {
          approve: true,
        })
      ).status,
    ).toBe(409);
    await as(hq2, 'POST', `/v1/platform/legal/requests/${c.body.id}/validate`, {
      checks: ['Order verified with the court registry by phone', 'Scope limited to one person'],
      valid: true,
    });
    const self = await as(hq1, 'POST', `/v1/platform/legal/requests/${c.body.id}/decision`, {
      approve: true,
    });
    expect(self.status).toBe(403);
    const ok = await as(hq2, 'POST', `/v1/platform/legal/requests/${c.body.id}/decision`, {
      approve: true,
      note: 'Proportionate',
    });
    expect(ok.status).toBe(200);
    req = await until(
      async () =>
        (
          await as<LegalRequest & { export: EvidenceExport | null }>(
            hq1,
            'GET',
            `/v1/platform/legal/requests/${c.body.id}`,
          )
        ).body,
      (r) => r.export?.status === 'ready' || r.export?.status === 'failed',
    );
    expect(req.export?.status).toBe('ready');
    const d = await download(hq1, `/v1/platform/legal/requests/${req.id}/download`);
    expect(d.status).toBe(200);
    const files = unzipSync(new Uint8Array(d.body));
    const msgs = JSON.parse(strFromU8(files['messages.json']!)) as {
      conversations: { id: string }[];
    };
    expect(msgs.conversations.map((x) => x.id)).toContain(group.conversationId);
    // The workspace owner can see that it happened, but can't download SampConnect's pack.
    const audit = (
      await as<{ action: string }[]>(owner, 'GET', '/v1/compliance/audit?q=legal_request')
    ).body.map((a) => a.action);
    expect(audit).toEqual(
      expect.arrayContaining([
        'compliance.legal_request_received',
        'compliance.legal_request_approved',
      ]),
    );
    expect((await download(owner, `/v1/compliance/exports/${req.exportId}/download`)).status).toBe(
      403,
    );
    const closed = await as<LegalRequest>(
      hq1,
      'POST',
      `/v1/platform/legal/requests/${req.id}/close`,
      { note: 'Produced to the court' },
    );
    expect(closed.body.status).toBe('closed');
    const after = (await as<LegalHold[]>(owner, 'GET', '/v1/compliance/holds')).body.find(
      (x) => x.id === hold.id,
    )!;
    expect(after.status).toBe('released');
  });

  it('a non-disclosure order keeps the pack out of the workspace’s view', async () => {
    const c = await as<LegalRequest>(hq1, 'POST', '/v1/platform/legal/requests', {
      tenantId: tid(),
      legalBasis: { authority: 'Agency X', referenceNumber: 'NDO-1' },
      requesterName: 'Officer Y',
      receivedAt: new Date().toISOString(),
      scope: { conversationIds: [other.conversationId] },
      notifyOwner: false,
      nonDisclosureNote: 'Order para 4 prohibits informing the customer',
      preserve: false,
    });
    await as(hq1, 'POST', `/v1/platform/legal/requests/${c.body.id}/validate`, {
      checks: ['Verified'],
      valid: true,
    });
    await as(hq2, 'POST', `/v1/platform/legal/requests/${c.body.id}/decision`, { approve: true });
    const r = await until(
      async () =>
        (
          await as<LegalRequest & { export: EvidenceExport | null }>(
            hq1,
            'GET',
            `/v1/platform/legal/requests/${c.body.id}`,
          )
        ).body,
      (x) => x.export?.status === 'ready',
    );
    const visible = (await as<EvidenceExport[]>(owner, 'GET', '/v1/compliance/exports')).body.map(
      (e) => e.id,
    );
    expect(visible).not.toContain(r.exportId);
    const audit = (
      await as<{ action: string; metadata: { reference?: string } }[]>(
        owner,
        'GET',
        '/v1/compliance/audit?q=legal_request',
      )
    ).body;
    expect(audit.some((a) => a.metadata?.reference === 'NDO-1')).toBe(false);
  });
});
