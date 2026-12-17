import { Injectable } from '@nestjs/common';
import {
  STUDIO_DESIGN_KINDS,
  SaveStudioDesignSchema,
  StudioDesignSchema,
  StudioPrefsSchema,
  type SavedStudioDesign,
  type StudioDesignKind,
  type StudioPrefs,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { StudioDesignDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

/** Drafts plus own templates a person may keep. */
export const MAX_STUDIO_DESIGNS = 200;

const UpdateSchema = z
  .object({
    kind: z.enum(STUDIO_DESIGN_KINDS),
    name: z.string().trim().min(1).max(80),
    design: StudioDesignSchema,
  })
  .partial()
  .refine((r) => Object.keys(r).length > 0, 'nothing to update');

/**
 * Text & Status Studio storage (docs/text-studio.md): drafts and your own templates, plus
 * favourite fonts and saved colours. Small JSON per person; every change reaches the person's
 * other devices through `studio:changed`. Works in work and personal accounts alike.
 */
@Injectable()
export class TextStudioService {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly entitlements: EntitlementsService,
  ) {}

  private designs(ctx: TenantContext) {
    return this.db.for(ctx.tenantId).studio_designs;
  }
  private changed(ctx: TenantContext, scope: 'designs' | 'prefs') {
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'studio:changed', { scope });
  }
  private view(d: StudioDesignDoc): SavedStudioDesign {
    return {
      designId: d._id,
      kind: d.kind,
      name: d.name,
      // Re-read through the schema so older drafts gain new defaults.
      design: StudioDesignSchema.parse(d.design),
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  }

  async list(ctx: TenantContext, kind?: StudioDesignKind): Promise<SavedStudioDesign[]> {
    const rows = await this.designs(ctx)
      .find({ userId: ctx.userId, ...(kind ? { kind } : {}) })
      .sort({ updatedAt: -1 })
      .limit(MAX_STUDIO_DESIGNS)
      .toArray();
    return rows.map((r) => this.view(r));
  }

  async create(ctx: TenantContext, body: unknown): Promise<SavedStudioDesign> {
    await this.entitlements.check(ctx, 'creative.studio');
    const req = parse(SaveStudioDesignSchema, body);
    const count = await this.designs(ctx).countDocuments({ userId: ctx.userId });
    if (count >= MAX_STUDIO_DESIGNS)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can keep up to ${MAX_STUDIO_DESIGNS} drafts and templates. Delete some first.`,
      );
    const now = new Date();
    const doc = await this.designs(ctx).insertOne({
      _id: newId(),
      userId: ctx.userId,
      kind: req.kind,
      name: req.name,
      design: req.design,
      createdAt: now,
      updatedAt: now,
    } as never);
    this.changed(ctx, 'designs');
    return this.view(doc as unknown as StudioDesignDoc);
  }

  private async own(ctx: TenantContext, id: string): Promise<StudioDesignDoc> {
    const d = await this.designs(ctx).findOne({ _id: id, userId: ctx.userId });
    if (!d) throw notFound('Design');
    return d;
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<SavedStudioDesign> {
    const req = parse(UpdateSchema, body);
    await this.own(ctx, id);
    const updated = await this.designs(ctx).findOneAndUpdate(
      { _id: id, userId: ctx.userId },
      { $set: { ...req, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!updated) throw notFound('Design');
    this.changed(ctx, 'designs');
    return this.view(updated);
  }

  /** A copy (of a draft or template), always as a draft. */
  async duplicate(ctx: TenantContext, id: string): Promise<SavedStudioDesign> {
    const d = await this.own(ctx, id);
    return this.create(ctx, {
      kind: 'draft',
      name: `${d.name} (copy)`.slice(0, 80),
      design: d.design,
    });
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const r = await this.designs(ctx).deleteMany({ _id: id, userId: ctx.userId });
    if (!r.deletedCount) throw notFound('Design');
    this.changed(ctx, 'designs');
  }

  async prefs(ctx: TenantContext): Promise<StudioPrefs> {
    const d = await this.db.for(ctx.tenantId).studio_prefs.findOne({ userId: ctx.userId });
    return StudioPrefsSchema.parse(d?.prefs ?? {});
  }

  async savePrefs(ctx: TenantContext, body: unknown): Promise<StudioPrefs> {
    const prefs = parse(StudioPrefsSchema, body);
    await this.db
      .for(ctx.tenantId)
      .studio_prefs.updateOne(
        { userId: ctx.userId },
        {
          $set: { prefs, updatedAt: new Date() },
          $setOnInsert: { _id: newId(), userId: ctx.userId },
        },
        { upsert: true },
      );
    this.changed(ctx, 'prefs');
    return prefs;
  }
}
