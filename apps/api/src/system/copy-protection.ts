import type { TenantDb } from '../database/tenant-db.js';

/**
 * Whether the apps limit copying to messages (docs/copy-protection.md). On until a Console Admin
 * switches it off, and on while the setting can't be read.
 */
export async function copyProtection(db: TenantDb): Promise<boolean> {
  const d = await db.platformSettings.findOne({ _id: 'copy-protection' }).catch(() => null);
  return d?.copyProtection !== false;
}
