import type { AppConfig } from '../config/config.js';
import type { TenantDb } from '../database/tenant-db.js';

/**
 * May companies create their own workspace at /register? SampConnect's team creates client
 * workspaces in the console, so this is closed in production unless a super admin opens it
 * (Super admin → Enterprise workspaces → New clients). Development and tests default to open
 * so local sign-up and the test suites keep working. Personal Network sign-up is separate.
 */
export async function workspaceSignupPolicy(
  db: TenantDb,
  cfg: Pick<AppConfig, 'NODE_ENV'> | undefined,
): Promise<{
  open: boolean;
  source: 'setting' | 'default';
  updatedAt: Date | null;
  updatedBy: string | null;
}> {
  const s = await db.platformSettings.findOne({ _id: 'signup' });
  if (s && typeof s.workspaceSignup === 'boolean')
    return {
      open: s.workspaceSignup,
      source: 'setting',
      updatedAt: s.updatedAt,
      updatedBy: s.updatedBy,
    };
  return {
    open: (cfg?.NODE_ENV ?? 'production') !== 'production',
    source: 'default',
    updatedAt: null,
    updatedBy: null,
  };
}
