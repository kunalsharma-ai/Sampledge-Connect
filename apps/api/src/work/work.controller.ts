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
  UseGuards,
} from '@nestjs/common';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { RateLimitService } from '../redis/redis.module.js';
import { ApprovalsService } from './approvals.service.js';
import { ProjectsService } from './projects.service.js';
import { TasksService } from './tasks.service.js';
import { BoardsService } from './boards.service.js';
import { WorkReportService } from './work-report.service.js';

/** Tasks, approvals and projects (docs/work.md). */
@Controller('v1')
@UseGuards(AuthGuard)
export class WorkController {
  constructor(
    private readonly tasks: TasksService,
    private readonly approvals: ApprovalsService,
    private readonly projects: ProjectsService,
    private readonly rateLimit: RateLimitService,
    private readonly boards: BoardsService,
    private readonly reports: WorkReportService,
  ) {}

  // ── Tasks & Approvals hub (docs/work.md)

  @Post('tasks/bulk')
  @HttpCode(200)
  async bulkTasks(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    await this.rateLimit.consume('api_user', ctx.userId);
    return this.tasks.bulk(ctx, body);
  }
  @Post('tasks/:id/duplicate')
  async duplicateTask(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    await this.rateLimit.consume('api_user', ctx.userId);
    return this.tasks.duplicate(ctx, id);
  }
  @Post('tasks/:id/time')
  @HttpCode(200)
  logTime(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.tasks.logTime(ctx, id, body);
  }
  @Get('tasks/:id/activity')
  taskActivity(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.tasks.activityOf(ctx, id);
  }
  @Get('tasks/:id/comments')
  taskComments(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.tasks.commentsOf(ctx, id);
  }
  @Post('tasks/:id/comments')
  async addTaskComment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    await this.rateLimit.consume('api_user', ctx.userId);
    return this.tasks.addComment(ctx, id, body);
  }
  @Patch('tasks/:id/comments/:commentId')
  editTaskComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
    @Body() body: unknown,
  ) {
    return this.tasks.editComment(ctx, id, commentId, body);
  }
  @Delete('tasks/:id/comments/:commentId')
  deleteTaskComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ) {
    return this.tasks.deleteComment(ctx, id, commentId);
  }
  @Post('tasks/:id/attachments/upload')
  taskUpload(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.tasks.createUpload(ctx, id, body);
  }
  @Post('tasks/:id/attachments')
  addTaskAttachment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.tasks.addAttachment(ctx, id, body);
  }
  @Delete('tasks/:id/attachments/:attachmentId')
  removeTaskAttachment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
  ) {
    return this.tasks.removeAttachment(ctx, id, attachmentId);
  }

  @Post('approvals/:id/resubmit')
  @HttpCode(200)
  resubmit(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.approvals.resubmit(ctx, id, body);
  }
  @Post('approvals/:id/delegate')
  @HttpCode(200)
  delegate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.approvals.delegate(ctx, id, body);
  }
  @Post('approvals/:id/remind')
  @HttpCode(200)
  remind(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.approvals.remind(ctx, id);
  }
  @Get('approvals/:id/activity')
  approvalActivity(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.approvals.activityOf(ctx, id);
  }
  @Get('approvals/:id/comments')
  approvalComments(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.approvals.commentsOf(ctx, id);
  }
  @Post('approvals/:id/comments')
  async addApprovalComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    await this.rateLimit.consume('api_user', ctx.userId);
    return this.approvals.addComment(ctx, id, body);
  }
  @Patch('approvals/:id/comments/:commentId')
  editApprovalComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
    @Body() body: unknown,
  ) {
    return this.approvals.editComment(ctx, id, commentId, body);
  }
  @Delete('approvals/:id/comments/:commentId')
  deleteApprovalComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ) {
    return this.approvals.deleteComment(ctx, id, commentId);
  }
  @Post('approvals/:id/attachments/upload')
  approvalUpload(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.approvals.createUpload(ctx, id, body);
  }
  @Post('approvals/:id/attachments')
  addApprovalAttachment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.approvals.addAttachment(ctx, id, body);
  }
  @Delete('approvals/:id/attachments/:attachmentId')
  removeApprovalAttachment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
  ) {
    return this.approvals.removeAttachment(ctx, id, attachmentId);
  }

  @Get('approval-templates')
  approvalTemplates(@Ctx() ctx: TenantContext) {
    return this.approvals.templates(ctx);
  }
  @Post('approval-templates')
  createApprovalTemplate(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.approvals.createTemplate(ctx, body);
  }
  @Delete('approval-templates/:id')
  deleteApprovalTemplate(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.approvals.deleteTemplate(ctx, id);
  }

  @Get('boards')
  listBoards(@Ctx() ctx: TenantContext, @Query('archived') archived?: string) {
    return this.boards.list(ctx, archived === 'true');
  }
  @Post('boards')
  async createBoard(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    await this.rateLimit.consume('api_user', ctx.userId);
    return this.boards.create(ctx, body);
  }
  @Get('boards/:id')
  getBoard(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.boards.get(ctx, id);
  }
  @Patch('boards/:id')
  updateBoard(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.boards.update(ctx, id, body);
  }
  @Delete('boards/:id')
  deleteBoard(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.boards.remove(ctx, id);
  }
  @Put('boards/:id/members/:userId')
  setBoardMember(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    return this.boards.setMember(ctx, id, userId, body);
  }
  @Delete('boards/:id/members/:userId')
  removeBoardMember(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    return this.boards.removeMember(ctx, id, userId);
  }

  @Get('work/report')
  workReport(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.reports.report(ctx, q);
  }

  @Get('tasks')
  listTasks(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.tasks.list(ctx, q);
  }
  @Post('tasks')
  async createTask(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    await this.rateLimit.consume('api_user', ctx.userId);
    return this.tasks.create(ctx, body);
  }
  @Get('tasks/:id')
  getTask(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.tasks.get(ctx, id);
  }
  @Patch('tasks/:id')
  updateTask(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.tasks.update(ctx, id, body);
  }

  @Get('approvals')
  listApprovals(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.approvals.list(ctx, q);
  }
  @Post('approvals')
  async createApproval(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    await this.rateLimit.consume('api_user', ctx.userId);
    return this.approvals.create(ctx, body);
  }
  @Get('approvals/:id')
  getApproval(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.approvals.get(ctx, id);
  }
  @Post('approvals/:id/decision')
  @HttpCode(200)
  decide(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.approvals.decide(ctx, id, body);
  }
  @Patch('approvals/:id')
  updateApproval(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.approvals.update(ctx, id, body);
  }
  @Post('approvals/:id/cancel')
  @HttpCode(200)
  cancel(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.approvals.cancel(ctx, id);
  }

  @Get('projects')
  listProjects(@Ctx() ctx: TenantContext) {
    return this.projects.list(ctx);
  }
  @Post('projects')
  createProject(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.projects.create(ctx, body);
  }
  @Get('projects/:id')
  getProject(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.projects.get(ctx, id);
  }
  /** Add someone to a project or change their role (admin, member, guest). */
  @Put('projects/:id/members/:userId')
  setProjectMember(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    return this.projects.setMember(ctx, id, userId, body);
  }

  @Delete('projects/:id/members/:userId')
  removeProjectMember(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    return this.projects.removeMember(ctx, id, userId);
  }

  @Patch('projects/:id')
  updateProject(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.projects.update(ctx, id, body);
  }
}
