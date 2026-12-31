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
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { BusinessAccessService } from './business-access.service.js';
import { BusinessProfileService } from './business-profile.service.js';
import { BusinessGuard, BusinessModule } from './business.guard.js';
import { CrmService } from './crm.service.js';
import { CrmToolsService } from './crm-tools.service.js';

/** Whether to show the Business switch (everyone may ask; answers "off" for most). */
@Controller('v1/business')
@UseGuards(AuthGuard)
export class BusinessMeController {
  constructor(private readonly access: BusinessAccessService) {}

  @Get('me')
  me(@Ctx() ctx: TenantContext) {
    return this.access.me(ctx);
  }
}

/** Owner (or `business.manage`): who gets Business and which modules (Settings → Business access). */
@Controller('v1/business/access')
@UseGuards(AuthGuard)
export class BusinessAccessController {
  constructor(private readonly access: BusinessAccessService) {}

  @Get()
  view(@Ctx() ctx: TenantContext) {
    return this.access.view(ctx);
  }

  @Post('roles')
  addRole(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.access.saveRole(ctx, null, body);
  }
  @Put('roles/:id')
  saveRole(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.access.saveRole(ctx, id, body);
  }
  @Delete('roles/:id')
  removeRole(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.access.deleteRole(ctx, id);
  }

  @Put(':userId')
  set(@Ctx() ctx: TenantContext, @Param('userId') userId: string, @Body() body: unknown) {
    return this.access.setPerson(ctx, userId, body);
  }
}

@Controller('v1/business/profile')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('profile')
export class BusinessProfileController {
  constructor(private readonly profile: BusinessProfileService) {}

  @Get()
  get(@Ctx() ctx: TenantContext) {
    return this.profile.get(ctx);
  }

  @Put()
  set(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.profile.set(ctx, body);
  }
}

/** CRM & Leads (docs/business.md). */
@Controller('v1/business/crm')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('crm')
export class CrmController {
  constructor(
    private readonly crm: CrmService,
    private readonly tools: CrmToolsService,
  ) {}

  @Get('team')
  team(@Ctx() ctx: TenantContext) {
    return this.crm.team(ctx);
  }

  @Get('contacts')
  contacts(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.crm.listContacts(ctx, q);
  }

  @Post('contacts')
  createContact(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.crm.createContact(ctx, body);
  }

  /** The filtered list as CSV (Business managers). */
  @Get('contacts/export')
  async export(
    @Ctx() ctx: TenantContext,
    @Query() q: Record<string, string>,
    @Res() res: Response,
  ) {
    const csv = await this.tools.export(ctx, q);
    res
      .set({
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="contacts.csv"',
        'cache-control': 'no-store',
      })
      .send(`\uFEFF${csv}`);
  }

  @Post('contacts/merge')
  @HttpCode(200)
  merge(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.tools.merge(ctx, body);
  }

  @Get('duplicates')
  duplicates(@Ctx() ctx: TenantContext) {
    return this.tools.duplicates(ctx);
  }

  @Get('reports')
  reports(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.tools.report(ctx, q);
  }

  @Get('contacts/:id')
  contact(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.crm.contact(ctx, id);
  }

  @Patch('contacts/:id')
  updateContact(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.crm.updateContact(ctx, id, body);
  }

  @Delete('contacts/:id')
  deleteContact(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.crm.deleteContact(ctx, id);
  }

  /** The CRM contact linked to a Business Inbox customer (null when none). */
  @Get('inbox-clients/:clientId')
  async forInboxClient(@Ctx() ctx: TenantContext, @Param('clientId') clientId: string) {
    return { contact: await this.crm.contactForInboxClient(ctx, clientId) };
  }

  @Get('pipeline')
  pipeline(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.crm.pipeline(ctx, q);
  }

  @Put('pipeline/stages')
  setStages(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.crm.setPipeline(ctx, body);
  }

  @Post('deals')
  createDeal(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.crm.createDeal(ctx, body);
  }

  @Get('deals/:id')
  deal(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.crm.deal(ctx, id);
  }

  @Patch('deals/:id')
  updateDeal(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.crm.updateDeal(ctx, id, body);
  }

  @Delete('deals/:id')
  deleteDeal(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.crm.deleteDeal(ctx, id);
  }

  @Post('activities')
  addActivity(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.crm.addActivity(ctx, body);
  }

  @Put('activities/:id/done')
  @HttpCode(200)
  done(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: { done?: boolean }) {
    return this.crm.setActivityDone(ctx, id, body?.done !== false);
  }

  @Delete('activities/:id')
  deleteActivity(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.crm.deleteActivity(ctx, id);
  }

  @Get('follow-ups')
  followUps(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.crm.followUps(ctx, q);
  }
}

/** SampConnect console: Business for one workspace (on/off, modules, seats). */
@Controller('v1/platform/orgs/:tenantId/business')
@UseGuards(AuthGuard)
export class ConsoleBusinessController {
  constructor(private readonly access: BusinessAccessService) {}

  @Get()
  get(@Ctx() ctx: TenantContext, @Param('tenantId') tenantId: string) {
    return this.access.consoleView(ctx, tenantId);
  }

  @Put()
  set(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.access.consoleSet(ctx, tenantId, body, req.ip ?? null);
  }
}
