import { randomBytes } from 'node:crypto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  PACK_GAME,
  PACK_MIN_ITEMS,
  SavePackRequestSchema,
  brainVariantOf,
  parsePackVariant,
  registerBrainPack,
  tenantCan,
  type BrainPackInfo,
  type PackDetail,
  type PackSummary,
  type PublishedPack,
  type SavePackRequest,
} from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import { TenantDb } from '../database/tenant-db.js';
import type { BrainPackDoc } from '../database/documents.js';

/** Older published versions kept so runs started on them can still be scored. */
const KEEP_VERSIONS = 20;
const ID_RE = /^[0-9a-f]{24}$/;
const isPackGame = (rulesId: string) =>
  rulesId.startsWith(`${PACK_GAME.quiz}/`) || rulesId.startsWith(`${PACK_GAME.typing}/`);

/**
 * Brain Arena content packs (docs/brain-arena.md → Content packs): owner-written quiz questions
 * and typing passages. Drafts are never playable; a person publishes a frozen version, and runs
 * are scored against exactly that version from this workspace's own database.
 */
@Injectable()
export class BrainPacksService {
  constructor(private readonly db: TenantDb) {}

  private assertOwner(ctx: TenantContext) {
    // Workspace content is the owner's, like the other game settings (docs/navigation.md).
    if (!tenantCan(ctx, 'tenant.manage'))
      throw forbidden('Only the workspace owner can manage Brain Arena content');
  }

  /**
   * Loads the pack version a rules id names, from this workspace, before a run starts, a battle
   * replays a log, or a run is scored. Refuses ids from elsewhere and (when starting) archived
   * or replaced versions.
   */
  async prepare(tenantId: string, rulesId: string, starting: boolean): Promise<void> {
    if (!isPackGame(rulesId)) return;
    const v = parsePackVariant(brainVariantOf(rulesId));
    if (!v) throw new AppError('VALIDATION_FAILED', 'Pick one of your workspace’s packs');
    const doc = await this.db.for(tenantId).brain_packs.findOne({ _id: v.id });
    const ver = doc?.versions.find((x) => x.version === v.version);
    if (!doc || !ver) throw new AppError('NOT_FOUND', 'This pack isn’t available here');
    if (starting && (doc.status !== 'published' || doc.version !== v.version))
      throw new AppError('VALIDATION_FAILED', 'This pack was changed or removed: pick it again');
    const kindGame = PACK_GAME[ver.kind];
    if (!rulesId.startsWith(`${kindGame}/`))
      throw new AppError('VALIDATION_FAILED', 'That pack is for another game');
    registerBrainPack(ver);
  }

  /** Published packs for players (overview). */
  async published(tenantId: string): Promise<BrainPackInfo[]> {
    const rows = await this.db
      .for(tenantId)
      .brain_packs.find({ status: 'published' }, { sort: { publishedAt: -1 }, limit: 100 })
      .toArray();
    return rows.flatMap((d) => {
      const p = d.versions.find((x) => x.version === d.version);
      return p
        ? [
            {
              id: d._id,
              version: p.version,
              kind: p.kind,
              title: p.title,
              description: p.description,
              items: p.items.length,
              secs: p.secs,
            },
          ]
        : [];
    });
  }

  /** The published version itself, for devices that play it. */
  async version(ctx: TenantContext, id: string, version: number): Promise<PublishedPack> {
    if (!ID_RE.test(id)) throw notFound('Pack');
    const d = await this.db.for(ctx.tenantId).brain_packs.findOne({ _id: id });
    const p = d?.versions.find((x) => x.version === version);
    if (!d || !p) throw notFound('Pack');
    return p;
  }

  private async summary(ctx: TenantContext, d: BrainPackDoc): Promise<PackSummary> {
    const plays = await this.db.for(ctx.tenantId).game_scores.countDocuments({
      game: PACK_GAME[d.kind],
      variant: { $regex: `^${d._id}-v` },
    });
    const pub = d.versions.find((x) => x.version === d.version) ?? null;
    return {
      id: d._id,
      kind: d.kind,
      title: d.draft.title,
      description: d.draft.description,
      source: d.draft.source,
      status: d.status,
      changed:
        !pub ||
        JSON.stringify({
          title: pub.title,
          description: pub.description,
          items: pub.items,
          secs: pub.secs,
        }) !==
          JSON.stringify({
            title: d.draft.title,
            description: d.draft.description,
            items: d.draft.items,
            secs: d.draft.kind === 'typing' ? d.draft.secs : 60,
          }),
      items: d.draft.items.length,
      version: pub ? d.version : null,
      publishedAt: d.publishedAt?.toISOString() ?? null,
      publishedBy: d.publishedBy,
      updatedAt: d.updatedAt.toISOString(),
      plays,
    };
  }

  async list(ctx: TenantContext): Promise<PackSummary[]> {
    this.assertOwner(ctx);
    const rows = await this.db
      .for(ctx.tenantId)
      .brain_packs.find({}, { sort: { updatedAt: -1 }, limit: 200 })
      .toArray();
    return Promise.all(rows.map((d) => this.summary(ctx, d)));
  }

