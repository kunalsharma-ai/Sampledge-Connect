import { Injectable } from '@nestjs/common';
import { BusinessProfileSchema, tenantCan, type BusinessProfile } from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { BusinessAccessService } from './business-access.service.js';

/**
 * The business profile (docs/business.md): one per workspace, what customers see about the
 * business. Phase 2 sends it to connected channels (WhatsApp business profile).
 */
@Injectable()
export class BusinessProfileService {
  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
  ) {}

  async get(ctx: TenantContext): Promise<BusinessProfile & { canEdit: boolean }> {
    const t = this.db.for(ctx.tenantId);
    const [doc, tenant] = await Promise.all([
      t.business_profiles.findOne({}),
      this.db.tenants.findOne({ _id: ctx.tenantId }, { projection: { name: 1 } }),
    ]);
    const canEdit = ctx.role === 'owner' || tenantCan(ctx, 'business.manage');
    if (!doc)
      return {
        name: tenant?.name ?? '',
        category: null,
        description: null,
        email: null,
        phone: null,
        website: null,
        address: null,
        timezone: null,
        hours: [],
        updatedAt: null,
        updatedByName: null,
        canEdit,
      };
    const by = await t.users.findOne({ _id: doc.updatedBy }, { projection: { displayName: 1 } });
    return {
      name: doc.name,
      category: doc.category,
      description: doc.description,
      email: doc.email,
      phone: doc.phone,
      website: doc.website,
      address: doc.address,
      timezone: doc.timezone,
      hours: doc.hours,
      updatedAt: doc.updatedAt.toISOString(),
      updatedByName: by?.displayName ?? null,
      canEdit,
    };
  }

  async set(ctx: TenantContext, body: unknown) {
    if (!(ctx.role === 'owner' || tenantCan(ctx, 'business.manage')))
      throw new AppError('FORBIDDEN', 'Only the workspace owner can change the business profile.');
    const p = parse(BusinessProfileSchema, body);
    const days = new Set(p.hours.map((h) => h.day));
    if (days.size !== p.hours.length)
      throw new AppError('VALIDATION_FAILED', 'Each day can appear once in opening hours.');
    for (const h of p.hours)
      if (!h.closed && h.open >= h.close)
        throw new AppError('VALIDATION_FAILED', 'Closing time must be after opening time.');
    await this.db
      .for(ctx.tenantId)
      .business_profiles.updateOne(
        {},
        {
          $set: {
            ...p,
            hours: [...p.hours].sort((a, b) => a.day - b.day),
            updatedAt: new Date(),
            updatedBy: ctx.userId,
          },
        },
        { upsert: true },
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'business.profile_changed',
      target: { type: 'business_profile', id: ctx.tenantId },
    });
    const people = await this.access.holders(ctx.tenantId, 'profile');
    this.realtime.toUsers(ctx.tenantId, people, 'business:changed', { area: 'profile' });
    return this.get(ctx);
  }
}
