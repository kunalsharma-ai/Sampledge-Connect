import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  SetLookFavouriteSchema,
  UpdateWardrobeItemSchema,
  type LookState,
} from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { LookService, pictureBytes } from './look.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NetworkService } from '../network/network.service.js';
import { ProfileIdentityService } from './profile-identity.service.js';

/** Your Avatar & Cover Studio: wardrobe, favourites and recent designs. Yours only. */
@Controller('v1/me/look')
@UseGuards(AuthGuard)
export class LookController {
  constructor(
    private readonly look: LookService,
    private readonly identity: ProfileIdentityService,
    private readonly tenant: NetworkTenant,
    private readonly network: NetworkService,
  ) {}

  @Get()
  state(@Ctx() ctx: TenantContext): Promise<LookState> {
    return this.look.state(ctx);
  }

  @Put('favourites')
  async favourite(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<LookState> {
    const { design, on } = parse(SetLookFavouriteSchema, body);
    await this.look.favourite(ctx, design, on);
    return this.look.state(ctx);
  }

  @Get('items/:id/image')
  async image(@Ctx() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    const row = await this.look.item(ctx, id);
    const data = pictureBytes(row);
    res.setHeader('Content-Type', row.mimeType);
    res.setHeader('Content-Length', String(data.length));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(data);
  }

  @Post('items/:id/wear')
  async wear(@Ctx() ctx: TenantContext, @Param('id') id: string): Promise<LookState> {
    const kind = await this.look.wear(ctx, id);
    if (kind === 'photo')
      void this.network.syncAvatar(ctx.tenantId, ctx.userId).catch(() => undefined);
    await this.identity.changed(ctx, await this.tenant.isNetwork(ctx.tenantId), [
      kind === 'photo' ? 'avatar' : 'banner',
    ]);
    return this.look.state(ctx);
  }

  @Patch('items/:id')
  async update(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<LookState> {
    await this.look.update(ctx, id, parse(UpdateWardrobeItemSchema, body));
    return this.look.state(ctx);
  }

  @Delete('items/:id')
  async remove(@Ctx() ctx: TenantContext, @Param('id') id: string): Promise<LookState> {
    await this.look.remove(ctx, id);
    return this.look.state(ctx);
  }
}
