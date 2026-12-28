import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { CreativeService } from './creative.service.js';

/** Creative Studio (docs/creative-studio.md). */
@Controller('v1/creative')
export class CreativeController {
  constructor(private readonly creative: CreativeService) {}

  @Get('items')
  @UseGuards(AuthGuard)
  list(@Ctx() ctx: TenantContext) {
    return this.creative.list(ctx);
  }

  @Post('items')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.creative.create(ctx, body);
  }

  @Put('items/:id')
  @UseGuards(AuthGuard)
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.creative.update(ctx, id, body);
  }

  @Delete('items/:id')
  @UseGuards(AuthGuard)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.creative.remove(ctx, id);
  }

  @Post('uploads')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  upload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.creative.upload(ctx, body);
  }

  @Post('uploads/:id/done')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  uploaded(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.creative.uploaded(ctx, id);
  }

  /** A picture from the studio; pictures only, never run as a page. */
  @Get('media/:sig/:target')
  async media(@Param('sig') sig: string, @Param('target') target: string, @Res() res: Response) {
    const file = await this.creative.media(sig, target);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.size));
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    const body = file.open();
    body.on('error', () => res.destroy());
    res.on('close', () => body.destroy());
    body.pipe(res);
  }
}
