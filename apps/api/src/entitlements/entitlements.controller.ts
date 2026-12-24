import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { EntitlementsAdminService } from './entitlements-admin.service.js';
import { EntitlementsService } from './entitlements.service.js';
import { FeatureControlService } from './feature-control.service.js';

const ip = (req: Request) => req.ip ?? null;
/** `before` cursor: an ISO time, anything else means "from the newest". */
const validDate = (v?: string) => (v && !Number.isNaN(Date.parse(v)) ? v : null);

/** What the signed-in person's plan gives them, with usage (docs/entitlements.md). */
@Controller('v1/me/entitlements')
@UseGuards(AuthGuard)
export class MyEntitlementsController {
  constructor(private readonly engine: EntitlementsService) {}

  @Get()
  mine(@Ctx() ctx: TenantContext) {
    return this.engine.mine(ctx);
  }
}

/** Workspace owners: narrow features for roles or members within the plan. */
@Controller('v1/admin/entitlements')
@UseGuards(AuthGuard)
export class WorkspaceEntitlementsController {
  constructor(private readonly admin: EntitlementsAdminService) {}

  @Get()
  get(@Ctx() ctx: TenantContext) {
    return this.admin.workspace(ctx);
  }

  @Get('history')
  history(@Ctx() ctx: TenantContext, @Query('before') before?: string) {
    return this.admin.workspaceHistory(ctx, validDate(before));
  }

  @Put('roles/:role')
  role(
    @Ctx() ctx: TenantContext,
    @Param('role') role: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.setRestriction(ctx, 'role', role, body, ip(req));
  }

  @Put('groups/:groupId')
  group(
    @Ctx() ctx: TenantContext,
    @Param('groupId') groupId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.setRestriction(ctx, 'group', groupId, body, ip(req));
  }

  @Put('members/:userId')
  member(
    @Ctx() ctx: TenantContext,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.setRestriction(ctx, 'member', userId, body, ip(req));
  }
}

/** Console Admin area: feature catalogue, plan studio, add-ons and overrides. */
@Controller('v1/platform')
@UseGuards(AuthGuard)
export class PlatformEntitlementsController {
  constructor(
    private readonly admin: EntitlementsAdminService,
    private readonly control: FeatureControlService,
  ) {}

  /** Feature Management (docs/feature-control.md). */
  @Get('feature-control')
  controlView(@Ctx() ctx: TenantContext) {
    return this.control.view(ctx);
  }

  @Post('feature-control/bulk')
  @HttpCode(200)
  controlBulk(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.control.bulk(ctx, body, ip(req));
  }

  /** The global emergency switch (docs/console-control.md). */
  @Post('feature-control/emergency')
  @HttpCode(200)
  controlEmergency(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.control.emergency(ctx, body, ip(req));
  }

  @Put('feature-control/order')
  controlOrder(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.control.reorder(ctx, body, ip(req));
  }

  @Get('feature-control/:key')
  controlDetail(@Ctx() ctx: TenantContext, @Param('key') key: string) {
    return this.control.detail(ctx, key);
  }

  /** One client's own menu, on top of the menu for everyone. */
  @Get('orgs/:tenantId/sections')
  clientSections(@Ctx() ctx: TenantContext, @Param('tenantId') tenantId: string) {
    return this.admin.sectionLayout(ctx, tenantId);
  }

  @Put('orgs/:tenantId/sections')
  saveClientSections(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.saveSectionLayout(ctx, body, ip(req), tenantId);
  }

  @Get('features')
  features(@Ctx() ctx: TenantContext) {
    return this.admin.features(ctx);
  }

  @Get('sections')
  sections(@Ctx() ctx: TenantContext) {
    return this.admin.sectionLayout(ctx);
  }

  @Put('sections')
  saveSections(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.admin.saveSectionLayout(ctx, body, ip(req));
  }

  @Post('features')
  addFeature(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.admin.addFeature(ctx, body, ip(req));
  }

  @Put('features/:key')
  updateFeature(
    @Ctx() ctx: TenantContext,
    @Param('key') key: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.updateFeature(ctx, key, body, ip(req));
  }

  @Delete('features/:key')
  removeFeature(
    @Ctx() ctx: TenantContext,
    @Param('key') key: string,
    @Query('permanent') permanent: string | undefined,
    @Req() req: Request,
  ) {
    return this.admin.removeFeature(ctx, key, ip(req), permanent === 'true');
  }

  @Post('features/:key/restore')
  @HttpCode(200)
  restoreFeature(@Ctx() ctx: TenantContext, @Param('key') key: string, @Req() req: Request) {
    return this.admin.restoreFeature(ctx, key, ip(req));
  }

  @Get('plans')
  plans(@Ctx() ctx: TenantContext) {
    return this.admin.plans(ctx);
  }

  @Put('plans/:planId/entitlements')
  planEntitlements(
    @Ctx() ctx: TenantContext,
    @Param('planId') planId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.setPlanEntitlements(ctx, planId, body, ip(req));
  }

  @Post('plans/:planId/duplicate')
  duplicate(@Ctx() ctx: TenantContext, @Param('planId') planId: string, @Req() req: Request) {
    return this.admin.duplicatePlan(ctx, planId, ip(req));
  }

  @Delete('plans/:planId')
  deletePlan(@Ctx() ctx: TenantContext, @Param('planId') planId: string, @Req() req: Request) {
    return this.admin.deletePlan(ctx, planId, ip(req));
  }

  @Get('addons')
  addOns(@Ctx() ctx: TenantContext) {
    return this.admin.addOns(ctx);
  }

  @Post('addons')
  createAddOn(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.admin.saveAddOn(ctx, null, body, ip(req));
  }

  @Put('addons/:id')
  saveAddOn(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.saveAddOn(ctx, id, body, ip(req));
  }

  @Delete('addons/:id')
  removeAddOn(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.admin.removeAddOn(ctx, id, ip(req));
  }

  @Get('orgs/:tenantId/entitlements')
  org(@Ctx() ctx: TenantContext, @Param('tenantId') tenantId: string) {
    return this.admin.account(ctx, tenantId, null);
  }

  @Get('orgs/:tenantId/allocation-history')
  orgHistory(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Query('before') before?: string,
  ) {
    return this.admin.orgHistory(ctx, tenantId, validDate(before));
  }

  @Put('orgs/:tenantId/entitlements')
  setOrg(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.setOverride(ctx, tenantId, null, body, ip(req));
  }

  @Put('orgs/:tenantId/addons')
  setOrgAddOns(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.setAddOns(ctx, tenantId, null, body, ip(req));
  }

  @Get('people/:tenantId/:userId/entitlements')
  person(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
  ) {
    return this.admin.account(ctx, tenantId, userId);
  }

  @Put('people/:tenantId/:userId/entitlements')
  setPerson(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.setOverride(ctx, tenantId, userId, body, ip(req));
  }

  @Put('people/:tenantId/:userId/addons')
  setPersonAddOns(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.setAddOns(ctx, tenantId, userId, body, ip(req));
  }

  /** Personal (SampConnect Network) accounts only. */
  @Put('people/:userId/plan')
  @HttpCode(200)
  personalPlan(
    @Ctx() ctx: TenantContext,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.setPersonalPlan(ctx, userId, body, ip(req));
  }
}
