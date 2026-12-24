import type { Db } from 'mongodb';
import type { Migration } from './runner.js';
import { newId } from '../tenant-db.js';

/**
 * One hierarchy for every organization (docs/hierarchy.md): Super admin, Admin, Member, and one
 * total number of users. No account, role or record is removed:
 * - per-role limits and the console's delegation switches go; "members" becomes total users;
 * - role rules the console kept move into each organization, whose super admins own them now;
 * - clients waiting to be erased go to the archive instead (Delete only archives now);
 * - every value changed here is copied to `hierarchy_backup` first, so
 *   `rollbackHierarchy` (hierarchy-rollback-cli) can put it back.
 */

export const HIERARCHY_MIGRATION_ID = '151-universal-hierarchy';
const BACKUP = 'hierarchy_backup';
const OLD_LIMITS = [
  'maxSuperAdmins',
  'maxAdmins',
  'maxMembers',
  'allowDelegation',
  'allowFullDelegation',
];

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Backup {
  _id: string;
  tenantId?: string;
  kind: 'tenant' | 'membership' | 'settings';
  ref: string;
  before: Any;
  at: Date;
}

export const universalHierarchyMigration: Migration = {
  id: HIERARCHY_MIGRATION_ID,
  async up(db) {
    const tenants = db.collection<Any & { _id: string }>('tenants');
    const memberships = db.collection<Any & { _id: string }>('memberships');
    const backup = db.collection<Backup>(BACKUP);
    // The first copy wins, so running again after an interruption never saves a changed value.
    const keep = (b: Omit<Backup, 'at'>) =>
      backup.updateOne(
        { _id: b._id },
        { $setOnInsert: { ...b, at: new Date() } as never },
        { upsert: true },
      );
    await backup.createIndex({ tenantId: 1 }, { name: 'tenant' });

    const settings = db.collection<Any & { _id: string }>('platform_settings');
    const defaults = (await settings.findOne({ _id: 'permissions' }))?.policy ?? null;
    const plans = new Map(
      (await db.collection<Any>('billing_plans').find({}).toArray()).map((p) => [p._id, p]),
    );

    for await (const t of tenants.find({})) {
      const set: Any = {};
      const unset: Any = {};
      const limits: Any = t.limits ?? {};

      // The lower of the two numbers applied until now. A number that never applied is dropped,
      // so the organization follows its plan and a bigger plan really gives more places.
      if (typeof limits.maxMembers === 'number') {
        const sub = await db.collection<Any>('billing_subscriptions').findOne({ tenantId: t._id });
        const live = sub?.planId && !['none', 'canceled'].includes(sub.status);
        const plan = live ? plans.get(sub!.planId)?.limits?.seats : null;
        if (typeof plan !== 'number' || limits.maxMembers < plan)
          set['limits.userCapacity'] = limits.maxMembers;
      }
      for (const k of OLD_LIMITS) if (k in limits) unset[`limits.${k}`] = '';

      if (defaults && !t.permissions) set.permissions = defaults;

      if (t.deletion && !t.deletion.purgingAt) {
        set.archive = {
          at: t.deletion.requestedAt ?? new Date(),
          by: 'migration',
          byName: t.deletion.requestedBy ?? 'Console admin',
          reason: 'Moved from “scheduled for deletion” to the archive',
          previousStatus: t.deletion.previousStatus ?? 'active',
        };
        set.deletion = null;
        if (t.deletion.previousStatus !== 'suspended') set.suspension = null;
      }

      if (!Object.keys(set).length && !Object.keys(unset).length) continue;
      const { limits: l, permissions, deletion, suspension, status } = t;
      await keep({
        _id: `tenant:${t._id}`,
        tenantId: t._id,
        kind: 'tenant',
        ref: t._id,
        before: {
          limits: l ?? null,
          permissions: permissions ?? null,
          deletion: deletion ?? null,
          suspension: suspension ?? null,
          status,
        },
      });
      await tenants.updateOne(
        { _id: t._id },
        {
          ...(Object.keys(set).length ? { $set: set } : {}),
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
        },
      );
      if (!t.kind)
        await db.collection<Any & { _id: string }>('audit_logs').insertOne({
          _id: newId(),
          tenantId: t._id,
          actorId: null,
          action: 'hierarchy.migrated',
          target: { type: 'tenant', id: t._id },
          ip: null,
          userAgent: null,
          at: new Date(),
          metadata: {
            by: 'SampConnect',
            userCapacity: set['limits.userCapacity'] ?? null,
            archived: !!set.archive,
          },
        });
    }
    if (defaults) {
      await keep({
        _id: 'settings:permissions',
        kind: 'settings',
        ref: 'permissions',
        before: { policy: defaults },
      });
      await settings.updateOne({ _id: 'permissions' }, { $set: { policy: null } });
    }

    // Powers left behind on someone who isn't an admin would come back with a later promotion.
    for await (const m of memberships.find({
      role: { $ne: 'admin' },
      adminAccess: { $type: 'object' },
    })) {
      await keep({
        _id: `membership:${m._id}`,
        tenantId: m.tenantId,
        kind: 'membership',
        ref: m._id,
        before: { role: m.role, adminAccess: m.adminAccess },
      });
      await memberships.updateOne({ _id: m._id }, { $set: { adminAccess: null } });
    }
  },
};

