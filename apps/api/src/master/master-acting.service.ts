import { Injectable } from '@nestjs/common';
import { AppError } from '../common/errors.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { MASTER_USER, actingAs, type ActingOptions } from './acting-as.js';
import { MasterOperators, type MasterContext } from './master-operators.js';

/** The Console's own services, working for the person who signed in to the Master Console. */
@Injectable()
export class MasterActing {
  constructor(
    private readonly operators: MasterOperators,
    private readonly audit: PlatformAudit,
  ) {}

  async for(ctx: MasterContext, o: Pick<ActingOptions, 'unnamed' | 'dry'> = {}) {
    const consoleId = await this.operators.consoleId();
    if (!consoleId) throw new AppError('CONFLICT', 'SampConnect has no Console Admin yet.');
    const name = `Master Console: ${ctx.actor.name || 'unknown'}`;
    const acting = actingAs({ operators: this.operators, consoleId, name, ...o });
    return {
      ...acting,
      audit: acting.use({ audit: this.audit }).audit,
      /** Who the services see: nobody's account, in the Console's own space. */
      own: { ...ctx, tenantId: consoleId, userId: MASTER_USER } as MasterContext,
    };
  }
}
