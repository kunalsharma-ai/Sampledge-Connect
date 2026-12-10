import { createHash } from 'node:crypto';
import { PassThrough, Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { zipSync, strToU8 } from 'fflate';
import { GridFSBucket } from 'mongodb';
import {
  CreateEvidenceExportSchema,
  DecideSchema,
  type ComplianceScope,
  type CreateEvidenceExport,
  type EvidenceExport,
} from '@sampledge/contracts';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { renderPdf } from '../documents/pdf.js';
import type { Block } from '../documents/model.js';
import { TenantDb } from '../database/tenant-db.js';
import { ComplianceAccess } from './access.service.js';
import { ArchiveService, canonicalJson, sha256, type ArchivedRecord } from './archive.service.js';
import { LegalHoldsService } from './holds.service.js';
import { KeyVault } from './key-vault.service.js';
import { complianceGlobal, complianceStore, type EvidenceExportDoc } from './store.js';

const DAY = 86_400_000;
/** Attachments beyond this total are listed in the manifest but not packed (ask for them separately). */
const MAX_ATTACHMENT_BYTES = 512 * 1024 * 1024;

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  // Neutralise spreadsheet formulas, then quote.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};
const safeName = (s: string) => s.replace(/[^\w.\- ]+/g, '_').slice(0, 80) || 'file';

export interface ActorRef {
  userId: string;
  name: string;
}

/**
 * Legal evidence export (docs/compliance.md → Evidence exports).
 *
 * Nothing is produced until a second authorised person approves: the requester can never
 * approve their own export. The pack is built from the encrypted archive (so deleted and edited
 * messages are included as they were), contains PDF/JSON/CSV, the files, delivery and read
 * records, a chain-verification report, a chain-of-custody log, and a manifest with the SHA-256
 * of every file, signed with SampConnect's Ed25519 evidence key. The pack is stored encrypted
 * and every download is recorded in its chain of custody.
 *
 * It does not make anything admissible by itself: that depends on the law and the court.
 */
@Injectable()
export class EvidenceService {
  private readonly log = new Logger('EvidenceExport');
  private readonly bucket: GridFSBucket;

  constructor(
    private readonly db: TenantDb,
    private readonly access: ComplianceAccess,
    private readonly archive: ArchiveService,
    private readonly holds: LegalHoldsService,
    private readonly vault: KeyVault,
    private readonly audit: AuditService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {
    this.bucket = new GridFSBucket(db.raw, { bucketName: 'evidence_packages' });
  }

  toApi(e: EvidenceExportDoc): EvidenceExport {
    return {
      id: e._id,
      origin: e.origin,
      legalRequestId: e.legalRequestId,
      scope: e.scope,
      formats: e.formats,
      includeAttachments: e.includeAttachments,
      includeHistory: e.includeHistory,
      legalBasis: e.legalBasis,
      reason: e.reason,
      status: e.status,
      requestedBy: { userId: e.requestedBy, name: e.requestedByName },
      requestedAt: e.requestedAt.toISOString(),
      decisions: e.decisions.map((d) => ({ ...d, at: d.at.toISOString() })),
      generatedAt: e.generatedAt?.toISOString() ?? null,
      files: e.files,
      manifestSha256: e.manifestSha256,
      signature: e.signature,
      signingKeyFingerprint: e.signingKeyFingerprint,
      packageSha256: e.packageSha256,
      packageBytes: e.packageBytes,
      counts: e.counts,
      custody: e.custody.map((c) => ({ ...c, at: c.at.toISOString() })),
      expiresAt: e.expiresAt?.toISOString() ?? null,
      error: e.error,
    };
  }

  async list(ctx: TenantContext): Promise<EvidenceExport[]> {
    await this.access.assert(ctx, 'compliance.view');
    const rows = await complianceStore(this.db, ctx.tenantId)
      .exports.find({ hiddenFromWorkspace: false }, { sort: { requestedAt: -1 }, limit: 200 })
      .toArray();
    return rows.map((r) => this.toApi(r));
  }

  async create(ctx: TenantContext, input: unknown, ip: string | null): Promise<EvidenceExport> {
    await this.access.assert(ctx, 'compliance.export.request');
    const body = parse(CreateEvidenceExportSchema, input);
    const name = await this.access.displayName(ctx.tenantId, ctx.userId);
    const e = await this.insert(ctx.tenantId, body, {
      origin: 'workspace',
      legalRequestId: null,
      by: { userId: ctx.userId, name },
      hidden: false,
      ip,
    });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.export_requested',
      target: { type: 'evidence_export', id: e._id },
      ip,
      metadata: { scope: body.scope, legalBasis: body.legalBasis, formats: body.formats },
    });
    return this.toApi(e);
  }

  async insert(
    tenantId: string,
    body: CreateEvidenceExport,
    o: {
      origin: 'workspace' | 'platform';
      legalRequestId: string | null;
      by: ActorRef;
      hidden: boolean;
      ip: string | null;
    },
  ) {
    const now = new Date();
    const e = await complianceStore(this.db, tenantId).exports.insertOne({
      origin: o.origin,
      legalRequestId: o.legalRequestId,
      scope: body.scope,
      formats: body.formats,
      includeAttachments: body.includeAttachments,
      includeHistory: body.includeHistory,
      legalBasis: body.legalBasis,
      reason: body.reason,
      status: 'pending_approval',
      requestedBy: o.by.userId,
      requestedByName: o.by.name,
      requestedAt: now,
      decisions: [],
      hiddenFromWorkspace: o.hidden,
      generatedAt: null,
      files: [],
      manifestSha256: null,
      signature: null,
      signingKeyFingerprint: null,
      packageKey: null,
      packageSha256: null,
      packageBytes: 0,
      keyVersion: null,
      counts: { conversations: 0, messages: 0, versions: 0, attachments: 0 },
      custody: [{ at: now, action: 'requested', actor: o.by.name, ip: o.ip, detail: body.reason }],
      expiresAt: null,
      error: null,
    });
    await this.access.changed(tenantId, 'exports');
    return e;
  }

  /** Approve or reject. The person who asked can never approve their own export. */
  async decide(ctx: TenantContext, id: string, input: unknown, ip: string | null) {
    await this.access.assert(ctx, 'compliance.export.approve');
    const body = parse(DecideSchema, input);
    const store = complianceStore(this.db, ctx.tenantId);
    const e = await store.exports.findOne({ _id: id, hiddenFromWorkspace: false });
    if (!e) throw notFound('Evidence export');
    if (e.origin !== 'workspace')
      throw forbidden('This export belongs to a legal request handled by SampConnect');
    if (e.requestedBy === ctx.userId)
      throw new AppError(
        'FORBIDDEN',
        'Someone other than the requester has to approve an evidence export',
        { reason: 'two_person_rule' },
      );
    const name = await this.access.displayName(ctx.tenantId, ctx.userId);
    await this.applyDecision(
      ctx.tenantId,
      e,
      { userId: ctx.userId, name },
      body.approve,
      body.note,
      ip,
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: body.approve ? 'compliance.export_approved' : 'compliance.export_rejected',
      target: { type: 'evidence_export', id },
      ip,
      metadata: { note: body.note, requestedBy: e.requestedBy },
    });
    return this.toApi((await store.exports.findOne({ _id: id }))!);
  }

  async applyDecision(
    tenantId: string,
    e: EvidenceExportDoc,
    by: ActorRef,
    approve: boolean,
    note: string,
    ip: string | null,
  ) {
    const now = new Date();
    const r = await complianceStore(this.db, tenantId).exports.updateOne(
      { _id: e._id, status: 'pending_approval' },
      {
        $set: { status: approve ? 'approved' : 'rejected' },
        $push: {
          decisions: { by: by.userId, name: by.name, approve, note, at: now },
          custody: {
            at: now,
            action: approve ? 'approved' : 'rejected',
            actor: by.name,
            ip,
            detail: note,
          },
        },
      },
    );
    if (!r.modifiedCount)
      throw new AppError('CONFLICT', 'This export is no longer waiting for approval');
    await this.access.changed(tenantId, 'exports');
    if (approve)
      setImmediate(() => void this.generate(tenantId, e._id).catch((err) => this.log.error(err)));
  }

  async cancel(ctx: TenantContext, id: string, ip: string | null) {
    const store = complianceStore(this.db, ctx.tenantId);
    const e = await store.exports.findOne({ _id: id, hiddenFromWorkspace: false });
    if (!e) throw notFound('Evidence export');
    if (e.requestedBy !== ctx.userId && ctx.role !== 'owner') throw forbidden();
    const name = await this.access.displayName(ctx.tenantId, ctx.userId);
    const r = await store.exports.updateOne(
      { _id: id, status: 'pending_approval' },
      {
        $set: { status: 'cancelled' },
        $push: { custody: { at: new Date(), action: 'cancelled', actor: name, ip, detail: '' } },
      },
    );
    if (!r.modifiedCount)
      throw new AppError('CONFLICT', 'Only a request still waiting for approval can be cancelled');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.export_cancelled',
      target: { type: 'evidence_export', id },
      ip,
    });
    await this.access.changed(ctx.tenantId, 'exports');
    return this.toApi((await store.exports.findOne({ _id: id }))!);
  }

  // ─── generation ───────────────────────────────────────────────────────────

  private async records(tenantId: string, scope: ComplianceScope, includeHistory: boolean) {
    const convs = await this.holds.conversationsOf(tenantId, scope);
    const ids =
      convs === 'all'
        ? (
            await this.db
              .for(tenantId)
              .conversations.find({}, { projection: { _id: 1 } })
              .toArray()
          ).map((c) => c._id)
        : [...convs];
    // Bring the archive up to date first, so the pack includes everything up to now.
    for (const c of ids) await this.archive.archiveConversation(tenantId, c).catch(() => 0);
    const from = scope.from ? new Date(scope.from) : null;
    const to = scope.to ? new Date(scope.to) : null;
    const recs = await this.archive.read(tenantId, { conversationId: { $in: ids } });
    const inRange = (r: ArchivedRecord) =>
      r.entry.kind !== 'message' ||
      ((!from || r.entry.occurredAt >= from) && (!to || r.entry.occurredAt <= to));
    let out = recs.filter(inRange);
    if (!includeHistory) {
      const latest = new Map<string, number>();
      for (const r of out) if (r.entry.messageId) latest.set(r.entry.messageId, r.entry.seq);
      out = out.filter((r) => !r.entry.messageId || latest.get(r.entry.messageId) === r.entry.seq);
    }
    return { conversationIds: ids, records: out };
  }

  async generate(tenantId: string, id: string): Promise<void> {
    const store = complianceStore(this.db, tenantId);
    const claimed = await store.exports.findOneAndUpdate(
      { _id: id, status: 'approved' },
      { $set: { status: 'generating' } },
      { returnDocument: 'after' },
    );
    if (!claimed) return;
    const e = claimed;
    try {
      const t = this.db.for(tenantId);
      const tenant = await this.db.tenants.findOne(
        { _id: tenantId },
        { projection: { name: 1, slug: 1 } },
      );
      const generatedAt = new Date();
      const { conversationIds, records } = await this.records(tenantId, e.scope, e.includeHistory);
      const convs = await t.conversations.find({ _id: { $in: conversationIds } }).toArray();
      const convName = new Map(
        convs.map((c) => [c._id, c.name ?? (c.kind === 'dm' ? 'Direct message' : c.kind)]),
      );
      const userIds = new Set<string>();
      for (const r of records) {
        if (r.entry.senderId) userIds.add(r.entry.senderId);
        if (r.entry.kind === 'members')
          for (const m of (r.record.members as { userId: string }[]) ?? []) userIds.add(m.userId);
      }
      const users = await t.users
        .find(
          { _id: { $in: [...userIds] } },
          { projection: { displayName: 1, email: 1, phone: 1 } },
        )
        .toArray();
      const userMap = new Map(users.map((u) => [u._id, u]));
      const who = (id: string | null) =>
        id ? (userMap.get(id)?.displayName ?? `Former member ${id}`) : 'System';

      // Versions per message, for "version n of m".
      const versions = new Map<string, number>();
      const msgRecords = records.filter((r) => r.entry.kind === 'message');
      const versionNo = new Map<string, number>();
      for (const r of msgRecords) {
        const n = (versions.get(r.entry.messageId!) ?? 0) + 1;
        versions.set(r.entry.messageId!, n);
        versionNo.set(r.entry._id, n);
      }
      const rows = msgRecords.map((r) => {
        const rec = r.record as {
          content?: { text?: string; mentions?: string[] };
          messageType?: string;
          attachmentIds?: string[];
          attachments?: { attachmentId?: string; fileName?: string; sha256?: string | null }[];
          replyToMessageId?: string | null;
          editedAt?: string | null;
          deletedAt?: string | null;
          createdAt?: string;
          metadata?: Record<string, unknown>;
        };
        return {
          conversationId: r.entry.conversationId,
          conversation: convName.get(r.entry.conversationId) ?? r.entry.conversationId,
          messageId: r.entry.messageId!,
          order: r.entry.serverSequence,
          version: versionNo.get(r.entry._id)!,
          versions: versions.get(r.entry.messageId!)!,
          changeSequence: r.entry.changeSequence,
          sentAt: r.entry.occurredAt.toISOString(),
          archivedAt: r.entry.capturedAt.toISOString(),
          senderId: r.entry.senderId,
          sender: who(r.entry.senderId),
          senderEmail: r.entry.senderId ? (userMap.get(r.entry.senderId)?.email ?? '') : '',
          type: rec.messageType ?? 'text',
          text: rec.content?.text ?? '',
          mentions: rec.content?.mentions ?? [],
          replyTo: rec.replyToMessageId ?? null,
          attachmentIds: rec.attachmentIds ?? [],
          editedAt: rec.editedAt ?? null,
          deletedAt: rec.deletedAt ?? null,
          archiveEntry: { seq: r.entry.seq, hash: r.entry.hash, contentHash: r.entry.contentHash },
        };
      });
      const membership = records
        .filter((r) => r.entry.kind === 'members')
        .map((r) => ({
          conversationId: r.entry.conversationId,
          conversation: convName.get(r.entry.conversationId) ?? r.entry.conversationId,
          snapshotAt: r.entry.capturedAt.toISOString(),
          members: (
            (r.record.members as { userId: string; role: string; joinedAt: string }[]) ?? []
          ).map((m) => ({
            ...m,
            name: who(m.userId),
            email: userMap.get(m.userId)?.email ?? '',
          })),
        }));
      const receipts = await t.message_receipts
        .find({ conversationId: { $in: conversationIds } })
        .toArray();

      const files: Record<string, Uint8Array> = {};
      const add = (name: string, data: Uint8Array | string) => {
        files[name] = typeof data === 'string' ? strToU8(data) : data;
      };

      // Attachments: preserved copies first (held), then live storage.
      let attachmentBytes = 0;
      const attachmentsIndex: {
        attachmentId: string;
        file: string | null;
        sha256: string | null;
        recordedSha256: string | null;
        match: boolean | null;
        note: string;
      }[] = [];
      if (e.includeAttachments) {
        const ids = [...new Set(rows.flatMap((r) => r.attachmentIds))];
        const atts = await t.attachments.find({ _id: { $in: ids } }).toArray();
        const byId = new Map(atts.map((a) => [a._id, a]));
        for (const aid of ids) {
          const a = byId.get(aid);
          let stream: Readable | null = await this.holds.openBlob(tenantId, aid);
          if (!stream && a?.storageKey) stream = this.storage.get(a.storageKey);
          if (!stream) {
            attachmentsIndex.push({
              attachmentId: aid,
              file: null,
              sha256: null,
              recordedSha256: a?.sha256 ?? null,
              match: null,
              note: 'File no longer stored',
            });
            continue;
          }
          try {
            const parts: Buffer[] = [];
            for await (const c of stream) {
              parts.push(c as Buffer);
              attachmentBytes += (c as Buffer).length;
              if (attachmentBytes > MAX_ATTACHMENT_BYTES) throw new Error('size');
            }
            const buf = Buffer.concat(parts);
            const name = `attachments/${aid}-${safeName(a?.fileName ?? 'file')}`;
            add(name, buf);
            const h = sha256(buf);
            attachmentsIndex.push({
              attachmentId: aid,
              file: name,
              sha256: h,
              recordedSha256: a?.sha256 ?? null,
              match: a?.sha256 ? a.sha256 === h : null,
              note: '',
            });
          } catch (err) {
            attachmentsIndex.push({
              attachmentId: aid,
              file: null,
              sha256: null,
              recordedSha256: a?.sha256 ?? null,
              match: null,
              note:
                (err as Error).message === 'size'
                  ? 'Not packed: the pack reached its size limit; ask for it separately'
                  : 'Could not be read',
            });
            stream.destroy();
          }
        }
      }

      const chains = [];
      for (const c of conversationIds)
        chains.push({
          conversationId: c,
          ...(await this.archive.verifyConversation(tenantId, c, true)),
        });

      const messagesJson = {
        exportId: e._id,
        generatedAt: generatedAt.toISOString(),
        timezone: 'UTC',
        conversations: convs.map((c) => ({
          id: c._id,
          name: c.name,
          kind: c.kind,
          createdAt: c.createdAt,
          createdBy: c.createdBy,
        })),
        participants: users.map((u) => ({ id: u._id, name: u.displayName, email: u.email })),
        membership,
        messages: rows,
      };
      if (e.formats.includes('json')) {
        add('messages.json', JSON.stringify(messagesJson, null, 2));
        add(
          'receipts.json',
          JSON.stringify(
            receipts.map(({ tenantId: _t, ...r }) => r),
            null,
            2,
          ),
        );
      }
      if (e.formats.includes('csv')) {
        const head = [
          'conversation_id',
          'conversation',
          'order',
          'message_id',
          'version',
          'of_versions',
          'sent_at_utc',
          'sender_id',
          'sender',
          'sender_email',
          'type',
          'text',
          'reply_to',
          'attachments',
          'edited_at',
          'deleted_at',
          'archive_hash',
        ];
        const lines = [head.map(csvCell).join(',')];
        for (const r of rows)
          lines.push(
            [
              r.conversationId,
              r.conversation,
              r.order,
              r.messageId,
              r.version,
              r.versions,
              r.sentAt,
              r.senderId,
              r.sender,
              r.senderEmail,
              r.type,
              r.text,
              r.replyTo,
              r.attachmentIds.join(' '),
              r.editedAt,
              r.deletedAt,
              r.archiveEntry.hash,
            ]
              .map(csvCell)
              .join(','),
          );
        add('messages.csv', '﻿' + lines.join('\r\n'));
        const pl = ['user_id,name,email'];
        for (const u of users) pl.push([u._id, u.displayName, u.email].map(csvCell).join(','));
        add('participants.csv', '﻿' + pl.join('\r\n'));
      }
      if (e.formats.includes('pdf'))
        add(
          'transcript.pdf',
          await this.pdf(e, tenant?.name ?? '', generatedAt, rows, membership, convName),
        );

      add('attachments-index.json', JSON.stringify(attachmentsIndex, null, 2));
      add(
        'chain-verification.json',
        JSON.stringify({ verifiedAt: new Date().toISOString(), conversations: chains }, null, 2),
      );
      add(
        'custody.json',
        JSON.stringify(
          [
            ...e.custody,
            { at: generatedAt, action: 'generated', actor: 'SampConnect', ip: null, detail: '' },
          ],
          null,
          2,
        ),
      );
      add('certificate-bsa-s63-template.txt', s63Template(tenant?.name ?? '', e._id));
      add('README.txt', readme(e._id));

      const manifest = {
        schema: 'sampconnect-evidence/1',
        exportId: e._id,
        source: {
          system: 'SampConnect',
          tenantId,
          organization: tenant?.name ?? '',
          workspaceSlug: tenant?.slug ?? '',
        },
        scope: e.scope,
        includeHistory: e.includeHistory,
        legalBasis: e.legalBasis,
        reason: e.reason,
        authorization: {
          origin: e.origin,
          legalRequestId: e.legalRequestId,
          requestedBy: { userId: e.requestedBy, name: e.requestedByName, at: e.requestedAt },
          decisions: e.decisions,
        },
        generatedAt: generatedAt.toISOString(),
        timezone: 'UTC',
        counts: {
          conversations: conversationIds.length,
          messages: versions.size,
          versions: rows.length,
          attachments: attachmentsIndex.filter((a) => a.file).length,
        },
        archive: {
          encryption: 'AES-256-GCM per workspace key',
          hashChain: 'SHA-256 per conversation',
          allChainsOk: chains.every((c) => c.ok),
        },
        files: Object.entries(files)
          .map(([name, data]) => ({ name, sha256: sha256(Buffer.from(data)), bytes: data.length }))
          .sort((a, b) => a.name.localeCompare(b.name)),
        notice:
          'Produced by SampConnect from its encrypted archive. Integrity can be checked with the SHA-256 values above and the signature in manifest.sig. Admissibility in any proceeding depends on the applicable law, the certificate required by it (for India, Bharatiya Sakshya Adhiniyam 2023 section 63) and the court.',
      };
      const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2));
      const sig = await this.vault.signEvidence(manifestBytes);
      add('manifest.json', manifestBytes);
      add('manifest.sig', sig.signature + '\n');
      add('signing-public-key.pem', sig.publicKeyPem);

      const zip = Buffer.from(zipSync(files, { level: 6, mtime: generatedAt }));
      const packageSha256 = sha256(zip);
      const packageKey = `${tenantId}/${e._id}.zip.sce`;
      const { keyVersion, stream } = await this.vault.sealStream(tenantId, `evidence:${e._id}`);
      await pipeline(
        Readable.from([zip]),
        stream,
        this.bucket.openUploadStream(packageKey, {
          metadata: { tenantId, exportId: e._id, keyVersion },
        }),
      );
      const policy = await this.access.policy(tenantId);
      await store.exports.updateOne(
        { _id: e._id },
        {
          $set: {
            status: 'ready',
            generatedAt,
            files: manifest.files
              .map((f) => ({ name: f.name, sha256: f.sha256, sizeBytes: f.bytes }))
              .concat([
                {
                  name: 'manifest.json',
                  sha256: sha256(manifestBytes),
                  sizeBytes: manifestBytes.length,
                },
              ]),
            manifestSha256: sha256(manifestBytes),
            signature: sig.signature,
            signingKeyFingerprint: sig.fingerprint,
            packageKey,
            packageSha256,
            packageBytes: zip.length,
            keyVersion,
            counts: manifest.counts,
            expiresAt: new Date(generatedAt.getTime() + policy.exportDays * DAY),
          },
          $push: {
            custody: {
              at: generatedAt,
              action: 'generated',
              actor: 'SampConnect',
              ip: null,
              detail: `Package SHA-256 ${packageSha256}; manifest SHA-256 ${sha256(manifestBytes)}`,
            },
          },
        },
      );
      await this.audit.record({
        tenantId,
        actorId: null,
        action: 'compliance.export_generated',
        target: { type: 'evidence_export', id: e._id },
        metadata: { packageSha256, counts: manifest.counts, conversations: conversationIds },
      });
    } catch (err) {
      this.log.error(`evidence ${id}: ${(err as Error).stack ?? err}`);
      await store.exports.updateOne(
        { _id: id },
        { $set: { status: 'failed', error: (err as Error).message } },
      );
    }
    await this.access.changed(tenantId, 'exports');
  }

  private async pdf(
    e: EvidenceExportDoc,
    orgName: string,
    at: Date,
    rows: {
      conversationId: string;
      conversation: string;
      order: number | null;
      version: number;
      versions: number;
      sentAt: string;
      sender: string;
      senderEmail: string;
      text: string;
      attachmentIds: string[];
      editedAt: string | null;
      deletedAt: string | null;
      messageId: string;
    }[],
    membership: {
      conversationId: string;
      snapshotAt: string;
      members: { name: string; email: string; role: string }[];
    }[],
    convName: Map<string, string>,
  ) {
    const blocks: Block[] = [];
    const byConv = new Map<string, typeof rows>();
    for (const r of rows)
      byConv.set(r.conversationId, [...(byConv.get(r.conversationId) ?? []), r]);
    for (const [cid, list] of byConv) {
      blocks.push({ kind: 'heading', text: convName.get(cid) ?? cid });
      const m = membership.filter((x) => x.conversationId === cid).at(-1);
      if (m)
        blocks.push({
          kind: 'table',
          columns: ['Member', 'Email', 'Role'],
          widths: [0.4, 0.45, 0.15],
          rows: m.members.map((x) => [x.name, x.email, x.role]),
        });
      for (const r of list) {
        const flags = [
          `#${r.order ?? '?'}`,
          r.versions > 1 ? `version ${r.version} of ${r.versions}` : '',
          r.editedAt ? 'edited' : '',
          r.deletedAt ? 'deleted in app' : '',
        ].filter(Boolean);
        blocks.push({
          kind: 'chat',
          line: {
            who: `${r.sender}${r.senderEmail ? ` <${r.senderEmail}>` : ''}`,
            at: `${r.sentAt.replace('T', ' ').slice(0, 19)} UTC · ${flags.join(' · ')}`,
            text: r.text || (r.attachmentIds.length ? '' : '(no text)'),
            files: r.attachmentIds.map((a) => `attachment ${a}`),
            edited: !!r.editedAt,
          },
        });
      }
    }
    if (!rows.length)
      blocks.push({ kind: 'paragraph', text: 'No messages in this scope.', muted: true });
    return renderPdf(
      {
        title: `Evidence export ${e._id}`,
        subtitle: `${e.legalBasis.authority} · ${e.legalBasis.referenceNumber}`,
        eyebrow: 'Evidence export',
        orgName,
        appName: 'SampConnect',
        logo: null,
        brand: '#0f766e',
        language: 'en',
        facts: [
          ['Organization', orgName],
          ['Authority', e.legalBasis.authority],
          ['Reference', e.legalBasis.referenceNumber],
          ['Provision', e.legalBasis.provision || '—'],
          ['Requested by', e.requestedByName],
          [
            'Approved by',
            e.decisions
              .filter((d) => d.approve)
              .map((d) => d.name)
              .join(', ') || '—',
          ],
          [
            'Period',
            `${e.scope.from?.slice(0, 10) ?? 'start'} – ${e.scope.to?.slice(0, 10) ?? 'now'}`,
          ],
          ['Generated', `${at.toISOString().replace('T', ' ').slice(0, 19)} UTC`],
        ],
        blocks,
        footer: `SampConnect evidence export ${e._id}. Check integrity with manifest.json and manifest.sig. Confidential.`,
        watermark: null,
        author: 'SampConnect',
        subject: `Evidence export ${e._id}`,
      },
      'classic',
    );
  }

  // ─── download, verify, expire ─────────────────────────────────────────────

  /** Streams the decrypted pack. Only the requester and approvers; recorded in the chain of custody. */
  async download(ctx: TenantContext, id: string, ip: string | null) {
    const store = complianceStore(this.db, ctx.tenantId);
    const e = await store.exports.findOne({ _id: id, hiddenFromWorkspace: false });
    if (!e) throw notFound('Evidence export');
    if (e.origin !== 'workspace')
      throw forbidden('This pack is delivered by SampConnect to the requesting authority');
    const perms = await this.access.permissions(ctx);
    const involved =
      e.requestedBy === ctx.userId || e.decisions.some((d) => d.approve && d.by === ctx.userId);
    if (
      !involved ||
      !(perms.includes('compliance.export.request') || perms.includes('compliance.export.approve'))
    )
      throw forbidden(
        'Only the person who asked for this export, or who approved it, can download it',
      );
    const name = await this.access.displayName(ctx.tenantId, ctx.userId);
    return this.openPackage(ctx.tenantId, e, { name, userId: ctx.userId }, ip);
  }

  async openPackage(
    tenantId: string,
    e: EvidenceExportDoc,
    by: { name: string; userId: string | null },
    ip: string | null,
  ) {
    if (e.status !== 'ready' || !e.packageKey)
      throw new AppError('CONFLICT', 'The pack is not ready');
    await complianceStore(this.db, tenantId).exports.updateOne(
      { _id: e._id },
      {
        $push: {
          custody: {
            at: new Date(),
            action: 'downloaded',
            actor: by.name,
            ip,
            detail: `Package SHA-256 ${e.packageSha256}`,
          },
        },
      },
    );
    await this.audit.record({
      tenantId,
      actorId: by.userId,
      action: 'compliance.export_downloaded',
      target: { type: 'evidence_export', id: e._id },
      ip,
      metadata: { packageSha256: e.packageSha256, origin: e.origin },
    });
    await this.access.changed(tenantId, 'exports');
    const out = new PassThrough();
    pipeline(
      this.bucket.openDownloadStreamByName(e.packageKey),
      this.vault.openStream(tenantId, `evidence:${e._id}`),
      out,
    ).catch((err) => out.destroy(err as Error));
    return { stream: out, fileName: `sampconnect-evidence-${e._id}.zip`, sha256: e.packageSha256 };
  }

  /** Checks a manifest and its signature against SampConnect's evidence key. */
  async verify(manifest: string, signature: string) {
    const k = await this.vault.evidencePublicKey();
    const ok = KeyVault.verifySignature(Buffer.from(manifest), signature.trim(), k.publicKeyPem);
    let exportId: string | null = null;
    let known: boolean | null = null;
    try {
      exportId = (JSON.parse(manifest) as { exportId?: string }).exportId ?? null;
    } catch {
      /* not JSON */
    }
    if (exportId) {
      const e = await complianceGlobal(this.db).exportsAll.findOne(
        { _id: exportId },
        { projection: { manifestSha256: 1 } },
      );
      known = e ? e.manifestSha256 === sha256(Buffer.from(manifest)) : false;
    }
    return { signatureValid: ok, exportId, matchesRecord: known, fingerprint: k.fingerprint };
  }

  async expire(now = new Date()): Promise<number> {
    const g = complianceGlobal(this.db);
    let n = 0;
    for await (const e of g.exportsAll.find({ status: 'ready', expiresAt: { $lte: now } })) {
      if (e.packageKey)
        for await (const f of this.bucket.find({ filename: e.packageKey }))
          await this.bucket.delete(f._id).catch(() => undefined);
      await g.exportsAll.updateOne(
        { _id: e._id },
        {
          $set: { status: 'expired', packageKey: null },
          $push: {
            custody: {
              at: now,
              action: 'expired',
              actor: 'SampConnect',
              ip: null,
              detail: 'Pack deleted after the retention period',
            },
          },
        },
      );
      n++;
    }
    return n;
  }

  /** Stable JSON used in tests and the verification script. */
  static canonical(v: unknown) {
    return canonicalJson(v);
  }

  static sha256(b: Buffer) {
    return createHash('sha256').update(b).digest('hex');
  }
}