/**
 * Puts back what the migration changed, for going back to the version before it. Run it with
 * the new version stopped, then start the old one. Organizations archived since stay closed
 * (suspended), and admins of chosen teams become plain admins, because the old version would
 * give them power over everyone.
 */
export async function rollbackHierarchy(db: Db): Promise<{ restored: number; closed: number }> {
  const tenants = db.collection<Any & { _id: string }>('tenants');
  let restored = 0;
  for await (const b of db.collection<Backup>(BACKUP).find({})) {
    if (b.kind === 'settings')
      await db
        .collection<{ _id: string }>('platform_settings')
        .updateOne({ _id: b.ref }, { $set: b.before });
    else if (b.kind === 'membership')
      await db
        .collection<{ _id: string }>('memberships')
        .updateOne({ _id: b.ref }, { $set: b.before });
    else {
      const t = await tenants.findOne({ _id: b.ref });
      if (!t) continue;
      const { deletion, suspension, status, ...rules } = b.before;
      const set: Any = { ...rules };
      // Integrations changed since the update are kept; only the people limits go back.
      if (t.limits) {
        const { userCapacity, ...now } = t.limits as Any;
        const old = Object.fromEntries(
          OLD_LIMITS.filter((k) => k in (rules.limits ?? {})).map((k) => [k, rules.limits[k]]),
        );
        // A total set in the console since then still counts.
        if (typeof userCapacity === 'number') old.maxMembers = userCapacity;
        set.limits = { ...now, ...old };
      }
      // Still in the archive because of the migration: waiting to be erased again, with its
      // full grace period from now.
      if (deletion && t.archive?.by === 'migration')
        Object.assign(set, {
          deletion: { ...deletion, scheduledFor: new Date(Date.now() + 30 * 86_400_000) },
          suspension,
          status,
          archive: null,
        });
      await tenants.updateOne({ _id: b.ref }, { $set: set });
    }
    restored++;
  }
  const closed = await tenants.updateMany({ archive: { $type: 'object' } }, [
    {
      $set: {
        status: 'suspended',
        suspension: {
          at: '$archive.at',
          reason: 'Archived',
          byName: '$archive.byName',
        },
      },
    },
  ]);
  await tenants.updateMany({ 'limits.userCapacity': { $exists: true } }, [
    { $set: { 'limits.maxMembers': '$limits.userCapacity' } },
    { $unset: 'limits.userCapacity' },
  ]);
  await db
    .collection('memberships')
    .updateMany({ 'adminAccess.groupIds': { $type: 'array' } }, { $set: { adminAccess: null } });
  await db.collection<{ _id: string }>('_migrations').deleteOne({ _id: HIERARCHY_MIGRATION_ID });
  return { restored, closed: closed.modifiedCount };
}
