import {
  createParamDecorator,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { TWO_STEP_REQUIRED } from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { SessionService } from './session.service.js';
import { PreviewGate } from './preview-gate.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { NetworkGate } from '../network/network-gate.js';
import { PlanExpiryService } from '../plan-expiry/plan-expiry.service.js';

export type AuthedRequest = Request & { ctx?: TenantContext };

/** The workspace's two-step rule applies and this person hasn't set it up (docs/sign-in.md). */
export const twoStepRequired = () =>
  new AppError(
    'FORBIDDEN',
    'Your workspace requires two-step verification. Set it up in Settings → Security to continue.',
    { reason: TWO_STEP_REQUIRED },
  );

/** What stays open until then: setting it up, signing out and what those screens load. */
function openWithoutTwoStep(method: string, url: string): boolean {
  const path = url.split('?')[0]!.replace(/^\/api(?=\/)/, '');
  const under = (p: string) => path === p || path.startsWith(`${p}/`);
  if (under('/v1/auth')) return !under('/v1/auth/session-policy') || method === 'GET';
  if (under('/v1/devices') || under('/v1/client-errors')) return true;
  return method === 'GET' && (path === '/v1/me' || path === '/v1/branding');
}

/** Requires a valid bearer access token; attaches the TenantContext to the request. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionService,
    private readonly network: NetworkGate,
    private readonly preview: PreviewGate,
    private readonly entitlements: EntitlementsService,
    private readonly planExpiry: PlanExpiryService,
  ) {}

  /** The phone or desktop app switched off for this organization, plan or person. */
  private async assertAppAllowed(ctx: TenantContext, method: string, url: string) {
    if (!ctx.app) return;
    const key = `apps.${ctx.app}`;
    if (await this.entitlements.can(ctx, key)) return;
    const path = url.split('?')[0]!.replace(/^\/api(?=\/)/, '');
    // What the app needs to say so, and to sign out.
    if (openWithoutTwoStep(method, url) || path === '/v1/me/entitlements') return;
    await this.entitlements.check(ctx, key);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer '))
      throw new AppError('UNAUTHENTICATED', 'Missing bearer token');
    req.ctx = await this.sessions.resolve(header.slice(7));
    // Network sessions reach only network-safe routes (docs/network.md).
    await this.network.check(req.ctx, req.method, req.originalUrl ?? req.url, req.headers);
    // SampConnect's preview: reading only, never anything private (docs/console-control.md).
    if (req.ctx.preview) {
      await this.preview.check(req.ctx, req.method, req.originalUrl ?? req.url);
      return true;
    }
    await this.assertAppAllowed(req.ctx, req.method, req.originalUrl ?? req.url);
    if (
      (await this.sessions.needsTwoStep(req.ctx)) &&
      !openWithoutTwoStep(req.method, req.originalUrl ?? req.url)
    )
      throw twoStepRequired();
    // The organization's plan ended (docs/plan-expiry.md): read only or locked, support still works.
    await this.planExpiry.check(req.ctx, req.method, req.originalUrl ?? req.url);
    return true;
  }
}

/** Injects the authenticated TenantContext into a controller method. */
export const Ctx = createParamDecorator(
  (_data: unknown, context: ExecutionContext): TenantContext => {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (!req.ctx) throw new AppError('UNAUTHENTICATED', 'Not authenticated');
    return req.ctx;
  },
);
