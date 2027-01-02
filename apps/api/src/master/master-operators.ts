import { Injectable } from '@nestjs/common';
import type { PlatformPermission, PlatformRole } from '@sampledge/contracts';
import { forbidden } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { PlatformAdmins } from '../platform/platform-admins.js';

/** A checked request of the Master Samp Console, and the Console permissions its scope comes with. */
export interface MasterContext extends TenantContext {
  masterMay: readonly PlatformPermission[];
  /** The signed-in person in the Master Console, as the signed request names them. */
  actor: { id: string; name: string };
}

/** No organization and no account: nothing can be signed in, assigned or looked up with it. */
export const masterContext = (
  masterMay: readonly PlatformPermission[],
  actor: MasterContext['actor'] = { id: '', name: '' },
): MasterContext => ({
  tenantId: '',
  userId: 'master-console',
  sessionId: '',
  deviceId: '',
  role: 'guest',
  workspaceId: '',
  grants: [],
  masterMay,
  actor,
});

/**
 * Answers "may they?" for the Master Console's requests only. The Console's own PlatformAdmins is
 * untouched: it doesn't know these requests and refuses them, and this one knows no Console Admin.
 */
@Injectable()
export class MasterOperators extends PlatformAdmins {
  override standing(): Promise<{ role: PlatformRole | null; twoStep: boolean }> {
    return Promise.resolve({ role: null, twoStep: false });
  }
  override can(ctx: Pick<TenantContext, 'tenantId' | 'userId'>, p: PlatformPermission) {
    return Promise.resolve(!!(ctx as Partial<MasterContext>).masterMay?.includes(p));
  }
  override async assert(
    ctx: TenantContext,
    p: PlatformPermission = 'overview.view',
  ): Promise<PlatformRole> {
    if (!(await this.can(ctx, p))) throw forbidden();
    return 'support';
  }
}