function s63Template(org: string, id: string) {
  return `CERTIFICATE UNDER SECTION 63(4) OF THE BHARATIYA SAKSHYA ADHINIYAM, 2023 (TEMPLATE)

This is a TEMPLATE only. It must be completed, checked by a qualified lawyer, and signed by the
appropriate person (Part A) and an expert (Part B, where required) in the form the law prescribes
(see the Schedule to the Adhiniyam). SampConnect does not certify admissibility.

PART A (to be filled by the party / person in charge of the computer resource)
1. I, ______________________ (name), ______________________ (designation), of ${org || '______________'},
   state that the electronic records listed in manifest.json of SampConnect evidence export ${id}
   were produced by the computer resource described below.
2. Computer resource: SampConnect communication platform, operated by ______________________,
   hosted at ______________________.
3. The records were produced in the ordinary course of activities, during a period in which the
   computer resource was operating properly / any period of malfunction did not affect the records:
   ______________________.
4. The hash values (SHA-256) of the records are those listed in manifest.json, whose SHA-256 is
   recorded in the chain of custody; the manifest is signed with the Ed25519 key in
   signing-public-key.pem.
Place: ____________   Date: ____________   Signature: ____________

PART B (to be filled by the expert, where required)
I, ______________________ (name), ______________________ (qualification), have examined the records
and verified the hash values listed in manifest.json. Method: ______________________.
Place: ____________   Date: ____________   Signature: ____________
`;
}

