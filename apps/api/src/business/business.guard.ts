import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { BusinessBlockDetails, BusinessModuleKey } from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { BusinessAccessService } from './business-access.service.js';

const KEY = 'business:module';
const LOOK = 'business:look';

/** The Business module a controller or route belongs to (null = any Business seat). */
export const BusinessModule = (module: BusinessModuleKey | null) => SetMetadata(KEY, module);
/** Changes nothing for others (my own read mark), so somebody who may only look can do it too. */
export const BusinessLook = () => SetMetadata(LOOK, true);
export const businessModuleOf = (reflector: Reflector, context: ExecutionContext) =>
  reflector.getAllAndOverride<BusinessModuleKey | null | undefined>(KEY, [
    context.getHandler(),
    context.getClass(),
  ]);

/**
 * Runs after AuthGuard: refuses anyone who can't open the route's Business module
 * (docs/business.md). Used by Business routes and by the customer-conversation engine that
 * Business Inbox is built on, so no one reaches it around the Business switch.
 */
@Injectable()
export class BusinessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: BusinessAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (!req.ctx) throw new AppError('UNAUTHENTICATED', 'Not authenticated');
    const module = businessModuleOf(this.reflector, context) ?? null;
    const me = await this.access.assert(req.ctx, module);
    if (!module) return true;
    const level = me.levels[module] ?? 'work';
    // Every service asks the context, so one place decides what a role may do.
    req.ctx.business = level;
    if (
      level === 'view' &&
      req.method !== 'GET' &&
      !this.reflector.getAllAndOverride<boolean>(LOOK, [context.getHandler(), context.getClass()])
    )
      throw new AppError(
        'FORBIDDEN',
        'You can look at this section, not change it. Ask your workspace owner.',
        { reason: 'business', module, why: 'view_only' } satisfies BusinessBlockDetails,
      );
    return true;
  }
}
