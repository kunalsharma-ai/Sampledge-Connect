import { Inject, Injectable, Logger } from '@nestjs/common';
import { GridFSBucket, type Filter } from 'mongodb';
import { pipeline } from 'node:stream/promises';
import {
  CreateLegalHoldSchema,
  ReleaseLegalHoldSchema,
  type ComplianceScope,
  type CreateLegalHold,
  type LegalHold,
} from '@sampledge/contracts';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { ComplianceAccess } from './access.service.js';
import { KeyVault } from './key-vault.service.js';
import {
  complianceGlobal,
  complianceStore,
  type ArchiveEntryDoc,
  type LegalHoldDoc,
} from './store.js';

export interface HeldScope {
  holdId: string;
  all: boolean;
  conversationIds: Set<string>;
  from: Date | null;
  to: Date | null;
}

/**
 * Legal holds (docs/compliance.md → Legal holds). A hold preserves every archived version of
 * the messages in its scope, their attachments, and the workspace's audit log, past retention,
 * workspace deletion and disappearing messages, until an authorised person releases it.
 * People can still delete messages in the app (that is recorded as a new version); the
 * preserved original is what evidence exports use.
 */
@Injectable()
export class LegalHoldsService {
  private readonly log = new Logger('LegalHolds');
  private cache = new Map<string, { at: number; scopes: HeldScope[] }>();
  private readonly blobs: GridFSBucket;

