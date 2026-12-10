import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  CreateLegalRequestSchema,
  DecideSchema,
  PLATFORM_LEGAL_ROLES,
  ValidateLegalRequestSchema,
  type LegalRequest,
  type PlatformLegalRole,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { newId, TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { ComplianceAccess } from './access.service.js';
import { EvidenceService } from './evidence.service.js';
import { LegalHoldsService } from './holds.service.js';
import { complianceGlobal, complianceStore, type LegalRequestDoc } from './store.js';

const SetLegalGrantSchema = z.object({
  roles: z.array(z.enum(PLATFORM_LEGAL_ROLES)).max(PLATFORM_LEGAL_ROLES.length),
});

/**
 * Legal requests from authorities, handled in the SampConnect console (docs/compliance.md →
 * Requests from authorities). Being a platform admin is not enough: the Super admin must also
 * grant "Legal intake" or "Legal approver". A request is recorded with its legal basis, checked
 * (authority verified through official channels, scope proportionate), and approved by a
 * different person before any customer data is produced. Every step lands in the platform
 * audit log, and in the workspace's own audit log unless an order forbids telling the customer.
 */
@Injectable()
export class LegalRequestsService {
  constructor(
    private readonly db: TenantDb,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly audit: AuditService,
    private readonly holds: LegalHoldsService,
    private readonly evidence: EvidenceService,
    private readonly access: ComplianceAccess,
  ) {}

  private get g() {
    return complianceGlobal(this.db);
  }

  private async name(ctx: TenantContext) {
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    return u?.displayName ?? 'Platform admin';
  }

  async legalRoles(ctx: TenantContext): Promise<PlatformLegalRole[]> {
    await this.operators.assert(ctx, 'overview.view');
    const g = await this.g.legalGrants.findOne({ tenantId: ctx.tenantId, userId: ctx.userId });
    return g?.roles ?? [];
  }

  private async need(ctx: TenantContext, role: PlatformLegalRole | 'any') {
    const roles = await this.legalRoles(ctx);
    if (role === 'any' ? !roles.length : !roles.includes(role))
      throw forbidden(
        'You need a legal role in the console for this (Super admin → Legal requests → People)',
      );
    return roles;
  }

  // ─── who may handle legal requests ────────────────────────────────────────

  async listGrants(ctx: TenantContext) {
    await this.operators.assert(ctx, 'admins.manage');
    const grants = await this.g.legalGrants.find({}).toArray();
    const admins = await this.db.platformAdmins.find({}).toArray();
    return Promise.all(
      admins.map(async (a) => {
        const u = await this.db
          .for(a.tenantId)
          .users.findOne({ _id: a.userId }, { projection: { displayName: 1, email: 1 } });
        const g = grants.find((x) => x.tenantId === a.tenantId && x.userId === a.userId);
        return {
          tenantId: a.tenantId,
          userId: a.userId,
          name: u?.displayName ?? '',
          email: u?.email ?? '',
          platformRole: a.role,
          legalRoles: g?.roles ?? [],
        };
      }),
    );
  }

  async setGrant(
    ctx: TenantContext,
    tenantId: string,
    userId: string,
    input: unknown,
    ip: string | null,
  ) {
    const role = await this.operators.assert(ctx, 'admins.manage');
    if (role !== 'owner') throw forbidden('Only the Super admin can give legal roles');
    const body = parse(SetLegalGrantSchema, input);
    const admin = await this.db.platformAdmins.findOne({ tenantId, userId });
    if (!admin) throw notFound('Platform admin');
    if (!body.roles.length) await this.g.legalGrants.deleteOne({ tenantId, userId });
    else
      await this.g.legalGrants.updateOne(
        { tenantId, userId },
        {
          $set: { roles: body.roles, grantedBy: ctx.userId, grantedAt: new Date() },
          $setOnInsert: { _id: newId() },
        },
        { upsert: true },
      );
    await this.platformAudit.record({
      ctx,
      action: 'platform.legal_role_changed',
      target: { type: 'platform_admin', id: userId, label: userId },
      metadata: { roles: body.roles },
      ip,
    });
    return this.listGrants(ctx);
  }

  // ─── requests ─────────────────────────────────────────────────────────────

  private async toApi(r: LegalRequestDoc): Promise<LegalRequest> {
    const t = await this.db.tenants.findOne({ _id: r.tenantId }, { projection: { name: 1 } });
    return {
      id: r._id,
      tenantId: r.tenantId,
      orgName: t?.name ?? '(deleted organization)',
      legalBasis: r.legalBasis,
      requesterName: r.requesterName,
      requesterDesignation: r.requesterDesignation,
      requesterContact: r.requesterContact,
      receivedVia: r.receivedVia,
      receivedAt: r.receivedAt.toISOString(),
      scope: r.scope,
      formats: r.formats,
      includeAttachments: r.includeAttachments,
      notifyOwner: r.notifyOwner,
      nonDisclosureNote: r.nonDisclosureNote,
      status: r.status,
      createdBy: { userId: r.createdBy.userId, name: r.createdBy.name },
      createdAt: r.createdAt.toISOString(),
      validation: r.validation ? { ...r.validation, at: r.validation.at.toISOString() } : null,
      decision: r.decision ? { ...r.decision, at: r.decision.at.toISOString() } : null,
      holdId: r.holdId,
      exportId: r.exportId,
      history: r.history.map((h) => ({ ...h, at: h.at.toISOString() })),
    };
  }

  async list(ctx: TenantContext) {
    await this.need(ctx, 'any');
    const rows = await this.g.legalRequests
      .find({}, { sort: { createdAt: -1 }, limit: 300 })
      .toArray();
    return Promise.all(rows.map((r) => this.withExport(r)));
  }

  private async withExport(r: LegalRequestDoc) {
    const api = await this.toApi(r);
    const e = r.exportId
      ? await complianceStore(this.db, r.tenantId).exports.findOne({ _id: r.exportId })
      : null;
    // A finished pack moves the request to "exported".
    if (e?.status === 'ready' && r.status === 'approved') {
      await this.g.legalRequests.updateOne(
        { _id: r._id, status: 'approved' },
        { $set: { status: 'exported' } },
      );
      api.status = 'exported';
    }
    return { ...api, export: e ? this.evidence.toApi(e) : null };
  }

  async get(ctx: TenantContext, id: string) {
    await this.need(ctx, 'any');
    const r = await this.g.legalRequests.findOne({ _id: id });
    if (!r) throw notFound('Legal request');
    return this.withExport(r);
  }

  async create(ctx: TenantContext, input: unknown, ip: string | null) {
    await this.need(ctx, 'legal_intake');
    const body = parse(CreateLegalRequestSchema, input);
    const tenant = await this.db.tenants.findOne(
      { _id: body.tenantId },
      { projection: { name: 1 } },
    );
    if (!tenant) throw notFound('Organization');
    const name = await this.name(ctx);
    const now = new Date();
    const id = newId();
    let holdId: string | null = null;
    if (body.preserve) {
      const h = await this.holds.insert(
        body.tenantId,
        {
          name: `Legal request ${body.legalBasis.referenceNumber}`,
          reason: `Preserved while SampConnect reviews a request from ${body.legalBasis.authority}.`,
          authorityReference: body.legalBasis.referenceNumber,
          scope: body.scope,
          reviewOn: null,
        },
        {
          origin: 'platform',
          by: 'sampconnect',
          byName: `SampConnect (${name})`,
          legalRequestId: id,
        },
      );
      holdId = h._id;
    }
    const doc: LegalRequestDoc = {
      _id: id,
      tenantId: body.tenantId,
      legalBasis: body.legalBasis,
      requesterName: body.requesterName,
      requesterDesignation: body.requesterDesignation,
      requesterContact: body.requesterContact,
      receivedVia: body.receivedVia,
      receivedAt: new Date(body.receivedAt),
      scope: body.scope,
      formats: body.formats,
      includeAttachments: body.includeAttachments,
      notifyOwner: body.notifyOwner,
      nonDisclosureNote: body.nonDisclosureNote,
      status: 'received',
      createdBy: { tenantId: ctx.tenantId, userId: ctx.userId, name },
      createdAt: now,
      validation: null,
      decision: null,
      holdId,
      exportId: null,
      history: [
        {
          at: now,
          action: 'received',
          by: name,
          note: `${body.legalBasis.authority} · ${body.legalBasis.referenceNumber}`,
        },
      ],
    };
    await this.g.legalRequests.insertOne(doc);
    await this.log(
      ctx,
      doc,
      'platform.legal_request_received',
      'compliance.legal_request_received',
      ip,
      {
        authority: body.legalBasis.authority,
        reference: body.legalBasis.referenceNumber,
        preserved: !!holdId,
      },
    );
    return this.get(ctx, id);
  }

  async validate(ctx: TenantContext, id: string, input: unknown, ip: string | null) {
    await this.need(ctx, 'any');
    const body = parse(ValidateLegalRequestSchema, input);
    const r = await this.g.legalRequests.findOne({ _id: id });
    if (!r) throw notFound('Legal request');
    if (r.status !== 'received') throw new AppError('CONFLICT', 'This request was already checked');
    const name = await this.name(ctx);
    const now = new Date();
    await this.g.legalRequests.updateOne(
      { _id: id, status: 'received' },
      {
        $set: {
          status: body.valid ? 'validated' : 'rejected',
          validation: {
            by: ctx.userId,
            name,
            valid: body.valid,
            checks: body.checks,
            note: body.note,
            at: now,
          },
        },
        $push: {
          history: {
            at: now,
            action: body.valid ? 'validated' : 'rejected as invalid',
            by: name,
            note: body.note,
          },
        },
      },
    );
    await this.log(
      ctx,
      r,
      body.valid ? 'platform.legal_request_validated' : 'platform.legal_request_rejected',
      null,
      ip,
      {
        checks: body.checks,
        note: body.note,
      },
    );
    if (!body.valid && r.holdId)
      await this.holds.releaseFromPlatform(
        r.tenantId,
        r.holdId,
        `SampConnect (${name})`,
        'Legal request found invalid',
      );
    return this.get(ctx, id);
  }

  /** Two-person rule: the approver can't be the person who recorded the request. */
  async decide(ctx: TenantContext, id: string, input: unknown, ip: string | null) {
    await this.need(ctx, 'legal_approver');
    const body = parse(DecideSchema, input);
    const r = await this.g.legalRequests.findOne({ _id: id });
    if (!r) throw notFound('Legal request');
    if (r.status !== 'validated')
      throw new AppError('CONFLICT', 'Only a checked (validated) request can be approved');
    if (r.createdBy.userId === ctx.userId && r.createdBy.tenantId === ctx.tenantId)
      throw new AppError(
        'FORBIDDEN',
        'Someone other than the person who recorded the request has to approve it',
        { reason: 'two_person_rule' },
      );
    const name = await this.name(ctx);
    const now = new Date();
    let exportId: string | null = null;
    if (body.approve) {
      const e = await this.evidence.insert(
        r.tenantId,
        {
          scope: r.scope,
          formats: r.formats,
          includeAttachments: r.includeAttachments,
          includeHistory: true,
          legalBasis: r.legalBasis,
          reason: `Legal request from ${r.legalBasis.authority} (${r.legalBasis.referenceNumber})`,
        },
        {
          origin: 'platform',
          legalRequestId: r._id,
          by: { userId: r.createdBy.userId, name: `SampConnect (${r.createdBy.name})` },
          hidden: !r.notifyOwner,
          ip,
        },
      );
      exportId = e._id;
      await this.evidence.applyDecision(
        r.tenantId,
        e,
        { userId: ctx.userId, name: `SampConnect (${name})` },
        true,
        body.note,
        ip,
      );
    }
    await this.g.legalRequests.updateOne(
      { _id: id, status: 'validated' },
      {
        $set: {
          status: body.approve ? 'approved' : 'rejected',
          decision: { by: ctx.userId, name, approve: body.approve, note: body.note, at: now },
          exportId,
        },
        $push: {
          history: {
            at: now,
            action: body.approve ? 'approved' : 'rejected',
            by: name,
            note: body.note,
          },
        },
      },
    );
    await this.log(
      ctx,
      r,
      body.approve ? 'platform.legal_request_approved' : 'platform.legal_request_declined',
      body.approve ? 'compliance.legal_request_approved' : 'compliance.legal_request_declined',
      ip,
      { note: body.note, exportId },
    );
    return this.get(ctx, id);
  }

  async download(ctx: TenantContext, id: string, ip: string | null) {
    await this.need(ctx, 'any');
    const r = await this.g.legalRequests.findOne({ _id: id });
    if (!r?.exportId) throw notFound('Evidence pack');
    const e = await complianceStore(this.db, r.tenantId).exports.findOne({ _id: r.exportId });
    if (!e) throw notFound('Evidence pack');
    const name = await this.name(ctx);
    const out = await this.evidence.openPackage(
      r.tenantId,
      e,
      { name: `SampConnect (${name})`, userId: null },
      ip,
    );
    await this.platformAudit.record({
      ctx,
      action: 'platform.legal_export_downloaded',
      tenantId: r.tenantId,
      target: { type: 'legal_request', id, label: r.legalBasis.referenceNumber },
      metadata: { exportId: e._id, packageSha256: e.packageSha256 },
      ip,
    });
    await this.g.legalRequests.updateOne(
      { _id: id },
      {
        $push: {
          history: {
            at: new Date(),
            action: 'pack downloaded',
            by: name,
            note: e.packageSha256 ?? '',
          },
        },
      },
    );
    return out;
  }

  async close(ctx: TenantContext, id: string, input: unknown, ip: string | null) {
    await this.need(ctx, 'any');
    const note = parse(z.object({ note: z.string().trim().max(2000).default('') }), input).note;
    const r = await this.g.legalRequests.findOne({ _id: id });
    if (!r) throw notFound('Legal request');
    if (r.status === 'closed') return this.get(ctx, id);
    const name = await this.name(ctx);
    if (r.holdId)
      await this.holds.releaseFromPlatform(
        r.tenantId,
        r.holdId,
        `SampConnect (${name})`,
        note || 'Legal request closed',
      );
    await this.g.legalRequests.updateOne(
      { _id: id },
      {
        $set: { status: 'closed' },
        $push: { history: { at: new Date(), action: 'closed', by: name, note } },
      },
    );
    await this.log(ctx, r, 'platform.legal_request_closed', 'compliance.legal_request_closed', ip, {
      note,
    });
    return this.get(ctx, id);
  }

  private async log(
    ctx: TenantContext,
    r: LegalRequestDoc,
    action: string,
    orgAction: string | null,
    ip: string | null,
    metadata: Record<string, unknown>,
  ) {
    await this.platformAudit.record({
      ctx,
      action,
      tenantId: r.tenantId,
      target: { type: 'legal_request', id: r._id, label: r.legalBasis.referenceNumber },
      metadata,
      ip,
    });
    // The customer's own audit log shows it too, unless an order says they must not be told.
    if (orgAction && r.notifyOwner)
      await this.audit.record({
        tenantId: r.tenantId,
        actorId: null,
        action: orgAction,
        target: { type: 'legal_request', id: r._id },
        ip: null,
        metadata: {
          authority: r.legalBasis.authority,
          reference: r.legalBasis.referenceNumber,
          ...metadata,
        },
      });
    await this.access.changed(r.tenantId, 'exports');
  }
}
