import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str } from './001-initial.js';
import { ensureConsoleTenant, upsertConsoleAccount } from '../../platform/console-tenant.js';

/**
 * SampConnect Console (docs/super-admin.md): platform_settings gains `signup` (may companies
 * create their own workspace at /register), and platform admins move to console-only accounts.
 * Each existing admin gets a console account with the same email and role; their current
 * password works once at /console and must then be changed. Their workspace account keeps
 * working as before but no longer has platform rights.
 */
export const consoleMigration: Migration = {
  id: '091-console',
  async up(db) {
    await ensureCollection(db, 'platform_settings', {
      bsonType: 'object',
      required: ['_id', 'updatedAt'],
      properties: {
        _id: { enum: ['permissions', 'activity', 'content', 'signup'] },
        content: { bsonType: ['object', 'null'] },
        workspaceSignup: { bsonType: 'bool' },
        updatedAt: date,
        updatedBy: nullable(str),
      },
    });
    const { tenantId: consoleId } = await ensureConsoleTenant(db);
    const old = await db
      .collection<{
        _id: string;
        tenantId: string;
        userId: string;
        role: string;
        addedBy: string | null;
      }>('platform_admins')
      .find({ tenantId: { $ne: consoleId } })
      .toArray();
    for (const a of old) {
      const u = await db
        .collection<{
          _id: string;
          tenantId: string;
          email: string;
          displayName: string;
          passwordHash: string;
        }>('users')
        .findOne({ tenantId: a.tenantId, _id: a.userId });
      if (u)
        await upsertConsoleAccount(db, {
          name: u.displayName,
          email: u.email,
          role: a.role as 'owner',
          passwordHash: u.passwordHash,
          mustChangePassword: true,
          addedBy: a.addedBy,
        });
      await db.collection('platform_admins').deleteOne({ _id: a._id } as never);
    }
  },
};
