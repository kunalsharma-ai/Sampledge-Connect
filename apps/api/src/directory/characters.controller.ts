import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import {
  CHARACTERS_MAX,
  CharacterSchema,
  DEFAULT_CHARACTER,
  SaveCharacterSchema,
  UpdateCharacterSchema,
  type SavedCharacters,
} from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { AppError, notFound, parse } from '../common/errors.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { UserCharacterDoc } from '../database/documents.js';

/** Your 2D full-body characters (docs/avatar-cover-studio.md → Characters). Yours only. */
@Controller('v1/me/characters')
@UseGuards(AuthGuard)
export class CharactersController {
  constructor(private readonly db: TenantDb) {}

  private mine(ctx: TenantContext) {
    return this.db.for(ctx.tenantId).user_characters;
  }

  @Get()
  async list(@Ctx() ctx: TenantContext): Promise<SavedCharacters> {
    const rows = await this.mine(ctx)
      .find({ userId: ctx.userId })
      .sort({ updatedAt: -1 })
      .limit(CHARACTERS_MAX)
      .toArray();
    return {
      items: rows.map((r) => ({
        id: r._id,
        name: r.name,
        // A part added later gets its default in characters saved before it.
        look: CharacterSchema.parse({ ...DEFAULT_CHARACTER, ...r.look }),
        updatedAt: r.updatedAt.toISOString(),
      })),
    };
  }

  /** Answers with the new one first in the list. */
  @Post()
  async create(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<SavedCharacters> {
    const { name, look } = parse(SaveCharacterSchema, body);
    if ((await this.mine(ctx).countDocuments({ userId: ctx.userId })) >= CHARACTERS_MAX)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can keep up to ${CHARACTERS_MAX} characters. Delete one first.`,
      );
    const now = new Date();
    await this.mine(ctx).insertOne({
      _id: newId(),
      userId: ctx.userId,
      name,
      look,
      createdAt: now,
      updatedAt: now,
    } as Omit<UserCharacterDoc, 'tenantId'> as never);
    return this.list(ctx);
  }

  @Patch(':id')
  async update(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<SavedCharacters> {
    const set = parse(UpdateCharacterSchema, body);
    const r = await this.mine(ctx).updateOne(
      { _id: id, userId: ctx.userId },
      { $set: { ...set, updatedAt: new Date() } },
    );
    if (!r.matchedCount) throw notFound('Character');
    return this.list(ctx);
  }

  @Delete(':id')
  async remove(@Ctx() ctx: TenantContext, @Param('id') id: string): Promise<SavedCharacters> {
    const r = await this.mine(ctx).deleteMany({ _id: id, userId: ctx.userId });
    if (!r.deletedCount) throw notFound('Character');
    return this.list(ctx);
  }
}
