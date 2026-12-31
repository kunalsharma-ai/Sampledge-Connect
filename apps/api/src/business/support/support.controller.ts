import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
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
import { WEBCHAT_VISITOR_HEADER } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessGuard, BusinessModule } from '../business.guard.js';
import { ChatbotsService } from './chatbots.service.js';
import { SupportDesk } from './support-desk.service.js';
import { WebchatService } from './webchat.service.js';

/** Business → Chatbot (docs/chatbot.md). */
@Controller('v1/business/chatbots')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('chatbot')
export class ChatbotsController {
  constructor(private readonly bots: ChatbotsService) {}

  @Get()
  home(@Ctx() ctx: TenantContext) {
    return this.bots.home(ctx);
  }
  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.bots.create(ctx, body);
  }
  @Get(':id')
  detail(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.bots.detail(ctx, id);
  }
  @Patch(':id')
  save(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.bots.save(ctx, id, body);
  }
  @Delete(':id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.bots.remove(ctx, id);
  }
  @Post(':id/copy')
  copy(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.bots.copy(ctx, id);
  }
  @Post(':id/publish')
  @HttpCode(200)
  publish(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.bots.publish(ctx, id);
  }
  /** On (what was published last) or paused. */
  @Put(':id/live')
  live(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.bots.setLive(ctx, id, body);
  }
  @Put(':id/sampconnect')
  sampconnect(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.bots.setSampConnect(ctx, id, body);
  }
  @Post(':id/versions/:version/restore')
  @HttpCode(200)
  restore(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('version') version: string) {
    return this.bots.restore(ctx, id, Number(version) || 0);
  }
}

/** Live support in the Business Inbox: between the chatbot and the team. */
@Controller('v1/inbox/conversations')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('inbox')
export class LiveSupportController {
  constructor(private readonly desk: SupportDesk) {}

  @Post(':id/take-over')
  @HttpCode(200)
  takeOver(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.desk.takeOver(ctx, id);
  }
  @Post(':id/hand-back')
  @HttpCode(200)
  handBack(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.desk.handBack(ctx, id);
  }
}

/** Business → Website Chat (docs/website-chat.md). */
@Controller('v1/business/webchat')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('webchat')
export class WebchatAdminController {
  constructor(private readonly webchat: WebchatService) {}

  @Get()
  home(@Ctx() ctx: TenantContext) {
    return this.webchat.home(ctx);
  }
  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.webchat.create(ctx, body);
  }
  @Patch(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.webchat.update(ctx, id, body);
  }
  @Delete(':id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.webchat.remove(ctx, id);
  }
}

/** What a signed-in person does with a business's chat links. */
@Controller('v1/network/business')
@UseGuards(AuthGuard)
export class BusinessChatLinkController {
  constructor(private readonly webchat: WebchatService) {}

  @Post('open')
  @HttpCode(200)
  open(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.webchat.open(ctx, body);
  }
  @Post('chat-code')
  @HttpCode(200)
  code(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.webchat.linkCode(ctx, body);
  }
}

/**
 * The visitor's browser, without an account (docs/website-chat.md). `:key` is public; what a
 * visitor wrote opens only with the key kept in their own browser. Rate-limited.
 */
@Controller('v1/webchat')
export class WebchatPublicController {
  constructor(private readonly webchat: WebchatService) {}

  private ip(req: Request) {
    return req.ip ?? 'unknown';
  }

  @Get(':key')
  config(@Param('key') key: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    return this.webchat.config(key, this.ip(req));
  }
  @Get(':key/frame')
  frame(@Param('key') key: string, @Req() req: Request) {
    return this.webchat.frame(key, this.ip(req));
  }
  @Get(':key/messages')
  poll(
    @Param('key') key: string,
    @Headers(WEBCHAT_VISITOR_HEADER) visitor: string | undefined,
    @Query('v') v: string | undefined,
    @Query('seen') seen: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    return this.webchat.poll(key, visitor, { ...(v ? { v } : {}), ...(seen ? { seen } : {}) });
  }
  @Post(':key/messages')
  @HttpCode(200)
  send(
    @Param('key') key: string,
    @Headers(WEBCHAT_VISITOR_HEADER) visitor: string | undefined,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.webchat.send(key, visitor, body, this.ip(req));
  }
  @Put(':key/details')
  details(
    @Param('key') key: string,
    @Headers(WEBCHAT_VISITOR_HEADER) visitor: string | undefined,
    @Body() body: unknown,
  ) {
    return this.webchat.details(key, visitor, body);
  }
  @Post(':key/link')
  @HttpCode(200)
  link(
    @Param('key') key: string,
    @Headers(WEBCHAT_VISITOR_HEADER) visitor: string | undefined,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.webchat.link(key, visitor, body, this.ip(req));
  }
  @Post(':key/leave')
  @HttpCode(200)
  leave(
    @Param('key') key: string,
    @Headers(WEBCHAT_VISITOR_HEADER) visitor: string | undefined,
  ) {
    return this.webchat.leave(key, visitor);
  }
}