function readme(id: string) {
  return `SampConnect evidence export ${id}

Files
- transcript.pdf          Readable transcript (UTC times). Edited and deleted messages appear in every archived version.
- messages.json / .csv    Every archived message version with ids, order, sender, timestamps and archive hashes.
- participants.csv        People in the export.
- receipts.json           Delivery and read positions per person and conversation.
- attachments/            Files sent in the conversations; attachments-index.json lists their SHA-256.
- chain-verification.json Result of checking each conversation's archive hash chain when the pack was made.
- custody.json            Chain of custody up to generation (later downloads are logged by SampConnect).
- manifest.json           Source, scope, legal basis, approvals, and the SHA-256 of every file above.
- manifest.sig            Ed25519 signature of manifest.json (base64).
- signing-public-key.pem  The public key that verifies manifest.sig.

Checking integrity
1. Hash each file with SHA-256 and compare with manifest.json ("files").
2. Verify the signature, e.g. with Node.js:
   node -e "const c=require('crypto'),f=require('fs');console.log(c.verify(null,f.readFileSync('manifest.json'),c.createPublicKey(f.readFileSync('signing-public-key.pem')),Buffer.from(f.readFileSync('manifest.sig','utf8').trim(),'base64')))"
   or run scripts/verify-evidence.mjs from the SampConnect repository on the unzipped folder.
3. Compare the public key fingerprint with the one SampConnect publishes.

Any change to any file makes step 1 or 2 fail.
`;
}
