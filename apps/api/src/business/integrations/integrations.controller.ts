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
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessGuard, BusinessModule } from '../business.guard.js';
import { BusinessApiService } from './business-api.service.js';
import { BusinessIntegrationsService } from './integrations.service.js';

const ipOf = (req: Request) => req.ip ?? 'unknown';
type Q = Record<string, string>;

/** Business → Integrations (docs/business-integrations.md). */
@Controller('v1/business/integrations')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('integrations')
export class BusinessIntegrationsController {
  constructor(private readonly it: BusinessIntegrationsService) {}

  @Get('home')
  home(@Ctx() ctx: TenantContext) {
    return this.it.home(ctx);
  }
  @Post('keys')
  addKey(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.it.addKey(ctx, body);
  }
  @Delete('keys/:id')
  removeKey(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.it.removeKey(ctx, id);
  }
  @Post('hooks')
  addHook(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.it.saveHook(ctx, null, body);
  }
  @Put('hooks/:id')
  saveHook(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.it.saveHook(ctx, id, body);
  }
  @Delete('hooks/:id')
  removeHook(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.it.removeHook(ctx, id);
  }
  @Get('hooks/:id/deliveries')
  deliveries(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.it.deliveries(ctx, id);
  }
  @Post('hooks/:id/test')
  @HttpCode(200)
  test(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.it.sendNow(ctx, id, null);
  }
  @Post('hooks/:id/deliveries/:delivery')
  @HttpCode(200)
  again(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('delivery') delivery: string) {
    return this.it.sendNow(ctx, id, delivery);
  }
  @Post('forms')
  addForm(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.it.saveForm(ctx, null, body);
  }
  @Put('forms/:id')
  saveForm(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.it.saveForm(ctx, id, body);
  }
  @Delete('forms/:id')
  removeForm(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.it.removeForm(ctx, id);
  }
  @Get('enquiries')
  answers(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.it.answers(ctx, q);
  }
  @Post('enquiries/:id/done')
  @HttpCode(200)
  done(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: { done?: unknown }) {
    return this.it.answered(ctx, id, body?.done !== false);
  }
  @Put('page')
  savePage(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.it.savePage(ctx, body);
  }
}

/** The pages for customers, without an account. */
@Controller('v1/business-pages')
export class PublicBusinessPagesController {
  constructor(private readonly it: BusinessIntegrationsService) {}

  @Get('form/:key')
  form(@Param('key') key: string, @Req() req: Request) {
    return this.it.form(key, ipOf(req));
  }
  @Post('form/:key')
  @HttpCode(200)
  send(@Param('key') key: string, @Body() body: unknown, @Req() req: Request) {
    return this.it.sendForm(key, body, ipOf(req));
  }
  @Get('links/:slug')
  links(@Param('slug') slug: string, @Req() req: Request) {
    return this.it.publicLinks(slug, ipOf(req));
  }
  /** Asked by the web server: which websites may frame this page. */
  @Get('frame/:kind/:key')
  frame(@Param('kind') kind: string, @Param('key') key: string) {
    return this.it.frame(kind, key);
  }
}

/** For other systems, with a key of the business instead of a person's session. */
@Controller('v1/business-api')
export class BusinessApiController {
  constructor(private readonly it: BusinessApiService) {}
  private key(auth: string | undefined, req: Request) {
    return this.it.key(auth, ipOf(req));
  }

  @Get('me')
  async me(@Headers('authorization') a: string, @Req() req: Request) {
    return this.it.me(await this.key(a, req));
  }
  @Get('contacts')
  async contacts(@Headers('authorization') a: string, @Req() req: Request, @Query() q: Q) {
    return this.it.contacts(await this.key(a, req), q);
  }
  @Post('contacts')
  @HttpCode(200)
  async add(@Headers('authorization') a: string, @Req() req: Request, @Body() body: unknown) {
    return this.it.addContact(await this.key(a, req), body);
  }
  @Get('contacts/:id')
  async contact(@Headers('authorization') a: string, @Req() req: Request, @Param('id') id: string) {
    return this.it.contact(await this.key(a, req), id);
  }
  @Patch('contacts/:id')
  async change(
    @Headers('authorization') a: string,
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.it.changeContact(await this.key(a, req), id, body);
  }
  @Get('deals')
  async deals(@Headers('authorization') a: string, @Req() req: Request, @Query() q: Q) {
    return this.it.deals(await this.key(a, req), q);
  }
  @Get('products')
  async products(@Headers('authorization') a: string, @Req() req: Request, @Query() q: Q) {
    return this.it.products(await this.key(a, req), q);
  }
  @Get('orders')
  async orders(@Headers('authorization') a: string, @Req() req: Request, @Query() q: Q) {
    return this.it.orders(await this.key(a, req), q);
  }
  @Get('bookings')
  async bookings(@Headers('authorization') a: string, @Req() req: Request, @Query() q: Q) {
    return this.it.bookings(await this.key(a, req), q);
  }
  @Get('tickets')
  async tickets(@Headers('authorization') a: string, @Req() req: Request, @Query() q: Q) {
    return this.it.tickets(await this.key(a, req), q);
  }
}
