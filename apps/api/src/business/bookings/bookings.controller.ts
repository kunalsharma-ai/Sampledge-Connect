import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessGuard, BusinessModule } from '../business.guard.js';
import { BookingDeskService } from './booking-desk.service.js';
import { ServiceBookingsService } from './service-bookings.service.js';

const ipOf = (req: Request) => req.ip ?? 'unknown';

/** Business → Bookings (docs/bookings.md). */
@Controller('v1/business/bookings')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('bookings')
export class BookingsController {
  constructor(
    private readonly desk: BookingDeskService,
    private readonly bookings: ServiceBookingsService,
  ) {}

  @Get()
  list(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.bookings.list(ctx, q);
  }
  @Get('home')
  home(@Ctx() ctx: TenantContext) {
    return this.desk.home(ctx);
  }
  @Put('settings')
  settings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.desk.saveSettings(ctx, body);
  }
  @Post('services')
  addService(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.desk.saveService(ctx, null, body);
  }
  @Put('services/:id')
  saveService(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.desk.saveService(ctx, id, body);
  }
  @Delete('services/:id')
  deleteService(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.desk.deleteService(ctx, id);
  }
  @Get('slots')
  slots(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.desk.slotsForTeam(ctx, q);
  }
  @Get('numbers')
  numbers(@Ctx() ctx: TenantContext, @Query('days') days: string) {
    return this.bookings.numbers(ctx, Number(days));
  }
  @Get('export')
  async export(@Ctx() ctx: TenantContext, @Res() res: Response) {
    const text = await this.bookings.export(ctx);
    res
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader('Content-Disposition', 'attachment; filename="bookings.csv"')
      .setHeader('Cache-Control', 'no-store')
      .send(text);
  }
  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.bookings.bookForTeam(ctx, body);
  }
  @Get(':id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.bookings.get(ctx, id);
  }
  @Patch(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.bookings.update(ctx, id, body);
  }
  @Post(':id/move')
  @HttpCode(200)
  move(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.bookings.move(ctx, id, body);
  }
  @Post(':id/order')
  @HttpCode(200)
  order(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.bookings.makeOrder(ctx, id);
  }
}

/** The booking page: no account needed, only an open page answers. */
@Controller('v1/bookings')
export class PublicBookingsController {
  constructor(
    private readonly desk: BookingDeskService,
    private readonly bookings: ServiceBookingsService,
  ) {}

  @Get(':slug')
  see(@Param('slug') slug: string, @Req() req: Request) {
    return this.desk.page(slug, ipOf(req));
  }
  @Get(':slug/slots')
  slots(@Param('slug') slug: string, @Query() q: Record<string, string>, @Req() req: Request) {
    return this.desk.slotsForPage(slug, q, ipOf(req));
  }
  @Post(':slug')
  book(@Param('slug') slug: string, @Body() body: unknown, @Req() req: Request) {
    return this.bookings.book(slug, body, ipOf(req));
  }
}

/** One booking, for whoever has its link. */
@Controller('v1/booking-visits')
export class PublicVisitController {
  constructor(private readonly bookings: ServiceBookingsService) {}

  @Get(':token')
  see(@Param('token') token: string, @Req() req: Request) {
    return this.bookings.see(token, ipOf(req));
  }
  @Get(':token/slots')
  slots(@Param('token') token: string, @Query() q: Record<string, string>, @Req() req: Request) {
    return this.bookings.slotsToMove(token, q, ipOf(req));
  }
  @Post(':token/move')
  @HttpCode(200)
  move(@Param('token') token: string, @Body() body: unknown, @Req() req: Request) {
    return this.bookings.moveByCustomer(token, body, ipOf(req));
  }
  @Post(':token/cancel')
  @HttpCode(200)
  cancel(@Param('token') token: string, @Req() req: Request) {
    return this.bookings.cancelByCustomer(token, ipOf(req));
  }
}

/** A person with a SampConnect account: booking in their own name, and all their bookings. */
@Controller('v1/network/bookings')
@UseGuards(AuthGuard)
export class MyBookingsController {
  constructor(private readonly bookings: ServiceBookingsService) {}

  @Get()
  mine(@Ctx() ctx: TenantContext) {
    return this.bookings.mine(ctx);
  }
  @Post(':slug')
  book(
    @Ctx() ctx: TenantContext,
    @Param('slug') slug: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.bookings.book(slug, body, ipOf(req), ctx);
  }
}
