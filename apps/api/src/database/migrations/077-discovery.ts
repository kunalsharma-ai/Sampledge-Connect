import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str, tenantScoped } from './001-initial.js';

/**
 * People discovery (docs/discovery.md): indexes for people search over
 * network_profiles.discovery (built by the API, backfilled on start), the private To invite list
 * and "Not interested" on People you may know.
 */
export const discoveryMigration: Migration = {
  id: '077-discovery',
  async up(db) {
    const profiles = db.collection('network_profiles');
    await profiles.createIndexes([
      { key: { tenantId: 1, 'discovery.country': 1, 'discovery.city': 1 }, name: 'disc_place' },
      { key: { tenantId: 1, 'discovery.company': 1 }, name: 'disc_company' },
      { key: { tenantId: 1, 'discovery.industry': 1 }, name: 'disc_industry' },
      { key: { tenantId: 1, 'discovery.title': 1 }, name: 'disc_title' },
      { key: { tenantId: 1, 'discovery.schools': 1 }, name: 'disc_schools' },
      { key: { tenantId: 1, 'discovery.skills': 1 }, name: 'disc_skills' },
    ]);

    await ensureCollection(
      db,
      'network_prospects',
      tenantScoped(['ownerId', 'clientActionId', 'name', 'status', 'createdAt'], {
        ownerId: str,
        clientActionId: str,
        name: str,
        linkedinUrl: nullable(str),
        email: nullable(str),
        phone: nullable(str),
        status: { enum: ['to_invite', 'invited'] },
        remindAt: nullable(date),
        remindedAt: nullable(date),
        invitedAt: nullable(date),
        joinedUserId: nullable(str),
        createdAt: date,
        updatedAt: date,
      }),
    );
    await db.collection('network_prospects').createIndexes([
      { key: { tenantId: 1, ownerId: 1, clientActionId: 1 }, name: 'idempotent', unique: true },
      { key: { tenantId: 1, ownerId: 1, updatedAt: -1 }, name: 'mine' },
      { key: { tenantId: 1, email: 1 }, name: 'by_email', sparse: true },
      {
        key: { remindAt: 1 },
        name: 'due',
        partialFilterExpression: { remindAt: { $type: 'date' }, remindedAt: null },
      },
    ]);

    await ensureCollection(
      db,
      'network_suggestion_dismissals',
      tenantScoped(['userId', 'dismissedUserId', 'createdAt'], {
        userId: str,
        dismissedUserId: str,
        createdAt: date,
      }),
    );
    await db
      .collection('network_suggestion_dismissals')
      .createIndexes([
        { key: { tenantId: 1, userId: 1, dismissedUserId: 1 }, name: 'one', unique: true },
      ]);

    await db
      .collection('network_invites')
      .createIndex(
        { tenantId: 1, inviterId: 1, personal: 1 },
        { name: 'personal', partialFilterExpression: { personal: true } },
      );
  },
};
