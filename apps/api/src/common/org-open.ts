import type { Db } from 'mongodb';
import type { TenantDoc } from '../database/documents.js';
import { AppError } from './errors.js';

/**
 * For everything that reaches an organization without a signed-in person: partner and module
 * keys, webhooks, guest and booking links. SampConnect suspended, locked, terminated or archived
 * it: nothing gets in, whichever door is used (docs/console-control.md → Lifecycle).
 */
export async function assertOrgOpen(db: Db, tenantId: string): Promise<void> {
  const t = await db
    .collection<TenantDoc>('tenants')
    .findOne({ _id: tenantId }, { projection: { status: 1 } });
  if (t?.status !== 'active')
    throw new AppError('FORBIDDEN', 'This organization isn’t available on SampConnect right now.', {
      reason: 'organization_closed',
    });
}
