import { Injectable } from '@nestjs/common';
import type { PlatformPermission, PlatformRole } from '@sampledge/contracts';
import { forbidden } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { PlatformAdmins } from '../platform/platform-admins.js';

/** A checked request of the Master Samp Console, and the Console permissions its scope comes with. */
export interface MasterContext extends TenantContext {
  masterMay: readonly PlatformPermission[];
}

/** No organization and no account: nothing can be signed in, assigned or looked up with it. */
export const masterContext = (masterMay: readonly PlatformPermission[]): MasterContext => ({
  tenantId: '',
  userId: 'master-console',
  sessionId: '',
  deviceId: '',
  role: 'guest',
  workspaceId: '',
  grants: [],
  masterMay,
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

/**
 * The same service, asking somebody else who may do what. Everything but `parts` is the original's.
 * A part under a wrong name changes nothing, so the original's own check then refuses.
 */
export const withParts = <T extends object>(service: T, parts: Record<string, unknown>): T =>
  Object.assign(Object.create(service) as T, parts);