  private async mine(ctx: TenantContext, id: string): Promise<BrainPackDoc> {
    this.assertOwner(ctx);
    if (!ID_RE.test(id)) throw notFound('Pack');
    const d = await this.db.for(ctx.tenantId).brain_packs.findOne({ _id: id });
    if (!d) throw notFound('Pack');
    return d;
  }

  async get(ctx: TenantContext, id: string): Promise<PackDetail> {
    const d = await this.mine(ctx, id);
    return { ...(await this.summary(ctx, d)), draft: d.draft };
  }

  async create(ctx: TenantContext, body: unknown): Promise<PackDetail> {
    this.assertOwner(ctx);
    const draft = parse(SavePackRequestSchema, body);
    const now = new Date();
    const d = await this.db.for(ctx.tenantId).brain_packs.insertOne({
      _id: randomBytes(12).toString('hex'),
      kind: draft.kind,
      draft,
      status: 'draft',
      version: 0,
      versions: [],
      publishedAt: null,
      publishedBy: null,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
      updatedBy: ctx.userId,
    });
    return { ...(await this.summary(ctx, d)), draft };
  }

  /** Saves the draft; the published version (if any) stays as it is until published again. */
  async save(ctx: TenantContext, id: string, body: unknown): Promise<PackDetail> {
    const d = await this.mine(ctx, id);
    const draft = parse(SavePackRequestSchema, body) as SavePackRequest;
    if (draft.kind !== d.kind) throw new AppError('VALIDATION_FAILED', 'A pack keeps its kind');
    await this.db
      .for(ctx.tenantId)
      .brain_packs.updateOne(
        { _id: id },
        { $set: { draft, updatedAt: new Date(), updatedBy: ctx.userId } },
      );
    return this.get(ctx, id);
  }

  /** A person publishes: the draft becomes a new frozen version players get. */
  async publish(ctx: TenantContext, id: string): Promise<PackDetail> {
    const d = await this.mine(ctx, id);
    const min = PACK_MIN_ITEMS[d.kind];
    if (d.draft.items.length < min)
      throw new AppError(
        'VALIDATION_FAILED',
        d.kind === 'quiz'
          ? `Add at least ${min} questions before publishing`
          : 'Add a passage before publishing',
      );
    const version = d.version + 1;
    const p: PublishedPack = {
      id,
      version,
      kind: d.kind,
      title: d.draft.title,
      description: d.draft.description,
      secs: d.draft.kind === 'typing' ? d.draft.secs : 60,
      items: d.draft.items,
    };
    const now = new Date();
    const res = await this.db.for(ctx.tenantId).brain_packs.updateOne(
      { _id: id, version: d.version },
      {
        $set: {
          status: 'published',
          version,
          versions: [...d.versions, p].slice(-KEEP_VERSIONS),
          publishedAt: now,
          publishedBy: ctx.userId,
          updatedAt: now,
          updatedBy: ctx.userId,
        },
      },
    );
    if (!res.matchedCount)
      throw new AppError('CONFLICT', 'Someone else published this pack just now');
    return this.get(ctx, id);
  }

  /** Takes a pack off the arena (results already played are kept). */
  async unpublish(ctx: TenantContext, id: string): Promise<PackDetail> {
    const d = await this.mine(ctx, id);
    await this.db.for(ctx.tenantId).brain_packs.updateOne(
      { _id: id },
      {
        $set: {
          status: d.version ? 'archived' : 'draft',
          updatedAt: new Date(),
          updatedBy: ctx.userId,
        },
      },
    );
    return this.get(ctx, id);
  }

  /** Deletes a pack that was never published (published ones are archived instead). */
  async remove(ctx: TenantContext, id: string): Promise<{ ok: true }> {
    const d = await this.mine(ctx, id);
    if (d.version)
      throw new AppError(
        'VALIDATION_FAILED',
        'Published packs keep their results: take it off the arena instead',
      );
    await this.db.for(ctx.tenantId).brain_packs.deleteMany({ _id: id, version: 0 });
    return { ok: true };
  }
}

@Controller('v1/brain/packs')
@UseGuards(AuthGuard)
export class BrainPacksController {
  constructor(private readonly packs: BrainPacksService) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.packs.list(ctx);
  }
  @HttpCode(200)
  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.packs.create(ctx, body);
  }
  /** One published version, for playing (any member). */
  @Get(':id/v/:version')
  version(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('version') v: string) {
    return this.packs.version(ctx, id, Number(v) || 0);
  }
  @Get(':id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.packs.get(ctx, id);
  }
  @Put(':id')
  save(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.packs.save(ctx, id, body);
  }
  @HttpCode(200)
  @Post(':id/publish')
  publish(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.packs.publish(ctx, id);
  }
  @HttpCode(200)
  @Post(':id/unpublish')
  unpublish(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.packs.unpublish(ctx, id);
  }
  @Delete(':id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.packs.remove(ctx, id);
  }
}
