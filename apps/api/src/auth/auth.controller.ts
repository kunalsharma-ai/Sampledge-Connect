import { Body, Controller, Get, HttpCode, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import {
  EmailCodeDisableSchema,
  EmailCodeEnableSchema,
  MfaCodeRequestSchema,
  MfaResendSchema,
  MfaDisableRequestSchema,
  RefreshRequestSchema,
  SessionPolicySchema,
  tenantCan,
  type SessionPolicy,
} from '@sampledge/contracts';
import { forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthGuard, Ctx } from './auth.guard.js';
import { AuthService, type RequestMeta } from './auth.service.js';
import { MfaService } from './mfa.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { SignInHistoryService } from './sign-in-history.service.js';
import { SessionService } from './session.service.js';

export const meta = (req: Request): RequestMeta => ({
  ip: req.ip ?? null,
  userAgent: req.headers['user-agent'] ?? null,
});

@Controller('v1/auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly mfa: MfaService,
    private readonly passwordReset: PasswordResetService,
    private readonly history: SignInHistoryService,
  ) {}

  /** Whether companies may create their own workspace (closed in production by default). */
  @Get('signup-options')
  signupOptions() {
    return this.auth.signupOptions();
  }

  /** Organization onboarding: creates tenant, owner, default workspace and #general. */
  @Post('register')
  register(@Body() body: unknown, @Req() req: Request) {
    return this.auth.registerTenant(body, meta(req));
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown, @Req() req: Request) {
    return this.auth.login(body, meta(req));
  }

  /** Second step when login answered `mfaRequired`. */
  @Post('mfa/verify')
  @HttpCode(200)
  verifyMfa(@Body() body: unknown, @Req() req: Request) {
    return this.auth.verifyMfa(body, meta(req));
  }

  /** "Send a new code" on an email sign-in code step (console accounts). */
  @Post('mfa/resend')
  @HttpCode(200)
  resendMfa(@Body() body: unknown, @Req() req: Request) {
    return this.mfa.resendEmailCode(parse(MfaResendSchema, body).challengeId, req.ip ?? null);
  }

  /** Email sign-in codes (console accounts; optional, off by default). */
  @Get('email-code')
  @UseGuards(AuthGuard)
  emailCodeStatus(@Ctx() ctx: TenantContext) {
    return this.mfa.emailCodeStatus(ctx);
  }

  /** Sends a code to your own email; entering it turns email sign-in codes on. */
  @Post('email-code/start')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  emailCodeStart(@Ctx() ctx: TenantContext) {
    return this.mfa.emailCodeStart(ctx);
  }

  @Post('email-code/enable')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  emailCodeEnable(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.mfa.emailCodeEnable(ctx, parse(EmailCodeEnableSchema, body).code);
  }

  @Post('email-code/disable')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  emailCodeDisable(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.mfa.emailCodeDisable(ctx, parse(EmailCodeDisableSchema, body).password);
  }

  @Get('mfa')
  @UseGuards(AuthGuard)
  mfaStatus(@Ctx() ctx: TenantContext) {
    return this.mfa.status(ctx);
  }

  /** Starts authenticator setup; returns the secret and otpauth URL. */
  @Post('mfa/totp/setup')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  mfaSetup(@Ctx() ctx: TenantContext) {
    return this.mfa.setup(ctx);
  }

  /** Confirms setup with a first code; returns one-time recovery codes. */
  @Post('mfa/totp/enable')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  mfaEnable(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.mfa.enable(ctx, parse(MfaCodeRequestSchema, body).code);
  }

  @Post('mfa/disable')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  mfaDisable(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    const r = parse(MfaDisableRequestSchema, body);
    return this.mfa.disable(ctx, r.password, r.code);
  }

  @Post('mfa/recovery-codes')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  mfaRecoveryCodes(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.mfa.regenerateRecoveryCodes(ctx, parse(MfaCodeRequestSchema, body).code);
  }

  /** Forgot password: emails a one-time reset link. Same answer whether or not the account exists. */
  @Post('password/forgot')
  @HttpCode(202)
  forgotPassword(@Body() body: unknown, @Req() req: Request) {
    return this.passwordReset.forgot(body, meta(req));
  }

  /** Completes a reset from the emailed link; every device is signed out. */
  @Post('password/reset')
  @HttpCode(200)
  resetPassword(@Body() body: unknown, @Req() req: Request) {
    return this.passwordReset.reset(body, meta(req));
  }

  /** Change your own password; your other devices are signed out. */
  @Post('password')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  changePassword(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.auth.changePassword(ctx, body, meta(req));
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() body: unknown) {
    return this.auth.refresh(parse(RefreshRequestSchema, body).refreshToken);
  }

  /** Your own sign-in history: sign-ins, failed tries, password and two-step changes. */
  @Get('sign-ins')
  @UseGuards(AuthGuard)
  signIns(@Ctx() ctx: TenantContext) {
    return this.history.list(ctx);
  }

  /** Signs you out on every device except this one. */
  @Post('sign-out-others')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  signOutOthers(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.auth.signOutEverywhereElse(ctx, meta(req));
  }

  /** How long devices stay signed in (Administration › Devices). Owners and admins. */
  @Get('session-policy')
  @UseGuards(AuthGuard)
  async sessionPolicy(@Ctx() ctx: TenantContext): Promise<SessionPolicy> {
    if (!tenantCan(ctx, 'tenant.manage') && !tenantCan(ctx, 'audit.read')) throw forbidden();
    return this.sessions.sessionPolicy(ctx.tenantId);
  }

  @Put('session-policy')
  @UseGuards(AuthGuard)
  async setSessionPolicy(
    @Ctx() ctx: TenantContext,
    @Body() body: unknown,
    @Req() req: Request,
  ): Promise<SessionPolicy> {
    if (!tenantCan(ctx, 'tenant.manage')) throw forbidden();
    await this.sessions.assertPolicyOpen(ctx.tenantId);
    const policy = parse(SessionPolicySchema, body);
    const before = await this.sessions.sessionPolicy(ctx.tenantId);
    if (policy.requireTwoStep && !before.requireTwoStep) await this.mfa.assertMayRequire(ctx);
    const after = await this.sessions.setPolicy(ctx.tenantId, ctx.userId, policy);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.session_policy_updated',
      target: { type: 'tenant', id: ctx.tenantId },
      metadata: { before, after },
      ...meta(req),
    });
    return after;
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async logout(@Ctx() ctx: TenantContext, @Req() req: Request) {
    await this.sessions.revoke(ctx.tenantId, ctx.sessionId, 'logout');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.logout',
      target: { type: 'device', id: ctx.sessionId },
      ...meta(req),
    });
  }
}
