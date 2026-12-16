import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { BusinessModuleKey } from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { BusinessAccessService } from './business-access.service.js';

const KEY = 'business:module';

/** The Business module a controller or route belongs to (null = any Business seat). */
export const BusinessModule = (module: BusinessModuleKey | null) => SetMetadata(KEY, module);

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
    const module = this.reflector.getAllAndOverride<BusinessModuleKey | null | undefined>(KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    await this.access.assert(req.ctx, module ?? null);
    return true;
  }
}
