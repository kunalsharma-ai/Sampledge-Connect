import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { BOOKING_FILE_MAX_BYTES } from '@sampledge/contracts';
import { readRawBody } from '../common/raw-body.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { BookingService } from './booking.service.js';

/** Hosts manage their booking pages. */
@Controller('v1/booking-pages')
@UseGuards(AuthGuard)
export class BookingPagesController {
  constructor(private readonly booking: BookingService) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.booking.list(ctx);
  }

  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.booking.create(ctx, body);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.booking.update(ctx, id, body);
  }

  @Post(':id/regenerate')
  regenerate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.booking.regenerate(ctx, id, body);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.booking.remove(ctx, id);
  }
}

/** My personal booking link (`/book/<handle>`) for an email signature. */
@Controller('v1/booking-profile')
@UseGuards(AuthGuard)
export class BookingProfileController {
  constructor(private readonly booking: BookingService) {}

  @Get()
  get(@Ctx() ctx: TenantContext) {
    return this.booking.profile(ctx);
  }

  @Put()
  update(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.booking.updateProfile(ctx, body);
  }
}

/** Documents clients attached when booking (meeting attendees only). */
@Controller('v1/schedule')
@UseGuards(AuthGuard)
export class BookingFilesController {
  constructor(private readonly booking: BookingService) {}

  @Get('events/:meetingId/files')
  list(@Ctx() ctx: TenantContext, @Param('meetingId') meetingId: string) {
    return this.booking.meetingFiles(ctx, meetingId);
  }

  @Get('files/:fileId')
  async download(@Ctx() ctx: TenantContext, @Param('fileId') fileId: string, @Res() res: Response) {
    const { file, stream } = await this.booking.download(ctx, fileId);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }
}

/** The public booking page (no account). Rate-limited per IP. */
@Controller('v1/book')
export class PublicBookingController {
  constructor(
    private readonly booking: BookingService,
    private readonly rateLimit: RateLimitService,
  ) {}

  private limit(req: Request) {
    return this.rateLimit.consume('guest_link', req.ip ?? 'unknown');
  }

  // The client's own booking (link in their confirmation): see, move or cancel it.
  @Get('manage/:token')
  async manage(@Param('token') token: string, @Req() req: Request) {
    await this.limit(req);
    return this.booking.manage(token);
  }

  @Post('manage/:token/cancel')
  async cancel(@Param('token') token: string, @Body() body: unknown, @Req() req: Request) {
    await this.limit(req);
    return this.booking.cancelByClient(token, body);
  }

  @Post('manage/:token/reschedule')
  async reschedule(@Param('token') token: string, @Body() body: unknown, @Req() req: Request) {
    await this.limit(req);
    await this.rateLimit.consume('booking_create', req.ip ?? 'unknown');
    return this.booking.rescheduleByClient(token, body);
  }

  @Get(':slug')
  async view(@Param('slug') slug: string, @Req() req: Request) {
    await this.limit(req);
    return this.booking.view(slug);
  }

  @Get(':slug/slots')
  async slots(
    @Param('slug') slug: string,
    @Query() query: Record<string, string>,
    @Req() req: Request,
  ) {
    await this.limit(req);
    return this.booking.slots(slug, query);
  }

  /** A document for the booking form: raw body, file name in X-File-Name (URL-encoded). */
  @Post(':slug/files')
  async file(@Param('slug') slug: string, @Req() req: Request) {
    await this.limit(req);
    await this.rateLimit.consume('booking_file', req.ip ?? 'unknown');
    const body = await readRawBody(req, BOOKING_FILE_MAX_BYTES);
    let name = String(req.headers['x-file-name'] ?? '');
    try {
      name = decodeURIComponent(name);
    } catch {
      /* keep as sent */
    }
    return this.booking.uploadFile(
      slug,
      body,
      name,
      String(req.headers['content-type'] ?? 'application/octet-stream'),
    );
  }

  @Post(':slug')
  async book(@Param('slug') slug: string, @Body() body: unknown, @Req() req: Request) {
    await this.limit(req);
    await this.rateLimit.consume('booking_create', req.ip ?? 'unknown');
    return this.booking.book(slug, body);
  }
}