  constructor(
    private readonly db: TenantDb,
    private readonly access: ComplianceAccess,
    private readonly audit: AuditService,
    private readonly vault: KeyVault,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {
    this.blobs = new GridFSBucket(db.raw, { bucketName: 'compliance_blobs' });
  }

  private toApi(h: LegalHoldDoc, preservedCount: number): LegalHold {
    return {
      id: h._id,
      name: h.name,
      reason: h.reason,
      authorityReference: h.authorityReference,
      scope: h.scope,
      status: h.status,
      origin: h.origin,
      createdBy: { userId: h.createdBy, name: h.createdByName },
      createdAt: h.createdAt.toISOString(),
      reviewOn: h.reviewOn?.toISOString() ?? null,
      releasedBy: h.releasedBy ? { userId: h.releasedBy, name: h.releasedByName ?? '' } : null,
      releasedAt: h.releasedAt?.toISOString() ?? null,
      releaseReason: h.releaseReason,
      preservedCount,
      history: h.history.map((x) => ({ ...x, at: x.at.toISOString() })),
    };
  }

  async list(ctx: TenantContext): Promise<LegalHold[]> {
    await this.access.assert(ctx, 'compliance.view');
    const holds = await complianceStore(this.db, ctx.tenantId)
      .holds.find({}, { sort: { createdAt: -1 }, limit: 500 })
      .toArray();
    return Promise.all(
      holds.map(async (h) => this.toApi(h, await this.preservedCount(ctx.tenantId, h))),
    );
  }

  async create(ctx: TenantContext, input: unknown, ip: string | null): Promise<LegalHold> {
    await this.access.assert(ctx, 'compliance.holds');
    const body = parse(CreateLegalHoldSchema, input);
    await this.checkScope(ctx.tenantId, body.scope);
    const name = await this.access.displayName(ctx.tenantId, ctx.userId);
    const h = await this.insert(ctx.tenantId, body, {
      origin: 'workspace',
      by: ctx.userId,
      byName: name,
      legalRequestId: null,
    });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.hold_placed',
      target: { type: 'legal_hold', id: h._id },
      ip,
      metadata: { name: h.name, authorityReference: h.authorityReference, scope: h.scope },
    });
    return this.toApi(h, await this.preservedCount(ctx.tenantId, h));
  }

  /** Console legal requests place holds too (origin 'platform'). */
  async insert(
    tenantId: string,
    body: CreateLegalHold,
    o: {
      origin: 'workspace' | 'platform';
      by: string;
      byName: string;
      legalRequestId: string | null;
    },
  ): Promise<LegalHoldDoc> {
    const now = new Date();
    const h = await complianceStore(this.db, tenantId).holds.insertOne({
      name: body.name,
      reason: body.reason,
      authorityReference: body.authorityReference,
      scope: body.scope,
      status: 'active',
      origin: o.origin,
      legalRequestId: o.legalRequestId,
      createdBy: o.by,
      createdByName: o.byName,
      createdAt: now,
      reviewOn: body.reviewOn ? new Date(body.reviewOn) : null,
      releasedBy: null,
      releasedByName: null,
      releasedAt: null,
      releaseReason: null,
      history: [{ at: now, action: 'placed', by: o.byName, note: body.reason }],
    });
    this.cache.delete(tenantId);
    await this.access.changed(tenantId, 'holds');
    // Copy attachments in scope into encrypted hold storage, in the background.
    void this.preserveAttachments(tenantId).catch((e) =>
      this.log.warn(`preserve: ${(e as Error).message}`),
    );
    return h;
  }

  async release(ctx: TenantContext, id: string, input: unknown, ip: string | null) {
    await this.access.assert(ctx, 'compliance.holds');
    const body = parse(ReleaseLegalHoldSchema, input);
    const store = complianceStore(this.db, ctx.tenantId);
    const h = await store.holds.findOne({ _id: id });
    if (!h) throw notFound('Legal hold');
    if (h.status !== 'active') throw new AppError('CONFLICT', 'This hold was already released');
    if (h.origin === 'platform')
      throw new AppError(
        'FORBIDDEN',
        'This hold was placed for a legal request handled by SampConnect; it is released when that request is closed',
      );
    const name = await this.access.displayName(ctx.tenantId, ctx.userId);
    const now = new Date();
    await store.holds.updateOne(
      { _id: id, status: 'active' },
      {
        $set: {
          status: 'released',
          releasedBy: ctx.userId,
          releasedByName: name,
          releasedAt: now,
          releaseReason: body.reason,
        },
        $push: { history: { at: now, action: 'released', by: name, note: body.reason } },
      },
    );
    this.cache.delete(ctx.tenantId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.hold_released',
      target: { type: 'legal_hold', id },
      ip,
      metadata: { name: h.name, reason: body.reason, authorityReference: body.authorityReference },
    });
    await this.access.changed(ctx.tenantId, 'holds');
    const after = await store.holds.findOne({ _id: id });
    return this.toApi(after!, 0);
  }

  async releaseFromPlatform(tenantId: string, id: string, byName: string, reason: string) {
    const now = new Date();
    await complianceStore(this.db, tenantId).holds.updateOne(
      { _id: id, status: 'active' },
      {
        $set: {
          status: 'released',
          releasedBy: 'sampconnect',
          releasedByName: byName,
          releasedAt: now,
          releaseReason: reason,
        },
        $push: { history: { at: now, action: 'released', by: byName, note: reason } },
      },
    );
    this.cache.delete(tenantId);
    await this.access.changed(tenantId, 'holds');
  }

  private async checkScope(tenantId: string, scope: ComplianceScope) {
    const t = this.db.for(tenantId);
    if (scope.conversationIds.length) {
      const n = await t.conversations.countDocuments({ _id: { $in: scope.conversationIds } });
      if (n !== new Set(scope.conversationIds).size)
        throw new AppError('VALIDATION_FAILED', 'Some conversations are not in this workspace');
    }
    if (scope.userIds.length) {
      const n = await t.users.countDocuments({ _id: { $in: scope.userIds } });
      if (n !== new Set(scope.userIds).size)
        throw new AppError('VALIDATION_FAILED', 'Some people are not in this workspace');
    }
  }

  // ─── what is held ─────────────────────────────────────────────────────────

  /** Conversations a scope reaches: listed ones, plus every conversation the listed people were in. */
  async conversationsOf(tenantId: string, scope: ComplianceScope): Promise<Set<string> | 'all'> {
    if (scope.all) return 'all';
    const ids = new Set(scope.conversationIds);
    if (scope.userIds.length) {
      const [members, deleted, sent] = await Promise.all([
        this.db
          .for(tenantId)
          .conversation_members.find(
            { userId: { $in: scope.userIds } },
            { projection: { conversationId: 1 } },
          )
          .toArray(),
        // Chats deleted for everyone keep their member list here until they are erased.
        this.db
          .for(tenantId)
          .deleted_conversations.find(
            { 'members.userId': { $in: scope.userIds } },
            { projection: { conversationId: 1 } },
          )
          .toArray(),
        complianceStore(this.db, tenantId)
          .archive.aggregate<{ _id: string }>([
            { $match: { senderId: { $in: scope.userIds } } },
            { $group: { _id: '$conversationId' } },
          ])
          .toArray(),
      ]);
      for (const m of [...members, ...deleted]) ids.add(m.conversationId);
      for (const s of sent) ids.add(s._id);
    }
    return ids;
  }

  async activeScopes(tenantId: string): Promise<HeldScope[]> {
    const hit = this.cache.get(tenantId);
    if (hit && Date.now() - hit.at < 30_000) return hit.scopes;
    const holds = await complianceStore(this.db, tenantId)
      .holds.find({ status: 'active' })
      .toArray();
    const scopes: HeldScope[] = [];
    for (const h of holds) {
      const c = await this.conversationsOf(tenantId, h.scope);
      scopes.push({
        holdId: h._id,
        all: c === 'all',
        conversationIds: c === 'all' ? new Set() : c,
        from: h.scope.from ? new Date(h.scope.from) : null,
        to: h.scope.to ? new Date(h.scope.to) : null,
      });
    }
    this.cache.set(tenantId, { at: Date.now(), scopes });
    return scopes;
  }

  static covers(
    scopes: HeldScope[],
    e: Pick<ArchiveEntryDoc, 'conversationId' | 'occurredAt' | 'kind'>,
  ) {
    return scopes.some(
      (s) =>
        (s.all || s.conversationIds.has(e.conversationId)) &&
        // Membership snapshots are kept for any held conversation: they say who could read it.
        (e.kind !== 'message' ||
          ((!s.from || e.occurredAt >= s.from) && (!s.to || e.occurredAt <= s.to))),
    );
  }

  async hasActiveHold(tenantId: string): Promise<boolean> {
    return (
      (await complianceStore(this.db, tenantId).holds.countDocuments(
        { status: 'active' },
        { limit: 1 },
      )) > 0
    );
  }

  /** Workspaces with any active hold (the activity-retention job and workspace purge skip them). */
  async tenantsOnHold(): Promise<string[]> {
    return complianceGlobal(this.db).holdsAll.distinct('tenantId', { status: 'active' });
  }

  /** Whether a conversation (optionally a moment in it) is under an active hold. */
  async isHeld(tenantId: string, conversationId: string, at: Date = new Date()): Promise<boolean> {
    const scopes = await this.activeScopes(tenantId);
    return LegalHoldsService.covers(scopes, { conversationId, occurredAt: at, kind: 'message' });
  }

  private async preservedCount(tenantId: string, h: LegalHoldDoc) {
    if (h.status !== 'active') return 0;
    const c = await this.conversationsOf(tenantId, h.scope);
    const f: Filter<ArchiveEntryDoc> = { kind: 'message' };
    if (c !== 'all') f.conversationId = { $in: [...c] };
    if (h.scope.from || h.scope.to)
      f.occurredAt = {
        ...(h.scope.from ? { $gte: new Date(h.scope.from) } : {}),
        ...(h.scope.to ? { $lte: new Date(h.scope.to) } : {}),
      };
    return complianceStore(this.db, tenantId).archive.countDocuments(f);
  }

  // ─── attachment preservation ──────────────────────────────────────────────

  /**
   * Copies the bytes of every attachment in held conversations into `compliance_blobs`,
   * encrypted with the workspace key, so deleting the file in the app can't destroy it.
   */
  async preserveAttachments(tenantId: string, onlyIds?: string[]): Promise<number> {
    const scopes = await this.activeScopes(tenantId);
    if (!scopes.length) return 0;
    const all = scopes.some((s) => s.all);
    const convs = new Set(scopes.flatMap((s) => [...s.conversationIds]));
    const f: Record<string, unknown> = { status: 'ready', storageKey: { $ne: null } };
    if (!all) f.conversationId = { $in: [...convs] };
    if (onlyIds) f._id = { $in: onlyIds };
    let n = 0;
    for await (const a of this.db.for(tenantId).attachments.find(f as never)) {
      if (
        !LegalHoldsService.covers(scopes, {
          conversationId: a.conversationId,
          occurredAt: a.createdAt,
          kind: 'message',
        })
      )
        continue;
      if (await this.hasBlob(tenantId, a._id)) continue;
      try {
        const { keyVersion, stream } = await this.vault.sealStream(tenantId, `blob:${a._id}`);
        const up = this.blobs.openUploadStream(`${tenantId}/${a._id}`, {
          metadata: {
            tenantId,
            attachmentId: a._id,
            keyVersion,
            sha256: a.sha256,
            fileName: a.fileName,
            mimeType: a.mimeType,
            preservedAt: new Date(),
          },
        });
        await pipeline(this.storage.get(a.storageKey!), stream, up);
        n++;
      } catch (e) {
        this.log.warn(`could not preserve attachment ${a._id}: ${(e as Error).message}`);
      }
    }
    return n;
  }

  async hasBlob(tenantId: string, attachmentId: string) {
    return !!(await this.blobs
      .find({ filename: `${tenantId}/${attachmentId}` }, { limit: 1 })
      .next());
  }

  /** Preserved bytes of an attachment (decrypted), or null. */
  async openBlob(tenantId: string, attachmentId: string) {
    const f = await this.blobs
      .find({ filename: `${tenantId}/${attachmentId}` }, { limit: 1 })
      .next();
    if (!f) return null;
    return this.blobs
      .openDownloadStream(f._id)
      .pipe(this.vault.openStream(tenantId, `blob:${attachmentId}`));
  }

  /** Drops preserved bytes no active hold needs any more. */
  async releaseUnneededBlobs(tenantId: string): Promise<number> {
    const scopes = await this.activeScopes(tenantId);
    let n = 0;
    const files = this.blobs.find({ 'metadata.tenantId': tenantId });
    for await (const f of files) {
      const id = (f.metadata as { attachmentId: string }).attachmentId;
      const a = await this.db
        .for(tenantId)
        .attachments.findOne({ _id: id }, { projection: { conversationId: 1, createdAt: 1 } });
      if (
        a &&
        LegalHoldsService.covers(scopes, {
          conversationId: a.conversationId,
          occurredAt: a.createdAt,
          kind: 'message',
        })
      )
        continue;
      if (!a && scopes.length) continue; // attachment record gone: keep while any hold is active
      await this.blobs.delete(f._id);
      n++;
    }
    return n;
  }
}
