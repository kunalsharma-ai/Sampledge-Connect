import type { Db } from 'mongodb';
import { newId } from '../tenant-db.js';
import type { Migration } from './runner.js';

const SAMPFORCE = 'sampforce.calendar';

/**
 * SampForce became hidden and off by default (Kunal, 2026-12-18; docs/integration-hub.md →
 * Off by default). Workspaces that already use it keep working: SampConnect's console grant is
 * written for them, and where nobody had chosen people yet, only the owner and the people with
 * their own SampForce key keep it (before, everyone had it). Admins widen it from Integrations.
 */
export const sampforceOffByDefaultMigration: Migration = {
  id: '115-sampforce-off-by-default',
  async up(db: Db) {
    const fromSettings = await db
      .collection('integration_settings')
      .distinct('tenantId', { providerId: SAMPFORCE, tenantId: { $ne: null } });
    const fromKeys = await db.collection('calendar_keys').distinct('tenantId', { revokedAt: null });
    const tenants = [...new Set([...fromSettings, ...fromKeys].filter(Boolean) as string[])];
    for (const tenantId of tenants) {
      const t = db.collection('tenants');
      const r = await t.updateOne(
        { _id: tenantId as never, limits: { $type: 'object' } },
        { $addToSet: { 'limits.grantedIntegrations': SAMPFORCE } },
      );
      // No limits saved yet: missing fields read as the defaults (normalizeLimits).
      if (!r.matchedCount)
        await t.updateOne(
          { _id: tenantId as never },
          { $set: { limits: { grantedIntegrations: [SAMPFORCE] } } },
        );
      const rule = await db
        .collection('integration_access')
        .findOne({ tenantId, integrationId: SAMPFORCE });
      if (rule) continue;
      const owner = await db
        .collection('memberships')
        .findOne({ tenantId, role: 'owner' }, { projection: { userId: 1 } });
      const keyed = await db
        .collection('calendar_keys')
        .distinct('userId', { tenantId, revokedAt: null, userId: { $type: 'string' } });
      const userIds = [...new Set([owner?.userId, ...keyed].filter(Boolean) as string[])];
      await db.collection('integration_access').insertOne({
        _id: newId() as never,
        tenantId,
        integrationId: SAMPFORCE,
        enabled: true,
        mode: 'selected',
        userIds,
        groupIds: [],
        disabledFeatures: [],
        updatedBy: owner?.userId ?? 'system',
        updatedAt: new Date(),
      });
    }
  },
};
