import {
  CONSOLE_DECISION_MESSAGE,
  CONSOLE_DECISION_REASON,
  TENANT_PERMISSIONS,
} from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { TenantDb } from '../database/tenant-db.js';

/** Stands for SampConnect's console where a record inside an organization names who did it. */
export const CONSOLE_ACTOR = 'sampconnect';

export const fromConsole = (ctx: Pick<TenantContext, 'userId'>) => ctx.userId === CONSOLE_ACTOR;

/**
 * The console acting inside one organization with a Super Admin's reach, so console actions go
 * through the same services (and the same checks) as the organization's own. Only build this
 * after PlatformAdmins.assert.
 */
export async function consoleContext(db: TenantDb, tenantId: string): Promise<TenantContext> {
  const ws = await db.for(tenantId).workspaces.findOne({ isDefault: true });
  return {
    tenantId,
    userId: CONSOLE_ACTOR,
    sessionId: 'console',
    deviceId: 'console',
    role: 'owner',
    workspaceId: ws?._id ?? '',
    grants: [...TENANT_PERMISSIONS],
    delegated: [...TENANT_PERMISSIONS],
    superAdmin: true,
  };
}

/** The organization tried to undo something the console decided. */
export const consoleDecision = () =>
  new AppError('FORBIDDEN', CONSOLE_DECISION_MESSAGE, { reason: CONSOLE_DECISION_REASON });
