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
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessGuard, BusinessModule } from '../business.guard.js';
import { HelpService } from './help.service.js';
import { TicketsService } from './tickets.service.js';

const ipOf = (req: Request) => req.ip ?? 'unknown';

/** Business → Tickets & Help (docs/support-tickets.md). */
@Controller('v1/business/support')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('support')
export class TicketsController {
  constructor(
    private readonly tickets: TicketsService,
    private readonly help: HelpService,
  ) {}

  @Get('home')
  home(@Ctx() ctx: TenantContext) {
    return this.tickets.home(ctx);
  }
  @Put('settings')
  settings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.tickets.saveSettings(ctx, body);
  }
  @Get('tickets')
  list(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.tickets.list(ctx, q);
  }
  @Post('tickets')
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.tickets.create(ctx, body);
  }
  @Get('tickets/:id')
  ticket(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.tickets.ticket(ctx, id);
  }
  @Patch('tickets/:id')
  patch(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.tickets.patch(ctx, id, body);
  }
  @Delete('tickets/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.tickets.remove(ctx, id);
  }
  @Post('tickets/:id/reply')
  @HttpCode(200)
  reply(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.tickets.reply(ctx, id, body);
  }
  @Post('tickets/:id/note')
  @HttpCode(200)
  note(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.tickets.note(ctx, id, body);
  }
  @Post('tickets/:id/escalate')
  @HttpCode(200)
  escalate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.tickets.escalate(ctx, id, body);
  }
  /** The bytes of one picture or PDF. */
  @Post('tickets/:id/files')
  file(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Query('name') name: string,
    @Req() req: Request,
  ) {
    return this.tickets.addFile(ctx, id, req, String(name ?? ''));
  }
  @Post('articles')
  addArticle(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.help.save(ctx, null, body);
  }
  @Put('articles/:id')
  saveArticle(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.help.save(ctx, id, body);
  }
  @Delete('articles/:id')
  removeArticle(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.help.remove(ctx, id);
  }
}

/** One ticket, for whoever has its link. */
@Controller('v1/support-tickets')
export class PublicTicketController {
  constructor(private readonly tickets: TicketsService) {}

  @Get(':token')
  ticket(@Param('token') token: string, @Req() req: Request) {
    return this.tickets.seen(token, ipOf(req));
  }
  @Post(':token/reply')
  @HttpCode(200)
  reply(@Param('token') token: string, @Body() body: unknown, @Req() req: Request) {
    return this.tickets.customerReply(token, body, ipOf(req));
  }
  @Post(':token/solved')
  @HttpCode(200)
  solved(@Param('token') token: string, @Req() req: Request) {
    return this.tickets.customerSolved(token, ipOf(req));
  }
  @Post(':token/files')
  file(@Param('token') token: string, @Query('name') name: string, @Req() req: Request) {
    return this.tickets.customerFile(token, ipOf(req), req, String(name ?? ''));
  }
}

/** The support page of a business, without an account. */
@Controller('v1/support-pages')
export class SupportPageController {
  constructor(
    private readonly tickets: TicketsService,
    private readonly help: HelpService,
  ) {}

  @Get(':slug')
  page(@Param('slug') slug: string, @Req() req: Request) {
    return this.help.page(slug, ipOf(req));
  }
  @Get(':slug/articles/:id')
  article(@Param('slug') slug: string, @Param('id') id: string, @Req() req: Request) {
    return this.help.article(slug, id, ipOf(req));
  }
  @Post(':slug/articles/:id/helped')
  @HttpCode(200)
  helped(
    @Param('slug') slug: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.help.helped(slug, id, body, ipOf(req));
  }
  @Post(':slug/tickets')
  @HttpCode(200)
  send(@Param('slug') slug: string, @Body() body: unknown, @Req() req: Request) {
    return this.tickets.send(slug, body, ipOf(req), null);
  }
  @Post(':slug/find')
  @HttpCode(200)
  find(@Param('slug') slug: string, @Body() body: unknown, @Req() req: Request) {
    return this.tickets.find(slug, body, ipOf(req));
  }
}

/** A person with a SampConnect account sends a question: answers come into their chat. */
@Controller('v1/network/support-tickets')
@UseGuards(AuthGuard)
export class MyTicketController {
  constructor(private readonly tickets: TicketsService) {}

  @Post(':slug')
  @HttpCode(200)
  send(
    @Ctx() ctx: TenantContext,
    @Param('slug') slug: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.tickets.send(slug, body, ipOf(req), ctx);
  }
}
